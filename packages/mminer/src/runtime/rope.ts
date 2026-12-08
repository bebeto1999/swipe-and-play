/**
 * Ropes for dynamic bodies: a body on a rope can move freely while it is closer to the anchor than
 * the rope is long, and is held on a sphere (a circle in 2D) of that radius once the rope is taut,
 * so it swings like a pendulum and flies off on its own speed when the rope is cut. A rope pulls,
 * it never pushes (unlike a hinge or a rod).
 *
 * The physics world calls solveRope after each body moves and again after the contacts, so a swing
 * that clips a wall stays on the rope. Script API (physics-api.ts):
 *
 *   me.ropeTo(point or actor, length?)   hang on a rope from that point (length: the current distance)
 *   me.cutRope()                         let go: the body flies on with the speed it had
 *   me.roped                             true while it hangs on a rope
 *   me.ropeLength                        the rope's length (assignable: reel in or let out)
 */
import type { Vec3 } from '../core/schema';

export interface Rope {
  /** The fixed world point the rope hangs from. */
  anchor: Vec3;
  /** Rope length in metres (the most the body's centre can be from the anchor). */
  length: number;
  /** 0..1: how much of the outward speed bounces back when the rope snaps taut (0 = none, a dead stop). */
  stretch?: number;
}

/** What solveRope needs of a body (a physics Body has all of it). */
export interface RopeBody { pos: Vec3; vel: Vec3; lockZ: boolean; rope?: Rope | null }

/**
 * Keeps a body within its rope: when it is farther than the rope's length it is put back on the
 * rope's sphere and the outward part of its velocity is taken away (the swing keeps the rest).
 * Returns true when the rope was taut this call.
 */
export function solveRope(b: RopeBody): boolean {
  const r = b.rope;
  if (!r) return false;
  const dx = b.pos[0] - r.anchor[0], dy = b.pos[1] - r.anchor[1], dz = b.lockZ ? 0 : b.pos[2] - r.anchor[2];
  const d = Math.hypot(dx, dy, dz);
  const len = Math.max(0.01, r.length);
  if (d <= len || d < 1e-9) return false;
  const nx = dx / d, ny = dy / d, nz = dz / d;
  b.pos[0] = r.anchor[0] + nx * len;
  b.pos[1] = r.anchor[1] + ny * len;
  if (!b.lockZ) b.pos[2] = r.anchor[2] + nz * len;
  const out = b.vel[0] * nx + b.vel[1] * ny + (b.lockZ ? 0 : b.vel[2] * nz);
  if (out > 0) {
    const k = out * (1 + Math.max(0, Math.min(1, r.stretch ?? 0)));
    b.vel[0] -= k * nx; b.vel[1] -= k * ny;
    if (!b.lockZ) b.vel[2] -= k * nz;
  }
  if (b.lockZ) b.vel[2] = 0;
  return true;
}
