/**
 * Side-view wheeled vehicles on segment ground (2D): the physics behind hill climbers, stunt bikes
 * and contraption drivers. Pure TypeScript, no PlayCanvas: a script makes a world with
 * game.world2d(), builds the ground from polylines, adds a vehicle and steps the world every frame,
 * then moves its sprites to where the world says (the tests run the very same code headless).
 *
 *   const world = game.world2d({ gravity: 15 });
 *   world.addGround([[0, 0], [20, 0], [30, 3]]);                // one-sided polyline: solid from above
 *   const car = world.addVehicle({ x: 2, y: 1.5, ... });        // chassis + two sprung wheels
 *   update: car.control(throttle, lean); world.step(dt); sprite.setPosition(car.x, car.y, 0) ...
 *
 * Model: the chassis and each wheel are rigid bodies. A wheel hangs on a wheel joint (it may only move
 * along the chassis' down axis, on a spring with damping and end stops) and is driven by a motor
 * between it and the chassis (so a hard launch lifts the nose). Wheels and the chassis' collision
 * circles touch the ground through contacts with friction (wheel grip) and a little push-out. Small
 * fixed substeps (480 Hz by default) with a sequential impulse solver keep it stable at any frame rate.
 *
 * Ground pieces are bodies made of segments: static ground, kinematic platforms and lifts (the script
 * sets their velocity; what stands on them is carried), hinged planks (seesaws), and planks that
 * break after something stood on them a while and fall. A segment is one-sided by default: it is
 * solid on its left side going from one point to the next (so a polyline drawn left to right is solid
 * from above, a box drawn clockwise is solid outside). addLoop builds a loop-the-loop that lets the
 * vehicle in and out.
 */

export type Pt = [number, number];
export type BodyKind = 'static' | 'kinematic' | 'hinge' | 'falling';

export interface World2DOptions {
  /** Downward gravity in m/s² (default 9.81). */
  gravity?: number;
  /** Physics steps per second (default 480). */
  rate?: number;
  /** Solver passes per step (default 2). */
  iterations?: number;
}

export interface BodyOptions {
  kind?: BodyKind;
  /** Pose: the body's origin (a hinge's pivot) and turn in degrees. Points are relative to it. */
  x?: number; y?: number; angle?: number;
  /** Join the last point back to the first. */
  closed?: boolean;
  /** Solid from both sides (default: only the left side of each segment). */
  twoSided?: boolean;
  friction?: number; bounce?: number;
  /** Hinge: inertia (default from its size), spin damping per second, limits in degrees, spring back to `rest`. */
  inertia?: number; damping?: number; limit?: [number, number]; spring?: number; rest?: number;
  /** Break and fall after something has stood on it this many seconds in total. */
  breakAfter?: number;
  /** Free label for scripts. */
  tag?: string;
}

interface Seg {
  body: Body2D;
  lax: number; lay: number; lbx: number; lby: number;   // local
  ax: number; ay: number; bx: number; by: number;       // world
  nx: number; ny: number;                               // front normal (left of a→b)
  enabled: boolean;
  mark: number;
}

