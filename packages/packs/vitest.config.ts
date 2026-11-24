import { defineConfig } from 'vitest/config';

// The packs are built in node (the headless shell rasterizes the library's SVGs, ffmpeg writes the WebP): the
// tests build one look end to end and check the pure parts (pixels, the atlas layout, the sounds) without a shell.
export default defineConfig({
  test: {
    name: 'packs',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
