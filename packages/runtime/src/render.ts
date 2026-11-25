import type { Deck, Look } from '@sap/deck';
import { packFrame, packSlotOf, type HeroPose, type PackManifestData } from '@sap/deck/art';
import { artKind } from '@sap/deck/vocabulary';
import { LightPass, type LightPathChoice } from './lightpass';
import { PARTICLE_SECONDS } from './stickers';
import type { Body, OverlayBox, Snapshot } from './types';
import { WORLD, type HitBox, type HitTarget, type TimeOfDayWord } from './words';

/**
 * The display (v2.0 step 4): draws a `Snapshot` onto a 2D canvas, interpolating each body between its last
 * two ticks by `alpha`, inside a letterbox that fits `WORLD` (360 by 640) into the canvas. Without a pack every
 * thing is a stand-in (a rounded shape in a colour of its own, the hero in lime), and a URL
 * or a screened picture is drawn when it has loaded. Every drawn thing and overlay box lands in the hit
 * record (`hitAt`, `parts`) in CSS pixels, so `sap:hit` and `sap:parts` answer from the runtime as v1 did.
 * Step 5: the light pass (`lightpass.ts`) adds its halo behind the things and its darkness over them, under the
 * overlays and the HUD. Step 7: with a pack (`PackArt`: its manifest and the URL of its folder) a `pack:<slot>` ref
 * is drawn from the pack's atlas (one image per atlas, loaded once; a source rectangle per frame, `packFrame`): the
 * hero's pose from the body's state (hurt while safe, jump in the air, move and idle alternating on the ground at
 * speed), a tile repeated across a ground strip, the three parallax layers behind the things over the runtime's own
 * sky, the puff's frames for the particles and the heart for the lives. A slot the pack lacks, or an atlas still
 * loading, keeps the stand-in. Nothing here changes the simulation. The look borrows the Sticker theme's colours (paper, ink, lime, pink);
 * the game origin's canvases are outside Hallmark's scope (`design.md`).
 */
export interface PackArt {
  manifest: PackManifestData;
  /** The URL of the pack's folder, ending in a slash: the atlases and sounds are named relative to it. */
  base: string;
}

/** How fast a layer scrolls against the camera, far to near; the layer's height is the world's. */
export const LAYER_PARALLAX: Readonly<Record<'layer-far' | 'layer-mid' | 'layer-near', number>> = { 'layer-far': 0.15, 'layer-mid': 0.35, 'layer-near': 0.6 };
/** The hero alternates `move` and `idle` every this many ticks while it runs: a two-frame walk. */
export const WALK_TICKS = 8;
/** Units a tick of sideways speed that counts as moving (a pixel a frame, about). */
const MOVING_SPEED = 20;

/**
 * v2.0 step 10: a picture with `spin: air` makes one full turn in this long while its thing is in the air (about the
 * rhythm runner's jump), upright again from then on and when it lands. Display only.
 */
export const AIR_TURN_SECONDS = 0.55;
/** v2.0 step 10: the get-ready hover of a `begin: tap` card, its height (units) and its period (ticks). */
export const HOVER_UNITS = 6;
const HOVER_TICKS = 50;

/**
 * The hero's pose from a body's state (display only: the simulation never reads it). v2.0 step 10: a flier (a hero
 * with `flap`) wears `jump` going up and `move` coming down (wings up on the flap, swept back in the fall), and
 * flaps while a card waits for its first tap.
 */
export function poseOf(b: Body, tick: number, flier = false, waiting = false): HeroPose {
  if (b.safe > 0) return 'hurt';
  if (flier && waiting) return Math.floor(tick / WALK_TICKS) % 2 === 0 ? 'jump' : 'move';
  if (flier && !b.grounded) return b.vy < 0 ? 'jump' : 'move';
  if (b.gravity && !b.grounded && b.kind !== 'floats') return 'jump';
  if (Math.abs(b.vx) >= MOVING_SPEED || b.driven) return Math.floor(tick / WALK_TICKS) % 2 === 0 ? 'move' : 'idle';
  return 'idle';
}
export interface StageTransform {
  scale: number;
  ox: number;
  oy: number;
}

/** The letterbox: the world scaled to fit, centred (the bars are the sky's colour). */
export function stageTransform(w: number, h: number): StageTransform {
  const scale = Math.max(0.01, Math.min(w / WORLD.w, h / WORLD.h));
  return { scale, ox: (w - WORLD.w * scale) / 2, oy: (h - WORLD.h * scale) / 2 };
}

/** CSS pixels of the canvas to stage units (the world's screen without the camera). */
export function toStage(t: StageTransform, x: number, y: number): { x: number; y: number } {
  return { x: (x - t.ox) / t.scale, y: (y - t.oy) / t.scale };
}

