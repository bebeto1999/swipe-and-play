/**
 * Small scene builders shared by the sports examples: 3D primitives, groups, hidden templates,
 * library models placed by their floor point, and flat 2D discs and quads.
 */
import { newObject } from '../../core/defaults';
import type { Asset, Project, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import { quad } from '../arcadekit';

export interface Mat { emissive?: string; gloss?: number; metalness?: number; unlit?: boolean; shadows?: boolean; batch?: boolean; opacity?: number }

/** A 3D primitive with a plain material (no physics: the play scripts move things themselves). */
export function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.25, ...(o.metalness !== undefined ? { metalness: o.metalness } : {}), ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) },
    castShadows: o.shadows ?? false, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = undefined;
  b.ignoreTaps = true;
  return b;
}

export function child<T extends SceneObject>(o: T, parent: SceneObject, rot?: Vec3): T { o.parent = parent.id; if (rot) o.rotation = rot; return o; }
export function group(name: string, pos: Vec3, about: string): SceneObject { const g = newObject('group', name, pos); g.about = about; g.ignoreTaps = true; return g; }
export function template(g: SceneObject, about: string): SceneObject { g.visible = false; g.position = [0, -60, 0]; g.about = `Template: ${about}`; g.ignoreTaps = true; return g; }

/** A library model asset (added to the project once) and its natural height. */
export function libModel(p: Project, id: string): { asset: Asset; height: number } {
  const m = PACK_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`no library model ${id}`);
  const { asset, added } = packModelAsset(p.assets, m);
  if (added) p.assets.push(asset);
  return { asset, height: m.bounds?.size[1] || m.height };
}

/** A library model standing on `pos` (models: origin at the bottom centre, front +Z), `height` metres tall. */
export function model(name: string, lib: { asset: Asset; height: number }, pos: Vec3, height: number, o: { yaw?: number; shadows?: boolean; tint?: string } = {}): SceneObject {
  const m = newObject('model', name, pos);
  const s = height / lib.height;
  m.scale = [s, s, s];
  if (o.yaw) m.rotation = [0, o.yaw, 0];
  m.render = { asset: lib.asset.id, material: o.tint ? { color: o.tint } : {}, castShadows: o.shadows ?? true, receiveShadows: true };
  m.physics = undefined;
  m.ignoreTaps = true;
  return m;
}

/** A flat 2D disc (an unlit sphere squashed flat), or a ring (a torus facing the camera). */
export function disc(name: string, pos: Vec3, r: number, color: string, o: { parent?: string; ring?: boolean; visible?: boolean; sy?: number; opacity?: number; tags?: string[] } = {}): SceneObject {
  const d = newObject('primitive', name, pos);
  d.scale = o.ring ? [r * 2, r * 2, r * 2] : [r * 2, r * 2 * (o.sy ?? 1), 0.01];
  if (o.ring) d.rotation = [90, 0, 0];
  d.render = { primitive: o.ring ? 'torus' : 'sphere', material: { color, unlit: true, ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) }, castShadows: false, receiveShadows: false };
  d.physics = undefined;
  if (o.parent) d.parent = o.parent;
  if (o.visible === false) d.visible = false;
  if (o.tags) d.tags = o.tags;
  d.ignoreTaps = true;
  return d;
}

/** A flat 2D coloured quad with no physics. */
export function flat(name: string, pos: Vec3, w: number, h: number, color: string, o: { parent?: string; rot?: number; about?: string; visible?: boolean; tags?: string[]; asset?: string; batch?: boolean } = {}): SceneObject {
  const s = quad(name, pos, w, h, color, { ignoreTaps: true, ...(o.parent ? { parent: o.parent } : {}), ...(o.rot ? { rot: o.rot } : {}), ...(o.about ? { about: o.about } : {}), ...(o.visible === false ? { visible: false } : {}), ...(o.tags ? { tags: o.tags } : {}), ...(o.asset ? { asset: o.asset } : {}), ...(o.batch ? { batch: true } : {}) });
  s.physics = undefined;
  return s;
}
