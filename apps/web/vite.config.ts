import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The catalog (`/catalog/*`: game JSON, index and assets) is public data read by the game
 * origin's player page, another origin: it needs CORS. Dev and preview servers add the headers
 * here; the production host (Cloudflare, step 42) must set the same ones for that path.
 */
function catalogCors(): Plugin {
  const headers: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.startsWith('/catalog/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }
    }
    next();
  };
  return {
    name: 'sap:catalog-cors',
    configureServer: (server) => void server.middlewares.use(headers),
    configurePreviewServer: (server) => void server.middlewares.use(headers),
  };
}

// The feed PWA. The game origin (apps/games) runs on 5174 so iframes stay cross-origin.
export default defineConfig({
  plugins: [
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
        globIgnores: ['**/node_modules/**', 'catalog/**'],
        navigateFallback: '/index.html',
        // Games live on another origin and are never cached by the shell's service worker.
        navigateFallbackDenylist: [/^\/api\//, /^\/catalog\//],
      },
      devOptions: { enabled: true, type: 'module' },
    }),
  ],
  // Vite's own CORS (any localhost origin may read any dev file) is off: only /catalog/* is
  // meant to be read cross-origin, and catalogCors() answers for it.
  server: { port: 5173, strictPort: true, cors: false },
  preview: { port: 5173, strictPort: true, cors: false },
});
