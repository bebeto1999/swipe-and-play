/**
 * Shared pieces of the Action & shooter section (Arrow Hero, Night Swarm, Yolk Battle, Kart Clash,
 * Tank Brawl): procedural shape builders, hidden templates and the little JS helpers every battle
 * script pastes at its top (seeded random, angles, circle-against-box pushes, line of sight).
 */
import { defaultPhysics, newObject } from '../../core/defaults';
import type { SceneObject, Vec3 } from '../../core/schema';

export type Shape = 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule';
export interface PrimLook { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; batch?: boolean; opacity?: number; metal?: number; rot?: Vec3 }

/** A primitive shape with no physics (the battle scripts do their own collisions). */
export function prim(name: string, shape: Shape, pos: Vec3, scale: Vec3, color: string, o: PrimLook = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: {
      color, gloss: o.gloss ?? 0.35,
      ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}),
      ...(o.opacity !== undefined ? { opacity: o.opacity } : {}), ...(o.metal !== undefined ? { metalness: o.metal } : {}),
    },
    castShadows: o.shadows ?? false, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  if (o.rot) b.rotation = o.rot;
  b.physics = defaultPhysics('none', 'box');
  return b;
}

/** Attaches `o` under `parent` (its position becomes local). */
export function child<T extends SceneObject>(o: T, parent: SceneObject): T { o.parent = parent.id; return o; }

/** A template: hidden, parked out of sight, ignoring taps. */
export function hidden<T extends SceneObject>(o: T, about?: string, tags?: string[]): T {
  o.visible = false; o.position = [0, -60, 0]; o.ignoreTaps = true;
  if (about) o.about = `Template: ${about}`;
  if (tags) o.tags = tags;
  return o;
}

/** An empty group with parts under it. */
export function group(name: string, pos: Vec3, parts: SceneObject[], about?: string): SceneObject[] {
  const g = newObject('group', name, pos);
  if (about) g.about = about;
  for (const p of parts) if (!p.parent) p.parent = g.id;
  return [g, ...parts];
}

/**
 * Helpers pasted at the top of every battle script: seeded random numbers, angles, a circle pushed
 * out of a box, a segment against a box (line of sight, shots) and a circle against a segment.
 * Positions are { x, z } on the ground (2D games use z for their screen y).
 */
export const ACTION_JS = `function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapDeg(a) { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; }
function lerp(a, b, k) { return a + (b - a) * k; }
/** Pushes a circle (o.x, o.z, radius r) out of a box { x, z, hx, hz }; returns the push normal or null. */
function pushOut(o, r, b) {
  const cx = clamp(o.x, b.x - b.hx, b.x + b.hx), cz = clamp(o.z, b.z - b.hz, b.z + b.hz);
  let dx = o.x - cx, dz = o.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.z += dz * k; return { nx: dx / d, nz: dz / d }; }
  // The centre is inside: leave by the nearest side.
  const l = o.x - (b.x - b.hx), rr = (b.x + b.hx) - o.x, t = o.z - (b.z - b.hz), bt = (b.z + b.hz) - o.z, m = Math.min(l, rr, t, bt);
  if (m === l) { o.x = b.x - b.hx - r; return { nx: -1, nz: 0 }; }
  if (m === rr) { o.x = b.x + b.hx + r; return { nx: 1, nz: 0 }; }
  if (m === t) { o.z = b.z - b.hz - r; return { nx: 0, nz: -1 }; }
  o.z = b.z + b.hz + r; return { nx: 0, nz: 1 };
}
/** Where a segment from (x0, z0) to (x1, z1) first enters a box grown by pad: 0..1 along it, or -1. */
function segBox(x0, z0, x1, z1, b, pad) {
  const minX = b.x - b.hx - pad, maxX = b.x + b.hx + pad, minZ = b.z - b.hz - pad, maxZ = b.z + b.hz + pad;
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const p = [-dx, dx, -dz, dz], q = [x0 - minX, maxX - x0, z0 - minZ, maxZ - z0];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return -1; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return -1; if (t > t0) t0 = t; } else { if (t < t0) return -1; if (t < t1) t1 = t; }
  }
  return t0;
}
/** True when nothing in boxes blocks the straight line between two points. */
function clearLine(boxes, x0, z0, x1, z1, pad) {
  for (const b of boxes) { if (b.low) continue; if (segBox(x0, z0, x1, z1, b, pad || 0) >= 0) return false; }
  return true;
}
/** Distance from point (px, pz) to the segment (x0, z0)-(x1, z1). */
function segDist(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - x0) * dx + (pz - z0) * dz) / l2, 0, 1) : 0;
  return Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
}
/** Yaw in degrees (0 = facing +Z, 90 = facing +X) of a direction on the ground. */
function yawOf(dx, dz) { return Math.atan2(dx, dz) * 180 / Math.PI; }
`;
