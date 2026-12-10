// The merge (2026-12-08), step 7: bundles the review job into one file the owner's server runs with Node 22
// (docs/review-server.md): dist/review-worker.mjs, nothing else to install there.
//
//   npm run bundle -w @sap/review
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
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

// Part 5b: our six preview music tracks go into the image beside the bundle (tools/review/Dockerfile); the job checks
// each against its sha256 (@sap/shared PREVIEW_MUSIC) before it mixes one in.
const MUSIC_FROM = path.join(HERE, '..', '..', '..', 'apps', 'studio', 'public', 'preview-music');
const MUSIC_TO = path.join(HERE, '..', 'dist', 'preview-music');
rmSync(MUSIC_TO, { recursive: true, force: true });
mkdirSync(MUSIC_TO, { recursive: true });
const tracks = readdirSync(MUSIC_FROM).filter((name) => name.endsWith('.mp3'));
for (const name of tracks) copyFileSync(path.join(MUSIC_FROM, name), path.join(MUSIC_TO, name));
console.log(`review: copied ${tracks.length} preview music tracks to ${path.relative(process.cwd(), MUSIC_TO)}`);
