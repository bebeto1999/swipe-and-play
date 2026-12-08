import { defineConfig } from 'vitest/config';

// The review job runs in node; its tests build studio games from the engine's examples and review them.
export default defineConfig({
  test: {
    name: 'review',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
