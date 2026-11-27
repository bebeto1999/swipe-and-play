import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { supabaseConfig } from './src/supabase/client';
import { ASSETS_CACHE_CONTROL, catalogHeaders, feedHeadersFile, isSharedData, metaCsp } from './src/hosting/headers';
import { mediaRuntimeCaching } from './src/hosting/sw';
import { CATALOG_V2_BASE, catalogV2Build } from './src/catalog/gateRules';
// By relative path: a config cannot load a workspace package's TypeScript (`@sap/shared` stays external).
import { mediaConfig } from '../../packages/shared/src/media';
// v2.0 step 21c: the exported game's player, bundled by esbuild (node only).
import { buildExportPlayer } from '../../packages/runtime/src/export/build';

/**
 * The catalog (`/catalog/*`: game JSON, index and assets) is public data read by the game
 * origin's player page, another origin: it needs CORS. Dev and preview servers add the headers
 * here; the build writes the same into `dist/_headers` for the production host (Cloudflare Pages,
 * step 42: `feedHeadersFile`, which also carries the feed's CSP header, the security headers and
 * the noindex rule; docs/deploy.md).
 *
 * Caching (step 11): the feed prefetches the next card's JSON and assets so the player's own
 * requests hit the HTTP cache. For one cached copy to serve both origins the response must not
 * `Vary: Origin` (the allow-origin is `*`, not an echo, so nothing varies) and must be cacheable:
 * `CATALOG_CACHE_CONTROL` gives it a short freshness with revalidation (the catalog changes when
 * creators publish). The built shell's hashed `/assets/*` are immutable (`ASSETS_CACHE_CONTROL`,
 * preview and production; dev serves source modules with its own no-cache + ETag).
 *
 * The built-in asset library (step 19, `/library/*`: `library.json` and the pictures and sounds the
 * games name) is the same kind of data, read by the same player: it gets the same headers, and the
 * same place outside the precache.
 *
 * The header helpers live in `src/hosting/headers.ts` (step 42, unit-tested), re-exported here.
 */
export { ASSETS_CACHE_CONTROL, CATALOG_CACHE_CONTROL, SHARED_DATA_PATHS, catalogHeaders, connectSrc, isSharedData } from './src/hosting/headers';

/** The dev game origin (`DEV_ORIGINS.games` in @sap/shared; this file runs in Node). */
const DEV_GAMES_ORIGIN = 'http://localhost:5174';

function catalogCors(): Plugin {
  const headers =
    (built: boolean): Connect.NextHandleFunction =>
    (req, res, next) => {
      if (isSharedData(req.url)) {
        for (const [name, value] of Object.entries(catalogHeaders())) res.setHeader(name, value);
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
      } else if (built && req.url?.startsWith('/assets/')) {
        res.setHeader('Cache-Control', ASSETS_CACHE_CONTROL);
      }
      next();
    };
  return {
    name: 'sap:catalog-cors',
    configureServer: (server) => void server.middlewares.use(headers(false)),
    configurePreviewServer: (server) => void server.middlewares.use(headers(true)),
  };
}

/**
 * Step 23: where the built feed may connect (`connectSrc`: `'self'` plus the Supabase project of the
 * env), as a `<meta>` in the built index.html; the dev server stays unrestricted. Step 42: the build
 * also writes `_headers` (`feedHeadersFile`): the feed's CSP header (the same `connect-src`, frames
 * from the game origin only, nobody frames the feed), the security headers, the noindex rule and the
 * caching of every path, for Cloudflare Pages. Step 28: the `<meta>` carries `img-src` and `media-src` too
 * (`metaCsp`), and every resource directive names the media bucket's origin when the build reads from R2.
 */
function connectCsp(supabaseOrigin: string | null, gamesOrigin: string, mediaOrigin: string | null): Plugin {
  return {
    name: 'sap:connect-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: metaCsp(supabaseOrigin, mediaOrigin) }, injectTo: 'head-prepend' }],
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: feedHeadersFile({ gamesOrigin, supabaseOrigin, mediaOrigin }) });
    },
  };
}


