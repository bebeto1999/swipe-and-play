/**
 * Mahjong Match, headless: every layout is well formed (no two tiles on one spot of a layer, an even
 * count, every kind an even number of times, nothing floating, fits a portrait phone) and dealt so it
 * can be solved: the builder's pair order is valid (both tiles free together at their turn, same
 * kind) and playing it back through the script clears every level with three stars. Doing nothing
 * clears nothing; covered and side-blocked tiles cannot be picked; mismatched picks stay; hint,
 * undo and shuffle work, a shuffle re-deals into a solvable board, and a dead end shuffles itself or
 * loses when no shuffles are left.
 */
import { describe, expect, it } from 'vitest';
import {
  FLOWER_KIND, KINDS, MAHJONG_SOURCE, MJ_CORE, MJ_LEVELS, VISUALS, mahjongMatchProject, mjCoreFromSource,
} from '../src/examples/board/mahjongmatch';
import { makeRng } from '../src/examples/merge/common';
import { compileScript } from '../src/runtime/scripts';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface T { i: number; c: number; r: number; l: number; k: number; s: number; gone: boolean; a: FakeActor | null }

function start(levelNo: number, seed = 5) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  const me = new FakeActor('Board');
  const s = runScript(MAHJONG_SOURCE, 'Mahjong board', f, me, { level: 0, seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 40; i++) frame();
  const byI = (i: number): T => s.state.board.find((t: T) => t.i === i);
  return { f, s, st: s.state, frame, byI, me: me as FakeActor & Record<string, () => unknown> };
}

type Game = ReturnType<typeof start>;

function takePair(g: Game, a: T, b: T) {
  expect(g.st.core.isFree(a), `tile ${a.i} is free at its turn`).toBe(true);
  expect(g.st.core.isFree(b), `tile ${b.i} is free at its turn`).toBe(true);
  expect(a.k).toBe(b.k);
  g.st.core.tapTile(a);
  g.st.core.tapTile(b);
  expect(a.gone && b.gone, `pair ${a.i}/${b.i} cleared`).toBe(true);
  for (let i = 0; i < 10; i++) g.frame();
}

describe('Mahjong Match rules in TypeScript', () => {
  it('deal exactly as the code the script ships (CORE_JS) on every layout', () => {
    const js = mjCoreFromSource();
    for (const L of MJ_LEVELS) {
      const spots = L.tiles.map((t) => ({ c: t.c, r: t.r, l: t.l }));
      for (const seed of [1, 7, 4242]) {
        const a = MJ_CORE.mmPairOrder(spots, makeRng(seed), 400)?.map(([x, y]) => [spots.indexOf(x), spots.indexOf(y)]);
        const b = js.mmPairOrder(spots, makeRng(seed), 400)?.map(([x, y]) => [spots.indexOf(x), spots.indexOf(y)]);
        expect(a, `${L.name}, seed ${seed}`).toEqual(b);
        expect(spots.map((t) => MJ_CORE.mmIsFree(spots, t))).toEqual(spots.map((t) => js.mmIsFree(spots, t)));
      }
    }
  });
});

