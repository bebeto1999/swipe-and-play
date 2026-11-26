import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'deck',
    environment: 'node',
    include: ['src/**/*.test.ts', 'convert/**/*.test.ts'],
  },
});
