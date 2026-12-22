/**
 * Double Up: the slide rules (moves, single merges, no merge chains, no-op moves), a bot that swipes
 * through the real script and builds big tiles, an idle player who scores nothing, the one undo,
 * game over on a locked board and the project around it.
 */
import { describe, expect, it } from 'vitest';
import { BOARD_Y, DOUBLE_UP_SOURCE, FEED_SECONDS, SLIDE_TIME, doubleUpProject } from '../src/examples/puzzle/doubleup';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Grid = number[];
type Slide = { grid: Grid; gained: number; moved: boolean; merges: number };
type Core = { slide(g: Grid, dir: string): Slide; canMove(g: Grid): boolean; maxOf(g: Grid): number; move(dir: string): boolean };

function boot(seed = 7) {
  const f = fakeGame({ bestScore: 0, bestTile: 0 });
  const me = new FakeActor('Board');
  const s = runScript(DOUBLE_UP_SOURCE, 'Double up', f, me, { seed });
  s.start();
  const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
  tick(0.4);
  return { f, s, st: s.state, core: s.state.core as Core, me, tick };
}

const row = (...v: number[]) => [...v, ...new Array(16 - v.length).fill(0)];

describe('Double Up rules', () => {
  const { core } = boot();

  it('slides tiles to the wall and merges a pair once', () => {
    expect(core.slide(row(0, 2, 0, 2), 'left').grid.slice(0, 4)).toEqual([4, 0, 0, 0]);
    expect(core.slide(row(2, 2, 2, 2), 'left').grid.slice(0, 4)).toEqual([4, 4, 0, 0]);
    expect(core.slide(row(2, 2, 4, 0), 'left').grid.slice(0, 4)).toEqual([4, 4, 0, 0]);   // no 8 in one move
    expect(core.slide(row(4, 2, 2, 0), 'right').grid.slice(0, 4)).toEqual([0, 0, 4, 4]);
    expect(core.slide(row(2, 2, 2, 0), 'right').grid.slice(0, 4)).toEqual([0, 0, 2, 4]);
    const r = core.slide(row(8, 8, 4, 4), 'left');
    expect(r.grid.slice(0, 4)).toEqual([16, 8, 0, 0]);
    expect(r.gained).toBe(24);
    expect(r.merges).toBe(2);
  });

  it('slides columns up and down', () => {
    const g = new Array(16).fill(0); g[0] = 2; g[8] = 2; g[12] = 4;
    const down = core.slide(g, 'down').grid;
    expect([down[0], down[4], down[8], down[12]]).toEqual([0, 0, 4, 4]);
    const up = core.slide(g, 'up').grid;
    expect([up[0], up[4], up[8], up[12]]).toEqual([4, 4, 0, 0]);
  });

  it('knows a move that changes nothing, and a locked board', () => {
    expect(core.slide(row(2, 4, 8, 16), 'left').moved).toBe(false);
    const locked = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
    expect(core.canMove(locked)).toBe(false);
    locked[15] = 4;   // two 4s side by side
    expect(core.canMove(locked)).toBe(true);
  });
});

describe('Double Up script, headless', () => {
  it('starts with two tiles and a player who does nothing scores nothing', () => {
    const { f, st, tick } = boot(3);
    expect(st.grid.filter((v: number) => v).length).toBe(2);
    tick(30);
    expect(f.vars.get('score')).toBe(0);
    expect(st.over).toBe(false);
  });

  it('spawns a tile only after a move that changed the board', () => {
    const { st, core, tick } = boot(5);
    st.grid = row(2, 4, 8, 16);
    expect(core.move('left')).toBe(false);
    tick(0.3);
    expect(st.grid.filter((v: number) => v).length).toBe(4);
    expect(core.move('down')).toBe(true);
    tick(0.3);
    expect(st.grid.filter((v: number) => v).length).toBe(5);
  });

  it('a bot that keeps big tiles in a corner builds a 256 tile and a real score', () => {
    const { f, st, core, tick } = boot(11);
    const order = ['down', 'left', 'right', 'up'];
    const empties = (g: Grid) => g.filter((v) => !v).length;
    for (let i = 0; i < 3000 && !st.over; i++) {
      // Greedy: most free cells after the move, then points; keep "up" as the last resort.
      let best = '', bestScore = -Infinity;
      for (const d of order) {
        const r = core.slide(st.grid, d);
        if (!r.moved) continue;
        const sc = empties(r.grid) * 10 + r.gained + (d === 'up' ? -1000 : 0) + (r.grid[12] === core.maxOf(r.grid) ? 30 : 0);
        if (sc > bestScore) { bestScore = sc; best = d; }
      }
      if (!best) break;
      core.move(best);
      tick(SLIDE_TIME + 0.05);
    }
    expect(core.maxOf(st.grid)).toBeGreaterThanOrEqual(256);
    expect(Number(f.vars.get('score'))).toBeGreaterThan(2000);
    expect(st.over).toBe(true);
    expect(f.vars.get('bestScore')).toBe(f.vars.get('score'));
    expect(Number(f.vars.get('bestTile'))).toBeGreaterThanOrEqual(256);
    tick(1.5);
    expect(f.screens.has('Results')).toBe(true);
    expect(String(f.vars.get('resultMedal'))).toMatch(/Bronze|Silver|Gold|Crown/);
  });

  it('swipes from the finger and the arrow keys both move the board', () => {
    const { st, s, tick } = boot(9);
    st.grid = row(2, 0, 0, 2);
    s.on('pointerDown', { x: 0, y: 0, world: [1, 0, 0] });
    s.on('pointerMove', { x: 0, y: 0, world: [0.2, 0.1, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [0.2, 0.1, 0] });
    tick(0.3);
    expect(st.grid[0]).toBe(4);
    st.grid = new Array(16).fill(0); st.grid[0] = 8; st.grid[4] = 8;
    s.on('keyDown', 'ArrowDown');
    tick(0.3);
    expect(st.grid[12]).toBe(16);
  });

  it('undo takes the last move back, once per game', () => {
    const { f, st, core, me, tick } = boot(13);
    st.grid = row(2, 2, 0, 0); st.score = 0;
    core.move('left');
    tick(0.3);
    expect(st.score).toBe(4);
    (me as unknown as { undo(): void }).undo();
    expect(st.grid.slice(0, 4)).toEqual([2, 2, 0, 0]);
    expect(st.grid.filter((v: number) => v).length).toBe(2);
    expect(f.vars.get('score')).toBe(0);
    expect(f.vars.get('undoLeft')).toBe(0);
    core.move('left');
    tick(0.3);
    (me as unknown as { undo(): void }).undo();
    expect(st.score).toBe(4);
    expect(f.texts).toContain('No undo left');
  });

  it('ends the game when the last tile locks the board', () => {
    const { f, st, core, tick } = boot(17);
    // One gap: sliding right opens the bottom-left cell and the new tile (a 4) locks the board.
    st.grid = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 2, 0, 4, 2];
    st.rng = () => 0;   // the first empty cell, and a 4
    core.move('right');
    tick(0.3);
    expect(st.grid.every((v: number) => v > 0)).toBe(true);
    expect(core.canMove(st.grid)).toBe(false);
    expect(st.over).toBe(true);
    tick(1.5);
    expect(f.screens.has('Results')).toBe(true);
    expect(f.vars.get('resultTitle')).toBe('No more moves');
  });

  it('shows the 2048 card the first time the big tile appears', () => {
    const { f, st, core, tick } = boot(19);
    st.grid = row(1024, 1024);
    core.move('left');
    tick(1);
    expect(st.grid[0]).toBe(2048);
    expect(f.vars.get('reached2048')).toBe(true);
    expect(f.screens.has('You made it')).toBe(true);
  });
});