const PAPER = '#F3EFE6';
const CARD = '#FFFDF8';
const INK = '#141413';
const LIME = '#C8F03A';
const PINK = '#D4106A';
const SKIES: Readonly<Record<TimeOfDayWord, { top: string; bottom: string; far: string; ground: string; soil: string }>> = {
  dawn: { top: '#F6C9A0', bottom: '#FBE7C6', far: '#E7A98C', ground: '#8FCB7A', soil: '#8B5E3C' },
  day: { top: '#8ED3F5', bottom: '#DDF3FF', far: '#A9DDF5', ground: '#7BC96F', soil: '#8B5E3C' },
  dusk: { top: '#6B5FA8', bottom: '#F28C6B', far: '#8C6FB0', ground: '#5E9E63', soil: '#6B4A33' },
  night: { top: '#141C3A', bottom: '#2B3566', far: '#1F2A52', ground: '#3E6E52', soil: '#4A3426' },
};
const STAND_INS = ['#FF8A5B', '#5BB8FF', '#FFD166', '#C77DFF', '#06D6A0', '#EF476F', '#8ECAE6', '#F4A261'];

export interface RendererOptions {
  deck: Deck;
  /** Loads a picture for an art ref's URL; null when it cannot (the stand-in stays). */
  loadImage?: (url: string) => Promise<HTMLImageElement | null>;
  /** Turns an art ref into a URL to load (a relative URL against the deck's, a screened key against the media bucket), or null for a stand-in. */
  resolveArt?: (ref: string) => string | null;
  /** Step 5: the light pass's path (`auto`: WebGL, else the 2D fallback) and its canvases' maker and clock (tests). */
  lightPath?: LightPathChoice;
  createCanvas?: () => HTMLCanvasElement | null;
  now?: () => number;
  /** Step 7: the deck's pack, loaded by the page; absent or null: `pack:` refs are stand-ins. */
  pack?: PackArt | null;
}

/** A frame as drawn: its atlas and source rectangle, and a layer's first row with art. */
interface AtlasFrame {
  img: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  top: number;
}

export type PackState = 'none' | 'loading' | 'ready' | 'failed';

interface Part {
  target: HitTarget;
  box: HitBox;
}

export class Renderer {
  private readonly deck: Deck;
  private readonly images = new Map<string, HTMLImageElement | null>();
  private readonly pending = new Set<string>();
  private readonly loadImage: ((url: string) => Promise<HTMLImageElement | null>) | null;
  private readonly resolveArt: (ref: string) => string | null;
  private readonly colours = new Map<string, string>();
  private parts: Part[] = [];
  private transform: StageTransform = { scale: 1, ox: 0, oy: 0 };
  /** A Dress pick: the look a thing wears now (the simulation's own copy drives sizes; this drives the picture). */
  private readonly looks = new Map<string, Look>();
  /** Step 5: the darkness layer and the lights, between the world and the overlays; kept across restarts, released by `destroy`. */
  readonly lights: LightPass;
  /** Step 7: the pack and its atlases (one image each), asked for once at construction. */
  private readonly pack: PackArt | null;
  private readonly atlases = new Map<string, HTMLImageElement | null>();
  private atlasesPending = 0;
  /** v2.0 step 10: the things whose hero flaps (their pose follows the flap), and the tick each `spin: air` body left the ground. */
  private readonly fliers: ReadonlySet<string>;
  private readonly airborne = new Map<number, number>();
  /** v2.0 step 10: the line under a lost game's result when the page restarts it on a tap (`RuntimePlayer` `retryOnTap`). */
  overHint: string | null = null;

  constructor(options: RendererOptions) {
    this.deck = options.deck;
    this.fliers = new Set(options.deck.things.filter((t) => t.control?.some((c) => c.does === 'flap')).map((t) => t.id));
    this.loadImage = options.loadImage ?? null;
    this.resolveArt = options.resolveArt ?? ((ref) => (artKind(ref) === 'url' ? ref : null));
    options.deck.things.forEach((t, i) => this.colours.set(t.id, STAND_INS[i % STAND_INS.length] ?? '#999'));
    this.lights = new LightPass({ deck: options.deck, path: options.lightPath, createCanvas: options.createCanvas, now: options.now });
    this.pack = options.pack ?? null;
    if (this.pack && this.loadImage) {
      for (const atlas of this.pack.manifest.atlases) {
        this.atlasesPending += 1;
        void this.loadImage(`${this.pack.base}${atlas.file}`).then(
          (img) => this.atlasLoaded(atlas.file, img),
          () => this.atlasLoaded(atlas.file, null),
        );
      }
    }
  }

