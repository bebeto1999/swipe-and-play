/**
 * The generated art pack (Higgsfield: GPT Image 2.6 sheets, SAM 3D models, a Meshy-rigged hero),
 * shipped in public/library/pack and listed in pack-manifest.json by scripts/slice-sheets.mjs.
 * Nothing is copied into a project until it is dropped into a scene; then the project points at the
 * shipped file by URL and the play test / export inline it.
 */
import { mediaBase } from './media';
import type { Asset, SceneObject, SpriteClip, Vec3 } from '../core/schema';
import { defaultPhysics, newAsset, newObject } from '../core/defaults';
import manifest from './pack-manifest.json';
// Models and sprites made in Blender (scripts/blender/*, scripts/blender-pack.mjs): sea, vehicles, food, farm...
import blender from './blender-manifest.json';

export interface PackImage { id: string; name: string; set: string; file: string; bytes: number; width: number; height: number }
export interface PackAnim { id: string; name: string; set: string; file: string; bytes: number; frames: number; frameWidth: number; frameHeight: number; fps: number; loop: boolean }
/**
 * A library model. Non-rigged ones follow the library convention (shared decision 1, scripts/model-pivot.mjs):
 * the GLB's origin is the bottom centre of the mesh, it is `height` metres tall at scale 1 and it faces +Z
 * (`forward: '+z'`; yaw 0 = facing +Z). So position = the floor point and scale = wanted height / height.
 */
export interface PackModel { id: string; name: string; set: string; file: string; thumb: string; bytes: number; height: number; animated: boolean;
  /** Mesh bounds in metres (scripts/model-bounds.mjs): centre ≈ [0, height/2, 0], size[1] = height. */
  bounds?: { centre: number[]; size: number[] };
  /** Which way the model's front looks at yaw 0: always '+z' for library models. */
  forward?: '+z' }

/** Natural height in metres of a library model at scale 1 (its measured mesh height). */
export function modelNaturalHeight(m: PackModel): number {
  return m.bounds && m.bounds.size[1] > 0 ? m.bounds.size[1] : m.height || 1;
}

/**
 * Where a library model goes and how big it is so that it stands on `at` (its floor point) and is `height`
 * metres tall. Library models have their origin at the bottom centre, so the position is the floor point
 * and the scale is height / natural height; rigged characters stand on their own origin (their feet) too.
 */
export function modelPlacement(m: PackModel, at: Vec3, height = m.height): { position: Vec3; scale: number } {
  if (m.animated) return { position: [at[0], at[1], at[2]], scale: height / (m.height || 1.3) };
  const b = m.bounds;
  const s = height / modelNaturalHeight(m);
  if (m.forward === '+z' || !b) return { position: [at[0], at[1], at[2]], scale: s };
  // A model outside the convention (no `forward`): put the bottom centre of its bounds on the floor point.
  const bottom = b.centre[1] - b.size[1] / 2;
  return { position: [at[0] - b.centre[0] * s, at[1] - bottom * s, at[2] - b.centre[2] * s], scale: s };
}

export const PACK_IMAGES = [...manifest.images, ...blender.images] as PackImage[];
export const PACK_ANIMS = [...manifest.animations, ...blender.animations] as PackAnim[];
export const PACK_MODELS = [...(manifest.models ?? []), ...blender.models] as PackModel[];

/** Animated sprites ready to drop: one or more strips that play("name") switches between. */
export interface PackSprite { id: string; name: string; set: string; blurb: string; clips: Array<{ name: string; anim: string }>; height: number }
export const PACK_SPRITES: PackSprite[] = [
  { id: 'hero', name: 'Hero', set: 'Characters', blurb: 'idle · run · jump', clips: [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }, { name: 'jump', anim: 'hero-jump' }], height: 1.2 },
  { id: 'slime', name: 'Slime', set: 'Enemies', blurb: 'hop · defeat', clips: [{ name: 'hop', anim: 'slime-hop' }, { name: 'defeat', anim: 'slime-defeat' }], height: 0.8 },
  { id: 'bat', name: 'Bat', set: 'Enemies', blurb: 'flap', clips: [{ name: 'fly', anim: 'bat-fly' }], height: 0.8 },
  { id: 'bee', name: 'Bee', set: 'Enemies', blurb: 'flap', clips: [{ name: 'fly', anim: 'bee-fly' }], height: 0.7 },
  { id: 'coin', name: 'Spinning coin', set: 'Pickups', blurb: 'spin', clips: [{ name: 'spin', anim: 'coin-spin' }], height: 0.5 },
  { id: 'gem', name: 'Twinkling gem', set: 'Pickups', blurb: 'twinkle', clips: [{ name: 'twinkle', anim: 'gem-twinkle' }], height: 0.5 },
  { id: 'explosion', name: 'Explosion', set: 'Effects', blurb: 'plays once', clips: [{ name: 'boom', anim: 'explosion' }], height: 1.4 },
  ...(blender.sprites as PackSprite[]),
].filter((s) => s.clips.every((c) => PACK_ANIMS.some((a) => a.id === c.anim)));