describe('Double Up project', () => {
  const p = doubleUpProject();

  it('is listed in the puzzle section as a 2D game with a title, the board and saved bests', () => {
    const ex = EXAMPLES.find((e) => e.id === 'doubleup');
    expect(ex?.section).toBe('puzzle');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    expect(p.variables.find((v) => v.name === 'bestScore')?.saved).toBe(true);
    expect(p.variables.find((v) => v.name === 'bestTile')?.saved).toBe(true);
    for (const n of ['Pause', 'Results', 'You made it', 'Title screen', 'Board HUD']) expect(p.screens.some((s) => s.name === n), n).toBe(true);
  });

  it('has hidden templates for what the script spawns, and the undo button reaches the script', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Tile', 'Tile number']) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    expect(play.objects.filter((o) => o.name === 'Board').length).toBe(1);
    const hud = p.screens.find((s) => s.name === 'Board HUD')!;
    expect(hud.elements.some((e) => e.actions?.some((a) => a.type === 'callScript' && a.params.target === 'Board' && a.params.method === 'undo'))).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Double Up in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', seed = 7) {
    const f = fakeGame({ bestScore: 0, bestTile: 0 });
    f.feed.mode = mode;
    const s = runScript(DOUBLE_UP_SOURCE, 'Double up', f, new FakeActor('Board'), { seed });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    tick(0.4);
    return { f, s, st: s.state, core: s.state.core as Core, tick };
  }

  it('the preview card plays itself (tiles slide and merge with no touches) and ignores touches', () => {
    const b = bootIn('preview');
    b.tick(30);
    expect(b.st.moves).toBeGreaterThan(40);
    expect(b.core.maxOf(b.st.grid)).toBeGreaterThanOrEqual(32);
    b.st.botWait = 99;
    const moves = b.st.moves;
    b.s.on('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    b.s.on('pointerMove', { x: 0, y: 0, world: [2, 0, 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [2, 0, 0] });
    b.tick(0.5);
    expect(b.st.moves).toBe(moves);
  });

  it('a tap on a side of the board slides that way; a release the feed took does nothing', () => {
    const b = bootIn('play');
    expect(b.f.vars.get('timeLeft')).toBe(FEED_SECONDS);
    b.st.grid = row(0, 0, 0, 2);
    const tap = (x: number, y: number, cancelled = false) => {
      b.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
      b.s.on('pointerUp', { x: 0, y: 0, world: [x, y, 0], ...(cancelled ? { cancelled: true } : {}) });
      b.tick(0.3);
    };
    tap(-2.5, BOARD_Y, true);
    expect(b.st.moves).toBe(0);
    tap(-2.5, BOARD_Y);
    expect(b.st.moves).toBe(1);
    expect(b.st.grid[0]).toBe(2);
    tap(0, BOARD_Y - 2.5);
    expect(b.st.moves).toBe(2);
    expect(b.st.grid[12]).toBeGreaterThanOrEqual(2);
  });

  it('a run is a round against the clock: time up shows the Results screen (the feed\'s end of the run)', () => {
    const b = bootIn('play');
    b.tick(FEED_SECONDS - 1);
    expect(b.f.screens.has('Results')).toBe(false);
    expect(b.f.vars.get('timeLeft')).toBe(1);
    b.tick(2);
    expect(b.st.over).toBe(true);
    expect(b.f.vars.get('resultTitle')).toBe('Time!');
    expect(b.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: Play at once, its own demo, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'doubleup')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
