/**
 * Pour Sort: every level is a fair deal (four layers of each colour, two empty tubes, nothing sorted
 * at the start) and a search solves it; a bot taps the solution through the real script and wins
 * each level with three stars; doing nothing wins nothing; pours follow the rules (same colour or
 * empty, as much as fits), undo and the extra tube work and cost a star; the project is well formed.
 */
import { describe, expect, it } from 'vitest';
import { CAP, FEED_LEVELS, LIQUIDS, POUR_LEVELS, POUR_SORT_SOURCE, makeLevel, pourSortProject } from '../src/examples/puzzle/poursort';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Tubes = number[][];

// ---------- an independent solver ----------

const topOf = (t: number[]) => (t.length ? t[t.length - 1] : -1);
function amount(tubes: Tubes, a: number, b: number): number {
  const A = tubes[a], B = tubes[b];
  if (a === b || !A.length || B.length >= CAP) return 0;
  if (B.length && topOf(B) !== topOf(A)) return 0;
  let run = 0;
  for (let i = A.length - 1; i >= 0 && A[i] === topOf(A); i--) run++;
  return Math.min(run, CAP - B.length);
}
const isSolved = (tubes: Tubes) => tubes.every((t) => !t.length || (t.length === CAP && t.every((x) => x === t[0])));
const key = (tubes: Tubes) => tubes.map((t) => t.join(',')).sort().join('|');

/** Depth-first search with a memory of seen positions; returns the pours [from, to] or null. */
function solve(start: Tubes, limit = 400000): Array<[number, number]> | null {
  const seen = new Set<string>();
  const path: Array<[number, number]> = [];
  let nodes = 0;
  const dfs = (tubes: Tubes): boolean => {
    if (isSolved(tubes)) return true;
    if (++nodes > limit) return false;
    const k = key(tubes);
    if (seen.has(k)) return false;
    seen.add(k);
    const moves: Array<[number, number, number]> = [];
    for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) {
      const n = amount(tubes, a, b);
      if (!n) continue;
      const A = tubes[a];
      if (!tubes[b].length && A.every((x) => x === A[0])) continue;   // moving a one-colour tube to an empty one is pointless
      // Prefer pours onto the same colour, and ones that empty a tube's top run completely.
      const prio = (tubes[b].length ? 2 : 0) + (n === A.length || A[A.length - n - 1] !== topOf(A) ? 1 : 0);
      moves.push([a, b, prio]);
    }
    moves.sort((x, y) => y[2] - x[2]);
    for (const [a, b] of moves) {
      const next = tubes.map((t) => t.slice());
      const n = amount(next, a, b);
      for (let i = 0; i < n; i++) next[b].push(next[a].pop()!);
      path.push([a, b]);
      if (dfs(next)) return true;
      path.pop();
    }
    return false;
  };
  return dfs(start) ? path.slice() : null;
}

// ---------- playing through the script ----------

function boot(level: number) {
  const f = fakeGame({ level, progress: '{}' });
  for (const n of ['Shelf top', 'Shelf low', 'Shelf single']) f.named.set(n, new FakeActor(n));
  const me = new FakeActor('Shelf');
  const s = runScript(POUR_SORT_SOURCE, 'Pour sort', f, me, { level: 0 });
  s.start();
  const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
  tick(0.8);
  const homes = () => s.state.homes as Array<{ x: number; y: number }>;
  /** Taps the middle of tube i, like a finger. */
  const tap = (i: number) => { const h = homes()[i]; s.on('pointerDown', { x: 0, y: 0, world: [h.x, h.y + 1, 0] }); };
  return { f, s, st: s.state, me, tick, tap };
}

