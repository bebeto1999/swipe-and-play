import { defineConfig } from 'vitest/config';

// The v1 engine plays in jsdom with its stubbed 2D canvas (the engine's own setup file); the v2 runtime's simulation is plain TS.
export default defineConfig({
  test: {
    name: 'convert',
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['../../packages/engine/src/test/setup.ts'],
    testTimeout: 120_000,
  },
});
