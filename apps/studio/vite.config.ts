import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath, URL } from 'node:url';
import { captureThumbsPlugin } from './scripts/capture-thumbs-server.mjs';
import { engineFiles } from './scripts/engine-files.mjs';

// The studio, served by Swipe & Play's web origin at /studio/. The engine (@sap/mminer) is built apart:
// its runtime (dist-runtime) and play frame (dist-play) with `npm run dist -w @sap/mminer`, which `build`
// runs first. Game code never runs on this page: play tests and script checks go to the play frame
// (/studio-play/, VITE_STUDIO_PLAY_URL), a sandboxed iframe on the game origin.
export default defineConfig({
  base: '/studio/',
  plugins: [
    preact(),
    // Dev only (apply: 'serve'): POST /__dev/thumb for the example pictures, see scripts/capture-thumbs.html.
    captureThumbsPlugin(fileURLToPath(new URL('.', import.meta.url))),
    // The engine's library, SDK, Draco decoder and runtime at <base>..., the play frame at /studio-play/.
    engineFiles(fileURLToPath(new URL('../../packages/mminer', import.meta.url))),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: true,
    port: 5273,
    // Cloudflare quick tunnels (https://*.trycloudflare.com) for testing on a phone.
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    // The example games (with the word list) are their own file, loaded when the gallery opens.
    rollupOptions: { output: { manualChunks: (id: string) => (/[\\/]src[\\/]examples[\\/]/.test(id) ? 'examples' : undefined) } },
  },
});
