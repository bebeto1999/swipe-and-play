/**
 * Wheel Rush: six tracks that never cross themselves and ramp up (longer, more traffic, night);
 * the race script, run headless, steers only through the on-screen wheel: a bot turning the wheel
 * with its thumb wins every track with a medal (gold for a clean line), a driver who never touches
 * the wheel runs out of time; the wheel follows a circular drag, springs back to the middle and
 * keeps a little momentum from a flick; traffic, cones, boosts, checkpoints and the ghost work.
 */
import { describe, expect, it } from 'vitest';
import { CAR, COUNTDOWN, ROAD_WIDTH, TRACKS, WHEEL_RACE_SOURCE, WHEEL_SCREEN, buildTrack, wheelRushProject, type Track } from '../src/examples/wheelrush';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SCREEN = { width: 390, height: 844 };
const CX = SCREEN.width * WHEEL_SCREEN.x, CY = SCREEN.height * WHEEL_SCREEN.y, R = 90;
const touch = (deg: number) => ({ x: CX + Math.cos((deg * Math.PI) / 180) * R, y: CY + Math.sin((deg * Math.PI) / 180) * R, world: [0, 0, 0] });

function start(levelNo: number, vars: Record<string, number | string | boolean> = {}, night?: boolean) {
  const f = fakeGame({ level: levelNo, progress: '{}', ghosts: '{}', ...vars }, SCREEN);
  for (const n of ['Kart', 'Wheel', 'Ghost']) f.named.set(n, new FakeActor(n));
  const T = TRACKS[levelNo - 1];
  const s = runScript(WHEEL_RACE_SOURCE, 'Wheel race', f, new FakeActor('Race'), { level: 0, night: night ?? !!T.night });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, T };
}

/**
 * A driver that only uses the wheel: it looks ahead along the road, picks the lane away from the
 * next car or cone, and turns its thumb round the wheel to the angle that points the kart there.
 */
function drive(levelNo: number, opts: { ghosts?: string; lazy?: boolean } = {}) {
  const g = start(levelNo, opts.ghosts ? { ghosts: opts.ghosts } : {});
  const { st, s, T } = g;
  let thumb = -90, down = false, maxLateral = 0;
  for (let i = 0; i < 60 * 120 && !st.over; i++) {
    g.frame();
    if (st.t < 0 || opts.lazy) continue;
    // The lane to aim for: dodge whatever is in the way in the next 45 m.
    let want = 0;
    const ahead = [...st.traffic.map((c: { s: number; lat: number }) => [c.s, c.lat]), ...st.cones.filter((c: { hit: boolean }) => !c.hit).map((c: { s: number; lat: number }) => [c.s, c.lat])]
      .filter(([cs]) => cs > st.s - 2 && cs < st.s + 45).sort((a, b) => a[0] - b[0]);
    if (ahead.length) {
      const clear = (lane: number) => Math.min(...ahead.map(([, cl]) => Math.abs(cl - lane)));
      want = [0, 1.3, -1.3, 2.6, -2.6, 3.4, -3.4].sort((a, b) => (clear(b) >= 3 ? 1 : 0) - (clear(a) >= 3 ? 1 : 0) || Math.abs(a) - Math.abs(b))[0];
      if (clear(want) < 3) want = [0, 1.3, -1.3, 2.6, -2.6, 3.4, -3.4].sort((a, b) => clear(b) - clear(a))[0];
    }
    const boost = st.boosts.find((b: { s: number; used?: boolean }) => !b.used && b.s > st.s && b.s < st.s + 25);
    if (boost && !ahead.some(([cs, cl]: number[]) => Math.abs(cl - boost.lat) < 3 && cs < boost.s + 8)) want = boost.lat;
    // Follow the road's own turn (feed forward) and steer back onto the wanted lane.
      const k = Math.min(T.hd.length - 2, Math.floor((st.s + st.v * 0.25) / T.step));
      const curve = (T.hd[k + 1] - T.hd[k]) / T.step;                  // radians per metre
      const yawRate = CAR.yawMax * Math.PI / 180 * Math.max(0.35, Math.min(1, st.v / 12));
      const roadH = T.hd[Math.min(T.hd.length - 1, Math.floor(st.s / T.step))];
      let err = roadH + Math.atan((want - st.lat) / 9) - st.h;
      while (err > Math.PI) err -= 2 * Math.PI; while (err < -Math.PI) err += 2 * Math.PI;
      const steer = (curve * st.v) / yawRate + err * 2.2;
      const wheel = Math.max(-200, Math.min(200, steer * 160));
    if (!down) { s.on('pointerDown', touch(thumb)); down = true; }
    // Turn the thumb towards the wanted wheel angle, at most 25 degrees a frame.
    const step = Math.max(-25, Math.min(25, wheel - st.wheel.angle));
    thumb += step;
    s.on('pointerMove', touch(thumb));
    maxLateral = Math.max(maxLateral, Math.abs(st.lat));
  }
  return { ...g, maxLateral };
}

