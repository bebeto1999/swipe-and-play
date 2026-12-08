/**
 * The genre recipes' script skeletons are proven: both pass the AI-script check and play correctly
 * on the fake engine (block puzzle: drag to place, a full row clears, no fit = game over; snake:
 * steps, turns on a swipe, grows on the apple, dies on a wall). The capability sheet carries them.
 */
import { describe, expect, it } from 'vitest';
import { compileScript } from '@sap/mminer/runtime/scripts';
import { BLOCK_GRID_SCRIPT, GENRE_RECIPES, SNAKE_SCRIPT } from '@/ai/genre-recipes';
import { capabilitySheet } from '@/ai/capabilities';
import { FakeActor, fakeGame, runScript } from '@sap/mminer/test/helpers/fake-game';

describe('recipe scripts', () => {
  it('pass the AI-script check', () => {
    for (const [src, name] of [[BLOCK_GRID_SCRIPT, 'BlockGrid'], [SNAKE_SCRIPT, 'SnakeGame']] as const) {
      const c = compileScript({ source: src, from: 'ai', lang: 'js', name });
      expect(c.error, name).toBeFalsy();
      expect(c.behaviours[0].name).toBe(name);
    }
  });

  it('block grid: drag a piece onto the board, a full row clears, no room ends the round', () => {
    const f = fakeGame({ score: 0 });
    const s = runScript(BLOCK_GRID_SCRIPT, 'BlockGrid', f, new FakeActor('Board'), { size: 8, cell: 0.6, boardY: 1.2, trayY: -3.8, trayScale: 0.55, lift: 1.2, results: 'Results' });
    s.start();
    const st = s.state;
    expect(f.spawned.filter((a) => a.name.startsWith('Cell')).length).toBe(64);
    expect(st.tray.length).toBe(3);
    // Fill row 0 except one cell by hand, then drop a single block into the gap.
    for (let c = 1; c < 8; c++) st.grid[c] = new FakeActor('Filled', [0, 0, 0]);
    st.tray[0].shape = [[0, 0]];
    st.tray[0].blocks = [st.tray[0].blocks[0]];
    const piece = st.tray[0];
    const cell0 = [st.left + 0.5 * st.cell, st.bottom + 0.5 * st.cell];
    s.on('pointerDown', { x: 0, y: 0, world: [piece.slot, st.trayY, 0] });
    expect(st.drag).toBe(piece);
    // The piece is lifted above the finger: aim the finger below the target cell.
    s.on('pointerMove', { x: 0, y: 0, world: [cell0[0], cell0[1] - st.lift - st.cell / 2, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [cell0[0], cell0[1] - st.lift - st.cell / 2, 0] });
    expect(st.tray.length).toBe(2);
    expect(Number(f.vars.get('score'))).toBe(1 + 10);
    for (let c = 0; c < 8; c++) expect(st.grid[c]).toBeNull();
    // A drop off the board goes back to the tray.
    const p2 = st.tray[0];
    s.on('pointerDown', { x: 0, y: 0, world: [p2.slot, st.trayY, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [9, 9, 0] });
    expect(st.tray.length).toBe(2);
    // A board with single holes where (column + row) % 3 == 0: every row and column keeps a hole, no two holes
    // sit side by side. A single goes into hole 0 (nothing clears) and the two dominoes left fit nowhere.
    for (let i = 0; i < 64; i++) st.grid[i] = ((i % 8) + Math.floor(i / 8)) % 3 === 0 ? null : new FakeActor('Filled');
    const [a, b, c] = [0, 1, 2].map((i) => ({ shape: i === 0 ? [[0, 0]] : [[0, 0], [1, 0]], slot: [-1.7, 0, 1.7][i], blocks: [new FakeActor('B'), new FakeActor('B')].slice(0, i === 0 ? 1 : 2) }));
    st.tray = [a, b, c];
    const target = [st.left + 0.5 * st.cell, st.bottom + 0.5 * st.cell];
    s.on('pointerDown', { x: 0, y: 0, world: [a.slot, st.trayY, 0] });
    s.on('pointerMove', { x: 0, y: 0, world: [target[0], target[1] - st.lift - st.cell / 2, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [target[0], target[1] - st.lift - st.cell / 2, 0] });
    expect(st.grid[0]).not.toBeNull();
    expect(st.over).toBe(true);
    f.advance(2);
    expect(f.scene.go).toBe('Results');
  });

  it('snake: steps, turns, grows on the apple and dies on the wall', () => {
    const f = fakeGame({ score: 0 });
    f.named.set('Apple', new FakeActor('Apple'));
    const s = runScript(SNAKE_SCRIPT, 'SnakeGame', f, new FakeActor('Board'), { cols: 9, rows: 13, cell: 0.55, centerY: -0.4, stepTime: 0.2, minStep: 0.08, results: 'Results' });
    s.start();
    const st = s.state;
    const head = () => [st.body[0].c, st.body[0].r];
    expect(head()).toEqual([4, 6]);
    // Put the apple two cells to the right, turn right, step twice.
    st.apple = { c: 6, r: 6 };
    s.on('swipe', { dirX: 1, dirY: 0, speed: 900 });
    s.update(0.21); s.update(0.21);
    expect(head()).toEqual([6, 6]);
    expect(Number(f.vars.get('score'))).toBe(1);
    // Starting length 1 + 2 growth + 1 apple: it keeps growing for a few steps.
    for (let i = 0; i < 3; i++) s.update(0.21);
    expect(st.body.length).toBe(4);
    // Swipe left is a reversal: ignored. Running on to the right wall ends the round.
    s.on('swipe', { dirX: -1, dirY: 0, speed: 900 });
    for (let i = 0; i < 10 && !st.dead; i++) s.update(0.21);
    expect(st.dead).toBe(true);
    f.advance(1.5);
    expect(f.scene.go).toBe('Results');
  });

  it('the capability sheet carries the recipes and both skeletons', () => {
    const sheet = capabilitySheet();
    expect(sheet).toContain('## Genre recipes');
    for (const r of GENRE_RECIPES) expect(sheet).toContain(r.slice(0, 40));
    expect(sheet).toContain('behaviour("BlockGrid"');
    expect(sheet).toContain('behaviour("SnakeGame"');
  });
});
