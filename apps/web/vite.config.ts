import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { supabaseConfig } from './src/supabase/client';
import { ASSETS_CACHE_CONTROL, catalogHeaders, feedHeadersFile, isSharedData, metaCsp } from './src/hosting/headers';
import { headLinks } from './src/hosting/preload';
import { catalogRuntimeCaching, mediaRuntimeCaching } from './src/hosting/sw';
// By relative path: a config cannot load a workspace package's TypeScript (`@sap/shared` stays external).
import { mediaConfig } from '../../packages/shared/src/media';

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
 * Branch app-without-engine (2026-12-07): the built-in asset library (`/library/*`), the asset packs (`/packs/*`), the
 * gated catalog (`/catalog/v2/*`, `apps/web/catalog-v2/`) and the exported game's player (`/export/sap-player.js`) went
 * with the engine, and so did their plugins here.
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
 * The songs under the previews (2026-12-22, `src/media/previewSong.ts`) are the Studio's files (`/studio/preview-music/`, one
 * origin live, where the build puts the Studio under `/studio/`). The dev server has no Studio: it hands out those files itself.
 */
function devPreviewMusic(): Plugin {
  return {
    name: 'sap:dev-preview-music',
    apply: 'serve',
    configureServer: (server) =>
      void server.middlewares.use((req, res, next) => {
        const name = /^\/studio\/preview-music\/((?:quiet\/)?[a-z]+\.mp3)(?:\?|$)/.exec(req.url ?? '')?.[1];
        if (!name) return next();
        readFile(fileURLToPath(new URL(`../studio/public/preview-music/${name}`, import.meta.url))).then(
          (bytes) => {
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Accept-Ranges', 'bytes');
            const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
            const from = range ? Number(range[1]) : 0;
            const to = range?.[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
            if (range && from <= to) {
              res.statusCode = 206;
              res.setHeader('Content-Range', `bytes ${from}-${to}/${bytes.length}`);
            }
            res.end(bytes.subarray(from, to + 1));
          },
          () => next(),
        );
      }),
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
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: metaCsp(supabaseOrigin, mediaOrigin, gamesOrigin) }, injectTo: 'head-prepend' }],
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: feedHeadersFile({ gamesOrigin, supabaseOrigin, mediaOrigin }) });
    },
  };
}

/**
 * 2026-12-22: the page's script waits for the player's language, then loads the app (`src/main.tsx`, `src/boot.tsx`). The app's
 * own file and what it needs are preloaded from the page's head, so the first screen comes as fast as when they were one file.
 * 2026-12-28: and the lines to the server and the media bucket are opened from there (`src/hosting/preload.ts`).
 */
function preloadApp(origins: (string | null)[]): Plugin {
  return {
    name: 'sap:preload-app',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, { bundle }) => {
        const chunks = Object.values(bundle ?? {}).filter((file) => file.type === 'chunk');
        // By what it holds: a file that others import from too has no facade module.
        const app = chunks.find((chunk) => chunk.moduleIds.some((id) => id.replace(/\\/g, '/').endsWith('/src/boot.tsx')));
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!app) throw new Error('sap:preload-app: the build has no chunk for src/boot.tsx');
        return headLinks(origins, [app.fileName, ...app.imports].filter((name) => name !== entry?.fileName && !entry?.imports.includes(name)));
      },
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
      devPreviewMusic(),
      preloadApp([supabaseConfig({ ...env, MODE: mode })?.url ?? null, mediaOrigin]),
      react(),
      VitePWA({
        // 2026-12-28: a new release waits until the app takes it at a quiet moment (src/shell/quietUpdate.ts); with 'autoUpdate'
        // the page loaded itself again the moment it was there, in the middle of whatever the player did.
        registerType: 'prompt',
        includeAssets: ['icons/icon.svg', 'icons/maskable.svg'],
        manifest: {
          name: 'Swipe And Play',
          short_name: 'SwipeAndPlay',
          description: 'Swipe. Play. No more choosing.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0E0A14', // Afterglow's --color-bg (2026-12-09: the installed app's splash, dark like the app)
          theme_color: '#0E0A14',
          icons: [
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            { src: 'icons/maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          // The first install takes charge of the open page at once, as before ('autoUpdate' brought this with it): what the
          // first visit loads is kept for the next.
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
          // The catalog (game JSON and stand-in assets) is game data, fetched by the game origin's
          // player: not part of the shell, not precached (the feed will cache what it prefetches).
          // The merge: mMiner Studio (/studio/, its 29 MB asset library included) is its own app, never precached.
          globIgnores: ['**/node_modules/**', 'catalog/**', 'sdk/**', 'studio/**', 'share/**'],
          navigateFallback: '/index.html',
          // Games live on another origin and are never cached by the shell's service worker.
          // The merge: the studio's pages come from the network, not the feed's shell.
          // 2026-12-22: /sdk/ too: the guide for game makers (/sdk/guide.html) is a plain page of its own, not the app.
          // 2026-12-29: /share/ too: a shared link's picture, opened by itself, is a picture.
          navigateFallbackDenylist: [/^\/api\//, /^\/catalog\//, /^\/studio(\/|$)/, /^\/sdk\//, /^\/share\//],
          // What the feed itself reads from the catalog (the index, the prefetched JSON and assets)
          // is kept stale-while-revalidate, so a revisit opens the feed offline. The player's own
          // requests come from the game origin and never pass through this worker; they rely on the
          // HTTP cache the prefetch fills.
          runtimeCaching: [
            // The catalog's manifests NetworkFirst (the deck media fix: a stale index hid new previews), the rest of
            // its data stale-while-revalidate (src/hosting/sw.ts `catalogRuntimeCaching`).
            ...catalogRuntimeCaching(),
            // Step 28: the media bucket (clips, stills, posters under content-hashed keys):
            // CacheFirst in `sap-media`, capped, whole files kept so a clip's ranges come from the cache
            // (src/hosting/sw.ts). None when the build reads media locally.
            ...mediaRuntimeCaching(mediaOrigin),
          ],
        },
        devOptions: { enabled: true, type: 'module' },
      }),
    ],
    // Vite's own CORS (any localhost origin may read any dev file) is off: only /catalog/* is meant to be read
    // cross-origin, and catalogCors() answers for it.
    server: { port: 5173, strictPort: true, cors: false },
    preview: { port: 5173, strictPort: true, cors: false },
  };
});