describe('Wheel Rush tracks', () => {
  it('has six tracks that get longer and busier, the last two at night', () => {
    expect(TRACKS.length).toBeGreaterThanOrEqual(5);
    expect(TRACKS[TRACKS.length - 1].len).toBeGreaterThan(TRACKS[0].len * 1.3);
    expect(TRACKS[0].traffic.length).toBe(0);
    expect(TRACKS[TRACKS.length - 1].traffic.length).toBeGreaterThanOrEqual(8);
    expect(TRACKS.filter((t) => t.night).length).toBeGreaterThanOrEqual(1);
    for (const t of TRACKS) expect(t.gold).toBeLessThan(t.silver);
  });

  for (const T of TRACKS) {
    it(`${T.name}: the road never runs over itself, and everything on it is on the road`, () => {
      for (let i = 0; i < T.pts.length; i++) for (let j = i + 12; j < T.pts.length; j++) {
        const d = Math.hypot(T.pts[i][0] - T.pts[j][0], T.pts[i][1] - T.pts[j][1]);
        expect(d, `${T.name}: ${i * T.step} m and ${j * T.step} m are ${d.toFixed(1)} m apart`).toBeGreaterThan(ROAD_WIDTH + 24);
      }
      for (const [s, lat] of [...T.cones, ...T.boosts]) { expect(s).toBeLessThan(T.len - 10); expect(Math.abs(lat)).toBeLessThan(ROAD_WIDTH / 2); }
      for (const [s, lat, u] of T.traffic) { expect(s).toBeLessThan(T.len); expect(Math.abs(lat)).toBeLessThan(ROAD_WIDTH / 2); expect(u).toBeLessThan(CAR.vmax * 0.7); }
      // The tightest bend can be taken at full speed with the wheel turned (yaw rate limit).
      for (const [len, turn] of T.segs) expect(Math.abs(turn) * Math.PI / 180 / (len / CAR.vmax)).toBeLessThan(CAR.yawMax * Math.PI / 180 * 0.95);
    });
  }

  it('builds a centre line every 4 m with checkpoints spread along it', () => {
    const t = buildTrack({ ...TRACKS[0], segs: [[40, 0], [40, 90]] });
    expect(t.pts.length).toBe(21);
    expect(t.hd[t.hd.length - 1]).toBeCloseTo(Math.PI / 2 - Math.PI / 2 / 20, 3);
    expect(t.cps).toEqual([27, 53]);
  });
});

