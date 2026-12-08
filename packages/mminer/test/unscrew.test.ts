/**
 * Unscrew: the project is a valid 3D game, and its developer script plays headless against a
 * stand-in engine: every level is solved by tapping screws in an order found by a search over the
 * level's own plates (with the real swinging and falling running between taps), covered screws
 * refuse to turn, three of a colour leave the tray, a full tray loses, a plate on one screw swings
 * and a plate with none falls, tumbles out of the board's plane and is removed.
 */
import { describe, expect, it, vi } from 'vitest';
import { unscrewProject, UNSCREW_SOURCE } from '../src/examples/unscrew';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Vec3 } from '../src/core/schema';

// ---------- a stand-in engine, just enough for the script ----------

type Q = [number, number, number, number];
const qMul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qConj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const qAxis = (ax: Vec3, deg: number): Q => {
  const l = Math.hypot(ax[0], ax[1], ax[2]) || 1, h = (deg * Math.PI) / 360, s = Math.sin(h);
  return [(ax[0] / l) * s, (ax[1] / l) * s, (ax[2] / l) * s, Math.cos(h)];
};
const qRot = (q: Q, v: Vec3): Vec3 => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
/** PlayCanvas's Euler angles (degrees) as a quaternion: x first, then y, then z. */
const qEuler = (ex: number, ey: number, ez: number): Q => {
  const h = Math.PI / 360;
  const sx = Math.sin(ex * h), cx = Math.cos(ex * h), sy = Math.sin(ey * h), cy = Math.cos(ey * h), sz = Math.sin(ez * h), cz = Math.cos(ez * h);
  return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
};
const AXES: Record<string, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A tiny scene graph: local position, turn and scale under an optional parent (uniform parent scale). */
class FakeActor {
  dead = false; color = '#FFFFFF'; flashes = 0; material: Record<string, unknown> = {};
  lp: Vec3; lq: Q = [0, 0, 0, 1]; ls: Vec3 = [1, 1, 1]; up: FakeActor | null = null;
  constructor(public name: string, at: Vec3 = [0, 0, 0], private all: FakeActor[] = []) { this.lp = [...at] as Vec3; all.push(this); }
  private world(): { p: Vec3; q: Q; s: number } {
    if (!this.up) return { p: this.lp, q: this.lq, s: 1 };
    const w = this.up.world(), k = w.s * this.up.ls[0];
    const o = qRot(w.q, [this.lp[0] * k, this.lp[1] * k, this.lp[2] * k]);
    return { p: [w.p[0] + o[0], w.p[1] + o[1], w.p[2] + o[2]], q: qMul(w.q, this.lq), s: k };
  }
  private parentFrame() { if (!this.up) return null; const w = this.up.world(); return { p: w.p, q: w.q, s: w.s * this.up.ls[0] }; }
  get position(): Vec3 { return [...this.world().p] as Vec3; }
  get x() { return this.position[0]; } get y() { return this.position[1]; } get z() { return this.position[2]; }
  get quaternion(): Q { return [...this.world().q] as Q; }
  get scale(): Vec3 { return [...this.ls] as Vec3; }
  get parent() { return this.up; }
  setPosition(x: number, y: number, z: number) {
    const f = this.parentFrame();
    if (!f) { this.lp = [x, y, z]; return; }
    const d = qRot(qConj(f.q), [x - f.p[0], y - f.p[1], z - f.p[2]]);
    this.lp = [d[0] / f.s, d[1] / f.s, d[2] / f.s];
  }
  private setWorldQ(q: Q) { const f = this.parentFrame(); this.lq = f ? qMul(qConj(f.q), q) : q; }
  setRotation(x: number, y: number, z: number) { this.setWorldQ(qEuler(x, y, z)); }
  setQuaternion(x: number, y: number, z: number, w: number) { this.setWorldQ([x, y, z, w]); }
  rotateWorld(axis: string | Vec3, deg: number) { this.setWorldQ(qMul(qAxis(typeof axis === 'string' ? AXES[axis] : axis, deg), this.quaternion)); }
  rotateLocal(axis: string | Vec3, deg: number) { this.lq = qMul(this.lq, qAxis(typeof axis === 'string' ? AXES[axis] : axis, deg)); }
  forward(): Vec3 { return qRot(this.quaternion, [0, 0, 1]); }
  setScale(x: number, y = x, z = x) { this.ls = [x, y, z]; }
  attachTo(other: FakeActor | null, keepWorld = true) {
    const w = this.world(), p = w.p, q = w.q;
    this.up = other;
    if (keepWorld) { this.setPosition(...p); this.setWorldQ(q); }
    return true;
  }
  setColor(hex: string) { this.color = hex; }
  setMaterial(m: Record<string, unknown>) { this.material = m; }
  flash() { this.flashes++; }
  destroy() { this.dead = true; for (const c of this.all) if (c.up === this && !c.dead) c.destroy(); }
}

