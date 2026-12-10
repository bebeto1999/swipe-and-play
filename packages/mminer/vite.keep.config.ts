import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// Swipe And Play part 6 ("Share my run"): the game origin's rolling recorder as one small self-contained IIFE,
// dist-keep/sap-keep.js. scripts/keep-clip.mjs hosts it as apps/games/public/assets/sap-keep-<sha8>.js; the game origin
// adds it to the feed's game pages (never to the runtime bundle or the SDK, which stay as they are live).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  build: {
    outDir: 'dist-keep',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    minify: 'oxc',
    lib: {
      entry: fileURLToPath(new URL('./src/play/keep-entry.ts', import.meta.url)),
      name: 'sapKeep',
      formats: ['iife'],
      fileName: () => 'sap-keep.js',
    },
  },
});
