import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath, URL } from 'node:url';
import { captureThumbsPlugin } from './scripts/capture-thumbs-server.mjs';
import { engineFiles } from './scripts/engine-files.mjs';

/** 2026-12-22: the page's script waits for the maker's language, then loads the studio (`src/boot.tsx`): its files are preloaded from the head. */
function preloadStudio(): Plugin {
  return {
    name: 'sap:preload-studio',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, { bundle }) => {
        const chunks = Object.values(bundle ?? {}).filter((file) => file.type === 'chunk');
        // By what it holds: a file that others import from too has no facade module.
        const studio = chunks.find((chunk) => chunk.moduleIds.some((id) => id.replace(/\\/g, '/').endsWith('/src/boot.tsx')));
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!studio) throw new Error('sap:preload-studio: the build has no chunk for src/boot.tsx');
        return [studio.fileName, ...studio.imports]
          .filter((name) => name !== entry?.fileName && !entry?.imports.includes(name))
          .map((name) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/studio/${name}` }, injectTo: 'head' as const }));
      },
    },
  };
}

// The studio, served by Swipe & Play's web origin at /studio/. The engine (@sap/mminer) is built apart:
// its runtime (dist-runtime) and play frame (dist-play) with `npm run dist -w @sap/mminer`, which `build`
// runs first. Game code never runs on this page: play tests and script checks go to the play frame
// (/studio-play/, VITE_STUDIO_PLAY_URL), a sandboxed iframe on the game origin.
export default defineConfig({
  base: '/studio/',
  plugins: [
    preact(),
    preloadStudio(),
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