describe('Wheel race script, headless', () => {
  const times: Record<string, number> = {};
  for (let n = 1; n <= TRACKS.length; n++) {
    it(`a driver using only the wheel finishes track ${n} (${TRACKS[n - 1].name}) with a medal`, () => {
      const { f, st, T, maxLateral } = drive(n);
      times[T.name] = st.t;
      expect(st.over).toBe(true);
      expect(f.vars.get('won'), `${T.name}: ${Math.round(st.s)} of ${T.len} m, ${st.crashes} crashes`).toBe(true);
      expect(st.crashes, `crashes at ${st.crashAt.join(', ')} m`).toBe(0);
      expect(maxLateral).toBeLessThan(ROAD_WIDTH / 2 + CAR.rail);
      expect(st.cp).toBe(T.cps.length);
      const progress = JSON.parse(String(f.vars.get('progress')));
      expect(progress.s[n - 1]).toBe(3);   // a clean line is gold
      // A ghost of the run is saved.
      const ghosts = JSON.parse(String(f.vars.get('ghosts')));
      expect(String(ghosts[String(n)]).split(',').length).toBeGreaterThan(st.t * 10 * 3 - 9);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
      // Gold asks for a near-clean line: the bot is inside it, but not by much.
      expect(T.gold - st.t).toBeLessThan(5);
    });
  }

  it('a driver who never turns the wheel runs out of time', () => {
    const { f, st } = drive(2, { lazy: true });
    expect(st.over).toBe(true);
    expect(f.vars.get('won')).toBe(false);
    expect(f.vars.get('resultTitle')).toBe('Time up!');
  });

  it('the wheel follows a circular drag, springs back when let go and keeps momentum from a flick', () => {
    const { st, s, frame } = start(1);
    for (let i = 0; i < 60 * (COUNTDOWN + 2); i++) frame();
    s.on('pointerDown', touch(-90));
    for (let a = -90; a <= 0; a += 10) s.on('pointerMove', touch(a));
    expect(st.wheel.angle).toBeCloseTo(90, 5);
    const h0 = st.h;
    for (let i = 0; i < 30; i++) frame();
    expect(st.h).toBeGreaterThan(h0 + 0.3);                 // steering right
    // Round past the bottom and on: the angle keeps adding up (no jump at ±180).
    for (let a = 10; a <= 160; a += 10) s.on('pointerMove', touch(a));
    expect(st.wheel.angle).toBe(CAR.wheelMax);
    s.on('pointerUp', touch(160));
    for (let i = 0; i < 90; i++) frame();
    expect(Math.abs(st.wheel.angle)).toBeLessThan(5);       // back in the middle
    // Flick: a fast turn left, then let go: it keeps going a little past where the thumb stopped.
    const g = start(1);
    for (let i = 0; i < 60 * (COUNTDOWN + 0.5); i++) g.frame();
    g.s.on('pointerDown', touch(-90));
    for (let a = -90, k = 0; k < 6; k++, a -= 12) { g.s.on('pointerMove', touch(a - 12)); g.f.advance(1 / 60); }
    const at = g.st.wheel.angle;
    g.s.on('pointerUp', touch(-162));
    g.frame(); g.frame();
    expect(at).toBeCloseTo(-72, 5);
    expect(g.st.wheel.angle).toBeLessThan(at);               // carried on turning left
    // Touches high up on the screen are not the wheel.
    const h = start(1);
    h.s.on('pointerDown', { x: 195, y: 100 });
    expect(h.st.wheel.held).toBe(false);
  });

  it('traffic and cones knock speed off, boosts and checkpoints help', () => {
    const { st, frame, T } = start(3);
    for (let i = 0; i < 60 * (COUNTDOWN + 4); i++) frame();
    const v = st.v;
    // Put the first car right on top of the kart.
    st.traffic[0].s = st.s + 1; st.traffic[0].lat = st.lat;
    frame();
    expect(st.crashes).toBe(1);
    expect(st.v).toBeLessThan(v * 0.6);
    // A cone in the way.
    const g = start(2);
    for (let i = 0; i < 60 * (COUNTDOWN + 3); i++) g.frame();
    g.st.cones[0].s = g.st.s + 0.5; g.st.cones[0].lat = g.st.lat;
    const v2 = g.st.v; g.frame();
    expect(g.st.cones[0].hit).toBe(true);
    expect(g.st.v).toBeLessThan(v2);
    // A boost pad.
    g.st.boosts[1].s = g.st.s + 0.5; g.st.boosts[1].lat = g.st.lat;
    g.frame();
    expect(g.st.boostT).toBeGreaterThan(1);
    for (let i = 0; i < 40; i++) g.frame();
    expect(g.st.v).toBeGreaterThan(CAR.vmax);
    void T;
  });

  it('plays the ghost of the best run back, and a night track moves to the night scene', () => {
    const first = drive(1);
    const ghosts = String(first.f.vars.get('ghosts'));
    const again = start(1, { ghosts });
    expect(again.st.ghost.length).toBeGreaterThan(30);
    for (let i = 0; i < 60 * (COUNTDOWN + 2); i++) again.frame();
    const ghost = again.f.named.get('Ghost')!;
    expect(ghost.visible).toBe(true);
    expect(Math.hypot(ghost.x - again.st.x, ghost.z - again.st.z)).toBeLessThan(15);
    const night = TRACKS.findIndex((t) => t.night) + 1;
    const wrong = start(night, {}, false);
    expect(wrong.f.scene.go).toBe('Night race');
  });
});

