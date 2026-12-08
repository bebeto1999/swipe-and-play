/**
 * Small builders for the racing section's 3D games (Drift Line, Traffic Rush): coloured primitives
 * without physics (the play scripts move everything), library models placed at their real size,
 * hidden templates and a 3D scene with a sky, fog and no ground.
 */
import { newObject, newScene } from '../../core/defaults';
import type { Asset, LookSettings, PostSettings, PrimitiveShape, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, dropPackModel } from '../../library/pack';

export interface PrimOpts { parent?: string; rot?: Vec3; glow?: string; shadows?: boolean; unlit?: boolean; hidden?: boolean; about?: string; tappable?: boolean }

/** A coloured shape the scripts move (no physics body). */
export function prim(name: string, shape: PrimitiveShape, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const p = newObject('primitive', name, pos);
  p.render = { primitive: shape, material: { color, ...(o.glow ? { emissive: o.glow } : {}), ...(o.unlit ? { unlit: true } : {}) }, castShadows: o.shadows ?? false, receiveShadows: true };
  p.scale = scale;
  if (o.rot) p.rotation = o.rot;
  p.physics = undefined;
  if (o.parent) p.parent = o.parent;
  if (o.about) p.about = o.about;
  if (!o.tappable) p.ignoreTaps = true;
  if (o.hidden) { p.visible = false; p.position = [0, -200, 0]; }
  return p;
}

/** An empty group (a template or a holder for parts). */
export function holder(name: string, pos: Vec3, about: string, hidden = false): SceneObject {
  const g = newObject('group', name, hidden ? [0, -200, 0] : pos);
  g.about = about;
  if (hidden) g.visible = false;
  return g;
}

/** A library model (by pack id) standing on `at`, scaled to `height` metres (default its own), no physics. */
export function libModel(assets: Asset[], id: string, name: string, at: Vec3, o: { height?: number; yaw?: number; parent?: string; about?: string; tappable?: boolean } = {}): SceneObject {
  const m = PACK_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`library model ${id} is missing`);
  const drop = dropPackModel(assets, m, at, name);
  for (const a of drop.newAssets) assets.push(a);
  const obj = drop.objects[0];
  if (o.height) { const k = o.height / m.height; obj.scale = obj.scale.map((v) => v * k) as Vec3; }
  obj.physics = undefined;
  if (o.yaw) obj.rotation = [0, o.yaw, 0];
  if (o.parent) obj.parent = o.parent;
  if (o.about) obj.about = o.about;
  if (!o.tappable) obj.ignoreTaps = true;
  return obj;
}

/** The size (metres: width, height, length) of a library model at its natural height. */
export function libSize(id: string): [number, number, number] {
  const m = PACK_MODELS.find((x) => x.id === id);
  const s = (m as { bounds?: { size: [number, number, number] } } | undefined)?.bounds?.size;
  return s ? [s[0], s[1], s[2]] : [1.3, 1.5, 2.9];
}

/** A 3D scene with no ground (the script lays the road), a sky and fog, the sun and a perspective camera. */
export function roadScene(name: string, look: Partial<LookSettings>, post: PostSettings, cam: { pos: Vec3; fov: number; far: number }): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { ...look };
  s.post = { ...post };
  s.gravity = 0;
  s.floorY = null;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const c = s.objects.find((o) => o.kind === 'camera')!;
  c.position = cam.pos;
  c.camera = { fov: cam.fov, ortho: false, orthoHeight: 8, near: 0.1, far: cam.far, clearColor: look.sky ?? '#8FD3FF', main: true };
  c.about = 'The play script puts the camera behind and above the car every frame.';
  return s;
}
