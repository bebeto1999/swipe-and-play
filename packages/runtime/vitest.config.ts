import { defineConfig } from 'vitest/config';

// The simulation is plain TS and runs under node (the replay harness, the physics, the stickers); the
// player, the input layer and the renderer are browser code and mark themselves `@vitest-environment jsdom`
// (a stubbed 2D canvas comes from src/test/setup.ts, as in @sap/engine).
export default defineConfig({
  test: {
    name: 'runtime',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