describe('Pour Sort levels', () => {
  it('grow from 3 colours in 5 tubes to 12 colours in 14', () => {
    expect(POUR_LEVELS.length).toBeGreaterThanOrEqual(20);
    expect(POUR_LEVELS[0].tubes.length).toBe(5);
    const last = POUR_LEVELS[POUR_LEVELS.length - 1];
    expect(last.colors).toBe(12);
    expect(last.colors).toBeLessThanOrEqual(LIQUIDS.length);
    for (let i = 1; i < POUR_LEVELS.length; i++) expect(POUR_LEVELS[i].colors).toBeGreaterThanOrEqual(POUR_LEVELS[i - 1].colors);
  });

  it('deals the same level from the same seed', () => {
    expect(makeLevel('x', 6, 2, 53).tubes).toEqual(makeLevel('y', 6, 2, 53).tubes);
    expect(makeLevel('x', 6, 2, 53).tubes).not.toEqual(makeLevel('x', 6, 2, 54).tubes);
  });

  for (const L of POUR_LEVELS) {
    it(`${L.name}: four layers of each colour, nothing sorted yet, and a search solves it`, () => {
      const counts = new Map<number, number>();
      for (const t of L.tubes) { expect(t.length === 0 || t.length === CAP).toBe(true); for (const c of t) counts.set(c, (counts.get(c) ?? 0) + 1); }
      expect(counts.size).toBe(L.colors);
      for (const n of counts.values()) expect(n).toBe(CAP);
      expect(L.tubes.filter((t) => !t.length).length).toBe(2);
      expect(L.tubes.some((t) => t.length === CAP && t.every((x) => x === t[0]))).toBe(false);
      const sol = solve(L.tubes);
      expect(sol, 'no solution found').not.toBeNull();
      expect(sol!.length).toBeGreaterThanOrEqual(L.colors);
    });
  }
});

describe('Pour Sort script, headless', () => {
  for (const n of [1, 2, 5, 10, 15, 20]) {
    it(`a bot taps the solution of level ${n} and wins it with three stars`, () => {
      const b = boot(n);
      const sol = solve(POUR_LEVELS[n - 1].tubes)!;
      for (const [a, c] of sol) {
        b.tap(a); b.tick(0.05);
        b.tap(c); b.tick(1.0);
      }
      expect(b.st.over).toBe(true);
      expect(b.f.vars.get('won')).toBe(true);
      expect(b.f.vars.get('resultStars')).toBe('★★★');
      const progress = JSON.parse(String(b.f.vars.get('progress')));
      expect(progress.s[n - 1]).toBe(3);
      b.tick(2);
      expect(b.f.screens.has('Results')).toBe(true);
      expect(b.f.vars.get('canNext')).toBe(n < POUR_LEVELS.length);
    });
  }

  it('wins nothing when nobody pours', () => {
    const b = boot(1);
    b.tick(20);
    expect(b.st.over).toBe(false);
    expect(b.f.vars.get('won')).toBe(false);
  });

  it('pours only onto the same colour or into an empty tube, as much as fits', () => {
    const b = boot(1);
    b.st.tubes = [[0, 1, 1], [2, 1], [], [0, 2, 2, 2], [0, 0]];
    const core = b.st.core as { pourAmount(t: Tubes, a: number, c: number): number };
    expect(core.pourAmount(b.st.tubes, 0, 1)).toBe(2);   // two 1s onto a 1 with two free layers
    expect(core.pourAmount(b.st.tubes, 0, 3)).toBe(0);   // full
    expect(core.pourAmount(b.st.tubes, 3, 4)).toBe(0);   // 2 onto 0
    expect(core.pourAmount(b.st.tubes, 4, 2)).toBe(2);   // into the empty tube
    expect(core.pourAmount(b.st.tubes, 2, 0)).toBe(0);   // nothing to pour
  });

  it('a tap on a tube that cannot take the pour shakes it and keeps both tubes as they were', () => {
    const b = boot(1);
    const L = POUR_LEVELS[0].tubes;
    // Find two full tubes whose tops differ.
    const a = 0, c = L.findIndex((t, i) => i !== a && t.length === CAP);
    const before = JSON.stringify(b.st.tubes);
    b.tap(a); b.tick(0.1); b.tap(c); b.tick(0.6);
    expect(JSON.stringify(b.st.tubes)).toBe(before);
    expect(b.st.moves).toBe(0);
    expect(b.f.sounds).toContain('fail');
  });

  it('undo takes a pour back and the extra tube adds one empty tube; each costs a star', () => {
    const b = boot(2);
    const sol = solve(POUR_LEVELS[1].tubes)!;
    const start = JSON.stringify(b.st.tubes);
    b.tap(sol[0][0]); b.tick(0.05); b.tap(sol[0][1]); b.tick(1);
    expect(b.st.moves).toBe(1);
    (b.me as unknown as { undo(): void }).undo();
    expect(JSON.stringify(b.st.tubes)).toBe(start);
    expect(b.f.vars.get('undos')).toBe(1);
    (b.me as unknown as { addTube(): void }).addTube();
    expect(b.st.tubes.length).toBe(POUR_LEVELS[1].tubes.length + 1);
    expect(b.f.vars.get('extraLeft')).toBe(0);
    (b.me as unknown as { addTube(): void }).addTube();
    expect(b.st.tubes.length).toBe(POUR_LEVELS[1].tubes.length + 1);
    b.tick(0.5);
    for (const [a, c] of sol) { b.tap(a); b.tick(0.05); b.tap(c); b.tick(1); }
    expect(b.f.vars.get('won')).toBe(true);
    expect(b.f.vars.get('resultStars')).toBe('★☆☆');
  });

  it('corks a tube the moment it holds four of one colour', () => {
    const b = boot(1);
    const sol = solve(POUR_LEVELS[0].tubes)!;
    let corked = false;
    for (const [a, c] of sol) {
      b.tap(a); b.tick(0.05); b.tap(c); b.tick(1);
      if (b.st.T.some((T: { cork: unknown }) => T.cork)) { corked = true; break; }
    }
    expect(corked).toBe(true);
    expect(b.f.texts).toContain('Sorted!');
  });
});

