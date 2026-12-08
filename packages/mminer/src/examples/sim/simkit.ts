/**
 * Small builders shared by the simulation & idle examples (Pizza Rush, Idle Mine, Sunny Farm,
 * Burger Stack, Clean & Shine): flat 2D scenes, coloured shapes (unlit, so they show their exact
 * colour), hidden templates, library models and the title / pause screens. The level games also use
 * the shared level kit (../levelkit.ts) for the level grid, stars and results.
 */
import { defaultPhysics, newObject, newScene, newScreen } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Screen, ScreenElement, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import { act, el, sprite, words } from '../levelkit';

export { act, el, rule, when, sprite, words, packImage } from '../levelkit';

/** A 2D scene seen straight on by an orthographic camera over a plain colour (no lights, no gravity). */
export function flat2d(name: string, bg: string, orthoHeight: number, cam: [number, number] = [0, 0], post?: PostSettings): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: bg, horizon: bg };
  s.gravity = 0;
  s.floorY = null;
  if (post) s.post = { ...post };
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  const c = s.objects.find((o) => o.kind === 'camera')!;
  c.position = [cam[0], cam[1], 10];
  c.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 60, clearColor: bg, main: true };
  return s;
}

/** A coloured rectangle (or an image when `asset` is given) that taps pass through. */
export function rect(name: string, pos: Vec3, w: number, h: number, color: string, o: { asset?: string; parent?: string; rot?: number; visible?: boolean; tags?: string[]; about?: string; batch?: boolean; taps?: boolean } = {}): SceneObject {
  const q = sprite(name, pos, w, h, { color, ...o });
  if (!o.taps) q.ignoreTaps = true;
  return q;
}

/** A flat ellipse (a squashed unlit sphere): buns, patties, heads, coins, plates. */
export function oval(name: string, pos: Vec3, w: number, h: number, color: string, o: { parent?: string; visible?: boolean; rot?: number; tags?: string[] } = {}): SceneObject {
  const d = newObject('primitive', name, pos);
  d.scale = [w, h, 0.05];
  d.render = { primitive: 'sphere', material: { color, unlit: true }, castShadows: false, receiveShadows: false };
  d.physics = undefined;
  if (o.parent) d.parent = o.parent;
  if (o.visible === false) d.visible = false;
  if (o.rot) d.rotation = [0, 0, o.rot];
  if (o.tags) d.tags = o.tags;
  d.ignoreTaps = true;
  return d;
}

/** World text that taps pass through. */
export function label(name: string, text: string, pos: Vec3, size: number, color: string, parent?: string): SceneObject {
  const t = words(name, text, pos, size, color, parent);
  t.ignoreTaps = true;
  return t;
}

/** Turns an object into a hidden template (parked out of sight). */
export function hidden<T extends SceneObject>(o: T, about: string, park: Vec3 = [0, -60, 0]): T {
  o.visible = false;
  if (!o.parent) o.position = [...park] as Vec3;
  o.about = `Template: ${about}`;
  o.ignoreTaps = true;
  return o;
}

/** An empty group (a template root or an organiser). */
export function group(name: string, pos: Vec3 = [0, 0, 0]): SceneObject {
  const g = newObject('group', name, pos);
  g.physics = defaultPhysics('none', 'box');
  return g;
}

// ---------- 3D ----------

export interface PrimOpts { parent?: string; rot?: Vec3; gloss?: number; emissive?: string; unlit?: boolean; opacity?: number; shadows?: boolean; batch?: boolean; visible?: boolean; tags?: string[] }

/** A 3D primitive without physics. */
export function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'capsule' | 'torus' | 'plane', pos: Vec3, size: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = size;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.35, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) },
    castShadows: o.shadows ?? true, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = undefined;
  if (o.parent) b.parent = o.parent;
  if (o.rot) b.rotation = o.rot;
  if (o.visible === false) b.visible = false;
  if (o.tags) b.tags = o.tags;
  b.ignoreTaps = true;
  return b;
}

/** The project asset of a library model (added the first time). */
export function libModel(p: Project, id: string): Asset {
  const m = PACK_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`no library model ${id}`);
  const { asset, added } = packModelAsset(p.assets, m);
  if (added) p.assets.push(asset);
  return asset;
}

/** Natural height of a library model (metres at scale 1). */
export function libHeight(id: string): number {
  const m = PACK_MODELS.find((x) => x.id === id);
  return m?.bounds?.size[1] || m?.height || 1;
}

/** A library model standing on its floor point, `height` metres tall, turned to `yaw`. */
export function model(p: Project, name: string, id: string, pos: Vec3, height: number, yaw = 0, o: { parent?: string; visible?: boolean; tint?: string } = {}): SceneObject {
  const asset = libModel(p, id);
  const s = height / libHeight(id);
  const m = newObject('model', name, pos);
  m.scale = [s, s, s];
  m.rotation = [0, yaw, 0];
  m.render = { asset: asset.id, material: o.tint ? { color: o.tint } : {}, castShadows: true, receiveShadows: true };
  m.physics = undefined;
  if (o.parent) m.parent = o.parent;
  if (o.visible === false) m.visible = false;
  m.ignoreTaps = true;
  return m;
}

// ---------- screens ----------

/** A pause overlay: Resume, Restart and Menu (plus extra lines). */
export function pauseOverlay(bg: string, menuScene: string, extra: ScreenElement[] = [], restart = true): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = bg;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge' }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    ...(restart ? [el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] })] : []),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('save'), act('goToScene', { scene: menuScene })] }),
  ];
  return s;
}

/** The pause button for a HUD (top right). */
export const pauseButton = (): ScreenElement => el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] });
