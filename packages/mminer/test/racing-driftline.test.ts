/**
 * Drift Line: a one-finger bot that holds for the up-right straights and lets go for the up-left
 * ones (turning a little before each corner) drives past the first medal; a player who never
 * touches the screen slides off at the first corner; leaving the road drops the car and ends the run;
 * coins and the best distance are saved; the road ramps up; the showroom sells cars only for enough
 * coins; the project is complete.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRIFT, DRIFT_CARS, DRIFT_SOURCE, SHOWROOM_SOURCE, driftLineProject } from '../src/examples/racing/driftline';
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
type Seg = { a: [number, number]; d: [number, number]; L: number; side: number; n: number };

function start(vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ coins: 0, best: 0, garage: '{}', ...vars }, SCREEN);
  for (const n of ['Car', 'Car body 1', 'Car body 2', 'Car body 3', 'Car body 4']) f.named.set(n, new FakeActor(n));
  const s = runScript(DRIFT_SOURCE, 'Drift Line', f, new FakeActor('Road builder'), {});
  s.start();
  let down = false;
  const hold = (on: boolean) => {
    if (on === down) return;
    down = on;
    s.on(on ? 'fingerDown' : 'fingerUp', { x: 195, y: 500, finger: 1, fingers: on ? 1 : 0 });
  };
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, hold };
}

/** Where the car is along its straight; turn for the next one a little before the corner. */
function drive(g: ReturnType<typeof start>, seconds: number, idle = false) {
  const { st } = g;
  let maxV = 0, minL = 99, maxL = 0;
  for (let i = 0; i < 60 * seconds && !st.over; i++) {
    g.frame();
    maxV = Math.max(maxV, st.v);
    const tail = st.segs[st.segs.length - 1];
    if (tail.n > 60) { minL = Math.min(minL, tail.L); maxL = Math.max(maxL, tail.L); }
    if (idle || st.falling) continue;
    const segs = st.segs as Seg[];
    let cur: Seg | null = null, t = 0;
    for (const s of segs) {
      const rx = st.x - s.a[0], rz = st.z - s.a[1];
      const tt = rx * s.d[0] + rz * s.d[1], p = rx * s.d[1] - rz * s.d[0];
      if (tt >= -DRIFT.width / 2 && tt <= s.L + DRIFT.width / 2 && Math.abs(p) <= DRIFT.width / 2 + 0.3) { cur = s; t = tt; if (s.n >= st.segNo) break; }
    }
    if (!cur) continue;
    const next = segs.find((s) => s.n === cur!.n + 1);
    const lead = st.v * 0.16;
    const side = next && t > cur.L - lead ? next.side : cur.side;
    g.hold(side > 0);
  }
  return { maxV, minL, maxL };
}

describe('Drift Line runs', () => {
  it('a one-finger bot drives past the first medal, collecting coins, and the run is saved', () => {
    const g = start();
    drive(g, 150);
    if (process.env.DBG) console.log('DRIFT', g.st.dist.toFixed(0), 'm', g.st.coins, 'coins', g.st.turns, 'turns', g.st.v.toFixed(1));
    expect(g.st.dist).toBeGreaterThanOrEqual(DRIFT.medals[0]);
    expect(g.st.turns).toBeGreaterThan(10);
    expect(g.st.coins).toBeGreaterThan(0);
    // End it: steer off the road.
    for (let i = 0; i < 600 && !g.st.over; i++) { g.hold(true); g.frame(); }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(Number(g.f.vars.get('best'))).toBe(Math.floor(g.st.dist));
    expect(Number(g.f.vars.get('coins'))).toBe(g.st.coins);
    expect(Number(g.f.vars.get('saveTick'))).toBeGreaterThan(0);
    g.f.advance(1);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a player who never touches the screen slides off at the first corner', () => {
    const g = start();
    drive(g, 30, true);
    expect(g.st.over).toBe(true);
    expect(g.st.dist).toBeLessThan(25);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Off the road!');
  });

  it('holding turns the car up-right, letting go turns it up-left, and it slides (smoke) through the turn', () => {
    const g = start();
    for (let i = 0; i < 90; i++) g.frame();
    expect(g.st.yaw).toBe(45);
    g.hold(true);
    for (let i = 0; i < 6; i++) g.frame();
    expect(g.st.yaw).toBeLessThan(10);
    expect(g.st.velYaw).toBeGreaterThan(g.st.yaw + 15);
    for (let i = 0; i < 30; i++) g.frame();
    expect(g.st.yaw).toBe(-45);
    expect(g.f.sounds).toContain('whoosh');
  });

  it('the road is a chain of right-angled straights that speeds up and tightens', () => {
    const g = start();
    const segs = g.st.segs as Seg[];
    for (let i = 1; i < segs.length; i++) {
      expect(segs[i].side).toBe(-segs[i - 1].side);
      const e = [segs[i - 1].a[0] + segs[i - 1].d[0] * segs[i - 1].L, segs[i - 1].a[1] + segs[i - 1].d[1] * segs[i - 1].L];
      expect(Math.hypot(e[0] - segs[i].a[0], e[1] - segs[i].a[1])).toBeLessThan(1e-6);
    }
    expect(segs[0].side).toBe(-1);
    const early = Math.max(...segs.slice(1).map((x) => x.L));
    const run = drive(g, 80);
    expect(run.maxV).toBeGreaterThan(DRIFT.v0 + 5);
    expect(run.maxL).toBeLessThan(early + 0.01);
  });
});

