/**
 * Crown Swap: the board rules (lines, L/T groups, the specials they leave, blasts and combos,
 * crates and ice, falling and refilling), a bot that swipes through the real script and clears every
 * level within its moves, a player who does nothing wins nothing, running out of moves loses, and the
 * project is a well-formed listed game.
 */
import { describe, expect, it } from 'vitest';
import { CROWN_SWAP_SOURCE, CS, BOARD_Y, FEED_LEVELS, MATCH_LEVELS, crownSwapProject, levelData } from '../src/examples/puzzle/crownswap';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Piece = { c: number; s: string };
type Cell = { on: boolean; p: Piece | null; crate: number; ice: number };
type Model = Cell[][];
type Pos = [number, number];
type Settled = { gems: Record<number, number>; crates: number; ice: number; steps: number; specials: number; score: number };
type Core = {
  step(M: Model, opts: unknown): null | { removed: unknown[]; created: Array<{ r: number; c: number; p: Piece }>; crates: unknown[]; ice: unknown[]; fired: unknown[] };
  gravity(M: Model, rng: () => number, n: number): { moves: unknown[]; spawns: unknown[] };
  applySwap(M: Model, a: Pos, b: Pos, rng: () => number): null | Array<{ r: number; c: number; kind: string }>;
  findRuns(M: Model): unknown[];
  hasMove(M: Model): boolean;
  allMoves(M: Model): Array<[Pos, Pos]>;
  settle(M: Model, rng: () => number, n: number, first: unknown): Settled;
  cloneModel(M: Model): Model;
  trySwap(a: Pos, b: Pos): boolean;
  fireAt(c: Pos): boolean;
};

function boot(level: number, seed: number) {
  const f = fakeGame({ level, progress: '{}' });
  f.named.set('Board frame', new FakeActor('Board frame'));
  const s = runScript(CROWN_SWAP_SOURCE, 'Crown swap', f, new FakeActor('Board'), { level: 0, seed });
  s.start();
  const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
  tick(0.8);
  return { f, s, st: s.state, core: s.state.core as Core, tick };
}

/** A model from rows of letters: a-e gems (A-E: on ice), '#' crate, '%' iron crate, ' ' no cell; specials > (row rocket) ^ (column rocket) * (bomb) @ (prism). */
function model(rows: string[]): Model {
  return rows.map((row) => row.split('').map((ch): Cell => {
    if (ch === ' ') return { on: false, p: null, crate: 0, ice: 0 };
    if (ch === '#') return { on: true, p: null, crate: 1, ice: 0 };
    if (ch === '%') return { on: true, p: null, crate: 2, ice: 0 };
    const sp: Record<string, string> = { '>': 'h', '^': 'v', '*': 'b', '@': 'p' };
    if (sp[ch]) return { on: true, p: { c: -1, s: sp[ch] }, crate: 0, ice: 0 };
    const ice = ch >= 'A' && ch <= 'E' ? 1 : 0;
    return { on: true, p: { c: ch.toLowerCase().charCodeAt(0) - 97, s: '' }, crate: 0, ice };
  }));
}
const fixed = () => 0.99;

// ---------- the bot ----------

