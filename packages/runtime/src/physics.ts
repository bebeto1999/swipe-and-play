import { SPRING_DAMP, SPRING_K } from './stickers';
import type { Body, Segment } from './types';
import { WORLD } from './words';

/**
 * The physics of one tick (v2.0 step 4): semi-implicit Euler over the dynamic bodies, then a fixed number
 * of contact passes over every colliding pair (boxes and balls as axis-aligned boxes, balls against traced
 * outlines as circles), then a fixed number of joint passes. Nothing here reads a clock or a random: the
 * same bodies in the same order give the same result, which is what the replay harness hashes.
 */
export const CONTACT_PASSES = 4;
export const JOINT_PASSES = 6;
/** Penetration left alone (units) and the share corrected per pass, so resting stacks do not jitter. */
const SLOP = 0.5;
const CORRECT = 0.6;
/** A velocity below this along a contact normal is a rest, not a bounce. */
const REST_SPEED = 40;

export interface Gravity {
  x: number;
  y: number;
}

export interface Contact {
  a: Body;
  b: Body;
  /** The normal from a to b. */
  nx: number;
  ny: number;
  depth: number;
}

export const SEPARATING = 1e-9;

/** Whether a body takes part in contacts this tick (ghosts and `solid while` bodies in the wrong state do not). */
export function solidNow(body: Body): boolean {
  if (body.removed || !body.collides) return false;
  if (body.solidWhile === 'lit') return body.lit;
  if (body.solidWhile === 'dark') return !body.lit;
  return true;
}

/** v2.0 step 10b: whether a traced ground's line takes part in contacts: its owner is there and, with `solid while`, in the right state. */
export function lineSolid(owner: Body): boolean {
  if (owner.removed) return false;
  if (owner.solidWhile === 'lit') return owner.lit;
  if (owner.solidWhile === 'dark') return !owner.lit;
  return true;
}

