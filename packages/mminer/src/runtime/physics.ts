/**
 * mMiner light physics: enough for casual games without a 1 MB physics engine.
 *
 * Bodies are boxes (axis-aligned, or oriented when the object is rotated), spheres or vertical
 * capsules. Dynamics get gravity, drag, bounce and friction against statics, kinematics and the
 * floor plane. Triggers report enter/exit. Dynamic bodies can tumble (angular velocity from
 * off-centre impacts, spin damping) and can hang on a hinge (a pin around a fixed point).
 * A sort-and-sweep broadphase keeps big levels cheap. All units are metres and seconds; +Y is up.
 */
import type { BodyType, ColliderShape, Vec3 } from '../core/schema';
import { solveRope, type Rope } from './rope';

export type Quat = [number, number, number, number];

export interface Pin {
  /** The fixed world point the body swings around. */
  anchor: Vec3;
  /** The same point in the body's own frame, relative to the collider centre. */
  local: Vec3;
}

export interface Body {
  id: string;
  type: BodyType;
  shape: ColliderShape;
  pos: Vec3;            // centre of the collider (world)
  half: Vec3;           // box half extents (in the body's own frame; world when not rotated)
  radius: number;       // sphere / capsule radius
  height: number;       // capsule total height
  vel: Vec3;
  mass: number;
  bounce: number;
  friction: number;
  drag: number;
  gravityScale: number;
  lockZ: boolean;
  enabled: boolean;
  /** Set by the owner each frame for kinematics (so pushes know the motion). */
  kinematicVel: Vec3;
  /** true while touching the floor or a static below. */
  grounded: boolean;
  /** Collision pairs this frame (ids). */
  touching: Set<string>;
  userData?: unknown;
  /** World orientation (quaternion x, y, z, w). Set it with setBodyRotation. Boxes collide as rotated. */
  rot?: Quat;
  /** Dynamic only: the body turns from off-centre hits and keeps spinning (angVel, radians per second). */
  tumble?: boolean;
  angVel?: Vec3;
  /** Spin slowdown per second (0 = spins forever). */
  angDamp?: number;
  /** Dynamic only: hangs on a hinge and swings around `pin.anchor`. */
  pin?: Pin | null;
  /** Dynamic only: hangs on a rope from `rope.anchor` (taut at `rope.length`, slack when closer; see rope.ts). */
  rope?: Rope | null;
  /** Internal: rotation matrix (row-major, world = m * local) and whether it is a true oblique rotation. */
  _m?: number[];
  _obb?: boolean;
  /** Internal (owner side): the orientation last written to the visual, to notice script rotations. */
  _wq?: Quat;
}

export interface Contact { a: Body; b: Body; normal: Vec3; depth: number; }

export interface PhysicsEvents {
  collide(a: Body, b: Body, normal: Vec3, speed: number): void;
  enter(body: Body, trigger: Body): void;
  exit(body: Body, trigger: Body): void;
  land(body: Body, speed: number): void;
}

const EPS = 1e-6;
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const MAX_SPIN = 40; // rad/s

// ---------- rotation helpers ----------

/** Row-major rotation matrix from a quaternion. */
export function matFromQuat(x: number, y: number, z: number, w: number): number[] {
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

/**
 * Sets a body's world orientation. Cheap when nothing changed. Rotations by multiples of 90°
 * keep the axis-aligned fast path (the box extents are swapped instead).
 */
export function setBodyRotation(b: Body, x: number, y: number, z: number, w: number) {
  const r = b.rot;
  if (r && b._m && r[0] === x && r[1] === y && r[2] === z && r[3] === w) return;
  if (r) { r[0] = x; r[1] = y; r[2] = z; r[3] = w; } else b.rot = [x, y, z, w];
  refreshFrame(b);
}

function refreshFrame(b: Body) {
  const q = b.rot ?? [0, 0, 0, 1];
  const m = matFromQuat(q[0], q[1], q[2], q[3]);
  b._m = m;
  let oblique = false;
  for (let i = 0; i < 9; i++) { const a = Math.abs(m[i]); if (a > 1e-4 && a < 1 - 1e-4) { oblique = true; break; } }
  b._obb = oblique;
}

function M(b: Body): number[] { return b._m ?? IDENT; }

/** A collider offset (object frame) turned by the body's rotation. */
export function rotatedOffset(b: Body, off: Vec3): Vec3 {
  if (!b._m || (off[0] === 0 && off[1] === 0 && off[2] === 0)) return off;
  return toWorld(b._m, off[0], off[1], off[2]);
}

/** A point given in the body's own frame (from its centre) in world space. */
export function bodyPointToWorld(b: Body, local: Vec3): Vec3 {
  const w = toWorld(M(b), local[0], local[1], local[2]);
  return [b.pos[0] + w[0], b.pos[1] + w[1], b.pos[2] + w[2]];
}

/** A world point in the body's own frame (from its centre). */
export function worldPointToBody(b: Body, p: Vec3): Vec3 {
  return toLocal(M(b), p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2]);
}

/** Local vector → world. */
function toWorld(m: number[], x: number, y: number, z: number): Vec3 {
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}
/** World vector → local (transpose). */
function toLocal(m: number[], x: number, y: number, z: number): Vec3 {
  return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
}

/** World-space half extents of a body's bounding box. */
export function worldExtents(b: Body): Vec3 {
  if (b.shape === 'sphere') return [b.radius, b.radius, b.radius];
  if (b.shape === 'capsule') return [b.radius, Math.max(b.radius, b.height / 2), b.radius];
  const m = b._m;
  if (!m) return b.half;
  const h = b.half;
  return [
    Math.abs(m[0]) * h[0] + Math.abs(m[1]) * h[1] + Math.abs(m[2]) * h[2],
    Math.abs(m[3]) * h[0] + Math.abs(m[4]) * h[1] + Math.abs(m[5]) * h[2],
    Math.abs(m[6]) * h[0] + Math.abs(m[7]) * h[1] + Math.abs(m[8]) * h[2],
  ];
}

/** The 8 world corners of a box body. */
export function boxCorners(b: Body): Vec3[] {
  const m = M(b), h = b.half, out: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    const lx = i & 1 ? h[0] : -h[0], ly = i & 2 ? h[1] : -h[1], lz = i & 4 ? h[2] : -h[2];
    const w = toWorld(m, lx, ly, lz);
    out.push([b.pos[0] + w[0], b.pos[1] + w[1], b.pos[2] + w[2]]);
  }
  return out;
}

