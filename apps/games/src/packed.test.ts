import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// scripts/packed.mjs (npm run deploy): the big files of the built game origin, packed, and the pages that may name them.
const { packSite, AGAIN_URL } = await import(/* @vite-ignore */ new URL('../../../scripts/packed.mjs', import.meta.url).href);

const CODE = Buffer.from('\0asm the code of the game, the code of the game');
const DATA = Buffer.from('UnityWebData1.0 the data of the game');
const RUNTIME = Buffer.from('var mminer = {}; // the engine');
const UNITY = `<link rel="preload" href="/assets/unity-code-0a1b2c3d.bin" as="fetch" crossorigin>
<link rel="preload" href="data.bin" as="fetch" crossorigin>
<div id="load" data-code="/assets/unity-code-0a1b2c3d.bin" data-bytes="80"></div>`;
const OWN = `<script src="game.js"></script>
<script src="/assets/mminer-runtime-0a1b2c3d.js"></script>
<script src="/assets/sap-keep-3abfc84e.js"></script>`;
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex').slice(0, 8);
const URLS = { code: `/packed/unity-code-${hash(CODE)}.wasm`, data: `/packed/unity-data-hook-${hash(DATA)}.data`, runtime: `/packed/mminer-runtime-${hash(RUNTIME)}.js` };

let dir: string;
const at = (file: string) => join(dir, 'dist', file);
const put = (file: string, body: string | Buffer) => {
  mkdirSync(dirname(at(file)), { recursive: true });
  writeFileSync(at(file), body);
};
const page = (id: string) => readFileSync(at(`builds/${id}/index.html`), 'utf8');
const pack = (get: unknown, live: string | null = 'https://games.example') => packSite(join(dir, 'dist'), { live, cache: join(dir, 'cache'), get, say: () => undefined });
/** The live site, as Node's fetch reads it: what the packed file unpacks to, with the header it came with. */
const site = (change: (packed: Buffer) => Buffer = (packed) => brotliDecompressSync(packed)) =>
  vi.fn(async (url: string) => new Response(new Uint8Array(change(readFileSync(at(new URL(url).pathname)))), { headers: { 'content-encoding': 'br' } }));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'packed-'));
  put('assets/unity-code-0a1b2c3d.bin', gzipSync(CODE));
  put('assets/mminer-runtime-0a1b2c3d.js', RUNTIME);
  put('builds/hook/index.html', UNITY);
  put('builds/hook/data.bin', gzipSync(DATA));
  put('builds/tower/index.html', OWN);
  put('builds/parade/index.html', '<script src="pop-parade.js"></script>');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('the first deploy only puts the packed files up: no page names a file the live site does not send yet', async () => {
  const missing = vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
  expect(await pack(missing)).toEqual({ files: 3, waiting: 3, named: 0, pages: 3 });
  expect([page('hook'), page('tower')]).toEqual([UNITY, OWN]);
  expect(brotliDecompressSync(readFileSync(at(URLS.code)))).toEqual(CODE);
  expect(brotliDecompressSync(readFileSync(at(URLS.data)))).toEqual(DATA);
  expect(brotliDecompressSync(readFileSync(at(URLS.runtime)))).toEqual(RUNTIME);
});

it('names them once the live site sends exactly those files, and keeps the plain ones as the way back', async () => {
  expect(await pack(site())).toEqual({ files: 3, waiting: 0, named: 2, pages: 3 });
  expect(page('hook')).toContain(`<link rel="preload" href="${URLS.code}" as="fetch" crossorigin>\n<link rel="preload" href="${URLS.data}" as="fetch" crossorigin>`);
  expect(page('hook')).toContain(`data-packed-code="${URLS.code}" data-packed-data="${URLS.data}" data-packed-bytes="${CODE.length + DATA.length}" data-code="/assets/unity-code-0a1b2c3d.bin" data-bytes="80"`);
  expect(page('tower')).toBe(OWN.replace('<script src="/assets/mminer-runtime-0a1b2c3d.js"></script>', `<script src="${URLS.runtime}"></script>\n<script src="${AGAIN_URL}" data-src="/assets/mminer-runtime-0a1b2c3d.js"></script>`));
  expect(page('parade')).toBe('<script src="pop-parade.js"></script>');
  expect(existsSync(at(AGAIN_URL))).toBe(true);
  expect(gunzipSync(readFileSync(at('builds/hook/data.bin')))).toEqual(DATA);
});

it('names none that comes packed twice, changed or not at all', async () => {
  for (const get of [site((packed) => brotliCompressSync(packed)), site(() => Buffer.from('another file')), vi.fn(async () => Promise.reject(new TypeError('fetch failed')))]) {
    expect(await pack(get)).toMatchObject({ waiting: 3, named: 0 });
  }
  expect([page('hook'), page('tower')]).toEqual([UNITY, OWN]);
});

it('asks as a phone does: a host that packs anew for one that takes more than brotli is found out', async () => {
  const right = site();
  const get = vi.fn(async (url: string, init?: { headers: Record<string, string> }) => (init?.headers['accept-encoding'] === 'br' ? right(url) : new Response(new Uint8Array(readFileSync(at(new URL(url).pathname))), { headers: { 'content-encoding': 'gzip' } })));
  expect(await pack(get)).toMatchObject({ waiting: 3, named: 0 });
  expect(get.mock.calls[0]?.[1]?.headers['accept-encoding']).toBe('gzip, deflate, br, zstd');
});

it('names a game’s code and data together or not at all', async () => {
  const get = site();
  await pack(vi.fn(async (url: string) => (url.includes('unity-data') ? new Response('', { status: 404 }) : get(url))));
  expect(page('hook')).toBe(UNITY);
  expect(page('tower')).not.toBe(OWN);
});