  private atlasLoaded(file: string, img: HTMLImageElement | null): void {
    this.atlases.set(file, img && img.width > 0 ? img : null);
    this.atlasesPending -= 1;
  }

  /** The pack's id, or an empty string. */
  get packId(): string {
    return this.pack?.manifest.pack ?? '';
  }

  /** Whether the pack's atlases are there to draw from. */
  get packState(): PackState {
    if (!this.pack) return 'none';
    if (this.atlasesPending > 0) return 'loading';
    return this.pack.manifest.atlases.every((a) => this.atlases.get(a.file)) ? 'ready' : 'failed';
  }

  /** A pack slot's frame with its atlas loaded, or null (no pack, no slot, not loaded yet, or failed). */
  private frame(slot: string, pose?: string): AtlasFrame | null {
    if (!this.pack) return null;
    const found = packFrame(this.pack.manifest, slot, pose);
    const img = found ? this.atlases.get(found.atlas) : null;
    if (!found || !img) return null;
    return { img, sx: found.x, sy: found.y, sw: found.w, sh: found.h, top: Math.min(found.top ?? 0, found.h - 1) };
  }

  /** Every frame of a slot, in the manifest's order, when the atlas is there (the puff's frames by age). */
  private frames(slot: string): AtlasFrame[] {
    const found = this.pack?.manifest.slots.find((s) => s.id === slot);
    if (!found) return [];
    return found.frames.map((f) => this.frame(slot, f.pose)).filter((f): f is AtlasFrame => f !== null);
  }

  get stage(): StageTransform {
    return this.transform;
  }

  destroy(): void {
    this.lights.destroy();
  }

  /** The thing drawn under (x, y) in CSS pixels, topmost first, or null. */
  hitAt(x: number, y: number): Part | null {
    for (let i = this.parts.length - 1; i >= 0; i -= 1) {
      const p = this.parts[i] as Part;
      const pad = Math.max(0, (32 - p.box.w) / 2);
      if (x >= p.box.x - pad && x <= p.box.x + p.box.w + pad && y >= p.box.y - pad && y <= p.box.y + p.box.h + pad) return { target: p.target, box: { ...p.box } };
    }
    return null;
  }

  /** Every part of the last frame, bottom to top. */
  all(): Part[] {
    return this.parts.map((p) => ({ target: p.target, box: { ...p.box } }));
  }

  private picture(thing: string): HTMLImageElement | null {
    const def = this.deck.things.find((t) => t.id === thing);
    const ref = (this.looks.get(thing) ?? def?.look)?.art;
    if (!ref) return null;
    if (this.images.has(ref)) return this.images.get(ref) ?? null;
    const url = this.resolveArt(ref);
    if (!url || !this.loadImage || this.pending.has(ref)) return null;
    this.pending.add(ref);
    void this.loadImage(url).then(
      (img) => this.images.set(ref, img),
      () => this.images.set(ref, null),
    );
    return null;
  }

  /** One frame: the snapshot at `alpha` between its last two ticks, on a canvas of `w` by `h` CSS pixels. */
  draw(g: CanvasRenderingContext2D, snap: Snapshot, alpha: number, w: number, h: number): void {
    const t = stageTransform(w, h);
    this.transform = t;
    this.parts = [];
    const sky = SKIES[snap.sky] ?? SKIES.day;
    // The shake: a decaying offset from the tick, never from a clock (the world, the lights and the overlays share it).
    const k = snap.shake > 0 ? snap.shake * 14 : 0;
    const shake = { x: k ? ((snap.tick % 3) - 1) * k : 0, y: k ? ((snap.tick % 2) * 2 - 1) * k * 0.6 : 0 };
    const stage = () => {
      g.translate(t.ox, t.oy);
      g.scale(t.scale, t.scale);
      if (k) g.translate(shake.x, shake.y);
    };
    // Step 5: the light pass readies its map, adds its halo to the sky (light in the air, behind the things, so a
    // lit thing keeps its colours), and lays the darkness over the world and the letterbox bars, under the
    // overlays and the HUD (which stay fully lit).
    this.lights.begin(snap, alpha, w, h, t, shake);
    g.save();
    g.fillStyle = sky.top;
    g.fillRect(0, 0, w, h);
    stage();
    this.drawSky(g, sky, snap);
    this.drawLayers(g, snap);
    g.restore();
    this.lights.halo(g);
    g.save();
    stage();
    g.beginPath();
    g.rect(0, 0, WORLD.w, WORLD.h);
    g.clip();
    g.translate(-snap.camera.x, -snap.camera.y);
    const sorted = [...snap.bodies].sort((a, b) => layer(a) - layer(b));
    for (const b of sorted) this.drawBody(g, b, alpha, snap, sky);
    this.drawAim(g, snap);
    this.drawParticles(g, snap);
    g.restore();
    this.lights.darkness(g);
    g.save();
    stage();
    this.drawOverlays(g, snap);
    this.drawHud(g, snap);
    if (snap.hitStop > 0) {
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(0, 0, WORLD.w, WORLD.h);
    }
    if (snap.over) this.drawOver(g, snap);
    g.restore();
  }