function goalNeeds(st: { goals: Array<{ t: string; c?: number; n: number; got: number }> }) {
  return st.goals.map((g) => ({ ...g, left: Math.max(0, g.n - g.got) }));
}
/** Tries every swap (and firing every special) on a copy of the board and picks the one that helps the goals most. */
/** A small seeded random source, so the bot plays the same game every run. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function bestMove(b: ReturnType<typeof boot>, rnd: () => number): { swap?: [Pos, Pos]; fire?: Pos } | null {
  const { st, core } = b;
  const needs = goalNeeds(st);
  const rate = (r: Settled) => {
    let v = 0;
    for (const g of needs) {
      if (!g.left) continue;
      const got = g.t === 'gem' ? r.gems[g.c!] ?? 0 : g.t === 'crate' ? r.crates : r.ice;
      v += Math.min(got, g.left) * 10;
    }
    return v + r.specials * 6 + r.steps + r.score / 200;
  };
  let best: { swap?: [Pos, Pos]; fire?: Pos } | null = null, bestV = -1;
  for (const mv of core.allMoves(st.M)) {
    let v = 0;
    for (let k = 0; k < 2; k++) {
      const M = core.cloneModel(st.M);
      const blasts = core.applySwap(M, mv[0], mv[1], rnd);
      if (blasts === null) { v = -1; break; }
      v += rate(core.settle(M, rnd, st.L.colors, { swap: mv, blasts }));
    }
    if (v > bestV) { bestV = v; best = { swap: mv }; }
  }
  for (let r = 0; r < st.L.rows; r++) for (let c = 0; c < st.L.cols; c++) {
    const x = st.M[r][c];
    if (!x.on || x.crate || !x.p || !x.p.s) continue;
    const M = core.cloneModel(st.M);
    const v = 2 * rate(core.settle(M, rnd, st.L.colors, { blasts: [{ r, c, kind: x.p.s }] }));
    if (v > bestV) { bestV = v; best = { fire: [r, c] }; }
  }
  return best;
}

/** Plays a level with the bot through the script: swipes (or taps for specials) at human pace. */
function playLevel(level: number, seed: number) {
  const b = boot(level, seed);
  const rnd = seeded(seed * 7919 + level);
  const at = (p: Pos) => [(p[1] - (b.st.L.cols - 1) / 2) * CS, BOARD_Y + ((b.st.L.rows - 1) / 2 - p[0]) * CS, 0];
  for (let i = 0; i < 80 && !b.st.over; i++) {
    while (b.st.busy && !b.st.over) b.tick(0.1);
    if (b.st.over) break;
    const m = bestMove(b, rnd);
    if (!m) { b.tick(1); continue; }
    if (m.swap) {
      const [a, c] = m.swap;
      const w = at(a), w2 = at(c);
      b.s.on('pointerDown', { x: 0, y: 0, world: w });
      b.s.on('pointerMove', { x: 0, y: 0, world: [(w[0] + w2[0]) / 2 + (w2[0] - w[0]) * 0.1, (w[1] + w2[1]) / 2 + (w2[1] - w[1]) * 0.1, 0] });
      b.s.on('pointerUp', { x: 0, y: 0, world: w2 });
    } else if (m.fire) {
      const w = at(m.fire);
      for (let k = 0; k < 2; k++) { b.s.on('pointerDown', { x: 0, y: 0, world: w }); b.s.on('pointerUp', { x: 0, y: 0, world: w }); b.tick(0.05); }
    }
    b.tick(0.3);
  }
  b.tick(5);
  return b;
}

if (process.env.CROWN_TUNE) {
  describe('tuning', () => {
    it('win rates', () => {
      for (let n = 1; n <= MATCH_LEVELS.length; n++) {
        let wins = 0; const used: number[] = [];
        for (let seed = 1; seed <= 12; seed++) { const b = playLevel(n, seed); if (b.f.vars.get('won')) { wins++; used.push(b.st.movesUsed); } }
        console.log(n, MATCH_LEVELS[n - 1].name, `${wins}/12`, 'moves', MATCH_LEVELS[n - 1].moves, 'used', used.sort((a, z) => a - z).join(' '));
      }
    }, 600000);
  });
}

