import { defineConfig } from 'vitest/config';

// One `vitest run` at the root runs every workspace that has its own vitest.config.ts.
// Each workspace picks its environment (jsdom for the web app, node for packages).
export default defineConfig({
  test: {
    projects: ['apps/*/vitest.config.ts', 'packages/*/vitest.config.ts', 'tools/*/vitest.config.ts'],
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: { junit: 'test-results/vitest-junit.xml' },
  },
});