function cross(a: Vec3, b: Vec3): Vec3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a: Vec3, b: Vec3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

export function isTumbler(b: Body) { return b.type === 'dynamic' && (!!b.tumble || !!b.pin); }

/** Principal moments of inertia in the body's own frame. */
function inertia(b: Body): Vec3 {
  const m = Math.max(b.mass, 0.01);
  if (b.shape === 'sphere') { const i = 0.4 * m * b.radius * b.radius; return [i, i, i]; }
  const h: Vec3 = b.shape === 'box' ? b.half : [b.radius, b.height / 2, b.radius];
  const x2 = h[0] * h[0], y2 = h[1] * h[1], z2 = h[2] * h[2];
  return [Math.max(m * (y2 + z2) / 3, 1e-4), Math.max(m * (x2 + z2) / 3, 1e-4), Math.max(m * (x2 + y2) / 3, 1e-4)];
}

/** Inverse world inertia applied to a vector (zero for bodies that do not turn). 2D bodies turn about Z only. */
function invInertia(b: Body, v: Vec3): Vec3 {
  if (!isTumbler(b)) return [0, 0, 0];
  const I = inertia(b);
  if (b.lockZ) return [0, 0, v[2] / I[2]];
  const m = M(b);
  const l = toLocal(m, v[0], v[1], v[2]);
  return toWorld(m, l[0] / I[0], l[1] / I[1], l[2] / I[2]);
}

function invMass(b: Body) { return b.type === 'dynamic' ? 1 / Math.max(b.mass, 0.01) : 0; }

/** Velocity of a body's point at offset r from its centre. */
function velAt(b: Body, r: Vec3): Vec3 {
  const v: Vec3 = b.type === 'dynamic' ? [b.vel[0], b.vel[1], b.vel[2]] : b.type === 'kinematic' ? [b.kinematicVel[0], b.kinematicVel[1], b.kinematicVel[2]] : [0, 0, 0];
  if (isTumbler(b) && b.angVel) { const w = cross(b.angVel, r); v[0] += w[0]; v[1] += w[1]; v[2] += w[2]; }
  return v;
}

/** How much an impulse along n at r is "softened" by turning. */
function angTerm(b: Body, r: Vec3, n: Vec3) {
  if (!isTumbler(b)) return 0;
  const w = invInertia(b, cross(r, n));
  return dot(n, cross(w, r));
}

function applyImpulse(b: Body, r: Vec3, P: Vec3) {
  if (b.type !== 'dynamic') return;
  const im = invMass(b);
  b.vel[0] += P[0] * im; b.vel[1] += P[1] * im; b.vel[2] += P[2] * im;
  if (isTumbler(b)) {
    const w = invInertia(b, cross(r, P));
    const av = b.angVel ?? (b.angVel = [0, 0, 0]);
    av[0] += w[0]; av[1] += w[1]; av[2] += w[2];
  }
}

/**
 * Does a set of contact points (lever arms from the centre) hold the body up, rather than balancing it
 * on one edge? The centre must lie between the points along each direction of the surface.
 */
