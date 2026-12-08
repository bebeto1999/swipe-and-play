/**
 * Tile Trio, headless: every level is well formed (no two tiles on the same spot of a layer, a
 * multiple of three, each picture a multiple of three, piles that grow) and solvable: playing the
 * builder's order back through the script clears every level with three stars and never holds more
 * than two tiles in the tray. A careless tapper fills the tray and loses; doing nothing clears
 * nothing; covered tiles cannot be taken; the boosters (undo, shuffle, back 3) work and cost a star.
 */
import { describe, expect, it } from 'vitest';
import { SYMBOLS, TILE_TRIO_SOURCE, TRAY, TRIO_LEVELS, covers, tileTrioProject, type TrioLevel } from '../src/examples/merge/tiletrio';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface T { i: number; c: number; r: number; l: number; s: number }

function start(levelNo: number) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  const me = new FakeActor('Pile');
  const s = runScript(TILE_TRIO_SOURCE, 'Tile pile', f, me, { level: 0, seed: 5 });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 40; i++) frame();
  return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
}

/** Taps a level's tiles in the builder's order, a few frames apart; returns the most tiles the tray ever held. */
function playOrder(levelNo: number) {
  const g = start(levelNo);
  const L = TRIO_LEVELS[levelNo - 1];
  let most = 0;
  for (const idx of L.order) {
    const t = g.st.board.find((x: T) => x.i === idx);
    expect(t, `tile ${idx} is still on the board`).toBeTruthy();
    expect(g.st.core.isFree(t), `tile ${idx} is uncovered when its turn comes`).toBe(true);
    g.st.core.tapTile(t);
    most = Math.max(most, g.st.tray.length);
    for (let i = 0; i < 12; i++) g.frame();
  }
  return { ...g, most };
}

describe('Tile Trio levels', () => {
  it('ten levels that grow in tiles and pictures', () => {
    expect(TRIO_LEVELS.length).toBe(10);
    for (let i = 1; i < TRIO_LEVELS.length; i++) expect(TRIO_LEVELS[i].tiles.length).toBeGreaterThanOrEqual(TRIO_LEVELS[i - 1].tiles.length - 12);
    expect(TRIO_LEVELS[TRIO_LEVELS.length - 1].tiles.length).toBeGreaterThan(TRIO_LEVELS[0].tiles.length * 5);
    expect(TRIO_LEVELS[0].symbols).toBeLessThan(TRIO_LEVELS[9].symbols);
    expect(TRIO_LEVELS[9].symbols).toBeLessThanOrEqual(SYMBOLS.length);
  });

  for (const L of TRIO_LEVELS) {
    it(`${L.name}: well formed and fits the screen`, () => {
      expect(L.tiles.length % 3).toBe(0);
      const counts = new Map<number, number>();
      for (const t of L.tiles) counts.set(t.s, (counts.get(t.s) ?? 0) + 1);
      for (const [s, n] of counts) { expect(n % 3, `picture ${s}`).toBe(0); expect(s).toBeLessThan(L.symbols); }
      for (let i = 0; i < L.tiles.length; i++) for (let j = i + 1; j < L.tiles.length; j++) {
        const a = L.tiles[i], b = L.tiles[j];
        if (a.l === b.l) expect(Math.abs(a.c - b.c) >= 2 || Math.abs(a.r - b.r) >= 2).toBe(true);
      }
      expect(L.cols).toBeLessThanOrEqual(7);
      expect(L.rows).toBeLessThanOrEqual(7);
      // The order takes every tile once, each uncovered at its turn, threes sharing a picture.
      expect([...L.order].sort((a, b) => a - b)).toEqual(L.tiles.map((_, i) => i));
      const gone = new Set<number>();
      L.order.forEach((idx, k) => {
        expect(L.tiles.some((u, j) => !gone.has(j) && j !== idx && covers(u, L.tiles[idx]))).toBe(false);
        gone.add(idx);
        if (k % 3 === 2) expect(new Set(L.order.slice(k - 2, k + 1).map((x) => L.tiles[x].s)).size).toBe(1);
      });
    });
  }
});

