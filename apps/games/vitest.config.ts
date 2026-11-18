import { defineConfig } from 'vitest/config';

// Step 28: the game origin's node-safe modules (the CSP, src/csp.ts); the pages themselves are proved
// by the e2e (host.spec, catalog.spec, the live smoke test).
export default defineConfig({
  test: {
    name: 'games',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
