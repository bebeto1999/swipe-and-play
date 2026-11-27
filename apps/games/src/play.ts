import { isDeckJson, type Deck } from '@sap/deck';
import { convertGame, isConvertible } from '@sap/deck/convert';
import { isPackManifestData, packDir, packManifestUrl } from '@sap/deck/art';
import { artKind } from '@sap/deck/vocabulary';
import { GameBridge, GameLoadError, HIT_EVENT, INLINE_GAME, INLINE_WANTED_EVENT, PARTS_EVENT, Player, getTemplate, resolveGame, resolveInlineGame, withResolvedMedia, type GameInput, type Mode, type PlayerState } from '@sap/engine';
import { DeckLoadError, RuntimePlayer, loadDeck, storageProgress, type PackArt, type Replay } from '@sap/runtime';
import { PARTS_MAX, isCardHost, readPhotoData } from '@sap/shared';
import { DEV_ORIGINS, loadMediaResolver, mediaConfig, type MediaResolver } from '@sap/shared';
import { describeIssues, type Game, type TemplateManifest } from '@sap/templates';
import { pageSwitch } from './runtimeSwitch';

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
// `window.__sapInspect()`, the template's snapshot. Step 35, the inline route: `?game=inline` (`INLINE_GAME`)
// has no URL to fetch: the page asks the host for its game (`sap:event game-wanted`) and takes it from
// `sap:game {game}`, only from an allowed host origin and the parent window (the bridge checks both),
// checks it again (`resolveInlineGame`: the template's schema, the creator rules, the size cap), resolves
// its library paths and media against the host's origin, and starts a new player on the same canvas for
// every new game (the editor's live preview), which says `sap:ready` again. A game the page refuses is a
// `load-error` like a URL's; the next good one clears it. Step 36: the creator's own pictures come with the
// game (`sap:game.photos`, `photo:<id>` path to a PNG or WebP data URL), are checked again and drawn from
// their data URL (the CSP's `img-src` has allowed `data:` since step 8); a game from a URL never takes one.
// v1.2 step 5: `sap:hit {x, y, id}` (the editor's tap to edit) is answered with `sap:event hit {id, target, box?}`
// (what the last frame drew there, in the manifest's words; nothing in the run changes), and `sap:pace {rate}` (the
// editor's Edit mode) slows the run's clock, kept for every later player of the inline route.
// v2.0 step 4 (`e2runtm`): the SAME page plays Game JSON v2. The JSON itself picks the runtime (the README's
// migration path): `v: 2` (`isDeckJson`) is a deck for `@sap/runtime`'s `RuntimePlayer`, anything else is v1's
// `{template, version}` for the engine `Player`; no new URL, no new bridge message, the same sandbox and CSP.
// A deck is checked by `loadDeck` (`validateDeck`: the schema, the caps, every reference, the input rule) and
// refused as a `load-error` like a v1 game; its art resolves against the deck's URL (a `pack:` slot is a stand-in
// until step 7's packs). The runtime answers `sap:hit` and `sap:parts` from its own hit record. With `debug=1`
// the page exposes `window.__sapRuntime()` (the run's tick, card, hash and tallies) and `window.__sapReplay()`
// (the run's seed and input log). The inline route takes a deck too (Studio, step 14). The fixtures are served
// in dev only (`/dev/decks/<name>.json`, vite.config.ts `deckFixtures`); no catalog entry, nothing deployed.
// v2.0 step 5 (`e2light`): the runtime draws its lights in one WebGL pass (GLSL strings the GPU compiles: the CSP
// needs no change) or a 2D fallback, chosen once at boot; `__sapRuntime()` reports `lightPath`, `lightMs` (the
// pass's average cost a frame), `lights`, `litThings`, `darkness` and `shadows`; `light=2d|webgl` with `debug=1`
// picks the path for a proof.
// v2.0 step 7 (`e2asset`): a deck's `pack` names an asset pack served beside the deck's origin at `/packs/<id>/`
// (`loadPack`: the manifest fetched and checked for shape, no zod; the runtime loads the atlases and sounds from the
// same folder). A pack that cannot be fetched leaves the stand-ins and the synth blips (a warning, never a load error:
// art never decides whether a game plays). `__sapRuntime()` reports `pack`, `packArt`, `packSounds` and `music`.
// v2.0 step 10 (`e2five0`): the five proven loops are decks under `packages/deck/fixtures/loops/`, served in dev only at
// `/dev/decks/loops/<name>.json`; a page opened on its own (no parent: the owner's feel check) plays a lost game again
// on a tap (`retryOnTap`), where the feed shows its own end card.
// v2.0 step 13 (`e2conv0`): the v2 switch (`runtimeSwitch.ts`, OFF in a production build unless it is built with
// `VITE_SAP_V2_CONVERTED=1`; `?v2=1` in dev): a v1 engine game from a URL is converted as it loads (`@sap/deck/convert`,
// the same id) and played on the v2 runtime; a game the converter refuses plays on v1. `body[data-runtime]` says which
// runtime plays (v1 | v2) and `data-converted` marks a converted game; with `debug=1`, `window.__sapConverted()` lists
// what did not carry across. The inline route (Lite) stays on v1.
// v2.0 step 21 (`e2progr`): a deck that wears a progression sticker (best run, levels, unlocks, a new game every day) keeps the
// player's progress on this origin's storage (`sap:progress:<deck id>`, read and written in a try: a page whose storage
// throws keeps it for its life); a run of play starts from it, a preview never touches it. A v1 game, and a deck without a
// progression sticker, play exactly as before.
// The fix after v2.0 step 25: `?host=card` (the feed card's frame, `@sap/shared` `isCardHost`): the card's result sticker says how
// a run ended, so the runtime draws only its dim at game over (no over paper) and the v1 templates no end toast; in a run of play
// the paper's words (the win, step 21's progress news) go to the card as `sap:event over-words` before `sap:over`.
// `body[data-host=card]`; `__sapRuntime()` reports `hostResult` and `overPapers`. Every other page keeps its paper.

