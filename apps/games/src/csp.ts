/**
 * The game origin's Content-Security-Policy (step 8; docs/game-host.md "The CSP on the game origin").
 * Node-safe and pure: `apps/games/vite.config.ts` uses it for the dev and preview servers, each built
 * page's `<meta>` and `dist/_headers`; moved here from the config in step 28 so it is unit-tested
 * (`csp.test.ts`). Nothing in the pages imports it.
 *
 * Scripts, styles and fonts from this origin only; images, media and fetches from this origin and the
 * feed origins (the catalog lives there), and since step 28 from the media bucket's
 * origin (`VITE_MEDIA_BASE`) and nothing broader; no
 * plugins, no forms; `frame-ancestors` limited to the feed origins, so no other site can embed a game.
 *
 * 2026-12-29, iPhones: every game runs in a sandboxed frame, an opaque origin. There Safari does not count the page's own address as
 * `'self'` for what the page fetches: it refused every fetch of a game's own files, so no iPhone could play. So the game origin is named by its address
 * beside `'self'` (`gamesOrigin`: the same place, nothing more is allowed). And Safari shows a picture packed in a 3D model from a
 * `blob:` address the page itself made, where Chrome needs none: a game's `img-src` has `blob:`, as `media-src` always had.
 * Chrome and Edge show neither fault: try a change of this file in Safari's engine too (docs/game-host.md "Safari").
 */

const DEV_SELF_ORIGIN = 'http://localhost:5174';

export interface CspOptions {
  feedOrigins: string[];
  dev: boolean;
  /** 2026-12-29: the game origin's own address, named beside `'self'` for Safari (the module comment); null leaves `'self'` alone. */
  gamesOrigin?: string | null;
  /** Step 23: the Supabase project's origin (`VITE_SUPABASE_URL`), added to connect-src and nowhere else; null when Supabase is off. */
  supabaseOrigin?: string | null;
  /** Step 28: the media bucket's origin (`VITE_MEDIA_BASE`), added to img-src, media-src and connect-src; null when media is local. */
  mediaOrigin?: string | null;
  /**
   * Step 41: the policy of a third-party build's pages (`/builds/*`, `BUILDS_PATH` in `headers.ts`): the same
   * policy plus `blob:` for pictures and `BUILD_SCRIPT_SRC` in script-src, so a Unity WebGL or Godot web export can compile its
   * WebAssembly. Never for any other page of the origin.
   */
  build?: boolean;
  /**
   * The merge (2026-12-08, the owner's decision 1): the policy of the studio's play frame (`/studio-play/*`,
   * `STUDIO_PLAY_PATH` in `headers.ts`), where the mMiner studio compiles and runs the game being made. Never with `build`.
   */
  studioPlay?: boolean;
}

/**
 * Step 41, the owner's decision ("Allow it", 2026-11-19): WebAssembly for submitted games, limited to their
 * sandbox. A build page runs in `sandbox="allow-scripts"` alone (an opaque origin: no storage, no cookies,
 * no same-origin access to the game origin or the feed), so compiling WebAssembly there reaches nothing the
 * page's own scripts could not; `'wasm-unsafe-eval'` allows WebAssembly compilation only, never `eval` or
 * `new Function`. Every other page keeps `script-src 'self'` exactly as before.
 */
export const BUILD_SCRIPT_SRC = "'wasm-unsafe-eval'";

/**
 * The merge, the owner's decision 1 (2026-12-08, "Do whats better", decided by the Swipe And Play session): the studio's
 * play frame may compile code at run time, because live editing and the AI maker cannot turn every keystroke and fix into
 * an uploaded file. Only on `/studio-play/*`, a page the studio frames `sandbox="allow-scripts"` alone (an opaque origin:
 * no storage, no cookies, no sign-in, nothing of the web origin), which talks to the studio by `postMessage` only. Its
 * fetches reach this origin and `data:`/`blob:` URLs (the studio hands the assets in) and no other origin; `worker-src`
 * stays `'none'` (the studio refuses Draco models, as the export does). The web origin and `/builds/*` never get it.
 */
export const STUDIO_PLAY_SCRIPT_SRC = "'unsafe-eval'";

