import { defineConfig } from 'vitest/config';

// The engine's tests, in Node. They find their files from their own location (test/helpers/paths.ts),
// so they pass from this folder and from the monorepo root alike.
export default defineConfig({
  test: {
    name: 'mminer',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 120_000,
  },
});
