import { defineConfig } from 'vitest/config';

// One `vitest run` at the root runs every workspace that has its own vitest.config.ts.
// Each workspace picks its environment (jsdom for the web app, node for packages).
// The merge (2026-12-08): the mMiner engine and studio (packages/mminer, apps/studio) run on their own Vitest 5 and
// Vite 8, so `npm run test:unit` runs them apart (`npm test -w @sap/mminer -w @sap/studio`) until the root moves up.
export const OWN_VITEST = ['packages/mminer', 'apps/studio'];
export default defineConfig({
  test: {
    projects: ['apps/*/vitest.config.ts', 'packages/*/vitest.config.ts', 'tools/*/vitest.config.ts', ...OWN_VITEST.map((dir) => `!${dir}/vitest.config.ts`)],
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: { junit: 'test-results/vitest-junit.xml' },
  },
});
