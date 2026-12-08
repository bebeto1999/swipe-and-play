/**
 * Drive Over: twelve courses built from pieces, each one driven to the finish by a bot that only
 * presses the two pedals (and waits for ferries and lifts like a player would); a player who never
 * touches the pedals goes nowhere; landing on the roof or falling into a pit ends the run; the clock,
 * stars and saved progress work; the project is complete.
 */
import { describe, expect, it } from 'vitest';
import { BUGGY, DRIVE_LEVELS, DRIVE_SOURCE, driveOverProject } from '../src/examples/racing/driveover';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { createWorld2D } from '../src/runtime/vehicle2d';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SCREEN = { width: 390, height: 844 };
const GAS = { x: 330, y: 760, finger: 1 }, BRAKE = { x: 60, y: 760, finger: 2 };

function start(levelNo: number, vars: Record<string, number | string | boolean> = {}, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress: '{}', ...vars }, SCREEN);
  f.feed.mode = feed;
  (f.game as Record<string, unknown>).world2d = createWorld2D;
  for (const n of ['Car', 'Wheel back', 'Wheel front', 'Brake pedal', 'Gas pedal', 'Sky', 'Far hills', 'Near hills', 'Clouds']) f.named.set(n, new FakeActor(n));
  const s = runScript(DRIVE_SOURCE, 'Drive Over', f, new FakeActor('Course'), { level: 0 });
  s.start();
  let pedal: 'gas' | 'brake' | null = null;
  const press = (want: 'gas' | 'brake' | null) => {
    if (want === pedal) return;
    if (pedal) s.on('fingerUp', { ...(pedal === 'gas' ? GAS : BRAKE), fingers: 0 });
    if (want) s.on('fingerDown', { ...(want === 'gas' ? GAS : BRAKE), fingers: 1 });
    pedal = want;
  };
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, press };
}

type Part = { kind: string; body?: { x: number; y: number; angle: number }; bodies?: unknown[]; x0: number; x1: number; pit0: number; pit1: number; w: number; y0: number; y1: number; x: number; gy: number; gy1: number; period: number };

/**
 * A driver with two pedals: full gas by default; slows for seesaws; waits at the edge for a ferry or a
 * lift, rides it standing still and drives off at the far end; in the air it dips or lifts the nose
 * towards level.
 */
function drive(levelNo: number, opts: { idle?: boolean; maxSeconds?: number; feed?: 'play' } = {}) {
  const g = start(levelNo, {}, opts.feed ?? null);
  const { st } = g;
  const C = st.C;
  let maxAir = 0;
  const homeSince = new Map<unknown, number>();
  for (let i = 0; i < 60 * (opts.maxSeconds ?? 120) && !st.over; i++) {
    g.frame();
    if (opts.idle) continue;
    const car = st.car;
    const x = car.x;
    const ang = ((car.angle + 180) % 360 + 360) % 360 - 180;
    let want: 'gas' | 'brake' | null = 'gas';
    const air = !car.grounded && !car.bodyTouch;
    maxAir = Math.max(maxAir, car.airTime);
    // The next contraption ahead (or the one we are on).
    const parts = (C.parts as Part[]).filter((p) => (p.pit1 ?? (p.x + 99)) > x - 3);
    const p = parts.find((q) => q.kind !== 'loop' && q.pit0 !== undefined && x < q.pit1 + 1.5);
    if (air) {
      // Keep the nose near level: gas lifts it, brake drops it.
      want = ang > 12 ? 'brake' : ang < -12 ? 'gas' : null;
    } else if (p && p.kind === 'seesaw' && x > p.pit0 - 6) {
      want = car.speed < 3.2 ? 'gas' : null;
    } else if (p && (p.kind === 'mover' || p.kind === 'lift')) {
      const lift = p.kind === 'lift';
      const body = p.body as unknown as { x: number; y: number; vx: number };
      const home = lift ? Math.abs(body.y - p.y0) < 0.08 : Math.abs(body.x - p.x0) < 0.12;
      const away = lift ? Math.abs(body.y - p.y1) < 0.08 : Math.abs(body.x - p.x1) < 0.12;
      const onIt = x > p.pit0 + 0.5 && x < p.pit1 - 0.2;
      let target: number;
      const d = p.pit0 - 1.7 - x;
      // Committed once the front wheel is over the edge; otherwise come in on time or stop short.
      const vStop = Math.sqrt(2 * 2.5 * Math.max(0, d));
      if (!home) homeSince.delete(p); else if (!homeSince.has(p)) homeSince.set(p, i);
      const fresh = home && i - (homeSince.get(p) ?? 0) < 30;
      // Come up to the edge and stop; go on as soon as it has just arrived; once the front wheel is on, keep going.
      if (!onIt) target = x + 1.5 > p.pit0 + 0.6 ? 3.5 : fresh && d < 1.5 ? 3.5 : d > 0 ? Math.min(7, vStop) : -1;
      else {
        const centre = body.x;
        target = away ? 6 : body.vx + Math.max(-1.5, Math.min(1.5, (centre - x) * 1.2));
      }
      want = car.speed < target - 0.25 ? 'gas' : car.speed > target + 0.4 ? 'brake' : null;
    } else if (ang > 32 && !(C.parts as Array<{ kind: string; cx: number; r: number }>).some((q) => q.kind === 'loop' && Math.abs(x - q.cx) < q.r + 3)) want = null;          // ease off when the nose is coming up a lot
    g.press(want);
  }
  return { ...g, maxAir };
}

