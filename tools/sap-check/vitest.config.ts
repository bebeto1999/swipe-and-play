import { defineConfig } from 'vitest/config';

// The checker runs in node; the rule tests open the fixture builds in Playwright's headless shell
// (one browser per check), so a test may take most of a minute on a busy PC.
export default defineConfig({
  test: {
    name: 'sap-check',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