describe('Tile pile script, headless', () => {
  for (let n = 1; n <= TRIO_LEVELS.length; n++) {
    it(`playing the solution clears level ${n} (${TRIO_LEVELS[n - 1].name}) with three stars`, () => {
      const { f, st, most } = playOrder(n);
      expect(most).toBeLessThanOrEqual(2);
      expect(st.over).toBe(true);
      expect(f.vars.get('won')).toBe(true);
      expect(JSON.parse(String(f.vars.get('progress'))).s[n - 1]).toBe(3);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
      expect(f.vars.get('canNext')).toBe(n < TRIO_LEVELS.length);
    });
  }

  it('a careless tapper who takes a different picture each time fills the tray and loses', () => {
    const g = start(5);
    for (let k = 0; k < 30 && !g.st.over; k++) {
      const inTray = new Set(g.st.tray.map((t: T) => t.s));
      const free = g.st.board.filter((t: T) => g.st.core.isFree(t));
      const pick = free.find((t: T) => !inTray.has(t.s)) ?? free[0];
      g.st.core.tapTile(pick);
      for (let i = 0; i < 6; i++) g.frame();
    }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Tray full!');
    expect(g.st.tray.length).toBe(TRAY);
  });

  it('doing nothing clears nothing', () => {
    const g = start(1);
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('tilesLeft')).toBe(TRIO_LEVELS[0].tiles.length);
  });

  it('a covered tile cannot be taken; three of a kind clear from the tray', () => {
    const g = start(2);
    const covered = g.st.board.find((t: T) => !g.st.core.isFree(t));
    g.st.core.tapTile(covered);
    // The tap lands on the tile lying on top of it (or nothing when that one is covered too), never on the covered one.
    expect(g.st.board).toContain(covered);
    expect(g.st.tray).not.toContain(covered);
    const L: TrioLevel = TRIO_LEVELS[1];
    const g2 = start(2);
    for (const idx of L.order.slice(0, 3)) g2.st.core.tapTile(g2.st.board.find((t: T) => t.i === idx));
    expect(g2.st.tray.length).toBe(0);
    expect(g2.st.cleared).toBe(3);
    expect(g2.f.vars.get('tilesLeft')).toBe(L.tiles.length - 3);
  });

  it('undo puts the last tile back, back 3 parks tray tiles in the waiting row, shuffle moves the pile', () => {
    const L = TRIO_LEVELS[2];
    const g = start(3);
    const [a, b] = L.order;
    g.st.core.tapTile(g.st.board.find((t: T) => t.i === a));
    const tb = g.st.board.find((t: T) => t.i === b);
    g.st.core.tapTile(tb);
    expect(g.st.tray.length).toBe(2);
    g.me.undo();
    expect(g.st.tray.length).toBe(1);
    expect(g.st.board).toContain(tb);
    expect(g.f.vars.get('undoLeft')).toBe(L.boosters.undo - 1);
    g.me.backThree();
    expect(g.st.tray.length).toBe(0);
    expect(g.st.hold.length).toBe(1);
    g.st.core.tapHold(0);
    expect(g.st.hold.length).toBe(0);
    expect(g.st.tray.length).toBe(1);
    const before = g.st.board.map((t: T) => `${t.i}@${t.c},${t.r},${t.l}`).sort();
    g.me.shuffle();
    const after = g.st.board.map((t: T) => `${t.i}@${t.c},${t.r},${t.l}`).sort();
    expect(after).not.toEqual(before);
    expect(g.st.board.map((t: T) => `${t.c},${t.r},${t.l}`).sort()).toEqual(before.map((x: string) => x.split('@')[1]).sort());
    expect(g.f.vars.get('shuffleLeft')).toBe(L.boosters.shuffle - 1);
    // Out of shuffles: nothing happens.
    for (let k = 0; k < L.boosters.shuffle; k++) g.me.shuffle();
    expect(g.f.texts).toContain('None left');
    expect(g.st.boostersUsed).toBe(2 + L.boosters.shuffle);
  });

  it('is in the gallery, with a level select, a play scene and booster buttons that reach the script', () => {
    expect(EXAMPLES.find((e) => e.id === 'tiletrio')?.section).toBe('merge');
    const p = tileTrioProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const hud = p.screens.find((s) => s.name === 'Trio HUD')!;
    const methods = hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method));
    expect(methods).toEqual(['undo', 'shuffle', 'backThree']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.filter((o) => o.name === 'Pile').length).toBe(1);
  });
});

describe('Tile Trio in a game feed', () => {
  function feedStart(levelNo: number, mode: 'play' | 'preview') {
    const f = fakeGame({ level: levelNo, progress: '{}' });
    f.feed.mode = mode;
    const me = new FakeActor('Pile');
    const s = runScript(TILE_TRIO_SOURCE, 'Tile pile', f, me, { level: 0, seed: 5 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    for (let i = 0; i < 40; i++) frame();
    return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
  }
  /** Taps all over the pile (before the preview's own player starts). */
  const spray = (g: ReturnType<typeof feedStart>) => {
    for (let x = -3.5; x <= 3.5; x += 0.5) for (let y = -2; y <= 6; y += 0.5) g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
  };

  it('the preview card clears tiles by itself and ignores touches', () => {
    const g = feedStart(2, 'preview');
    spray(g);
    expect(g.st.taps).toBe(0);
    g.me.undo(); g.me.shuffle(); g.me.backThree();
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) g.frame();
    expect(g.st.taps).toBeGreaterThan(20);
    expect(g.st.cleared).toBeGreaterThanOrEqual(12);
    // The same taps in play do take tiles.
    const play = feedStart(2, 'play');
    spray(play);
    expect(play.st.taps).toBeGreaterThan(0);
  });

  it('a run is the first four piles: the tiles cleared count, the fourth pile or a full tray ends it', () => {
    for (const n of [1, 4]) {
      const g = feedStart(n, 'play');
      for (const idx of TRIO_LEVELS[n - 1].order) { g.st.core.tapTile(g.st.board.find((x: T) => x.i === idx)); for (let i = 0; i < 12; i++) g.frame(); }
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.f.vars.get('tilesCleared')).toBe(TRIO_LEVELS[n - 1].order.length);
      expect(g.f.vars.get('canNext')).toBe(n < 4);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    }
    const lose = feedStart(5, 'play');
    for (let k = 0; k < 30 && !lose.st.over; k++) {
      const seen = new Set(lose.st.tray.map((t: T) => t.s));
      const pick = lose.st.board.find((t: T) => lose.st.core.isFree(t) && !seen.has(t.s)) ?? lose.st.board.find((t: T) => lose.st.core.isFree(t));
      lose.st.core.tapTile(pick);
      for (let i = 0; i < 12; i++) lose.frame();
    }
    expect(lose.f.vars.get('won')).toBe(false);
    expect(lose.f.vars.get('canNext')).toBe(false);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'tiletrio')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', addUp: true }, score: 'tilesCleared' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