/** Positions and velocities forward by `dt` (dynamic bodies only; kinematic movers are placed by their rule). */
export function integrate(bodies: ReadonlyArray<Body>, gravity: Gravity, dt: number): void {
  for (const b of bodies) {
    if (b.removed || b.invMass === 0) continue;
    if (b.gravity && b.dashing <= 0) {
      b.vx += gravity.x * b.gravitySign * dt;
      b.vy += gravity.y * b.gravitySign * dt;
    }
    if (b.drag > 0 && b.drag !== 1) {
      const keep = Math.max(0, 1 - b.drag * dt);
      b.vx *= keep;
      b.vy *= keep;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.sinceGround += dt;
    b.grounded = false;
  }
}

/** The overlap of two axis-aligned boxes, as a contact from a to b along the shallower axis, or null. */
export function overlap(a: Body, b: Body): Contact | null {
  const dx = b.x - a.x;
  const px = (a.w + b.w) / 2 - Math.abs(dx);
  if (px <= 0) return null;
  const dy = b.y - a.y;
  const py = (a.h + b.h) / 2 - Math.abs(dy);
  if (py <= 0) return null;
  if (px < py) return { a, b, nx: dx < 0 ? -1 : 1, ny: 0, depth: px };
  return { a, b, nx: 0, ny: dy < 0 ? -1 : 1, depth: py };
}

/** Whether two boxes overlap at all (touch rules read this: ghosts included). */
export function touches(a: Body, b: Body): boolean {
  return Math.abs(b.x - a.x) < (a.w + b.w) / 2 && Math.abs(b.y - a.y) < (a.h + b.h) / 2;
}

function resolve(c: Contact, dt: number): void {
  const { a, b, nx, ny } = c;
  const total = a.invMass + b.invMass;
  if (total === 0) return;
  // Positional correction, shared by inverse mass.
  const push = (Math.max(c.depth - SLOP, 0) / total) * CORRECT;
  a.x -= nx * push * a.invMass;
  a.y -= ny * push * a.invMass;
  b.x += nx * push * b.invMass;
  b.y += ny * push * b.invMass;
  // Velocity along the normal: only when closing.
  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const along = rvx * nx + rvy * ny;
  if (along > -SEPARATING) return;
  // v2.0 step 10b: the hardest hit of the tick, for a thing that `breaks` (read by the simulation, never hashed).
  if (-along > (a.impact ?? 0)) a.impact = -along;
  if (-along > (b.impact ?? 0)) b.impact = -along;
  const e = Math.abs(along) < REST_SPEED ? 0 : Math.max(a.restitution, b.restitution);
  const j = (-(1 + e) * along) / total;
  a.vx -= j * nx * a.invMass;
  a.vy -= j * ny * a.invMass;
  b.vx += j * nx * b.invMass;
  b.vy += j * ny * b.invMass;
  // A ground contact (the normal is vertical): the upper body stands and feels friction.
  if (ny !== 0) {
    const upper = ny > 0 ? a : b;
    const lower = ny > 0 ? b : a;
    if (upper.invMass > 0 && upper.gravitySign === 1 && (upper.gravity || lower.invMass === 0)) land(upper, lower, dt);
    if (lower.invMass > 0 && lower.gravitySign === -1) land(lower, upper, dt);
  }
}

/** `body` stands on `ground`: grounded for the tick, its sideways speed eased by its friction, carried by a mover. */
function land(body: Body, ground: Body, dt: number): void {
  if (!body.grounded && body.sinceGround > 0.08) body.squash = 1;
  body.grounded = true;
  body.sinceGround = 0;
  const rel = body.vx - ground.vx;
  if (!body.driven) body.vx = ground.vx + rel * Math.pow(Math.max(0, Math.min(1, body.friction)), dt * 60);
  if (body.kind === 'rolls' || body.shape === 'ball') body.angle += (rel * dt) / Math.max(1, body.w / 2);
}

/**
 * The contact passes: every colliding pair with at least one dynamic body, `CONTACT_PASSES` times in a fixed
 * order, then the outlines (traced grounds) against every dynamic body.
 */
export function collide(bodies: ReadonlyArray<Body>, outlines: ReadonlyArray<{ owner: Body; segments: ReadonlyArray<Segment> }>, dt: number, skip?: (a: Body, b: Body) => boolean): void {
  const solid = bodies.filter(solidNow);
  for (let pass = 0; pass < CONTACT_PASSES; pass += 1) {
    for (let i = 0; i < solid.length; i += 1) {
      const a = solid[i] as Body;
      for (let j = i + 1; j < solid.length; j += 1) {
        const b = solid[j] as Body;
        if (a.invMass === 0 && b.invMass === 0) continue;
        // v2.0 step 10b: a car body meets the ground by its circle alone (its square box is its picture's, not its shape).
        if (a.boxless || b.boxless) continue;
        if (a.carriedBy === b.id || b.carriedBy === a.id) continue;
        // Two things a joint ties (a ball and its slingshot's fork) pass through each other, before and after the rope is cut.
        if (skip && skip(a, b)) continue;
        // A hero just hurt passes through what it hit (and anything but the ground) while it is safe.
        if ((a.hero && a.safe > 0 && !isGround(b)) || (b.hero && b.safe > 0 && !isGround(a))) continue;
        const c = overlap(a, b);
        if (c) resolve(c, dt);
      }
    }
    for (const { owner, segments } of outlines) {
      // v2.0 step 10b: a traced ground's own box never collides (`collides` false); its line does, while it is there and solid.
      if (!lineSolid(owner)) continue;
      for (const b of solid) {
        if (b.invMass === 0 || b === owner) continue;
        for (const s of segments) segmentContact(b, s, dt);
      }
    }
  }
}

/**
 * A dynamic body against a segment, as a circle of its shorter half-side (v2.0 step 10b: or its own `hitR`, a car body's).
 * A car's wheel on the ground is grounded and keeps the ground's direction (`tx`, `ty`) with no friction: the car's solver
 * drives, brakes and rolls it along that line (`sim.ts` `carTick`).
 */
export function segmentContact(b: Body, s: Segment, dt: number): boolean {
  const r = b.hitR ?? Math.min(b.w, b.h) / 2;
  const ex = s.x2 - s.x1;
  const ey = s.y2 - s.y1;
  const len2 = ex * ex + ey * ey;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((b.x - s.x1) * ex + (b.y - s.y1) * ey) / len2));
  const cx = s.x1 + ex * t;
  const cy = s.y1 + ey * t;
  let dx = b.x - cx;
  let dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2);
  if (d < 1e-6) {
    // Dead centre: push away from the segment's left-hand normal.
    const l = Math.sqrt(len2) || 1;
    dx = ey / l;
    dy = -ex / l;
  } else {
    dx /= d;
    dy /= d;
  }
  const depth = r - d;
  b.x += dx * depth;
  b.y += dy * depth;
  const along = b.vx * dx + b.vy * dy;
  if (along < 0) {
    if (-along > (b.impact ?? 0)) b.impact = -along;
    const e = Math.abs(along) < REST_SPEED ? 0 : b.restitution;
    b.vx -= (1 + e) * along * dx;
    b.vy -= (1 + e) * along * dy;
  }
  if (dy < -0.5 && b.wheelOf !== undefined) {
    if (!b.grounded && b.sinceGround > 0.08) b.squash = 1;
    b.grounded = true;
    b.sinceGround = 0;
    // Forward along the ground: the normal turned a quarter (flat ground: +x).
    b.tx = -dy;
    b.ty = dx;
  } else if (dy < -0.5) {
    const ground: Body = { ...b, vx: 0, vy: 0, invMass: 0 };
    land(b, ground, dt);
    // A wheel on a slope keeps rolling along the tangent; the friction above applied to x only.
  }
  return true;
}