const DEG = Math.PI / 180;
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Body2D {
  kind: BodyKind;
  x: number; y: number;
  /** Turn in radians (read `angle` for degrees). */
  rot: number;
  vx = 0; vy = 0; w = 0;
  friction: number; bounce: number; twoSided: boolean;
  solid = true;
  tag: string;
  inertia: number; damping: number; limit: [number, number] | null; spring: number; rest: number;
  breakAfter: number;
  /** Something touched it during the last step / for how long in total (s) / the push it took (N). */
  touching = false; touchTime = 0; load = 0;
  broken = false;
  removed = false;
  segs: Seg[] = [];
  /** Bounding box of the segments in world space. */
  minX = 0; minY = 0; maxX = 0; maxY = 0;
  /** Free slot for scripts (the sprites that draw it, a name...). */
  data: unknown = null;
  /** @internal */ _load = 0;
  /** @internal */ _touch = false;

  constructor(public world: World2D, points: Pt[], o: BodyOptions) {
    this.kind = o.kind ?? 'static';
    this.x = o.x ?? 0; this.y = o.y ?? 0; this.rot = (o.angle ?? 0) * DEG;
    this.friction = o.friction ?? 1; this.bounce = o.bounce ?? 0; this.twoSided = !!o.twoSided;
    this.tag = o.tag ?? '';
    this.damping = o.damping ?? 1.5;
    this.limit = o.limit ? [o.limit[0] * DEG, o.limit[1] * DEG] : null;
    this.spring = o.spring ?? 0; this.rest = (o.rest ?? 0) * DEG;
    this.breakAfter = o.breakAfter ?? 0;
    const n = points.length, last = o.closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = points[i], b = points[(i + 1) % n];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      this.segs.push({ body: this, lax: a[0], lay: a[1], lbx: b[0], lby: b[1], ax: 0, ay: 0, bx: 0, by: 0, nx: 0, ny: 1, enabled: true, mark: 0 });
    }
    // Hinge inertia: a plank of this size and 30 kg per metre unless given.
    let r2 = 0;
    for (const s of this.segs) r2 = Math.max(r2, s.lax * s.lax + s.lay * s.lay, s.lbx * s.lbx + s.lby * s.lby);
    this.inertia = o.inertia ?? Math.max(10, (30 * 2 * Math.sqrt(r2)) * r2 / 3);
    this.place();
  }

  /** Turn in degrees. */
  get angle() { return this.rot / DEG; }
  set angle(v: number) { this.rot = v * DEG; this.place(); }

  /** @internal Recomputes the world segments and the bounding box from the pose. */
  place() {
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const g of this.segs) {
      g.ax = this.x + c * g.lax - s * g.lay; g.ay = this.y + s * g.lax + c * g.lay;
      g.bx = this.x + c * g.lbx - s * g.lby; g.by = this.y + s * g.lbx + c * g.lby;
      const dx = g.bx - g.ax, dy = g.by - g.ay, l = Math.hypot(dx, dy) || 1;
      g.nx = -dy / l; g.ny = dx / l;
      x0 = Math.min(x0, g.ax, g.bx); y0 = Math.min(y0, g.ay, g.by); x1 = Math.max(x1, g.ax, g.bx); y1 = Math.max(y1, g.ay, g.by);
    }
    this.minX = x0; this.minY = y0; this.maxX = x1; this.maxY = y1;
  }

  /** Kinematic: moves at this speed (m/s, degrees/s); whatever stands on it is carried along. */
  setVelocity(vx: number, vy: number, wDeg = 0) { this.vx = vx; this.vy = vy; this.w = wDeg * DEG; }
  /** Kinematic: sets the speed that brings it to this pose in `seconds` (call every frame for scripted motion). */
  driveTo(x: number, y: number, angleDeg = this.angle, seconds = 1 / 60) {
    const t = Math.max(1e-4, seconds);
    let da = angleDeg * DEG - this.rot;
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    this.vx = (x - this.x) / t; this.vy = (y - this.y) / t; this.w = da / t;
  }
  /** Jumps to a pose (no carrying). */
  setPose(x: number, y: number, angleDeg = this.angle) {
    const moved = this.kind === 'static';
    if (moved) this.world.unindex(this);
    this.x = x; this.y = y; this.rot = angleDeg * DEG; this.place();
    if (moved) this.world.index(this);
  }
  /** Lets go: it falls with gravity, tumbling, and no longer holds anything up. */
  drop(vx = 0, vy = 0, wDeg = 0) {
    if (this.kind === 'falling') return;
    if (this.kind === 'static') this.world.unindex(this);
    this.kind = 'falling'; this.solid = false; this.broken = true;
    this.vx = vx; this.vy = vy; this.w = wDeg * DEG;
    this.world.moving.add(this);
    this.world.events.push({ type: 'break', body: this });
  }
  /** Turns all its segments on or off. */
  setSolid(on: boolean) { this.solid = on; }
  remove() { this.world.remove(this); }
}

export interface WheelSpec {
  /** Where the wheel's centre sits at rest, in the chassis frame (x forward, y up). */
  x: number; y: number;
  radius: number;
  mass?: number;
  /** Suspension: spring frequency (Hz), damping ratio, travel up (compression) and down (m). */
  hz?: number; damping?: number; up?: number; down?: number;
  /** Grip (1 = normal). */
  friction?: number;
  /** Driven by the motor (default true). */
  drive?: boolean;
}

export interface VehicleSpec {
  x: number; y: number; angle?: number;
  /** Chassis mass (kg) and size [length, height] (m) for its inertia. */
  mass?: number; size?: Pt; inertia?: number;
  /** Collision circles of the chassis: [x, y, radius, tag]; tag 'head' marks the driver's head. */
  circles?: Array<[number, number, number, string?]>;
  wheels: WheelSpec[];
  /** Motor: top speed (m/s), torque (N·m per driven wheel), brake torque, reverse speed, rolling drag torque. */
  motor?: { speed?: number; torque?: number; brake?: number; reverse?: number; roll?: number };
  /** Tilt control: spin acceleration (degrees/s²) from `lean` in the air and on the ground, top tilt speed (degrees/s). */
  tilt?: { air?: number; ground?: number; max?: number };
  /** Air drag on the chassis per second (default 0.02). */
  drag?: number;
}

export interface Wheel2D {
  x: number; y: number;
  /** Spin angle in degrees (draw the wheel turned by it). */
  angle: number;
  /** Spin speed (rad/s, negative = rolling forward to the right). */
  spin: number;
  radius: number;
  grounded: boolean;
  /** Suspension travel from rest (m): negative = compressed. */
  travel: number;
  /** @internal */ vx: number; /** @internal */ vy: number; /** @internal */ rot: number; /** @internal */ hold: boolean;
  /** @internal */ spec: Required<WheelSpec>; /** @internal */ m: number; /** @internal */ I: number;
}

