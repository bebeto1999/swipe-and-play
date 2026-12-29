// @vitest-environment jsdom
/**
 * The pictures the AI maker's review looks at (play/snapshots.ts): the same screen a player gets. In the feed, and in
 * the studio's play test, the texts begin 64 px down (the feed's own strip); pictures without it showed the AI a clear
 * top while the player's score lay on the board (2026-12-28).
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameOptions } from '../src/runtime/game';

const made: GameOptions[] = [];
vi.mock('../src/runtime/game', () => ({
  Game: class {
    destroyed = false; sceneId: string; scene = null; vars = new Map(); input = { emit() {} }; app = { render() {} };
    canvas = document.createElement('canvas');
    constructor(_box: HTMLElement, _project: unknown, public opts: GameOptions) { made.push(opts); this.sceneId = opts.sceneId ?? ''; }
    async start() {}
    tick() {}
    destroy() { this.destroyed = true; }
  },
}));
vi.mock('../src/play/yield', () => ({ waitReal: async () => undefined }));

import { newProject } from '../src/core/defaults';
import { captureGame } from '../src/play/snapshots';

beforeEach(() => {
  made.length = 0;
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
});
afterEach(() => { vi.restoreAllMocks(); });

it('takes its pictures with the texts where the feed puts them, under its strip', async () => {
  const { shots } = await captureGame(newProject('Blob', '2d'));
  expect(shots.length).toBeGreaterThan(0);
  expect(made.length).toBeGreaterThan(0);
  // 64: the feed's strip (SAFE_AREA_TOP_PX of the SDK, and the studio's play test).
  expect(made.map((o) => o.insetTop)).toEqual(made.map(() => 64));
});
