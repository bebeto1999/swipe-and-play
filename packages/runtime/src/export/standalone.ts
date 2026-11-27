import type { Deck } from '@sap/deck';
import type { PackManifestData } from '@sap/deck/art';
import { RuntimePlayer, type Mode, type RuntimeMessage } from '../player';
import { storageProgress } from '../progress';

/**
 * The exported game's own page script (v2.0 step 21, `e2progr`: HTML5 export of a Studio game). Bundled by `build.ts` into ONE
 * file, `player.js`, beside `index.html`, `style.css` and `game.js` (the deck, the pack's manifest and its sounds, the
 * pictures' paths: `files.ts`). It plays the deck on the same runtime as the game origin and follows the submission rules
 * (`docs/sdk.md`): no request leaves its folder (no fetch at all: the sounds come as base64 in `game.js`, the pictures and
 * atlases load as images from files beside it, so it also plays opened from the unzipped folder), no inline script or style,
 * no sound before Play, a preview that plays itself and loops, the bridge spoken directly (`sap:ready` with no vertical
 * input, `sap:score`, `sap:over`, `sap:event first-frame`, `sap:event finger`; `sap:mode`, `sap:pause`, `sap:resume`,
 * `sap:restart`, `sap:sound` heard from the parent only), and storage only in a try (an opaque origin throws: the progress
 * then lives for the page's life).
 *
 * Opened on its own (no parent), the page is its own host: the preview plays under a "Tap to play" sticker, a tap (on
 * release) plays, a tap on the result plays again.
 */
export interface ExportedGame {
  deck: Deck;
  /** The pack's manifest (null without a pack: the stand-ins and the synth blips play). */
  pack: PackManifestData | null;
  /** The pack's sound files as base64, by file name. */
  sounds: Record<string, string>;
  /** Each own picture's ref (`photo:<id>`, `photos/<user>/<sha>.png`, a library path) to its file in the folder. */
  pictures: Record<string, string>;
}

declare global {
  interface Window {
    SAP_GAME?: ExportedGame;
    /** With `#debug` in the address: the runtime's snapshot, as the game origin's `debug=1` gives it. */
    __sapRuntime?: () => Record<string, number | boolean | string>;
  }
}

const HOST_TYPES = new Set(['sap:mode', 'sap:pause', 'sap:resume', 'sap:restart', 'sap:sound']);

function bytesOf(base64: string): ArrayBuffer {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i);
  return out.buffer;
}

function boot(): void {
  const game = window.SAP_GAME;
  const canvas = document.getElementById('stage');
  const start = document.getElementById('start');
  if (!game || !(canvas instanceof HTMLCanvasElement)) {
    document.body.dataset.state = 'error';
    return;
  }
  const framed = window.parent !== window;
  document.body.dataset.framed = framed ? '1' : '0';
  const packBase = new URL('pack/', location.href).href;
  const send = (message: RuntimeMessage) => {
    if (framed) window.parent.postMessage(message, '*');
  };
  const player = new RuntimePlayer({
    canvas,
    deck: game.deck,
    send,
    pack: game.pack ? { manifest: game.pack, base: packBase } : null,
    resolveArt: (ref) => {
      const file = game.pictures[ref];
      return file ? new URL(file, location.href).href : null;
    },
    audio: {
      fetchBytes: (url) => {
        const name = url.startsWith(packBase) ? url.slice(packBase.length) : url;
        const base64 = game.sounds[name];
        return Promise.resolve(base64 ? bytesOf(base64) : null);
      },
    },
    progress: storageProgress(game.deck.id, () => window.localStorage),
    retryOnTap: !framed,
  });
  player.onChange((state) => void (document.body.dataset.state = state));
  document.body.dataset.state = player.state;
  if (location.hash === '#debug') window.__sapRuntime = () => player.inspect();
  // The feed must not settle a swipe under a finger resting on the game (passive, nothing prevented).
  const finger = (event: TouchEvent) => send({ type: 'sap:event', name: 'finger', data: { down: event.type === 'touchstart' || event.touches.length > 0 } });
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) window.addEventListener(type, finger, { passive: true });
  window.addEventListener('pagehide', () => player.destroy(), { once: true });

  if (framed) {
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent) return;
      const data = event.data as { type?: unknown; mode?: unknown; on?: unknown } | null;
      if (!data || typeof data.type !== 'string' || !HOST_TYPES.has(data.type)) return;
      if (data.type === 'sap:mode' && (data.mode === 'play' || data.mode === 'preview')) player.start(data.mode as Mode);
      else if (data.type === 'sap:pause') player.pause();
      else if (data.type === 'sap:resume') player.resume();
      else if (data.type === 'sap:restart') player.restart();
      else if (data.type === 'sap:sound' && typeof data.on === 'boolean') player.setMuted(!data.on);
    });
    return;
  }
  // On its own: the preview plays under the sticker; a tap on it (on release) plays.
  player.start('preview');
  if (start) {
    start.hidden = false;
    start.addEventListener('click', () => {
      start.hidden = true;
      player.start('play');
    });
  }
}

boot();
