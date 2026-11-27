import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
// By relative path: a config cannot load a workspace package's TypeScript (`@sap/shared` stays external).
import { mediaConfig } from '../../packages/shared/src/media';
import { cspHeader, supabaseOriginFrom, type CspOptions } from './src/csp';
import { BUILDS_PATH, headersFile, headersFor, matchesPath } from './src/headers';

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
// Step 40: the production headers moved to src/headers.ts (one source for `_headers`, the preview server and
// the developer checker's local game origin); re-exported here for the callers of this file.
export { ASSETS_CACHE_CONTROL, REVALIDATE_CACHE_CONTROL, REVALIDATE_PATHS, SEARCH_INDEXING, headersFile, headersFor } from './src/headers';
/** Step 42: the dev fixtures (`public/dev/`: test games, the scroll fixture) are for the dev server only and are dropped from every build. */
export const DEV_FIXTURES_DIR = 'dev';

// The policy itself lives in src/csp.ts since step 28 (unit-tested there); re-exported for the callers of this file.
export { cspDirectives, cspHeader, supabaseOriginFrom, type CspOptions } from './src/csp';

function feedOriginsFrom(env: Record<string, string>): string[] {
  const listed = (env.VITE_HOST_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return listed.length ? listed : [DEV_WEB_ORIGIN];
}

function csp(feedOrigins: string[], supabaseOrigin: string | null, mediaOrigin: string | null): Plugin {
  const production = { feedOrigins, dev: false, supabaseOrigin, mediaOrigin };
  const development = { feedOrigins, dev: true, supabaseOrigin, mediaOrigin };
  const middleware =
    (options: CspOptions): Connect.NextHandleFunction =>
    (req, res, next) => {
      if (options.dev) {
        // Step 41: a third-party build's pages get its own policy (WebAssembly allowed), as in production; CORS
        // in dev is Vite's `cors` (DEV_CORS: localhost and the opaque origin `null`).
        res.setHeader('Content-Security-Policy', cspHeader({ ...options, build: matchesPath(BUILDS_PATH, req.url ?? '/') }));
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      } else {
        // The preview server answers like production (`dist/_headers`): the hashed bundle cached for a
        // year and readable by an opaque-origin build page (step 21; module scripts are CORS requests).
        for (const [name, value] of Object.entries(headersFor(req.url ?? '/', options))) res.setHeader(name, value);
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
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(production) });
    },
  };
}

/**
 * Third-party builds (step 21): pages on this origin under `/builds/<id>/`. The feed frames them with
 * `sandbox="allow-scripts"` alone, so their documents have an opaque origin and every module script or
 * stylesheet they load is a CORS request with `Origin: null`. Since step 40 a build is a folder of the
 * developer's own files under `public/builds/<id>/`, copied as is (Pop Parade, the reference build on the
 * SDK, is one): `BUILD_PAGES` lists Vite-built build pages, none today.
 */
export const BUILD_PAGES: Record<string, string> = {};
/** Step 40: the folder of the developer builds the game origin serves as they are (`/builds/<id>/`). */
export const PUBLIC_BUILDS_DIR = 'builds';

/**
 * Step 40: the dev server serves a public build's folder at `/builds/<id>/` (its `index.html`), as
 * Cloudflare Pages and the preview server do; Vite's dev server only looks for folder pages in the root.
 */
function publicBuildPages(): Plugin {
  return {
    name: 'sap:public-builds',
    configureServer(server) {
      const publicDir = server.config.publicDir;
      server.middlewares.use((req, _res, next) => {
        const match = /^\/builds\/([a-z0-9][a-z0-9-]*)\/(\?.*)?$/.exec(req.url ?? '');
        if (match && publicDir && existsSync(resolve(publicDir, PUBLIC_BUILDS_DIR, match[1] ?? '', 'index.html'))) req.url = `/builds/${match[1]}/index.html${match[2] ?? ''}`;
        next();
      });
    },
  };
}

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
/** v2.0 step 4: the deck fixtures of `@sap/deck`, served in dev only (see `deckFixtures`). */
const DECK_FIXTURES_DIR = fileURLToPath(new URL('../../packages/deck/fixtures', import.meta.url));
export const DECK_FIXTURES_PATH = '/dev/decks/';

