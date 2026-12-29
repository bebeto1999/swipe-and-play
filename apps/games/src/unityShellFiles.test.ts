import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The page around every Unity game (unity-games/Shell/shell.js), run with a stand-in page: what it tells the feed while its files come.
const SHELL = readFileSync(new URL('../../../unity-games/Shell/shell.js', import.meta.url), 'utf8');

function page() {
  const element = () => ({ dataset: {}, style: {}, className: '', clientWidth: 412, addEventListener: vi.fn() });
  const elements = new Map(['game', 'touch', 'load', 'bar'].map((id) => [id, element()]));
  const said: unknown[] = [];
  const SAP = { mode: null, sound: true, onMode: vi.fn(), onPause: vi.fn(), onResume: vi.fn(), onSound: vi.fn(), ready: () => void said.push('ready'), event: (name: string, data: unknown) => void said.push([name, data]) };
  const window: Record<string, unknown> = { SAP, fetch: vi.fn(), addEventListener: vi.fn(), createUnityInstance: () => new Promise(() => undefined), devicePixelRatio: 2 };
  const document = { title: 'Swing Hook', hidden: false, getElementById: (id: string) => elements.get(id), addEventListener: vi.fn() };
  vm.runInNewContext(SHELL, { window, document, performance, navigator: {}, console, setTimeout, clearTimeout, DecompressionStream, getComputedStyle: () => ({ touchAction: 'pan-y' }) });
  const shell = window.SapShell as { ready: (drag: number, module: unknown) => void };
  return { said, here: () => shell.ready(0, { pauseMainLoop: vi.fn(), resumeMainLoop: vi.fn() }) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('on a slow line after 5 s it says that its files are still coming, then ready, and once more when they are there', () => {
  const { said, here } = page();
  vi.advanceTimersByTime(4999);
  expect(said).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(said).toEqual([['files', { coming: true }], 'ready']);
  vi.advanceTimersByTime(30_000);
  here();
  expect(said).toEqual([['files', { coming: true }], 'ready', ['files', { coming: false }]]);
});

it('a game that is there in time says ready and nothing more', () => {
  const { said, here } = page();
  here();
  vi.advanceTimersByTime(10_000);
  expect(said).toEqual(['ready']);
});
