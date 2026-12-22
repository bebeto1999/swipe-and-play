/**
 * Block Drop: a bot drags pieces through the real script (press in the tray, drag over the board,
 * let go) and clears lines and builds a score; an idle player scores nothing; line clears, streaks,
 * the empty-board bonus, a drop that does not fit and game over follow the rules; the project is a
 * well-formed listed game.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK_DROP_SOURCE, LIFT, LINE_POINTS, N, PIECES, TRAY_X, TRAY_Y, blockDropProject } from '../src/examples/puzzle/blockdrop';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Cells = Array<[number, number]>;
type Piece = { slot: number; cells: Cells; w: number; h: number; dim: boolean; color?: string; blocks: FakeActor[] };
type Core = {
  fits(g: unknown[][], cells: Cells, c: number, r: number): boolean;
  linesWith(g: unknown[][], cells: Cells, c: number, r: number): { rows: number[]; cols: number[] };
  fingerFor(piece: Piece, c: number, r: number): [number, number, number];
};

function boot(seed = 21) {
  const f = fakeGame({ bestScore: 0 });
  const s = runScript(BLOCK_DROP_SOURCE, 'Block drop', f, new FakeActor('Board'), { seed });
  s.start();
  const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
  tick(1);
  return { f, s, st: s.state, core: s.state.core as Core, tick };
}

/** Drags the piece in a tray slot to put its top-left block on (c, r), like a finger would. */
function dragTo(b: ReturnType<typeof boot>, piece: Piece, c: number, r: number) {
  const w = b.core.fingerFor(piece, c, r);
  b.s.on('pointerDown', { x: 0, y: 0, world: [TRAY_X[piece.slot] + 0.2, TRAY_Y + 0.1, 0] });
  b.s.on('pointerMove', { x: 0, y: 0, world: [(TRAY_X[piece.slot] + w[0]) / 2, (TRAY_Y + w[1]) / 2, 0] });
  b.s.on('pointerMove', { x: 0, y: 0, world: w });
  b.s.on('pointerUp', { x: 0, y: 0, world: w });
  b.tick(0.6);
}

/** Greedy bot: the placement that clears the most lines, then hugs walls and blocks. */
function bestMove(st: { grid: unknown[][]; tray: Array<Piece | null> }, core: Core) {
  let best: { piece: Piece; c: number; r: number; score: number } | null = null;
  for (const piece of st.tray) {
    if (!piece) continue;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!core.fits(st.grid, piece.cells, c, r)) continue;
      const { rows, cols } = core.linesWith(st.grid, piece.cells, c, r);
      let touch = 0;
      for (const [x, y] of piece.cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + x + dx, rr = r + y + dy;
        if (cc < 0 || rr < 0 || cc >= N || rr >= N || st.grid[rr][cc]) touch++;
      }
      const score = (rows.length + cols.length) * 100 + touch - piece.cells.length * 0.5;
      if (!best || score > best.score) best = { piece, c, r, score };
    }
  }
  return best;
}

