/**
 * Shelf Sort, headless: the levels are dealt in threes with holes to move into and no shelf row
 * starting finished; a bot that sorts shelf by shelf clears every level before the clock (so each
 * one is solvable); doing nothing runs the clock out; three of a kind are packed away and the row
 * behind moves up; drag and drop snaps to a free space or goes back; the boosters work.
 */
import { describe, expect, it } from 'vitest';
import { GOODS, SHELF_LEVELS, SHELF_SORT_SOURCE, SHELF_SPECS, shelfSortProject } from '../src/examples/merge/shelfsort';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Item { g: number }
type Row = Array<Item | null>;

function start(levelNo: number, seed = 3) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  const me = new FakeActor('Store');
  const s = runScript(SHELF_SORT_SOURCE, 'Shelves', f, me, { level: 0, seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
}

/** The rules as plain data, for a solver: shelves → rows (front first) → 3 spaces (-1 = empty). */
type Shelves = number[][][];
function settle(S: Shelves, i: number): number {
  let cleared = 0;
  for (;;) {
    const f = S[i][0];
    if (f[0] >= 0 && f[0] === f[1] && f[1] === f[2]) { S[i][0] = [-1, -1, -1]; cleared += 3; }
    if (S[i].length > 1 && S[i][0].every((x) => x < 0)) { S[i].shift(); continue; }
    return cleared;
  }
}
function applyMove(S: Shelves, fi: number, fj: number, ti: number, tj: number): Shelves {
  const N = S.map((sh) => sh.map((r) => r.slice()));
  N[ti][0][tj] = N[fi][0][fj]; N[fi][0][fj] = -1;
  settle(N, ti); if (fi !== ti) settle(N, fi);
  return N;
}
function movesOf(S: Shelves): Array<{ m: [number, number, number, number]; score: number }> {
  const out: Array<{ m: [number, number, number, number]; score: number }> = [];
  for (let fi = 0; fi < S.length; fi++) for (let fj = 0; fj < 3; fj++) {
    const g = S[fi][0][fj];
    if (g < 0) continue;
    const srcLeft = S[fi][0].filter((x) => x >= 0).length - 1, srcSame = S[fi][0].filter((x) => x === g).length - 1;
    for (let ti = 0; ti < S.length; ti++) {
      if (ti === fi) continue;
      const tj = S[ti][0].indexOf(-1);
      if (tj < 0) continue;
      const same = S[ti][0].filter((x) => x === g).length, other = S[ti][0].filter((x) => x >= 0 && x !== g).length;
      let score = same === 2 ? 100 : same === 1 ? 20 : 0;
      if (!srcLeft && S[fi].length > 1) score += 50;
      if (srcSame > 0) score -= 30;
      score -= other * 10;
      out.push({ m: [fi, fj, ti, tj], score });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** How good a position looks (lower is better): goods left, then tidy fronts (one kind per shelf, pairs). */
function rate(S: Shelves): number {
  let v = 0;
  for (const sh of S) {
    for (const r of sh) for (const x of r) if (x >= 0) v += 100;
    const f = sh[0].filter((x) => x >= 0), kinds = new Set(f).size;
    if (kinds === 1) v -= f.length * f.length * 8; else if (kinds > 1) v += (kinds - 1) * 14;
    if (!f.length && sh.length === 1) v -= 4;
  }
  return v;
}
/** Beam search over whole positions: keeps the best few hundred each move, so it finds short clears. */
function solve(first: Shelves, width = 24, maxDepth = 600): Array<[number, number, number, number]> | null {
  interface Node { S: Shelves; m: [number, number, number, number] | null; up: Node | null; v: number }
  const key = (S: Shelves) => S.map((sh) => sh.map((r) => r.join(',')).join('.')).join('|');
  const seen = new Set<string>([key(first)]);
  let beam: Node[] = [{ S: first, m: null, up: null, v: rate(first) }];
  for (let d = 0; d < maxDepth && beam.length; d++) {
    const next: Node[] = [];
    for (const n of beam) for (const { m } of movesOf(n.S).slice(0, 30)) {
      const S = applyMove(n.S, ...m), k = key(S);
      if (seen.has(k)) continue;
      seen.add(k);
      const node: Node = { S, m, up: n, v: rate(S) };
      if (S.every((sh) => sh.every((r) => r.every((x) => x < 0)))) {
        const path: Array<[number, number, number, number]> = [];
        for (let x: Node | null = node; x && x.m; x = x.up) path.unshift(x.m);
        return path;
      }
      next.push(node);
    }
    next.sort((a, b) => a.v - b.v);
    beam = next.slice(0, width);
  }
  return null;
}

/** Plays a solution through the script, a third of a second per move. */
function playSolution(levelNo: number) {
  const g = start(levelNo);
  const plan = solve(SHELF_LEVELS[levelNo - 1].shelves.map((sh) => sh.map((r) => r.slice())));
  expect(plan, 'the solver finds a way to clear the shelves').toBeTruthy();
  for (let i = 0; i < 30; i++) g.frame();
  for (const m of plan!) {
    expect(g.st.core.move(...m), `move ${m.join(',')}`).toBe(true);
    for (let i = 0; i < 20; i++) g.frame();
  }
  for (let i = 0; i < 30; i++) g.frame();
  return { ...g, plan: plan! };
}

/** A simple greedy sorter, as a player would: the hint's move, else empty the emptiest shelf somewhere. */
function greedy(levelNo: number) {
  const g = start(levelNo);
  for (let i = 0; i < 60 * 300 && !g.st.over; i++) {
    g.frame();
    if (i % 15) continue;
    const m = g.st.core.findMove();
    if (m) { g.st.core.move(m.fi, m.fj, m.ti, m.tj); continue; }
    const fronts: Row[] = g.st.shelves.map((s: { layers: Row[] }) => s.layers[0]);
    const src = fronts.map((r, k) => ({ k, n: r.filter((x) => x).length })).filter((x) => x.n).sort((a, b) => a.n - b.n)[0];
    const dst = fronts.findIndex((r, k) => k !== src.k && r.some((x) => !x));
    if (dst >= 0) g.st.core.move(src.k, fronts[src.k].findIndex((x) => x), dst, fronts[dst].findIndex((x) => !x));
  }
  return g;
}

describe('Shelf Sort levels', () => {
  it('eight levels that grow from a corner shop to a superstore', () => {
    expect(SHELF_LEVELS.length).toBe(8);
    const sizes = SHELF_LEVELS.map((L) => L.shelves.reduce((n, s) => n + s.flat().filter((x) => x >= 0).length, 0));
    expect(sizes[sizes.length - 1]).toBeGreaterThan(sizes[0] * 4);
    expect(SHELF_SPECS[SHELF_SPECS.length - 1].types).toBeLessThanOrEqual(GOODS.length);
  });

  for (const L of SHELF_LEVELS) {
    it(`${L.name}: dealt in threes, with room to move and no finished rows`, () => {
      const counts = new Map<number, number>();
      for (const s of L.shelves) for (const row of s) { expect(row.length).toBe(3); for (const g of row) if (g >= 0) counts.set(g, (counts.get(g) ?? 0) + 1); }
      for (const [g, n] of counts) { expect(n % 3, `product ${g}`).toBe(0); expect(g).toBeLessThan(L.types); }
      const holes = L.shelves.reduce((n, s) => n + s[0].filter((x) => x < 0).length, 0);
      expect(holes).toBeGreaterThanOrEqual(3);
      for (const s of L.shelves) for (const row of s) {
        expect(row.some((x) => x >= 0)).toBe(true);
        expect(row[0] >= 0 && row[0] === row[1] && row[1] === row[2]).toBe(false);
      }
      expect(L.shelves.length).toBe(L.rows * L.cols);
      expect(L.cols).toBeLessThanOrEqual(3);
      expect(L.rows).toBeLessThanOrEqual(4);
    });
  }
});

describe('Shelves script, headless', () => {
  for (let n = 1; n <= SHELF_LEVELS.length; n++) {
    it(`level ${n} (${SHELF_LEVELS[n - 1].name}) is solvable: the solver's moves clear it through the script before closing time`, () => {
      const { f, st, plan } = playSolution(n);
      expect(st.over).toBe(true);
      expect(f.vars.get('won'), `${st.core.itemsLeft()} goods left after ${plan.length} moves`).toBe(true);
      expect(st.moves).toBe(plan.length);
      expect(st.score).toBeGreaterThan(0);
      expect(JSON.parse(String(f.vars.get('progress'))).s[n - 1]).toBeGreaterThanOrEqual(2);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
    });
  }

  it('a greedy player following the hints clears the first levels', () => {
    for (const n of [1, 2]) {
      const g = greedy(n);
      expect(g.f.vars.get('won'), `level ${n}: ${g.st.core.itemsLeft()} left`).toBe(true);
    }
  });

  it('doing nothing runs the clock out', () => {
    const g = start(1);
    for (let i = 0; i < 60 * (SHELF_LEVELS[0].time + 2); i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Closing time!');
    expect(g.st.score).toBe(0);
  });

  it('three of a kind are packed away and the row behind moves up', () => {
    const g = start(1);
    // Build a three on shelf 0 by hand.
    const s0 = g.st.shelves[0];
    s0.layers[0] = [{ g: 2, a: null }, { g: 2, a: null }, null];
    g.st.shelves[1].layers[0][0] = { g: 2, a: null };
    const behind = s0.layers[1].map((x: Item | null) => x && x.g);
    expect(g.st.core.move(1, 0, 0, 2)).toBe(true);
    expect(g.st.score).toBe(30);
    expect(g.st.cleared).toBe(3);
    for (let i = 0; i < 30; i++) g.frame();
    expect(s0.layers.length).toBe(1);
    expect(s0.layers[0].map((x: Item | null) => x && x.g)).toEqual(behind);
    // A second clear soon after is a combo.
    s0.layers[0] = [{ g: 1, a: null }, { g: 1, a: null }, null];
    g.st.shelves[2].layers[0][1] = { g: 1, a: null };
    g.st.core.move(2, 1, 0, 2);
    expect(g.st.combo).toBe(2);
    expect(g.st.score).toBe(30 + 60);
  });

  it('drag and drop: a product follows the finger, snaps to the nearest free space, or goes back from a full shelf', () => {
    const g = start(2);
    for (let i = 0; i < 30; i++) g.frame();
    const fronts: Row[] = g.st.shelves.map((s: { layers: Row[] }) => s.layers[0]);
    const fi = fronts.findIndex((r) => r.filter((x) => x).length === 3);
    const ti = fronts.findIndex((r, i) => i !== fi && r.some((x) => !x));
    expect(fi).toBeGreaterThanOrEqual(0);
    expect(ti).toBeGreaterThanOrEqual(0);
    const from = g.st.core.slotPos(fi, 0), item = fronts[fi][0];
    g.s.on('pointerDown', { x: 0, y: 0, world: [from[0], from[1], 0] });
    expect(g.st.drag?.it).toBe(item);
    const tj = fronts[ti].findIndex((x) => !x), to = g.st.core.slotPos(ti, tj);
    g.s.on('pointerMove', { x: 0, y: 0, world: [to[0] + 0.1, to[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [to[0] + 0.1, to[1], 0] });
    expect(g.st.shelves[ti].layers[0].includes(item) || g.st.cleared === 3).toBe(true);
    expect(g.st.moves).toBe(1);
    // A full shelf sends it back.
    const full = g.st.shelves.findIndex((s: { layers: Row[] }) => s.layers[0].every((x) => x));
    const other = g.st.shelves.findIndex((s: { layers: Row[] }, i: number) => i !== full && s.layers[0].some((x) => x));
    const oj = g.st.shelves[other].layers[0].findIndex((x: Item | null) => x);
    const op = g.st.core.slotPos(other, oj), fp = g.st.core.slotPos(full, 1);
    g.s.on('pointerDown', { x: 0, y: 0, world: [op[0], op[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [fp[0], fp[1], 0] });
    expect(g.st.moves).toBe(1);
    expect(g.f.texts).toContain('Full');
  });

  it('hint shows a move that makes progress; shuffle deals everything again and keeps the counts', () => {
    const g = start(3);
    const m = g.st.core.findMove();
    expect(m).toBeTruthy();
    g.me.hint();
    expect(g.st.hintAt).toEqual(m);
    expect(g.f.vars.get('hintLeft')).toBe(2);
    const count = () => { const c = new Map<number, number>(); for (const s of g.st.shelves) for (const row of s.layers) for (const it of row) if (it) c.set(it.g, (c.get(it.g) ?? 0) + 1); return [...c.entries()].sort(); };
    const before = count();
    const frontBefore = JSON.stringify(g.st.shelves.map((s: { layers: Row[] }) => s.layers[0].map((x) => x && x.g)));
    g.me.shuffle();
    expect(count()).toEqual(before);
    expect(JSON.stringify(g.st.shelves.map((s: { layers: Row[] }) => s.layers[0].map((x) => x && x.g)))).not.toBe(frontBefore);
    expect(g.f.vars.get('shuffleLeft')).toBe(0);
    g.me.shuffle();
    expect(g.f.texts).toContain('No shuffles left');
  });

  it('is in the gallery with its scenes, and the booster buttons reach the script', () => {
    expect(EXAMPLES.find((e) => e.id === 'shelfsort')?.section).toBe('merge');
    const p = shelfSortProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const hud = p.screens.find((s) => s.name === 'Shelf HUD')!;
    expect(hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method))).toEqual(['shuffle', 'hint']);
  });
});

describe('Shelf Sort in a game feed', () => {
  function feedStart(levelNo: number, mode: 'play' | 'preview', seed = 3) {
    const f = fakeGame({ level: levelNo, progress: '{}' });
    f.feed.mode = mode;
    const me = new FakeActor('Store');
    const s = runScript(SHELF_SORT_SOURCE, 'Shelves', f, me, { level: 0, seed });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    for (let i = 0; i < 30; i++) frame();
    return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
  }
  type F = ReturnType<typeof feedStart>;
  const tapAt = (g: F, at: number[], up: Record<string, unknown> = {}) => {
    g.s.on('pointerDown', { x: 0, y: 0, world: [at[0], at[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [at[0], at[1], 0], ...up });
  };
  /** A full front row to take from, and another shelf with a free space. */
  const pickPair = (g: F) => {
    const fronts: Row[] = g.st.shelves.map((s: { layers: Row[] }) => s.layers[0]);
    const fi = fronts.findIndex((r) => r.filter((x) => x).length === 3);
    const ti = fronts.findIndex((r, i) => i !== fi && r.some((x) => !x));
    return { fi, ti, item: fronts[fi][0], tj: fronts[ti].findIndex((x) => !x) };
  };

  it('the preview card sorts by itself and ignores touches', () => {
    const g = feedStart(2, 'preview');
    const { fi } = pickPair(g);
    tapAt(g, g.st.core.slotPos(fi, 0));
    expect(g.st.sel ?? null).toBe(null);
    expect(g.st.moves).toBe(0);
    g.me.shuffle(); g.me.hint();
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) g.frame();
    expect(g.st.moves).toBeGreaterThan(15);
    expect(g.st.cleared).toBeGreaterThanOrEqual(6);
  });

  it('in play a tap lifts a product and a tap on another shelf puts it there', () => {
    const g = feedStart(2, 'play');
    const { fi, ti, tj, item } = pickPair(g);
    tapAt(g, g.st.core.slotPos(fi, 0));
    expect(g.st.sel?.it).toBe(item);
    expect(g.st.moves).toBe(0);
    tapAt(g, g.st.core.slotPos(ti, tj));
    expect(g.st.sel).toBe(null);
    expect(g.st.moves).toBe(1);
    expect(g.st.shelves[ti].layers[0].includes(item) || g.st.cleared === 3).toBe(true);
    // A sideways drag still moves products as before.
    const again = pickPair(g);
    const from = g.st.core.slotPos(again.fi, 0), to = g.st.core.slotPos(again.ti, again.tj);
    g.s.on('pointerDown', { x: 0, y: 0, world: [from[0], from[1], 0] });
    g.s.on('pointerMove', { x: 0, y: 0, world: [to[0] + 0.1, to[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [to[0] + 0.1, to[1], 0] });
    expect(g.st.moves).toBe(2);
  });

  it('a release the feed took (a vertical swipe) moves nothing', () => {
    const g = feedStart(2, 'play');
    const { fi, ti, tj, item } = pickPair(g);
    const from = g.st.core.slotPos(fi, 0), to = g.st.core.slotPos(ti, tj);
    g.s.on('pointerDown', { x: 0, y: 0, world: [from[0], from[1], 0] });
    g.s.on('pointerMove', { x: 0, y: 0, world: [to[0], to[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [to[0], to[1], 0], cancelled: true });
    expect(g.st.moves).toBe(0);
    expect(g.st.sel ?? null).toBe(null);
    expect(g.st.shelves[fi].layers[0][0]).toBe(item);
  });

  it('a run is the first three shops: a cleared shop goes on, the third or closing time ends it', () => {
    for (const n of [1, 3]) {
      const g = feedStart(n, 'play');
      const plan = solve(SHELF_LEVELS[n - 1].shelves.map((sh) => sh.map((r) => r.slice())))!;
      for (const m of plan) { g.st.core.move(...m); for (let i = 0; i < 20; i++) g.frame(); }
      for (let i = 0; i < 30; i++) g.frame();
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n < 3);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    }
    const idle = feedStart(1, 'play');
    for (let i = 0; i < 60 * (SHELF_LEVELS[0].time + 2); i++) idle.frame();
    expect(idle.f.vars.get('won')).toBe(false);
    expect(idle.f.vars.get('canNext')).toBe(false);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'shelfsort')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', addUp: true }, score: 'score' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