  private box(target: HitTarget, x: number, y: number, bw: number, bh: number): void {
    const t = this.transform;
    this.parts.push({ target, box: { x: t.ox + x * t.scale, y: t.oy + y * t.scale, w: bw * t.scale, h: bh * t.scale } });
  }

  private drawSky(g: CanvasRenderingContext2D, sky: (typeof SKIES)['day'], snap: Snapshot): void {
    g.fillStyle = sky.top;
    g.fillRect(0, 0, WORLD.w, WORLD.h * 0.55);
    g.fillStyle = sky.bottom;
    g.fillRect(0, WORLD.h * 0.55, WORLD.w, WORLD.h * 0.45);
    if (snap.sky === 'night') {
      g.fillStyle = '#FFF6D5';
      for (let i = 0; i < 14; i += 1) g.fillRect(((i * 97) % WORLD.w) + 4, (i * 53) % 260, 2, 2);
    }
    // Step 7: a pack's layers replace the stand-in hills (drawn by `drawLayers` when the pack is there).
    if (this.packState === 'ready') return;
    // Far hills, parallax at a third of the camera.
    g.fillStyle = sky.far;
    const shift = -(snap.camera.x * 0.3) % 240;
    for (let i = -1; i < 3; i += 1) {
      const x = shift + i * 240;
      g.beginPath();
      g.moveTo(x, 470);
      g.quadraticCurveTo(x + 60, 330, x + 120, 420);
      g.quadraticCurveTo(x + 180, 300, x + 240, 470);
      g.closePath();
      g.fill();
    }
  }

  /**
   * Step 7: the pack's three parallax layers, far to near, each the world's height and repeating sideways. Only the
   * rows from the frame's first row with art are drawn (`top`: the sky above is see-through), which keeps the CPU
   * canvas of the headless shell near 60 frames a second where the full frames cost half of them.
   */
  private drawLayers(g: CanvasRenderingContext2D, snap: Snapshot): void {
    if (this.packState !== 'ready') return;
    for (const [slot, factor] of Object.entries(LAYER_PARALLAX)) {
      const f = this.frame(slot);
      if (!f) continue;
      const k = WORLD.h / f.sh;
      const lw = f.sw * k;
      const sh = f.sh - f.top;
      let shift = -((snap.camera.x * factor) % lw);
      if (shift > 0) shift -= lw;
      for (let x = shift; x < WORLD.w; x += lw) g.drawImage(f.img, f.sx, f.sy + f.top, f.sw, sh, x, f.top * k, lw, sh * k);
    }
  }