describe('Mahjong Match layouts', () => {
  it('twelve layouts that grow', () => {
    expect(MJ_LEVELS.length).toBe(12);
    for (let i = 1; i < MJ_LEVELS.length; i++) expect(MJ_LEVELS[i].tiles.length).toBeGreaterThanOrEqual(MJ_LEVELS[i - 1].tiles.length);
    expect(MJ_LEVELS[11].tiles.length).toBeGreaterThan(MJ_LEVELS[0].tiles.length * 3);
    expect(new Set(MJ_LEVELS.map((L) => L.name)).size).toBe(12);
  });

  for (const L of MJ_LEVELS) {
    it(`${L.name}: well formed, fits the phone, dealt solvable`, () => {
      expect(L.tiles.length % 2).toBe(0);
      expect(L.cMax / 2 + 1).toBeLessThanOrEqual(8);
      expect(L.rMax / 2 + 1).toBeLessThanOrEqual(9);
      expect(Math.min(...L.tiles.map((t) => t.c))).toBe(0);
      const counts = new Map<number, number>();
      for (const t of L.tiles) {
        counts.set(t.k, (counts.get(t.k) ?? 0) + 1);
        expect(t.k).toBeGreaterThanOrEqual(0);
        expect(t.k).toBeLessThan(KINDS);
        if (t.k === FLOWER_KIND) { expect(t.s).toBeGreaterThanOrEqual(34); expect(t.s).toBeLessThan(VISUALS); } else expect(t.s).toBe(t.k);
      }
      for (const [k, n] of counts) expect(n % 2, `kind ${k}`).toBe(0);
      for (let i = 0; i < L.tiles.length; i++) for (let j = i + 1; j < L.tiles.length; j++) {
        const a = L.tiles[i], b = L.tiles[j];
        if (a.l === b.l) expect(Math.abs(a.c - b.c) >= 2 || Math.abs(a.r - b.r) >= 2, `tiles ${i} and ${j} overlap`).toBe(true);
      }
      // Nothing floats: every raised tile rests on a tile of the layer below.
      for (const t of L.tiles.filter((x) => x.l > 0)) {
        expect(L.tiles.some((u) => u.l === t.l - 1 && Math.abs(u.c - t.c) < 2 && Math.abs(u.r - t.r) < 2)).toBe(true);
      }
      // The pair order takes every tile once, both free together at their turn, twins each time.
      expect(L.order.flat().sort((a, b) => a - b)).toEqual(L.tiles.map((_, i) => i));
      let left = L.tiles.slice();
      for (const [ia, ib] of L.order) {
        const a = L.tiles[ia], b = L.tiles[ib];
        expect(MJ_CORE.mmIsFree(left, a) && MJ_CORE.mmIsFree(left, b)).toBe(true);
        expect(a.k).toBe(b.k);
        left = left.filter((t) => t !== a && t !== b);
      }
      expect(L.par).toBeGreaterThan(L.tiles.length);
    });
  }

  it('the free rule: covered tiles and tiles blocked on both sides are not free', () => {
    const row = [{ c: 0, r: 0, l: 0 }, { c: 2, r: 0, l: 0 }, { c: 4, r: 0, l: 0 }];
    expect(row.map((t) => MJ_CORE.mmIsFree(row, t))).toEqual([true, false, true]);
    // A half-row offset neighbour still blocks a side.
    const offset = [{ c: 0, r: 1, l: 0 }, { c: 2, r: 0, l: 0 }, { c: 4, r: 1, l: 0 }];
    expect(MJ_CORE.mmIsFree(offset, offset[1])).toBe(false);
    const stack = [{ c: 0, r: 0, l: 0 }, { c: 1, r: 1, l: 1 }];
    expect(MJ_CORE.mmIsFree(stack, stack[0])).toBe(false);
    expect(MJ_CORE.mmIsFree(stack, stack[1])).toBe(true);
  });
});