export type World2DEvent =
  | { type: 'land'; vehicle: Vehicle2D; air: number; spin: number; flips: number }
  | { type: 'head'; vehicle: Vehicle2D; body: Body2D }
  | { type: 'break'; body: Body2D };

export class Vehicle2D {
  x: number; y: number; rot: number;
  vx = 0; vy = 0; w = 0;
  m: number; I: number;
  circles: Array<[number, number, number, string]>;
  wheels: Wheel2D[];
  motor: { speed: number; torque: number; brake: number; reverse: number; roll: number };
  tilt: { air: number; ground: number; max: number };
  drag: number;
  /** Inputs: throttle -1 (brake, then reverse) .. 1 (gas); lean -1 (back) .. 1 (forward). */
  throttle = 0; lean = 0;
  /** Any wheel on the ground / seconds in the air / the head touched the ground this step / the chassis touched. */
  grounded = false; airTime = 0; headHit = false; bodyTouch = false;
  /** Total turn in the air since leaving the ground (degrees, + = backwards for a vehicle facing right). */
  airSpin = 0;
  /** Bodies a wheel stands on (this step). */
  standingOn: Body2D[] = [];
  removed = false;
  data: unknown = null;
  private wasGrounded = true;

  constructor(public world: World2D, s: VehicleSpec) {
    this.x = s.x; this.y = s.y; this.rot = (s.angle ?? 0) * DEG;
    this.m = s.mass ?? 200;
    const [L, H] = s.size ?? [2.4, 0.8];
    this.I = s.inertia ?? this.m * (L * L + H * H) / 12;
    this.circles = (s.circles ?? [[-L / 2 + 0.3, 0, 0.3], [L / 2 - 0.3, 0, 0.3], [0, H / 2, 0.3]]).map((c) => [c[0], c[1], c[2], c[3] ?? 'body']);
    this.motor = { speed: 14, torque: 500, brake: 900, reverse: 5, roll: 30, ...(s.motor ?? {}) };
    this.tilt = { air: 360, ground: 0, max: 220, ...(s.tilt ?? {}) };
    this.drag = s.drag ?? 0.02;
    this.wheels = s.wheels.map((w) => {
      const spec: Required<WheelSpec> = { mass: 20, hz: 4, damping: 0.6, up: 0.25, down: 0.2, friction: 1, drive: true, ...w };
      const p = this.toWorld(w.x, w.y);
      return { x: p[0], y: p[1], angle: 0, spin: 0, radius: w.radius, grounded: false, travel: 0, vx: 0, vy: 0, rot: 0, hold: false, spec, m: spec.mass, I: 0.5 * spec.mass * w.radius * w.radius };
    });
  }

  /** Turn in degrees (+ = nose up for a vehicle facing right). */
  get angle() { return this.rot / DEG; }
  /** Speed along the chassis (m/s, + = forward). */
  get speed() { return this.vx * Math.cos(this.rot) + this.vy * Math.sin(this.rot); }
  /** Spin speed in degrees per second. */
  get spinRate() { return this.w / DEG; }
  /** Lying on its back or side. */
  get upsideDown() { return Math.cos(this.rot) < -0.25; }

  control(throttle: number, lean = 0) { this.throttle = clamp(Number(throttle) || 0, -1, 1); this.lean = clamp(Number(lean) || 0, -1, 1); }

  /** A point of the chassis frame in the world. */
  toWorld(lx: number, ly: number): Pt {
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    return [this.x + c * lx - s * ly, this.y + s * lx + c * ly];
  }

  /** Puts it down somewhere, still (after a crash, at a checkpoint). */
  reset(x: number, y: number, angleDeg = 0) {
    this.x = x; this.y = y; this.rot = angleDeg * DEG; this.vx = this.vy = this.w = 0;
    for (const w of this.wheels) { const p = this.toWorld(w.spec.x, w.spec.y); w.x = p[0]; w.y = p[1]; w.vx = w.vy = 0; w.spin = 0; w.travel = 0; }
    this.airTime = 0; this.airSpin = 0; this.wasGrounded = true; this.headHit = false; this.bodyTouch = false;
    this.world.forget(this);
  }

  remove() { this.world.remove(this); }

  /** @internal Called once per world step after the substeps. */
  finishStep(dt: number, grounded: boolean) {
    this.grounded = grounded;
    if (!grounded && !this.bodyTouch) this.airTime += dt;
    if (grounded || this.bodyTouch) {
      if (!this.wasGrounded && this.airTime > 0.25) {
        const spin = this.airSpin;
        const flips = Math.floor((Math.abs(spin) + 40) / 360);
        this.world.events.push({ type: 'land', vehicle: this, air: Math.round(this.airTime * 100) / 100, spin: Math.round(spin), flips });
      }
      this.airTime = 0; this.airSpin = 0;
    }
    this.wasGrounded = grounded || this.bodyTouch;
    for (const w of this.wheels) w.angle = w.rot / DEG;
  }
}

