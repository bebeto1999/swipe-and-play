/**
 * Tunnel Glide: the project is a valid 3D game with a title, a level grid and the flight; every
 * tunnel's course (built by the same core the script runs) can be flown by a bot that steers no
 * faster than a finger, with no crash and 90% of the gates (three stars), while a glider that stays
 * in the middle crashes out; and the flight script plays headless against a stand-in engine.
 */
import { describe, expect, it } from 'vitest';
import { TUNNEL_CORE, TUNNEL_FLIGHT_SOURCE, TUNNEL_NAMES, TUNNEL_PALETTES, tunnelGlideProject } from '../src/examples/tunnelglide';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

interface Ob { type: string; s: number; x?: number; y?: number; spin?: number }
interface Spec { name: string; length: number; v0: number; v1: number; palette: string[]; hazard: string; seed: number }
interface Core {
  LEVELS: Spec[]; ENDLESS: Spec; FLY_R: number; GLIDER_R: number; GATE_R: number;
  makeCourse(spec: Spec): Ob[]; courseMaker(spec: Spec, seed: number): { list: Ob[]; more(upTo: number): Ob[] };
  blockedAt(o: Ob, x: number, y: number, t: number, r: number): boolean; speedAt(spec: Spec, s: number): number;
  starsFor(g: number, total: number, crashes: number): number;
}
const core = new Function(`${TUNNEL_CORE}; return { LEVELS, ENDLESS, FLY_R, GLIDER_R, GATE_R, makeCourse, courseMaker, blockedAt, speedAt, starsFor };`)() as Core;

// ---------- a bot that flies the course with the script's rules ----------

const DT = 1 / 60;
/** Points across the tube the bot considers: a fine set for where to go, a coarse one for "what comes after". */
function polar(rings: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let ri = 0; ri <= rings; ri++) {
    const rad = (core.FLY_R * ri) / rings, n = ri === 0 ? 1 : ri * 8;
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + ri * 0.2; out.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
  }
  return out;
}
const SPOTS = polar(9), COARSE = polar(4);

type Policy = (st: { s: number; t: number; v: number; px: number; py: number }, course: Ob[], next: number) => [number, number];

/** The bot: aims for the next gate when it can still make the obstacle after it, else for the clear spot of the next obstacle that is closest (and leaves the one after reachable). */
function botPolicy(steer: number): Policy {
  let memo: { o: Ob | null; at: [number, number]; age: number } = { o: null, at: [0, 0], age: 0 };
  const clearNear = (o: Ob, t: number, from: [number, number], margin: number, after?: { o: Ob; t: number }) => {
    const later = after ? COARSE.filter((q) => !core.blockedAt(after.o, q[0], q[1], after.t, core.GLIDER_R + margin)) : [];
    let best: [number, number] | null = null, cost = Infinity;
    for (const p of SPOTS) {
      // A spot clear a moment before and after too (spinning things), so small timing errors are forgiven.
      if (core.blockedAt(o, p[0], p[1], t, core.GLIDER_R + margin) || (o.spin && (core.blockedAt(o, p[0], p[1], t - 0.1, core.GLIDER_R + margin) || core.blockedAt(o, p[0], p[1], t + 0.1, core.GLIDER_R + margin)))) continue;
      let c = Math.hypot(p[0] - from[0], p[1] - from[1]);
      if (later.length) { let m = Infinity; for (const q of later) m = Math.min(m, Math.hypot(q[0] - p[0], q[1] - p[1])); c += 0.6 * m; }
      if (c < cost) { cost = c; best = p; }
    }
    return best;
  };
  return (st, course, next) => {
    const ahead = course.slice(next, next + 4).filter((o) => o.s > st.s);
    const obs = ahead.filter((o) => o.type !== 'gate');
    const tOf = (o: Ob) => st.t + (o.s - st.s) / Math.max(1, st.v);
    const cur: [number, number] = [st.px, st.py];
    const first = ahead[0];
    if (!first) return cur;
    if (first.type === 'gate') {
      const g: [number, number] = [first.x!, first.y!];
      const o = obs[0];
      if (!o) return g;
      // Can it still reach a clear spot of the next obstacle after the gate?
      const spot = clearNear(o, tOf(o), g, 0.12);
      const time = (o.s - first.s) / st.v;
      if (spot && Math.hypot(spot[0] - g[0], spot[1] - g[1]) / steer < time * 0.85) return g;
    }
    const o = obs[0];
    if (!o) return cur;
    if (memo.o !== o || (o.spin && ++memo.age > 5)) memo = { o, age: 0, at: clearNear(o, tOf(o), cur, 0.15, obs[1] ? { o: obs[1], t: tOf(obs[1]) } : undefined) ?? cur };
    return memo.at;
  };
}

