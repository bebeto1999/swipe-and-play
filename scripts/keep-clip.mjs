// Swipe And Play part 6 ("Share my run"): the game origin's rolling recorder is one file on the game origin,
// `/assets/sap-keep-<first 8 hex of its sha256>.js` (packages/mminer/src/play/keep-clip.ts, built to
// packages/mminer/dist-keep/sap-keep.js by `npm run build:keep -w @sap/mminer`). As with the engine runtimes
// (scripts/engine-runtime.mjs), every keeper ever hosted stays in apps/games/public/assets/ and is committed: a page
// cached with an older name still finds it. The game origin adds the CURRENT one to the feed's game pages, named in
// apps/games/src/keeper-url.ts, which this script writes.
//
//   npm run keep:clip              build it, copy it there under its hash name and point keeper-url.ts at it
//   node scripts/keep-clip.mjs --check   only check: keeper-url.ts names a hosted keeper whose bytes match its name
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEEP_SOURCE = path.join(ROOT, 'packages', 'mminer', 'dist-keep', 'sap-keep.js');
export const KEEP_DIR = path.join(ROOT, 'apps', 'games', 'public', 'assets');
export const KEEP_URL_FILE = path.join(ROOT, 'apps', 'games', 'src', 'keeper-url.ts');
const NAME = /^sap-keep-([0-9a-f]{8})\.js$/;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const keeperName = (bytes) => `sap-keep-${sha256(bytes).slice(0, 8)}.js`;

/** Every hosted keeper as its game-origin URL; throws when a file's bytes do not match its name. */
export function hostedKeepers(dir = KEEP_DIR) {
  const urls = [];
  for (const file of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const match = NAME.exec(file);
    if (!match) continue;
    const digest = sha256(readFileSync(path.join(dir, file)));
    if (!digest.startsWith(match[1])) throw new Error(`${file}: its sha256 is ${digest}, not ${match[1]}...`);
    urls.push(`/assets/${file}`);
  }
  return urls;
}

/** The URL apps/games/src/keeper-url.ts names (what the game origin adds to its pages). */
export function namedKeeper(file = KEEP_URL_FILE) {
  const match = /KEEPER_URL = '(\/assets\/sap-keep-[0-9a-f]{8}\.js)'/.exec(existsSync(file) ? readFileSync(file, 'utf8') : '');
  if (!match) throw new Error('apps/games/src/keeper-url.ts names no keeper (npm run keep:clip)');
  return match[1];
}

/**
 * The keeper the game origin adds is hosted, its bytes match its name, and (when packages/mminer/dist-keep is built) it
 * is the current build of keep-clip.ts.
 */
export function checkKeeper(dir = KEEP_DIR, file = KEEP_URL_FILE) {
  const url = namedKeeper(file);
  if (!hostedKeepers(dir).includes(url)) throw new Error(`${url} (named in apps/games/src/keeper-url.ts) is not in apps/games/public/assets`);
  if (existsSync(KEEP_SOURCE) && `/assets/${keeperName(readFileSync(KEEP_SOURCE))}` !== url) throw new Error(`the current build of keep-clip.ts is not ${url}`);
  return url;
}

export function urlFileText(url) {
  return `// Written by scripts/keep-clip.mjs (npm run keep:clip): the game origin's rolling recorder the feed's game pages load
// (Swipe And Play part 6, "Share my run"; packages/mminer/src/play/keep-clip.ts). Do not edit by hand.
export const KEEPER_URL = '${url}';
`;
}

/** Hosts the current build (idempotent) and points keeper-url.ts at it. */
export function hostKeeper(dir = KEEP_DIR, file = KEEP_URL_FILE) {
  if (!existsSync(KEEP_SOURCE)) throw new Error('packages/mminer/dist-keep/sap-keep.js is missing: run npm run build:keep -w @sap/mminer');
  const name = keeperName(readFileSync(KEEP_SOURCE));
  const url = `/assets/${name}`;
  hostedKeepers(dir);
  const added = !existsSync(path.join(dir, name));
  if (added) copyFileSync(KEEP_SOURCE, path.join(dir, name));
  const text = urlFileText(url);
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
  return { url, added };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.includes('--check')) {
      console.log(`keeper: ${checkKeeper()} hosted; all hosted: ${hostedKeepers().join(', ')}`);
    } else {
      const result = hostKeeper();
      console.log(result.added ? `keeper: added ${result.url} (commit it, and apps/games/src/keeper-url.ts)` : `keeper: ${result.url} already hosted`);
    }
  } catch (error) {
    console.error(`keeper: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