describe('Pour Sort project', () => {
  const p = pourSortProject();

  it('is a listed 2D game with a title, a level select of every level and the play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'poursort');
    expect(ex?.section).toBe('puzzle');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= POUR_LEVELS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i}`)).toBe(true);
    expect(p.variables.find((v) => v.name === 'progress')?.saved).toBe(true);
  });

  it('has hidden templates for everything the script spawns, and buttons that reach the script', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...POUR_SORT_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    expect(spawned.size).toBeGreaterThanOrEqual(6);
    for (const n of spawned) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    const hud = p.screens.find((s) => s.name === 'Pour HUD')!;
    for (const m of ['undo', 'addTube']) expect(hud.elements.some((e) => e.actions?.some((a) => a.type === 'callScript' && a.params.target === 'Shelf' && a.params.method === m)), m).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Pour Sort in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', level: number, progress = '{}') {
    const f = fakeGame({ level, progress, totalStars: 0 });
    f.feed.mode = mode;
    for (const n of ['Shelf top', 'Shelf low', 'Shelf single']) f.named.set(n, new FakeActor(n));
    const s = runScript(POUR_SORT_SOURCE, 'Pour sort', f, new FakeActor('Shelf'), { level: 0 });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    return { f, s, st: s.state, tick };
  }

  for (const level of [1, 2, 3]) {
    it(`the preview card plays itself: it sorts level ${level} pour by pour with no touches, and ignores touches`, () => {
      const b = bootIn('preview', level);
      const h = b.st.homes[0];
      b.s.on('pointerDown', { x: 0, y: 0, world: [h.x, h.y + 1, 0] });
      expect(b.st.sel).toBe(-1);
      for (let t = 0; t < 60 && !b.st.over; t++) b.tick(1);
      expect(b.st.moves).toBeGreaterThan(3);
      expect(b.f.vars.get('won')).toBe(true);
      b.tick(2);
      expect(b.f.screens.has('Results')).toBe(true);
    }, 30000);
  }

  it('a feed run is the first levels in a row: their stars add up, the last of them has no next', () => {
    for (const level of [FEED_LEVELS - 1, FEED_LEVELS]) {
      const b = bootIn('play', level);
      b.f.vars.set('totalStars', 4);
      b.tick(0.8);
      // Sort it in place, then one last legal pour finishes it.
      const plan = (b.st.core as { tap(i: number): void });
      b.st.tubes = b.st.L.tubes.map(() => []);
      const colours = b.st.L.colors;
      for (let c = 0; c < colours; c++) b.st.tubes[c] = [c, c, c, c];
      b.st.tubes[0] = [0, 0, 0];
      b.st.tubes[colours] = [0];
      plan.tap(colours);
      b.tick(0.6);
      plan.tap(0);
      b.tick(4);
      expect(b.f.vars.get('won')).toBe(true);
      expect(b.f.vars.get('canNext')).toBe(level < FEED_LEVELS);
      expect(b.f.vars.get('totalStars')).toBe(7);
    }
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the levels chain and the stars are the score', () => {
    const p = EXAMPLES.find((e) => e.id === 'poursort')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level' }, score: 'totalStars' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
