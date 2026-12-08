/**
 * Paintable / erasable masks over a sprite: a layer of dirt, rust, frost, paint or a scratch-card
 * cover drawn on top of an object, that a finger (a brush) rubs away or paints back on. Cleaning
 * games, scratch cards, colouring, fog of war.
 *
 * A layer is a small grid of coverage values (0 = clean, 1 = fully covered) shown as a texture on a
 * quad just in front of the sprite. The grid and the brush maths are plain data (MaskLayer, MaskSet:
 * tested without a GPU); the engine part only uploads the grid to a texture when it changes.
 *
 * Script API (attachMaskApi; a sprite's layers take its size, any other object (a group over a
 * drawing made of shapes) gives width and height in setMask):
 *
 *   me.setMask({ layer, color, color2, cover, noise, seed, opacity, areas, cols, rows })
 *        adds (or replaces) a layer. areas: where it can be, as [x, y, w, h, "rect" | "ellipse"] in
 *        fractions of the sprite from its bottom-left (default: all of it); cover 0..1 how much of
 *        that starts dirty, noise 0..1 how blotchy, color2 a second shade mixed in by the noise.
 *        Layers added later sit on top.
 *   me.rubMask(point, radius, strength = 1, layer?)    erases in a soft circle (world point, metres);
 *        returns how much of the layer this rub took off (0..1 of the whole layer)
 *   me.paintMask(point, radius, strength = 1, layer?)  paints it back on (inside its areas)
 *   me.maskLeft(layer?)   0..1: how much is still there (1 = as it started); all layers when none named
 *   me.clearMask(layer?)  wipes a layer (or all) clean; me.removeMask(layer?) takes it off the object
 *   me.masks              the layer names, bottom first
 */
import * as pc from 'playcanvas';
import type { Vec3 } from '../core/schema';
import { hexToColor } from './colors';
import { toVec3, type PosLike } from './api';

export type MaskArea = [number, number, number, number, ('rect' | 'ellipse')?];

export interface MaskOptions {
  layer?: string;
  color?: string;
  color2?: string;
  /** 0..1: how much of the area starts covered (1 = all of it). */
  cover?: number;
  /** 0..1: how blotchy the cover and the colour are. */
  noise?: number;
  seed?: number;
  /** Most opacity a fully covered cell shows (default 1). */
  opacity?: number;
  areas?: MaskArea[];
  /** Size of the layer in the object's own units: needed for objects that are not sprites (a group over a drawing). */
  width?: number;
  height?: number;
  /** Grid size; default 64 across and as many rows as the sprite's shape needs. */
  cols?: number;
  rows?: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Small deterministic value noise (0..1) for blotchy dirt. */
function hash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function blotch(x: number, y: number, seed: number): number {
  return valueNoise(x * 4, y * 4, seed) * 0.6 + valueNoise(x * 9, y * 9, seed + 7) * 0.3 + valueNoise(x * 21, y * 21, seed + 13) * 0.1;
}

/** One layer: a coverage grid (row 0 is the TOP of the sprite), its area weights and per-cell colour. */
export class MaskLayer {
  readonly name: string;
  readonly cols: number;
  readonly rows: number;
  readonly alpha: Float32Array;
  /** How much each cell belongs to the layer's areas (0..1, soft at the edges). */
  readonly area: Float32Array;
  readonly opacity: number;
  /** The starting total (maskLeft = now / start). */
  readonly start: number;
  private tone: Uint8Array;
  dirty = true;

