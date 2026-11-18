import { defineConfig } from 'vitest/config';

// The server functions run on Cloudflare's Workers runtime; their code uses only web APIs (Request,
// Response, fetch, crypto.subtle), which Node 24 has too, so the tests run in node with the bindings
// (Workers AI, R2) and Supabase faked.
export default defineConfig({
  test: {
    name: 'api',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