describe('Drift Line showroom', () => {
  function room(vars: Record<string, number | string | boolean>) {
    const f = fakeGame({ coins: 0, garage: '{}', ...vars }, SCREEN);
    for (let i = 1; i <= 4; i++) { f.named.set(`Car ${i}`, new FakeActor(`Car ${i}`)); f.named.set(`Car ${i} pad`, new FakeActor(`Car ${i} pad`)); f.named.set(`Car ${i} label`, new FakeActor(`Car ${i} label`)); }
    const s = runScript(SHOWROOM_SOURCE, 'Showroom', f, new FakeActor('Showroom keeper'), {});
    s.start();
    return { f, tap: (n: string) => s.on('tapAnywhere', f.named.get(n)), data: () => JSON.parse(String(f.vars.get('garage') || '{}')) };
  }
  it('sells a car only for enough coins, picks it, and the drive uses it', () => {
    const r = room({ coins: DRIFT_CARS[1].cost - 1 });
    r.tap('Car 2 pad');
    expect(r.data().owned ?? [0]).toEqual([0]);
    const q = room({ coins: DRIFT_CARS[1].cost + 5 });
    q.tap('Car 2');
    expect(q.data().owned).toContain(1);
    expect(q.data().pick).toBe(1);
    expect(q.f.vars.get('coins')).toBe(5);
    expect(q.f.named.get('Car 2 label')!.text).toContain(DRIFT_CARS[1].name);
    const g = start({ garage: String(q.f.vars.get('garage')) });
    expect(g.st.spec.turn).toBe(DRIFT_CARS[1].turn);
    expect(g.f.named.get('Car body 2')!.visible).toBe(true);
    expect(g.f.named.get('Car body 1')!.visible).toBe(false);
  });
});

describe('Drift Line project', () => {
  const p = driftLineProject();
  it('is a listed 3D racing game with a showroom menu and the road', () => {
    const ex = EXAMPLES.find((e) => e.id === 'driftline');
    expect(ex?.section).toBe('racing');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
  });
  it('has the car bodies (library models) and every template the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...DRIFT_SOURCE.matchAll(/(?:spawn|put)\("([^"]+)"/g)].map((m) => m[1]));
    expect(spawned.size).toBeGreaterThanOrEqual(6);
    for (const n of spawned) { const o = play.objects.find((x) => x.name === n); expect(o, n).toBeDefined(); expect(o!.visible, n).toBe(false); }
    for (let i = 1; i <= DRIFT_CARS.length; i++) expect(play.objects.find((o) => o.name === `Car body ${i}`)?.kind).toBe('model');
    expect(p.assets.filter((a) => a.kind === 'model').length).toBeGreaterThanOrEqual(DRIFT_CARS.length);
  });
  it('compiles its scripts', () => { for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined(); });
});

describe('Drift Line in a game feed', () => {
  it('the preview card drives itself round the corners and ignores the player\'s finger', () => {
    const g = start();
    g.f.feed.mode = 'preview';
    for (let i = 0; i < 60 * 25 && !g.st.over; i++) { g.frame(); if (i % 40 === 0) g.hold(i % 80 === 0); }
    expect(g.st.dist).toBeGreaterThan(120);
    expect(g.st.turns).toBeGreaterThan(8);
  });

  it('in play, leaving the road ends the run on the Results screen; a finger the feed took lets go', () => {
    const g = start();
    g.f.feed.mode = 'play';
    g.hold(true);
    g.s.on('fingerUp', { x: 195, y: 500, finger: 1, fingers: 0, cancelled: true });
    expect(g.st.fingers).toBe(0);
    for (let i = 0; i < 60 * 20 && !g.st.over; i++) g.frame();
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const f = EXAMPLES.find((e) => e.id === 'driftline')!.make().settings.feed!;
    expect(f).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
  });
});