declare global {
  interface Window {
    __sapInputs?: GameInput[];
    /** v2.0 step 4, `debug=1`: the v2 runtime's snapshot (its own fixed tick count, card, state hash) and the run's replay. */
    __sapRuntime?: () => Record<string, number | boolean | string>;
    __sapReplay?: () => Replay;
    __sapTicks?: number;
    __sapSound?: SoundDebug;
    __sapInspect?: () => Record<string, number | boolean | string>;
    /** Step 35, `debug=1`: the game the player runs (resolved: absolute asset URLs), and how many games the page has started. */
    __sapGame?: () => Game | null;
    __sapGames?: number;
    /** v1.2 step 5, `debug=1`: the hit test the editor asks over the bridge (`sap:hit`), for the e2e to find a part. */
    __sapHit?: (x: number, y: number) => ReturnType<Player['hitTest']>;
    /** v2.0 step 2, `debug=1`: every part the last frame drew (`sap:parts`), the editor's callouts. */
    __sapParts?: () => ReturnType<Player['parts']>;
    /** v2.0 step 13, `debug=1`: a converted game's notes (what did not carry across), null for a game that was not converted. */
    __sapConverted?: () => Array<{ key: string; text: string }> | null;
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
// v2.0 step 13: the v2 switch, read once (off in a production build unless the build turns it on).
const v2Switch = pageSwitch(query);
const muted = query.get('sound') === 'off';
// The fix after v2.0 step 25: `host=card` (the feed card frames the page so): the card's result sticker says how a run ended, so
// neither player draws its game-over paper or toast (only the dim) and the paper's words go to the card (`sap:event over-words`).
const hostResult = isCardHost(query);
if (hostResult) document.body.dataset.host = 'card';
// v2.0 step 5: with debug=1, `light=2d` or `light=webgl` picks the light pass's path for a proof (absent: WebGL, else the 2D fallback).
const lightChoice = debug && (query.get('light') === '2d' || query.get('light') === 'webgl') ? (query.get('light') as '2d' | 'webgl') : 'auto';
// v2.0 step 19: with debug=1, `day=YYYY-MM-DD` plays a daily deck's road of that day (a proof's fixed level; absent: today, UTC).
const dayChoice = debug && /^\d{4}-\d{2}-\d{2}$/.test(query.get('day') ?? '') ? (query.get('day') ?? undefined) : undefined;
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

/** The game running on the page (one at a time; the inline route replaces it with each new game): v1's engine player or v2's runtime player. */
type PagePlayer = Player | RuntimePlayer;
let player: PagePlayer | null = null;
/** The host's sound setting as last said (`sap:sound`), kept for the next player of the inline route. */
let soundOff = muted;
/** v1.2 step 5: the host's pace as last said (`sap:pace`, the editor's Edit mode), kept for the next player too. */
let pace = 1;

/** A new player for `game` on the page's canvas, the old one gone: it says `sap:ready` at once. */
function startPlayer(game: Game, manifest: TemplateManifest): Player | null {
  if (!canvas) throw new Error('No canvas on the page');
  const template = getTemplate(game.template);
  if (!template) {
    showError(`No implementation for template "${game.template}"`, '');
    return null;
  }
  player?.destroy();
  player = null;
  if (errorBox) errorBox.textContent = '';
  const next = new Player({
    canvas,
    game,
    manifest,
    template,
    send: (message) => bridge.send(message),
    muted: soundOff,
    hostResult,
    audio: debug ? { onPlay: (slot, played) => window.__sapSound?.log.push({ slot, played }) } : undefined,
    onInput: debug ? (event) => window.__sapInputs?.push(event) : undefined,
    onFrame: debug
      ? () => {
          window.__sapTicks = (window.__sapTicks ?? 0) + 1;
        }
      : undefined,
  });
  player = next;
  if (pace !== 1) next.setPace(pace);
  if (debug) window.__sapSound = { log: window.__sapSound?.log ?? [], state: () => next.sound.state, muted: () => next.sound.isMuted, context: () => next.sound.contextState, ready: () => next.sound.ready };
  // Step 34: the template's own snapshot (the runner's `continues` after a rewarded continue), for the e2e.
  if (debug) window.__sapInspect = () => next.inspect();
  if (debug) window.__sapHit = (x, y) => next.hitTest(x, y);
  if (debug) window.__sapParts = () => next.parts();
  if (debug) {
    window.__sapGame = () => (player instanceof Player ? player.game : null);
    window.__sapGames = (window.__sapGames ?? 0) + 1;
    window.__sapRuntime = undefined;
    window.__sapReplay = undefined;
  }
  next.onChange((state) => setState(state));
  setState(next.state);
  document.title = `${game.title} · Swipe And Play`;
  document.body.dataset.runtime = 'v1';
  delete document.body.dataset.converted;
  return next;
}

/**
 * v2.0 step 4: a new runtime player for `deck` on the page's canvas, the old player gone; it says `sap:ready` at
 * once. `base` is where the deck's relative art resolves (its JSON's URL, or the host's origin on the inline route);
 * `photos` are the creator's own pictures that came with an inline deck (`photo:<id>` to a data URL).
 */
function startRuntime(deck: Deck, base: string, media: MediaResolver | null, photos?: Record<string, string>, pack: PackArt | null = null): RuntimePlayer {
  if (!canvas) throw new Error('No canvas on the page');
  player?.destroy();
  player = null;
  if (errorBox) errorBox.textContent = '';
  const resolveArt = (ref: string): string | null => {
    const kind = artKind(ref);
    // v2.0 step 16: a drawing that came with an inline deck (Studio's world) is drawn from that copy, a `photo:` path
    // always (it is nowhere else) and a checked key too (as v1's inline games do); each one a PNG or WebP data URL within
    // the photo cap (`readPhotoData`), else nothing; a checked key without a copy loads from the media bucket.
    if (kind === 'local' || kind === 'screened') {
      const own = photos && Object.hasOwn(photos, ref) ? photos[ref] : undefined;
      if (own !== undefined && !('problem' in readPhotoData(own))) return own;
      if (kind === 'local') return null;
    }
    if (kind === 'pack') return null;
    if (kind === null) return null;
    try {
      const absolute = new URL(kind === 'screened' ? `/${ref}` : ref, base).href;
      return media ? media.resolve(absolute) : absolute;
    } catch {
      return null;
    }
  };
  const next = new RuntimePlayer({
    canvas,
    deck,
    send: (message) => bridge.send(message),
    muted: soundOff,
    resolveArt,
    lightPath: lightChoice,
    day: dayChoice,
    pack,
    progress: storageProgress(deck.id, () => window.localStorage),
    // v2.0 step 10: a page opened on its own (a dev URL, no host to offer Play again) plays a lost game again on a tap.
    retryOnTap: window.parent === window,
    hostResult,
    audio: debug ? { onPlay: (slot, played) => window.__sapSound?.log.push({ slot, played }) } : undefined,
    onInput: debug ? (event) => window.__sapInputs?.push(event) : undefined,
    onFrame: debug
      ? () => {
          window.__sapTicks = (window.__sapTicks ?? 0) + 1;
        }
      : undefined,
  });
  player = next;
  if (pace !== 1) next.setPace(pace);
  if (debug) {
    window.__sapSound = { log: window.__sapSound?.log ?? [], state: () => next.sound.state, muted: () => next.sound.isMuted, context: () => null, ready: () => 0 };
    window.__sapInspect = () => next.inspect();
    window.__sapHit = (x, y) => next.hitTest(x, y);
    window.__sapParts = () => next.parts();
    window.__sapGame = () => null;
    window.__sapGames = (window.__sapGames ?? 0) + 1;
    window.__sapRuntime = () => next.inspect();
    window.__sapReplay = () => next.replay();
  }
  next.onChange((state) => setState(state));
  setState(next.state);
  document.title = `${deck.title} · Swipe And Play`;
  document.body.dataset.runtime = 'v2';
  return next;
}

/**
 * v2.0 step 7: the deck's pack from `/packs/<id>/pack.json` beside the deck's origin (the feed origin for a catalog
 * deck, the host's for an inline one, the game origin's dev middleware for a fixture); null without a pack, or when
 * the fetch or the shape fails (logged; the stand-ins stay).
 */
async function loadPack(deck: Deck, base: string): Promise<PackArt | null> {
  if (!deck.pack) return null;
  try {
    const url = new URL(packManifestUrl(deck.pack), base).href;
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json: unknown = await response.json();
    if (!isPackManifestData(json) || json.pack !== deck.pack) throw new Error('not a pack manifest');
    return { manifest: json, base: new URL(packDir(deck.pack), base).href };
  } catch (error) {
    console.warn(`The pack "${deck.pack}" could not be loaded (${error instanceof Error ? error.message : String(error)}): the stand-ins play.`);
    return null;
  }
}

/** A game JSON by URL (the same fetch `loadGame` makes), so the page can tell a deck from a v1 game before either loader runs. */
async function fetchGameJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'omit' });
  } catch (error) {
    throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: error instanceof Error ? error.message : 'network error' }], url);
  }
  if (!response.ok) throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: `HTTP ${response.status}` }], url);
  try {
    return await response.json();
  } catch {
    throw new GameLoadError(`${url} is not JSON`, [{ path: '', message: 'not valid JSON' }], url);
  }
}