/**
 * v2.0 step 4 (`e2runtm`): the v2 player plays the deck fixtures (`packages/deck/fixtures/<name>.json`) at
 * `/dev/decks/<name>.json` on the DEV server only (`apply: 'serve'`): the runtime's e2e and a hand test boot
 * them there; nothing is copied, no catalog entry exists and no build or deploy carries them (the first real
 * decks are step 10's).
 */
function deckFixtures(): Plugin {
  return {
    name: 'sap:deck-fixtures',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // v2.0 step 10: the five proven loops live in `fixtures/loops/` (`/dev/decks/loops/<name>.json`).
        // v2.0 step 11: the Control swap's pair (the runner and the slingshot) in `fixtures/swap/`.
        // v2.0 step 18: the card kinds' decks (Aim, Beat, Ask, Tell, Dress) in `fixtures/cards/`.
        // v2.0 step 20c: the catalog's mixed decks in `fixtures/catalog/`.
        // v2.0 step 21: the progression stickers' test deck in `fixtures/progress/`.
        const match = /^\/dev\/decks\/((?:(?:loops|swap|cards|catalog|progress)\/)?[a-z][a-z0-9-]*)\.json(?:\?.*)?$/.exec(req.url ?? '');
        const file = match ? resolve(DECK_FIXTURES_DIR, `${match[1]}.json`) : null;
        if (!file || !existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(file));
      });
    },
  };
}

/** v2.0 step 7: the packs, as the web app serves them (`apps/web/public/packs`), for the fixtures in dev only. */
const PACKS_DIR = fileURLToPath(new URL('../web/public/packs', import.meta.url));
const PACK_TYPES: Readonly<Record<string, string>> = { json: 'application/json', webp: 'image/webp', wav: 'audio/wav', mp3: 'audio/mpeg' };

/**
 * v2.0 step 7 (`e2asset`): a deck fixture served at `/dev/decks/` resolves its pack against this origin, so the DEV
 * server answers `/packs/<id>/<file>` and `/packs/packs.json` from the web app's public folder (the files the feed
 * origin serves in production under `/packs/*`). Serve only, like `deckFixtures`: nothing is copied into the build.
 */
function packFiles(): Plugin {
  return {
    name: 'sap:pack-files',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/packs\/((?:[a-z0-9-]+\/)?[a-z0-9-]+\.(json|webp|wav|mp3))(?:\?.*)?$/.exec(req.url ?? '');
        const file = match ? resolve(PACKS_DIR, match[1] ?? '') : null;
        if (!file || !match || !existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Content-Type', PACK_TYPES[match[2] ?? ''] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(file));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const feedOrigins = feedOriginsFrom(env);
  const supabaseEnv = env.VITE_SUPABASE_URL ? env : { ...loadEnv(mode, WEB_DIR, 'VITE_SUPABASE_'), ...env };
  // Step 28: the media bucket, from this app's env or else the web app's (one file configures both), under
  // the feed's rules (off in test and lint builds and with VITE_MEDIA_OFF). The player reads the base the
  // define below gives it and the CSP lets that origin in (img-src, media-src, connect-src) and no other.
  const media = mediaConfig({ ...loadEnv(mode, WEB_DIR, 'VITE_MEDIA_'), ...env, MODE: mode });
  return {
    plugins: [csp(feedOrigins, supabaseOriginFrom(supabaseEnv, mode), media?.origin ?? null), publicBuildPages(), deckFixtures(), packFiles(), dropDevFixtures()],
    define: { 'import.meta.env.VITE_MEDIA_BASE': JSON.stringify(media?.base ?? '') },
    server: { port: 5174, strictPort: true, cors: DEV_CORS },
    preview: { port: 5174, strictPort: true, cors: DEV_CORS },
    build: { rollupOptions: { input: { index: 'index.html', play: 'play/index.html', ...BUILD_PAGES } } },
  };
});
