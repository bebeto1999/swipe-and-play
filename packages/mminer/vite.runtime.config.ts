import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// Builds the game runtime (PlayCanvas + mMiner layer) as one self-contained IIFE, dist-runtime/mminer-runtime.js.
// The studio serves it at <base>/runtime/ and inlines it into exported HTML; Swipe & Play builds load it
// from the game origin as /assets/mminer-runtime-<sha8>.js.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  publicDir: false,
  build: {
    outDir: 'dist-runtime',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: false,
    minify: 'oxc',
    lib: {
      entry: fileURLToPath(new URL('./src/runtime/standalone.ts', import.meta.url)),
      name: 'mminer',
      formats: ['iife'],
      fileName: () => 'mminer-runtime.js',
    },
    // One file without asking: an IIFE library build already turns code splitting off.
    rolldownOptions: {
      // PlayCanvas's script loader reads import.meta.url, which an IIFE has not got; it becomes {} as it
      // should (the runtime never loads PlayCanvas scripts by URL), so the note is dropped.
      onLog(level, log, handler) {
        if (log.code === 'EMPTY_IMPORT_META') return;
        handler(level, log);
      },
    },
  },
});