function fly(spec: Spec, course: Ob[], policy: Policy, steer = 10, maxSeconds = 200) {
  const st = { s: 0, t: 0, v: spec.v0, px: 0, py: -0.6 };
  let next = 0, crashes = 0, gates = 0, gatesTotal = 0, inv = 0, slow = 0;
  for (let f = 0; f < maxSeconds / DT && st.s < spec.length; f++) {
    let want = core.speedAt(spec, st.s);
    if (slow > 0) { slow -= DT; want *= 0.55; }
    st.v += (want - st.v) * Math.min(1, DT * 3);
    const s0 = st.s;
    st.s += st.v * DT; st.t += DT;
    if (inv > 0) inv -= DT;
    const [tx, ty] = policy(st, course, next);
    const k = Math.min(1, DT * 14);
    let mx = (tx - st.px) * k, my = (ty - st.py) * k;
    const m = Math.hypot(mx, my), lim = steer * DT;
    if (m > lim) { mx *= lim / m; my *= lim / m; }
    st.px += mx; st.py += my;
    const r = Math.hypot(st.px, st.py);
    if (r > core.FLY_R) { st.px *= core.FLY_R / r; st.py *= core.FLY_R / r; }
    while (next < course.length && course[next].s <= st.s) {
      const o = course[next++];
      if (o.s <= s0 - 0.001) continue;
      if (o.type === 'gate') { gatesTotal++; if (Math.hypot(st.px - o.x!, st.py - o.y!) < core.GATE_R) gates++; continue; }
      if (inv > 0) continue;
      if (core.blockedAt(o, st.px, st.py, st.t, core.GLIDER_R)) { crashes++; inv = 1.3; slow = 0.8; if (crashes >= 3) return { finished: false, crashes, gates, gatesTotal, s: st.s }; }
    }
  }
  return { finished: st.s >= spec.length, crashes, gates, gatesTotal, s: st.s };
}

describe('Tunnel Glide courses', () => {
  it('has six tunnels that get longer and faster, each with its own palette', () => {
    expect(core.LEVELS.map((l) => l.name)).toEqual(TUNNEL_NAMES);
    expect(core.LEVELS.map((l) => l.palette)).toEqual(TUNNEL_PALETTES.slice(0, 6));
    expect(core.ENDLESS.palette).toEqual(TUNNEL_PALETTES[6]);
    for (let i = 1; i < core.LEVELS.length; i++) {
      expect(core.LEVELS[i].length).toBeGreaterThan(core.LEVELS[i - 1].length);
      expect(core.LEVELS[i].v1).toBeGreaterThan(core.LEVELS[i - 1].v1);
    }
    for (const l of core.LEVELS) {
      const secs = l.length / ((l.v0 + l.v1) / 2);
      expect(secs, l.name).toBeGreaterThan(30);
      expect(secs, l.name).toBeLessThan(55);
    }
  });

  it('builds the same course every time, with gates and a mix of obstacles', () => {
    for (const l of core.LEVELS) {
      const a = core.makeCourse(l), b = core.makeCourse(l);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(a.filter((o) => o.type === 'gate').length).toBeGreaterThan(10);
      expect(new Set(a.filter((o) => o.type !== 'gate').map((o) => o.type)).size).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < a.length; i++) expect(a[i].s).toBeGreaterThanOrEqual(a[i - 1].s);
    }
  });

  it.each(core.LEVELS.map((l, i) => [i + 1, l] as const))('tunnel %i can be flown for three stars by a bot steering at finger speed', (_n, l) => {
    const r = fly(l, core.makeCourse(l), botPolicy(10));
    expect(r.finished, `${l.name}: out at ${Math.round(r.s)} m`).toBe(true);
    expect(r.crashes, `${l.name}: ${r.crashes} crashes`).toBe(0);
    expect(r.gates / r.gatesTotal, `${l.name}: ${r.gates}/${r.gatesTotal} gates`).toBeGreaterThanOrEqual(0.9);
    expect(core.starsFor(r.gates, r.gatesTotal, r.crashes)).toBe(3);
  });

  it.each(core.LEVELS.map((l, i) => [i + 1, l] as const))('tunnel %i is lost by a glider that sits still in the middle', (_n, l) => {
    const r = fly(l, core.makeCourse(l), (st) => [0, -0.6]);
    expect(r.finished, l.name).toBe(false);
    expect(r.crashes).toBe(3);
  });

  it('keeps the endless run going: the course grows ahead and the bot gets far', () => {
    const c = core.courseMaker(core.ENDLESS, 1234);
    c.more(3000);
    expect(c.list.length).toBeGreaterThan(100);
    const spec = { ...core.ENDLESS, length: 2500 };
    const r = fly(spec, c.list, botPolicy(10));
    expect(r.s).toBeGreaterThan(1000);
  });

  it('gives stars for finishing, 60% of gates, and 90% without a crash', () => {
    expect(core.starsFor(0, 20, 2)).toBe(1);
    expect(core.starsFor(12, 20, 1)).toBe(2);
    expect(core.starsFor(19, 20, 1)).toBe(2);
    expect(core.starsFor(18, 20, 0)).toBe(3);
  });
});

