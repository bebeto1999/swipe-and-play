import { cpSync, createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
// By relative path: a config cannot load a workspace package's TypeScript (`@sap/shared` stays external).
import { contentTypeOf } from '../../packages/shared/src/contentTypes';
import { mediaConfig } from '../../packages/shared/src/media';
import { cspHeader, originListFrom, supabaseOriginFrom, type CspOptions } from './src/csp';
import { BUILDS_PATH, STUDIO_PLAY_PATH, headersFile, headersFor, matchesPath, withPolicyMark } from './src/headers';
import { withKeeper, withOwnFiles } from './src/keeper';

/**
 * The game origin: third-party builds (/builds/<id>/, step 21; the feed frames them with
 * `sandbox="allow-scripts"` alone) and a plain landing page. It is a separate origin from the feed
 * (5173) so the iframe sandbox stays cross-origin. 2026-12-07 (the owner's decision): the engine player
 * page (/play/) went with the old engine. The merge (2026-12-08): the new engine has no player page; its
 * studio's play frame is /studio-play/ (below) and a published studio game is a build at /u/<id>/ (the
 * `/u/*` function, src/studioGames.ts), framed by the feed like any build.
 *
 * Every page here carries a Content-Security-Policy (docs/game-host.md): scripts, styles and fonts
 * from this origin only, images and fetches from this origin and the feed origins (the catalog
 * lives there), no plugins, no forms, and `frame-ancestors` limited to the feed origins, so no
 * other site can embed a game. The feed origins are `VITE_HOST_ORIGINS` (comma-separated, the same
 * variable the feed's bridge reads) plus the dev feed origin when unset.
 *
 * Dev adds what Vite needs and nothing more: inline styles (the HMR client injects <style> tags and
 * the error overlay), its WebSocket, and 'self' as a frame ancestor. The build gets the strict policy twice: as a <meta> in each page (so a
 * misconfigured host still has the resource rules; frame-ancestors is header-only by spec) and in
 * dist/_headers, the file Cloudflare Pages reads, for the whole header. `vite preview` sends the
 * production header.
 */
const DEV_WEB_ORIGIN = 'http://localhost:5173'; // DEV_ORIGINS.web in @sap/shared (this file runs in Node)
/** This origin's own address, named in the policy for Safari (src/csp.ts): `VITE_GAMES_ORIGIN` (scripts/deploy.mjs), else the dev and preview servers'. */
const DEV_GAMES_ORIGIN = 'http://localhost:5174';
// Step 40: the production headers moved to src/headers.ts (one source for `_headers`, the preview server and
// the developer checker's local game origin); re-exported here for the callers of this file.
export { ASSETS_CACHE_CONTROL, REVALIDATE_CACHE_CONTROL, REVALIDATE_PATHS, SEARCH_INDEXING, headersFile, headersFor } from './src/headers';

// The policy itself lives in src/csp.ts since step 28 (unit-tested there); re-exported for the callers of this file.
export { cspDirectives, cspHeader, supabaseOriginFrom, type CspOptions } from './src/csp';

function feedOriginsFrom(env: Record<string, string>): string[] {
  // The merge (/u/*): the list is read by src/csp.ts, as the games function reads its HOST_ORIGINS.
  const listed = originListFrom(env.VITE_HOST_ORIGINS);
  return listed.length ? listed : [DEV_WEB_ORIGIN];
}

function csp(feedOrigins: string[], gamesOrigin: string, supabaseOrigin: string | null, mediaOrigin: string | null): Plugin {
  const production = { feedOrigins, dev: false, gamesOrigin, supabaseOrigin, mediaOrigin };
  const development = { feedOrigins, dev: true, gamesOrigin, supabaseOrigin, mediaOrigin };
  const middleware =
    (options: CspOptions): Connect.NextHandleFunction =>
    (req, res, next) => {
      if (options.dev) {
        // Step 41: a third-party build's pages get its own policy (WebAssembly allowed), as in production; CORS
        // in dev is Vite's `cors` (DEV_CORS: localhost and the opaque origin `null`).
        // The merge: the studio's play frame gets its own policy too ('unsafe-eval', data:/blob:).
        res.setHeader('Content-Security-Policy', cspHeader({ ...options, build: matchesPath(BUILDS_PATH, req.url ?? '/'), studioPlay: matchesPath(STUDIO_PLAY_PATH, req.url ?? '/') }));
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      } else {
        // The preview server answers like production (`dist/_headers`): the hashed bundle cached for a
        // year and readable by an opaque-origin build page (step 21; module scripts are CORS requests).
        for (const [name, value] of Object.entries(headersFor(req.url ?? '/', options))) res.setHeader(name, value);
      }
      next();
    };
  let outDir = 'dist';
  return {
    name: 'sap:csp',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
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
    // Every framed page carries a mark of its policy (`withPolicyMark`), once the other plugins have written theirs.
    closeBundle() {
      for (const [folder, path] of [
        [PUBLIC_BUILDS_DIR, BUILDS_PATH],
        ['studio-play', STUDIO_PLAY_PATH],
      ] as const) {
        const dir = join(outDir, folder);
        if (!existsSync(dir)) continue;
        const policy = headersFor(path.slice(0, -1), production)['Content-Security-Policy'] ?? '';
        for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
          if (file.endsWith('.html')) writeFileSync(join(dir, file), withPolicyMark(readFileSync(join(dir, file), 'utf8'), policy));
        }
      }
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
 * Part 6 ("Share my run"): every catalog build's page gets the game origin's rolling recorder (src/keeper.ts
 * `withKeeper`): written into `<outDir>/builds/<id>/index.html` when the game origin is built (the files under
 * public/builds/ stay the developer's own; the preview server serves that build), and added by the dev server as it
 * serves a page.
 */
function keeperPages(): Plugin {
  const serve = (dir: string | undefined): Connect.NextHandleFunction => (req, res, next) => {
    const url = (req.url ?? '').split(/[?#]/, 1)[0] ?? '';
    const match = /^\/builds\/([a-z0-9][a-z0-9-]*)\/(?:index\.html)?$/.exec(url);
    if (!match || !dir || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    const file = resolve(dir, PUBLIC_BUILDS_DIR, match[1] ?? '', 'index.html');
    if (!existsSync(file)) return next();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    // This answer ends before Vite's own CORS middleware runs: the same answer it gives (DEV_CORS: localhost and `null`).
    const origin = req.headers.origin;
    if (typeof origin === 'string' && DEV_CORS.origin.some((allowed) => (typeof allowed === 'string' ? allowed === origin : allowed.test(origin)))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.end(req.method === 'HEAD' ? undefined : withOwnFiles(withKeeper(readFileSync(file, 'utf8'))));
  };
  return {
    name: 'sap:keeper',
    configureServer: (server) => void server.middlewares.use(serve(server.config.publicDir || undefined)),
    writeBundle(options) {
      const dir = join(options.dir ?? 'dist', PUBLIC_BUILDS_DIR);
      if (!existsSync(dir)) return;
      for (const id of readdirSync(dir)) {
        const page = join(dir, id, 'index.html');
        if (existsSync(page)) writeFileSync(page, withOwnFiles(withKeeper(readFileSync(page, 'utf8'))));
      }
    },
  };
}

/**
 * The merge (2026-12-08, docs/merge-mminer.md step 5): the mMiner studio's play frame, `packages/mminer/dist-play/`
 * (`npm run dist -w @sap/mminer`), served at `/studio-play/` (`STUDIO_PLAY_PATH`: its own policy and CORS, src/headers.ts).
 * The build copies it into `<outDir>/studio-play/` and fails without it (a game origin without the play frame would
 * leave the studio unable to play anything); the dev server serves the folder itself. The preview server serves the build.
 */
export const STUDIO_PLAY_DIR = fileURLToPath(new URL('../../packages/mminer/dist-play', import.meta.url));

function studioPlayFrame(): Plugin {
  return {
    name: 'sap:studio-play',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split(/[?#]/, 1)[0] ?? '';
        if (!url.startsWith('/studio-play/')) return next();
        let rel: string;
        try {
          rel = decodeURIComponent(url.slice('/studio-play/'.length)) || 'index.html';
        } catch {
          return next();
        }
        const file = normalize(join(STUDIO_PLAY_DIR, rel));
        if (!file.startsWith(STUDIO_PLAY_DIR + sep) || !existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(existsSync(STUDIO_PLAY_DIR) ? `Not found: ${url}` : 'The play frame is not built: npm run dist -w @sap/mminer');
          return;
        }
        // The policy was set by sap:csp (studioPlay); CORS as in production (the frame runs as the opaque origin null).
        // The one Content-Type map (`@sap/shared` `contentTypeOf`; the merge's step 9: this file kept its own until then).
        res.setHeader('Content-Type', contentTypeOf(file));
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Access-Control-Allow-Origin', '*');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      if (!existsSync(join(STUDIO_PLAY_DIR, 'index.html')) || !existsSync(join(STUDIO_PLAY_DIR, 'tools.html'))) {
        throw new Error('packages/mminer/dist-play is missing: run `npm run dist -w @sap/mminer` before building the game origin');
      }
      cpSync(STUDIO_PLAY_DIR, join(options.dir ?? 'dist', 'studio-play'), { recursive: true });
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

const WEB_DIR = fileURLToPath(new URL('../web', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const feedOrigins = feedOriginsFrom(env);
  const supabaseEnv = env.VITE_SUPABASE_URL ? env : { ...loadEnv(mode, WEB_DIR, 'VITE_SUPABASE_'), ...env };
  // Step 28: the media bucket, from this app's env or else the web app's (one file configures both), under
  // the feed's rules (off in test and lint builds and with VITE_MEDIA_OFF). The CSP lets that origin in
  // (img-src, media-src, connect-src) and no other.
  const media = mediaConfig({ ...loadEnv(mode, WEB_DIR, 'VITE_MEDIA_'), ...env, MODE: mode });
  return {
    plugins: [csp(feedOrigins, originListFrom(env.VITE_GAMES_ORIGIN)[0] ?? DEV_GAMES_ORIGIN, supabaseOriginFrom(supabaseEnv, mode), media?.origin ?? null), publicBuildPages(), keeperPages(), studioPlayFrame()],
    server: { port: 5174, strictPort: true, cors: DEV_CORS },
    preview: { port: 5174, strictPort: true, cors: DEV_CORS },
    build: { rollupOptions: { input: { index: 'index.html', ...BUILD_PAGES } } },
  };
});