/**
 * v2.0 step 20 (`e2catlg`): the gated catalog's files (`apps/web/catalog-v2/`, written by `npm run catalog`) at
 * `/catalog/v2/*`. The DEV server always answers them (the app reads them only on a page with `?catalog=v2`:
 * `src/catalog/gate.ts`); a BUILD carries them only with `VITE_SAP_V2_CATALOG=1` or in the design lint's build. A build
 * without the flag refuses to finish if anything of the gated catalog reached its output: a file under `catalog/v2/`, or a
 * chunk naming it (the gated code is folded away there, so its URL must not be in any chunk). `catalogCors()` gives the
 * files the catalog's CORS headers (the game origin's player reads the decks).
 */
const CATALOG_V2_DIR = fileURLToPath(new URL('./catalog-v2', import.meta.url));
/** The deck media step: the decks' media under `catalog-v2/assets/<id>/` and the types the dev server answers them with. */
const CATALOG_V2_MEDIA_TYPES: Readonly<Record<string, string>> = { svg: 'image/svg+xml', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };
function catalogV2(on: boolean): Plugin {
  // The JSON at the top and (the deck media step) every deck's media under assets/<id>/, as paths under the folder.
  const files = () => {
    if (!existsSync(CATALOG_V2_DIR)) return [];
    const top = readdirSync(CATALOG_V2_DIR).filter((f) => f.endsWith('.json'));
    const assets = join(CATALOG_V2_DIR, 'assets');
    const media = existsSync(assets)
      ? readdirSync(assets).flatMap((id) => (statSync(join(assets, id)).isDirectory() ? readdirSync(join(assets, id)).filter((f) => (f.split('.').pop() ?? '') in CATALOG_V2_MEDIA_TYPES).map((f) => `assets/${id}/${f}`) : []))
      : [];
    return [...top, ...media];
  };
  let outDir = 'dist';
  return {
    name: 'sap:catalog-v2',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/catalog\/v2\/([a-z0-9-]+\.json)(?:\?.*)?$/.exec(req.url ?? '');
        // The deck media step: a deck's poster, clips and still (byte ranges for the card's <video>, as the public folder's).
        const media = /^\/catalog\/v2\/assets\/([a-z0-9-]+)\/([a-z0-9-]+)\.(svg|webp|mp4|webm)(?:\?.*)?$/.exec(req.url ?? '');
        const file = match ? join(CATALOG_V2_DIR, match[1] ?? '') : media ? join(CATALOG_V2_DIR, 'assets', media[1] ?? '', `${media[2]}.${media[3]}`) : null;
        if (!file || !existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        if (!media) {
          res.setHeader('Content-Type', 'application/json');
          res.end(readFileSync(file));
          return;
        }
        const bytes = readFileSync(file);
        res.setHeader('Content-Type', CATALOG_V2_MEDIA_TYPES[media[3] ?? ''] ?? 'application/octet-stream');
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
          if (start > end || start >= bytes.length) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${bytes.length}`);
            res.end();
            return;
          }
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.end(bytes.subarray(start, end + 1));
          return;
        }
        res.setHeader('Content-Length', String(bytes.length));
        res.end(bytes);
      });
    },
    generateBundle(_options, bundle) {
      if (on) {
        for (const name of files()) this.emitFile({ type: 'asset', fileName: `${CATALOG_V2_BASE.slice(1)}${name}`, source: readFileSync(join(CATALOG_V2_DIR, name)) });
        return;
      }
      for (const [name, chunk] of Object.entries(bundle)) {
        const text = chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : '';
        if (name.startsWith('catalog/v2/') || text.includes(CATALOG_V2_BASE)) this.error(`the gated catalog reached a build without VITE_SAP_V2_CATALOG=1: ${name}`);
      }
    },
    closeBundle() {
      if (on) return;
      const gated = join(outDir, 'catalog', 'v2');
      if (existsSync(gated)) throw new Error(`the gated catalog reached a build without VITE_SAP_V2_CATALOG=1: ${relative(process.cwd(), gated).split(sep).join('/')}`);
    },
  };
}

/**
 * v2.0 step 21c (`e2progr`): the exported game's player (`@sap/runtime` `export/standalone.ts` bundled into one classic script by
 * esbuild, `export/build.ts`) at `/export/sap-player.js`, where Studio's Export as HTML5 reads it to put in the zip: built on
 * request by the dev server (so it is always the runtime as it is now), emitted into every build. Not precached by the service
 * worker (`globIgnores`): only an export reads it.
 */
const EXPORT_PLAYER_PATH = '/export/sap-player.js';
function exportPlayer(): Plugin {
  return {
    name: 'sap:export-player',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url ?? '').split('?')[0] !== EXPORT_PLAYER_PATH) {
          next();
          return;
        }
        buildExportPlayer({ minify: false }).then(
          (text) => {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(text);
          },
          (error: unknown) => {
            res.statusCode = 500;
            res.end(String(error));
          },
        );
      });
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: EXPORT_PLAYER_PATH.slice(1), source: await buildExportPlayer() });
    },
  };
}

const WEB_DIR = fileURLToPath(new URL('.', import.meta.url));

// The feed PWA. The game origin (apps/games) runs on 5174 so iframes stay cross-origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, WEB_DIR, 'VITE_');
  const gamesOrigin = env.VITE_GAMES_ORIGIN?.trim().replace(/\/+$/, '') || DEV_GAMES_ORIGIN;
  // Step 28: the media bucket's origin when this build reads media from R2 (off in test and lint builds
  // and with VITE_MEDIA_OFF): named by the CSP (img-src, media-src, connect-src) and the SW's media route.
  const mediaOrigin = mediaConfig({ ...env, MODE: mode })?.origin ?? null;
  return {
    plugins: [
      connectCsp(supabaseConfig({ ...env, MODE: mode })?.url ?? null, gamesOrigin, mediaOrigin),
      catalogCors(),
      catalogV2(catalogV2Build(env.VITE_SAP_V2_CATALOG, mode)),
      exportPlayer(),
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon.svg', 'icons/maskable.svg'],
        manifest: {
          name: 'Swipe And Play',
          short_name: 'SwipeAndPlay',
          description: 'Swipe. Play. No more choosing.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#f5f0e7',
          theme_color: '#f5f0e7',
          icons: [
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            { src: 'icons/maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
          // The catalog (game JSON and stand-in assets) is game data, fetched by the game origin's
          // player: not part of the shell, not precached (the feed will cache what it prefetches).
          globIgnores: ['**/node_modules/**', 'catalog/**', 'library/**', 'packs/**', 'sdk/**', 'export/**'],
          navigateFallback: '/index.html',
          // Games live on another origin and are never cached by the shell's service worker.
          navigateFallbackDenylist: [/^\/api\//, /^\/catalog\//, /^\/library\//, /^\/packs\//],
          // What the feed itself reads from the catalog (the index, the prefetched JSON and assets)
          // is kept stale-while-revalidate, so a revisit opens the feed offline. The player's own
          // requests come from the game origin and never pass through this worker; they rely on the
          // HTTP cache the prefetch fills.
          runtimeCaching: [
            {
              // Inline on purpose: Workbox copies this function's source into sw.js, so it may not
              // reference anything outside itself (SHARED_DATA_PATHS spelled out).
              urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/catalog/') || url.pathname.startsWith('/library/') || url.pathname.startsWith('/packs/')),
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'sap-catalog', expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600 } },
            },
            // Step 28: the media bucket (clips, stills, posters, library files under content-hashed keys):
            // CacheFirst in `sap-media`, capped, whole files kept so a clip's ranges come from the cache
            // (src/hosting/sw.ts). None when the build reads media locally.
            ...mediaRuntimeCaching(mediaOrigin),
          ],
        },
        devOptions: { enabled: true, type: 'module' },
      }),
    ],
    // Vite's own CORS (any localhost origin may read any dev file) is off: only /catalog/*, /library/* and
    // /packs/* are meant to be read cross-origin, and catalogCors() answers for them.
    server: { port: 5173, strictPort: true, cors: false },
    preview: { port: 5173, strictPort: true, cors: false },
  };
});