interface Contact {
  /** 0 = chassis circle, 1 = wheel */
  kind: 0 | 1;
  v: Vehicle2D; wheel: Wheel2D | null; tag: string;
  seg: Seg;
  nx: number; ny: number; pen: number;
  px: number; py: number;   // contact point
  mu: number; bounce: number; vn0: number;
  ln: number; lt: number;
}

interface Loop { body: Body2D; cx: number; cy: number; r: number; entry: Seg[]; armed: Map<Vehicle2D, boolean> }

export class World2D {
  gravity: number;
  rate: number;
  iterations: number;
  time = 0;
  bodies = new Set<Body2D>();
  vehicles: Vehicle2D[] = [];
  /** Things that happened during the last step: { type: 'land' | 'head' | 'break', ... }. */
  events: World2DEvent[] = [];
  /** @internal */ moving = new Set<Body2D>();
  private grid = new Map<number, Seg[]>();
  private cell = 4;
  private stamp = 1;
  private loops: Loop[] = [];
  private acc = 0;

  constructor(o: World2DOptions = {}) {
    this.gravity = o.gravity ?? 9.81;
    this.rate = o.rate ?? 480;
    this.iterations = o.iterations ?? 2;
  }

  // ---------- building ----------

  /** Static ground: a polyline, solid on its left side (above, for points going left to right). */
  addGround(points: Pt[], o: BodyOptions = {}): Body2D { return this.addBody(points, { ...o, kind: 'static' }); }

  /** Any body: static, kinematic (moved by its velocity), hinge (turns about x,y) or falling. */
  addBody(points: Pt[], o: BodyOptions = {}): Body2D {
    const b = new Body2D(this, points, o);
    this.bodies.add(b);
    if (b.kind === 'static') this.index(b); else this.moving.add(b);
    return b;
  }

  /** A box (centre x,y, width, height, turned), solid all round. */
  addBox(x: number, y: number, w: number, h: number, o: BodyOptions = {}): Body2D {
    const hw = w / 2, hh = h / 2;
    // Clockwise, so the left side of each edge is outside.
    return this.addBody([[-hw, -hh], [-hw, hh], [hw, hh], [hw, -hh]], { ...o, x, y, closed: true });
  }

  /**
   * A loop-the-loop of radius r standing on the ground at its bottom (cx, cy - r), driven left to
   * right. The inside is solid; its lower right quarter steps aside once a vehicle has gone over the
   * top so it can drive out, and comes back once it has left.
   */
  addLoop(cx: number, cy: number, r: number, o: BodyOptions = {}): Body2D {
    const n = Math.max(24, Math.round(r * 10));
    const pts: Pt[] = [];
    // Counter-clockwise from the bottom all the way round to just left of it (the inside is the left side).
    const a0 = -Math.PI / 2, a1 = -Math.PI / 2 + 2 * Math.PI - 0.12;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const body = this.addBody(pts, { ...o, kind: 'static', x: cx, y: cy, tag: o.tag ?? 'loop' });
    const entry = body.segs.filter((s) => { const mx = (s.lax + s.lbx) / 2, my = (s.lay + s.lby) / 2; return mx > 0 && my < r * 0.15; });
    this.loops.push({ body, cx, cy, r, entry, armed: new Map() });
    return body;
  }

  addVehicle(spec: VehicleSpec): Vehicle2D { const v = new Vehicle2D(this, spec); this.vehicles.push(v); return v; }

  remove(x: Body2D | Vehicle2D) {
    if (x instanceof Vehicle2D) { x.removed = true; this.vehicles = this.vehicles.filter((v) => v !== x); return; }
    if (x.removed) return;
    x.removed = true;
    if (x.kind === 'static') this.unindex(x);
    this.bodies.delete(x); this.moving.delete(x);
    this.loops = this.loops.filter((l) => l.body !== x);
  }

  /** @internal */
  index(b: Body2D) {
    for (const s of b.segs) this.cellsOf(Math.min(s.ax, s.bx), Math.min(s.ay, s.by), Math.max(s.ax, s.bx), Math.max(s.ay, s.by), (k) => {
      let list = this.grid.get(k); if (!list) { list = []; this.grid.set(k, list); } list.push(s);
    });
  }
  /** @internal */
  unindex(b: Body2D) {
    for (const s of b.segs) this.cellsOf(Math.min(s.ax, s.bx), Math.min(s.ay, s.by), Math.max(s.ax, s.bx), Math.max(s.ay, s.by), (k) => {
      const list = this.grid.get(k); if (!list) return;
      const i = list.indexOf(s); if (i >= 0) list.splice(i, 1);
      if (!list.length) this.grid.delete(k);
    });
  }
  private cellsOf(x0: number, y0: number, x1: number, y1: number, fn: (k: number) => void) {
    const c = this.cell;
    const i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(i * 131071 + j);
  }