  constructor(opts: MaskOptions = {}, aspect = 1) {
    this.name = String(opts.layer ?? 'dirt');
    this.cols = Math.max(4, Math.min(256, Math.round(opts.cols ?? 64)));
    this.rows = Math.max(4, Math.min(256, Math.round(opts.rows ?? this.cols / Math.max(0.25, Math.min(4, aspect || 1)))));
    const n = this.cols * this.rows;
    this.alpha = new Float32Array(n);
    this.area = new Float32Array(n);
    this.tone = new Uint8Array(n * 3);
    this.opacity = clamp01(opts.opacity ?? 1);
    const cover = clamp01(opts.cover ?? 1), noise = clamp01(opts.noise ?? 0.5), seed = Math.floor(opts.seed ?? 1);
    const c1 = hexToColor(opts.color ?? '#6B4A2B'), c2 = hexToColor(opts.color2 ?? opts.color ?? '#4E3420');
    const areas = opts.areas?.length ? opts.areas : [[0, 0, 1, 1, 'rect'] as MaskArea];
    let total = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const u = (c + 0.5) / this.cols, v = 1 - (r + 0.5) / this.rows;   // v from the bottom
        let w = 0;
        for (const [ax, ay, aw, ah, shape] of areas) w = Math.max(w, areaWeight(u, v, ax, ay, aw, ah, shape ?? 'rect', 1.2 / this.cols));
        this.area[i] = w;
        const b = blotch(u * aspect, v, seed);
        // Cover < 1 keeps only the blotchiest places; noise shades the thickness.
        const keep = cover >= 1 ? 1 : clamp01((b - (1 - cover) * 0.75 - 0.12) * 6);
        const thick = 1 - noise * 0.5 + noise * 0.5 * b;
        const a = w * keep * clamp01(thick) * this.opacity;
        this.alpha[i] = a;
        total += a;
        const k = clamp01((b - 0.3) * 2.2 * (0.4 + noise));
        this.tone[i * 3] = Math.round((c1.r + (c2.r - c1.r) * k) * 255);
        this.tone[i * 3 + 1] = Math.round((c1.g + (c2.g - c1.g) * k) * 255);
        this.tone[i * 3 + 2] = Math.round((c1.b + (c2.b - c1.b) * k) * 255);
      }
    }
    this.start = total;
  }

  /** What is left now (sum of coverage). */
  sum(): number { let s = 0; for (let i = 0; i < this.alpha.length; i++) s += this.alpha[i]; return s; }
  /** 0..1 of the starting cover still there. */
  left(): number { return this.start > 0 ? Math.min(1, this.sum() / this.start) : 0; }

  /**
   * A soft round brush at (u, v) (0..1 from the bottom-left), radii in the same units across and up.
   * erase: takes off up to `strength` at the centre, less towards the rim; paint puts it back (up to
   * the layer's opacity, inside its areas). Returns the change as a share of the starting total.
   */
  brush(u: number, v: number, ru: number, rv: number, strength: number, erase: boolean): number {
    if (!(ru > 0) || !(rv > 0) || !(strength > 0)) return 0;
    const c0 = Math.max(0, Math.floor((u - ru) * this.cols)), c1 = Math.min(this.cols - 1, Math.ceil((u + ru) * this.cols));
    const r0 = Math.max(0, Math.floor((1 - v - rv) * this.rows)), r1 = Math.min(this.rows - 1, Math.ceil((1 - v + rv) * this.rows));
    let changed = 0;
    for (let r = r0; r <= r1; r++) {
      const cv = 1 - (r + 0.5) / this.rows;
      for (let c = c0; c <= c1; c++) {
        const cu = (c + 0.5) / this.cols;
        const d2 = ((cu - u) / ru) ** 2 + ((cv - v) / rv) ** 2;
        if (d2 >= 1) continue;
        const amt = strength * Math.min(1, (1 - d2) * 1.25);
        const i = r * this.cols + c;
        const before = this.alpha[i];
        const after = erase ? Math.max(0, before - amt) : Math.min(this.area[i] * this.opacity, before + amt * this.area[i]);
        if (after !== before) { this.alpha[i] = after; changed += Math.abs(after - before); }
      }
    }
    if (changed > 0) this.dirty = true;
    return this.start > 0 ? changed / this.start : 0;
  }

  clear() { this.alpha.fill(0); this.dirty = true; }

  /** RGBA bytes for a cols × rows texture (first row = top of the sprite). */
  pixels(out: Uint8Array = new Uint8Array(this.cols * this.rows * 4)): Uint8Array {
    for (let i = 0; i < this.alpha.length; i++) {
      out[i * 4] = this.tone[i * 3]; out[i * 4 + 1] = this.tone[i * 3 + 1]; out[i * 4 + 2] = this.tone[i * 3 + 2];
      out[i * 4 + 3] = Math.round(clamp01(this.alpha[i]) * 255);
    }
    return out;
  }
}