  private drawBody(g: CanvasRenderingContext2D, b: Body, alpha: number, snap: Snapshot, sky: (typeof SKIES)['day']): void {
    if (b.removed) return;
    const x = b.px + (b.x - b.px) * alpha;
    // v2.0 step 10: the hero hovers while a card waits for its first tap (display only).
    const hover = snap.waiting && b.hero ? Math.sin(((snap.tick + alpha) * Math.PI * 2) / HOVER_TICKS) * HOVER_UNITS : 0;
    const y = b.py + (b.y - b.py) * alpha + hover;
    if (x + b.w < snap.camera.x - 40 || x - b.w > snap.camera.x + WORLD.w + 40) return;
    const stand = b.thing === '#answer';
    if (b.safe > 0 && snap.tick % 6 < 3 && b.hero) g.globalAlpha = 0.45;
    g.save();
    g.translate(x, y);
    const sx = 1 + Math.max(0, b.squash) * 0.25 - Math.max(0, -b.squash) * 0.15;
    const sy = 1 - Math.max(0, b.squash) * 0.25 + Math.max(0, -b.squash) * 0.2;
    g.scale(sx * b.facing, sy);
    // v2.0 step 10: a pair's top column hangs from above, its picture upside down.
    if (b.pair === 'top') g.scale(1, -1);
    if (b.angle !== 0) g.rotate(b.angle);
    const turn = this.airTurn(b, snap, alpha);
    if (turn !== 0) g.rotate(turn);
    const colour = stand ? CARD : b.hero ? LIME : (this.colours.get(b.thing) ?? '#999');
    const ground = b.kind === 'still' && b.w >= WORLD.w;
    const atlas = stand ? null : this.packFrameOf(b, snap);
    const img = stand || atlas ? null : this.picture(b.thing);
    if (atlas) {
      if (atlas.kind === 'tile' && b.w > b.h * 1.5) {
        // A strip (the ground): the tile repeated at the strip's height, so it never stretches; only the tiles in view.
        const n = Math.ceil(b.w / b.h);
        const left = x - b.w / 2;
        for (let i = 0; i < n; i += 1) {
          const tx = left + i * b.h;
          if (tx + b.h < snap.camera.x - 8 || tx > snap.camera.x + WORLD.w + 8) continue;
          const dw = Math.min(b.h, b.w - i * b.h);
          g.drawImage(atlas.img, atlas.sx, atlas.sy, (atlas.sw * dw) / b.h, atlas.sh, -b.w / 2 + i * b.h, -b.h / 2, dw, b.h);
        }
      } else if (atlas.kind === 'tile' && b.h > b.w * 1.5) {
        // v2.0 step 10: a column (a pair's): the tile repeated down from its gap edge at the column's width; the rows in view only.
        const n = Math.ceil(b.h / b.w);
        const flipped = b.pair === 'top';
        for (let i = 0; i < n; i += 1) {
          const dh = Math.min(b.w, b.h - i * b.w);
          const top = flipped ? y + b.h / 2 - i * b.w - dh : y - b.h / 2 + i * b.w;
          if (top + dh < snap.camera.y - 8 || top > snap.camera.y + WORLD.h + 8) continue;
          g.drawImage(atlas.img, atlas.sx, atlas.sy, atlas.sw, (atlas.sh * dh) / b.w, -b.w / 2, -b.h / 2 + i * b.w, b.w, dh);
        }
      } else {
        const k = Math.min(b.w / atlas.sw, b.h / atlas.sh);
        g.drawImage(atlas.img, atlas.sx, atlas.sy, atlas.sw, atlas.sh, (-atlas.sw * k) / 2, (-atlas.sh * k) / 2, atlas.sw * k, atlas.sh * k);
      }
    } else if (img && img.width > 0 && img.height > 0) {
      const k = Math.min(b.w / img.width, b.h / img.height);
      g.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
    } else if (ground) {
      g.fillStyle = sky.soil;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.fillStyle = sky.ground;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, 12);
    } else if (b.shape === 'ball') {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(0, 0, b.w / 2, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = INK;
      g.stroke();
      g.fillStyle = INK;
      g.fillRect(b.w * 0.1, -2, b.w * 0.3, 4);
    } else {
      g.fillStyle = colour;
      roundRect(g, -b.w / 2, -b.h / 2, b.w, b.h, Math.min(10, b.w / 4));
      g.fill();
      if (b.kind !== 'ghost' || b.hero) {
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
      }
      if (b.hero || (b.kind !== 'still' && b.kind !== 'ghost')) {
        // Two eyes, so a thing reads as a creature.
        g.fillStyle = INK;
        g.beginPath();
        g.arc(b.w * 0.18, -b.h * 0.15, Math.max(2, b.w * 0.07), 0, Math.PI * 2);
        g.arc(b.w * 0.38, -b.h * 0.15, Math.max(2, b.w * 0.07), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
    g.globalAlpha = 1;
    if (!stand) this.box({ kind: 'part', id: b.thing }, x - b.w / 2 - snap.camera.x, y - b.h / 2 - snap.camera.y, b.w, b.h);
  }

  /** Step 7: the atlas frame a body wears (its look's `pack:` slot in the pose its state picks), or null for the stand-in. */
  private packFrameOf(b: Body, snap: Snapshot): (AtlasFrame & { kind: string }) | null {
    if (!this.pack) return null;
    const def = this.deck.things.find((t) => t.id === b.thing);
    const ref = (this.looks.get(b.thing) ?? def?.look)?.art;
    const slot = ref ? packSlotOf(ref) : null;
    if (!slot) return null;
    // The pose is the hero's (a one-frame slot falls back to its frame anyway); v2.0 step 10: hurt in a crash and on a loss.
    const lost = (snap.crash ?? 0) > 0 || (snap.over !== null && !snap.over.won);
    const pose = b.hero ? (lost ? 'hurt' : poseOf(b, snap.tick, this.fliers.has(b.thing), snap.waiting === true)) : undefined;
    const found = packFrame(this.pack.manifest, slot, pose);
    const img = found ? this.atlases.get(found.atlas) : null;
    if (!found || !img) return null;
    return { img, sx: found.x, sy: found.y, sw: found.w, sh: found.h, top: 0, kind: found.kind };
  }

  /**
   * v2.0 step 10: a `spin: air` picture's turn (radians): one full turn over `AIR_TURN_SECONDS` from the tick its body
   * left the ground, upright after it and on the ground. The renderer keeps the take-off tick per body (display only).
   */
  private airTurn(b: Body, snap: Snapshot, alpha: number): number {
    const def = this.deck.things.find((t) => t.id === b.thing);
    if ((this.looks.get(b.thing) ?? def?.look)?.spin !== 'air') return 0;
    if (b.grounded || (snap.crash ?? 0) > 0) {
      this.airborne.delete(b.id);
      return 0;
    }
    let since = this.airborne.get(b.id);
    if (since === undefined) {
      since = snap.tick;
      this.airborne.set(b.id, since);
    }
    const k = (snap.tick - since + alpha) / (AIR_TURN_SECONDS * 60);
    return k >= 1 ? 0 : Math.PI * 2 * Math.max(0, k);
  }

  private drawAim(g: CanvasRenderingContext2D, snap: Snapshot): void {
    if (!snap.aim) return;
    const { pull, launch } = snap.aim;
    if (pull) {
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(pull.x0, pull.y0);
      g.lineTo(pull.x1, pull.y1);
      g.stroke();
    }
    if (launch && pull) {
      g.fillStyle = 'rgba(20,20,19,0.55)';
      let x = pull.x1;
      let y = pull.y1;
      let vx = launch.vx;
      let vy = launch.vy;
      for (let i = 0; i < 12; i += 1) {
        x += vx * 0.08;
        y += vy * 0.08;
        vy += 1400 * 0.08;
        g.beginPath();
        g.arc(x, y, 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  private drawParticles(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const colours = [LIME, PINK, '#FFD166'];
    // Step 7: the pack's puff, a frame by the particle's age, young to old.
    const puff = this.packState === 'ready' ? this.frames('fx') : [];
    for (const p of snap.particles) {
      g.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      const age = Math.max(0, Math.min(1, 1 - p.life / PARTICLE_SECONDS));
      const f = puff[Math.min(puff.length - 1, Math.floor(age * puff.length))];
      if (f) {
        const s = 14;
        g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, p.x - s / 2, p.y - s / 2, s, s);
        continue;
      }
      g.fillStyle = colours[p.colour] ?? LIME;
      g.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    g.globalAlpha = 1;
  }

  private pill(g: CanvasRenderingContext2D, o: OverlayBox, px: number): void {
    const fill = o.state === 'right' || o.state === 'picked' ? LIME : o.state === 'wrong' ? PINK : CARD;
    g.fillStyle = INK;
    roundRect(g, o.box.x + 2, o.box.y + 2, o.box.w, o.box.h, o.box.h / 2);
    g.fill();
    g.fillStyle = fill;
    roundRect(g, o.box.x, o.box.y, o.box.w, o.box.h, o.box.h / 2);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = INK;
    g.stroke();
    text(g, o.text, o.box.x + o.box.w / 2, o.box.y + o.box.h / 2, px, o.state === 'wrong' ? '#fff' : INK, 'center', 700);
    this.box(o.target, o.box.x, o.box.y, o.box.w, o.box.h);
  }

  private paper(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    g.fillStyle = INK;
    roundRect(g, x + 3, y + 3, w, h, 14);
    g.fill();
    g.fillStyle = PAPER;
    roundRect(g, x, y, w, h, 14);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = INK;
    g.stroke();
  }

  private drawOverlays(g: CanvasRenderingContext2D, snap: Snapshot): void {
    if (snap.say) {
      g.globalAlpha = Math.min(1, snap.say.left * 2);
      this.paper(g, 24, 96, WORLD.w - 48, 56);
      text(g, snap.say.line, WORLD.w / 2, 124, 15, INK, 'center', 700, WORLD.w - 72);
      g.globalAlpha = 1;
    }
    if (snap.ask) {
      this.paper(g, 20, 110, WORLD.w - 40, 120);
      text(g, `Question ${snap.ask.index + 1} of ${snap.ask.count}`, WORLD.w / 2, 134, 12, '#5c5a55', 'center', 600);
      wrapped(g, snap.ask.text, WORLD.w / 2, 170, 17, INK, WORLD.w - 72, 3);
      if (snap.ask.timeLeft !== null) text(g, `${Math.ceil(snap.ask.timeLeft)} s`, WORLD.w - 40, 134, 12, PINK, 'right', 700);
      for (const a of snap.ask.answers) {
        if (a.box.w === 0) continue;
        if (a.box.h <= 24) {
          // A platform: its label floats above it.
          text(g, a.text, a.box.x + a.box.w / 2, a.box.y - 14, 13, a.state === 'right' ? '#2a6a1a' : a.state === 'wrong' ? PINK : INK, 'center', 700, a.box.w + 20);
          this.box(a.target, a.box.x, a.box.y - 24, a.box.w, a.box.h + 24);
        } else this.pill(g, a, 15);
      }
    }
    if (snap.tell) {
      const choices = snap.tell.choices;
      const boxH = 150;
      this.paper(g, 20, 120, WORLD.w - 40, boxH);
      wrapped(g, snap.tell.text, WORLD.w / 2, 150, 16, INK, WORLD.w - 76, 6);
      for (const c of choices) this.pill(g, c, 14);
      if (snap.tell.ending) text(g, snap.tell.ending === 'good' ? 'The end. Well done!' : 'The end.', WORLD.w / 2, WORLD.h - 90, 16, snap.tell.ending === 'good' ? '#2a6a1a' : PINK, 'center', 800);
    }
    if (snap.dress) {
      text(g, 'Pick a look', WORLD.w / 2, 340, 18, INK, 'center', 800);
      for (const o of snap.dress.options) this.pill(g, o, 14);
    }
    if (snap.beat) {
      const laneW = WORLD.w / snap.beat.lanes;
      g.strokeStyle = 'rgba(20,20,19,0.35)';
      g.lineWidth = 1;
      for (let i = 1; i < snap.beat.lanes; i += 1) {
        g.beginPath();
        g.moveTo(i * laneW, 120);
        g.lineTo(i * laneW, WORLD.h - 60);
        g.stroke();
      }
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(16, snap.beat.hitLineY);
      g.lineTo(WORLD.w - 16, snap.beat.hitLineY);
      g.stroke();
      for (const n of snap.beat.notes) {
        const dt = n.t - snap.card.time;
        if (dt < -0.4 || dt > 2.2) continue;
        const y = snap.beat.hitLineY - (dt / 2) * (snap.beat.hitLineY - 120);
        const x = (n.lane + 0.5) * laneW;
        g.fillStyle = n.state === 'hit' ? LIME : n.state === 'missed' ? PINK : CARD;
        if (n.hold > 0) {
          roundRect(g, x - 14, y - (n.hold / 2) * (snap.beat.hitLineY - 120), 28, (n.hold / 2) * (snap.beat.hitLineY - 120), 12);
          g.fill();
        }
        g.beginPath();
        g.arc(x, y, 16, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
      }
      text(g, `misses ${snap.beat.misses} of ${snap.beat.missesMax}`, WORLD.w / 2, WORLD.h - 40, 13, INK, 'center', 700);
    }
  }

  private drawHud(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const score = snap.counts.find((c) => c.role === 'score');
    const lives = snap.counts.find((c) => c.role === 'lives');
    const timer = snap.counts.find((c) => c.role === 'timer');
    // v2.0 step 10: a progress count is the bar across the top (the rhythm runner's), its percent at its end.
    const progress = snap.counts.find((c) => c.role === 'progress');
    if (progress) {
      const k = Math.max(0, Math.min(1, progress.value / 100));
      g.fillStyle = INK;
      roundRect(g, 20, 10, WORLD.w - 40, 12, 6);
      g.fill();
      g.fillStyle = 'rgba(255,253,248,0.35)';
      roundRect(g, 22, 12, WORLD.w - 44, 8, 4);
      g.fill();
      if (k > 0) {
        g.fillStyle = LIME;
        roundRect(g, 22, 12, Math.max(8, (WORLD.w - 44) * k), 8, 4);
        g.fill();
      }
      text(g, `${progress.value}%`, WORLD.w / 2, 34, 13, CARD, 'center', 800);
    }
    if (score) {
      g.save();
      g.translate(WORLD.w / 2, 34);
      g.rotate(-0.05);
      const label = String(score.value);
      const bw = Math.max(64, label.length * 16 + 28);
      g.fillStyle = INK;
      roundRect(g, -bw / 2 + 3, -18 + 3, bw, 36, 10);
      g.fill();
      g.fillStyle = LIME;
      roundRect(g, -bw / 2, -18, bw, 36, 10);
      g.fill();
      text(g, label, 0, 1, 22, INK, 'center', 900);
      g.restore();
    }
    if (lives) {
      const total = Math.max(lives.max ?? lives.value, lives.value);
      // Step 7: the pack's heart for each life (a spent one dimmed), else the pink dots.
      const heart = this.packState === 'ready' ? this.frame('ui-heart') : null;
      for (let i = 0; i < Math.min(total, 10); i += 1) {
        if (heart) {
          g.globalAlpha = i < lives.value ? 1 : 0.3;
          g.drawImage(heart.img, heart.sx, heart.sy, heart.sw, heart.sh, 13 + i * 20, 17, 18, 18);
          g.globalAlpha = 1;
          continue;
        }
        g.fillStyle = i < lives.value ? PINK : 'rgba(20,20,19,0.25)';
        g.beginPath();
        g.arc(22 + i * 20, 26, 7, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (timer) text(g, `${timer.value}`, WORLD.w - 24, 28, 22, PINK, 'right', 900);
    let y = 60;
    for (const c of snap.counts) {
      if (c === score || c === lives || c === timer || c === progress) continue;
      text(g, `${c.label}: ${c.value}`, 16, y, 13, INK, 'left', 700);
      y += 18;
    }
    if (snap.aim) {
      for (let i = 0; i < snap.aim.shots; i += 1) {
        g.fillStyle = INK;
        g.beginPath();
        g.arc(WORLD.w - 24 - i * 18, 28, 6, 0, Math.PI * 2);
        g.fill();
      }
    }
    // v2.0 step 10: a waiting card says how to start, and a retried card says which attempt it is (where the name was).
    const attempt = snap.attempt ?? 1;
    if (snap.card.time < 2.2 && (snap.card.name || snap.card.goalText || snap.waiting || attempt > 1)) {
      // The card's name and goal, in the sky under the counts, for the first two seconds: never over the action.
      const top = 76;
      g.globalAlpha = snap.waiting ? 1 : Math.max(0, Math.min(1, (2.2 - snap.card.time) / 0.5));
      this.paper(g, 36, top, WORLD.w - 72, 54);
      text(g, attempt > 1 ? `Attempt ${attempt}` : (snap.card.name ?? `Card ${snap.card.index + 1}`), WORLD.w / 2, top + 20, 17, INK, 'center', 900);
      const line = snap.waiting ? 'Tap to start' : snap.card.goalText;
      if (line) text(g, line, WORLD.w / 2, top + 40, 12, snap.waiting ? PINK : '#5c5a55', 'center', snap.waiting ? 800 : 600);
      this.box({ kind: 'text', id: 'title' }, 36, top, WORLD.w - 72, 54);
      g.globalAlpha = 1;
    } else if (snap.card.limit !== null) {
      text(g, `${Math.max(0, Math.ceil(snap.card.limit - snap.card.time))} s`, WORLD.w / 2, 70, 13, INK, 'center', 700);
    }
  }

  private drawOver(g: CanvasRenderingContext2D, snap: Snapshot): void {
    if (!snap.over) return;
    g.fillStyle = 'rgba(20,20,19,0.35)';
    g.fillRect(0, 0, WORLD.w, WORLD.h);
    this.paper(g, 40, WORLD.h / 2 - 60, WORLD.w - 80, 120);
    text(g, snap.over.won ? 'You did it!' : 'Game over', WORLD.w / 2, WORLD.h / 2 - 20, 24, snap.over.won ? '#2a6a1a' : PINK, 'center', 900);
    text(g, `Score ${snap.over.score}`, WORLD.w / 2, WORLD.h / 2 + (this.overHint ? 12 : 22), 16, INK, 'center', 700);
    // v2.0 step 10: on a page that restarts on a tap (no host to offer Play again), it says so.
    if (this.overHint) text(g, this.overHint, WORLD.w / 2, WORLD.h / 2 + 38, 13, PINK, 'center', 800);
  }
}

/** Draw order: a pair's columns under the ground (v2.0 step 10: planted in it), the ground and still things, ghosts (coins, signs) next, the cast, the hero last. */
function layer(b: Body): number {
  if (b.hero) return 4;
  if (b.pair) return -1;
  if (b.kind === 'still' && b.w >= WORLD.w) return 0;
  if (b.kind === 'still' || b.kind === 'spins') return 1;
  if (b.kind === 'ghost') return 2;
  return 3;
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, px: number, colour: string, align: CanvasTextAlign, weight: number, maxWidth?: number): void {
  if (!value) return;
  g.fillStyle = colour;
  g.font = `${weight} ${Math.round(px)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  if (maxWidth !== undefined) g.fillText(value, x, y, maxWidth);
  else g.fillText(value, x, y);
}

/** A few lines of wrapped text, centred on `x` from `top`; an estimate of 0.55 em a character where the canvas cannot measure. */
function wrapped(g: CanvasRenderingContext2D, value: string, x: number, top: number, px: number, colour: string, maxWidth: number, maxLines: number): void {
  g.font = `700 ${Math.round(px)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  const width = (s: string) => {
    const m = (g.measureText?.(s) as TextMetrics | undefined)?.width;
    return typeof m === 'number' && Number.isFinite(m) ? m : s.length * px * 0.55;
  };
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] = `${(shown[maxLines - 1] ?? '').slice(0, -1)}…`;
  shown.forEach((l, i) => text(g, l, x, top + i * px * 1.3, px, colour, 'center', 700, maxWidth));
}
