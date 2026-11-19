import { defineConfig } from 'vitest/config';

// The SDK runs in the game's page; its tests hand it a fake window (node) and read what it posts.
export default defineConfig({
  test: {
    name: 'sdk',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
