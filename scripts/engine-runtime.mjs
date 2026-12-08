// The merge (docs/merge-mminer.md, step 7; the mMiner session's option b, 2026-12-08): the mMiner engine's runtime is
// one file on the game origin, `/assets/mminer-runtime-<first 8 hex of its sha256>.js`, shared and cached by every
// mMiner game (the 79 example games load a3465215; a studio game published today loads the engine's current build).
// A published game loads its runtime for good, so every runtime ever hosted stays in apps/games/public/assets/ and is
// committed; the game origin's build copies them to /assets/ (immutable, CORS *, src/headers.ts).
//
//   npm run engine:runtime            copy packages/mminer/dist-runtime/mminer-runtime.js there under its hash name
//                                     (after npm run dist -w @sap/mminer); a file already there must be the same bytes
//   npm run engine:runtime -- --check  only check: the current runtime is hosted, and every hosted file matches its name
//
// `hostedRuntimes()` is the list the automated review allows a build's `swipeandplay.json` "runtime" to name.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUNTIME_SOURCE = path.join(ROOT, 'packages', 'mminer', 'dist-runtime', 'mminer-runtime.js');
export const RUNTIME_DIR = path.join(ROOT, 'apps', 'games', 'public', 'assets');
const NAME = /^mminer-runtime-([0-9a-f]{8})\.js$/;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** The hosted name of a runtime's bytes. */
export const runtimeName = (bytes) => `mminer-runtime-${sha256(bytes).slice(0, 8)}.js`;
/** The game-origin URL a build names in its swipeandplay.json "runtime". */
export const runtimeUrl = (name) => `/assets/${name}`;

/** Every hosted runtime as its game-origin URL; throws when a file's bytes do not match its name. */
export function hostedRuntimes(dir = RUNTIME_DIR) {
  const urls = [];
  for (const file of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const match = NAME.exec(file);
    if (!match) continue;
    const digest = sha256(readFileSync(path.join(dir, file)));
    if (!digest.startsWith(match[1])) throw new Error(`${file}: its sha256 is ${digest}, not ${match[1]}...`);
    urls.push(runtimeUrl(file));
  }
  return urls;
}

/** The engine's current build: its hosted name, and whether it is hosted already. */
export function currentRuntime(dir = RUNTIME_DIR) {
  if (!existsSync(RUNTIME_SOURCE)) throw new Error('packages/mminer/dist-runtime/mminer-runtime.js is missing: run npm run dist -w @sap/mminer');
  const name = runtimeName(readFileSync(RUNTIME_SOURCE));
  return { name, url: runtimeUrl(name), hosted: existsSync(path.join(dir, name)) };
}

/** Hosts the engine's current build (idempotent); returns its URL and whether this run added it. */
export function hostRuntime(dir = RUNTIME_DIR) {
  const current = currentRuntime(dir);
  hostedRuntimes(dir);
  if (current.hosted) return { ...current, added: false };
  copyFileSync(RUNTIME_SOURCE, path.join(dir, current.name));
  return { ...current, hosted: true, added: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.includes('--check')) {
      const current = currentRuntime();
      const hosted = hostedRuntimes();
      if (!current.hosted) throw new Error(`${current.name} (the engine's current runtime) is not in apps/games/public/assets: run npm run engine:runtime`);
      console.log(`engine runtime: ${current.url} hosted; all hosted: ${hosted.join(', ')}`);
    } else {
      const result = hostRuntime();
      console.log(result.added ? `engine runtime: added ${result.url} (commit it: published games load it for good)` : `engine runtime: ${result.url} already hosted`);
    }
  } catch (error) {
    console.error(`engine runtime: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
