/**
 * Tap picking: which object is under a finger. The top-most visible object wins: the first real
 * mesh the ray meets (triangles of the drawn meshes, so a sprite or a plate on top beats what is
 * under it; ties go to the object drawn later). Objects set to "Ignore taps" let taps through.
 * When no mesh is under the finger, the nearest bounding box (at least 30 cm) catches the tap, so
 * small things stay easy to hit.
 */
import * as pc from 'playcanvas';
import type { Vec3 } from '../core/schema';
import type { Actor } from './api';
import { rayBox, rayTriangle } from './physics';
import { worldBounds } from './world';

const SKIP_KINDS = new Set(['camera', 'light', 'group', 'screen', 'sound']);
const MAX_VERTS = 60000;

interface MeshData { pos: number[]; idx: number[] | null; }
const MESHES = new WeakMap<pc.Mesh, MeshData | null>();
const INV = new pc.Mat4();
const LO = new pc.Vec3(), LD = new pc.Vec3();

function meshData(mesh: pc.Mesh): MeshData | null {
  if (MESHES.has(mesh)) return MESHES.get(mesh) ?? null;
  let out: MeshData | null = null;
  try {
    const prim = mesh.primitive?.[0];
    if (prim && prim.type === pc.PRIMITIVE_TRIANGLES) {
      const pos: number[] = [];
      const n = mesh.getPositions(pos);
      if (n > 0 && n <= MAX_VERTS) {
        const idx: number[] = [];
        const ni = mesh.getIndices(idx);
        out = { pos, idx: ni > 0 ? idx : null };
      }
    }
  } catch { out = null; }
  MESHES.set(mesh, out);
  return out;
}

/** Distance along the ray to a mesh instance's triangles (or its box when the triangles cannot be read). */
export function rayMeshInstance(mi: pc.MeshInstance, o: Vec3, d: Vec3): number | null {
  if (!mi.visible) return null;
  const wa = mi.aabb;
  const tw = rayBox(o, d, [wa.center.x, wa.center.y, wa.center.z], [wa.halfExtents.x + 1e-4, wa.halfExtents.y + 1e-4, wa.halfExtents.z + 1e-4]);
  if (tw === null) return null;
  // Skinned and morphed meshes move away from their stored vertices: their world box is the best we have.
  if (mi.skinInstance || mi.morphInstance) return tw;
  const mesh = mi.mesh;
  if (!mesh) return tw;
  INV.copy(mi.node.getWorldTransform()).invert();
  INV.transformPoint(LO.set(o[0], o[1], o[2]), LO);
  INV.transformVector(LD.set(d[0], d[1], d[2]), LD);
  const lo: Vec3 = [LO.x, LO.y, LO.z], ld: Vec3 = [LD.x, LD.y, LD.z];
  const la = mesh.aabb;
  const tb = rayBox(lo, ld, [la.center.x, la.center.y, la.center.z], [la.halfExtents.x + 1e-4, la.halfExtents.y + 1e-4, la.halfExtents.z + 1e-4]);
  if (tb === null) return null;
  const data = meshData(mesh);
  if (!data) return tb;
  const prim = mesh.primitive[0];
  const p = data.pos, idx = data.idx;
  const total = idx ? idx.length : Math.floor(p.length / 3);
  const start = prim.base ?? 0, end = Math.min(total, start + (prim.count || total));
  let best: number | null = null;
  const A: Vec3 = [0, 0, 0], B: Vec3 = [0, 0, 0], C: Vec3 = [0, 0, 0];
  for (let k = start; k + 2 < end; k += 3) {
    const i0 = idx ? idx[k] : k, i1 = idx ? idx[k + 1] : k + 1, i2 = idx ? idx[k + 2] : k + 2;
    A[0] = p[i0 * 3]; A[1] = p[i0 * 3 + 1]; A[2] = p[i0 * 3 + 2];
    B[0] = p[i1 * 3]; B[1] = p[i1 * 3 + 1]; B[2] = p[i1 * 3 + 2];
    C[0] = p[i2 * 3]; C[1] = p[i2 * 3 + 1]; C[2] = p[i2 * 3 + 2];
    const t = rayTriangle(lo, ld, A, B, C);
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

/** The drawn mesh instances of an actor (not those of other objects placed under it). */
function meshInstancesOf(a: Actor, owners: Set<pc.GraphNode>): pc.MeshInstance[] {
  const out: pc.MeshInstance[] = [];
  const walk = (node: pc.GraphNode) => {
    if (node !== a.entity && owners.has(node)) return;
    const e = node as pc.Entity;
    if (e.enabled === false) return;
    const r = e.render;
    if (r && r.enabled) for (const mi of r.meshInstances) out.push(mi);
    for (const c of node.children) walk(c);
  };
  walk(a.entity);
  return out;
}

export interface PickOptions { respectIgnore?: boolean; }

/** The actor under screen point (x, y) for this camera, or null. */
export function pickTop(actors: Actor[], cam: pc.CameraComponent, x: number, y: number, opts: PickOptions = {}): Actor | null {
  const from = cam.screenToWorld(x, y, cam.nearClip);
  const to = cam.screenToWorld(x, y, cam.farClip);
  const dir = new pc.Vec3().sub2(to, from).normalize();
  return pickAlongRay(actors, [from.x, from.y, from.z], [dir.x, dir.y, dir.z], opts);
}

export function pickAlongRay(actors: Actor[], o: Vec3, d: Vec3, opts: PickOptions = {}): Actor | null {
  const respect = opts.respectIgnore !== false;
  const owners = new Set<pc.GraphNode>(actors.map((a) => a.entity));
  let precise: { a: Actor; t: number } | null = null;
  let loose: { a: Actor; t: number } | null = null;
  for (const a of actors) {
    if (!a.entity.enabled || SKIP_KINDS.has(a.kind)) continue;
    if (respect && a.built.obj.ignoreTaps) continue;
    if (typeof a.opacity === 'number' && a.opacity < 0.05) continue;
    let tMesh: number | null = null;
    for (const mi of meshInstancesOf(a, owners)) {
      const t = rayMeshInstance(mi, o, d);
      if (t !== null && (tMesh === null || t < tMesh)) tMesh = t;
    }
    // Later objects draw on top: a tie (same depth) goes to the later one.
    if (tMesh !== null && (!precise || tMesh <= precise.t + 1e-4)) precise = { a, t: tMesh };
    const wb = worldBounds(a.built);
    const half: Vec3 = [Math.max((wb.max[0] - wb.min[0]) / 2, 0.15), Math.max((wb.max[1] - wb.min[1]) / 2, 0.15), Math.max((wb.max[2] - wb.min[2]) / 2, 0.15)];
    const tb = rayBox(o, d, wb.center, half);
    if (tb !== null && (!loose || tb < loose.t)) loose = { a, t: tb };
  }
  return precise?.a ?? loose?.a ?? null;
}