function stableSupport(rs: Vec3[], n: Vec3, lockZ: boolean, size: number) {
  if (rs.length < 2) return false;
  const t1 = Math.abs(n[2]) < 0.9 ? cross(n, [0, 0, 1]) : cross(n, [1, 0, 0]);
  const l1 = Math.hypot(t1[0], t1[1], t1[2]) || 1;
  const tans: Vec3[] = [[t1[0] / l1, t1[1] / l1, t1[2] / l1]];
  if (!lockZ) tans.push(cross(n, tans[0]));
  const eps = 0.05 * size;
  for (const t of tans) {
    let lo = Infinity, hi = -Infinity;
    for (const r of rs) { const d = dot(r, t); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    if (lo > -eps || hi < eps) return false;
  }
  return true;
}

function inv3(k: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = k;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const s = 1 / det;
  return [A * s, -(b * i - c * h) * s, (b * f - c * e) * s, B * s, (a * i - c * g) * s, -(a * f - c * d) * s, C * s, -(a * h - b * g) * s, (a * e - b * d) * s];
}

// ---------- world ----------

export class PhysicsWorld {
  bodies = new Map<string, Body>();
  gravity = 9.81;
  floorY: number | null = 0;
  floorBounce = 0.3;
  floorFriction = 0.6;
  /** Sort-and-sweep broadphase (false = check every pair, kept for comparison tests). */
  broadphase = true;
  /**
   * A 2D scene: z is layering only, so contacts ignore it (no z overlap test, never pushed along z).
   * Two bodies that both lock z are treated the same way in 3D scenes.
   */
  flat2d = false;
  /** Pairs that reached the narrow phase in the last step (for tests and the stats). */
  lastPairChecks = 0;
  private prevTouch = new Map<string, Set<string>>();
  private boxes = new Float64Array(0);

  constructor(public events: Partial<PhysicsEvents> = {}) {}

  add(b: Body) { this.bodies.set(b.id, b); }
  remove(id: string) { this.bodies.delete(id); this.prevTouch.delete(id); }
  get(id: string) { return this.bodies.get(id); }

  step(dt: number) {
    if (dt <= 0) return;
    dt = Math.min(dt, 1 / 20);
    const list = [...this.bodies.values()].filter((b) => b.enabled && b.type !== 'none');
    for (const b of list) {
      b.touching.clear();
      if (b.type !== 'dynamic') continue;
      const tumbles = isTumbler(b);
      b.vel[1] -= this.gravity * b.gravityScale * dt;
      if (b.drag > 0) {
        const k = Math.max(0, 1 - b.drag * dt);
        b.vel[0] *= k; b.vel[1] *= k; b.vel[2] *= k;
      }
      if (tumbles) this.spinStep(b, dt);
      b.pos[0] += b.vel[0] * dt;
      b.pos[1] += b.vel[1] * dt;
      if (!b.lockZ) b.pos[2] += b.vel[2] * dt; else { b.vel[2] = 0; }
      if (b.pin) this.snapPin(b);
      if (b.rope) solveRope(b);
      const wasGrounded = b.grounded;
      b.grounded = false;
      // Floor plane
      if (this.floorY !== null) {
        if (tumbles) this.floorTumbler(b, wasGrounded);
        else {
          const bottom = this.bottomOf(b);
          if (bottom < this.floorY) {
            const speed = -b.vel[1];
            b.pos[1] += this.floorY - bottom;
            if (b.vel[1] < 0) {
              b.vel[1] = speed > 0.8 ? speed * Math.max(b.bounce, 0) : 0;
              const f = Math.max(0, 1 - this.floorFriction * b.friction * 4 * dt);
              b.vel[0] *= f; b.vel[2] *= f;
            }
            if (Math.abs(b.vel[1]) < 0.05) { b.vel[1] = 0; b.grounded = true; }
            if (!wasGrounded && speed > 0.3) this.events.land?.(b, speed);
          }
        }
      }
    }
    // Pairs
    const touchNow = new Map<string, Set<string>>();
    const visit = (a: Body, b: Body) => {
      const c = this.contact(a, b);
      if (!c) return;
      if (a.type === 'trigger' || b.type === 'trigger') {
        const [body, trig] = a.type === 'trigger' ? [b, a] : [a, b];
        if (!touchNow.has(body.id)) touchNow.set(body.id, new Set());
        touchNow.get(body.id)!.add(trig.id);
        if (!this.prevTouch.get(body.id)?.has(trig.id)) this.events.enter?.(body, trig);
        return;
      }
      a.touching.add(b.id); b.touching.add(a.id);
      if (isTumbler(a) || isTumbler(b)) this.resolveRigid(a, b, c);
      else this.resolve(a, b, c);
    };
    const n = list.length;
    let checks = 0;
    if (!this.broadphase) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (!pairWanted(list[i], list[j])) continue;
          checks++;
          visit(list[i], list[j]);
        }
      }
    } else {
      const pairs = this.candidatePairs(list);
      checks = pairs.length;
      for (const key of pairs) { const i = Math.floor(key / n), j = key - i * n; visit(list[i], list[j]); }
    }
    this.lastPairChecks = checks;
    // Hinged bodies keep to their pin after the hits.
    for (const b of list) if (b.type === 'dynamic' && b.pin) { this.solvePin(b, dt, 0); this.snapPin(b); }
    // Bodies on a rope stay within it after the hits too.
    for (const b of list) if (b.type === 'dynamic' && b.rope) solveRope(b);
    // Trigger exits
    for (const [bodyId, trigs] of this.prevTouch) {
      for (const t of trigs) {
        if (!touchNow.get(bodyId)?.has(t)) {
          const body = this.bodies.get(bodyId), trig = this.bodies.get(t);
          if (body && trig) this.events.exit?.(body, trig);
        }
      }
    }
    this.prevTouch = touchNow;
  }

  /**
   * Sort-and-sweep: bounding boxes sorted along the axis where bodies are most spread out; only
   * boxes that overlap on all three axes reach the narrow phase. Pairs come back in the same
   * order the all-pairs loop would visit them (i < j in list order), so results match it.
   */
  private candidatePairs(list: Body[]): number[] {
    const n = list.length;
    if (this.boxes.length < n * 6) this.boxes = new Float64Array(Math.max(n * 6, 64) * 2);
    const bx = this.boxes;
    const margin = 0.02;
    let sx = 0, sy = 0, sz = 0, qx = 0, qy = 0, qz = 0;
    for (let i = 0; i < n; i++) {
      const b = list[i], e = worldExtents(b), o = i * 6;
      bx[o] = b.pos[0] - e[0] - margin; bx[o + 1] = b.pos[1] - e[1] - margin; bx[o + 2] = b.pos[2] - e[2] - margin;
      bx[o + 3] = b.pos[0] + e[0] + margin; bx[o + 4] = b.pos[1] + e[1] + margin; bx[o + 5] = b.pos[2] + e[2] + margin;
      sx += b.pos[0]; sy += b.pos[1]; sz += b.pos[2];
      qx += b.pos[0] * b.pos[0]; qy += b.pos[1] * b.pos[1]; qz += b.pos[2] * b.pos[2];
    }
    const vx = qx - sx * sx / Math.max(n, 1), vy = qy - sy * sy / Math.max(n, 1);
    // Flat pairs ignore z, so never sweep along it when any pair may be flat.
    const vz = this.flat2d || list.some((b) => b.lockZ) ? -1 : qz - sz * sz / Math.max(n, 1);
    const ax = vx >= vy && vx >= vz ? 0 : vy >= vz ? 1 : 2;
    const order: number[] = new Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((p, q) => bx[p * 6 + ax] - bx[q * 6 + ax]);
    const out: number[] = [];
    for (let s = 0; s < n; s++) {
      const i = order[s], oi = i * 6, maxA = bx[oi + 3 + ax];
      for (let t = s + 1; t < n; t++) {
        const j = order[t], oj = j * 6;
        if (bx[oj + ax] > maxA) break;
        if (bx[oj] > bx[oi + 3] || bx[oi] > bx[oj + 3] || bx[oj + 1] > bx[oi + 4] || bx[oi + 1] > bx[oj + 4]) continue;
        if ((bx[oj + 2] > bx[oi + 5] || bx[oi + 2] > bx[oj + 5]) && !this.isFlat(list[i], list[j])) continue;
        const lo = i < j ? i : j, hi = i < j ? j : i;
        if (!pairWanted(list[lo], list[hi])) continue;
        out.push(lo * n + hi);
      }
    }
    out.sort((p, q) => p - q);
    return out;
  }

  bottomOf(b: Body) {
    if (b.shape === 'sphere') return b.pos[1] - b.radius;
    if (b.shape === 'capsule') return b.pos[1] - b.height / 2;
    if (b._m) { const m = b._m, h = b.half; return b.pos[1] - (Math.abs(m[3]) * h[0] + Math.abs(m[4]) * h[1] + Math.abs(m[5]) * h[2]); }
    return b.pos[1] - b.half[1];
  }

  // ---------- turning ----------

  /** Spin damping and orientation update for a tumbling body. */
  private spinStep(b: Body, dt: number) {
    const w = b.angVel ?? (b.angVel = [0, 0, 0]);
    if (b.lockZ) { w[0] = 0; w[1] = 0; }
    const damp = Math.max(0, 1 - (b.angDamp ?? 0.4) * dt);
    w[0] *= damp; w[1] *= damp; w[2] *= damp;
    // A hinged body swings: its whole motion is a turn about the pin, so the slowdown applies to all of it.
    if (b.pin) { b.vel[0] *= damp; b.vel[1] *= damp; b.vel[2] *= damp; }
    const len = Math.hypot(w[0], w[1], w[2]);
    if (len > MAX_SPIN) { const k = MAX_SPIN / len; w[0] *= k; w[1] *= k; w[2] *= k; }
    if (b.pin) this.solvePin(b, dt, 0.2);
    if (len < 1e-7) { if (!b._m) refreshFrame(b); return; }
    const q = b.rot ?? (b.rot = [0, 0, 0, 1]);
    const [qx, qy, qz, qw] = q, h = 0.5 * dt;
    let nx = qx + h * (w[0] * qw + w[1] * qz - w[2] * qy);
    let ny = qy + h * (w[1] * qw + w[2] * qx - w[0] * qz);
    let nz = qz + h * (w[2] * qw + w[0] * qy - w[1] * qx);
    let nw = qw + h * (-w[0] * qx - w[1] * qy - w[2] * qz);
    const l = Math.hypot(nx, ny, nz, nw) || 1;
    nx /= l; ny /= l; nz /= l; nw /= l;
    q[0] = nx; q[1] = ny; q[2] = nz; q[3] = nw;
    refreshFrame(b);
  }

  /** Point-to-point hinge: an impulse so the pivot point does not move (with a small drift fix). */
  private solvePin(b: Body, dt: number, bias: number) {
    const pin = b.pin; if (!pin) return;
    const m = M(b);
    const r = toWorld(m, pin.local[0], pin.local[1], pin.local[2]);
    const w = b.angVel ?? (b.angVel = [0, 0, 0]);
    const vp = velAt(b, r);
    const err: Vec3 = [b.pos[0] + r[0] - pin.anchor[0], b.pos[1] + r[1] - pin.anchor[1], b.pos[2] + r[2] - pin.anchor[2]];
    const k = bias > 0 ? bias / dt : 0;
    const target: Vec3 = [-vp[0] - err[0] * k, -vp[1] - err[1] * k, b.lockZ ? 0 : -vp[2] - err[2] * k];
    // K = invM*I - S(r) * invI * S(r)
    const im = invMass(b);
    const col = (x: Vec3): Vec3 => { const t = invInertia(b, cross(r, x)); const c = cross(t, r); return [im * x[0] + c[0], im * x[1] + c[1], im * x[2] + c[2]]; };
    const c0 = col([1, 0, 0]), c1 = col([0, 1, 0]), c2 = col([0, 0, 1]);
    const K = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
    const Ki = inv3(K);
    if (!Ki) return;
    const P: Vec3 = [Ki[0] * target[0] + Ki[1] * target[1] + Ki[2] * target[2], Ki[3] * target[0] + Ki[4] * target[1] + Ki[5] * target[2], Ki[6] * target[0] + Ki[7] * target[1] + Ki[8] * target[2]];
    applyImpulse(b, r, P);
    if (b.lockZ) { w[0] = 0; w[1] = 0; b.vel[2] = 0; }
  }

  /** Moves a hinged body so its pivot sits exactly on the anchor. */
  private snapPin(b: Body) {
    const pin = b.pin; if (!pin) return;
    const r = toWorld(M(b), pin.local[0], pin.local[1], pin.local[2]);
    b.pos[0] = pin.anchor[0] - r[0]; b.pos[1] = pin.anchor[1] - r[1];
    if (!b.lockZ) b.pos[2] = pin.anchor[2] - r[2];
  }

  /** Floor contact for a tumbling body: an impulse at the lowest corners, so edges tip over and plates fall flat. */
  private floorTumbler(b: Body, wasGrounded: boolean) {
    const floor = this.floorY!;
    let pts: Vec3[];
    let low: number;
    if (b.shape === 'box') {
      const cs = boxCorners(b);
      low = Infinity;
      for (const c of cs) low = Math.min(low, c[1]);
      pts = cs.filter((c) => c[1] <= floor + 0.005);
    } else {
      low = this.bottomOf(b);
      pts = [[b.pos[0], low, b.pos[2]]];
    }
    if (low >= floor) return;
    const depth = floor - low;
    b.pos[1] += depth;
    const up: Vec3 = [0, 1, 0];
    const rs: Vec3[] = pts.map((c) => [c[0] - b.pos[0], c[1] + depth - b.pos[1], c[2] - b.pos[2]]);
    let speed = 0;
    for (const r of rs) speed = Math.max(speed, -velAt(b, r)[1]);
    const e = speed > 0.8 ? Math.max(b.bounce, 0) : 0;
    const mu = Math.min(1, this.floorFriction * (0.5 + b.friction));
    // Sequential impulses, one per touching corner, so a rocking box loses its rock instead of keeping it.
    for (let pass = 0; pass < 4; pass++) {
      for (const r of rs) {
        const v = velAt(b, r);
        if (v[1] >= 0) continue;
        const k = invMass(b) + angTerm(b, r, up);
        const j = -(1 + (pass === 0 ? e : 0)) * v[1] / k;
        applyImpulse(b, r, [0, j, 0]);
        this.frictionImpulse(b, null, r, [0, 0, 0], up, j, mu);
      }
    }
    if (b.vel[1] < 0.5) b.grounded = true;
    // Resting: settle tiny motions so plates stop instead of shivering.
    const w = b.angVel ?? [0, 0, 0];
    if ((b.shape !== 'box' || stableSupport(rs, up, b.lockZ, Math.max(b.half[0], b.half[1], b.half[2]))) && Math.hypot(b.vel[0], b.vel[1], b.vel[2]) < 0.06 && Math.hypot(w[0], w[1], w[2]) < 0.08) {
      b.vel[0] = 0; b.vel[1] = 0; b.vel[2] = 0; w[0] = 0; w[1] = 0; w[2] = 0;
    }
    if (!wasGrounded && speed > 0.3) this.events.land?.(b, speed);
  }

  /** Coulomb friction at a contact between a (or nothing) and b along normal n (pointing a → b). */
  private frictionImpulse(b: Body, a: Body | null, rb: Vec3, ra: Vec3, n: Vec3, jn: number, mu: number) {
    const vb = velAt(b, rb), va = a ? velAt(a, ra) : [0, 0, 0];
    const rel: Vec3 = [vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]];
    const vn = dot(rel, n);
    const vt: Vec3 = [rel[0] - vn * n[0], rel[1] - vn * n[1], rel[2] - vn * n[2]];
    const len = Math.hypot(vt[0], vt[1], vt[2]);
    if (len < 1e-6) return;
    const t: Vec3 = [vt[0] / len, vt[1] / len, vt[2] / len];
    const k = invMass(b) + angTerm(b, rb, t) + (a ? invMass(a) + angTerm(a, ra, t) : 0);
    if (k <= 0) return;
    const jt = Math.max(-len / k, -mu * jn);
    applyImpulse(b, rb, [t[0] * jt, t[1] * jt, t[2] * jt]);
    if (a) applyImpulse(a, ra, [-t[0] * jt, -t[1] * jt, -t[2] * jt]);
  }

  // ---------- narrow phase ----------

  /** Whether a pair ignores z (2D scene, or both bodies locked to their z plane). */
  isFlat(a: Body, b: Body): boolean { return this.flat2d || (a.lockZ && b.lockZ); }

  /** Approximate contact between two bodies. Returns normal pointing from a to b. */
  contact(a: Body, b: Body): Contact | null {
    if (!this.isFlat(a, b)) return this.contactAt(a, b, false);
    // Flat pair: test as if b sat on a's z plane, and never push along z.
    const bz = b.pos[2];
    b.pos[2] = a.pos[2];
    let c: Contact | null;
    try { c = this.contactAt(a, b, true); } finally { b.pos[2] = bz; }
    if (!c) return null;
    const n = c.normal, l = Math.hypot(n[0], n[1]);
    c.normal = l > 1e-4 ? [n[0] / l, n[1] / l, 0] : [0, Math.sign(b.pos[1] - a.pos[1]) || 1, 0];
    return c;
  }

  private contactAt(a: Body, b: Body, flat: boolean): Contact | null {
    const sa = a.shape, sb = b.shape;
    if (sa === 'box' && sb === 'box') return this.boxBox(a, b, flat);
    if (sa !== 'box' && sb !== 'box') return this.sphereSphere(a, b);
    if (sa === 'box') { const c = this.boxSphere(a, b, flat); return c; }
    const c = this.boxSphere(b, a, flat);
    if (!c) return null;
    return { a, b, normal: [-c.normal[0], -c.normal[1], -c.normal[2]], depth: c.depth };
  }

  private boxBox(a: Body, b: Body, flat = false): Contact | null {
    if (a._obb || b._obb) return this.obbObb(a, b, flat);
    const ea = worldExtents(a), eb = worldExtents(b);
    const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
    const px = ea[0] + eb[0] - Math.abs(dx);
    if (px <= 0) return null;
    const py = ea[1] + eb[1] - Math.abs(dy);
    if (py <= 0) return null;
    const pz = flat ? Infinity : ea[2] + eb[2] - Math.abs(dz);
    if (pz <= 0) return null;
    if (px < py && px < pz) return { a, b, normal: [Math.sign(dx) || 1, 0, 0], depth: px };
    if (py < pz) return { a, b, normal: [0, Math.sign(dy) || 1, 0], depth: py };
    return { a, b, normal: [0, 0, Math.sign(dz) || 1], depth: pz };
  }

  /** Separating-axis test for two oriented boxes (15 axes). Bodies on the 2D plane are never pushed along Z. */
  private obbObb(a: Body, b: Body, flatPair = false): Contact | null {
    const A = M(a), B = M(b), ea = a.half, eb = b.half;
    const T: Vec3 = [b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]];
    const flat = flatPair || a.lockZ || b.lockZ;
    const axA: Vec3[] = [[A[0], A[3], A[6]], [A[1], A[4], A[7]], [A[2], A[5], A[8]]];
    const axB: Vec3[] = [[B[0], B[3], B[6]], [B[1], B[4], B[7]], [B[2], B[5], B[8]]];
    let best = Infinity, depth = 0, normal: Vec3 | null = null;
    let anyBest = Infinity, anyDepth = 0, anyNormal: Vec3 = [0, 1, 0];
    const test = (L: Vec3, bias: number): boolean => {
      const len = Math.hypot(L[0], L[1], L[2]);
      if (len < 1e-5) return true;
      const l: Vec3 = [L[0] / len, L[1] / len, L[2] / len];
      const ra = ea[0] * Math.abs(dot(axA[0], l)) + ea[1] * Math.abs(dot(axA[1], l)) + ea[2] * Math.abs(dot(axA[2], l));
      const rb = eb[0] * Math.abs(dot(axB[0], l)) + eb[1] * Math.abs(dot(axB[1], l)) + eb[2] * Math.abs(dot(axB[2], l));
      const d = dot(T, l);
      const o = ra + rb - Math.abs(d);
      if (o <= 0) return false;
      const s = d < 0 ? -1 : 1;
      const score = o * bias;
      if (score < anyBest) { anyBest = score; anyDepth = o; anyNormal = [l[0] * s, l[1] * s, l[2] * s]; }
      if (flat && Math.abs(l[2]) > 0.7) return true;
      if (score < best) { best = score; depth = o; normal = [l[0] * s, l[1] * s, l[2] * s]; }
      return true;
    };
    for (let i = 0; i < 3; i++) if (!test(axA[i], 1)) return null;
    for (let i = 0; i < 3; i++) if (!test(axB[i], 1)) return null;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!test(cross(axA[i], axB[j]), 1.15)) return null;
    if (!normal) return { a, b, normal: anyNormal, depth: anyDepth };
    return { a, b, normal, depth };
  }

  /** Sphere/capsule centre-point for the nearest-point test (capsules use a segment). */
  private roundCentre(s: Body, towards: Vec3): Vec3 {
    if (s.shape !== 'capsule') return s.pos;
    const halfSeg = Math.max(0, s.height / 2 - s.radius);
    const y = Math.max(s.pos[1] - halfSeg, Math.min(s.pos[1] + halfSeg, towards[1]));
    return [s.pos[0], y, s.pos[2]];
  }

  private boxSphere(box: Body, s: Body, flat = false): Contact | null {
    if (box._obb) return this.obbSphere(box, s, flat);
    const h = worldExtents(box);
    const c = this.roundCentre(s, box.pos);
    const cx = Math.max(box.pos[0] - h[0], Math.min(box.pos[0] + h[0], c[0]));
    const cy = Math.max(box.pos[1] - h[1], Math.min(box.pos[1] + h[1], c[1]));
    const cz = Math.max(box.pos[2] - h[2], Math.min(box.pos[2] + h[2], c[2]));
    let nx = c[0] - cx, ny = c[1] - cy, nz = c[2] - cz;
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 > s.radius * s.radius) return null;
    if (d2 < EPS) {
      // Centre inside the box: push out along the smallest penetration axis.
      const px = h[0] - Math.abs(c[0] - box.pos[0]);
      const py = h[1] - Math.abs(c[1] - box.pos[1]);
      const pz = flat ? Infinity : h[2] - Math.abs(c[2] - box.pos[2]);
      if (px < py && px < pz) return { a: box, b: s, normal: [Math.sign(c[0] - box.pos[0]) || 1, 0, 0], depth: px + s.radius };
      if (py < pz) return { a: box, b: s, normal: [0, Math.sign(c[1] - box.pos[1]) || 1, 0], depth: py + s.radius };
      return { a: box, b: s, normal: [0, 0, Math.sign(c[2] - box.pos[2]) || 1], depth: pz + s.radius };
    }
    const d = Math.sqrt(d2);
    nx /= d; ny /= d; nz /= d;
    return { a: box, b: s, normal: [nx, ny, nz], depth: s.radius - d };
  }

  /** Closest point of an oriented box to a world point (and that point in the box's own frame). */
  private closestOnBox(box: Body, p: Vec3): { w: Vec3; l: Vec3; q: Vec3 } {
    const m = M(box), e = box.half;
    const l = toLocal(m, p[0] - box.pos[0], p[1] - box.pos[1], p[2] - box.pos[2]);
    const q: Vec3 = [Math.max(-e[0], Math.min(e[0], l[0])), Math.max(-e[1], Math.min(e[1], l[1])), Math.max(-e[2], Math.min(e[2], l[2]))];
    const w = toWorld(m, q[0], q[1], q[2]);
    return { w: [box.pos[0] + w[0], box.pos[1] + w[1], box.pos[2] + w[2]], l, q };
  }

  private obbSphere(box: Body, s: Body, flat = false): Contact | null {
    let c = this.roundCentre(s, box.pos);
    let near = this.closestOnBox(box, c);
    if (s.shape === 'capsule') {
      for (let k = 0; k < 2; k++) { c = this.roundCentre(s, near.w); near = this.closestOnBox(box, c); }
    }
    let nx = c[0] - near.w[0], ny = c[1] - near.w[1], nz = c[2] - near.w[2];
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 > s.radius * s.radius) return null;
    if (d2 < EPS) {
      const e = box.half, l = near.l, m = M(box);
      let axis = 0, pen = Infinity;
      for (let i = 0; i < 3; i++) {
        if ((flat || s.lockZ) && Math.abs(m[6 + i]) > 0.7) continue;
        const p = e[i] - Math.abs(l[i]);
        if (p < pen) { pen = p; axis = i; }
      }
      const sg = Math.sign(l[axis]) || 1;
      return { a: box, b: s, normal: [m[axis] * sg, m[3 + axis] * sg, m[6 + axis] * sg], depth: pen + s.radius };
    }
    const d = Math.sqrt(d2);
    nx /= d; ny /= d; nz /= d;
    return { a: box, b: s, normal: [nx, ny, nz], depth: s.radius - d };
  }

  private sphereSphere(a: Body, b: Body): Contact | null {
    const ca = this.roundCentre(a, b.pos), cb = this.roundCentre(b, ca);
    let nx = cb[0] - ca[0], ny = cb[1] - ca[1], nz = cb[2] - ca[2];
    const r = a.radius + b.radius;
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 > r * r) return null;
    const d = Math.sqrt(d2) || EPS;
    nx /= d; ny /= d; nz /= d;
    if (d2 < EPS) { nx = 0; ny = 1; nz = 0; }
    return { a, b, normal: [nx, ny, nz], depth: r - d };
  }

  // ---------- response ----------

  private resolve(a: Body, b: Body, c: Contact) {
    const n = c.normal; // from a to b
    const relVel = [b.vel[0] - a.vel[0], b.vel[1] - a.vel[1], b.vel[2] - a.vel[2]];
    const relVn = relVel[0] * n[0] + relVel[1] * n[1] + relVel[2] * n[2];
    const bounce = Math.max(a.bounce, b.bounce);
    const aMoves = a.type === 'dynamic', bMoves = b.type === 'dynamic';
    const invA = aMoves ? 1 / Math.max(a.mass, 0.01) : 0;
    const invB = bMoves ? 1 / Math.max(b.mass, 0.01) : 0;
    const invSum = invA + invB;
    if (invSum <= 0) return;
    // Positional correction
    const corr = c.depth / invSum;
    if (aMoves) { a.pos[0] -= n[0] * corr * invA; a.pos[1] -= n[1] * corr * invA; a.pos[2] -= n[2] * corr * invA; }
    if (bMoves) { b.pos[0] += n[0] * corr * invB; b.pos[1] += n[1] * corr * invB; b.pos[2] += n[2] * corr * invB; }
    // Kinematic push: a kinematic's own motion is passed to the dynamic.
    const kin = a.type === 'kinematic' ? a : b.type === 'kinematic' ? b : null;
    const kinVel = kin ? kin.kinematicVel : [0, 0, 0];
    const speed = Math.abs(relVn);
    if (relVn < 0) {
      const j = -(1 + bounce) * relVn / invSum;
      if (aMoves) { a.vel[0] -= n[0] * j * invA; a.vel[1] -= n[1] * j * invA; a.vel[2] -= n[2] * j * invA; }
      if (bMoves) { b.vel[0] += n[0] * j * invB; b.vel[1] += n[1] * j * invB; b.vel[2] += n[2] * j * invB; }
      if (a._obb || b._obb) {
        // Slopes (rotated boxes): Coulomb friction, so things slide and roll down ramps. Round bodies roll.
        const round = a.shape !== 'box' || b.shape !== 'box';
        const mu = Math.min(1, (a.friction + b.friction) * 0.5) * (round ? 0.15 : 1);
        const rv = [b.vel[0] - a.vel[0], b.vel[1] - a.vel[1], b.vel[2] - a.vel[2]];
        const rn = rv[0] * n[0] + rv[1] * n[1] + rv[2] * n[2];
        const t = [rv[0] - rn * n[0], rv[1] - rn * n[1], rv[2] - rn * n[2]];
        const len = Math.hypot(t[0], t[1], t[2]);
        if (len > 1e-6) {
          const jt = Math.min(len / invSum, mu * j);
          for (let k = 0; k < 3; k++) { const dv = t[k] / len * jt; a.vel[k] += dv * invA; b.vel[k] -= dv * invB; }
        }
        if (aMoves && -n[1] > 0.5) a.grounded = true;
        if (bMoves && n[1] > 0.5) b.grounded = true;
      } else {
        // Friction (tangential damping)
        const fr = 1 - Math.min(1, (a.friction + b.friction) * 0.5);
        for (const [body, moves] of [[a, aMoves], [b, bMoves]] as const) {
          if (!moves) continue;
          const vn = body.vel[0] * n[0] + body.vel[1] * n[1] + body.vel[2] * n[2];
          const tx = body.vel[0] - vn * n[0], ty = body.vel[1] - vn * n[1], tz = body.vel[2] - vn * n[2];
          body.vel[0] = vn * n[0] + tx * (0.5 + fr * 0.5);
          body.vel[1] = vn * n[1] + ty * (0.5 + fr * 0.5);
          body.vel[2] = vn * n[2] + tz * (0.5 + fr * 0.5);
          if (n[1] * (body === a ? -1 : 1) > 0.5) body.grounded = true;
        }
      }
      if (kin) {
        const dyn = kin === a ? b : a;
        const sgn = kin === a ? 1 : -1;
        dyn.vel[0] += kinVel[0] * 0.5 * sgn * 0 + kinVel[0] * 0.5;
        dyn.vel[2] += kinVel[2] * 0.5;
      }
      this.events.collide?.(a, b, n, speed);
    } else if (speed < 0.2) {
      // Resting contact still counts as touching for the rule engine.
      this.events.collide?.(a, b, n, 0);
    }
  }

  /** Where two bodies touch (world), used for the turning part of the response. */
  private contactPoints(a: Body, b: Body, n: Vec3): Vec3[] {
    if (a.shape !== 'box') { const ca = this.roundCentre(a, b.pos); return [[ca[0] + n[0] * a.radius, ca[1] + n[1] * a.radius, ca[2] + n[2] * a.radius]]; }
    if (b.shape !== 'box') { const cb = this.roundCentre(b, a.pos); return [[cb[0] - n[0] * b.radius, cb[1] - n[1] * b.radius, cb[2] - n[2] * b.radius]]; }
    // Box against box: corners of each that are inside the other; else the facing features.
    const size = Math.min(Math.max(a.half[0], a.half[1], a.half[2]), Math.max(b.half[0], b.half[1], b.half[2]));
    const tol = 0.004 + 0.01 * size;
    const inside = (box: Body, p: Vec3) => {
      const e = box.half, l = toLocal(M(box), p[0] - box.pos[0], p[1] - box.pos[1], p[2] - box.pos[2]);
      return Math.abs(l[0]) <= e[0] + tol && Math.abs(l[1]) <= e[1] + tol && Math.abs(l[2]) <= e[2] + tol;
    };
    const out: Vec3[] = [];
    for (const p of boxCorners(a)) if (inside(b, p)) out.push(p);
    for (const p of boxCorners(b)) if (inside(a, p)) out.push(p);
    if (out.length) return out;
    const sa = this.support(a, n), sb = this.support(b, [-n[0], -n[1], -n[2]]);
    return [[(sa[0] + sb[0]) / 2, (sa[1] + sb[1]) / 2, (sa[2] + sb[2]) / 2]];
  }

  /** Centre of a box's corners that reach furthest along dir (a face, edge or corner). */
  private support(b: Body, dir: Vec3): Vec3 {
    const cs = boxCorners(b);
    let best = -Infinity;
    for (const c of cs) best = Math.max(best, dot(c, dir));
    const tol = 0.004 + 0.02 * Math.max(b.half[0], b.half[1], b.half[2]);
    const acc: Vec3 = [0, 0, 0]; let k = 0;
    for (const c of cs) if (dot(c, dir) >= best - tol) { acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; k++; }
    return [acc[0] / k, acc[1] / k, acc[2] / k];
  }

  /** Contact response with turning: impulses at the contact point (used when a tumbling body is involved). */
  private resolveRigid(a: Body, b: Body, c: Contact) {
    const n = c.normal;
    const invA = invMass(a), invB = invMass(b), invSum = invA + invB;
    if (invSum <= 0) return;
    const pts = this.contactPoints(a, b, n);
    const corr = c.depth / invSum;
    const ca: Vec3 = [-n[0] * corr * invA, -n[1] * corr * invA, a.lockZ ? 0 : -n[2] * corr * invA];
    const cb: Vec3 = [n[0] * corr * invB, n[1] * corr * invB, b.lockZ ? 0 : n[2] * corr * invB];
    a.pos[0] += ca[0]; a.pos[1] += ca[1]; a.pos[2] += ca[2];
    b.pos[0] += cb[0]; b.pos[1] += cb[1]; b.pos[2] += cb[2];
    // Lever arms after the push-out (each point moves with the body it belongs to; the average is close enough).
    const arms = pts.map((p): [Vec3, Vec3] => {
      const q: Vec3 = [p[0] + (ca[0] + cb[0]) / 2, p[1] + (ca[1] + cb[1]) / 2, p[2] + (ca[2] + cb[2]) / 2];
      return [[q[0] - a.pos[0], q[1] - a.pos[1], q[2] - a.pos[2]], [q[0] - b.pos[0], q[1] - b.pos[1], q[2] - b.pos[2]]];
    });
    const relN = (ra: Vec3, rb: Vec3) => { const va = velAt(a, ra), vb = velAt(b, rb); return (vb[0] - va[0]) * n[0] + (vb[1] - va[1]) * n[1] + (vb[2] - va[2]) * n[2]; };
    let vn = Infinity;
    for (const [ra, rb] of arms) vn = Math.min(vn, relN(ra, rb));
    const speed = Math.abs(vn);
    if (vn < 0) {
      const e = speed > 0.5 ? Math.max(a.bounce, b.bounce) : 0;
      const mu = Math.min(1, (a.friction + b.friction) * 0.5 + 0.2);
      // Sequential impulses over the touching points (a few passes), so resting plates stop rocking.
      for (let pass = 0; pass < (arms.length > 1 ? 4 : 1); pass++) {
        for (const [ra, rb] of arms) {
          const v = relN(ra, rb);
          if (v >= 0) continue;
          const k = invSum + angTerm(a, ra, n) + angTerm(b, rb, n);
          const j = -(1 + (pass === 0 ? e : 0)) * v / k;
          applyImpulse(a, ra, [-n[0] * j, -n[1] * j, -n[2] * j]);
          applyImpulse(b, rb, [n[0] * j, n[1] * j, n[2] * j]);
          this.frictionImpulse(b, a, rb, ra, n, j, mu);
        }
      }
      if (invA && -n[1] > 0.5) a.grounded = true;
      if (invB && n[1] > 0.5) b.grounded = true;
      for (const body of [a, b]) if (body.lockZ && body.angVel) { body.angVel[0] = 0; body.angVel[1] = 0; body.vel[2] = 0; }
      // A tumbler lying still on something: settle tiny motions so it rests instead of shivering.
      if (arms.length >= 2) for (const body of [a, b]) {
        const w = body.angVel;
        if (!isTumbler(body) || !w || !body.grounded || body.shape !== 'box') continue;
        if (!stableSupport(arms.map((x) => (body === a ? x[0] : x[1])), n, body.lockZ, Math.max(body.half[0], body.half[1], body.half[2]))) continue;
        if (Math.hypot(body.vel[0], body.vel[1], body.vel[2]) < 0.06 && Math.hypot(w[0], w[1], w[2]) < 0.08) { body.vel[0] = 0; body.vel[1] = 0; body.vel[2] = 0; w[0] = 0; w[1] = 0; w[2] = 0; }
      }
      this.events.collide?.(a, b, n, speed);
    } else if (speed < 0.2) {
      if (invA && -n[1] > 0.5) a.grounded = true;
      if (invB && n[1] > 0.5) b.grounded = true;
      this.events.collide?.(a, b, n, 0);
    }
  }

  // ---------- queries ----------

  /** Ray against all enabled bodies; returns the closest body id and distance. */
  raycast(origin: Vec3, dir: Vec3, maxDist = 1000, filter?: (b: Body) => boolean): { id: string; dist: number } | null {
    let best: { id: string; dist: number } | null = null;
    for (const b of this.bodies.values()) {
      if (!b.enabled || (filter && !filter(b))) continue;
      const d = b.shape === 'box' ? (b._m ? rayOrientedBox(origin, dir, b.pos, b.half, b._m) : rayBox(origin, dir, b.pos, b.half)) : raySphere(origin, dir, b.pos, b.shape === 'capsule' ? Math.max(b.radius, b.height / 2) : b.radius);
      if (d !== null && d >= 0 && d <= maxDist && (!best || d < best.dist)) best = { id: b.id, dist: d };
    }
    return best;
  }
}