function areaWeight(u: number, v: number, x: number, y: number, w: number, h: number, shape: 'rect' | 'ellipse', soft: number): number {
  if (shape === 'ellipse') {
    const dx = (u - (x + w / 2)) / (w / 2), dy = (v - (y + h / 2)) / (h / 2);
    const d = Math.sqrt(dx * dx + dy * dy);
    // Distance in from the rim, roughly in sprite fractions.
    return clamp01(((1 - d) * Math.min(w, h)) / 2 / soft + 0.5);
  }
  const inX = Math.min(u - x, x + w - u), inY = Math.min(v - y, y + h - v);
  return clamp01(Math.min(inX, inY) / soft + 0.5);
}

/** Where the object is, for turning a world point into a spot on the sprite. */
export interface MaskFrame {
  /** Sprite size in its own units (before the object's scale). */
  width: number; height: number;
  /** A world point in the object's own space (x right, y up, centred on the sprite). */
  toLocal(p: Vec3): [number, number];
  /** World metres per own unit (the object's scale across and up). */
  scale(): [number, number];
}

/** The layers of one object, with the brush calls in world units. */
export class MaskSet {
  layers: MaskLayer[] = [];
  constructor(public frame: MaskFrame) {}

  set(opts: MaskOptions = {}): MaskLayer {
    const layer = new MaskLayer(opts, this.frame.width / Math.max(1e-6, this.frame.height));
    const at = this.layers.findIndex((l) => l.name === layer.name);
    if (at >= 0) this.layers[at] = layer; else this.layers.push(layer);
    return layer;
  }
  get(name?: string): MaskLayer | undefined {
    if (name !== undefined && name !== null && name !== '') return this.layers.find((l) => l.name === String(name));
    // No name: the top-most layer that still has something on it (else the top one).
    for (let i = this.layers.length - 1; i >= 0; i--) if (this.layers[i].sum() > 1e-6) return this.layers[i];
    return this.layers[this.layers.length - 1];
  }
  /** The brush in world units: returns the share of the layer changed. */
  brush(point: Vec3, radius: number, strength: number, erase: boolean, name?: string): number {
    const layer = this.get(name);
    if (!layer) return 0;
    const [lx, ly] = this.frame.toLocal(point);
    const [sx, sy] = this.frame.scale();
    const u = lx / this.frame.width + 0.5, v = ly / this.frame.height + 0.5;
    const ru = radius / Math.max(1e-6, Math.abs(sx) * this.frame.width), rv = radius / Math.max(1e-6, Math.abs(sy) * this.frame.height);
    return layer.brush(u, v, ru, rv, strength, erase);
  }
  left(name?: string): number {
    if (name) return this.get(name)?.left() ?? 0;
    let s = 0, t = 0;
    for (const l of this.layers) { s += l.sum(); t += l.start; }
    return t > 0 ? Math.min(1, s / t) : 0;
  }
  clear(name?: string) { for (const l of name ? this.layers.filter((x) => x.name === name) : this.layers) l.clear(); }
  remove(name?: string): MaskLayer[] {
    const gone = name ? this.layers.filter((l) => l.name === name) : [...this.layers];
    this.layers = this.layers.filter((l) => !gone.includes(l));
    return gone;
  }
  names(): string[] { return this.layers.map((l) => l.name); }
}

// ---------- the engine side ----------

/** What attachMaskApi needs of an actor (an Actor has all of it). */
export interface MaskActor {
  entity: pc.Entity;
  built: { obj: { sprite?: { width: number; height: number } }; visual?: pc.Entity };
  [key: string]: unknown;
}

interface Drawn { layer: MaskLayer; entity: pc.Entity | null; texture: pc.Texture | null; mat: pc.StandardMaterial | null }

