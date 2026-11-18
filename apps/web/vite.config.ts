import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { supabaseConfig } from './src/supabase/client';

/**
 * The catalog (`/catalog/*`: game JSON, index and assets) is public data read by the game
 * origin's player page, another origin: it needs CORS. Dev and preview servers add the headers
 * here; `public/_headers` carries the same for the production host (Cloudflare Pages, step 42).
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
 */
/** The feed origin's paths that the game origin reads: public game data, CORS-readable and cacheable. */
export const SHARED_DATA_PATHS = ['/catalog/', '/library/'] as const;
export const isSharedData = (url: string | undefined): boolean => SHARED_DATA_PATHS.some((prefix) => url?.startsWith(prefix) === true);
export const CATALOG_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=86400';
export const ASSETS_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export function catalogHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': CATALOG_CACHE_CONTROL,
    // Public data: the player page may read its resource timings (the e2e proves the cache hits).
    'Timing-Allow-Origin': '*',
  };
}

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
 * Step 23: where the built feed may connect (`fetch`, XHR, WebSocket). The feed origin has no full
 * CSP yet (the board's later step adds one with `frame-src <games origin>`); this one directive is
 * there so the only other origin the app talks to is the Supabase project of the env: `'self'` (the
 * catalog, the library) plus that origin, nothing else. Built pages only (a `<meta>` in index.html):
 * the dev server stays unrestricted. A test or lint build, or `VITE_SUPABASE_OFF`, has no Supabase
 * origin (`supabaseConfig`). Step 28 adds the media origin here if the feed ever fetches from R2.
 */
export function connectSrc(supabaseOrigin: string | null): string {
  return ['connect-src', "'self'", ...(supabaseOrigin ? [supabaseOrigin] : [])].join(' ');
}

function connectCsp(supabaseOrigin: string | null): Plugin {
  return {
    name: 'sap:connect-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: connectSrc(supabaseOrigin) }, injectTo: 'head-prepend' }],
    },
  };
}

const WEB_DIR = fileURLToPath(new URL('.', import.meta.url));

// The feed PWA. The game origin (apps/games) runs on 5174 so iframes stay cross-origin.
export default defineConfig(({ mode }) => ({
  plugins: [
    connectCsp(supabaseConfig({ ...loadEnv(mode, WEB_DIR, 'VITE_'), MODE: mode })?.url ?? null),
    catalogCors(),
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
        globIgnores: ['**/node_modules/**', 'catalog/**', 'library/**'],
        navigateFallback: '/index.html',
        // Games live on another origin and are never cached by the shell's service worker.
        navigateFallbackDenylist: [/^\/api\//, /^\/catalog\//, /^\/library\//],
        // What the feed itself reads from the catalog (the index, the prefetched JSON and assets)
        // is kept stale-while-revalidate, so a revisit opens the feed offline. The player's own
        // requests come from the game origin and never pass through this worker; they rely on the
        // HTTP cache the prefetch fills.
        runtimeCaching: [
          {
            // Inline on purpose: Workbox copies this function's source into sw.js, so it may not
            // reference anything outside itself (SHARED_DATA_PATHS spelled out).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/catalog/') || url.pathname.startsWith('/library/')),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'sap-catalog', expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600 } },
          },
        ],
      },
      devOptions: { enabled: true, type: 'module' },
    }),
  ],
  // Vite's own CORS (any localhost origin may read any dev file) is off: only /catalog/* and
  // /library/* are meant to be read cross-origin, and catalogCors() answers for them.
  server: { port: 5173, strictPort: true, cors: false },
  preview: { port: 5173, strictPort: true, cors: false },
}));