describe('Crown Swap board rules', () => {
  const { core } = boot(1, 1);

  it('finds lines and leaves the right special for 4, 5 and an L', () => {
    let M = model(['aaab', 'bcdc', 'cdbd']);
    let ev = core.step(M, null)!;
    expect(ev.removed.length).toBe(3);
    expect(ev.created.length).toBe(0);
    M = model(['aaaa', 'bcdc', 'cdbd']);
    ev = core.step(M, { swap: [[0, 1], [1, 1]] })!;
    expect(ev.created[0].p.s).toBe('h');
    expect(ev.created[0].c).toBe(1);                 // where the swapped gem landed
    M = model(['aaaaa', 'bcdcb', 'cdbdc']);
    ev = core.step(M, null)!;
    expect(ev.created[0].p.s).toBe('p');
    M = model(['abcc', 'abdd', 'aaab', 'cdcd']);   // an L of a's
    ev = core.step(M, null)!;
    expect(ev.created.map((x) => x.p.s)).toEqual(['b']);
    expect(ev.removed.length).toBe(5);
  });

  it('swaps that make nothing swap back; specials fire when swapped', () => {
    const M = model(['abab', 'baba']);
    expect(core.applySwap(M, [0, 0], [0, 1], fixed)).toBeNull();
    expect(M[0][0].p!.c).toBe(0);
    const R = model(['>ab', 'bab', 'aba']);
    const blasts = core.applySwap(R, [0, 0], [1, 0], fixed)!;
    expect(blasts).toEqual([{ r: 1, c: 0, kind: 'h' }]);
    const ev = core.step(R, { blasts })!;
    expect(ev.removed.length).toBe(3);               // the whole row the rocket ended up in
  });

  it('two specials swapped together make one bigger blast', () => {
    const combo = (a: string, b: string) => { const M = model([`${a}${b}ccc`, 'abcab', 'bcabc', 'cabca', 'abcab']); return core.applySwap(M, [0, 0], [0, 1], fixed)![0].kind; };
    expect(combo('>', '^')).toBe('x');
    expect(combo('>', '*')).toBe('X');
    expect(combo('*', '*')).toBe('B');
    expect(combo('@', '@')).toBe('P');
    const M = model(['@*aaa', 'abcab', 'bcabc', 'cabca', 'abcab']);
    const blasts = core.applySwap(M, [0, 0], [0, 1], fixed)!;
    expect(blasts.length).toBeGreaterThan(4);       // every gem of the commonest colour became a bomb
    const ev = core.step(M, { blasts })!;
    expect(ev.removed.length).toBeGreaterThan(12);
  });

  it('knocks crates next to a match, cracks ice under cleared gems, and gems fall around crates', () => {
    const M = model(['bcd', 'aaa', '#cd', 'ABc']);
    M[3][0].ice = 2;
    let ev = core.step(M, null)!;
    expect(ev.crates).toEqual([{ r: 2, c: 0, left: 0 }]);
    expect(M[2][0].crate).toBe(0);
    const fall = core.gravity(M, () => 0, 4);
    expect(fall.spawns.length).toBe(4);              // three cleared cells and the crate's
    expect(M.every((row) => row.every((x) => !x.on || x.crate || x.p))).toBe(true);
    // A rocket through thick ice cracks it once; a second blast clears it.
    const R = model(['>bc', 'cab', 'bca']);
    R[0][1].ice = 2;
    ev = core.step(R, { blasts: [{ r: 0, c: 0, kind: 'h' }] })!;
    expect(R[0][1].ice).toBe(1);
  });

  it('keeps a crate in place while the gems above stop on it', () => {
    const M = model(['a', 'b', '#', 'c']);
    M[3][0].p = null;
    const fall = core.gravity(M, () => 0, 4);
    expect(M[1][0].p!.c).toBe(1);                    // the b above the crate stays
    expect(M[3][0].p).not.toBeNull();                // the cell under the crate is refilled
    expect(fall.moves.length).toBe(0);
  });

  it('every level is well formed and starts with no line and a move to make', () => {
    for (const L of MATCH_LEVELS) {
      const D = levelData(L);
      for (const row of L.cells) expect(row.length, L.name).toBe(D.cols);
      expect(D.cols).toBeLessThanOrEqual(8);
      expect(D.rows).toBeLessThanOrEqual(9);
      for (const g of L.goals) {
        if (g.t === 'crate') expect(D.crates, L.name).toBeGreaterThan(0);
        if (g.t === 'ice') expect(D.ice, L.name).toBeGreaterThan(0);
        if (g.t === 'gem') expect(g.c, L.name).toBeLessThan(L.colors);
      }
      const b = boot(MATCH_LEVELS.indexOf(L) + 1, 5);
      expect(b.core.findRuns(b.st.M).length, L.name).toBe(0);
      expect(b.core.hasMove(b.st.M), L.name).toBe(true);
    }
    expect(MATCH_LEVELS.length).toBeGreaterThanOrEqual(12);
  });
});

describe('Crown Swap script, headless', () => {
  for (let n = 1; n <= MATCH_LEVELS.length; n++) {
    it(`a bot clears level ${n} (${MATCH_LEVELS[n - 1].name}) within its moves`, () => {
      // The bot's pick is greedy on random refills: give it a few deals and expect it to win most.
      let wins = 0, firstWin: ReturnType<typeof playLevel> | null = null;
      for (const seed of [1, 2, 3]) {
        const b = playLevel(n, seed);
        if (b.f.vars.get('won')) { wins++; firstWin ??= b; }
      }
      expect(wins, 'wins out of 3 deals').toBeGreaterThanOrEqual(2);
      const b = firstWin!;
      expect(b.f.screens.has('Results')).toBe(true);
      expect(JSON.parse(String(b.f.vars.get('progress'))).s[n - 1]).toBeGreaterThanOrEqual(1);
      expect(b.f.vars.get('canNext')).toBe(n < MATCH_LEVELS.length);
    }, 60000);
  }

  it('a player who does nothing wins nothing', () => {
    const b = boot(1, 4);
    b.tick(30);
    expect(b.st.over).toBe(false);
    expect(b.f.vars.get('score')).toBe(0);
    expect(b.st.movesLeft).toBe(MATCH_LEVELS[0].moves);
  });

  it('a swap that makes no line costs no move; running out of moves loses', () => {
    const b = boot(1, 6);
    const M = b.st.M as Model;
    // Find a pair of neighbours whose swap does nothing.
    let pair: [Pos, Pos] | null = null;
    for (let r = 0; r < M.length && !pair; r++) for (let c = 0; c + 1 < M[0].length && !pair; c++) {
      const C = b.core.cloneModel(M);
      if (b.core.applySwap(C, [r, c], [r, c + 1], fixed) === null) pair = [[r, c], [r, c + 1]];
    }
    expect(pair).not.toBeNull();
    b.core.trySwap(pair![0], pair![1]);
    b.tick(0.5);
    expect(b.st.movesLeft).toBe(MATCH_LEVELS[0].moves);
    b.st.movesLeft = 1;
    const mv = b.core.allMoves(M)[0];
    b.st.goals[0].n = 999;
    b.core.trySwap(mv[0], mv[1]);
    b.tick(8);
    expect(b.st.over).toBe(true);
    expect(b.f.vars.get('won')).toBe(false);
    expect(b.f.vars.get('resultTitle')).toBe('Out of moves');
    expect(b.f.screens.has('Results')).toBe(true);
  });
});

