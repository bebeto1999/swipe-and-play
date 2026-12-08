/**
 * Shared pieces of the "Merge & sort" section games (Car Jam, Shelf Sort, Merge Café, Fruit Drop,
 * Tile Trio): library art from the Blender pack as project assets, primitive builders for flat 2D
 * shapes (discs, rounded slabs) and 3D props, a start screen with a how-to-play card, the results
 * screen of the endless games, and a seeded random generator the play scripts paste in so a level
 * (or a test) plays the same way every time.
 */
import { defaultPhysics, newObject, newScreen } from '../../core/defaults';
import type { Asset, PrimitiveShape, SceneObject, Screen, Vec3 } from '../../core/schema';
import blender from '../../library/blender-manifest.json';
import { libraryArt } from '../library-art';
import { act, el, type ScreenColors } from '../arcadekit';

interface ManifestImage { id: string; name: string; file: string; bytes: number; width: number; height: number }
interface ManifestModel { id: string; name: string; file: string; bytes: number; height: number; bounds?: { centre: number[]; size: number[] } }

const IMAGES = blender.images as ManifestImage[];
const MODELS = blender.models as ManifestModel[];

/** A Blender-pack picture (public/library/blender/<id>.webp) as a project asset, plus its aspect (width / height). */
export function packImage(id: string): { asset: Asset; aspect: number } {
  const im = IMAGES.find((x) => x.id === id);
  if (!im) throw new Error(`no library image ${id}`);
  return { asset: libraryArt({ file: im.file, kind: 'image', bytes: im.bytes, name: im.name, meta: { width: im.width, height: im.height, pack: im.id } }), aspect: im.width / im.height };
}

/** A library model (public/library/models/<id>.glb: origin at the bottom centre, metres, front +Z) and its measured size [w, h, l]. */
export function packModel(id: string): { asset: Asset; size: Vec3 } {
  const m = MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`no library model ${id}`);
  const s = m.bounds?.size ?? [1, m.height, 1];
  return { asset: libraryArt({ file: m.file, kind: 'model', bytes: m.bytes, name: m.name, meta: { pack: m.id } }), size: [s[0], s[1], s[2]] };
}

export interface PrimOpts {
  rot?: Vec3; gloss?: number; emissive?: string; unlit?: boolean; opacity?: number; batch?: boolean;
  shadows?: boolean; parent?: string; about?: string; tags?: string[]; visible?: boolean; ignoreTaps?: boolean;
}

/** A primitive shape (box, sphere, cylinder...) with a plain material. */
export function shape(name: string, kind: PrimitiveShape, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const p = newObject('primitive', name, pos);
  p.scale = scale;
  if (o.rot) p.rotation = o.rot;
  p.render = {
    primitive: kind,
    material: {
      color, gloss: o.gloss ?? 0.3,
      ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
    },
    castShadows: !!o.shadows, receiveShadows: !!o.shadows,
    ...(o.batch ? { batch: true } : {}),
  };
  p.physics = defaultPhysics('none', 'box');
  if (o.parent) p.parent = o.parent;
  if (o.about) p.about = o.about;
  if (o.tags) p.tags = o.tags;
  if (o.visible === false) p.visible = false;
  if (o.ignoreTaps) p.ignoreTaps = true;
  return p;
}

/** A flat round disc facing the 2D camera (a cylinder turned to face +z), `d` across. */
export function disc(name: string, pos: Vec3, d: number, color: string, o: PrimOpts = {}): SceneObject {
  return shape(name, 'cylinder', pos, [d, 0.04, d], color, { unlit: true, ...o, rot: [90, 0, 0] });
}

/** A picture sprite of a given height (its width follows the picture). */
export function picture(name: string, art: { asset: Asset; aspect: number }, pos: Vec3, h: number, o: { parent?: string; about?: string; rot?: number; visible?: boolean; ignoreTaps?: boolean; batch?: boolean } = {}): SceneObject {
  const s = newObject('sprite', name, pos);
  s.sprite = { asset: art.asset.id, color: '#FFFFFF', width: Math.round(art.aspect * h * 1000) / 1000, height: h, ...(o.batch ? { batch: true } : {}) };
  s.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
  if (o.parent) s.parent = o.parent;
  if (o.about) s.about = o.about;
  if (o.rot) s.rotation = [0, 0, o.rot];
  if (o.visible === false) s.visible = false;
  if (o.ignoreTaps) s.ignoreTaps = true;
  return s;
}

/** A picture that fits inside a box of `size` (the longer side of the picture fills it). */
export function fitPicture(name: string, art: { asset: Asset; aspect: number }, pos: Vec3, size: number, o: Parameters<typeof picture>[4] = {}): SceneObject {
  return picture(name, art, pos, art.aspect >= 1 ? size / art.aspect : size, o);
}

/** Hides an object and parks it out of sight: a template the play script copies. */
export function template<T extends SceneObject>(o: T, about?: string): T {
  o.visible = false;
  o.position = [60, 60, 0];
  if (about) o.about = about;
  return o;
}

/**
 * The start screen: title, a tagline, a short how-to-play card, the Play button and a line with the
 * player's best (any {variable}).
 */
export function startScreen(o: { title: string; tagline: string; howTo: string[]; play: { label: string; scene: string }; best?: string; c: ScreenColors }): Screen {
  const s = newScreen('Menu screen', 'hud');
  s.elements = [
    el({ type: 'text', text: o.title, anchor: 'top', size: 'huge', color: o.c.text }),
    el({ type: 'text', text: o.tagline, anchor: 'top', color: o.c.accent }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: o.c.gold }),
    ...o.howTo.map((line) => el({ type: 'text', text: line, anchor: 'bottom', size: 'small', color: o.c.dim })),
    el({ type: 'button', text: o.play.label, anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: o.play.scene })] }),
    ...(o.best ? [el({ type: 'text', text: o.best, anchor: 'bottom', size: 'small', color: o.c.gold })] : []),
  ];
  return s;
}

/**
 * Results of an endless game: the play script fills resultTitle, resultStars, resultLine1/2 and shows
 * it. Play again restarts the scene; Menu goes back to the start.
 */
export function endlessResults(c: ScreenColors, menuScene = 'Menu'): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: c.text }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: c.gold }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: c.accent }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: menuScene })] }),
  ];
  return s;
}

/** Pause for an endless game: resume, restart, menu. */
export function endlessPause(c: ScreenColors, extra: Screen['elements'] = []): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: c.text }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

/**
 * A seeded random generator pasted into play scripts: rng(seed) returns a function giving 0..1.
 * Seed 0 picks a fresh seed (real play); tests and level data pass a fixed one.
 */
export const RNG_JS = `function makeRng(seed) {
  let s = (Number(seed) || Math.floor(Math.random() * 2147483647)) >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
`;

/** The same generator for level builders in TypeScript (identical sequence to RNG_JS). */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates with a given random source. */
export function shuffled<T>(list: T[], rnd: () => number): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
