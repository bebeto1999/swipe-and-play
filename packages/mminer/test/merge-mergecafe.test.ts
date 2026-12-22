/**
 * Merge Café, headless: a bot that taps generators, merges toward what customers want and serves
 * them clears day 1 well inside the clock; doing nothing serves nobody and the café closes; merge,
 * move, swap and the bin work; merging next to a crate opens it; energy is spent and comes back;
 * the café is saved and loads back the same; the fridge opens on day 3.
 */
import { describe, expect, it } from 'vitest';
import { BOARD, CHAINS, ENERGY, MERGE_CAFE_SOURCE, dayPlan, mergeCafeProject, newCafe } from '../src/examples/merge/mergecafe';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Cell { k: string; c: number; l: number }

function open(vars: Record<string, number | string | boolean> = {}, seed = 7) {
  const f = fakeGame({ level: 1, cafe: '', progress: '{}', ...vars });
  const me = new FakeActor('Café');
  const s = runScript(MERGE_CAFE_SOURCE, 'Café', f, me, { seed });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  frame(60);
  return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
}
type G = ReturnType<typeof open>;

function cells(g: G) {
  const out: Array<{ c: number; r: number; x: Cell }> = [];
  g.st.cells.forEach((row: Array<Cell | null>, r: number) => row.forEach((x, c) => { if (x) out.push({ c, r, x }); }));
  return out;
}
const items = (g: G) => cells(g).filter((e) => e.x.k === 'i');
const gens = (g: G) => cells(g).filter((e) => e.x.k === 'g');
/** A drag from one cell to another through the pointer handlers. */
function drag(g: G, from: [number, number], to: [number, number] | number[]) {
  const [ax, ay] = g.st.core.cellXY(from[0], from[1]);
  const target = to.length === 2 && Number.isInteger(to[0]) && Number.isInteger(to[1]) && to[0] < BOARD.cols && to[1] < BOARD.rows && to[0] >= 0 ? g.st.core.cellXY(to[0], to[1]) : to;
  g.s.on('pointerDown', { x: 0, y: 0, world: [ax, ay, 0] });
  g.s.on('pointerMove', { x: 0, y: 0, world: [(ax + target[0]) / 2, (ay + target[1]) / 2, 0] });
  g.s.on('pointerMove', { x: 0, y: 0, world: [target[0], target[1], 0] });
  g.s.on('pointerUp', { x: 0, y: 0, world: [target[0], target[1], 0] });
}
function tap(g: G, at: [number, number]) {
  const [x, y] = g.st.core.cellXY(at[0], at[1]);
  g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
  g.s.on('pointerUp', { x: 0, y: 0, world: [x, y, 0] });
}

/** One bot move: serve what can be served, else merge toward a wanted item, else tap the wanted generator. */
function botMove(g: G): boolean {
  const st = g.st;
  const wants: Array<{ card: number; c: number; l: number }> = [];
  st.cards.forEach((card: { gone: boolean; needs: Array<{ c: number; l: number; done: boolean }> } | null, i: number) => {
    if (card && !card.gone) for (const n of card.needs) if (!n.done) wants.push({ card: i, c: n.c, l: n.l });
  });
  for (const w of wants) {
    const at = st.core.findItem(w.c, w.l);
    if (at) { drag(g, at, [[-2.42, 0, 2.42][w.card], 4.75]); return true; }
  }
  // Merge the highest pair that does not overshoot a wanted level (or any pair below level 3 when nothing is wanted).
  const list = items(g);
  const goal = (c: number) => Math.max(0, ...wants.filter((w) => w.c === c).map((w) => w.l));
  const pairs = list.filter((a) => a.x.l < goal(a.x.c) || (wants.length === 0 && a.x.l < 3))
    .sort((a, b) => b.x.l - a.x.l);
  for (const a of pairs) {
    const b = list.find((e) => e !== a && e.x.c === a.x.c && e.x.l === a.x.l);
    if (b) { drag(g, [a.c, a.r], [b.c, b.r]); return true; }
  }
  // Clear clutter that nobody wants when the board fills up.
  const free = BOARD.cols * BOARD.rows - cells(g).length;
  if (free < 3) {
    const junk = list.find((e) => e.x.l >= goal(e.x.c) && !wants.some((w) => w.c === e.x.c && w.l === e.x.l));
    if (junk) { drag(g, [junk.c, junk.r], [2.75, -6.55]); return true; }
  }
  const need = wants.find((w) => !st.core.findItem(w.c, w.l));
  if (!need) return false;
  const gen = gens(g).find((e) => e.x.c === need.c);
  if (!gen) return false;
  if (st.energy <= 0) { if (st.coins >= ENERGY.buyCost) g.me.buyEnergy(); else return false; }
  tap(g, [gen.c, gen.r]);
  return true;
}

