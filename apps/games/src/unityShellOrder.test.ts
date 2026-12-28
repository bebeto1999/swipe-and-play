import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';

// The page around every Unity game (unity-games/Shell/shell.js), run with a stand-in page: which files it asks for, and in which order (2026-12-28).
const SHELL = readFileSync(new URL('../../../unity-games/Shell/shell.js', import.meta.url), 'utf8');
const CODE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 7, 7, 7]);
const DATA = new TextEncoder().encode('UnityWebData1.0 and the game');
const plain = (body: BodyInit) => () => new Response(body);
const GZIP = { '/assets/unity-code-1.bin': plain(gzipSync(CODE)), 'data.bin': plain(gzipSync(DATA)) };
const SMALL = { packedCode: '/packed/code.wasm', packedData: '/packed/data.data', packedBytes: '39' };

function page(dataset: Record<string, string>, files: Record<string, () => Response>, mode: string | null = null) {
  const element = (data = {}) => ({ dataset: data, style: {}, className: '', clientWidth: 412, addEventListener: vi.fn() });
  const elements = new Map(['game', 'touch', 'bar'].map((id) => [id, element()]));
  elements.set('load', element(dataset));
  const asked: string[] = [];
  let onMode: (mode: string) => void = () => undefined;
  const node = () => ({ gain: {}, threshold: {}, ratio: {}, attack: {}, release: {}, connect: () => undefined });
  class Audio {
    state = 'running';
    destination = {};
    createGain = node;
    createDynamicsCompressor = node;
    decodeAudioData = vi.fn();
  }
  const SAP = { mode, sound: true, onMode: (run: typeof onMode) => (onMode = run), onPause: vi.fn(), onResume: vi.fn(), onSound: vi.fn(), ready: vi.fn(), event: vi.fn() };
  const fetch = async (url: string) => {
    asked.push(url);
    return files[url]?.() ?? new Response('not here', { status: 404 });
  };
  const window: Record<string, unknown> = { SAP, fetch, addEventListener: vi.fn(), createUnityInstance: () => new Promise(() => undefined), devicePixelRatio: 2, AudioContext: Audio, OfflineAudioContext: Audio };
  const document = { title: 'Swing Hook', hidden: false, getElementById: (id: string) => elements.get(id), addEventListener: vi.fn() };
  const quiet = { ...console, warn: vi.fn(), error: vi.fn() };
  vm.runInNewContext(SHELL, { window, document, performance, navigator: {}, console: quiet, setTimeout: vi.fn(), clearTimeout, DecompressionStream, TransformStream, ReadableStream, Response, getComputedStyle: () => ({ touchAction: 'pan-y' }) });
  const get = window.fetch as (url: string) => Promise<Response>;
  return {
    asked,
    failed: () => SAP.event.mock.calls.length > 0,
    start: () => onMode('play'),
    code: async () => new Uint8Array(await (await get('/assets/unity-code-1.bin')).arrayBuffer()),
    data: async () => new Uint8Array(await (await get('data.bin')).arrayBuffer()),
  };
}

it('takes the packed files where the page names them, and hands Unity what is in them', async () => {
  const { asked, code, data } = page(SMALL, { ...GZIP, '/packed/code.wasm': plain(CODE), '/packed/data.data': plain(DATA) });
  expect(await code()).toEqual(CODE);
  expect(await data()).toEqual(DATA);
  expect(asked).toEqual(['/packed/code.wasm', '/packed/data.data']);
});

it.each([
  ['is missing', () => new Response('', { status: 404 })],
  ['is answered with a page', plain('<!doctype html><title>Games</title>')],
  ['reaches the phone still packed', plain(new Uint8Array([91, 4, 1, 0, 9, 9]))],
  ['does not come at all', () => { throw new TypeError('Failed to fetch'); }],
])('takes the plain file when a packed one %s, without telling the feed of an error', async (_what, answer) => {
  const { asked, code, data, failed } = page(SMALL, { ...GZIP, '/packed/code.wasm': answer, '/packed/data.data': answer });
  expect(await code()).toEqual(CODE);
  expect(await data()).toEqual(DATA);
  expect(asked).toEqual(['/packed/code.wasm', '/assets/unity-code-1.bin', '/packed/data.data', 'data.bin']);
  expect(failed()).toBe(false);
});

it('the instruments and the music wait until both files of the game are in, also when Play was tapped before; a song does not', async () => {
  const { asked, start, code, data } = page({ kit: 'kit.mp3', kitAt: '1:0.2:0.5', music: 'music.mp3', loop: '0,1,2', song: 'song.mp3' }, GZIP, 'play');
  start();
  await data();
  expect(asked).toEqual(['song.mp3', 'data.bin']); // the game gives its song 4 seconds once it runs: it has to come with the game
  await code();
  expect(asked.slice(0, 3)).toEqual(['song.mp3', 'data.bin', '/assets/unity-code-1.bin']);
  expect(asked.slice(3).sort()).toEqual(['kit.mp3', 'music.mp3']);
});