describe('Crown Swap project', () => {
  const p = crownSwapProject();

  it('is a listed 2D game with a title, a level select and the play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'crownswap');
    expect(ex?.section).toBe('puzzle');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= MATCH_LEVELS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i}`)).toBe(true);
  });

  it('has hidden templates for everything the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = ['Ruby', 'Emerald', 'Amethyst', 'Topaz', 'Sapphire', 'Rocket', 'Bomb', 'Prism', 'Crate', 'Iron crate', 'Ice', 'Thick ice', 'Cell light', 'Cell dark', 'Selection', 'Goal count'];
    for (const n of names) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    for (const m of CROWN_SWAP_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)) expect(names).toContain(m[1]);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Crown Swap in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', level: number, seed: number) {
    const f = fakeGame({ level, progress: '{}' });
    f.feed.mode = mode;
    f.named.set('Board frame', new FakeActor('Board frame'));
    const s = runScript(CROWN_SWAP_SOURCE, 'Crown swap', f, new FakeActor('Board'), { level: 0, seed });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    tick(0.8);
    return { f, s, st: s.state, core: s.state.core as Core, tick };
  }
  const at = (b: ReturnType<typeof bootIn>, p: Pos) => [(p[1] - (b.st.L.cols - 1) / 2) * CS, BOARD_Y + ((b.st.L.rows - 1) / 2 - p[0]) * CS, 0];

  it('the preview card plays itself (swaps, clears, scores) and ignores touches', () => {
    const b = bootIn('preview', 1, 3);
    b.st.botWait = 99;
    const w = at(b, [3, 3]);
    b.s.on('pointerDown', { x: 0, y: 0, world: w });
    b.s.on('pointerUp', { x: 0, y: 0, world: w });
    expect(b.st.sel).toBeNull();
    b.st.botWait = 0;
    for (let k = 0; k < 30 && !b.st.over; k++) b.tick(1);
    expect(b.st.movesUsed).toBeGreaterThan(8);
    expect(b.st.score).toBeGreaterThan(100);
  });

  it('a release the feed took (a vertical swipe) selects nothing', () => {
    const b = bootIn('play', 1, 3);
    expect(b.f.vars.get('tip')).toMatch(/^Tap a gem/);
    const w = at(b, [3, 3]);
    b.s.on('pointerDown', { x: 0, y: 0, world: w });
    b.s.on('pointerUp', { x: 0, y: 0, world: w, cancelled: true });
    expect(b.st.sel).toBeNull();
    b.s.on('pointerDown', { x: 0, y: 0, world: w });
    b.s.on('pointerUp', { x: 0, y: 0, world: w });
    expect(b.st.sel).toEqual([3, 3]);
  });

  for (const level of [FEED_LEVELS - 1, FEED_LEVELS]) {
    it(`a feed run goes on after level ${level} ${level < FEED_LEVELS ? 'to the next' : 'no further: the run is over'}`, () => {
      const b = bootIn('play', level, 5);
      for (const g of b.st.goals) g.got = g.n;
      const mv = b.core.allMoves(b.st.M)[0];
      b.core.trySwap(mv[0], mv[1]);
      b.tick(8);
      expect(b.f.vars.get('won')).toBe(true);
      expect(b.f.screens.has('Results')).toBe(true);
      expect(b.f.vars.get('canNext')).toBe(level < FEED_LEVELS);
    });
  }

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the levels chain and add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'crownswap')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
