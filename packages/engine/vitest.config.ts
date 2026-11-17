import { defineConfig } from 'vitest/config';

// The engine runs in the browser, so its unit tests run in jsdom with a stubbed 2D canvas
// (see src/test/setup.ts). Real pixels are checked by the Playwright specs.
export default defineConfig({
  test: {
    name: 'engine',
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