describe('Drive Over courses', () => {
  it('has at least twelve levels that use every contraption, with sane medal times', () => {
    expect(DRIVE_LEVELS.length).toBeGreaterThanOrEqual(12);
    const kinds = new Set(DRIVE_LEVELS.flatMap((l) => l.pieces.map((p) => p[0])));
    for (const k of ['seesaw', 'mover', 'lift', 'bridge', 'loop', 'ramp', 'gap', 'step', 'hills', 'slope']) expect(kinds.has(k), k).toBe(true);
    for (const l of DRIVE_LEVELS) { expect(l.gold).toBeLessThan(l.silver); expect(l.pieces.some((p) => p[0] === 'finish')).toBe(true); }
    expect(new Set(DRIVE_LEVELS.map((l) => l.name)).size).toBe(DRIVE_LEVELS.length);
  });

  for (let n = 1; n <= DRIVE_LEVELS.length; n++) {
    it(`a two-pedal driver finishes level ${n} (${DRIVE_LEVELS[n - 1].name})`, () => {
      const { st, f } = drive(n);
      expect(st.over).toBe(true);
      expect(f.vars.get('won'), `${DRIVE_LEVELS[n - 1].name}: stopped at x ${st.car.x.toFixed(1)} of ${st.C.finish} (${f.vars.get('resultTitle')})`).toBe(true);
      const progress = JSON.parse(String(f.vars.get('progress')));
      expect(progress.s[n - 1]).toBeGreaterThanOrEqual(2);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
    });
  }

  it('a player who never presses a pedal goes nowhere', () => {
    const { st, f } = drive(1, { idle: true, maxSeconds: 20 });
    expect(st.over).toBe(false);
    expect(st.car.x).toBeLessThan(st.C.start[0] + 1);
    expect(f.vars.get('won')).toBe(false);
  });
});

