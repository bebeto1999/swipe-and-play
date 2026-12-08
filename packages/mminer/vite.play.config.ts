import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import { BASE_CSS, themeCss } from './src/runtime/ui-themes';
import { PIXEL_FONT_URL } from './src/runtime/fonts/pixel-font';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Where the pixel font goes (the frame's font-src takes its own files, not data: URLs). */
const PIXEL_FONT_FILE = 'fonts/pixel.woff';

/**
 * The game screens' stylesheet as a file, mminer.css (every theme; the frame's style-src takes no
 * inline styles), linked from both pages and marked data-mminer-css so the runtime adds no <style>.
 */
function screensCss(): Plugin {
  return {
    name: 'mminer-screens-css',
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'link', attrs: { rel: 'stylesheet', href: './mminer.css', 'data-mminer-css': true }, injectTo: 'head' }],
    },
    generateBundle() {
      const themes = themeCss().split(PIXEL_FONT_URL).join(PIXEL_FONT_FILE);
      this.emitFile({ type: 'asset', fileName: 'mminer.css', source: `${BASE_CSS}\n${themes}\n` });
      this.emitFile({ type: 'asset', fileName: PIXEL_FONT_FILE, source: Buffer.from(PIXEL_FONT_URL.slice(PIXEL_FONT_URL.indexOf(',') + 1), 'base64') });
    },
  };
}

// The play frame, dist-play/: the studio's play test (index.html) and its hidden helper (tools.html), the
// only pages where a studio game's code runs. Swipe & Play serves them on the game origin at /studio-play/
// in a sandboxed iframe (allow-scripts), with 'unsafe-eval' and data:/blob: allowed there only; the studio
// finds them at VITE_STUDIO_PLAY_URL. Relative URLs inside, so the folder can live at any path. Nothing
// inline: scripts, styles and the font are files ('self').
export default defineConfig({
  root: here('./play-frame'),
  base: './',
  publicDir: false,
  plugins: [screensCss()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: here('./dist-play'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    minify: 'oxc',
    chunkSizeWarningLimit: 4000,
    // Never inline a file as a data: URL (the frame's CSP).
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { index: here('./play-frame/index.html'), tools: here('./play-frame/tools.html') },
      // The runtime both pages share (PlayCanvas and the engine).
      output: { chunkFileNames: 'assets/engine-[hash].js' },
    },
  },
});
