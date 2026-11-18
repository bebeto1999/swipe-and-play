import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';

/**
 * The game origin: the engine player page (/play/) and third-party builds (/builds/<id>/, step 21;
 * the feed frames them with `sandbox="allow-scripts"` alone). It is a separate origin from the feed
 * (5173) so the iframe sandbox stays cross-origin.
 *
 * Every page here carries a Content-Security-Policy (docs/game-host.md): scripts, styles and fonts
 * from this origin only, images and fetches from this origin and the feed origins (the catalog
 * lives there), no plugins, no forms, and `frame-ancestors` limited to the feed origins, so no
 * other site can embed a game. The feed origins are `VITE_HOST_ORIGINS` (comma-separated, the same
 * variable play.ts reads) plus the dev feed origin when unset.
 *
 * Dev adds what Vite needs and nothing more: inline styles (the HMR client injects <style> tags and
 * the error overlay), its WebSocket, and 'self' as a frame ancestor for the dev fixture
 * public/dev/scroll.html. The build gets the strict policy twice: as a <meta> in each page (so a
 * misconfigured host still has the resource rules; frame-ancestors is header-only by spec) and in
 * dist/_headers, the file Cloudflare Pages reads, for the whole header. `vite preview` sends the
 * production header.
 */
const DEV_WEB_ORIGIN = 'http://localhost:5173'; // DEV_ORIGINS.web in @sap/shared (this file runs in Node)
const DEV_SELF_ORIGIN = 'http://localhost:5174';
/** The built runtime bundle (`/assets/*`, hashed file names from Vite): cached for a year, immutable (step 11). */
export const ASSETS_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** Step 42: the pages (HTML) are revalidated on every load; Pages serves `play/index.html` at `/play/`. */
export const REVALIDATE_CACHE_CONTROL = 'no-cache';
export const REVALIDATE_PATHS = ['/', '/play/', '/builds/*'] as const;
/**
 * Step 42: not indexed until the owner decides to launch (`X-Robots-Tag: noindex` on every path and a
 * disallow-all `public/robots.txt`; the feed's twin is `SEARCH_INDEXING` in apps/web/src/hosting/headers.ts;
 * docs/deploy.md "Not indexed yet").
 */
export const SEARCH_INDEXING = false;
/** Step 42: the dev fixtures (`public/dev/`: test games, the scroll fixture) are for the dev server only and are dropped from every build. */
export const DEV_FIXTURES_DIR = 'dev';

interface CspOptions {
  feedOrigins: string[];
  dev: boolean;
  /** Step 23: the Supabase project's origin (`VITE_SUPABASE_URL`), added to connect-src and nowhere else; null when Supabase is off. */
  supabaseOrigin?: string | null;
}

