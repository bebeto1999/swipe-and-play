// The games' biggest files a quarter smaller (2026-12-28): the Unity code (12 MB) and data of each game, and the engine runtime of our own
// games, packed once with brotli at its best (minutes a file, far too slow for the edge, which packs scripts quickly and .bin files not at all)
// and served as they are at /packed/ (apps/games/src/headers.ts: `Content-Encoding: br`, no-transform). The browser unpacks them itself.
//
// scripts/deploy.mjs runs it on the built game origin (apps/games/dist-deploy) only: the builds under public/ and the dev server keep the plain
// files, which stay on the live site too, as the way back:
//
//   1. every packed file is written to <dist>/packed/, its name holding the hash of what it unpacks to (kept in node_modules/.cache/sap-packed,
//      so only a new file costs its minutes: about ten the first time);
//   2. a page names a packed file only when the live site already sends exactly that file, unpacked and compared byte for byte. So the first
//      deploy only puts the files up, the next one (`npm run deploy -- --only=games` again) uses them, and a host that would pack them
//      a second time never reaches a player;
//   3. on the phone, a Unity page takes the plain file when the packed one does not come right (unity-games/Shell/shell.js), and so does a page
//      of our own engine (the small script after its runtime).
//
//   node scripts/packed.mjs <dist> [--live=https://...]    by hand; without --live it only makes the files
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE_DIR = path.join(ROOT, 'node_modules', '.cache', 'sap-packed');
/** Files packed at the same time: each takes one core and a few hundred MB. */
const TOGETHER = 4;
const sha8 = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 8);
const brotli = promisify(zlib.brotliCompress);
const pack = (bytes, text) =>
  brotli(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.length, [zlib.constants.BROTLI_PARAM_MODE]: text ? zlib.constants.BROTLI_MODE_TEXT : zlib.constants.BROTLI_MODE_GENERIC } });

const RUNTIME = /<script src="\/assets\/(mminer-runtime-[0-9a-f]{8})\.js"><\/script>/;
const CODE = / data-code="\/assets\/(unity-code-[0-9a-f]{8})\.bin"/;
/** After a runtime: loads the plain one when the packed one did not run. `document.write` keeps its place in the order. */
const AGAIN = `/* scripts/packed.mjs: the packed engine did not come right on this phone, so the plain file does. */
if (!window.mminer) document.write('<script src="' + document.currentScript.dataset.src + '"><\\/script>');
`;
export const AGAIN_URL = `/assets/sap-again-${sha8(AGAIN)}.js`;

/** The big files a build's page loads: what each is, the file in the built site, and the start of its packed name. */
export function bigFiles(id, html) {
  const code = CODE.exec(html)?.[1];
  if (code) return [{ kind: 'code', file: `assets/${code}.bin`, name: 'unity-code', ext: 'wasm', gzip: true }, { kind: 'data', file: `builds/${id}/data.bin`, name: `unity-data-${id}`, ext: 'data', gzip: true }];
  const runtime = RUNTIME.exec(html)?.[1];
  return runtime ? [{ kind: 'runtime', file: `assets/${runtime}.js`, name: 'mminer-runtime', ext: 'js', gzip: false }] : [];
}

/** The page naming its packed files (`{kind: {url, bytes}}`, unpacked bytes), or as it is when one of them is missing. */
export function packedPage(html, files) {
  if (files.runtime) return html.replace(RUNTIME, (_, name) => `<script src="${files.runtime.url}"></script>\n<script src="${AGAIN_URL}" data-src="/assets/${name}.js"></script>`);
  if (!files.code || !files.data) return html;
  return html
    .replace(/(<link rel="preload" href=")[^"]*unity-code[^"]*"/, `$1${files.code.url}"`)
    .replace(/(<link rel="preload" href=")data\.bin"/, `$1${files.data.url}"`)
    .replace('<div id="load"', `<div id="load" data-packed-code="${files.code.url}" data-packed-data="${files.data.url}" data-packed-bytes="${files.code.bytes + files.data.bytes}"`);
}

/** What a phone's browser asks for: a host may answer it with another packing than a request that takes brotli alone. */
export const PHONE_TAKES = 'gzip, deflate, br, zstd';
/** Whether the live site sends a phone exactly these bytes at `url`: packed as it says, once, and nothing else (a missing file is answered with a page). */
export async function sentRight(url, hash, get = fetch) {
  try {
    const response = await get(url, { headers: { 'accept-encoding': PHONE_TAKES, 'cache-control': 'no-cache' } });
    if (!response.ok || response.headers.get('content-encoding') !== 'br') return false;
    return sha8(Buffer.from(await response.arrayBuffer())) === hash;
  } catch {
    return false;
  }
}

/** Packs a built game origin in place; `live` is its public address (null: the pages stay as they are). */
export async function packSite(dist, { live = null, cache = CACHE_DIR, get = fetch, say = console.log } = {}) {
  const builds = path.join(dist, 'builds');
  const pages = readdirSync(builds)
    .map((id) => ({ id, file: path.join(builds, id, 'index.html') }))
    .filter((page) => existsSync(page.file))
    .map((page) => ({ ...page, html: readFileSync(page.file, 'utf8') }));
  const wanted = new Map();
  for (const page of pages) for (const big of bigFiles(page.id, page.html)) if (existsSync(path.join(dist, big.file))) wanted.set(big.file, big);
  mkdirSync(path.join(dist, 'packed'), { recursive: true });
  mkdirSync(cache, { recursive: true });
  const done = new Map();
  const queue = [...wanted.values()];
  await Promise.all(
    Array.from({ length: TOGETHER }, async () => {
      for (let big = queue.shift(); big; big = queue.shift()) {
        const stored = readFileSync(path.join(dist, big.file));
        const bytes = big.gzip ? zlib.gunzipSync(stored) : stored;
        const hash = sha8(bytes);
        const name = `${big.name}-${hash}.${big.ext}`;
        const kept = path.join(cache, `${name}.br`);
        if (!existsSync(kept)) {
          say(`packed: ${big.file} ...`);
          const small = await pack(bytes, big.ext === 'js');
          writeFileSync(`${kept}.part`, small);
          renameSync(`${kept}.part`, kept);
        }
        const small = readFileSync(kept);
        if (sha8(zlib.brotliDecompressSync(small)) !== hash) throw new Error(`${kept} does not unpack to ${big.file}: delete it and run again`);
        writeFileSync(path.join(dist, 'packed', name), small);
        const url = `/packed/${name}`;
        done.set(big.file, { url, bytes: bytes.length, was: stored.length, now: small.length, right: live !== null && (await sentRight(`${live}${url}`, hash, get)) });
      }
    }),
  );
  writeFileSync(path.join(dist, AGAIN_URL), AGAIN);
  let named = 0;
  for (const page of pages) {
    const files = Object.fromEntries(bigFiles(page.id, page.html).map((big) => [big.kind, done.get(big.file)]).filter(([, file]) => file?.right));
    const html = packedPage(page.html, files);
    if (html === page.html) continue;
    writeFileSync(page.file, html);
    named += 1;
  }
  const waiting = [...done.values()].filter((file) => !file.right).length;
  return { files: done.size, waiting, named, pages: pages.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dist] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!dist) throw new Error('packed.mjs <dist> [--live=https://...]');
  const live = process.argv.find((a) => a.startsWith('--live='))?.slice('--live='.length) ?? null;
  console.log(await packSite(path.resolve(dist), { live }));
}
