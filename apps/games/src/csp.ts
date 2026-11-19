/**
 * The game origin's Content-Security-Policy (step 8; docs/game-host.md "The CSP on the game origin").
 * Node-safe and pure: `apps/games/vite.config.ts` uses it for the dev and preview servers, each built
 * page's `<meta>` and `dist/_headers`; moved here from the config in step 28 so it is unit-tested
 * (`csp.test.ts`). Nothing in the pages imports it.
 *
 * Scripts, styles and fonts from this origin only; images, media and fetches from this origin and the
 * feed origins (the catalog and the library live there), and since step 28 from the media bucket's
 * origin (`VITE_MEDIA_BASE`: the library's pictures and sounds load from R2) and nothing broader; no
 * plugins, no forms; `frame-ancestors` limited to the feed origins, so no other site can embed a game.
 */

const DEV_SELF_ORIGIN = 'http://localhost:5174';

export interface CspOptions {
  feedOrigins: string[];
  dev: boolean;
  /** Step 23: the Supabase project's origin (`VITE_SUPABASE_URL`), added to connect-src and nowhere else; null when Supabase is off. */
  supabaseOrigin?: string | null;
  /** Step 28: the media bucket's origin (`VITE_MEDIA_BASE`), added to img-src, media-src and connect-src; null when media is local. */
  mediaOrigin?: string | null;
  /**
   * Step 41: the policy of a third-party build's pages (`/builds/*`, `BUILDS_PATH` in `headers.ts`): the same
   * policy plus `BUILD_SCRIPT_SRC` in script-src, so a Unity WebGL or Godot web export can compile its
   * WebAssembly. Never for the engine player (`/play/`) or any other page of the origin.
   */
  build?: boolean;
}

/**
 * Step 41, the owner's decision ("Allow it", 2026-11-19): WebAssembly for submitted games, limited to their
 * sandbox. A build page runs in `sandbox="allow-scripts"` alone (an opaque origin: no storage, no cookies,
 * no same-origin access to the game origin or the feed), so compiling WebAssembly there reaches nothing the
 * page's own scripts could not; `'wasm-unsafe-eval'` allows WebAssembly compilation only, never `eval` or
 * `new Function`. The engine player keeps `script-src 'self'` exactly as before.
 */
export const BUILD_SCRIPT_SRC = "'wasm-unsafe-eval'";

export function cspDirectives({ feedOrigins, dev, supabaseOrigin = null, mediaOrigin = null, build = false }: CspOptions): Record<string, string[]> {
  const feeds = [...new Set(feedOrigins)];
  const media = mediaOrigin ? [mediaOrigin] : [];
  return {
    'default-src': ["'self'"],
    'script-src': build ? ["'self'", BUILD_SCRIPT_SRC] : ["'self'"],
    'style-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'img-src': ["'self'", 'data:', ...feeds, ...media],
    'media-src': ["'self'", 'blob:', ...feeds, ...media],
    'connect-src': ["'self'", ...feeds, ...(supabaseOrigin ? [supabaseOrigin] : []), ...media, ...(dev ? [DEV_SELF_ORIGIN.replace(/^http/, 'ws')] : [])],
    'font-src': ["'self'"],
    'worker-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-src': dev ? ["'self'"] : ["'none'"],
    'frame-ancestors': dev ? ["'self'", ...feeds] : feeds,
  };
}

export function cspHeader(options: CspOptions, { frameAncestors = true } = {}): string {
  return Object.entries(cspDirectives(options))
    .filter(([name]) => frameAncestors || name !== 'frame-ancestors')
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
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
