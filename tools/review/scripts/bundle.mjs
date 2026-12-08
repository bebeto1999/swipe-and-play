// The merge (2026-12-08), step 7: bundles the review job into one file the owner's server runs with Node 22
// (docs/review-server.md): dist/review-worker.mjs, nothing else to install there.
//
//   npm run bundle -w @sap/review
import { build } from 'esbuild';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'dist', 'review-worker.mjs');

await build({
  entryPoints: [path.join(HERE, '..', 'src', 'main.ts')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  legalComments: 'none',
  // Some dependencies are CommonJS and call require(): give the ES module one.
  banner: { js: "import { createRequire as __sapCreateRequire } from 'node:module'; const require = __sapCreateRequire(import.meta.url);" },
  logLevel: 'warning',
});
console.log(`review: wrote ${path.relative(process.cwd(), OUT)} (${(statSync(OUT).size / 1024 / 1024).toFixed(1)} MB)`);