export function cspDirectives({ feedOrigins, dev, supabaseOrigin = null }: CspOptions): Record<string, string[]> {
  const feeds = [...new Set(feedOrigins)];
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    'style-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'img-src': ["'self'", 'data:', ...feeds],
    'media-src': ["'self'", 'blob:', ...feeds],
    'connect-src': ["'self'", ...feeds, ...(supabaseOrigin ? [supabaseOrigin] : []), ...(dev ? [DEV_SELF_ORIGIN.replace(/^http/, 'ws')] : [])],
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

function feedOriginsFrom(env: Record<string, string>): string[] {
  const listed = (env.VITE_HOST_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return listed.length ? listed : [DEV_WEB_ORIGIN];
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

function csp(feedOrigins: string[], supabaseOrigin: string | null): Plugin {
  const production = { feedOrigins, dev: false, supabaseOrigin };
  const development = { feedOrigins, dev: true, supabaseOrigin };
  const middleware =
    (options: CspOptions): Connect.NextHandleFunction =>
    (req, res, next) => {
      res.setHeader('Content-Security-Policy', cspHeader(options));
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // The built bundle is content-hashed: the preview server caches it like production does, and
      // lets an opaque-origin build page (step 21) load it (module scripts are CORS requests).
      if (!options.dev && req.url?.startsWith('/assets/')) {
        res.setHeader('Cache-Control', ASSETS_CACHE_CONTROL);
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
      next();
    };
  return {
    name: 'sap:csp',
    configureServer: (server) => void server.middlewares.use(middleware(development)),
    configurePreviewServer: (server) => void server.middlewares.use(middleware(production)),
    transformIndexHtml: {
      order: 'pre',
      handler: (_html, ctx) =>
        ctx.server
          ? []
          : [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: cspHeader(production, { frameAncestors: false }) }, injectTo: 'head-prepend' }],
    },
    generateBundle() {
      const lines = [
        '# Headers for the game origin (Cloudflare Pages format). Generated by apps/games/vite.config.ts; see docs/game-host.md',
        '# and docs/deploy.md. No header is set by two rules that can match one path (Pages would join the values).',
        '# Pages adds Access-Control-Allow-Origin: * everywhere: detached on /*, set again on /assets/* only.',
        '/*',
        `  Content-Security-Policy: ${cspHeader(production)}`,
        '  Cross-Origin-Resource-Policy: cross-origin',
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: no-referrer',
        ...(SEARCH_INDEXING ? [] : ['  X-Robots-Tag: noindex']),
        '  ! Access-Control-Allow-Origin',
        '',
        '# The pages (the player, the third-party builds, the origin page): revalidated on every load, so a deploy is picked up at once.',
        ...REVALIDATE_PATHS.flatMap((path) => [path, `  Cache-Control: ${REVALIDATE_CACHE_CONTROL}`, '']),
        '# The runtime bundle: hashed file names, so it is cached for a year (the feed caches it once for every engine game).',
        '# Readable from any origin: a third-party build page runs sandboxed (opaque origin "null") and loads its module scripts with CORS.',
        '/assets/*',
        `  Cache-Control: ${ASSETS_CACHE_CONTROL}`,
        '  Access-Control-Allow-Origin: *',
        '',
      ];
      this.emitFile({ type: 'asset', fileName: '_headers', source: lines.join('\n') });
    },
  };
}

/**
 * Third-party builds (step 21): pages on this origin under `/builds/<id>/`, each its own entry. The
 * feed frames them with `sandbox="allow-scripts"` alone, so their documents have an opaque origin and
 * every module script or stylesheet they load is a CORS request with `Origin: null`.
 */
export const BUILD_PAGES: Record<string, string> = { 'pop-parade': 'builds/pop-parade/index.html' };

/**
 * CORS for the opaque-origin build pages (step 21): Vite's default dev allow-list (localhost
 * origins) plus `null`, the origin of a sandboxed document, so a build's module scripts load in its
 * sandboxed frame. Production sends `Access-Control-Allow-Origin: *` on `/assets/*` (public,
 * hashed, immutable code) from `_headers` and the preview server.
 */
export const DEV_CORS = { origin: [/^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/, 'null'] };

/**
 * Step 42: Vite copies all of `public/` into the build; the dev fixtures (`public/dev/`, used by the
 * e2e and by hand on the dev server only) do not belong on the deployed game origin (a broken test
 * game, a scroll fixture whose frame the production CSP refuses). Removed from the output after it is written.
 */
function dropDevFixtures(): Plugin {
  let outDir = '';
  return {
    name: 'sap:drop-dev-fixtures',
    apply: 'build',
    configResolved: (config) => void (outDir = resolve(config.root, config.build.outDir)),
    closeBundle: () => rmSync(resolve(outDir, DEV_FIXTURES_DIR), { recursive: true, force: true }),
  };
}

const WEB_DIR = fileURLToPath(new URL('../web', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const feedOrigins = feedOriginsFrom(env);
  const supabaseEnv = env.VITE_SUPABASE_URL ? env : { ...loadEnv(mode, WEB_DIR, 'VITE_SUPABASE_'), ...env };
  return {
    plugins: [csp(feedOrigins, supabaseOriginFrom(supabaseEnv, mode)), dropDevFixtures()],
    server: { port: 5174, strictPort: true, cors: DEV_CORS },
    preview: { port: 5174, strictPort: true, cors: DEV_CORS },
    build: { rollupOptions: { input: { index: 'index.html', play: 'play/index.html', ...BUILD_PAGES } } },
  };
});