/** The stand-in camera looks straight at the board: 40 px a metre, y down on screen. */
const PX = 40;
const toScreen = (p: Vec3) => ({ x: p[0] * PX, y: -p[1] * PX });

function fakeGame(mode: 'play' | 'preview' | null = null) {
  const vars = new Map<string, number | string | boolean>([['level', 1], ['bestLevel', 0]]);
  /** The game feed as the script sees it (game.feed): null outside a feed; its calls are recorded. */
  const feed = { mode, overs: 0, levels: [] as number[], restarts: 0 };
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const all: FakeActor[] = [];
  const board = new FakeActor('Pegboard', [0, 0, 0], all);
  const sounds: string[] = [];
  const fits: Array<[number, number]> = [];
  const picks: string[] = [];
  let seed = 7;
  const game = {
    screen: { width: 390, height: 844 },
    camera: new FakeActor('Camera', [0, 7.67, 15.99], all),
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    random: (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); },
    pick: <T>(list: T[]) => list[0],
    /** A screw template comes with its head attached under the root, as the engine copies a template's children. */
    spawn: (name: string, at?: Vec3) => {
      const a = new FakeActor(name, at, all);
      spawned.push(a);
      if (/ screw$/.test(name)) { const head = new FakeActor(`${name} screw head`, [0, 0, 0], all); head.attachTo(a, false); spawned.push(head); }
      return a;
    },
    /** What is under a screen point: the head of the nearest screw within its radius (the highest first), or the board. */
    pickAt: (x: number, y: number) => {
      const wx = x / PX, wy = -y / PX;
      let best: FakeActor | null = null;
      for (const a of all) {
        if (a.dead || !/ screw$/.test(a.name)) continue;
        const p = a.position;
        if (Math.hypot(p[0] - wx, p[1] - wy) < 0.25 && (!best || p[2] > best.position[2])) best = a;
      }
      const head = best ? all.find((h) => h.parent === best && !h.dead) ?? null : null;
      picks.push(head ? 'head' : 'board');
      return head ? { actor: head, point: best!.position } : { actor: board, point: [wx, wy, 0] as Vec3 };
    },
    fitWidth: (w: number, d: number) => { fits.push([w, d]); },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3 }, s: number, opts: { then?: () => void } = {}) => {
      waits.push({ at: time + s, fn: () => {
        if (a.dead) return;
        if (to.position) a.setPosition(...to.position);
        if (to.scale !== undefined) { const v = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...v); }
        if (to.rotation) a.setRotation(...to.rotation);
        opts.then?.();
      } });
    },
    sound: (n: string) => { sounds.push(n); }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ },
    burst() { /* quiet */ }, popText() { /* quiet */ }, slowMotion() { /* quiet */ }, postPulse() { /* quiet */ }, setPost() { /* quiet */ },
    restartScene: () => { feed.restarts++; },
    feed: { get mode() { return feed.mode; }, over: () => { if (feed.mode) feed.overs++; }, level: (n: number) => { if (feed.mode === 'play') feed.levels.push(n); }, score() { /* live score */ }, event() { /* events */ } },
  };
  return { game: game as unknown as GameApi, feed, vars, spawned, all, sounds, fits, picks, waits: () => waits, setWaits: (w: typeof waits) => { waits = w; }, time: () => time, setTime: (t: number) => { time = t; } };
}

