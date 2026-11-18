import { defineConfig } from 'vitest/config';

// The asset library is generated in node; its tests build it twice in memory (same bytes), check it
// against the schema and the budgets, and compare it with what is on disk under apps/web/public/library.
export default defineConfig({
  test: {
    name: 'assets',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