/** Adds setMask / rubMask / paintMask / maskLeft / clearMask / removeMask / masks to an actor. */
export function attachMaskApi(actor: MaskActor): void {
  let set: MaskSet | null = null;
  const drawn = new Map<MaskLayer, Drawn>();
  let fixed: [number, number] | null = null;
  const size = (): [number, number] => {
    if (fixed) return fixed;
    const sp = actor.built.obj.sprite;
    if (sp) return [Math.abs(sp.width) || 1, Math.abs(sp.height) || 1];
    return [1, 1];
  };
  const frame: MaskFrame = {
    get width() { return size()[0]; },
    get height() { return size()[1]; },
    toLocal(p) {
      const inv = actor.entity.getWorldTransform().clone().invert();
      const l = inv.transformPoint(new pc.Vec3(p[0], p[1], p[2]));
      return [l.x, l.y];
    },
    scale() { const s = actor.entity.getWorldTransform().getScale(new pc.Vec3()); return [s.x, s.y]; },
  };
  const ensure = () => (set ??= new MaskSet(frame));
  const upload = (d: Drawn) => {
    if (!d.texture || !d.layer.dirty) return;
    const px = d.texture.lock() as Uint8Array;
    d.layer.pixels(px);
    d.texture.unlock();
    d.layer.dirty = false;
  };
  const draw = (layer: MaskLayer, index: number): Drawn => {
    const d: Drawn = { layer, entity: null, texture: null, mat: null };
    try {
      const app = pc.Application.getApplication();
      const device = app?.graphicsDevice;
      if (!device) return d;
      const tex = new pc.Texture(device, {
        name: `mask-${layer.name}`, width: layer.cols, height: layer.rows, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
        minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      });
      const m = new pc.StandardMaterial();
      m.diffuse.set(0, 0, 0); m.emissive.set(1, 1, 1); m.useLighting = false;
      m.emissiveMap = tex; m.opacityMap = tex; m.opacityMapChannel = 'a';
      m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE;
      m.update();
      const e = new pc.Entity(`mask ${layer.name}`);
      e.addComponent('render', { type: 'plane', material: m, castShadows: false, receiveShadows: false });
      const [w, h] = size();
      e.setLocalEulerAngles(90, 0, 0);
      e.setLocalPosition(0, 0, 0.004 * (index + 1));
      e.setLocalScale(w, 1, h);
      actor.entity.addChild(e);
      d.entity = e; d.texture = tex; d.mat = m;
      upload(d);
    } catch { /* no graphics (tests): data only */ }
    return d;
  };
  const drop = (layer: MaskLayer) => {
    const d = drawn.get(layer);
    if (!d) return;
    d.entity?.destroy(); d.texture?.destroy(); d.mat?.destroy?.();
    drawn.delete(layer);
  };
  actor.setMask = (opts: MaskOptions = {}) => {
    if (Number(opts.width) > 0 && Number(opts.height) > 0) fixed = [Number(opts.width), Number(opts.height)];
    const s = ensure();
    const old = s.layers.find((l) => l.name === String(opts.layer ?? 'dirt'));
    if (old) drop(old);
    const layer = s.set(opts);
    drawn.set(layer, draw(layer, s.layers.indexOf(layer)));
    return layer.name;
  };
  const brush = (erase: boolean) => (point: PosLike, radius: number, strength = 1, layer?: string) => {
    if (!set) return 0;
    const got = set.brush(toVec3(point), Number(radius) || 0, Number(strength) || 0, erase, layer);
    for (const d of drawn.values()) upload(d);
    return got;
  };
  actor.rubMask = brush(true);
  actor.paintMask = brush(false);
  actor.maskLeft = (layer?: string) => (set ? set.left(layer) : 0);
  actor.clearMask = (layer?: string) => { if (!set) return; set.clear(layer); for (const d of drawn.values()) upload(d); };
  actor.removeMask = (layer?: string) => { if (!set) return; for (const l of set.remove(layer)) drop(l); };
  Object.defineProperty(actor, 'masks', { get: () => (set ? set.names() : []), configurable: true, enumerable: false });
}