describe('Merge Café', () => {
  it('a new café: generators of the first two chains, starter items, crates along the bottom', () => {
    const c = newCafe();
    expect(c.board.length).toBe(BOARD.rows);
    expect(c.board[0].length).toBe(BOARD.cols);
    const flat = c.board.flat().filter(Boolean) as Cell[];
    expect(flat.filter((x) => x.k === 'g').map((x) => x.c).sort()).toEqual([0, 1]);
    expect(flat.filter((x) => x.k === 'x').length).toBeGreaterThan(10);
    expect(flat.filter((x) => x.k === 'i').length).toBeGreaterThan(2);
    expect(dayPlan(1).goal).toBe(4);
    expect(dayPlan(9).goal).toBe(10);
    for (const ch of CHAINS) expect(ch.items.length).toBeGreaterThanOrEqual(3);
  });

  for (const seed of [7, 21, 44]) {
    it(`a bot that merges toward the orders clears day 1 before closing (seed ${seed})`, () => {
      const g = open({}, seed);
      let moves = 0;
      while (!g.st.over && moves < 400) {
        botMove(g);
        moves++;
        g.frame(30); // a second a move
      }
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.st.served).toBe(dayPlan(1).goal);
      expect(g.st.t).toBeLessThan(dayPlan(1).time);
      expect(Number(g.f.vars.get('coins'))).toBeGreaterThan(20);
      expect(String(g.f.vars.get('resultStars'))).toContain('★');
      expect(JSON.parse(String(g.f.vars.get('progress'))).s[0]).toBeGreaterThanOrEqual(1);
      g.frame(60);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(true);
    });
  }

  it('the same bot keeps the saved café going through eight days in a row', () => {
    let cafe = '';
    let progress = '{}';
    const log: string[] = [];
    for (let day = 1; day <= 8; day++) {
      const g = open({ level: day, cafe, progress }, 100 + day);
      let moves = 0;
      while (!g.st.over && moves < 3000) { botMove(g); moves++; g.frame(30); }
      log.push(`day ${day}: ${g.f.vars.get('won') ? 'won' : 'lost'} in ${Math.round(g.st.t)} s, energy ${g.st.energy}, coins ${g.st.coins}`);
      expect(g.f.vars.get('won'), log.join(' | ')).toBe(true);
      cafe = String(g.f.vars.get('cafe'));
      progress = String(g.f.vars.get('progress'));
    }
    expect(JSON.parse(progress).s.length).toBe(8);
  });

  it('doing nothing serves nobody and the café closes', () => {
    const g = open();
    g.frame(30 * (dayPlan(1).time + 2));
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('served')).toBe(0);
    expect(g.f.vars.get('resultTitle')).toBe('Closing time!');
    expect(g.f.vars.get('canNext')).toBe(false);
  });

  it('tapping a generator spends energy and makes a first item next to it; energy refills', () => {
    const g = open();
    const before = items(g).length;
    const gen = gens(g)[0];
    tap(g, [gen.c, gen.r]);
    expect(items(g).length).toBe(before + 1);
    expect(g.st.energy).toBe(ENERGY.max - 1);
    expect(g.f.vars.get('energy')).toBe(ENERGY.max - 1);
    g.frame(30 * (ENERGY.refill + 0.5));
    expect(g.st.energy).toBe(ENERGY.max);
    // Out of energy: nothing comes out.
    g.st.energy = 0;
    const n = items(g).length;
    tap(g, [gen.c, gen.r]);
    expect(items(g).length).toBe(n);
    expect(g.f.texts.some((t) => t.startsWith('No energy'))).toBe(true);
  });

  it('merge, move, swap and the bin', () => {
    const g = open();
    const st = g.st;
    // Clear the board's items and set up a little scene.
    for (const e of items(g)) { st.cells[e.r][e.c].a?.destroy(); st.cells[e.r][e.c] = null; }
    st.cells[1][1] = { k: 'i', c: 0, l: 1 }; st.cells[1][2] = { k: 'i', c: 0, l: 1 }; st.cells[2][1] = { k: 'i', c: 1, l: 2 };
    drag(g, [1, 1], [2, 1]);
    expect(st.cells[1][1]).toBeNull();
    expect(st.cells[1][2]).toMatchObject({ k: 'i', c: 0, l: 2 });
    expect(st.merges).toBe(1);
    drag(g, [1, 2], [3, 3]); // move to an empty cell
    expect(st.cells[2][1]).toBeNull();
    expect(st.cells[3][3]).toMatchObject({ c: 1, l: 2 });
    drag(g, [3, 3], [2, 1]); // swap with a different item
    expect(st.cells[1][2]).toMatchObject({ c: 1, l: 2 });
    expect(st.cells[3][3]).toMatchObject({ c: 0, l: 2 });
    const coins = st.coins;
    drag(g, [3, 3], [2.75, -6.55]); // the bin
    expect(st.cells[3][3]).toBeNull();
    expect(st.coins).toBeGreaterThan(coins);
    // The last item of a chain does not merge further.
    st.cells[0][3] = { k: 'i', c: 1, l: 4 }; st.cells[0][4] = { k: 'i', c: 1, l: 4 };
    drag(g, [0, 3], [0, 4]);
    expect(st.cells[0][3]).toMatchObject({ l: 4 });
    expect(st.cells[0][4]).toMatchObject({ l: 4 });
  });

  it('merging next to a crate opens it', () => {
    const g = open();
    const st = g.st;
    expect(st.cells[7][2].k).toBe('x');
    st.cells[6][2] = { k: 'i', c: 0, l: 1 }; st.cells[6][3] = { k: 'i', c: 0, l: 1 };
    if (st.cells[6][1]?.k === 'i') st.cells[6][1] = null;
    drag(g, [3, 6], [2, 6]);
    expect(st.cells[6][2]).toMatchObject({ k: 'i', l: 2 });
    expect(st.cells[7][2].k).toBe('i');
    expect(st.cratesOpened).toBeGreaterThanOrEqual(1);
  });

  it('serving a customer pays coins; a wrong item stays on the board', () => {
    const g = open();
    const st = g.st;
    const card = st.cards[0];
    expect(card).toBeTruthy();
    const need = card.needs[0];
    // A wrong item first.
    const wrongL = need.l === 2 ? 3 : 2;
    st.cells[0][3] = { k: 'i', c: need.c, l: Math.min(wrongL, CHAINS[need.c].items.length) };
    drag(g, [3, 0], [-2.42, 4.75]);
    expect(st.cells[0][3]).toBeTruthy();
    for (const n of card.needs) {
      st.cells[0][3] = { k: 'i', c: n.c, l: n.l };
      drag(g, [3, 0], [-2.42, 4.75]);
      expect(st.cells[0][3]).toBeNull();
    }
    expect(card.gone).toBe(true);
    expect(st.served).toBe(1);
    expect(st.coins).toBe(20 + card.reward);
    g.frame(60);
    expect(st.cards[0]).not.toBe(card); // the next customer walks in
    expect(st.cards[0]).toBeTruthy();
  });

  it('the café is saved and comes back the same, with energy refilled while away', () => {
    const g = open();
    const gen = gens(g)[0];
    for (let i = 0; i < 5; i++) tap(g, [gen.c, gen.r]);
    const saved = String(g.f.vars.get('cafe'));
    const data = JSON.parse(saved);
    expect(data.energy).toBe(ENERGY.max - 5);
    const layout = cells(g).map((e) => `${e.c},${e.r}:${e.x.k}${e.x.c}${e.x.l ?? ''}`).sort();
    const again = open({ cafe: saved });
    expect(cells(again).map((e) => `${e.c},${e.r}:${e.x.k}${e.x.c}${e.x.l ?? ''}`).sort()).toEqual(layout);
    expect(again.st.energy).toBe(ENERGY.max - 5);
    // Closed for a minute: four energy back.
    data.energyAt = Date.now() - 61_000;
    const later = open({ cafe: JSON.stringify(data) });
    expect(later.st.energy).toBe(ENERGY.max - 1);
  });

  it('coins buy energy', () => {
    const g = open();
    g.st.energy = 3; g.st.coins = 100;
    g.me.buyEnergy();
    expect(g.st.energy).toBe(3 + ENERGY.buyAmount);
    expect(g.st.coins).toBe(100 - ENERGY.buyCost);
    g.st.coins = 5;
    g.me.buyEnergy();
    expect(g.st.energy).toBe(3 + ENERGY.buyAmount);
  });

  it('day 3 brings the fridge, day 5 the grill', () => {
    const g = open({ level: 3 });
    expect(gens(g).map((e) => e.x.c).sort()).toEqual([0, 1, 2]);
    const g5 = open({ level: 5, cafe: String(g.f.vars.get('cafe')) });
    expect(gens(g5).map((e) => e.x.c).sort()).toEqual([0, 1, 2, 3]);
    expect(g5.f.texts.some((t) => t.includes('Grill'))).toBe(true);
  });

  it('is in the gallery with a menu, a play scene, the HUD energy button and saved café', () => {
    expect(EXAMPLES.find((e) => e.id === 'mergecafe')?.section).toBe('merge');
    const p = mergeCafeProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const hud = p.screens.find((s) => s.name === 'Café HUD')!;
    expect(hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method))).toEqual(['buyEnergy']);
    expect(p.variables.find((v) => v.name === 'cafe')?.saved).toBe(true);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = new Set(play.objects.map((o) => o.name));
    for (let c = 0; c < CHAINS.length; c++) {
      expect(names.has(`Gen ${c + 1}`)).toBe(true);
      for (let l = 1; l <= CHAINS[c].items.length; l++) expect(names.has(`Item ${c + 1}-${l}`)).toBe(true);
    }
    for (const n of ['Crate', 'Tick', 'Reward label', 'Customer 1', 'Café']) expect(names.has(n)).toBe(true);
  });
});