describe('Mahjong board script, headless', () => {
  for (let n = 1; n <= MJ_LEVELS.length; n++) {
    it(`playing the deal clears level ${n} (${MJ_LEVELS[n - 1].name}) with three stars`, () => {
      const g = start(n);
      const L = MJ_LEVELS[n - 1];
      expect(g.f.vars.get('pairsLeft')).toBe(L.tiles.length / 2);
      expect(Number(g.f.vars.get('movesLeft'))).toBeGreaterThan(0);
      for (const [ia, ib] of L.order) takePair(g, g.byI(ia), g.byI(ib));
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.f.vars.get('pairsLeft')).toBe(0);
      expect(JSON.parse(String(g.f.vars.get('progress'))).s[n - 1]).toBe(3);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n < MJ_LEVELS.length);
      expect(g.st.board.every((t: T) => t.a && !t.a.visible)).toBe(true);
    });
  }

  it('doing nothing clears nothing', () => {
    const g = start(1);
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('pairsLeft')).toBe(MJ_LEVELS[0].tiles.length / 2);
    expect(g.f.vars.get('timeUsed')).toBeGreaterThanOrEqual(60);
  });

  it('a covered tile and a tile blocked on both sides cannot be picked', () => {
    const g = start(1);
    const list: T[] = g.st.core.present();
    const covered = list.find((t) => list.some((u) => u.l > t.l && Math.abs(u.c - t.c) < 2 && Math.abs(u.r - t.r) < 2))!;
    g.st.core.tapTile(covered);
    expect(g.st.sel).not.toBe(covered);
    if (g.st.sel) g.st.core.tapTile(g.st.sel);
    const sides = list.find((t) => !list.some((u) => u.l > t.l && Math.abs(u.c - t.c) < 2 && Math.abs(u.r - t.r) < 2) && !g.st.core.isFree(t))!;
    expect(sides).toBeTruthy();
    g.st.core.tapTile(sides);
    expect(g.st.sel).toBe(null);
    expect(g.f.texts).toContain('Both sides blocked');
  });

  it('two different pictures do not clear; the second pick takes over', () => {
    const g = start(2);
    const free: T[] = g.st.core.present().filter((t: T) => g.st.core.isFree(t));
    const a = free[0], b = free.find((t) => t.k !== a.k)!;
    g.st.core.tapTile(a);
    expect(g.st.sel).toBe(a);
    g.st.core.tapTile(b);
    expect(a.gone || b.gone).toBe(false);
    expect(g.st.sel).toBe(b);
    g.st.core.tapTile(b);
    expect(g.st.sel).toBe(null);
  });

  it('hint shows a free pair and costs a hint (and the third star)', () => {
    const g = start(3);
    const pair = g.me.hint() as T[];
    expect(pair.length).toBe(2);
    expect(pair[0].k).toBe(pair[1].k);
    expect(pair.every((t) => g.st.core.isFree(t))).toBe(true);
    expect(g.f.vars.get('hintsLeft')).toBe(MJ_LEVELS[2].hints - 1);
    for (let k = 0; k < MJ_LEVELS[2].hints; k++) g.me.hint();
    expect(g.f.texts).toContain('No hints left');
    g.st.core.tapTile(pair[0]); g.st.core.tapTile(pair[1]);
    expect(pair[0].gone && pair[1].gone).toBe(true);
    expect(g.st.helpUsed).toBe(MJ_LEVELS[2].hints);
  });

  it('undo puts the last pair back', () => {
    const L = MJ_LEVELS[1];
    const g = start(2);
    const [ia, ib] = L.order[0];
    takePair(g, g.byI(ia), g.byI(ib));
    expect(g.f.vars.get('pairsLeft')).toBe(L.tiles.length / 2 - 1);
    g.me.undo();
    expect(g.byI(ia).gone || g.byI(ib).gone).toBe(false);
    expect(g.byI(ia).a!.visible && g.byI(ib).a!.visible).toBe(true);
    expect(g.f.vars.get('pairsLeft')).toBe(L.tiles.length / 2);
    g.me.undo();
    expect(g.f.texts).toContain('Nothing to undo');
    // Undo is free: the level can still be cleared with three stars.
    for (const [a, b] of L.order) takePair(g, g.byI(a), g.byI(b));
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[1]).toBe(3);
  });

  it('shuffle re-deals the tiles left into a solvable board', () => {
    const L = MJ_LEVELS[4];
    const g = start(5);
    for (const [a, b] of L.order.slice(0, 4)) takePair(g, g.byI(a), g.byI(b));
    const spots = (list: T[]) => list.map((t) => `${t.c},${t.r},${t.l}`).sort();
    const before = spots(g.st.core.present());
    const kindsBefore = g.st.core.present().map((t: T) => t.k).sort();
    const where = g.st.core.present().map((t: T) => `${t.i}@${t.c},${t.r},${t.l}`).sort();
    expect(g.me.shuffle()).toBe(true);
    expect(spots(g.st.core.present())).toEqual(before);
    expect(g.st.core.present().map((t: T) => t.k).sort()).toEqual(kindsBefore);
    expect(g.st.core.present().map((t: T) => `${t.i}@${t.c},${t.r},${t.l}`).sort()).not.toEqual(where);
    expect(g.f.vars.get('shuffleLeft')).toBe(L.shuffles - 1);
    const solution: T[][] = g.st.solution;
    expect(solution.length).toBe(before.length / 2);
    for (const [a, b] of solution) takePair(g, a, b);
    expect(g.f.vars.get('won')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[4]).toBeLessThanOrEqual(2);
  });

  it('a dead end shuffles itself while shuffles last, then loses', () => {
    const g = start(1);
    // Re-picture the board so every free tile's twin is a blocked one: no free pair.
    const list: T[] = g.st.core.present();
    const free = list.filter((t) => g.st.core.isFree(t)), blocked = list.filter((t) => !g.st.core.isFree(t));
    expect(blocked.length).toBeGreaterThanOrEqual(free.length);
    free.forEach((t, i) => { t.k = 100 + i; blocked[i].k = 100 + i; });
    blocked.slice(free.length).forEach((t, i) => { t.k = 200 + Math.floor(i / 2); });
    g.st.core.refresh();
    expect(g.f.vars.get('movesLeft')).toBe(0);
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.f.vars.get('shuffleLeft')).toBe(MJ_LEVELS[0].shuffles - 1);
    expect(Number(g.f.vars.get('movesLeft'))).toBeGreaterThan(0);
    expect(g.st.over).toBe(false);

    const g2 = start(1);
    const l2: T[] = g2.st.core.present();
    const f2 = l2.filter((t) => g2.st.core.isFree(t)), b2 = l2.filter((t) => !g2.st.core.isFree(t));
    f2.forEach((t, i) => { t.k = 100 + i; b2[i].k = 100 + i; });
    b2.slice(f2.length).forEach((t, i) => { t.k = 200 + Math.floor(i / 2); });
    g2.st.boost.shuffle = 0;
    g2.st.core.refresh();
    for (let i = 0; i < 60; i++) g2.frame();
    expect(g2.st.over).toBe(true);
    expect(g2.f.vars.get('won')).toBe(false);
    expect(g2.f.vars.get('resultTitle')).toBe('No more moves');
    g2.f.advance(2);
    expect(g2.f.screens.has('Results')).toBe(true);
  });

  it('builds a project with a menu, a level select, a play scene and buttons that reach the script', () => {
    const p = mahjongMatchProject();
    expect(p.name).toBe('Mahjong Match');
    expect(p.example).toBe('mahjongmatch');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const hud = p.screens.find((s) => s.name === 'Mahjong HUD')!;
    const methods = hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method));
    expect(methods).toEqual(['undo', 'hint', 'shuffle']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.filter((o) => o.name === 'Board').length).toBe(1);
    for (let v = 1; v <= VISUALS; v++) {
      const tpl = play.objects.filter((o) => o.name === `Tile ${v}`);
      expect(tpl.length, `template Tile ${v}`).toBe(1);
      expect(tpl[0].visible).toBe(false);
      expect(play.objects.filter((o) => o.parent === tpl[0].id).length).toBeGreaterThanOrEqual(3);
    }
    for (const s of p.scenes) expect(s.objects.filter((o) => o.kind === 'camera' && o.camera?.main).length).toBe(1);
    for (const script of p.scripts) expect(compileScript(script).error).toBeUndefined();
  });
});