export const packUrl = (file: string) => `${mediaBase()}library/${file}`;

export function packCount(): number { return PACK_IMAGES.length + PACK_SPRITES.length + PACK_MODELS.length; }

/** The project asset for a pack file: reuses the one already in the project, else makes it. */
function ensure(assets: Asset[], file: string, make: () => Asset): { asset: Asset; added: boolean } {
  const url = `library/${file}`;
  const have = assets.find((a) => a.meta.url === url);
  if (have) return { asset: have, added: false };
  const asset = make();
  asset.meta.url = url;
  asset.meta.generated = 'higgsfield';
  return { asset, added: true };
}

export function packImageAsset(assets: Asset[], im: PackImage) {
  return ensure(assets, im.file, () => {
    const a = newAsset(im.name, 'image', 'library', im.bytes, { width: im.width, height: im.height, pack: im.id });
    a.mime = 'image/webp';
    return a;
  });
}

export function packAnimAsset(assets: Asset[], an: PackAnim) {
  return ensure(assets, an.file, () => {
    const a = newAsset(an.name, 'spritesheet', 'library', an.bytes, { frameWidth: an.frameWidth, frameHeight: an.frameHeight, cols: an.frames, rows: 1, frames: an.frames, fps: an.fps, pack: an.id });
    a.mime = 'image/webp';
    return a;
  });
}

export function packModelAsset(assets: Asset[], m: PackModel) {
  return ensure(assets, m.file, () => {
    const a = newAsset(m.name, 'model', 'library', m.bytes, { pack: m.id, animated: m.animated });
    a.mime = 'model/gltf-binary';
    return a;
  });
}

/** Objects for a dropped pack item, plus the assets to add to the project. */
export interface PackDrop { objects: SceneObject[]; newAssets: Asset[] }

/** What the scene camera sees, so a background can fill it. */
export interface CameraView { position: Vec3; ortho: boolean; orthoHeight: number; fov: number }

export function dropPackImage(assets: Asset[], im: PackImage, at: Vec3, name: string, cam?: CameraView): PackDrop {
  const { asset, added } = packImageAsset(assets, im);
  const bg = im.set === 'Backgrounds';
  // A background sits behind everything, centred on the camera and tall enough to fill a portrait view.
  const z = -6;
  const viewH = !cam ? 10.6 : cam.ortho ? cam.orthoHeight * 2 : 2 * Math.max(1, cam.position[2] - z) * Math.tan(((cam.fov || 50) * Math.PI) / 360);
  const o = newObject('sprite', name, bg ? [cam?.position[0] ?? at[0], cam?.position[1] ?? at[1] + 2.5, z] : at);
  const h = bg ? Math.round(viewH * 1.04 * 100) / 100 : im.set === 'Tiles' ? 1 : 0.8;
  o.sprite = { asset: asset.id, color: '#FFFFFF', width: Math.round((im.width / im.height) * h * 100) / 100, height: h };
  if (bg) { o.locked = true; o.about = 'the background picture'; }
  if (im.set === 'Tiles') o.physics = defaultPhysics('static', 'box');
  return { objects: [o], newAssets: added ? [asset] : [] };
}

export function dropPackSprite(assets: Asset[], sp: PackSprite, at: Vec3, name: string): PackDrop {
  const newAssets: Asset[] = [];
  const clips: SpriteClip[] = [];
  let ratio = 1;
  for (const c of sp.clips) {
    const an = PACK_ANIMS.find((a) => a.id === c.anim)!;
    const { asset, added } = packAnimAsset([...assets, ...newAssets], an);
    if (added) newAssets.push(asset);
    clips.push({ name: c.name, asset: asset.id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) });
    if (clips.length === 1) ratio = an.frameWidth / an.frameHeight;
  }
  const o = newObject('sprite', name, at);
  o.sprite = { asset: clips[0].asset, color: '#FFFFFF', width: Math.round(ratio * sp.height * 100) / 100, height: sp.height, frames: clips[0].frames, fps: clips[0].fps, clips };
  o.about = `an animated ${sp.name.toLowerCase()} sprite (${sp.clips.map((c) => c.name).join(', ')})`;
  return { objects: [o], newAssets };
}

export function dropPackModel(assets: Asset[], m: PackModel, at: Vec3, name: string): PackDrop {
  const { asset, added } = packModelAsset(assets, m);
  // Stands on the floor at its real height (measured bounds); the rigged hero is in metres with its feet at 0.
  const place = modelPlacement(m, at);
  const o = newObject('model', name, place.position);
  o.scale = m.animated ? [1, 1, 1] : [place.scale, place.scale, place.scale];
  o.render = { asset: asset.id, material: {}, castShadows: true, receiveShadows: true };
  o.physics = defaultPhysics('none', 'box');
  o.about = m.animated ? `the ${m.name.toLowerCase()} model, rigged, with clips it can play` : `the ${m.name.toLowerCase()} model`;
  return { objects: [o], newAssets: added ? [asset] : [] };
}
