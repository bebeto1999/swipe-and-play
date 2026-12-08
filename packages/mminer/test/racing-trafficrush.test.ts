/**
 * Traffic Rush: a dragging bot that moves to the lane with the most room weaves through the traffic
 * past the first medal in both modes; a player who never steers hits the car that comes into their
 * lane; a close pass pays a bonus and builds a combo; the wrong side of a two-way road counts double;
 * a crash ends the run and saves the best for the mode; the project is complete.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUSH, RUSH_SOURCE, TRAFFIC_MODELS, trafficRushProject } from '../src/examples/racing/trafficrush';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SCREEN = { width: 390, height: 844 };

/** Same traffic every run: a seeded Math.random for the game's random(), pick() and chance(). */
function seeded(n: number) {
  let a = n;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(seeded(Number(process.env.SEED || 7))); });
afterEach(() => { vi.restoreAllMocks(); });
type Car = { lane: number; s: number; v: number; x: number; on: boolean };

function start(mode: 'one' | 'two', vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ mode, bestOne: 0, bestTwo: 0, camView: 'chase', ...vars }, SCREEN);
  f.named.set('Player car', new FakeActor('Player car'));
  const s = runScript(RUSH_SOURCE, 'Traffic Rush', f, new FakeActor('Highway'), { mode: '' });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

/** Drags towards the lane with the longest time before reaching a car (through lanes that are clear beside it). */
function drive(g: ReturnType<typeof start>, seconds: number, idle = false) {
  const { st, s } = g;
  let dragX = 195, startTx = st.tx;
  if (!idle) s.on('pointerDown', { x: dragX, y: 600 });
  for (let i = 0; i < 60 * seconds && !st.over; i++) {
    g.frame();
    if (idle) continue;
    const cars = st.cars as Car[];
    const room = (lane: number) => {
      let t = 99;
      for (const c of cars) if (c.lane === lane) {
        const rel = c.s - st.s;
        if (rel < -4) continue;
        if (rel < 6) return 0;
        t = Math.min(t, rel / Math.max(0.5, st.v - c.v));
      }
      return t;
    };
    const cur = RUSH.lanes.reduce((b, l, k) => (Math.abs(l - st.x) < Math.abs(RUSH.lanes[b] - st.x) ? k : b), 0);
    const clear = (j: number, steps: number) => !cars.some((c) => c.lane === j && c.s - st.s > -6.5 && c.s - st.s < 6.5 + (st.v - c.v) * 0.3 * steps);
    let best = cur, bestScore = room(cur);
    for (let k = 0; k < RUSH.lanes.length; k++) {
      if (k === cur) continue;
      let ok = true;
      for (let j = Math.min(k, cur); j <= Math.max(k, cur); j++) if (j !== cur && !clear(j, Math.abs(j - cur))) ok = false;
      const r = room(k) - Math.abs(k - cur) * 0.3;
      if (ok && r > bestScore) { best = k; bestScore = r; }
    }
    const go = best !== cur && (bestScore > room(cur) + 0.5 || room(cur) < 1.2);
    const target = RUSH.lanes[go ? best : cur];
    dragX = 195 + (target - startTx) * 390 / 15;
    s.on('pointerMove', { x: dragX, y: 600 });
  }
  return g;
}

describe('Traffic Rush runs', () => {
  for (const mode of ['one', 'two'] as const) {
    it(`a dragging bot weaves past the first medal (${mode}-way)`, () => {
      const g = drive(start(mode), 120);
      if (process.env.DBG) console.log('RUSH', mode, Math.floor(g.st.score), 'pts', Math.floor(g.st.dist), 'm', g.st.passes, 'passes', g.st.over ? 'crashed' : 'alive', (g.st.v * 3.6).toFixed(0), 'km/h');
      expect(g.st.score).toBeGreaterThanOrEqual(RUSH.medals[0]);
      expect(g.st.v).toBeGreaterThan(RUSH.v0 + 5);
    });
  }

  it('a player who never steers hits the car that comes into their lane', () => {
    const g = drive(start('one'), 60, true);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Crashed!');
    expect(g.st.dist).toBeLessThan(900);
    g.f.advance(1.5);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(Number(g.f.vars.get('bestOne'))).toBe(Math.floor(g.st.score));
    expect(Number(g.f.vars.get('saveTick'))).toBe(1);
  });

  it('dragging moves the car across the lanes', () => {
    const g = start('one');
    g.s.on('pointerDown', { x: 100, y: 600 });
    g.s.on('pointerMove', { x: 100 - 390 * (6.4 / 15), y: 600 });
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.x).toBeCloseTo(RUSH.lanes[0], 0);
  });
});