describe('Block Drop pieces', () => {
  it('has small pieces from the start and bigger ones later, all connected', () => {
    expect(PIECES.filter((p) => p.from === 0).every((p) => p.cells.length <= 4)).toBe(true);
    expect(PIECES.some((p) => p.cells.length === 9 && p.from > 0)).toBe(true);
    for (const p of PIECES) {
      const key = new Set(p.cells.map(([x, y]) => `${x},${y}`));
      const seen = new Set([`${p.cells[0][0]},${p.cells[0][1]}`]);
      const todo = [p.cells[0]];
      while (todo.length) {
        const [x, y] = todo.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + dx},${y + dy}`; if (key.has(k) && !seen.has(k)) { seen.add(k); todo.push([x + dx, y + dy]); } }
      }
      expect(seen.size).toBe(p.cells.length);
    }
  });
});

describe('Block Drop script, headless', () => {
  it('deals three pieces, and a player who does nothing scores nothing', () => {
    const b = boot();
    expect(b.st.tray.filter(Boolean).length).toBe(3);
    b.tick(20);
    expect(b.f.vars.get('score')).toBe(0);
    expect(b.st.over).toBe(false);
  });

  it('a bot dragging pieces clears lines, keeps streaks and scores', () => {
    const b = boot(5);
    let placed = 0;
    for (let i = 0; i < 80 && !b.st.over; i++) {
      const m = bestMove(b.st, b.core);
      if (!m) break;
      const before = b.st.placed;
      dragTo(b, m.piece, m.c, m.r);
      expect(b.st.placed, 'the drag placed the piece').toBe(before + 1);
      placed++;
    }
    expect(placed).toBeGreaterThanOrEqual(40);
    expect(b.st.lines).toBeGreaterThanOrEqual(10);
    expect(Number(b.f.vars.get('score'))).toBeGreaterThan(250);
    expect(b.st.bestStreak).toBeGreaterThanOrEqual(2);
    expect(b.f.vars.get('bestScore')).toBe(b.f.vars.get('score'));
  });

  it('a drop on a taken cell or off the board goes back to the tray', () => {
    const b = boot(8);
    const piece = b.st.tray[0] as Piece;
    dragTo(b, piece, N + 2, 0);
    expect(b.st.placed).toBe(0);
    expect(b.st.tray[0]).toBe(piece);
    b.st.grid[0][0] = { a: null, color: '#fff' };
    dragTo(b, piece, 0, 0);
    expect(b.st.placed).toBe(0);
  });

  it('clears a full row and a full column at once and scores the double', () => {
    const b = boot(9);
    // Fill row 7 and column 7 except the corner, then drop a single block there.
    for (let i = 0; i < N - 1; i++) { b.st.grid[N - 1][i] = { a: new FakeActor('x'), color: '#fff' }; b.st.grid[i][N - 1] = { a: new FakeActor('y'), color: '#fff' }; }
    const single: Piece = { slot: 0, cells: [[0, 0]], w: 1, h: 1, dim: false, color: '#FF5D73', blocks: [new FakeActor('b')] };
    b.st.tray[0] = single;
    const before = b.st.score;
    dragTo(b, single, N - 1, N - 1);
    expect(b.st.grid[N - 1].every((x: unknown) => !x)).toBe(true);
    expect(b.st.grid.every((row: unknown[]) => !row[N - 1])).toBe(true);
    expect(b.st.lines).toBe(2);
    // One block, two lines; the board is then empty: +300.
    expect(b.st.score - before).toBe(1 + LINE_POINTS[2] + 300);
    expect(b.f.texts).toContain('Great!');
  });

  it('ends the game when nothing in the tray fits', () => {
    const b = boot(12);
    // A checkerboard of blocks leaves only single holes; a tray of dominoes cannot go anywhere.
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) b.st.grid[r][c] = (r + c) % 2 ? null : { a: new FakeActor('k'), color: '#fff' };
    const domino = (slot: number): Piece => ({ slot, cells: [[0, 0], [1, 0]], w: 2, h: 1, dim: false, color: '#FF5D73', blocks: [new FakeActor('d1'), new FakeActor('d2')] });
    b.st.tray = [domino(0), domino(1), { slot: 2, cells: [[0, 0]], w: 1, h: 1, dim: false, color: '#FF5D73', blocks: [new FakeActor('s')] }];
    dragTo(b, b.st.tray[2] as Piece, 1, 0);   // the single block fills a hole; the dominoes have nowhere to go
    expect(b.st.over).toBe(true);
    expect(b.st.tray[0].dim).toBe(true);
    b.tick(2);
    expect(b.f.screens.has('Results')).toBe(true);
    expect(b.f.vars.get('resultTitle')).toBe('No room left');
  });
});

describe('Block Drop project', () => {
  const p = blockDropProject();

  it('is a listed 2D puzzle game with a title, the board, pause and game over', () => {
    const ex = EXAMPLES.find((e) => e.id === 'blockdrop');
    expect(ex?.section).toBe('puzzle');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    expect(p.variables.find((v) => v.name === 'bestScore')?.saved).toBe(true);
    for (const n of ['Pause', 'Results', 'Title screen']) expect(p.screens.some((s) => s.name === n), n).toBe(true);
  });

  it('has hidden templates for the cells and blocks the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...BLOCK_DROP_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    expect([...spawned].sort()).toEqual(['Block', 'Cell']);
    for (const n of spawned) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Block Drop in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', seed = 21) {
    const f = fakeGame({ bestScore: 0 });
    f.feed.mode = mode;
    const s = runScript(BLOCK_DROP_SOURCE, 'Block drop', f, new FakeActor('Board'), { seed });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    tick(1);
    return { f, s, st: s.state, core: s.state.core as Core, tick };
  }
  const press = (b: ReturnType<typeof bootIn>, w: number[], cancelled = false) => {
    b.s.on('pointerDown', { x: 0, y: 0, world: [w[0], w[1], 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [w[0], w[1], 0], ...(cancelled ? { cancelled: true } : {}) });
  };

  it('the preview card plays itself: pieces land and lines clear with no touches', () => {
    const b = bootIn('preview', 5);
    for (let k = 0; k < 40 && !b.st.over; k++) b.tick(1);
    expect(b.st.placed).toBeGreaterThan(20);
    expect(b.st.lines).toBeGreaterThan(2);
  });

  it('the preview ignores touches', () => {
    const b = bootIn('preview');
    for (let i = 0; i < 120 && (b.st.bot || b.st.drag); i++) b.tick(1 / 60);
    b.st.botWait = 99;
    expect(b.st.bot).toBeNull();
    const placed = b.st.placed;
    const piece = b.st.tray.find((t: Piece | null) => t && !t.dim) as Piece;
    press(b, [TRAY_X[piece.slot], TRAY_Y]);
    b.tick(0.5);
    expect(b.st.drag).toBeNull();
    expect(b.st.placed).toBe(placed);
  });

  it('a tap picks a piece and a tap on the board puts it there; a release the feed took puts it back', () => {
    const b = bootIn('play');
    expect(b.f.vars.get('tip')).toMatch(/^Tap a piece/);
    const piece = b.st.tray.find((t: Piece | null) => t && !t.dim) as Piece;
    press(b, [TRAY_X[piece.slot], TRAY_Y], true);
    expect(b.st.drag).toBeNull();
    press(b, [TRAY_X[piece.slot], TRAY_Y]);
    expect(b.st.drag).toBe(piece);
    const w = b.core.fingerFor(piece, 2, 3);
    press(b, [w[0], w[1] + LIFT]);
    b.tick(0.5);
    expect(b.st.placed).toBe(1);
    for (const [x, y] of piece.cells) expect(b.st.grid[3 + y][2 + x]).toBeTruthy();
  });

  it('the gallery example carries its feed setup: Play at once, its own demo, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'blockdrop')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