/**
 * The merge (2026-12-08, the mMiner session's MOVE.md, ask 1): the play frame's pages carry their own sandbox. The
 * studio's full-screen play is a top-level tab (opened with `window.open`, no iframe sandbox), and `frame-ancestors`
 * does not cover a page another site opens: without this it would run with the game origin's own origin (the games'
 * saves in its storage), and any site could open it and hand it a game. With it every `/studio-play/*` page, framed or
 * not, gets an opaque origin, as the framed play test already does. Header-only (a `<meta>` policy ignores it).
 */
export const STUDIO_PLAY_SANDBOX = ['allow-scripts', 'allow-pointer-lock'] as const;

/**
 * The merge's `/u/*` (2026-12-08): a published studio game's own sandbox, in its page's policy (`studioGameHeaders` in
 * `headers.ts`). The same flags as the feed's frame for other people's games (`THIRD_PARTY_SANDBOX` in
 * `apps/web/src/game/GameHost.tsx`), so a studio game runs alike framed in the feed or opened on its own address: an
 * opaque origin either way. Anyone with an account may publish one. Header-only (a `<meta>` policy ignores it).
 */
export const STUDIO_GAME_SANDBOX = ['allow-scripts'] as const;

export function cspDirectives({ feedOrigins, dev, gamesOrigin = null, supabaseOrigin = null, mediaOrigin = null, build = false, studioPlay = false }: CspOptions): Record<string, string[]> {
  if (build && studioPlay) throw new Error('a page is a build or the studio play frame, not both');
  const feeds = [...new Set(feedOrigins)];
  const media = mediaOrigin ? [mediaOrigin] : [];
  const self = ["'self'", ...(gamesOrigin ? [gamesOrigin] : [])];
  const devSocket = dev ? [DEV_SELF_ORIGIN.replace(/^http/, 'ws')] : [];
  return {
    'default-src': self,
    'script-src': build ? [...self, BUILD_SCRIPT_SRC] : studioPlay ? [...self, STUDIO_PLAY_SCRIPT_SRC] : self,
    'style-src': dev ? [...self, "'unsafe-inline'"] : self,
    'img-src': [...self, 'data:', ...(build || studioPlay ? ['blob:'] : []), ...feeds, ...media],
    'media-src': [...self, 'blob:', ...(studioPlay ? ['data:'] : []), ...feeds, ...media],
    'connect-src': studioPlay
      ? [...self, 'data:', 'blob:', ...devSocket]
      : [...self, ...feeds, ...(supabaseOrigin ? [supabaseOrigin] : []), ...media, ...devSocket],
    'font-src': self,
    'worker-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-src': dev ? ["'self'"] : ["'none'"],
    'frame-ancestors': dev ? ["'self'", ...feeds] : feeds,
    ...(studioPlay ? { sandbox: [...STUDIO_PLAY_SANDBOX] } : {}),
  };
}

/** The directives a `<meta>` policy cannot carry (CSP3: they are ignored there). */
const HEADER_ONLY = ['frame-ancestors', 'sandbox'];

export function cspHeader(options: CspOptions, { frameAncestors = true } = {}): string {
  return Object.entries(cspDirectives(options))
    .filter(([name]) => frameAncestors || !HEADER_ONLY.includes(name))
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

/**
 * The feed origins of a comma-separated list: the build's `VITE_HOST_ORIGINS` (vite.config.ts) and, since the merge's
 * `/u/*` (2026-12-08), the games function's `HOST_ORIGINS` (`apps/games/wrangler.toml`, `src/studioGames.ts`), read
 * the same way so both make the same policy: trimmed, without trailing slashes, empty entries dropped.
 */
export function originListFrom(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Step 23: the Supabase origin the game origin may connect to (nothing on it does yet; the signed
 * scores of docs/challenges.md will), from `VITE_SUPABASE_URL`: this app's env, else the web app's
 * (`apps/web/.env.local`, so one file configures both). Null when it is missing, not https (http only
 * for localhost), `VITE_SUPABASE_OFF` is set (the e2e) or the mode is test or lint: the same rules as
 * `supabaseConfig` in apps/web/src/supabase/client.ts.
 */
export function supabaseOriginFrom(env: Record<string, string | undefined>, mode: string): string | null {
  if (/^(1|true|yes|on)$/i.test(env.VITE_SUPABASE_OFF?.trim() ?? '') || mode === 'test' || mode === 'lint') return null;
  const raw = env.VITE_SUPABASE_URL?.trim();
  if (!raw || !env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()) return null;
  try {
    const url = new URL(raw);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null;
  } catch {
    return null;
  }
}
