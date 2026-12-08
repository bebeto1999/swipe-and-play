/**
 * Engine pieces added for the arcade examples: the cell grid (territory claims, counts, the world
 * frame), the Paint grid built-in that draws it, and fingerMove (every finger's drag).
 */
import { describe, expect, it } from 'vitest';
import { CellGrid, cellGridMethods, paintPixels, parseCellColor } from '@sap/mminer/runtime/cell-grid';
import { BUILTINS } from '@sap/mminer/runtime/builtins';
import { InputManager } from '@sap/mminer/runtime/input';
import { API_DOC } from '@/ai/api-doc.js';

describe('cell grid', () => {
  it('claims a closed trail and everything inside it, 4-connected so a diagonal line seals', () => {
    const g = new CellGrid(12, 10);
    g.fillRect(1, 1, 3, 3, 1);                       // home
    // A trail out of the home, round a loop and back in.
    for (let c = 3; c <= 8; c++) g.set(c, 6, 9);
    for (let r = 3; r <= 6; r++) g.set(8, r, 9);
    for (let c = 4; c <= 8; c++) g.set(c, 3, 9);
    for (let r = 4; r <= 6; r++) g.set(3, r, 9);
    g.set(6, 4, 2);                                  // another player's cell inside
    const res = g.claimEnclosed(1, 9);
    expect(g.count(9)).toBe(0);
    expect(g.get(5, 5)).toBe(1);                     // inside is claimed
    expect(g.get(6, 4)).toBe(1);
    expect(res.from['2']).toBe(1);
    expect(g.get(10, 8)).toBe(0);                    // outside stays empty
    expect(res.claimed).toBe(15 + 8);                // 15 trail cells + the 4 x 2 inside
    expect(g.count(1)).toBe(9 + 15 + 8);
    // A diagonal wall seals a corner of the grid.
    const d = new CellGrid(6, 6);
    for (let i = 0; i < 6; i++) d.set(i, i, 1);
    d.claimEnclosed(1);
    // Both triangles touch the border, so nothing is enclosed.
    expect(d.count(1)).toBe(6);
    const box = new CellGrid(7, 7);
    box.set(3, 1, 1); box.set(2, 2, 1); box.set(4, 2, 1); box.set(1, 3, 1); box.set(5, 3, 1); box.set(2, 4, 1); box.set(4, 4, 1); box.set(3, 5, 1);
    box.claimEnclosed(1);
    expect(box.get(3, 3)).toBe(1);                   // a diamond of diagonal steps holds its middle
    expect(box.get(3, 2)).toBe(1);
    expect(box.get(0, 0)).toBe(0);
  });

  it('fills, replaces, counts and keeps a version for redraws', () => {
    const g = new CellGrid(8, 8);
    const v0 = g.version;
    expect(g.fillRect(6, 6, 20, 20, 3)).toBe(4);     // clipped to the grid
    expect(g.version).toBeGreaterThan(v0);
    expect(g.replace(3, 4)).toBe(4);
    expect(g.count(4)).toBe(4);
    expect(g.get(-1, 0)).toBe(-1);
    expect(g.set(99, 0, 1)).toBe(-1);
    expect(g.histogram()[0]).toBe(60);
    const v = g.version; g.set(0, 0, 0); expect(g.version).toBe(v); // no change, no redraw
  });

  it('maps world points to cells and back over the frame it covers', () => {
    const g = new CellGrid(20, 10);
    const m = cellGridMethods(g, () => ({ x: 0, y: 0, w: 10, h: 5 }));
    expect(m.cellAt([-4.99, -2.49, 0])).toEqual([0, 0]);
    expect(m.cellAt([4.99, 2.49, 0])).toEqual([19, 9]);
    expect(m.cellAt([6, 0, 0])).toBeNull();
    expect(m.cellCenter(0, 0)).toEqual([-4.75, -2.25, 0]);
    expect(m.cellSize()).toEqual([0.5, 0.5]);
    m.setCell(3, 4, 2);
    expect(m.getCell(3, 4)).toBe(2);
    expect(m.countCells(2)).toBe(1);
    expect(m.claimEnclosed(2).claimed).toBe(0);
  });

  it('draws row 0 at the bottom of the picture and reads #RRGGBBAA colours', () => {
    const g = new CellGrid(2, 2);
    g.set(0, 0, 1);
    const px = new Uint8Array(16);
    paintPixels(g, [parseCellColor('none'), parseCellColor('#FF000080')], px);
    expect([...px.slice(8, 12)]).toEqual([255, 0, 0, 128]);  // last image row = grid row 0
    expect([...px.slice(0, 4)]).toEqual([0, 0, 0, 0]);
    expect(parseCellColor('#0F0')).toEqual([0, 255, 0, 255]);
  });

  it('is a built-in the AI can see and use, and works without a renderer', () => {
    const def = BUILTINS.paintGrid;
    expect(def.applies).toEqual(['sprite']);
    const fake = { built: { obj: { sprite: { width: 4, height: 4 } }, visual: null }, entity: {}, scale: [1, 1, 1], position: [0, 0, 0] };
    const inst = def.create(fake as never, { cols: 4, rows: 4, colors: 'none,#FF0000', smooth: false }, {} as never);
    const api = inst.api as Record<string, (...a: unknown[]) => unknown>;
    api.fillCells(0, 0, 3, 0, 1);
    expect(api.countCells(1)).toBe(4);
    expect(api.cellAt([1.9, 1.9, 0])).toEqual([3, 3]);
    expect(API_DOC).toContain('me.claimEnclosed(owner, trail)');
    expect(API_DOC).toContain('fingerMove');
  });
});

describe('fingerMove', () => {
  it('reports every finger that moves, not only the first', () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const el = {
      style: {} as Record<string, string>,
      addEventListener: (t: string, fn: (e: unknown) => void) => { listeners[t] = fn; },
      removeEventListener: () => undefined,
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture: () => undefined,
    };
    const g = globalThis as unknown as { window?: unknown };
    const had = 'window' in g;
    if (!had) g.window = { addEventListener: () => undefined, removeEventListener: () => undefined };
    try {
      const inp = new InputManager(el as never);
      const moves: Array<{ id?: number; pointers: number; x: number }> = [];
      inp.on('fingermove', (e) => moves.push(e));
      listeners.pointerdown({ pointerId: 1, clientX: 10, clientY: 10 });
      listeners.pointerdown({ pointerId: 2, clientX: 300, clientY: 700 });
      listeners.pointermove({ pointerId: 2, clientX: 320, clientY: 690 });
      listeners.pointermove({ pointerId: 1, clientX: 40, clientY: 12 });
      expect(moves.map((m) => m.id)).toEqual([2, 1]);
      expect(moves[0]).toMatchObject({ x: 320, pointers: 2 });
      inp.destroy();
    } finally { if (!had) delete g.window; }
  });
});