/** Which body types can touch (statics never test statics, triggers never test triggers…). */
function pairWanted(a: Body, b: Body) {
  if (a.type === 'static' && b.type === 'static') return false;
  if (a.type === 'trigger' && b.type === 'trigger') return false;
  if (a.type === 'kinematic' && b.type === 'kinematic') return false;
  if ((a.type === 'static' && b.type === 'kinematic') || (a.type === 'kinematic' && b.type === 'static')) return false;
  return true;
}

export function rayBox(o: Vec3, d: Vec3, c: Vec3, h: Vec3): number | null {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    const lo = c[i] - h[i], hi = c[i] + h[i];
    if (Math.abs(d[i]) < EPS) { if (o[i] < lo || o[i] > hi) return null; continue; }
    let t1 = (lo - o[i]) / d[i], t2 = (hi - o[i]) / d[i];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmax < 0 ? null : Math.max(tmin, 0);
}

/** Ray against a rotated box (m = row-major rotation, h = half extents in the box frame). */
export function rayOrientedBox(o: Vec3, d: Vec3, c: Vec3, h: Vec3, m: number[]): number | null {
  const lo = toLocal(m, o[0] - c[0], o[1] - c[1], o[2] - c[2]);
  const ld = toLocal(m, d[0], d[1], d[2]);
  return rayBox(lo, ld, [0, 0, 0], h);
}

