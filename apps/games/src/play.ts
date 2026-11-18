import { GameBridge, GameLoadError, Player, getTemplate, loadGame, withResolvedMedia, type GameInput, type Mode, type PlayerState } from '@sap/engine';
import { DEV_ORIGINS, loadMediaResolver, mediaConfig } from '@sap/shared';
import { describeIssues } from '@sap/templates';

// The engine player page. Boots one game from `?game=<url>`, speaks the bridge with the host
// (the feed) and otherwise waits for `sap:mode`. `?mode=play|preview` starts it at once, for
// development and tests. `?debug=1` fills `window.__sapInputs` with every input the engine
// produces for the game (before the player's playing-state gate, so the log does not depend on
// the game's pacing; the input-rule e2e reads it) and counts the loop's frames in
// `window.__sapTicks` (a held frame in the feed must stay at 0). The host origins come from
// VITE_HOST_ORIGINS (comma-separated) in production; the dev feed origin and this page's own origin
// are always allowed. Sound (step 19) starts with the first play start, never in preview; `?sound=off`
// starts it muted, and since step 32 the host's `sap:sound {on}` (the player's Sound setting) mutes or
// unmutes it at any time, a running game included (`player.setMuted`). With `?debug=1` the page
// exposes `window.__sapSound`: every sound request (slot, heard or not), the bank's state, whether it
// is muted, the audio context's state and how many files are decoded. Step 34: the host's `sap:reward`
// (a rewarded ad the player watched at a game over) goes to `player.reward`; `?debug=1` also exposes
// `window.__sapInspect()`, the template's snapshot.

declare global {
  interface Window {
    __sapInputs?: GameInput[];
    __sapTicks?: number;
    __sapSound?: SoundDebug;
    __sapInspect?: () => Record<string, number | boolean | string>;
  }
}

type PageState = 'loading' | 'error' | PlayerState;

interface SoundDebug {
  log: Array<{ slot: string; played: boolean }>;
  state(): string;
  /** Step 32: the player's sound is off (`?sound=off` or the host's `sap:sound {on: false}`), before and after the first play. */
  muted(): boolean;
  context(): string | null;
  ready(): number;
}

const query = new URLSearchParams(location.search);
const gameUrl = query.get('game');
const autoMode = query.get('mode');
const debug = query.get('debug') === '1';
const muted = query.get('sound') === 'off';
if (debug) {
  window.__sapInputs = [];
  window.__sapTicks = 0;
  document.body.dataset.debug = '1';
}
const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const status = document.querySelector<HTMLElement>('#status');
const errorBox = document.querySelector<HTMLElement>('#error');

function setState(state: PageState): void {
  document.body.dataset.state = state;
  if (status) status.textContent = state;
}

function showError(title: string, detail: string): void {
  if (errorBox) errorBox.textContent = detail ? `${title}\n${detail}` : title;
  setState('error');
}

const envOrigins = (import.meta.env.VITE_HOST_ORIGINS as string | undefined)?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
// Step 28: the media bucket (`VITE_MEDIA_BASE`, given to this build by vite.config.ts from the web app's
// env; empty in test and lint builds and with VITE_MEDIA_OFF). Off in a dev build under automation, as
// in the feed, so the e2e frames load the local files even on a reused dev server.
const mediaBase = mediaConfig(
  { VITE_MEDIA_BASE: import.meta.env.VITE_MEDIA_BASE as string | undefined, MODE: import.meta.env.MODE, DEV: import.meta.env.DEV },
  { automated: navigator.webdriver === true },
);
/** The origin a game JSON is served from: where its media manifest is. */
function originOf(url: string): string {
  try {
    return new URL(url, location.href).origin;
  } catch {
    return location.origin;
  }
}
const bridge = new GameBridge({ hostOrigins: [...envOrigins, DEV_ORIGINS.web, location.origin] });

// A touch that starts over this frame is invisible to the host page, yet the feed must not settle a
// swipe (and glide its scroller) under a finger that rests mid-drag where `scrollend` is missing
// (step 14). So the page tells the host when a finger is down: `sap:event finger {down}`, passive,
// nothing prevented (the input rule). Two messages per touch; the engine's own input is untouched.
const finger = (event: TouchEvent) => bridge.send({ type: 'sap:event', name: 'finger', data: { down: event.type === 'touchstart' || event.touches.length > 0 } });
for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) window.addEventListener(type, finger, { passive: true });

async function boot(): Promise<void> {
  if (!canvas) throw new Error('No canvas on the page');
  if (!gameUrl) {
    showError('No game given', 'Open this page as /play/?game=<url of a game JSON>');
    return;
  }
  // Step 28: with a media base the media manifest is read beside the game JSON (its origin's
  // /catalog/media.json, in parallel) and the game's library pictures and sounds load from the R2 bucket.
  const [loaded, media] = await Promise.all([loadGame(gameUrl), loadMediaResolver({ config: mediaBase, origin: originOf(gameUrl) })]);
  const { manifest } = loaded;
  const game = media.active ? withResolvedMedia(loaded.game, media.resolve) : loaded.game;
  const template = getTemplate(game.template);
  if (!template) {
    showError(`No implementation for template "${game.template}"`, '');
    return;
  }
  const player = new Player({
    canvas,
    game,
    manifest,
    template,
    send: (message) => bridge.send(message),
    muted,
    audio: debug ? { onPlay: (slot, played) => window.__sapSound?.log.push({ slot, played }) } : undefined,
    onInput: debug ? (event) => window.__sapInputs?.push(event) : undefined,
    onFrame: debug
      ? () => {
          window.__sapTicks = (window.__sapTicks ?? 0) + 1;
        }
      : undefined,
  });
  if (debug) window.__sapSound = { log: [], state: () => player.sound.state, muted: () => player.sound.isMuted, context: () => player.sound.contextState, ready: () => player.sound.ready };
  // Step 34: the template's own snapshot (the runner's `continues` after a rewarded continue), for the e2e.
  if (debug) window.__sapInspect = () => player.inspect();
  player.onChange((state) => setState(state));
  setState(player.state);
  document.title = `${game.title} · Swipe And Play`;

  bridge.on((message) => {
    switch (message.type) {
      case 'sap:mode':
        player.start(message.mode);
        break;
      case 'sap:pause':
        player.pause();
        break;
      case 'sap:resume':
        player.resume();
        break;
      case 'sap:restart':
        player.restart();
        break;
      case 'sap:sound':
        player.setMuted(!message.on);
        break;
      case 'sap:reward':
        // Step 34: the player watched a rewarded ad at this game over (the runner's extra life).
        player.reward(message.reward);
        break;
    }
  });
  window.addEventListener('pagehide', () => player.destroy(), { once: true });

  if (autoMode === 'play' || autoMode === 'preview') player.start(autoMode as Mode);
}

boot().catch((error: unknown) => {
  if (error instanceof GameLoadError) {
    showError(error.message, describeIssues(error.issues));
    bridge.send({ type: 'sap:event', name: 'load-error', data: { url: error.url, issues: error.issues } });
  } else {
    showError('The player could not start', error instanceof Error ? error.message : String(error));
    bridge.send({ type: 'sap:event', name: 'load-error', data: { url: gameUrl, issues: [{ path: '', message: String(error) }] } });
  }
});