describe('Traffic Rush rules, headless', () => {
  it('a close pass pays a bonus and a second one makes a combo', () => {
    const g = start('one');
    g.st.cars.length = 0; g.st.spawnAt = 1e9;
    for (let i = 0; i < 10; i++) g.frame();
    const put = (ds: number) => g.st.cars.push({ o: null, lane: 3, x: RUSH.lanes[3], s: g.st.s + ds, v: 10, w: 1.3, l: 2.9, on: false, passed: false });
    // The player is in lane 2 (x 1.6); a car in lane 3 (x 4.8) leaves 3.2 - 1.3 = 1.9 m... move closer.
    g.st.x = g.st.tx = 3.1;
    put(6); put(16);
    const before = g.st.score;
    for (let i = 0; i < 300; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.st.passes).toBe(2);
    expect(g.st.score - before).toBeGreaterThan(300);
    expect(g.f.texts.some((t) => t.startsWith('CLOSE ×2'))).toBe(true);
  });

  it('the wrong side of a two-way road counts double, and oncoming cars come at you', () => {
    const one = start('two');
    one.st.cars.length = 0; one.st.spawnAt = 1e9;
    one.st.x = one.st.tx = RUSH.lanes[2];
    for (let i = 0; i < 60; i++) one.frame();
    const right = one.st.score;
    const two = start('two');
    two.st.cars.length = 0; two.st.spawnAt = 1e9;
    two.st.x = two.st.tx = RUSH.lanes[1];
    for (let i = 0; i < 60; i++) two.frame();
    expect(two.st.score).toBeGreaterThan(right * 1.8);
    // Watch the traffic for a while (clearing anything that gets close, so the car never crashes).
    const g = start('two');
    const seen: Car[] = [];
    for (let i = 0; i < 60 * 20; i++) {
      g.frame();
      for (const c of g.st.cars as Car[]) if (!seen.includes(c)) seen.push(c);
      g.st.cars = (g.st.cars as Car[]).filter((c) => Math.abs(c.s - g.st.s) > 25);
    }
    expect(seen.some((c) => c.on && c.v < 0 && c.x < 0)).toBe(true);
    expect(seen.some((c) => !c.on && c.v > 0 && c.x > 0)).toBe(true);
    expect(seen.every((c) => c.on === c.x < 0)).toBe(true);
  });
});

describe('Traffic Rush project', () => {
  const p = trafficRushProject();
  it('is a listed 3D racing game with a menu (two modes) and the highway', () => {
    const ex = EXAMPLES.find((e) => e.id === 'trafficrush');
    expect(ex?.section).toBe('racing');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    expect(menu.elements.filter((e) => e.actions?.some((a) => a.type === 'setVar' && a.params.name === 'mode')).length).toBe(2);
  });
  it('uses library car models for the player and the traffic, and has every template the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...RUSH_SOURCE.matchAll(/(?:spawn|put)\("([^"]+)"/g)].map((m) => m[1]));
    for (let i = 1; i <= TRAFFIC_MODELS.length; i++) spawned.add(`Traffic ${i}`);
    for (const n of spawned) { const o = play.objects.find((x) => x.name === n); expect(o, n).toBeDefined(); expect(o!.visible, n).toBe(false); }
    expect(play.objects.find((o) => o.name === 'Player car')?.kind).toBe('model');
    for (let i = 1; i <= TRAFFIC_MODELS.length; i++) expect(play.objects.find((o) => o.name === `Traffic ${i}`)?.kind).toBe('model');
  });
  it('compiles its scripts', () => { for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined(); });
});

describe('Traffic Rush in a game feed', () => {
  it('the preview card weaves through the traffic by itself for a good while, and touches do nothing', () => {
    const g = start('one');
    g.f.feed.mode = 'preview';
    let i = 0, lanes = new Set<number>();
    for (; i < 60 * 90 && !g.st.over; i++) {
      g.frame();
      lanes.add(Math.round(g.st.tx * 10));
      if (i === 120) { const tx = g.st.tx; g.s.on('pointerDown', { x: 0, y: 600 }); g.s.on('pointerMove', { x: 390, y: 600 }); expect(g.st.tx).toBe(tx); g.s.on('pointerUp', { x: 390, y: 600 }); }
    }
    expect(i / 60).toBeGreaterThan(25);
    expect(lanes.size).toBeGreaterThanOrEqual(3);
    expect(Number(g.f.vars.get('score'))).toBeGreaterThan(800);
  });

  it('a drag the feed took for its swipe leaves the car where it was steering', () => {
    const g = start('one');
    g.f.feed.mode = 'play';
    for (let i = 0; i < 30; i++) g.frame();
    const tx = g.st.tx;
    g.s.on('pointerDown', { x: 195, y: 600 });
    g.s.on('pointerUp', { x: 196, y: 560, cancelled: true });
    g.s.on('pointerMove', { x: 390, y: 560 });
    expect(g.st.tx).toBe(tx);
  });

  it('the gallery example carries its feed setup: straight onto the one-way road, its own demo, a crash ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'trafficrush')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { mode: 'one' } }, preview: { scene: 'Play', set: { mode: 'one' }, autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
