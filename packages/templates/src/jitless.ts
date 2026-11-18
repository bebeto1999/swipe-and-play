import { config } from 'zod';

/**
 * Step 42: zod parses without its `new Function` fast path. To decide whether it may compile a
 * parser, zod 4 probes `new Function('')` once; under the game origin's CSP (`script-src 'self'`, no
 * `'unsafe-eval'`) the probe throws, zod falls back, and the browser still reports a
 * `securitypolicyviolation` (`script-src eval`) for the caught attempt: the live smoke test found two
 * per game frame. `jitless` skips the probe; the games' JSON is small, so the slower path costs
 * nothing that shows. Imported first by `index.ts`, so it runs before any schema is used.
 */
config({ jitless: true });
