/**
 * Script methods for turning bodies: spin, tumble and hinges. Attached to every actor by the game
 * (they do nothing on objects without a dynamic physics body).
 *
 *   me.setSpin(z) or me.setSpin(x, y, z)   spin speed in degrees per second (one number = around the view axis)
 *   me.addSpin(z) or me.addSpin(x, y, z)   add to the spin
 *   me.angularVelocity                     current spin [x, y, z] in degrees per second
 *   me.setTumble(true | false)             turn "Can tumble" on or off while playing
 *   me.pinAt(point or actor)               hang on a hinge at that world point and swing around it
 *   me.unpin()                             take the hinge away: the body falls and tumbles freely
 *   me.pinned                              true while it hangs on a hinge
 *   me.ropeTo(point or actor, length?)     hang on a rope (length: the distance now); swings when taut, slack when closer
 *   me.cutRope()                           let go of the rope: the body flies on with its speed
 *   me.roped, me.ropeLength                on a rope?; its length (assign to reel in or let out)
 */
import type { Vec3 } from '../core/schema';
import type { Actor, PosLike } from './api';
import { toVec3 } from './api';
import { setBodyRotation, worldPointToBody } from './physics';

const DEG = Math.PI / 180;

function spinArgs(args: number[]): Vec3 {
  if (args.length <= 1) return [0, 0, (args[0] ?? 0) * DEG];
  return [(args[0] ?? 0) * DEG, (args[1] ?? 0) * DEG, (args[2] ?? 0) * DEG];
}

export function attachPhysicsApi(actor: Actor) {
  const dyn = () => (actor.body && actor.body.type === 'dynamic' ? actor.body : null);
  const ensureFrame = () => {
    const b = dyn(); if (!b) return null;
    if (!b._m) { const q = actor.entity.getRotation(); setBodyRotation(b, q.x, q.y, q.z, q.w); }
    b.angVel ??= [0, 0, 0];
    return b;
  };
  actor.setSpin = (...args: number[]) => {
    const b = ensureFrame(); if (!b) return;
    b.tumble = true;
    const w = spinArgs(args);
    b.angVel = b.lockZ ? [0, 0, w[2]] : w;
  };
  actor.addSpin = (...args: number[]) => {
    const b = ensureFrame(); if (!b) return;
    b.tumble = true;
    const w = spinArgs(args), v = b.angVel!;
    v[0] += b.lockZ ? 0 : w[0]; v[1] += b.lockZ ? 0 : w[1]; v[2] += w[2];
  };
  actor.setTumble = (on: unknown = true) => {
    const b = ensureFrame(); if (!b) return;
    b.tumble = !!on;
    if (!on && !b.pin) b.angVel = [0, 0, 0];
  };
  actor.pinAt = (point: PosLike) => {
    const b = ensureFrame(); if (!b) return;
    const p = toVec3(point);
    if (b.lockZ) p[2] = b.pos[2];
    b.pin = { anchor: p, local: worldPointToBody(b, p) };
  };
  actor.unpin = () => { const b = dyn(); if (b) b.pin = null; };
  actor.ropeTo = (point: PosLike, length?: number) => {
    const b = dyn(); if (!b) return;
    const p = toVec3(point);
    if (b.lockZ) p[2] = b.pos[2];
    const d = Math.hypot(b.pos[0] - p[0], b.pos[1] - p[1], b.lockZ ? 0 : b.pos[2] - p[2]);
    b.rope = { anchor: p, length: Math.max(0.05, typeof length === 'number' && length > 0 ? length : d) };
  };
  actor.cutRope = () => { const b = dyn(); if (b) b.rope = null; };
  for (const [key, get] of [
    ['pinned', () => !!dyn()?.pin],
    ['roped', () => !!dyn()?.rope],
    ['angularVelocity', () => { const w = dyn()?.angVel ?? [0, 0, 0]; return [w[0] / DEG, w[1] / DEG, w[2] / DEG]; }],
  ] as const) {
    Object.defineProperty(actor, key, { get, set: () => { /* read only */ }, configurable: true, enumerable: false });
  }
  Object.defineProperty(actor, 'ropeLength', {
    get: () => dyn()?.rope?.length ?? 0,
    set: (v: number) => { const r = dyn()?.rope; if (r && Number.isFinite(v)) r.length = Math.max(0.05, v); },
    configurable: true, enumerable: false,
  });
}