describe('Merge Café in a game feed', () => {
  function feedOpen(mode: 'play' | 'preview', seed = 7) {
    const f = fakeGame({ level: 1, cafe: '', progress: '{}' });
    f.feed.mode = mode;
    const me = new FakeActor('Café');
    const s = runScript(MERGE_CAFE_SOURCE, 'Café', f, me, { seed });
    s.start();
    const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
    frame(30);
    return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
  }
  const CARD0: [number, number] = [-2.42, 4.75];
  const tapWorld = (g: G, w: number[]) => { g.s.on('pointerDown', { x: 0, y: 0, world: [w[0], w[1], 0] }); g.s.on('pointerUp', { x: 0, y: 0, world: [w[0], w[1], 0] }); };
  const emptyCells = (g: G) => { const out: Array<[number, number]> = []; g.st.cells.forEach((row: Array<Cell | null>, r: number) => row.forEach((x, c) => { if (!x) out.push([c, r]); })); return out; };

  it('the preview card runs the café by itself and ignores touches', () => {
    const g = feedOpen('preview');
    const gen = gens(g)[0];
    tap(g, [gen.c, gen.r]);
    expect(g.st.spawns).toBe(0);
    g.me.buyEnergy();
    expect(g.st.coins).toBe(20);
    for (let i = 0; i < 60 && !g.st.over; i++) g.frame(30);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.st.served).toBe(g.st.plan.goal);
    expect(g.st.spawns).toBeGreaterThan(2);
    expect(g.st.merges).toBeGreaterThan(3);
    g.frame(90);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('in play a tap picks an item up and the next tap merges it, or serves it on a card', () => {
    const g = feedOpen('play');
    const [a, b] = emptyCells(g);
    g.st.cells[a[1]][a[0]] = { k: 'i', c: 0, l: 1 };
    g.st.cells[b[1]][b[0]] = { k: 'i', c: 0, l: 1 };
    tap(g, a);
    expect(g.st.sel).toBeTruthy();
    tap(g, b);
    expect(g.st.sel).toBe(null);
    expect(g.st.cells[a[1]][a[0]]).toBeNull();
    expect(g.st.cells[b[1]][b[0]]).toMatchObject({ k: 'i', c: 0, l: 2 });
    // Serving: the item a customer wants, tapped and then its card tapped.
    const card = g.st.cards[0];
    for (const n of card.needs) {
      const [c, r] = emptyCells(g)[0];
      g.st.cells[r][c] = { k: 'i', c: n.c, l: n.l };
      tap(g, [c, r]);
      tapWorld(g, CARD0);
      expect(g.st.cells[r][c]).toBeNull();
    }
    expect(card.gone).toBe(true);
    expect(g.st.served).toBe(1);
    expect(g.f.vars.get('served')).toBe(1);
  });

  it('a release the feed took (a vertical swipe) moves nothing', () => {
    const g = feedOpen('play');
    const [a, b] = emptyCells(g);
    g.st.cells[a[1]][a[0]] = { k: 'i', c: 0, l: 1 };
    const [ax, ay] = g.st.core.cellXY(a[0], a[1]), [bx, by] = g.st.core.cellXY(b[0], b[1]);
    g.s.on('pointerDown', { x: 0, y: 0, world: [ax, ay, 0] });
    g.s.on('pointerMove', { x: 0, y: 0, world: [bx, by, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [bx, by, 0], cancelled: true });
    expect(g.st.cells[a[1]][a[0]]).toMatchObject({ k: 'i', c: 0, l: 1 });
    expect(g.st.cells[b[1]][b[0]]).toBeNull();
    expect(g.st.sel ?? null).toBe(null);
  });

  it('the run is one day from a new café: closing time ends it on the results', () => {
    const g = feedOpen('play');
    expect(g.st.servedAll).toBe(0);
    g.frame(30 * (Number(g.f.vars.get('timeLeft')) + 3));
    expect(g.st.over).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'mergecafe')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'served' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
