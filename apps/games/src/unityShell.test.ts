import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

// The page around every Unity game (unity-games/Shell/shell.js; share.mjs puts it in the builds), run here with a stand-in page.
const SHELL = readFileSync(new URL('../../../unity-games/Shell/shell.js', import.meta.url), 'utf8');

function page() {
  const listeners = new Map<string, () => void>();
  const element = (id: string) => ({
    id,
    dataset: {},
    style: {},
    className: '',
    clientWidth: 412,
    addEventListener: (type: string, run: () => void) => void listeners.set(`${id} ${type}`, run),
  });
  const elements = new Map(['game', 'touch', 'load', 'bar'].map((id) => [id, element(id)]));
  const SAP = { mode: null, sound: true, onMode: vi.fn(), onPause: vi.fn(), onResume: vi.fn(), onSound: vi.fn(), ready: vi.fn(), event: vi.fn() };
  const engine = { pauseMainLoop: vi.fn(), resumeMainLoop: vi.fn() };
  const window: Record<string, unknown> = { SAP, fetch: vi.fn(), addEventListener: vi.fn(), createUnityInstance: () => new Promise(() => undefined), devicePixelRatio: 2 };
  const document = { title: 'Swing Hook', hidden: false, getElementById: (id: string) => elements.get(id), addEventListener: vi.fn() };
  vm.runInNewContext(SHELL, { window, document, performance, navigator: {}, console, setTimeout, clearTimeout, DecompressionStream, getComputedStyle: () => ({ touchAction: 'pan-y' }) });
  return { SAP, engine, shell: window.SapShell as { ready: (drag: number, module: unknown) => void }, lose: () => listeners.get('game webglcontextlost')?.() };
}

describe('a Unity game whose picture the phone took away (2026-12-28)', () => {
  it('tells the feed, once, and stops: Unity cannot draw again in the same page', () => {
    const { SAP, engine, shell, lose } = page();
    shell.ready(0, engine);
    expect(SAP.ready).toHaveBeenCalledTimes(1);
    lose();
    lose();
    expect(SAP.event.mock.calls).toEqual([['load-error', { message: 'The picture was lost.' }]]);
    expect(engine.pauseMainLoop).toHaveBeenCalledTimes(1);
  });

  it('never says ready when it was lost while the game still loaded', () => {
    const { SAP, engine, shell, lose } = page();
    lose();
    shell.ready(0, engine);
    expect(SAP.event).toHaveBeenCalledTimes(1);
    expect(SAP.ready).not.toHaveBeenCalled();
  });
});