// ---------- the project ----------

describe('Tunnel Glide project', () => {
  const p = tunnelGlideProject();

  it('is listed in the gallery as a 3D game', async () => {
    const { EXAMPLES } = await import('../src/examples');
    expect(EXAMPLES.find((e) => e.id === 'tunnelglide')).toMatchObject({ mode: '3d', category: ['game'], genre: 'Flying' });
  });

  it('is a 3D game with a title, a level grid and the flight, a neon UI theme and bloom', () => {
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Flight']);
    expect(p.settings.ui?.theme).toBe('neon');
    const flight = p.scenes.find((s) => s.name === 'Flight')!;
    expect(flight.post?.enabled && flight.post.bloom > 0.5).toBe(true);
    expect(flight.lookOverrides?.fog).toBe(true);
    expect(p.scenes.find((s) => s.name === 'Levels')!.mode).toBe('2d');
  });

  it('has a ring template for every palette colour and hidden obstacle templates', () => {
    const flight = p.scenes.find((s) => s.name === 'Flight')!;
    for (const c of new Set(TUNNEL_PALETTES.flat())) {
      const r = flight.objects.find((o) => o.name === `Ring ${c}`);
      expect(r, c).toBeDefined();
      // Batched: hundreds of ring bars draw in a few calls (works under the look's fog).
      expect(r!.render?.batch).toBe(true);
      expect(r!.visible).toBe(false);
    }
    for (const n of ['Slab', 'Edge', 'Blade', 'Hub', 'Orb', 'Gate bit']) expect(flight.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    const tips = flight.objects.filter((o) => o.behaviours.some((b) => b.ref === 'trail'));
    expect(tips.length).toBe(2);
    expect(flight.objects.some((o) => o.behaviours.some((b) => b.ref === 'particles'))).toBe(true);
  });

  it('has a grid of six level tiles with stars and locks, and saves progress with a rule', () => {
    const lv = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= 6; i++) {
      expect(lv.objects.find((o) => o.name === `Tile ${i}`)).toBeDefined();
      for (let k = 1; k <= 3; k++) expect(lv.objects.find((o) => o.name === `Tile ${i} star ${k}`)).toBeDefined();
      expect(lv.objects.find((o) => o.name === `Tile ${i} lock`)?.visible).toBe(false);
    }
    expect(p.variables.find((v) => v.name === 'medals')?.saved).toBe(true);
    expect(p.variables.find((v) => v.name === 'bestEndless')?.saved).toBe(true);
    const flight = p.scenes.find((s) => s.name === 'Flight')!;
    expect(flight.rules.find((r) => r.name === 'Save progress')!.when[0]).toMatchObject({ type: 'varChanged', params: { name: 'saveTick' } });
  });

  it('has pause and results overlays with next, retry and levels', () => {
    const results = p.screens.find((s) => s.name === 'Results')!;
    expect(results.elements.filter((e) => e.type === 'button').map((e) => e.text)).toEqual(['Next level', 'Try again', 'Replay', 'Levels']);
    expect(p.screens.find((s) => s.name === 'Pause')!.pausesGame).toBe(true);
  });
});

