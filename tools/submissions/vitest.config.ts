import { defineConfig } from 'vitest/config';

// Step 41: the owner's review CLI; its planners and its client are tested in node (the network faked).
export default defineConfig({
  test: {
    name: 'submissions',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
