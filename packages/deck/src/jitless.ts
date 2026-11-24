import { config } from 'zod';

/**
 * Zod without its `new Function` fast path (the same switch as `@sap/templates` `jitless.ts`, step 42):
 * the game origin's CSP has no `'unsafe-eval'`, and zod 4's one-time probe would be reported as a
 * `script-src eval` violation in every player frame. A deck is small; the slower path costs nothing
 * that shows. Imported first by `index.ts`, so it runs before any schema is used.
 */
config({ jitless: true });