describe('Wheel Rush project', () => {
  const p = wheelRushProject();

  it('is a listed 3D racing game with a menu, track select, a day and a night race, in the sport theme', () => {
    const ex = EXAMPLES.find((e) => e.id === 'wheelrush');
    expect(ex?.category).toEqual(['game']);
    expect(ex?.genre).toBe('Racing');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Race', 'Night race']);
    expect(p.scenes.find((s) => s.name === 'Levels')!.mode).toBe('2d');
    expect(p.scenes.find((s) => s.name === 'Night race')!.look).toBe('night');
    expect(p.settings.ui?.theme).toBe('sport');
  });

  it('has the kart, wheel, ghost and every template the script spawns, in both race scenes', () => {
    const names = [...WHEEL_RACE_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]);
    const dynamic = ['Kerb red', 'Kerb white', 'Edge line', 'Car red', 'Car blue', 'Car white', 'Car yellow', 'Start line', 'Checkpoint', 'Finish line'];
    for (const sc of p.scenes.filter((s) => s.name.includes('race') || s.name === 'Race')) {
      for (const n of new Set([...names, ...dynamic])) {
        const o = sc.objects.find((x) => x.name === n);
        expect(o, `${sc.name}: ${n}`).toBeDefined();
        expect(o!.visible, `${sc.name}: ${n} is a hidden template`).toBe(false);
      }
      for (const n of ['Kart', 'Wheel', 'Ghost', 'Race']) expect(sc.objects.some((o) => o.name === n), n).toBe(true);
      expect(sc.rules.some((r) => r.when[0].params.name === 'ghosts')).toBe(true);
    }
    expect(p.variables.find((v) => v.name === 'ghosts')?.saved).toBe(true);
  });

  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });

  void ({} as Track);
});

describe('Wheel Rush in a game feed', () => {
  it('the preview card races by itself: its own driver finishes Harbour Rush through the traffic, and touches do nothing', () => {
    const g = start(3);
    g.f.feed.mode = 'preview';
    const { st, s } = g;
    for (let i = 0; i < 60 * 90 && !st.over; i++) {
      g.frame();
      if (i === 60 * 5) {
        const a = st.wheel.angle;
        s.on('pointerDown', { x: 100, y: 700, world: [0, 0, 0] });
        s.on('pointerMove', { x: 300, y: 700, world: [0, 0, 0] });
        s.on('pointerUp', { x: 300, y: 700, world: [0, 0, 0] });
        expect(st.wheel.angle).toBe(a);
      }
    }
    expect(st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(st.crashes).toBeLessThanOrEqual(1);
    expect(st.t).toBeGreaterThan(20);
  });

  it('in a feed the thumb drags sideways to turn the wheel; a touch the feed took lets go without a flick', () => {
    const g = start(1);
    g.f.feed.mode = 'play';
    const { st, s } = g;
    for (let i = 0; i < 60 * (COUNTDOWN + 1); i++) g.frame();
    s.on('pointerDown', { x: 195, y: 600, world: [0, 0, 0] });
    for (let x = 195; x <= 273; x += 13) s.on('pointerMove', { x, y: 600, world: [0, 0, 0] });
    expect(st.wheel.angle).toBeCloseTo(80, 0);           // a fifth of the width: half lock, to the right
    s.on('pointerUp', { x: 273, y: 560, world: [0, 0, 0], cancelled: true });
    expect(st.wheel.held).toBe(false);
    expect(st.wheel.vel).toBe(0);
    for (let i = 0; i < 60; i++) g.frame();
    expect(Math.abs(st.wheel.angle)).toBeLessThan(1);  // and it springs back
  });

  it('a won track ends on the results with the whole track driven (the feed adds the tracks up) and a next one', () => {
    const g = start(1);
    g.f.feed.mode = 'play';
    // Put the kart just short of the finish and let it roll over the line.
    for (let i = 0; i < 60 * (COUNTDOWN + 0.5); i++) g.frame();
    g.st.s = g.T.len - 3.5; const p = g.st.core.place(g.st.s, 0); g.st.x = p.x; g.st.z = p.z; g.st.h = p.h; g.st.i = Math.floor(g.st.s / g.T.step);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('progressPct')).toBe(100);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: straight into track 1, the tracks chain, its own demo', () => {
    const p = EXAMPLES.find((e) => e.id === 'wheelrush')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Race', set: { level: 1 } }, preview: { scene: 'Race', autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'progressPct',
    });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.scenes.some((s) => s.name === 'Race')).toBe(true);
  });
});