  /** Segments whose box comes near a box (deduplicated). */
  private near(x0: number, y0: number, x1: number, y1: number, out: Seg[]) {
    out.length = 0;
    const st = ++this.stamp;
    this.cellsOf(x0, y0, x1, y1, (k) => {
      const list = this.grid.get(k); if (!list) return;
      for (const s of list) if (s.mark !== st) { s.mark = st; out.push(s); }
    });
    for (const b of this.moving) {
      if (!b.solid || b.maxX < x0 || b.minX > x1 || b.maxY < y0 || b.minY > y1) continue;
      for (const s of b.segs) out.push(s);
    }
    return out;
  }

  // ---------- queries ----------

  /** The first ground hit along a line: { x, y, nx, ny, body, t } or null. Two-sided, ignores broken pieces. */
  raycast(x0: number, y0: number, x1: number, y1: number): { x: number; y: number; nx: number; ny: number; body: Body2D; t: number } | null {
    const segs: Seg[] = [];
    this.near(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), segs);
    const dx = x1 - x0, dy = y1 - y0;
    let best: { x: number; y: number; nx: number; ny: number; body: Body2D; t: number } | null = null;
    for (const s of segs) {
      if (!s.enabled || !s.body.solid) continue;
      const ex = s.bx - s.ax, ey = s.by - s.ay;
      const den = cross(dx, dy, ex, ey);
      if (Math.abs(den) < 1e-12) continue;
      const t = cross(s.ax - x0, s.ay - y0, ex, ey) / den;
      const u = cross(s.ax - x0, s.ay - y0, dx, dy) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      if (!best || t < best.t) best = { x: x0 + dx * t, y: y0 + dy * t, nx: s.nx, ny: s.ny, body: s.body, t };
    }
    return best;
  }

  /** Height of the highest ground under x (looking down from `top`), or null over a gap. */
  groundAt(x: number, top = 1000, bottom = -1000): number | null {
    const h = this.raycast(x, top, x, bottom);
    return h ? h.y : null;
  }

  // ---------- stepping ----------

  /** Moves everything on by dt seconds (in fixed small steps; the remainder carries over). */
  step(dt: number) {
    this.events = [];
    for (const b of this.bodies) { b._load = 0; b._touch = false; }
    for (const v of this.vehicles) { v.headHit = false; v.bodyTouch = false; v.standingOn = []; for (const w of v.wheels) w.grounded = false; }
    const h = 1 / this.rate;
    this.acc += Math.min(Math.max(0, dt), 0.1);
    let n = 0;
    const grounded = new Map<Vehicle2D, boolean>();
    while (this.acc >= h - 1e-9 && n < 64) {
      this.acc -= h; n++;
      this.substep(h, grounded);
    }
    const span = Math.max(1e-6, n * h);
    for (const b of this.bodies) {
      b.touching = b._touch; b.load = b._load / span;
      if (b._touch) b.touchTime += span;
      if (b.breakAfter > 0 && !b.broken && b.touchTime >= b.breakAfter) b.drop(0, -0.5, 25);
    }
    for (const v of this.vehicles) v.finishStep(span, !!grounded.get(v));
    this.updateLoops();
  }

  private updateLoops() {
    for (const l of this.loops) for (const v of this.vehicles) {
      const dx = v.x - l.cx, dy = v.y - l.cy, d = Math.hypot(dx, dy);
      let armed = l.armed.get(v) ?? false;
      // Over the top and coming down the left side: open the way out.
      if (!armed && d < l.r && dx < -l.r * 0.2 && dy > -l.r * 0.2 && v.x < l.cx) armed = true;
      // Left the loop: close it again.
      if (armed && (dx > l.r + 1.5 || d > l.r + 6)) armed = false;
      l.armed.set(v, armed);
      const anyArmed = [...l.armed.values()].some(Boolean);
      for (const s of l.entry) s.enabled = !anyArmed;
    }
  }

  private segBuf: Seg[] = [];
  /** Per circle: the segments it overlapped last step and those it is passing through. */
  private memory = new WeakMap<object, { prev: Set<Seg>; pass: Set<Seg> }>();
  /** @internal Forgets what a vehicle's circles were passing through (after a teleport). */
  forget(v: Vehicle2D) { for (const w of v.wheels) this.memory.delete(w); for (const c of v.circles) this.memory.delete(c); }
  private contacts: Contact[] = [];

  private substep(h: number, grounded: Map<Vehicle2D, boolean>) {
    this.time += h;
    const g = this.gravity;
    // Moving bodies follow their velocity; hinges also spring and damp; falling ones fall.
    for (const b of this.moving) {
      if (b.kind === 'falling') b.vy -= g * h;
      if (b.kind === 'hinge') {
        b.w -= b.spring * (b.rot - b.rest) * h;
        b.w *= Math.max(0, 1 - b.damping * h);
      }
    }
    // Forces on the vehicles: gravity, springs, drag, tilt.
    for (const v of this.vehicles) {
      v.vy -= g * h;
      const k = Math.exp(-v.drag * h); v.vx *= k; v.vy *= k;
      const touching = v.grounded || v.bodyTouch;
      const tiltAcc = (touching ? v.tilt.ground : v.tilt.air) * DEG;
      if (tiltAcc > 0 && v.lean !== 0) {
        const want = -v.lean * v.tilt.max * DEG;   // lean forward = clockwise (nose down)
        const dw = -v.lean * tiltAcc * h;
        if ((dw > 0 && v.w < want) || (dw < 0 && v.w > want)) v.w = dw > 0 ? Math.min(want, v.w + dw) : Math.max(want, v.w + dw);
      }
      const c = Math.cos(v.rot), s = Math.sin(v.rot);
      for (const w of v.wheels) {
        w.vy -= g * h;
        const sp = w.spec;
        // Suspension spring along the chassis' down axis.
        const ax = v.x + c * sp.x - s * sp.y, ay = v.y + s * sp.x + c * sp.y;
        const ux = s, uy = -c;                     // down in the chassis frame
        const dx = w.x - ax, dy = w.y - ay;
        const x = dx * ux + dy * uy;
        const rx = w.x - v.x, ry = w.y - v.y;
        const su = cross(rx, ry, ux, uy);
        const xdot = (w.vx - v.vx) * ux + (w.vy - v.vy) * uy - v.w * su;
        const share = v.m / v.wheels.length, om = 2 * Math.PI * sp.hz;
        const F = -share * om * om * x - 2 * share * sp.damping * om * xdot;
        const J = F * h;
        w.vx += J * ux / w.m; w.vy += J * uy / w.m;
        v.vx -= J * ux / v.m; v.vy -= J * uy / v.m; v.w -= J * su / v.I;
        w.travel = x;
      }
    }
    // Contacts.
    const cs = this.contacts; cs.length = 0;
    for (const v of this.vehicles) {
      for (const w of v.wheels) this.collide(v, w, w, w.x, w.y, w.radius, 'wheel', cs);
      const c = Math.cos(v.rot), s = Math.sin(v.rot);
      for (const circle of v.circles) { const [lx, ly, r, tag] = circle; this.collide(v, circle, null, v.x + c * lx - s * ly, v.y + s * lx + c * ly, r, tag, cs); }
    }
    for (const ct of cs) {
      const [vx, vy] = this.relVel(ct);
      ct.vn0 = vx * ct.nx + vy * ct.ny;
    }
    // Solve.
    for (let it = 0; it < this.iterations; it++) {
      for (const v of this.vehicles) this.solveJoints(v, h);
      for (const ct of cs) this.solveContact(ct, h);
    }
    // Integrate.
    for (const v of this.vehicles) {
      v.x += v.vx * h; v.y += v.vy * h;
      const dr = v.w * h;
      v.rot += dr;
      for (const w of v.wheels) { w.x += w.vx * h; w.y += w.vy * h; w.rot += w.spin * h; }
      let any = false;
      for (const w of v.wheels) if (w.grounded) any = true;
      if (any) grounded.set(v, true);
      if (!any && !v.bodyTouch) v.airSpin += dr / DEG;
    }
    for (const b of this.moving) {
      if (b.kind === 'static') continue;
      b.x += b.vx * h; b.y += b.vy * h;
      let r = b.rot + b.w * h;
      if (b.kind === 'hinge' && b.limit) {
        if (r < b.limit[0]) { r = b.limit[0]; if (b.w < 0) b.w = 0; }
        if (r > b.limit[1]) { r = b.limit[1]; if (b.w > 0) b.w = 0; }
      }
      b.rot = r;
      b.place();
      if (b.kind === 'falling' && b.y < -500) this.remove(b);
    }
  }

  /** Contacts of one circle with the ground near it. */
  /**
   * Contacts of one circle with the ground near it. `key` identifies the circle across steps: a
   * one-sided segment it first overlapped from behind (or from the side, next to one it is passing
   * through) lets it through until it no longer overlaps.
   */
  private collide(v: Vehicle2D, key: object, wheel: Wheel2D | null, cx: number, cy: number, r: number, tag: string, out: Contact[]) {
    let mem = this.memory.get(key);
    if (!mem) { mem = { prev: new Set(), pass: new Set() }; this.memory.set(key, mem); }
    const segs = this.near(cx - r - 0.05, cy - r - 0.05, cx + r + 0.05, cy + r + 0.05, this.segBuf);
    const now = new Set<Seg>();
    const found: Array<{ s: Seg; t: number; d: number; dx: number; dy: number; sd: number; qx: number; qy: number }> = [];
    for (const s of segs) {
      if (!s.enabled || !s.body.solid) continue;
      const ex = s.bx - s.ax, ey = s.by - s.ay, l2 = ex * ex + ey * ey;
      const t = clamp(((cx - s.ax) * ex + (cy - s.ay) * ey) / l2, 0, 1);
      const qx = s.ax + ex * t, qy = s.ay + ey * t;
      const dx = cx - qx, dy = cy - qy;
      const d = Math.hypot(dx, dy);
      if (d >= r) continue;
      now.add(s);
      const sd = (cx - s.ax) * s.nx + (cy - s.ay) * s.ny;
      if (!s.body.twoSided) {
        if (mem.pass.has(s)) continue;
        // First touch across the middle of the segment from (nearly) behind: it came through the back.
        if (!mem.prev.has(s) && t > 0 && t < 1 && sd < r * 0.25) { mem.pass.add(s); continue; }
      }
      found.push({ s, t, d, dx, dy, sd, qx, qy });
    }
    for (const x of mem.pass) if (!now.has(x)) mem.pass.delete(x);
    const near = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) < 1e-6 && Math.abs(ay - by) < 1e-6;
    for (const { s, t, d, dx, dy, sd, qx, qy } of found) {
      let nx: number, ny: number, pen: number;
      if (!s.body.twoSided) {
        // First touch on the end it shares with a segment it is passing through: let it through too.
        if (!mem.prev.has(s) && (t <= 0 || t >= 1)) {
          let shared = false;
          for (const p of mem.pass) if (p.body === s.body && (near(p.ax, p.ay, qx, qy) || near(p.bx, p.by, qx, qy))) { shared = true; break; }
          if (shared) { mem.pass.add(s); continue; }
        }
        if (sd < -r * 0.35) continue;
        if (sd < 1e-4) {
          if (t <= 0 || t >= 1) continue;
          nx = s.nx; ny = s.ny; pen = r - sd;
        } else {
          nx = dx / d; ny = dy / d; pen = r - d;
          // Round a corner only from the front.
          if ((t <= 0 || t >= 1) && nx * s.nx + ny * s.ny < 0.2) continue;
        }
      } else {
        const ox = d < 1e-6 ? s.nx : dx, oy = d < 1e-6 ? s.ny : dy;
        const dl = Math.hypot(ox, oy) || 1;
        nx = ox / dl; ny = oy / dl; pen = r - d;
      }
      out.push({
        kind: wheel ? 1 : 0, v, wheel, tag, seg: s, nx, ny, pen, px: cx - nx * r, py: cy - ny * r,
        mu: (wheel ? wheel.spec.friction : 0.6) * s.body.friction, bounce: s.body.bounce, vn0: 0, ln: 0, lt: 0,
      });
    }
    mem.prev = now;
  }

  /** Velocity of the circle's point relative to the ground's point at a contact. */
  private relVel(ct: Contact): [number, number] {
    const v = ct.v, b = ct.seg.body;
    let ax: number, ay: number;
    if (ct.wheel) {
      const w = ct.wheel, rx = ct.px - w.x, ry = ct.py - w.y;
      ax = w.vx - w.spin * ry; ay = w.vy + w.spin * rx;
    } else {
      const rx = ct.px - v.x, ry = ct.py - v.y;
      ax = v.vx - v.w * ry; ay = v.vy + v.w * rx;
    }
    let bx = 0, by = 0;
    if (b.kind === 'kinematic' || b.kind === 'hinge') {
      const rx = ct.px - b.x, ry = ct.py - b.y;
      bx = b.vx - b.w * ry; by = b.vy + b.w * rx;
    }
    return [ax - bx, ay - by];
  }

  /** Applies an impulse (px, py) at the contact: + to the vehicle part, - to the hinge. */
  private applyContact(ct: Contact, px: number, py: number, hingeOn: boolean) {
    if (ct.wheel) {
      const w = ct.wheel, rx = ct.px - w.x, ry = ct.py - w.y;
      w.vx += px / w.m; w.vy += py / w.m; w.spin += cross(rx, ry, px, py) / w.I;
    } else {
      const v = ct.v, rx = ct.px - v.x, ry = ct.py - v.y;
      v.vx += px / v.m; v.vy += py / v.m; v.w += cross(rx, ry, px, py) / v.I;
    }
    const b = ct.seg.body;
    if (hingeOn) b.w -= cross(ct.px - b.x, ct.py - b.y, px, py) / b.inertia;
  }

  private massAlong(ct: Contact, nx: number, ny: number): { k: number; hinge: boolean } {
    let k: number;
    if (ct.wheel) { const w = ct.wheel; const rn = cross(ct.px - w.x, ct.py - w.y, nx, ny); k = 1 / w.m + rn * rn / w.I; }
    else { const v = ct.v; const rn = cross(ct.px - v.x, ct.py - v.y, nx, ny); k = 1 / v.m + rn * rn / v.I; }
    const b = ct.seg.body;
    let hinge = false;
    if (b.kind === 'hinge') {
      const rb = cross(ct.px - b.x, ct.py - b.y, nx, ny);
      // Pressed against an end stop, the plank holds like solid ground.
      const torque = -rb;   // turn the plank takes from a push along +n on the vehicle
      const atMin = b.limit && b.rot <= b.limit[0] + 1e-4 && torque < 0;
      const atMax = b.limit && b.rot >= b.limit[1] - 1e-4 && torque > 0;
      if (!atMin && !atMax) { k += rb * rb / b.inertia; hinge = true; }
    }
    return { k, hinge };
  }

  private solveContact(ct: Contact, h: number) {
    const [rvx, rvy] = this.relVel(ct);
    const vn = rvx * ct.nx + rvy * ct.ny;
    const { k, hinge } = this.massAlong(ct, ct.nx, ct.ny);
    let target = Math.min(3, (0.25 / h) * Math.max(0, ct.pen - 0.004));
    if (ct.bounce > 0 && ct.vn0 < -1) target = Math.max(target, -ct.bounce * ct.vn0);
    let dl = (target - vn) / k;
    const ln = Math.max(0, ct.ln + dl); dl = ln - ct.ln; ct.ln = ln;
    if (dl !== 0) this.applyContact(ct, ct.nx * dl, ct.ny * dl, hinge);
    // Friction along the surface.
    const tx = -ct.ny, ty = ct.nx;
    const [svx, svy] = this.relVel(ct);
    const vt = svx * tx + svy * ty;
    const kt = this.massAlong(ct, tx, ty);
    let dt = -vt / kt.k;
    const max = ct.mu * ct.ln;
    const lt = clamp(ct.lt + dt, -max, max); dt = lt - ct.lt; ct.lt = lt;
    if (dt !== 0) this.applyContact(ct, tx * dt, ty * dt, kt.hinge);
    // Bookkeeping.
    if (ct.ln > 0) {
      const b = ct.seg.body; b._touch = true; b._load += dl > 0 ? dl : 0;
      if (ct.wheel) { if (!ct.wheel.grounded) { ct.wheel.grounded = true; if (!ct.v.standingOn.includes(b)) ct.v.standingOn.push(b); } }
      else {
        ct.v.bodyTouch = true;
        if (ct.tag === 'head' && !ct.v.headHit) { ct.v.headHit = true; this.events.push({ type: 'head', vehicle: ct.v, body: b }); }
      }
    }
  }

  private solveJoints(v: Vehicle2D, h: number) {
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    const px = c, py = s;          // forward axis (the wheel may not move along it)
    const ux = s, uy = -c;         // down axis (the spring's)
    for (const w of v.wheels) {
      const sp = w.spec;
      const ax = v.x + c * sp.x - s * sp.y, ay = v.y + s * sp.x + c * sp.y;
      const dx = w.x - ax, dy = w.y - ay;
      const rx = w.x - v.x, ry = w.y - v.y;
      // Stay on the axis.
      {
        const sP = cross(rx, ry, px, py);
        const C = dx * px + dy * py;
        const cdot = (w.vx - v.vx) * px + (w.vy - v.vy) * py - v.w * sP;
        const k = 1 / w.m + 1 / v.m + sP * sP / v.I;
        const l = -(cdot + (0.2 / h) * C) / k;
        w.vx += l * px / w.m; w.vy += l * py / w.m;
        v.vx -= l * px / v.m; v.vy -= l * py / v.m; v.w -= l * sP / v.I;
      }
      // End stops of the spring.
      {
        const x = dx * ux + dy * uy;
        const sU = cross(rx, ry, ux, uy);
        const k = 1 / w.m + 1 / v.m + sU * sU / v.I;
        const cdot = (w.vx - v.vx) * ux + (w.vy - v.vy) * uy - v.w * sU;
        let l = 0;
        if (x < -sp.up) l = Math.max(0, -(cdot - (0.2 / h) * (-sp.up - x)) / k);
        else if (x > sp.down) l = Math.min(0, -(cdot + (0.2 / h) * (x - sp.down)) / k);
        if (l !== 0) {
          w.vx += l * ux / w.m; w.vy += l * uy / w.m;
          v.vx -= l * ux / v.m; v.vy -= l * uy / v.m; v.w -= l * sU / v.I;
        }
      }
      // Motor / brake between the wheel and the chassis (forward rolling = negative spin).
      {
        const m = v.motor, r = w.radius;
        const fwd = v.speed;
        let target = 0, torque = m.roll;
        // No throttle and (nearly) still: hold the wheels (until the throttle moves again), so it stays put
        // on a slope or rides a moving platform.
        if (v.throttle !== 0) w.hold = false;
        else if (Math.abs(w.spin - v.w) * r < 1.5) w.hold = true;
        if (w.hold) torque = m.brake;
        if (v.throttle > 0 && sp.drive) { target = -m.speed / r; torque = m.torque * v.throttle; }
        else if (v.throttle < 0) {
          if (fwd > 0.6) { target = 0; torque = m.brake * -v.throttle; }
          else if (sp.drive) { target = m.reverse / r; torque = m.torque * -v.throttle; }
          else { target = 0; torque = m.brake * -v.throttle; }
        }
        if (torque > 0) {
          const rel = w.spin - v.w;
          const k = 1 / w.I + 1 / v.I;
          let l = (target - rel) / k;
          const max = torque * h / this.iterations;
          l = clamp(l, -max, max);
          w.spin += l / w.I; v.w -= l / v.I;
        }
      }
    }
  }
}

/** A side-view physics world for wheeled vehicles (the script API's game.world2d). */
export function createWorld2D(o: World2DOptions = {}): World2D { return new World2D(o); }