// ---------- the flight script, headless ----------

class FakeActor {
  dead = false; visible = true; pos: Vec3; rot: Vec3 = [0, 0, 0]; scl: Vec3 = [1, 1, 1]; color = ''; tags: string[];
  entity = { camera: { fov: 70 } };
  constructor(public name: string, at: Vec3 = [0, 0, 0], tags: string[] = []) { this.pos = [...at] as Vec3; this.tags = tags; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  faceTowards() { /* the camera */ }
  rotateLocal() { /* the camera roll */ }
  setColor(c: string) { this.color = c; }
  flash() { /* hit */ }
  show() { this.visible = true; } hide() { this.visible = false; }
  destroy() { this.dead = true; }
}

function harness(level: number, objects: SceneObject[], demo = false, feedMode: 'play' | 'preview' | null = null) {
  const vars = new Map<string, number | string | boolean>([['level', level], ['medals', '3200'], ['saveTick', 0], ['bestEndless', 0]]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const screens: string[] = [];
  const texts: string[] = [];
  const camera = new FakeActor('Camera');
  const game = {
    camera, screen: { width: 390, height: 844 },
    get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    spawn: (name: string, at?: Vec3) => { const tpl = objects.find((o) => o.name === name); if (!tpl) return null; const a = new FakeActor(`${name} ${spawned.length}`, at, tpl.tags); spawned.push(a); return a; },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    random: (a = 0, b = 1) => (a + b) / 2, pick: <T>(l: T[]) => l[0],
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ },
    postPulse() { /* glow */ }, slowMotion() { /* slow */ },
    popText: (t: string) => { texts.push(String(t)); },
    showScreen: (n: string) => { screens.push(n); },
    feed: { mode: feedMode, score() { /* quiet */ }, level() { /* quiet */ }, over() { /* quiet */ }, event() { /* quiet */ } },
  };
  const compiled = compileScript({ source: TUNNEL_FLIGHT_SOURCE, from: 'developer', lang: 'js', name: 'Tunnel flight' });
  expect(compiled.error).toBeUndefined();
  const me = new FakeActor('Glider');
  const inst = instantiate(me as unknown as Actor, game as unknown as GameApi, 'Tunnel flight', compiled.behaviours[0].def, { demo }, { id: 'b', kind: 'script', ref: 's', name: 'Tunnel flight', settings: {}, on: true });
  inst.start?.();
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      time += DT;
      const due = waits.filter((w) => w.at <= time); waits = waits.filter((w) => w.at > time);
      for (const w of due) w.fn();
      inst.update?.(DT);
    }
  };
  return { inst, me, vars, spawned, screens, texts, camera, run, state: inst.settings as Record<string, unknown> };
}

