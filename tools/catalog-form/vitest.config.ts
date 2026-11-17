import { defineConfig } from 'vitest/config';

// The catalog form runs in node (it writes files); its tests build the catalog in memory and
// compare it with what is on disk under apps/web/public/catalog.
export default defineConfig({
  test: {
    name: 'catalog-form',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
