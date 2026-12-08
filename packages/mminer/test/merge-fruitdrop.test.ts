/**
 * Fruit Drop, headless: the jar script on top of the engine's circle pile. A bot that aims each fruit
 * at a twin (or at the lowest spot) merges its way up the chain and scores well; a player who never
 * touches the screen drops nothing and scores nothing; two equal fruits merge into the next one with
 * the right points; a heap kept over the line fills the jar and ends the round with the results; the
 * heap never sinks into itself or leaves the jar.
 */
import { describe, expect, it } from 'vitest';
import { FRUITS, FRUIT_DROP_SOURCE, JAR, OVERFLOW, POINTS, fruitDropProject } from '../src/examples/merge/fruitdrop';
import { EXAMPLES } from '../src/examples';
import { CirclePile } from '../src/runtime/circle-pile';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Fruit { lvl: number; dead: boolean; body: { x: number; y: number; r: number } }

function start(seed = 11, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ best: 0, bestFruit: 0, ...vars });
  (f.game as Record<string, unknown>).circlePile = (o: ConstructorParameters<typeof CirclePile>[0]) => new CirclePile(o);
  for (const n of ['Danger line', 'Aim guide']) f.named.set(n, new FakeActor(n));
  const s = runScript(FRUIT_DROP_SOURCE, 'Fruit jar', f, new FakeActor('Jar'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

const aimAt = (s: ReturnType<typeof start>['s'], x: number) => { s.on('pointerDown', { x: 0, y: 0, world: [x, 0, 0] }); s.on('pointerUp', { x: 0, y: 0, world: [x, 0, 0] }); };

/** Picks where to drop: on top of an uncovered twin, else the lowest landing spot next to a close size. */
function choose(st: { fruits: Fruit[]; held: { lvl: number }; core: { heapTopAt(x: number, r: number): number } }): number {
  const lvl = st.held.lvl, r = FRUITS[lvl - 1].r;
  const exposed = st.fruits.filter((f) => !f.dead && f.lvl === lvl && Math.abs(st.core.heapTopAt(f.body.x, r) - (f.body.y + f.body.r)) < r * 0.6);
  if (exposed.length) return exposed.sort((a, b) => b.body.y - a.body.y)[0].body.x;
  let best = 0, bestScore = Infinity;
  for (let x = JAR.left + r; x <= JAR.right - r + 1e-6; x += 0.2) {
    const land = st.core.heapTopAt(x, r);
    const near = st.fruits.filter((f) => Math.abs(f.body.x - x) < f.body.r + r + 0.2 && f.body.y + f.body.r > land - 0.2);
    const clash = near.reduce((m, f) => Math.max(m, Math.abs(f.lvl - lvl)), 0);
    const score = land + clash * 0.35 + Math.abs(x) * 0.02;
    if (score < bestScore) { bestScore = score; best = x; }
  }
  return best;
}

function botGame(seed: number, maxDrops = 400) {
  const g = start(seed);
  let drops = 0;
  for (let i = 0; i < 60 * 900 && !g.st.over && drops < maxDrops; i++) {
    g.frame();
    if (g.st.held && g.st.cool <= 0 && i % 6 === 0) { aimAt(g.s, choose(g.st)); drops++; }
  }
  return { ...g, drops };
}

function worstOverlap(fruits: Fruit[]) {
  let w = 0;
  for (let i = 0; i < fruits.length; i++) for (let j = i + 1; j < fruits.length; j++) {
    const a = fruits[i].body, b = fruits[j].body;
    w = Math.max(w, (a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)) / Math.min(a.r, b.r));
  }
  return w;
}

describe('Fruit Drop', () => {
  it('is in the gallery under Merge & sort, a 2D game with a menu and a play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'fruitdrop')!;
    expect(ex.section).toBe('merge');
    const p = fruitDropProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let i = 1; i <= FRUITS.length; i++) expect(play.objects.some((o) => o.name === `Fruit ${i}` && !o.visible)).toBe(true);
    expect(p.variables.find((v) => v.name === 'best')?.saved).toBe(true);
  });

  it('the chain grows steadily and the biggest fruit fills half the jar', () => {
    for (let i = 1; i < FRUITS.length; i++) expect(FRUITS[i].r).toBeGreaterThan(FRUITS[i - 1].r);
    expect(FRUITS[FRUITS.length - 1].r * 2).toBeLessThanOrEqual((JAR.right - JAR.left) * 0.55);
    for (let i = 3; i < POINTS.length; i++) expect(POINTS[i]).toBeGreaterThan(POINTS[i - 1]);
  });

  for (const seed of [3, 11, 29]) {
    it(`a bot that aims at twins merges up the chain and scores (seed ${seed})`, () => {
      const g = botGame(seed);
      expect(g.st.score, `score after ${g.drops} drops`).toBeGreaterThan(2500);
      expect(g.st.biggest).toBeGreaterThanOrEqual(9);
      expect(worstOverlap(g.st.fruits)).toBeLessThan(0.06);
      for (const f of g.st.fruits as Fruit[]) {
        expect(f.body.x - f.body.r).toBeGreaterThanOrEqual(JAR.left - 1e-6);
        expect(f.body.x + f.body.r).toBeLessThanOrEqual(JAR.right + 1e-6);
        expect(f.body.y - f.body.r).toBeGreaterThanOrEqual(JAR.floor - 1e-6);
      }
    });
  }

  it('a player who never touches the screen drops nothing and scores nothing', () => {
    const g = start(5);
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.fruits.length).toBe(0);
    expect(g.st.score).toBe(0);
    expect(g.st.held).toBeTruthy();
    expect(g.st.over).toBe(false);
  });

  it('two equal fruits that touch become the next fruit, with its points', () => {
    const g = start(7);
    for (let i = 0; i < 40; i++) g.frame();
    g.st.core.addFruit(3, 0, JAR.floor + 0.5);
    g.st.core.addFruit(3, 0.3, JAR.floor + 2.5);
    for (let i = 0; i < 90; i++) g.frame();
    expect(g.st.fruits.map((f: Fruit) => f.lvl)).toEqual([4]);
    expect(g.st.score).toBe(POINTS[4]);
    expect(g.f.vars.get('score')).toBe(POINTS[4]);
    expect(g.f.sounds).toContain('pop');
    // It grows to its full size.
    expect(g.st.fruits[0].body.r).toBeCloseTo(FRUITS[3].r, 5);
  });

  it('drops land where they were aimed, inside the jar', () => {
    const g = start(9);
    for (let i = 0; i < 60; i++) g.frame();
    aimAt(g.s, 99);
    for (let i = 0; i < 120; i++) g.frame();
    const f = g.st.fruits[0] as Fruit;
    expect(f.body.x + f.body.r).toBeLessThanOrEqual(JAR.right + 1e-6);
    expect(f.body.x).toBeGreaterThan(JAR.right - 1);
    expect(f.body.y - f.body.r).toBeCloseTo(JAR.floor, 1);
  });

  it('a heap that stays over the line fills the jar: the round ends with results and the best is kept', () => {
    const g = start(13, { best: 50 });
    // Big fruits that never match, all in the middle.
    g.st.forced = Array.from({ length: 40 }, (_, i) => (i % 2 ? 9 : 8));
    g.st.next = 9;
    let t = 0;
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) { g.frame(); t += 1 / 60; if (g.st.held && g.st.cool <= 0 && i % 20 === 0) aimAt(g.s, 0); }
    expect(g.st.over).toBe(true);
    expect(g.st.danger).toBeGreaterThanOrEqual(OVERFLOW);
    for (let i = 0; i < 60 * 5; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Jar full!');
    expect(Number(g.f.vars.get('best'))).toBe(Math.max(50, g.st.score));
    expect(g.st.fruits.length).toBe(0);   // they all popped
    expect(t).toBeGreaterThan(5);
  });

  it('two watermelons pop for the big bonus', () => {
    const g = start(17);
    for (let i = 0; i < 40; i++) g.frame();
    g.st.core.addFruit(11, -1.6, JAR.floor + 1.8);
    g.st.core.addFruit(11, 1.6, JAR.floor + 1.8);
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.fruits.length).toBe(0);
    expect(g.st.score).toBeGreaterThanOrEqual(120);
    expect(g.f.texts).toContain('Melon party!');
  });
});

describe('Fruit Drop in a game feed', () => {
  it('the preview card plays itself: fruit drops and merges with no touches, and touches are ignored', () => {
    const g = start(21);
    g.f.feed.mode = 'preview';
    let drops = 0, last = 0;
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      if (i % 30 === 0) { g.s.on('pointerDown', { x: 0, y: 0, world: [3, 0, 0] }); g.s.on('pointerUp', { x: 0, y: 0, world: [3, 0, 0] }); }
      if (g.st.drops !== last) { drops++; last = g.st.drops; }
    }
    expect(drops).toBeGreaterThan(20);
    expect(g.st.score).toBeGreaterThan(30);
    expect(g.st.biggest).toBeGreaterThanOrEqual(4);
  });

  it('a release the feed took (a vertical swipe to the next game) drops nothing', () => {
    const g = start(23);
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.held).toBeTruthy();
    g.s.on('pointerDown', { x: 0, y: 0, world: [1, 0, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [1, 0, 0], cancelled: true });
    for (let i = 0; i < 10; i++) g.frame();
    expect(g.st.drops).toBe(0);
  });

  it('the gallery example carries its feed setup: Play at once, its own demo, the jar-full results end the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'fruitdrop')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