/** The load failure as the page and the host see it (`sap:event load-error`). */
function reportFailure(error: unknown): void {
  if (error instanceof GameLoadError || error instanceof DeckLoadError) {
    showError(error.message, describeIssues(error.issues));
    bridge.send({ type: 'sap:event', name: 'load-error', data: { url: error.url, issues: error.issues } });
  } else {
    showError('The player could not start', error instanceof Error ? error.message : String(error));
    bridge.send({ type: 'sap:event', name: 'load-error', data: { url: gameUrl, issues: [{ path: '', message: String(error) }] } });
  }
}

// Step 35: one media resolver per host origin (its /catalog/media.json, read once).
const resolvers = new Map<string, Promise<MediaResolver>>();
const resolverFor = (origin: string): Promise<MediaResolver> => {
  let pending = resolvers.get(origin);
  if (!pending) {
    pending = loadMediaResolver({ config: mediaBase, origin });
    resolvers.set(origin, pending);
  }
  return pending;
};

// The inline route's last game (its JSON text): the same game sent twice (the frame's load and the
// page's own ask) starts one player; `inlineTurn` drops a game overtaken while its media was loading.
let inlineText: string | null = null;
let inlineTurn = 0;

async function loadInline(input: Record<string, unknown>, photos?: Record<string, string>): Promise<void> {
  // Step 36: a picture's id never changes with its bytes, so the game's text names its pictures; their
  // sizes are added so a game sent again WITH a picture it lacked the first time still starts.
  const text = `${JSON.stringify(input)}|${Object.entries(photos ?? {})
    .map(([path, data]) => `${path}:${data.length}`)
    .join(',')}`;
  if (text === inlineText) return;
  inlineText = text;
  const turn = ++inlineTurn;
  const host = bridge.host ?? location.origin;
  try {
    if (isDeckJson(input)) {
      // v2.0 step 4: a deck over the bridge (Studio's live preview, step 14): checked by `loadDeck`, its art against the host.
      const deck = loadDeck(input, { url: INLINE_GAME });
      const base = new URL('/', host).href;
      const [media, pack] = await Promise.all([resolverFor(host), loadPack(deck, base)]);
      if (turn !== inlineTurn) return;
      const next = startRuntime(deck, base, media.active ? media : null, photos, pack);
      if (autoMode === 'play' || autoMode === 'preview') next.start(autoMode as Mode);
      return;
    }
    // Step 36: the creator's own pictures came with the game (`sap:game.photos`) and are checked again here.
    const loaded = resolveInlineGame(input, host, photos);
    const media = await resolverFor(host);
    if (turn !== inlineTurn) return;
    // Step 37: always through the resolver: a checked picture that did not come with the game loads from
    // the media bucket with the base alone (no manifest needed); without a base nothing changes.
    const game = withResolvedMedia(loaded.game, media.resolve);
    const next = startPlayer(game, loaded.manifest);
    if (next && (autoMode === 'play' || autoMode === 'preview')) next.start(autoMode as Mode);
  } catch (error) {
    if (turn !== inlineTurn) return;
    player?.destroy();
    player = null;
    reportFailure(error);
  }
}