describe('Mahjong Match in a game feed', () => {
  function startFeed(mode: 'play' | 'preview', vars: Record<string, number | string | boolean> = {}, seed = 5) {
    const f = fakeGame({ level: 1, progress: '{}', score: 0, feedTime: 0, feedClock: '', ...vars });
    f.feed.mode = mode;
    const me = new FakeActor('Board');
    const s = runScript(MAHJONG_SOURCE, 'Mahjong board', f, me, { level: 0, seed });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    const byI = (i: number): T => s.state.board.find((t: T) => t.i === i);
    return { f, s, st: s.state, frame, byI, me: me as FakeActor & Record<string, () => unknown> };
  }

  it('the preview card plays itself: a bot clears pairs with no touches, and touches and buttons do nothing', () => {
    const g = startFeed('preview');
    g.st.botT = -1;                                       // hold the bot back a moment
    for (let i = 0; i < 40; i++) g.frame();
    const free = g.st.core.present().find((t: T) => g.st.core.isFree(t));
    g.s.on('pointerDown', { x: 0, y: 0, world: [free.a!.x, free.a!.y, 0] });
    expect(g.st.sel).toBeNull();
    expect(g.me.shuffle()).toBe(false);
    expect(g.me.hint()).toBeUndefined();
    let left = 0;
    for (let i = 0; i < 60 * 25 && !g.st.over; i++) { g.frame(); left = Number(g.f.vars.get('pairsLeft')); }
    expect(g.st.pairsDone + (g.st.over ? 1 : 0)).toBeGreaterThan(12);
    expect(left).toBeLessThan(MJ_LEVELS[0].tiles.length / 2 - 10);
  });

  it('a run goes through the layouts on one clock: a cleared board scores and goes on, the next board carries the points and the time', () => {
    const g = startFeed('play');
    const L = MJ_LEVELS[0];
    for (let i = 0; i < 40; i++) g.frame();
    for (const [ia, ib] of L.order.slice(0, 3)) { g.st.core.tapTile(g.byI(ia)); g.st.core.tapTile(g.byI(ib)); }
    expect(g.f.vars.get('score')).toBe(30);
    g.me.undo();
    expect(g.f.vars.get('score')).toBe(20);
    g.st.core.tapTile(g.byI(L.order[2][0])); g.st.core.tapTile(g.byI(L.order[2][1]));
    for (const [ia, ib] of L.order.slice(3)) { g.st.core.tapTile(g.byI(ia)); g.st.core.tapTile(g.byI(ib)); }
    expect(g.st.over).toBe(true);
    const total = (L.tiles.length / 2) * 10 + 50;
    expect(g.f.vars.get('score')).toBe(total);
    expect(g.f.vars.get('canNext')).toBe(true);
    const used = Number(g.f.vars.get('feedTime'));
    expect(used).toBeGreaterThan(0.6);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    // The feed puts the next level up and starts the scene again: the variables carry on.
    const next = startFeed('play', { level: 2, score: total, feedTime: 100 });
    expect(next.st.levelNo).toBe(2);
    expect(next.f.vars.get('feedClock')).toBe('1:20');
    for (let i = 0; i < 40; i++) next.frame();
    const [a, b] = MJ_LEVELS[1].order[0];
    next.st.core.tapTile(next.byI(a)); next.st.core.tapTile(next.byI(b));
    expect(next.f.vars.get('score')).toBe(total + 10);
    for (let i = 0; i < 60 * 81 && !next.st.over; i++) next.frame();
    expect(next.st.over).toBe(true);
    expect(next.f.vars.get('resultTitle')).toBe("Time's up");
    expect(next.f.vars.get('canNext')).toBe(false);
    expect(next.f.vars.get('score')).toBe(total + 10);
  });

  it('a board left alone runs out the three-minute clock and ends the run', () => {
    const g = startFeed('play');
    expect(g.f.vars.get('feedClock')).toBe('3:00');
    for (let i = 0; i < 60 * 179; i++) g.frame();
    expect(g.st.over).toBe(false);
    for (let i = 0; i < 60 * 2; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('outside a feed the score and the run clock are left alone', () => {
    const g = start(1);
    for (let i = 0; i < 60 * 5; i++) g.frame();
    expect(g.f.vars.get('score')).toBeUndefined();
    expect(g.f.vars.get('feedClock')).toBeUndefined();
  });

  it('the gallery example carries its feed setup: Play at the first layout, its own demo, cleared boards go on', () => {
    const p = EXAMPLES.find((e) => e.id === 'mahjongmatch')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level' }, score: 'score' });
    expect(p.settings.feed!.results!.addUp).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