describe('Tunnel flight script, headless', () => {
  const flight = tunnelGlideProject().scenes.find((s) => s.name === 'Flight')!;

  it('builds the tunnel, counts down and flies faster down the course', () => {
    const h = harness(1, flight.objects);
    const rings = h.spawned.filter((a) => a.name.startsWith('Ring '));
    expect(rings.length).toBe(28 * 8);
    expect(h.vars.get('levelName')).toBe('1 · Violet Drift');
    expect(h.texts).toContain('3');
    h.run(2);
    expect(h.texts).toContain('GO!');
    const s1 = h.state.s as number;
    h.run(3);
    expect((h.state.s as number) - s1).toBeGreaterThan(40);
    // Rings are recycled ahead of the glider, never left behind.
    const zs = rings.map((r) => -r.z);
    expect(Math.min(...zs)).toBeGreaterThan((h.state.s as number) - 10);
    expect(h.camera.z).toBeGreaterThan(h.me.z);
  });

  it('steers with a relative drag and stays inside the tube', () => {
    const h = harness(1, flight.objects);
    h.run(2);
    h.inst.on?.('pointerDown', { x: 200, y: 400 });
    h.inst.on?.('pointerMove', { x: 260, y: 400 });
    h.run(0.5);
    expect(h.state.px as number).toBeGreaterThan(0.6);
    h.inst.on?.('pointerMove', { x: 1200, y: 400 });
    h.run(0.6);
    expect(Math.hypot(h.state.px as number, h.state.py as number)).toBeLessThanOrEqual(2.451);
    h.inst.on?.('pointerUp', {});
  });

  it('shows obstacles from pooled parts, loses shields on hits and ends with the results', () => {
    const h = harness(1, flight.objects);
    h.run(60);
    expect(h.spawned.some((a) => a.name.startsWith('Slab'))).toBe(true);
    expect(h.vars.get('crashes')).toBe(3);
    expect(h.vars.get('won')).toBe(false);
    expect(String(h.vars.get('resultTitle'))).toMatch(/^Crashed at \d+%$/);
    expect(h.screens).toContain('Results');
    // Pooled: far fewer slabs than the course has walls.
    expect(h.spawned.filter((a) => a.name.startsWith('Slab')).length).toBeLessThan(40);
  });

  it('wins a tunnel when the bot steers, keeps the stars and saves', () => {
    const h = harness(1, flight.objects);
    const spec = core.LEVELS[0];
    const course = core.makeCourse(spec);
    const policy = botPolicy(10);
    for (let i = 0; i < 60 * 70 && !h.screens.includes('Results'); i++) {
      const st = h.state as { s: number; t: number; v: number; px: number; py: number; next: number };
      const [tx, ty] = policy(st, course, st.next);
      (h.state as Record<string, number>).tx = tx; (h.state as Record<string, number>).ty = ty;
      h.run(DT);
    }
    expect(h.vars.get('won')).toBe(true);
    expect(h.vars.get('stars')).toBe(3);
    expect(String(h.vars.get('medals'))[0]).toBe('3');
    expect(h.vars.get('canNext')).toBe(true);
    expect(Number(h.vars.get('saveTick'))).toBeGreaterThan(0);
  });

  it('runs the endless tunnel and keeps the best distance', () => {
    const h = harness(0, flight.objects);
    expect(h.vars.get('endless')).toBe(true);
    h.run(40);
    expect(h.vars.get('won')).toBe(false);
    expect(Number(h.vars.get('bestEndless'))).toBeGreaterThan(100);
  });

  it('flies by itself on the title screen and adds up the stars', () => {
    const title = tunnelGlideProject().scenes.find((s) => s.name === 'Title')!;
    const h = harness(1, title.objects, true);
    h.run(5);
    expect(h.vars.get('starsTotal')).toBe(5);
    expect(h.state.s as number).toBeGreaterThan(60);
    expect(h.screens).toEqual([]);
  });
});

describe('Tunnel Glide in a game feed', () => {
  const flight = tunnelGlideProject().scenes.find((s) => s.name === 'Flight')!;

  it('the preview card flies tunnel 1 by itself: through gates, past the obstacles, and touches are ignored', () => {
    const h = harness(1, flight.objects, false, 'preview');
    for (let k = 0; k < 40 && !h.screens.includes('Results'); k++) {
      h.run(1);
      h.inst.on?.('pointerDown', { x: 200, y: 400 });
      h.inst.on?.('pointerMove', { x: 400, y: 100 });
      h.inst.on?.('pointerUp', {});
    }
    expect(h.state.drag).toBeNull();
    expect(h.state.s as number).toBeGreaterThan(500);
    expect(Number(h.vars.get('gates'))).toBeGreaterThan(5);
    expect(Number(h.vars.get('crashes'))).toBeLessThan(3);
  });

  it.each([1, 2, 3])('the preview bot gets through most of tunnel %i', (level) => {
    const h = harness(level, flight.objects, false, 'preview');
    h.run(80);
    expect(h.screens).toContain('Results');
    expect(Number(h.vars.get('progress'))).toBeGreaterThan(60);
  });

  it('a cleared tunnel goes on to the next one (canNext) up to the sixth; a crash-out ends the run', () => {
    const h = harness(6, flight.objects, false, 'play');
    (h.state as Record<string, number>).s = core.LEVELS[5].length - 1;
    h.run(3);
    expect(h.vars.get('won')).toBe(true);
    expect(h.vars.get('canNext')).toBe(false);
    expect(h.screens).toContain('Results');
    const lost = harness(1, flight.objects, false, 'play');
    lost.run(60);
    expect(lost.vars.get('canNext')).toBe(false);
  });

  it('the gallery example carries its feed setup: tunnel 1 at once, its own demo, the tunnels chain and add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'tunnelglide')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Flight', set: { level: 1 } }, preview: { scene: 'Flight', set: { level: 1 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score', verticalInput: true,
    });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