bridge.on((message) => {
  if (message.type === 'sap:game') {
    // Step 35: only the inline page takes a game over the bridge; a page opened on a URL ignores it.
    if (gameUrl === INLINE_GAME) void loadInline(message.game, message.photos);
    return;
  }
  if (message.type === 'sap:sound') soundOff = !message.on;
  if (message.type === 'sap:pace') pace = message.rate;
  if (message.type === 'sap:hit') {
    // v1.2 step 5, the editor's tap to edit: what the last frame drew there (nothing without a game).
    const hit = player?.hitTest(message.x, message.y) ?? null;
    bridge.send({ type: 'sap:event', name: HIT_EVENT, data: hit ? { id: message.id, target: hit.target, box: hit.box } : { id: message.id, target: null } });
    return;
  }
  if (message.type === 'sap:parts') {
    // v2.0 step 2, the editor's callouts: every part the last frame drew (none without a game); the newest first when there are too many.
    const parts = player?.parts() ?? [];
    bridge.send({ type: 'sap:event', name: PARTS_EVENT, data: { id: message.id, parts: parts.length > PARTS_MAX ? parts.slice(parts.length - PARTS_MAX) : parts } });
    return;
  }
  const current = player;
  if (!current) return;
  switch (message.type) {
    case 'sap:mode':
      current.start(message.mode);
      break;
    case 'sap:pause':
      current.pause();
      break;
    case 'sap:resume':
      current.resume();
      break;
    case 'sap:restart':
      current.restart();
      break;
    case 'sap:seek':
      // v1.2 step 4: the editor's scrubbing preview and "play from here" (the v1 player's; the runtime starts the mode instead).
      if (current instanceof Player) current.seek(message.seconds, message.mode);
      else current.start(message.mode);
      break;
    case 'sap:sound':
      current.setMuted(!message.on);
      break;
    case 'sap:pace':
      // v1.2 step 5: the editor's Edit mode runs the preview slowly.
      current.setPace(message.rate);
      break;
    case 'sap:reward':
      // Step 34: the player watched a rewarded ad at this game over (the runner's extra life); a deck declares no reward yet.
      if (current instanceof Player) current.reward(message.reward);
      break;
  }
});
window.addEventListener('pagehide', () => player?.destroy(), { once: true });