interface Screw { plate: Plate; lx: number; ly: number; c: string; state: string; root: FakeActor; pos: Vec3; landed: boolean; slot: number }
interface Plate { layer: number; x: number; y: number; z: number; rot: number; w: number; h: number; state: string; screws: Screw[]; root: FakeActor; body: FakeActor; face: FakeActor; omega: number; pivot: number[] | null; free: boolean }
interface St { plates: Plate[]; screws: Screw[]; tray: Screw[]; moves: number; over: boolean; lost: boolean; ready: boolean }

function start(level: number, view = 0, warmUp = 2, mode: 'play' | 'preview' | null = null, vars: Record<string, number> = {}) {
  const compiled = compileScript({ source: UNSCREW_SOURCE, from: 'developer', lang: 'js', name: 'Unscrew' });
  expect(compiled.error).toBeUndefined();
  const f = fakeGame(mode);
  f.vars.set('level', level);
  for (const [k, v] of Object.entries(vars)) f.vars.set(k, v);
  const me = new FakeActor('Puzzle');
  const inst = instantiate(me as unknown as Actor, f.game, 'Unscrew', compiled.behaviours[0].def, { swing: 1, damping: 1.5, fall: 18, view }, { id: 'b', kind: 'script', ref: 's', name: 'Unscrew', settings: {}, on: true });
  inst.start?.();
  const st = inst.settings as unknown as St;
  /** Runs the game for some seconds: frames of 1/60 s, waits and tweens in between. */
  const run = (seconds: number) => {
    const end = f.time() + seconds;
    while (f.time() < end - 1e-9) {
      const t = Math.min(end, f.time() + 1 / 60);
      for (;;) {
        const due = f.waits().filter((w) => w.at <= t).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        f.setWaits(f.waits().filter((w) => w !== due));
        f.setTime(Math.max(f.time(), due.at));
        due.fn();
      }
      f.setTime(t);
      inst.update?.(1 / 60);
    }
  };
  run(warmUp);
  const world = (s: Screw): [number, number] => {
    const a = (s.plate.rot * Math.PI) / 180;
    return [s.plate.x + s.lx * Math.cos(a) - s.ly * Math.sin(a), s.plate.y + s.lx * Math.sin(a) + s.ly * Math.cos(a)];
  };
  /** A finger on the screw's head, where the stand-in camera shows it. */
  const tap = (s: Screw) => { const p = toScreen(s.root.position); inst.on?.('pointerDown', { x: p.x, y: p.y }); };
  return { f, st, inst, run, tap, world };
}

/** Whether plate p covers a screw head at (x, y), as the game decides it. */
function covers(p: Plate, x: number, y: number) {
  const a = (-p.rot * Math.PI) / 180;
  const dx = x - p.x, dy = y - p.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  const cx = Math.max(-p.w / 2, Math.min(p.w / 2, lx)), cy = Math.max(-p.h / 2, Math.min(p.h / 2, ly));
  return Math.hypot(lx - cx, ly - cy) < 0.17;
}
const onBoard = (p: Plate) => p.state === 'fixed' || p.state === 'swing';

/**
 * A removal order that clears the level without filling the tray. The search replays the real
 * script for every step and lets swinging plates settle, so a plate that swings over a screw counts.
 */
function solve(level: number): number[] | null {
  const seen = new Set<string>();
  const dfs = (order: number[]): number[] | null => {
    const g = start(level);
    const screws = () => g.st.plates.flatMap((p) => p.screws);
    for (const i of order) { g.tap(screws()[i]); g.run(3); }
    const all = screws();
    if (g.st.lost) return null;
    if (all.every((s) => s.state !== 'in')) return order;
    const key = all.map((s) => (s.state === 'in' ? 1 : 0)).join('') + '|' + g.st.tray.map((s) => s.c).sort().join('');
    if (seen.has(key)) return null;
    seen.add(key);
    for (let i = 0; i < all.length; i++) {
      const s = all[i];
      if (s.state !== 'in') continue;
      const [x, y] = g.world(s);
      if (g.st.plates.some((p) => p !== s.plate && p.layer > s.plate.layer && onBoard(p) && covers(p, x, y))) continue;
      const tray = [...g.st.tray.map((t) => t.c), s.c];
      const n = tray.filter((c) => c === s.c).length;
      if (n < 3 && tray.length >= 5 && all.some((t) => t !== s && t.state === 'in')) continue;
      const found = dfs([...order, i]);
      if (found) return found;
    }
    return null;
  };
  return dfs([]);
}