export interface JointLink {
  kind: 'rope' | 'pin' | 'spring';
  a: Body;
  b: Body;
  length: number;
}

/** The joint passes: a rope caps the distance, a pin fixes it, a spring pulls toward it. */
export function solveJoints(joints: ReadonlyArray<JointLink>, dt: number): void {
  for (let pass = 0; pass < JOINT_PASSES; pass += 1) {
    for (const j of joints) {
      const { a, b } = j;
      if (a.removed || b.removed) continue;
      const total = a.invMass + b.invMass;
      if (total === 0) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-6) {
        dx = 0;
        dy = 1;
        d = 1e-6;
      }
      const nx = dx / d;
      const ny = dy / d;
      if (j.kind === 'spring') {
        if (pass > 0) continue;
        const stretch = d - j.length;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        const f = stretch * SPRING_K + rel * SPRING_DAMP;
        a.vx += nx * f * a.invMass * dt;
        a.vy += ny * f * a.invMass * dt;
        b.vx -= nx * f * b.invMass * dt;
        b.vy -= ny * f * b.invMass * dt;
        continue;
      }
      const error = d - j.length;
      if (j.kind === 'rope' && error <= 0) continue;
      const move = error / total;
      a.x += nx * move * a.invMass;
      a.y += ny * move * a.invMass;
      b.x -= nx * move * b.invMass;
      b.y -= ny * move * b.invMass;
      // Kill the velocity along the taut link (a swinging rope keeps its tangent speed).
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (j.kind === 'pin' || rel > 0) {
        const k = rel / total;
        a.vx += nx * k * a.invMass;
        a.vy += ny * k * a.invMass;
        b.vx -= nx * k * b.invMass;
        b.vy -= ny * k * b.invMass;
      }
    }
  }
}

/** A ground strip: a still body as wide as the screen or wider. */
export const isGround = (b: Body): boolean => b.kind === 'still' && b.w >= WORLD.w;

/** The distance between two bodies' centres. */
export function distance(a: Body, b: Body): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}