async function boot(): Promise<void> {
  if (!canvas) throw new Error('No canvas on the page');
  if (!gameUrl) {
    showError('No game given', 'Open this page as /play/?game=<url of a game JSON>');
    return;
  }
  if (gameUrl === INLINE_GAME) {
    // Step 35: listening already (the handler above); ask the host for the game.
    bridge.send({ type: 'sap:event', name: INLINE_WANTED_EVENT });
    return;
  }
  // Step 28: with a media base the media manifest is read beside the game JSON (its origin's
  // /catalog/media.json, in parallel) and the game's library pictures and sounds load from the R2 bucket.
  const [json, media] = await Promise.all([fetchGameJson(gameUrl), resolverFor(originOf(gameUrl))]);
  if (isDeckJson(json)) {
    // v2.0 step 4: `v: 2` is a deck for the v2 runtime (the README's migration path); its art resolves against its URL.
    const deck = loadDeck(json, { url: gameUrl });
    const base = new URL(gameUrl, location.href).href;
    const pack = await loadPack(deck, base);
    const started = startRuntime(deck, base, media.active ? media : null, undefined, pack);
    if (autoMode === 'play' || autoMode === 'preview') started.start(autoMode as Mode);
    return;
  }
  const loaded = resolveGame(json, gameUrl);
  // v2.0 step 13: with the v2 switch on, a v1 engine game (checked by its template above) plays converted on the v2 runtime.
  if (v2Switch && isConvertible(json)) {
    const converted = convertGame(json, { play: true });
    if (converted.ok) {
      const deck = loadDeck(converted.deck, { url: gameUrl });
      const base = new URL(gameUrl, location.href).href;
      const pack = await loadPack(deck, base);
      const started = startRuntime(deck, base, media.active ? media : null, undefined, pack);
      document.body.dataset.converted = '1';
      if (debug) window.__sapConverted = () => converted.notes.map((n) => ({ ...n }));
      if (autoMode === 'play' || autoMode === 'preview') started.start(autoMode as Mode);
      return;
    }
    console.warn(`${gameUrl} could not be converted (${describeIssues(converted.issues)}): it plays on v1.`);
  }
  if (debug) window.__sapConverted = () => null;
  const game = media.active ? withResolvedMedia(loaded.game, media.resolve) : loaded.game;
  const started = startPlayer(game, loaded.manifest);
  if (started && (autoMode === 'play' || autoMode === 'preview')) started.start(autoMode as Mode);
}

boot().catch(reportFailure);