describe('Unscrew project', () => {
  it('is a 3D game with menu, play, clear and tray-full scenes, a perspective camera and post effects', () => {
    const p = unscrewProject();
    expect(p.mode).toBe('3d');
    const entry = EXAMPLES.find((e) => e.id === 'unscrew')!;
    expect(entry.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Main menu', 'Play', 'Level clear', 'Tray full']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = play.objects.map((o) => o.name);
    for (const n of ['Plate', 'Plate body', 'Plate face', 'Grain', 'Washer', 'Hole', 'Red screw', 'Blue screw', 'Yellow screw', 'Green screw', 'Gold screw', 'Tray', 'Pegboard', 'Puzzle']) expect(names).toContain(n);
    for (const n of ['Plate', 'Plate body', 'Red screw', 'Hole', 'Grain']) expect(play.objects.find((o) => o.name === n)!.visible).toBe(false);
    // Steel plates are the plate templates with a shinier setMaterial, not templates of their own.
    expect(names).not.toContain('Steel plate');
    for (const s of p.scenes) {
      const cam = s.objects.find((o) => o.camera?.main)!;
      expect(cam.camera!.ortho, s.name).toBe(false);
      expect(cam.rotation[0], `${s.name}: the camera looks down at the board`).toBeLessThan(-5);
      expect(s.post?.enabled, s.name).toBe(true);
      expect(s.post!.bloom).toBeGreaterThan(0);
      expect(s.post!.vignette).toBeGreaterThan(0);
      expect(s.objects.some((o) => o.light?.type === 'directional' && o.light.shadows), `${s.name}: a key light with shadows`).toBe(true);
      // Every scene runs the script in its own view.
      const runner = s.objects.find((o) => o.behaviours.some((b) => b.kind === 'script'))!;
      expect(runner, s.name).toBeDefined();
    }
    const puzzle = play.objects.find((o) => o.name === 'Puzzle')!;
    expect(puzzle.behaviours[0].settings.view).toBe(0);
    expect(play.rules.map((r) => r.name)).toEqual(['Cleared', 'Tray full']);
    expect(p.variables.find((v) => v.name === 'level')!.saved).toBe(true);
    // Steel stays bright: low metalness.
    expect(UNSCREW_SOURCE).toMatch(/setMaterial\(\{ gloss: [\d.]+, metalness: 0\.[0-3]\d* \}\)/);
  });

  it('builds each screw as one template with its parts attached; only the head takes taps', () => {
    const play = unscrewProject().scenes.find((s) => s.name === 'Play')!;
    for (const name of ['Red screw', 'Blue screw', 'Yellow screw', 'Green screw', 'Gold screw']) {
      const root = play.objects.find((o) => o.name === name)!;
      expect(root.kind).toBe('group');
      const parts = play.objects.filter((o) => o.parent === root.id);
      expect(parts.length, `${name} has its seven parts`).toBe(7);
      expect(parts.filter((o) => !o.ignoreTaps).map((o) => o.name)).toEqual([`${name} screw head`]);
      for (const o of parts) expect(o.render?.batch, `${o.name} batches`).toBe(true);
      expect(parts.every((o) => o.visible), 'the parts show once the root is spawned').toBe(true);
    }
    // No home-made rotation kit, no screen projection, no reaching into the camera.
    expect(UNSCREW_SOURCE).not.toMatch(/qMul|qEuler|toScreen|entity\.camera/);
    expect(UNSCREW_SOURCE).toMatch(/game\.pickAt/);
    expect(UNSCREW_SOURCE).toMatch(/game\.fitWidth/);
  });
});

describe('Unscrew script, headless', () => {
  it.each([1, 2, 3])('level %i can be cleared: the found order wins with the real swinging and falling', (level) => {
    const { f, st, run, tap } = start(level);
    expect(st.ready).toBe(true);
    expect(st.plates.length).toBeGreaterThanOrEqual(level + 2);
    // Plates sit at their layer's height, higher layers nearer the camera.
    for (let i = 1; i < st.plates.length; i++) expect(st.plates[i].z).toBeGreaterThan(st.plates[i - 1].z);
    const screws = st.plates.flatMap((p) => p.screws);
    const counts: Record<string, number> = {};
    for (const s of screws) counts[s.c] = (counts[s.c] ?? 0) + 1;
    for (const n of Object.values(counts)) expect(n % 3).toBe(0);
    const order = solve(level);
    expect(order, 'no solution found').not.toBeNull();
    for (const i of order!) {
      expect(screws[i].state).toBe('in');
      tap(screws[i]);
      expect(screws[i].state, `screw ${i} (${screws[i].c}) did not come out`).not.toBe('in');
      expect(st.lost).toBe(false);
      run(3);
    }
    run(4);
    expect(f.vars.get('won')).toBe(1);
    expect(f.vars.get('lost')).toBe(0);
    expect(f.vars.get('moves')).toBe(screws.length);
    expect(f.vars.get('platesLeft')).toBe(0);
    expect(st.plates.every((p) => p.state === 'gone')).toBe(true);
    expect(st.plates.every((p) => p.root.dead && p.body.dead && p.face.dead)).toBe(true);
    expect(st.tray.length).toBe(0);
    // Every screw popped out of the tray and its parts are gone.
    expect(screws.every((s) => s.state === 'gone' && s.root.dead)).toBe(true);
    expect(f.all.filter((a) => / screw screw head$/.test(a.name)).every((a) => a.dead)).toBe(true);
    expect(f.vars.get('bestLevel')).toBe(level);
    expect(f.sounds).toContain('cheer');
  });

  it('fits the board to a phone with fitWidth and picks screws with pickAt', () => {
    const { f, st, tap, inst, run } = start(1);
    // 390 x 844 is narrower than the board: its width (2 x 3.72 m) fills the screen.
    expect(f.fits).toEqual([[7.44, 17.5]]);
    const s = st.plates[2].screws[0];
    tap(s);
    expect(f.picks).toEqual(['head']);
    expect(s.state).toBe('rise');
    run(1);
    // A finger just beside a free screw still takes it (the nearest within reach of the hit point).
    const t = st.plates[1].screws[0];
    const p = t.root.position;
    inst.on?.('pointerDown', toScreen([p[0] + 0.4, p[1], p[2]]));
    expect(f.picks).toEqual(['head', 'board']);
    expect(t.state).toBe('rise');
  });

  it("only moves roots: a plate's parts and its seated screws ride along as it swings", () => {
    const { st, run, tap, world } = start(1);
    const square = st.plates[2];
    const [b, r] = square.screws;
    tap(b);
    run(1.2);
    expect(square.state).toBe('swing');
    // The body sits on the root; the red screw is still where its hole is on the turned plate.
    const rp = square.root.position, bp = square.body.position;
    expect(Math.hypot(rp[0] - bp[0], rp[1] - bp[1], rp[2] - bp[2])).toBeLessThan(1e-6);
    const [x, y] = world(r);
    const sp = r.root.position;
    expect(Math.hypot(sp[0] - x, sp[1] - y)).toBeLessThan(0.08);
    expect(r.root.parent).toBe(square.root);
    // Unscrewed, it leaves the plate.
    tap(r);
    expect(r.root.parent).toBeNull();
  });

  it('will not turn a screw under a plate that is still there', () => {
    const { f, st, tap } = start(1);
    const bottom = st.plates[0];
    const hidden = bottom.screws[0]; // under the small square plate on top
    tap(hidden);
    expect(hidden.state).toBe('in');
    expect(f.vars.get('moves')).toBe(0);
    expect(f.sounds).toContain('hit');
  });

  it('takes no taps while the level is still coming down', () => {
    const { f, st, tap, run } = start(1, 0, 0.1);
    const s = st.plates[2].screws[0];
    expect(st.ready).toBe(false);
    tap(s);
    expect(s.state).toBe('in');
    expect(f.vars.get('moves')).toBe(0);
    run(2);
    expect(st.ready).toBe(true);
    tap(s);
    expect(s.state).toBe('rise');
  });

  it('spins a screw up out of its plate, flies it to a tray socket and seats it', () => {
    const { st, run, tap } = start(1);
    const square = st.plates[2];
    const b = square.screws[0];
    const z0 = b.pos[2];
    tap(b);
    expect(b.state).toBe('rise');
    run(0.25);
    expect(b.pos[2], 'rises out of the plate').toBeGreaterThan(z0 + 0.4);
    run(0.3);
    expect(b.state).toBe('fly');
    run(1);
    expect(b.state).toBe('tray');
    expect(b.slot).toBe(0);
    expect(b.pos[1]).toBeGreaterThan(4.5);
    expect(b.pos[0]).toBeCloseTo(-2 * 1.08, 1);
  });

  it('clears three of a colour from the tray and swings a plate on its last screw', () => {
    const { st, run, tap } = start(1);
    const square = st.plates[2];
    const [b, r] = square.screws;
    tap(b);
    run(0.1);
    expect(square.state).toBe('swing');
    run(3);
    // Hanging on one screw, the plate's middle is now below that screw.
    expect(square.y).toBeLessThan(square.pivot![1]);
    tap(r);
    run(0.5);
    expect(['fall', 'gone']).toContain(square.state);
    // Its red screw freed the long plank's red one; with the upright's red, three reds pop.
    tap(st.plates[0].screws[0]);
    run(1);
    expect(st.tray.map((s) => s.c)).toEqual(['b', 'r', 'r']);
    tap(st.plates[1].screws[1]); // red
    run(1.5);
    expect(st.tray.map((s) => s.c)).toEqual(['b']);
    expect(st.screws.filter((s) => s.c === 'r' && s.state !== 'in').every((s) => s.state === 'gone')).toBe(true);
  });

  it('drops a plate with no screws: it falls, then tumbles out of the board towards the camera', () => {
    const { st, run, tap } = start(1);
    const square = st.plates[2];
    tap(square.screws[0]); run(1.5);
    tap(square.screws[1]);
    const z = square.z;
    run(0.4);
    expect(square.state).toBe('fall');
    expect(square.free, 'nothing lies above the top plate, so it tumbles at once').toBe(true);
    expect(square.z).toBeGreaterThan(z + 0.3);
    // Turned out of the board's plane: its root's quaternion has x or y parts.
    const q = square.root.quaternion;
    expect(Math.hypot(q[0], q[1])).toBeGreaterThan(0.05);
    run(2.5);
    expect(square.state).toBe('gone');
    expect(square.body.dead).toBe(true);
  });

  it('loses when the tray fills without a match', () => {
    const { f, st, run, tap } = start(3);
    const screws = st.plates.flatMap((p) => p.screws);
    // Free at the start: roof ends, the beam and the grass strip. Pick five without three alike.
    const pickOrder = ['r', 'b', 'g', 'y', 'b'];
    const used = new Set<number>();
    for (const c of pickOrder) {
      const i = screws.findIndex((s, k) => !used.has(k) && s.c === c && s.state === 'in' && s.plate.layer > 1 && !(s.plate.layer === 2 && s.lx > 0));
      expect(i).toBeGreaterThanOrEqual(0);
      used.add(i);
      tap(screws[i]);
      run(0.6);
    }
    expect(st.lost).toBe(true);
    run(3);
    expect(f.vars.get('lost')).toBe(1);
    expect(f.vars.get('won')).toBe(0);
    // No more taps are taken once lost.
    const left = screws.find((s) => s.state === 'in')!;
    tap(left);
    expect(left.state).toBe('in');
  });

  it.each([1, 2, 3])('builds the 3D figure of view %i without taking taps', (view) => {
    const { f, st, run } = start(1, view);
    run(3);
    // Whole screws (one spawn each, parts included) and, in the menu, plates with their parts.
    expect(f.spawned.filter((a) => / screw$/.test(a.name)).length).toBeGreaterThanOrEqual(5);
    if (view === 1) expect(f.spawned.length).toBeGreaterThan(60);
    expect(f.vars.get('moves')).toBeUndefined();
    if (view === 2) expect(f.spawned.filter((a) => a.name === 'Gold screw').length).toBe(1);
    if (view === 1) expect(st.plates.length).toBe(5);
    if (view === 3) expect(st.screws.map((s) => s.c)).toEqual(['r', 'b', 'y', 'g', 'b']);
  });
});

describe('Unscrew in a game feed', () => {
  for (const level of [2, 3]) it(`the preview card plays itself: free screws of level ${level} come out with no touches until it ends, and touches are ignored`, () => {
    // The preview picks level 2 or 3 at random: pick this one.
    const pickLevel = vi.spyOn(Math, 'random').mockReturnValue((level - 2) / 2 + 0.01);
    const g = start(1, 0, 0, 'preview');
    pickLevel.mockRestore();
    g.run(2);
    expect((g.st as St & { level: number }).level).toBe(level);
    (g.st as St & { botWait: number }).botWait = 99;
    const screws = () => g.st.plates.flatMap((p) => p.screws);
    const top = screws().filter((s) => s.state === 'in').sort((a, b) => b.plate.layer - a.plate.layer)[0];
    g.tap(top);
    expect(top.state).toBe('in');
    (g.st as St & { botWait: number }).botWait = 0;
    for (let t = 0; t < 90 && !g.f.feed.overs; t++) g.run(1);
    expect(g.st.moves).toBeGreaterThanOrEqual(6);
    expect(g.f.feed.overs).toBe(1);
    expect(g.f.vars.get('won')).toBe(0);
    expect(g.f.vars.get('lost')).toBe(0);
  }, 60000);

  it('a cleared level goes on to the next in a run, the screws out adding up; the last level ends the run', () => {
    for (const level of [1, 3]) {
      const order = solve(level)!;
      // The run so far took 4 screws out: this level's add to them.
      const g = start(level, 0, 2, 'play', { moves: 4 });
      const screws = g.st.plates.flatMap((p) => p.screws);
      for (const i of order) { g.tap(screws[i]); g.run(3); }
      g.run(4);
      expect(g.f.vars.get('moves')).toBe(4 + screws.length);
      expect(g.f.vars.get('won')).toBe(0);
      if (level < 3) {
        expect(g.f.feed.levels).toEqual([level]);
        expect(g.f.vars.get('level')).toBe(level + 1);
        expect(g.f.feed.restarts).toBe(1);
        expect(g.f.feed.overs).toBe(0);
      } else {
        expect(g.f.feed.levels).toEqual([]);
        expect(g.f.feed.overs).toBe(1);
      }
    }
  }, 120000);

  it('a full tray ends the run', () => {
    const { f, st, run, tap } = start(3, 0, 2, 'play');
    const screws = st.plates.flatMap((p) => p.screws);
    const used = new Set<number>();
    for (const c of ['r', 'b', 'g', 'y', 'b']) {
      const i = screws.findIndex((s, k) => !used.has(k) && s.c === c && s.state === 'in' && s.plate.layer > 1 && !(s.plate.layer === 2 && s.lx > 0));
      used.add(i);
      tap(screws[i]);
      run(0.6);
    }
    expect(st.lost).toBe(true);
    run(3);
    expect(f.feed.overs).toBe(1);
    expect(f.vars.get('lost')).toBe(0);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the screws out are the score', () => {
    const p = EXAMPLES.find((e) => e.id === 'unscrew')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, score: 'moves' });
    const restart = p.screens.find((s) => s.name === 'Screw HUD')!.elements.find((e) => e.text === 'Restart')!;
    expect(restart.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