export function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number | null {
  const lx = c[0] - o[0], ly = c[1] - o[1], lz = c[2] - o[2];
  const tca = lx * d[0] + ly * d[1] + lz * d[2];
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return null;
  const thc = Math.sqrt(r * r - d2);
  const t0 = tca - thc, t1 = tca + thc;
  if (t1 < 0) return null;
  return t0 < 0 ? 0 : t0;
}

/** Ray against a triangle (both faces). Returns the distance along the ray or null. */
export function rayTriangle(o: Vec3, d: Vec3, a: Vec3, b: Vec3, c: Vec3): number | null {
  const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const s: Vec3 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = dot(s, p) * inv;
  if (u < 0 || u > 1) return null;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < 0 || u + v > 1) return null;
  const t = dot(e2, q) * inv;
  return t >= 0 ? t : null;
}

/** Simulates a free body forward (gravity + drag) until it reaches `floorY`. */
export function predictLanding(pos: Vec3, vel: Vec3, gravity: number, drag: number, floorY: number, maxT = 6): { pos: Vec3; time: number } {
  const p: Vec3 = [pos[0], pos[1], pos[2]];
  const v: Vec3 = [vel[0], vel[1], vel[2]];
  const dt = 1 / 60;
  let t = 0;
  while (t < maxT) {
    v[1] -= gravity * dt;
    if (drag > 0) { const k = Math.max(0, 1 - drag * dt); v[0] *= k; v[1] *= k; v[2] *= k; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    t += dt;
    if (p[1] <= floorY && v[1] < 0) { p[1] = floorY; break; }
  }
  return { pos: p, time: t };
}

/**
 * Finds a launch velocity that lands a dragged body at `target` with a given flight time,
 * by searching the launch speed along a fixed direction mix (horizontal + up).
 */
export function solveLaunch(from: Vec3, target: Vec3, gravity: number, drag: number, floorY: number, upRatio = 0.6): Vec3 {
  const dx = target[0] - from[0], dz = target[2] - from[2];
  const dist = Math.hypot(dx, dz) || 0.001;
  const hx = dx / dist, hz = dz / dist;
  let lo = 1, hi = 60;
  let best: Vec3 = [hx * 10, 6, hz * 10];
  for (let i = 0; i < 18; i++) {
    const s = (lo + hi) / 2;
    const v: Vec3 = [hx * s, s * upRatio, hz * s];
    const land = predictLanding(from, v, gravity, drag, floorY);
    const got = Math.hypot(land.pos[0] - from[0], land.pos[2] - from[2]);
    best = v;
    if (got < dist) lo = s; else hi = s;
  }
  return best;
}
