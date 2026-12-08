import { defineConfig } from 'vitest/config';

// The web app's Node host (docs/server.md): its tests run in node, against real sockets where it matters (the body limit,
// the streaming), with R2, Workers AI and the ssh side faked.
export default defineConfig({
  test: {
    name: 'server',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
