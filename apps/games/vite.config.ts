import { defineConfig } from 'vite';

// The game origin: the engine player page (/play/) and third-party games.
// It is a separate origin from the feed (5173) so the iframe sandbox stays cross-origin.
export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    headers: {
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  },
  preview: { port: 5174, strictPort: true },
  build: { rollupOptions: { input: { index: 'index.html', play: 'play/index.html' } } },
});