describe('Drive Over rules, headless', () => {
  it('the brake pedal reverses, the gas drives, and in the air they tilt the buggy', () => {
    const g = start(1);
    g.press('gas');
    for (let i = 0; i < 120; i++) g.frame();
    expect(g.st.car.speed).toBeGreaterThan(5);
    g.press('brake');
    for (let i = 0; i < 150; i++) g.frame();
    expect(g.st.car.speed).toBeLessThan(0);
    // Lift it into the air: gas spins it nose-up (counter-clockwise), brake nose-down.
    g.st.car.reset(g.st.car.x, 12, 0);
    g.press('gas');
    for (let i = 0; i < 20; i++) g.frame();
    expect(g.st.car.spinRate).toBeGreaterThan(50);
    g.press('brake');
    for (let i = 0; i < 30; i++) g.frame();
    expect(g.st.car.spinRate).toBeLessThan(-50);
  });

  it('landing on the roof ends the run; so does falling into a pit', () => {
    const g = start(1);
    for (let i = 0; i < 30; i++) g.frame();
    g.st.car.reset(g.st.car.x, 3, 180);
    for (let i = 0; i < 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Flipped!');
    expect(g.f.vars.get('won')).toBe(false);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    const h = start(2);
    h.st.car.reset(h.st.C.finish - 30, h.st.C.killY + 3, 0);
    for (let i = 0; i < 60 && !h.st.over; i++) h.frame();
    expect(h.f.vars.get('resultTitle')).toBe('Fell!');
  });

  it('stars follow the clock and progress only goes up', () => {
    const slow = start(1);
    slow.st.clock = DRIVE_LEVELS[0].silver + 5;
    slow.st.car.reset(slow.st.C.finish + 1, 1.2, 0);
    for (let i = 0; i < 30 && !slow.st.over; i++) slow.frame();
    expect(JSON.parse(String(slow.f.vars.get('progress'))).s[0]).toBe(1);
    expect(slow.f.vars.get('canNext')).toBe(true);
    const fast = start(1, { progress: String(slow.f.vars.get('progress')) });
    fast.st.car.reset(fast.st.C.finish + 1, 1.2, 0);
    for (let i = 0; i < 30 && !fast.st.over; i++) fast.frame();
    expect(JSON.parse(String(fast.f.vars.get('progress'))).s[0]).toBe(3);
    expect(fast.f.vars.get('resultStars')).toBe('★★★');
  });

  it('a crumbling bridge drops planks under a buggy that stops on it', () => {
    const n = DRIVE_LEVELS.findIndex((l) => l.pieces.some((p) => p[0] === 'bridge')) + 1;
    const g = start(n);
    const bridge = g.st.C.parts.find((p: Part) => p.kind === 'bridge');
    g.st.car.reset(bridge.pit0 + 3, bridge.gy + 1.2, 0);
    for (let i = 0; i < 120; i++) g.frame();
    expect(bridge.bodies.some((b: { broken: boolean }) => b.broken)).toBe(true);
  });
});

describe('Drive Over project', () => {
  const p = driveOverProject();
  it('is a listed 2D racing game with a menu, a level select and the play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'driveover');
    expect(ex?.section).toBe('racing');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
  });
  it('has the buggy, pedals and every template the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...DRIVE_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    for (const n of ['Bush', 'Rock']) spawned.add(n);
    for (const n of spawned) { const o = play.objects.find((x) => x.name === n); expect(o, n).toBeDefined(); expect(o!.visible, n).toBe(false); }
    for (const n of ['Car', 'Wheel back', 'Wheel front', 'Brake pedal', 'Gas pedal', 'Sky', 'Far hills', 'Near hills', 'Clouds', 'Course']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(BUGGY.wheels.length).toBe(2);
  });
  it('compiles its scripts', () => { for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined(); });
});

describe('Drive Over in a game feed', () => {
  it('the preview card drives itself: Big Air from the start to the flag (ramp, gap, loop, hills), and touches do nothing', () => {
    const g = start(11);
    g.f.feed.mode = 'preview';
    let i = 0;
    for (; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      if (i === 60) { g.s.on('fingerDown', { ...BRAKE, fingers: 1 }); expect(g.st.fingers).toEqual({ demo: 'gas' }); }
    }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(i / 60).toBeGreaterThan(8);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a won course counts in full for the feed\'s score (the run adds the courses up) and goes on to the next', () => {
    const g = drive(9, { feed: 'play' });
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('progressPct')).toBe(100);
    expect(g.f.vars.get('canNext')).toBe(true);
  });

  it('the gallery example carries its feed setup: straight into course 1, the courses chain, its own demo', () => {
    const p = EXAMPLES.find((e) => e.id === 'driveover')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 11 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'progressPct',
    });
    expect(p.settings.feed!.verticalInput).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
