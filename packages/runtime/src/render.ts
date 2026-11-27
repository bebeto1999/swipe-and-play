import type { Deck, Look } from '@sap/deck';
import type { OverLine } from '@sap/shared';
import { packFrame, packSlotOf, type HeroPose, type PackManifestData } from '@sap/deck/art';
import { DRAWING_MAX_PX, FRAME_ZOOM_MAX, artKind } from '@sap/deck/vocabulary';
import { LIGHT_RGB } from './light';
import { LightPass, type LightPathChoice } from './lightpass';
import { AIM_PULL_MAX, BEAM_TRAIL_EVERY, BEAM_TRAIL_TICKS, FOLLOW_DOWN, PARTICLE_SECONDS, SEGMENT_SHARE, SLING_HOLD, SPIN_RULES, TRAIL_POINTS, sizeOf } from './stickers';
import { DRESS_TOP } from './sim';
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
export const AIR_TURN_SECONDS = SPIN_RULES.air.seconds;
/** v2.0 step 10: the get-ready hover of a `begin: tap` card, its height (units) and its period (ticks). */
export const HOVER_UNITS = 6;
const HOVER_TICKS = 50;
/** v2.0 step 18: a Beat card's note worn as a thing's picture is this big (stage units); its dancer hops this high on a hit, for this long. */
export const NOTE_ART_UNITS = 40;
/** v2.0 step 20: a Beat card's misses chip: its middle line, under the score sticker (34) and above where the notes come in (120). Display only. */
export const BEAT_MISSES_Y = 78;
/** v2.0 step 18: an Ask answer's picture and a Tell page's speaker portrait (stage units). */
export const ANSWER_ART_UNITS = 44;
export const PORTRAIT_UNITS = 48;
export const BEAT_HOP_UNITS = 14;
export const BEAT_HOP_SECONDS = 0.22;
const BEAT_HOP_EARLY = 0.06;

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

/** v2.0 step 14b: the canvas's left and right edges in stage units (beyond 0 and `WORLD.w` where the letterbox has side bars). */
export interface CanvasSpan {
  left: number;
  right: number;
}
export function canvasSpan(t: StageTransform, w: number): CanvasSpan {
  return { left: Math.min(0, -t.ox / t.scale) || 0, right: Math.max(WORLD.w, (w - t.ox) / t.scale) };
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
/** v2.0 step 10b: a rope's and a sling band's colours, and where the drawn fork's prong tips are in its box (from its centre: up, and either side). */
const ROPE = '#B07A45';
/** v2.0 step 10b: the traced ground's seam and pebbles, a shade under the soil. */
const SOIL_DARK = 'rgba(20,20,19,0.18)';
const BAND = '#7A4A2A';
export const SLING_PRONG_UP = 0.36;
export const SLING_PRONG_SIDE = 0.26;
/**
 * v2.0 step 10b: on a `camera: follow` card the layers stand on the line the followed hero's ground is at on the screen and
 * rise a tenth as much as the camera; the mid and near layers (scenery on a flat ground line) are left out there, and the
 * letterbox under the world is the soil's colour.
 */
export const FOLLOW_LAYER_RISE = 0.1;
const FOLLOW_GROUND_Y = WORLD.h * FOLLOW_DOWN + 50;
/**
 * v2.0 step 10c: a `hazy` backdrop draws each parallax layer at this opacity over the sky (far the palest): lower contrast,
 * pushed toward the sky's colour, so the things in play read in front of it. Display only.
 */
export const HAZE: Readonly<Record<'layer-far' | 'layer-mid' | 'layer-near', number>> = { 'layer-far': 0.3, 'layer-mid': 0.38, 'layer-near': 0.46 };
/** v2.0 step 10c: an Aim card's `frame`: the margin (units) round its placed things inside the view. */
export const FRAME_MARGIN = 10;
/** v2.0 step 10c: a followed arena: the floor, its grid every `ARENA_GRID` units, the void beyond its edge and the edge's line. */
const ARENA_FLOOR = '#2B2E4A';
const ARENA_GRID_INK = 'rgba(255,253,248,0.07)';
export const ARENA_GRID = 60;
const ARENA_VOID = '#101119';
const ARENA_EDGE = '#D4106A';
/** v2.0 step 10c: a snake's tail tapers over its last few segments, each this share of the one before. */
const TAIL_TAPER = [0.86, 0.72, 0.58];
const SKIES: Readonly<Record<TimeOfDayWord, { top: string; bottom: string; far: string; ground: string; soil: string }>> = {
  dawn: { top: '#F6C9A0', bottom: '#FBE7C6', far: '#E7A98C', ground: '#8FCB7A', soil: '#8B5E3C' },
  day: { top: '#8ED3F5', bottom: '#DDF3FF', far: '#A9DDF5', ground: '#7BC96F', soil: '#8B5E3C' },
  dusk: { top: '#6B5FA8', bottom: '#F28C6B', far: '#8C6FB0', ground: '#5E9E63', soil: '#6B4A33' },
  night: { top: '#141C3A', bottom: '#2B3566', far: '#1F2A52', ground: '#3E6E52', soil: '#4A3426' },
};
/**
 * v2.0 step 29: the sky at a custom hour, blended between the four anchors (night 0, dawn 6, day 12, dusk 18, night 24);
 * the stars are the word's (`snap.sky` is the hour's nearest word). Cached per whole hour.
 */
const SKY_ANCHORS: ReadonlyArray<{ at: number; sky: (typeof SKIES)['day'] }> = [
  { at: 0, sky: SKIES.night },
  { at: 6, sky: SKIES.dawn },
  { at: 12, sky: SKIES.day },
  { at: 18, sky: SKIES.dusk },
  { at: 24, sky: SKIES.night },
];
const skyCache = new Map<number, (typeof SKIES)['day']>();
const hexMix = (a: string, b: string, t: number): string => {
  const ch = (i: number) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
  return `#${[1, 3, 5].map((i) => ch(i).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
};
export function skyAtHour(hour: number): (typeof SKIES)['day'] {
  const h = Math.min(24, Math.max(0, Math.round(hour))) % 24;
  const hit = skyCache.get(h);
  if (hit) return hit;
  let lo = SKY_ANCHORS[0] as (typeof SKY_ANCHORS)[number];
  let hi = SKY_ANCHORS[SKY_ANCHORS.length - 1] as (typeof SKY_ANCHORS)[number];
  for (let i = 0; i + 1 < SKY_ANCHORS.length; i += 1) {
    const a = SKY_ANCHORS[i] as (typeof SKY_ANCHORS)[number];
    const b = SKY_ANCHORS[i + 1] as (typeof SKY_ANCHORS)[number];
    if (h >= a.at && h <= b.at) {
      lo = a;
      hi = b;
      break;
    }
  }
  const t = hi.at === lo.at ? 0 : (h - lo.at) / (hi.at - lo.at);
  const sky = { top: hexMix(lo.sky.top, hi.sky.top, t), bottom: hexMix(lo.sky.bottom, hi.sky.bottom, t), far: hexMix(lo.sky.far, hi.sky.far, t), ground: hexMix(lo.sky.ground, hi.sky.ground, t), soil: hexMix(lo.sky.soil, hi.sky.soil, t) };
  skyCache.set(h, sky);
  return sky;
}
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
  /** v2.0 step 19: a `daily` deck's UTC day (`YYYY-MM-DD`): its start says which day's road it is. */
  day?: string;
}

/** v2.0 step 19: the beam's trail is drawn in this many bands of age (a path each). */
const TRAIL_BANDS = 6;
/** v2.0 step 19: a day (`YYYY-MM-DD`) as the start's words ("25 Nov 2026"); the month's short English name, never a locale's. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayWords(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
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
  /** v2.0 step 10b: the things that drive (a waiting card says "Hold to drive"). */
  private readonly drivers: ReadonlySet<string>;
  private readonly airborne = new Map<number, number>();
  /** v2.0 step 10: the line under a lost game's result when the page restarts it on a tap (`RuntimePlayer` `retryOnTap`). */
  overHint: string | null = null;
  /**
   * The fix after v2.0 step 25: false when the host shows the result (the feed card's result sticker, `RuntimePlayer`
   * `hostResult`): at game over the canvas draws only its dim, never the paper ("Game over" or "You did it!", the score, the
   * progress news), whose words go to the card instead. True (the paper) on every other page.
   */
  overPaper = true;
  /** How many frames drew the over paper (`inspect().overPapers`): the e2e's proof that a card's game drew none. */
  overPapers = 0;
  /**
   * v2.0 step 10c: the world's view inside the stage: zoomed `z` from (x, y) (an Aim card's `frame`; 1, 0, 0 otherwise), each
   * framed card's view kept once worked out, and the light colour of each thing with a glow (its light trail's colour).
   */
  private view = { z: 1, x: 0, y: 0 };
  private readonly views = new Map<number, { z: number; x: number; y: number }>();
  private readonly glows = new Map<string, readonly [number, number, number]>();
  /** v2.0 step 19: the things that shine (a waiting card says "Hold to light the way"), each beam's colour (its trail's), a daily deck's day. */
  private readonly shiners: ReadonlySet<string>;
  private readonly beams = new Map<string, readonly [number, number, number]>();
  private readonly day: string;

  constructor(options: RendererOptions) {
    this.deck = options.deck;
    this.shiners = new Set(options.deck.things.filter((t) => t.control?.some((c) => c.does === 'shine')).map((t) => t.id));
    this.day = options.deck.daily && options.day ? options.day : '';
    for (const card of options.deck.cards) for (const l of card.lights ?? []) if (l.kind === 'beam' && !this.beams.has(l.thing)) this.beams.set(l.thing, LIGHT_RGB[l.colour ?? 'white'] ?? LIGHT_RGB.white);
    // (v2.0 step 19: a thing that hops wears a flier's poses too: wings up as it rises, swept back as it comes down.)
    this.fliers = new Set(options.deck.things.filter((t) => t.control?.some((c) => c.does === 'flap') || t.moves?.does === 'hops').map((t) => t.id));
    this.drivers = new Set(options.deck.things.filter((t) => t.control?.some((c) => c.does === 'drive')).map((t) => t.id));
    this.loadImage = options.loadImage ?? null;
    this.resolveArt = options.resolveArt ?? ((ref) => (artKind(ref) === 'url' ? ref : null));
    options.deck.things.forEach((t, i) => this.colours.set(t.id, STAND_INS[i % STAND_INS.length] ?? '#999'));
    for (const card of options.deck.cards) for (const l of card.lights ?? []) if (l.kind === 'glow' && !this.glows.has(l.thing)) this.glows.set(l.thing, LIGHT_RGB[l.colour ?? 'white'] ?? LIGHT_RGB.white);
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

  /** v2.0 step 16: the things' own pictures (a drawing, a library picture) loaded and ready to draw (display only). */
  get picturesLoaded(): number {
    let n = 0;
    for (const img of this.images.values()) if (img) n += 1;
    return n;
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

  /**
   * v2.0 step 18: a thing's picture as it is worn now (its Dress pick or its look), for an overlay that shows a thing out of
   * the world (a Beat card's notes): its pack frame, or its own picture, or null while neither is there.
   */
  private thingArt(thing: string): { img: CanvasImageSource; sx: number; sy: number; sw: number; sh: number } | null {
    const def = this.deck.things.find((t) => t.id === thing);
    const ref = (this.looks.get(thing) ?? def?.look)?.art;
    const slot = ref ? packSlotOf(ref) : null;
    if (slot) return this.frame(slot);
    const img = this.picture(thing);
    return img && img.width > 0 && img.height > 0 ? { img, sx: 0, sy: 0, sw: img.width, sh: img.height } : null;
  }

  /** v2.0 step 18: draws `art` centred on `x, y` within a `size` square (kept to its own shape). */
  private drawArt(g: CanvasRenderingContext2D, art: { img: CanvasImageSource; sx: number; sy: number; sw: number; sh: number }, x: number, y: number, size: number): void {
    const k = Math.min(size / art.sw, size / art.sh);
    g.drawImage(art.img, art.sx, art.sy, art.sw, art.sh, x - (art.sw * k) / 2, y - (art.sh * k) / 2, art.sw * k, art.sh * k);
  }

  /**
   * v2.0 step 18: a Beat card's dancer (its first placed thing) hops on every note hit: how high now, 0 to 1, from the hit
   * notes' times (display only: the simulation never moves it).
   */
  private beatHop(snap: Snapshot, thing: string): number {
    const card = this.deck.cards[snap.card.index];
    if (!snap.beat || card?.kind !== 'beat' || card.put[0]?.of !== thing) return 0;
    let hop = 0;
    for (const n of snap.beat.notes) {
      if (n.state !== 'hit') continue;
      const since = snap.card.time - n.t;
      if (since >= -BEAT_HOP_EARLY && since < BEAT_HOP_SECONDS) hop = Math.max(hop, Math.sin(((since + BEAT_HOP_EARLY) / (BEAT_HOP_SECONDS + BEAT_HOP_EARLY)) * Math.PI));
    }
    return hop;
  }

  get stage(): StageTransform {
    return this.transform;
  }

  /**
   * v2.0 step 10c: the transform a finger goes through to the simulation: the stage's, or on a framed Aim card the world's
   * view in it (so a pull follows the finger at the zoom it is drawn at).
   */
  get input(): StageTransform {
    const t = this.transform;
    const v = this.view;
    if (v.z === 1 && v.x === 0 && v.y === 0) return t;
    return { scale: t.scale * v.z, ox: t.ox - v.x * v.z * t.scale, oy: t.oy - v.y * v.z * t.scale };
  }

  /**
   * v2.0 step 10c: the world's view on a card: an Aim card with `camera: frame` fits its placed things (a ground strip
   * wider than the world left out) with `FRAME_MARGIN` round them, zoomed in up to `FRAME_ZOOM_MAX`, centred on them across
   * and with the world's foot (the ground) at the screen's foot; any other card the whole stage.
   */
  private viewOf(snap: Snapshot): { z: number; x: number; y: number } {
    const index = snap.card.index;
    const card = this.deck.cards[index];
    if (!card || card.kind !== 'aim' || card.camera !== 'frame') return { z: 1, x: 0, y: 0 };
    const known = this.views.get(index);
    if (known) return known;
    let x0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let shot = false;
    for (const p of card.put) {
      const thing = this.deck.things.find((t) => t.id === p.of);
      if (!thing) continue;
      const size = sizeOf(thing.look.size, thing.body.is, thing.body.shape);
      if (size.w >= WORLD.w) continue;
      // The shot (the first placed thing with controls) keeps the room a pull holds it back into, either side, in view.
      const room = !shot && thing.control?.length ? SLING_HOLD * AIM_PULL_MAX : 0;
      if (room) shot = true;
      x0 = Math.min(x0, Math.max(0, p.x - room));
      x1 = Math.max(x1, Math.min(WORLD.w, p.x + size.w + room));
      y0 = Math.min(y0, p.y);
    }
    if (!Number.isFinite(x0)) return { z: 1, x: 0, y: 0 };
    const z = Math.max(1, Math.min(FRAME_ZOOM_MAX, WORLD.w / (x1 - x0 + FRAME_MARGIN * 2), WORLD.h / (WORLD.h - y0 + FRAME_MARGIN)));
    const vw = WORLD.w / z;
    const vh = WORLD.h / z;
    const view = { z, x: Math.max(0, Math.min(WORLD.w - vw, (x0 + x1) / 2 - vw / 2)), y: WORLD.h - vh };
    this.views.set(index, view);
    return view;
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
    // v2.0 step 10b: the Dress cards' picks, as the simulation keeps them (the pictures follow them on every card after).
    this.looks.clear();
    for (const [id, look] of Object.entries(snap.looks ?? {})) this.looks.set(id, look);
    const sky = snap.hour !== null && snap.hour !== undefined ? skyAtHour(snap.hour) : (SKIES[snap.sky] ?? SKIES.day);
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
    // v2.0 step 10c: the world's view (an Aim card's frame zooms it); the lights are laid in the same view.
    const view = this.viewOf(snap);
    this.view = view;
    const framed = view.z !== 1 || view.x !== 0 || view.y !== 0;
    const wt = framed ? { scale: t.scale * view.z, ox: t.ox - view.x * view.z * t.scale, oy: t.oy - view.y * view.z * t.scale } : t;
    this.lights.begin(snap, alpha, w, h, wt, framed ? { x: shake.x / view.z, y: shake.y / view.z } : shake);
    const world = () => {
      stage();
      g.beginPath();
      g.rect(0, 0, WORLD.w, WORLD.h);
      g.clip();
      if (framed) {
        g.scale(view.z, view.z);
        g.translate(-view.x, -view.y);
      }
      g.translate(-snap.camera.x, -snap.camera.y);
    };
    g.save();
    // (v2.0 step 10c: a followed arena has no sky: the void, then its floor, under the halo like a sky.)
    g.fillStyle = snap.arena ? ARENA_VOID : sky.top;
    g.fillRect(0, 0, w, h);
    if (snap.follow) {
      g.fillStyle = sky.soil;
      g.fillRect(0, t.oy + WORLD.h * t.scale - 1, w, h);
    }
    if (snap.arena) {
      world();
      this.drawArenaFloor(g, snap);
    } else {
      stage();
      // (v2.0 step 14b: the backdrop spans the canvas, the letterbox's side bars too: a world wider than 9:16 (Studio's)
      // showed the horizon band and the layers' first tile starting at the stage's left edge, a hard pale edge.)
      const span = canvasSpan(t, w);
      this.drawSky(g, sky, snap, span);
      this.drawLayers(g, snap, span);
    }
    g.restore();
    this.lights.halo(g);
    g.save();
    world();
    // v2.0 step 10b: the traced grounds, then the ropes (behind what they tie), then the things, the sling's band over them.
    this.drawOutlines(g, snap, sky);
    this.drawJoints(g, snap);
    const sorted = [...snap.bodies].sort((a, b) => layer(a) - layer(b));
    for (const b of sorted) this.drawBody(g, b, alpha, snap, sky);
    this.drawSling(g, snap);
    this.drawAim(g, snap);
    this.drawParticles(g, snap);
    g.restore();
    this.lights.darkness(g);
    // v2.0 step 19: the beam's trail is light itself: drawn over the darkness.
    if (snap.beamTrail?.length) {
      g.save();
      world();
      this.drawBeamTrail(g, snap);
      g.restore();
    }
    // v2.0 step 10c: the snakes' light trails and the arena's edge are light themselves: drawn over the darkness.
    if (snap.arena || snap.bodies.some((b) => b.kind === 'slithers' && !b.removed)) {
      g.save();
      world();
      this.drawTrails(g, snap, alpha);
      if (snap.arena) this.drawArenaEdge(g, snap);
      g.restore();
    }
    g.save();
    stage();
    this.drawOverlays(g, snap);
    // v2.0 step 25: once the run is over the HUD steps aside: the over paper carries the score (and the progress news), and in
    // the feed the card's own sticker comes back over the top of the screen, where the score sticker stood (they collided).
    if (!snap.over) this.drawHud(g, snap);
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

  private drawSky(g: CanvasRenderingContext2D, sky: (typeof SKIES)['day'], snap: Snapshot, span: CanvasSpan = { left: 0, right: WORLD.w }): void {
    // (v2.0 step 19: a card with no backdrop has no horizon either: one sky, its stars all the way down.)
    const open = snap.backdrop === 'none';
    const across = span.right - span.left;
    g.fillStyle = sky.top;
    g.fillRect(span.left, 0, across, open ? WORLD.h : WORLD.h * 0.55);
    if (!open) {
      g.fillStyle = sky.bottom;
      g.fillRect(span.left, WORLD.h * 0.55, across, WORLD.h * 0.45);
    }
    if (snap.sky === 'night') {
      g.fillStyle = '#FFF6D5';
      for (let i = 0; i < (open ? 28 : 14); i += 1) g.fillRect(((i * 97) % WORLD.w) + 4, (i * 53) % (open ? 620 : 260), 2, 2);
    }
    // Step 7: a pack's layers replace the stand-in hills (drawn by `drawLayers` when the pack is there).
    // (v2.0 step 19: a card with no backdrop has no hills either.)
    if (this.packState === 'ready' || snap.backdrop === 'none') return;
    // Far hills, parallax at a third of the camera.
    g.fillStyle = sky.far;
    let shift = -(snap.camera.x * 0.3) % 240;
    while (shift > span.left) shift -= 240;
    for (let x = shift; x < span.right; x += 240) {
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
  private drawLayers(g: CanvasRenderingContext2D, snap: Snapshot, span: CanvasSpan = { left: 0, right: WORLD.w }): void {
    // (v2.0 step 19: a card with no backdrop shows the sky alone.)
    if (this.packState !== 'ready' || snap.backdrop === 'none') return;
    for (const [slot, factor] of Object.entries(LAYER_PARALLAX)) {
      // (v2.0 step 10b: a followed card keeps the far layer alone: the mid and near scenery stands on a flat ground line.)
      if (snap.follow && slot !== 'layer-far') continue;
      const f = this.frame(slot);
      if (!f) continue;
      const k = WORLD.h / f.sh;
      const rise = snap.follow ? FOLLOW_GROUND_Y - (WORLD.h - 40) - snap.camera.y * FOLLOW_LAYER_RISE : 0;
      const lw = f.sw * k;
      const sh = f.sh - f.top;
      let shift = -((snap.camera.x * factor) % lw);
      // (v2.0 step 14b: the first tile starts at or left of the canvas's left edge, the letterbox's bar included.)
      while (shift > span.left) shift -= lw;
      // (v2.0 step 10c: a hazy backdrop is drawn see-through over the sky, the far layer the palest.)
      if (snap.backdrop === 'hazy') g.globalAlpha = HAZE[slot as keyof typeof HAZE] ?? 1;
      for (let x = shift; x < span.right; x += lw) g.drawImage(f.img, f.sx, f.sy + f.top, f.sw, sh, x, f.top * k + rise, lw, sh * k);
      g.globalAlpha = 1;
    }
  }

  private drawBody(g: CanvasRenderingContext2D, b: Body, alpha: number, snap: Snapshot, sky: (typeof SKIES)['day']): void {
    // (v2.0 step 10b: a traced ground is drawn as its line, `drawOutlines`, never as its box.)
    if (b.removed || b.outline?.length) return;
    const x = b.px + (b.x - b.px) * alpha;
    // v2.0 step 10: the hero hovers while a card waits for its first tap (display only).
    const hover = snap.waiting && b.hero ? Math.sin(((snap.tick + alpha) * Math.PI * 2) / HOVER_TICKS) * HOVER_UNITS : 0;
    const hop = snap.beat ? this.beatHop(snap, b.thing) : 0;
    const y = b.py + (b.y - b.py) * alpha + hover - hop * BEAT_HOP_UNITS;
    // v2.0 step 10c: a snake is its body along its path and its head; on a followed arena what is out of view is not drawn.
    if (b.kind === 'slithers') {
      this.drawSnake(g, b, alpha, snap);
      return;
    }
    if (snap.arena && (y + b.h < snap.camera.y - 40 || y - b.h > snap.camera.y + WORLD.h + 40)) return;
    if (x + b.w < snap.camera.x - 40 || x - b.w > snap.camera.x + WORLD.w + 40) return;
    const stand = b.thing === '#answer';
    if (b.safe > 0 && snap.tick % 6 < 3 && b.hero) g.globalAlpha = 0.45;
    g.save();
    g.translate(x, y);
    const squash = hop > 0 ? -hop * 0.6 : b.squash;
    const sx = 1 + Math.max(0, squash) * 0.25 - Math.max(0, -squash) * 0.15;
    const sy = 1 - Math.max(0, squash) * 0.25 + Math.max(0, -squash) * 0.2;
    g.scale(sx * b.facing, sy);
    // v2.0 step 10: a pair's top column hangs from above, its picture upside down.
    if (b.pair === 'top') g.scale(1, -1);
    // (v2.0 step 10b: a shot waiting in its sling stands upright, however it rolled before.)
    const waitingShot = snap.loaded === b.id && snap.inFlight === false;
    if (b.angle !== 0 && !waitingShot) g.rotate(b.angle);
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
        // v2.0 step 19: a thing with a lit picture wears it while its light-up is lit, cross-faded as it fades.
        const lit = this.litFrameOf(b);
        if (lit) {
          const share = b.litShare ?? (b.lit ? 1 : 0);
          if (share > 0) {
            const lk = Math.min(b.w / lit.sw, b.h / lit.sh);
            g.globalAlpha = share;
            g.drawImage(lit.img, lit.sx, lit.sy, lit.sw, lit.sh, (-lit.sw * lk) / 2, (-lit.sh * lk) / 2, lit.sw * lk, lit.sh * lk);
            g.globalAlpha = 1;
          }
        }
      }
    } else if (img && img.width > 0 && img.height > 0) {
      const k = Math.min(b.w / img.width, b.h / img.height);
      // v2.0 step 16: a drawing (at most 64 px a side, the pixel tool's) is scaled up crisp, never blurred (v1's crisp.ts).
      const crisp = img.width <= DRAWING_MAX_PX && img.height <= DRAWING_MAX_PX;
      const smooth = g.imageSmoothingEnabled;
      if (crisp) g.imageSmoothingEnabled = false;
      g.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
      if (crisp) g.imageSmoothingEnabled = smooth;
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
    if (!stand) this.worldBox({ kind: 'part', id: b.thing }, x - b.w / 2 - snap.camera.x, y - b.h / 2 - snap.camera.y, b.w, b.h);
  }

  /** v2.0 step 10c: a world part's box (stage units, the camera taken off) through the view (an Aim card's frame). */
  private worldBox(target: HitTarget, x: number, y: number, bw: number, bh: number): void {
    const v = this.view;
    this.box(target, (x - v.x) * v.z, (y - v.y) * v.z, bw * v.z, bh * v.z);
  }

  /**
   * v2.0 step 10c: a snake: its segments from the tail to the head along its path (interpolated between the last two
   * ticks), each the look's `segment` picture turned along the path (else a disc in its colour), the tail's last few
   * smaller; the head over them, turned to its heading and never upside down, its mouth open (the `jump` pose) when a
   * ghost thing (food) is just ahead. A snake wholly out of view is not drawn.
   */
  private drawSnake(g: CanvasRenderingContext2D, b: Body, alpha: number, snap: Snapshot): void {
    const c = b.chain ?? [];
    const p = b.pchain && b.pchain.length === c.length ? b.pchain : c;
    const n = Math.min(b.segs ?? 0, c.length / 2);
    const hx = b.px + (b.x - b.px) * alpha;
    const hy = b.py + (b.y - b.py) * alpha;
    const cam = snap.camera;
    const reach = n * b.w * 0.4 + b.w;
    if (hx + reach < cam.x || hx - reach > cam.x + WORLD.w || hy + reach < cam.y || hy - reach > cam.y + WORLD.h) return;
    const def = this.deck.things.find((t) => t.id === b.thing);
    const look = this.looks.get(b.thing) ?? def?.look;
    const segSlot = look?.segment ? packSlotOf(look.segment) : null;
    const seg = segSlot ? this.frame(segSlot) : null;
    const size = b.w * SEGMENT_SHARE;
    const at = (i: number): [number, number] => {
      const x0 = p[i * 2] ?? hx;
      const y0 = p[i * 2 + 1] ?? hy;
      return [x0 + ((c[i * 2] ?? x0) - x0) * alpha, y0 + ((c[i * 2 + 1] ?? y0) - y0) * alpha];
    };
    for (let i = n - 1; i >= 0; i -= 1) {
      const [sx, sy] = at(i);
      if (sx < cam.x - size || sx > cam.x + WORLD.w + size || sy < cam.y - size || sy > cam.y + WORLD.h + size) continue;
      const [fx, fy] = i === 0 ? [hx, hy] : at(i - 1);
      const angle = Math.atan2(fy - sy, fx - sx);
      const k = TAIL_TAPER[n - 1 - i] ?? 1;
      const s = size * k;
      g.translate(sx, sy);
      g.rotate(angle);
      if (seg) g.drawImage(seg.img, seg.sx, seg.sy, seg.sw, seg.sh, -s / 2, -s / 2, s, s);
      else {
        g.fillStyle = b.hero ? LIME : (this.colours.get(b.thing) ?? '#999');
        g.beginPath();
        g.arc(0, 0, s / 2, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
      }
      g.rotate(-angle);
      g.translate(-sx, -sy);
    }
    // The head: its pose (mouth open on food just ahead), turned to its heading, mirrored when it heads left.
    const ahead = { x: hx + Math.cos(b.angle) * b.w * 0.7, y: hy + Math.sin(b.angle) * b.w * 0.7 };
    const eating = snap.bodies.some((o) => !o.removed && o.kind === 'ghost' && Math.abs(o.x - ahead.x) < b.w * 0.6 && Math.abs(o.y - ahead.y) < b.w * 0.6);
    const lost = b.hero && ((snap.crash ?? 0) > 0 || (snap.over !== null && !snap.over.won));
    const slot = look ? packSlotOf(look.art) : null;
    const head = slot && this.pack ? packFrame(this.pack.manifest, slot, lost ? 'hurt' : eating ? 'jump' : 'move') : null;
    const img = head ? this.atlases.get(head.atlas) : null;
    g.save();
    g.translate(hx, hy);
    g.rotate(b.angle);
    if (Math.cos(b.angle) < 0) g.scale(1, -1);
    if (head && img) {
      const k = Math.min(b.w / head.w, b.h / head.h) * 1.15;
      g.drawImage(img, head.x, head.y, head.w, head.h, (-head.w * k) / 2, (-head.h * k) / 2, head.w * k, head.h * k);
    } else {
      g.fillStyle = b.hero ? LIME : (this.colours.get(b.thing) ?? '#999');
      roundRect(g, -b.w / 2, -b.h / 2, b.w, b.h, b.w / 3);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = INK;
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(b.w * 0.18, -b.h * 0.15, Math.max(2, b.w * 0.07), 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    this.worldBox({ kind: 'part', id: b.thing }, hx - b.w / 2 - cam.x, hy - b.h / 2 - cam.y, b.w, b.h);
  }

  /**
   * v2.0 step 10c: the light trails: behind each snake in view, the `TRAIL_POINTS` of its path past its tail as a streak of
   * its glow's colour, added (`lighter`) over the darkness, thinning and fading away from the tail. A snake whose thing has
   * no glow on any card leaves none.
   */
  private drawTrails(g: CanvasRenderingContext2D, snap: Snapshot, alpha: number): void {
    const cam = snap.camera;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'butt';
    for (const b of snap.bodies) {
      if (b.removed || b.kind !== 'slithers') continue;
      const rgb = this.glows.get(b.thing);
      const c = b.chain;
      if (!rgb || !c) continue;
      const p = b.pchain && b.pchain.length === c.length ? b.pchain : c;
      const n = b.segs ?? 0;
      const last = Math.min(c.length / 2, n + TRAIL_POINTS) - 1;
      const tx = c[(n - 1) * 2] ?? b.x;
      const ty = c[(n - 1) * 2 + 1] ?? b.y;
      if (tx < cam.x - 200 || tx > cam.x + WORLD.w + 200 || ty < cam.y - 200 || ty > cam.y + WORLD.h + 200) continue;
      const pt = (i: number): [number, number] => {
        const x0 = p[i * 2] ?? tx;
        const y0 = p[i * 2 + 1] ?? ty;
        return [x0 + ((c[i * 2] ?? x0) - x0) * alpha, y0 + ((c[i * 2 + 1] ?? y0) - y0) * alpha];
      };
      for (let i = Math.max(0, n - 2); i < last; i += 1) {
        const k = 1 - (i - (n - 2)) / Math.max(1, last - (n - 2));
        const [x1, y1] = pt(i);
        const [x2, y2] = pt(i + 1);
        g.strokeStyle = `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},${(0.6 * k).toFixed(3)})`;
        g.lineWidth = Math.max(1.5, b.w * 0.3 * k);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      }
    }
    g.restore();
  }

  /** v2.0 step 10c: a followed arena's floor: one fill and a faint grid, the lines in view only (under the darkness). */
  private drawArenaFloor(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const a = snap.arena;
    if (!a) return;
    const cam = snap.camera;
    g.fillStyle = ARENA_FLOOR;
    g.fillRect(0, 0, a.w, a.h);
    g.strokeStyle = ARENA_GRID_INK;
    g.lineWidth = 2;
    g.beginPath();
    const left = Math.max(0, Math.floor(cam.x / ARENA_GRID) * ARENA_GRID);
    const top = Math.max(0, Math.floor(cam.y / ARENA_GRID) * ARENA_GRID);
    for (let x = left; x <= Math.min(a.w, cam.x + WORLD.w); x += ARENA_GRID) {
      g.moveTo(x, Math.max(0, cam.y));
      g.lineTo(x, Math.min(a.h, cam.y + WORLD.h));
    }
    for (let y = top; y <= Math.min(a.h, cam.y + WORLD.h); y += ARENA_GRID) {
      g.moveTo(Math.max(0, cam.x), y);
      g.lineTo(Math.min(a.w, cam.x + WORLD.w), y);
    }
    g.stroke();
  }

  /** v2.0 step 10c: a followed arena's edge: a pink wall line, drawn over the darkness so it always shows. */
  private drawArenaEdge(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const a = snap.arena;
    if (!a) return;
    g.strokeStyle = ARENA_EDGE;
    g.lineWidth = 6;
    g.strokeRect(-3, -3, a.w + 6, a.h + 6);
    g.strokeStyle = 'rgba(212,16,106,0.35)';
    g.lineWidth = 16;
    g.strokeRect(-11, -11, a.w + 22, a.h + 22);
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
    // (v2.0 step 10b: an Aim card's shot waits in its idle pose and flies, lands and rolls in its jump pose.)
    const shot = snap.loaded === b.id ? (snap.inFlight ? 'jump' : 'idle') : null;
    const pose = b.hero ? (lost ? 'hurt' : (shot ?? poseOf(b, snap.tick, this.fliers.has(b.thing), snap.waiting === true))) : undefined;
    const found = packFrame(this.pack.manifest, slot, pose);
    const img = found ? this.atlases.get(found.atlas) : null;
    if (!found || !img) return null;
    return { img, sx: found.x, sy: found.y, sw: found.w, sh: found.h, top: 0, kind: found.kind };
  }

  /** v2.0 step 19: the frame of a thing's lit picture (`look.lit`, a pack slot), or null. */
  private litFrameOf(b: Body): AtlasFrame | null {
    const def = this.deck.things.find((t) => t.id === b.thing);
    const ref = (this.looks.get(b.thing) ?? def?.look)?.lit;
    const slot = ref ? packSlotOf(ref) : null;
    return slot ? this.frame(slot) : null;
  }

  /**
   * v2.0 step 19: the beam's trail: where its aim was these last `BEAM_TRAIL_TICKS` ticks, a streak of the beam's colour added
   * (`lighter`) over the darkness: a wide faint glow and a bright core, fading and thinning with age, broken where the beam
   * was off. The run paints it: the clip's light trail.
   */
  private drawBeamTrail(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const pts = snap.beamTrail ?? [];
    if (pts.length < 2) return;
    const shiner = snap.bodies.find((b) => !b.removed && this.shiners.has(b.thing));
    const rgb = (shiner ? this.beams.get(shiner.thing) : undefined) ?? LIGHT_RGB.warm;
    const colour = (a: number) => `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},${a.toFixed(3)})`;
    g.save();
    g.globalCompositeOperation = 'lighter';
    // A thin stroke of light in a soft glow, both fading with age, brightest at its head where the beam is now (a comet,
    // never a plank), and sparks along the tail that drift down as they fade. The points go in `TRAIL_BANDS` bands of age,
    // one path each (a handful of strokes a frame, not one a segment); round joins, butt ends (no beads where they meet).
    g.lineCap = 'butt';
    g.lineJoin = 'round';
    const bandOf = (tick: number) => Math.min(TRAIL_BANDS - 1, Math.floor(((snap.tick - tick) / BEAM_TRAIL_TICKS) * TRAIL_BANDS));
    for (let band = TRAIL_BANDS - 1; band >= 0; band -= 1) {
      const k = 1 - (band + 0.5) / TRAIL_BANDS;
      const head = band === 0 ? 1 : 0;
      g.beginPath();
      let open = false;
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        if (!a || !b || b.tick - a.tick > BEAM_TRAIL_EVERY || bandOf(b.tick) !== band || snap.tick - b.tick > BEAM_TRAIL_TICKS) {
          open = false;
          continue;
        }
        if (!open) g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        open = true;
      }
      g.strokeStyle = colour(0.16 * k);
      g.lineWidth = 5 + 7 * k;
      g.stroke();
      g.strokeStyle = colour(Math.min(1, 0.5 * k + 0.45 * head));
      g.lineWidth = 1.5 + 1.5 * k + 1.5 * head;
      g.stroke();
    }
    g.beginPath();
    for (const p of pts) {
      if (p.tick % (BEAM_TRAIL_EVERY * 3) !== 0) continue;
      const age = snap.tick - p.tick;
      const k = Math.max(0, 1 - age / BEAM_TRAIL_TICKS);
      if (k <= 0) continue;
      // A spark's offset from the tick it was left at (never a random draw: the display is a function of the snapshot).
      const jx = Math.sin(p.tick * 12.9898) * 7;
      const jy = Math.cos(p.tick * 78.233) * 6 + age * 0.35;
      const r = 1.2 + 1.8 * k;
      g.moveTo(p.x + jx + r, p.y + jy);
      g.arc(p.x + jx, p.y + jy, r, 0, Math.PI * 2);
    }
    g.fillStyle = colour(0.7);
    g.fill();
    g.restore();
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
    // (v2.0 step 10b: a sling draws its band instead of the pull's line.)
    if (pull && !snap.sling) {
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(pull.x0, pull.y0);
      g.lineTo(pull.x1, pull.y1);
      g.stroke();
    }
    if (launch && pull) {
      // v2.0 step 10b: the dotted path steps as the simulation does (sixty ticks a second, the card's gravity), a dot every
      // fourth tick for a second, smaller as it goes, until it meets the ground line.
      const gravity = snap.gravity ?? 1400;
      const dt = 1 / 60;
      let x = pull.from?.x ?? pull.x1;
      let y = pull.from?.y ?? pull.y1;
      let vx = launch.vx;
      let vy = launch.vy;
      // (v2.0 step 18: the path also ends where it meets a traced ground, the putting green's line.)
      const lines = snap.bodies.flatMap((b) => (!b.removed && b.outline?.length ? b.outline : []));
      const groundAt = (px: number) => {
        let best = Number.POSITIVE_INFINITY;
        for (const l of lines) {
          const lo = Math.min(l.x1, l.x2);
          const hi = Math.max(l.x1, l.x2);
          if (px < lo || px > hi || hi === lo) continue;
          best = Math.min(best, l.y1 + ((px - l.x1) / (l.x2 - l.x1)) * (l.y2 - l.y1));
        }
        return best;
      };
      for (let i = 1; i <= 60; i += 1) {
        vy += gravity * dt;
        x += vx * dt;
        y += vy * dt;
        if (y > WORLD.h - 30 || (lines.length && i > 2 && y > groundAt(x))) break;
        if (i % 4 !== 0) continue;
        const r = 3.6 - (i / 60) * 1.8;
        g.fillStyle = INK;
        g.beginPath();
        g.arc(x, y, r + 1.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = CARD;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  /**
   * v2.0 step 10b: the traced grounds (`body.outline`), the part in view: the soil filled down past the screen's foot, a
   * grass band along the top inside it, an ink line on the edge (the stand-in ground's colours of the time of day).
   */
  private drawOutlines(g: CanvasRenderingContext2D, snap: Snapshot, sky: (typeof SKIES)['day']): void {
    const left = snap.camera.x - 30;
    const right = snap.camera.x + WORLD.w + 30;
    const bottom = snap.camera.y + WORLD.h + 40;
    for (const b of snap.bodies) {
      if (b.removed || !b.outline?.length) continue;
      const pts: Array<[number, number]> = [];
      for (const s of b.outline) {
        if (Math.max(s.x1, s.x2) < left || Math.min(s.x1, s.x2) > right) continue;
        if (!pts.length) pts.push([s.x1, s.y1]);
        pts.push([s.x2, s.y2]);
      }
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (!first || !last || pts.length < 2) continue;
      const line = () => {
        g.beginPath();
        g.moveTo(first[0], first[1]);
        for (const [x, y] of pts) g.lineTo(x, y);
      };
      g.save();
      g.beginPath();
      g.moveTo(first[0], bottom);
      for (const [x, y] of pts) g.lineTo(x, y);
      g.lineTo(last[0], bottom);
      g.closePath();
      g.fillStyle = sky.soil;
      g.fill();
      g.clip();
      // A darker seam under the surface and a few pebbles (placed by x alone: they stay put as the camera moves).
      g.save();
      g.translate(0, 58);
      line();
      g.strokeStyle = SOIL_DARK;
      g.lineWidth = 14;
      g.lineJoin = 'round';
      g.stroke();
      g.restore();
      g.fillStyle = SOIL_DARK;
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1] as [number, number];
        const c = pts[i] as [number, number];
        const seed = Math.abs(Math.round(a[0])) % 97;
        g.beginPath();
        g.ellipse((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 92 + (seed % 5) * 22, 5 + (seed % 3), 3.5, 0, 0, Math.PI * 2);
        g.fill();
      }
      line();
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = sky.ground;
      g.lineWidth = 26;
      g.stroke();
      g.restore();
      line();
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.stroke();
    }
  }

  /** v2.0 step 10b: the ropes and pins between things (a car's springs and a sling's band are drawn by their own). */
  private drawJoints(g: CanvasRenderingContext2D, snap: Snapshot): void {
    for (const j of snap.joints ?? []) {
      if (j.kind === 'spring') continue;
      g.lineCap = 'round';
      g.strokeStyle = INK;
      g.lineWidth = j.kind === 'rope' ? 6 : 4;
      g.beginPath();
      g.moveTo(j.x1, j.y1);
      g.lineTo(j.x2, j.y2);
      g.stroke();
      g.strokeStyle = j.kind === 'rope' ? ROPE : '#9AA0A6';
      g.lineWidth = j.kind === 'rope' ? 3 : 2;
      g.stroke();
    }
  }

  /**
   * v2.0 step 10b: an Aim card's sling: its band from the fork's two prong tips to a pouch behind the loaded shot (away
   * from where it will fly), stretched as the finger pulls; with the shot away, straight between the prongs.
   */
  private drawSling(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const s = snap.sling;
    if (!s) return;
    const top = s.y - s.h * SLING_PRONG_UP;
    const lx = s.x - s.w * SLING_PRONG_SIDE;
    const rx = s.x + s.w * SLING_PRONG_SIDE;
    let px = (lx + rx) / 2;
    let py = top + 3;
    if (s.shot) {
      const pull = snap.aim?.pull;
      const dx = pull ? pull.x1 - pull.x0 : 0;
      const dy = pull ? pull.y1 - pull.y0 : 0;
      const d = Math.hypot(dx, dy);
      px = d > 2 ? s.shot.x + (dx / d) * s.shot.r * 0.8 : s.shot.x - s.shot.r * 0.75;
      py = d > 2 ? s.shot.y + (dy / d) * s.shot.r * 0.8 : s.shot.y + s.shot.r * 0.2;
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [width, colour] of [
      [7, INK],
      [4, BAND],
    ] as const) {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(lx, top);
      g.lineTo(px, py);
      g.lineTo(rx, top);
      g.stroke();
    }
    if (s.shot) {
      g.fillStyle = INK;
      roundRect(g, px - 6, py - 7, 12, 14, 4);
      g.fill();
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
      // (v2.0 step 10c: under the card's title while the title shows, never behind it.)
      const titled = snap.card.time < 2.2 && Boolean(snap.card.name || snap.card.goalText || snap.waiting || (snap.attempt ?? 1) > 1);
      // (v2.0 step 19: under a dated start's taller paper.)
      // (v2.0 step 20c: on an Ask card, under the question's paper, which hid it.)
      const top = snap.ask ? 238 : titled ? (this.day !== '' && (snap.attempt ?? 1) === 1 ? 160 : 142) : 96;
      g.globalAlpha = Math.min(1, snap.say.left * 2);
      this.paper(g, 24, top, WORLD.w - 48, 56);
      text(g, snap.say.line, WORLD.w / 2, top + 28, 15, INK, 'center', 700, WORLD.w - 72);
      g.globalAlpha = 1;
    }
    if (snap.ask) {
      this.paper(g, 20, 110, WORLD.w - 40, 120);
      // (v2.0 step 20c: the card's name heads its first question's paper for its first seconds, where the name's own paper
      // would cover this line.)
      const named = snap.card.time < 2.2 && snap.ask.index === 0 && snap.card.name;
      text(g, named ? (snap.card.name as string) : `Question ${snap.ask.index + 1} of ${snap.ask.count}`, WORLD.w / 2, 134, named ? 14 : 12, named ? INK : '#5c5a55', 'center', named ? 800 : 600, WORLD.w - 120);
      wrapped(g, snap.ask.text, WORLD.w / 2, 170, 17, INK, WORLD.w - 72, 3);
      if (snap.ask.timeLeft !== null) text(g, `${Math.ceil(snap.ask.timeLeft)} s`, WORLD.w - 40, 134, 12, PINK, 'right', 700);
      // v2.0 step 18: an answer that shows a thing wears its picture (above a platform's label, in a pill's left end).
      const askCard = this.deck.cards[snap.card.index];
      const shows = askCard?.kind === 'ask' ? askCard.questions[snap.ask.index]?.shows : undefined;
      for (const a of snap.ask.answers) {
        if (a.box.w === 0) continue;
        const shown = a.target.kind === 'question' && a.target.answer !== undefined ? shows?.[a.target.answer] : undefined;
        const art = shown ? this.thingArt(shown) : null;
        if (a.box.h <= 24) {
          // A platform: its label floats above it (and its picture above the label).
          text(g, a.text, a.box.x + a.box.w / 2, a.box.y - 14, 13, a.state === 'right' ? '#2a6a1a' : a.state === 'wrong' ? PINK : INK, 'center', 700, a.box.w + 20);
          if (art) this.drawArt(g, art, a.box.x + a.box.w / 2, a.box.y - 30 - ANSWER_ART_UNITS / 2, ANSWER_ART_UNITS);
          this.box(a.target, a.box.x, a.box.y - 24 - (art ? ANSWER_ART_UNITS + 6 : 0), a.box.w, a.box.h + 24 + (art ? ANSWER_ART_UNITS + 6 : 0));
        } else {
          this.pill(g, a, 15);
          if (art) this.drawArt(g, art, a.box.x + a.box.h / 2 + 4, a.box.y + a.box.h / 2, a.box.h - 8);
        }
      }
    }
    if (snap.tell) {
      const choices = snap.tell.choices;
      const boxH = 150;
      this.paper(g, 20, 120, WORLD.w - 40, boxH);
      wrapped(g, snap.tell.text, WORLD.w / 2, 150, 16, INK, WORLD.w - 76, 6);
      // v2.0 step 18: the page's speaker (`who`) as a portrait on the paper's top corner, its name beside it.
      const who = snap.tell.who ? this.thingArt(snap.tell.who) : null;
      if (who && snap.tell.who) {
        g.fillStyle = CARD;
        g.beginPath();
        g.arc(52, 112, PORTRAIT_UNITS / 2 + 4, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
        this.drawArt(g, who, 52, 112, PORTRAIT_UNITS);
        const name = this.deck.things.find((t) => t.id === snap.tell?.who)?.name ?? '';
        text(g, name, 52 + PORTRAIT_UNITS / 2 + 12, 106, 13, INK, 'left', 800);
      }
      for (const c of choices) this.pill(g, c, 14);
      const tellCard = this.deck.cards[snap.card.index];
      const goes = tellCard?.kind === 'tell' ? tellCard.pages[snap.tell.index]?.go : undefined;
      if (goes) text(g, 'Tap to go!', WORLD.w / 2, WORLD.h - 90, 16, '#2a6a1a', 'center', 800);
      if (snap.tell.ending) text(g, snap.tell.ending === 'good' ? 'The end. Well done!' : 'The end.', WORLD.w / 2, WORLD.h - 90, 16, snap.tell.ending === 'good' ? '#2a6a1a' : PINK, 'center', 800);
    }
    if (snap.dress?.rows) this.drawDressRows(g, snap);
    else if (snap.dress) {
      // v2.0 step 18c: a one-row Dress card says its row's heading (else "Pick a look") and draws each look's picture on its pill.
      const dressCard = this.deck.cards[snap.card.index];
      text(g, dressCard?.kind === 'dress' && dressCard.label ? dressCard.label : 'Pick a look', WORLD.w / 2, 340, 18, INK, 'center', 800);
      snap.dress.options.forEach((o, i) => {
        this.pill(g, o, 14);
        const ref = dressCard?.kind === 'dress' ? dressCard.options[i]?.look.art : undefined;
        const slot = ref ? packSlotOf(ref) : null;
        const art = slot ? this.frame(slot) : null;
        if (art) this.drawArt(g, art, o.box.x + o.box.h / 2 + 6, o.box.y + o.box.h / 2, o.box.h - 8);
      });
    }
    if (snap.beat) {
      const beatCard = this.deck.cards[snap.card.index];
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
        // v2.0 step 18: a card's notes may wear things (one a lane): the picture on a ring that turns lime on a hit, pink on a miss.
        const worn = beatCard?.kind === 'beat' && beatCard.notes?.length ? beatCard.notes[Math.min(n.lane, beatCard.notes.length - 1)] : undefined;
        const art = worn ? this.thingArt(worn) : null;
        if (art) {
          if (n.state !== 'coming') {
            g.beginPath();
            g.arc(x, y, NOTE_ART_UNITS / 2 + 2, 0, Math.PI * 2);
            g.fill();
          }
          g.globalAlpha = n.state === 'missed' ? 0.45 : 1;
          this.drawArt(g, art, x, y, n.state === 'hit' ? NOTE_ART_UNITS * 1.2 : NOTE_ART_UNITS);
          g.globalAlpha = 1;
          continue;
        }
        g.beginPath();
        g.arc(x, y, 16, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
      }
      // v2.0 step 20: the misses on a paper chip under the score sticker, above where the notes come in (it was drawn at the
      // world's foot, over the hero and the floor, where it could not be read); pink once one more miss loses the card.
      const misses = `misses ${snap.beat.misses} of ${snap.beat.missesMax}`;
      const chipW = Math.max(108, misses.length * 8 + 24);
      // (v2.0 step 21: a step lower when the progress chip stands under the score.)
      const missesY = BEAT_MISSES_Y + (progressLine(snap) ? PROGRESS_CHIP_LIFT : 0);
      this.paper(g, WORLD.w / 2 - chipW / 2, missesY - 12, chipW, 24);
      const close = snap.beat.missesMax > 0 && snap.beat.misses >= snap.beat.missesMax - 1;
      text(g, misses, WORLD.w / 2, missesY + 1, 13, close ? PINK : INK, 'center', 800);
    }
  }

  /**
   * v2.0 step 10b: a Dress card with rows (the garage): a paper under the rows, each row's heading, its options as chips
   * with the option's picture and label (the pick lit), and the confirm pill. The dressed things stand above, in the world.
   */
  private drawDressRows(g: CanvasRenderingContext2D, snap: Snapshot): void {
    const dress = snap.dress;
    const card = this.deck.cards[snap.card.index];
    if (!dress?.rows || card?.kind !== 'dress') return;
    const rows = [card.options, ...(card.more ?? []).map((m) => m.options)];
    const bottom = dress.confirm ? dress.confirm.box.y + dress.confirm.box.h : DRESS_TOP + dress.rows.length * 92;
    this.paper(g, 8, DRESS_TOP - 12, WORLD.w - 16, bottom - DRESS_TOP + 22);
    dress.rows.forEach((row, r) => {
      const heading = row.label ?? this.deck.things.find((t) => t.id === row.thing)?.name ?? row.thing;
      text(g, heading, 22, DRESS_TOP + r * 92 + 6, 13, INK, 'left', 800);
    });
    for (const o of dress.options) {
      const [r, i] = (o.target.kind === 'part' ? o.target.id.slice('dress-r'.length) : '0-0').split('-').map(Number);
      const look = rows[r ?? 0]?.[i ?? 0]?.look;
      const picked = o.state === 'picked';
      g.fillStyle = INK;
      roundRect(g, o.box.x + 2, o.box.y + 2, o.box.w, o.box.h, 12);
      g.fill();
      g.fillStyle = picked ? LIME : CARD;
      roundRect(g, o.box.x, o.box.y, o.box.w, o.box.h, 12);
      g.fill();
      g.lineWidth = picked ? 3 : 2;
      g.strokeStyle = INK;
      g.stroke();
      const slot = look ? packSlotOf(look.art) : null;
      const f = slot ? this.frame(slot) : null;
      if (f) {
        const k = Math.min((o.box.w - 14) / f.sw, (o.box.h - 22) / f.sh);
        g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, o.box.x + o.box.w / 2 - (f.sw * k) / 2, o.box.y + 3 + (o.box.h - 22 - f.sh * k) / 2, f.sw * k, f.sh * k);
      }
      text(g, o.text, o.box.x + o.box.w / 2, o.box.y + o.box.h - 10, 11, INK, 'center', 800, o.box.w - 6);
      this.box(o.target, o.box.x, o.box.y, o.box.w, o.box.h);
    }
    if (dress.confirm) this.pill(g, dress.confirm, 16);
  }

  private drawHud(g: CanvasRenderingContext2D, snap: Snapshot): void {
    // v2.0 step 10b: without a score count, a distance count is the sticker ("123 m").
    const distance = snap.counts.find((c) => c.role === 'distance');
    const score = snap.counts.find((c) => c.role === 'score') ?? distance;
    const lives = snap.counts.find((c) => c.role === 'lives');
    const timer = snap.counts.find((c) => c.role === 'timer');
    // v2.0 step 19: a battery is a gauge at the top right: the pack's battery picture (`ui-battery`) or a drawn one, and its charge.
    const battery = snap.counts.find((c) => c.role === 'battery');
    if (battery) this.drawBattery(g, battery);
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
      const label = score.role === 'distance' ? `${score.value} m` : String(score.value);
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
    // v2.0 step 21: the progression under the score ("Level 2 of 4 · Best 42"), a run of play's only.
    const line = progressLine(snap);
    if (line) {
      const w = Math.max(84, line.length * 7 + 22);
      g.fillStyle = 'rgba(255,253,248,0.92)';
      roundRect(g, WORLD.w / 2 - w / 2, PROGRESS_CHIP_Y - 10, w, 20, 10);
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = INK;
      g.stroke();
      text(g, line, WORLD.w / 2, PROGRESS_CHIP_Y + 1, 11, INK, 'center', 800);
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
    if (timer && timer.max !== null && timer.max > 0) {
      // v2.0 step 10b: a timer with a ceiling is a gauge (the hill driver's fuel): its label, a bar, pink when low.
      const k = Math.max(0, Math.min(1, timer.value / timer.max));
      const x = WORLD.w - 112;
      text(g, timer.label, x, 16, 11, INK, 'left', 800);
      g.fillStyle = INK;
      roundRect(g, x, 24, 96, 14, 7);
      g.fill();
      g.fillStyle = CARD;
      roundRect(g, x + 2, 26, 92, 10, 5);
      g.fill();
      if (k > 0) {
        g.fillStyle = k < 0.25 ? PINK : LIME;
        roundRect(g, x + 2, 26, Math.max(10, 92 * k), 10, 5);
        g.fill();
      }
    } else if (timer) text(g, `${timer.value}`, WORLD.w - 24, 28, 22, PINK, 'right', 900);
    let y = 60;
    for (const c of snap.counts) {
      if (c === score || c === lives || c === timer || c === progress || c === battery) continue;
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
    // (v2.0 step 20c: not on an Ask or a Tell card: the question's or the page's paper stands there (the Ask paper carries
    // the name, the page its speaker's portrait), and the name's paper hid its top line.)
    if (snap.card.time < 2.2 && !snap.ask && !snap.tell && (snap.card.name || snap.card.goalText || snap.waiting || attempt > 1)) {
      // The card's name and goal, in the sky under the counts, for the first two seconds: never over the action.
      const top = 76;
      g.globalAlpha = snap.waiting ? 1 : Math.max(0, Math.min(1, (2.2 - snap.card.time) / 0.5));
      // (v2.0 step 19: a daily deck's start says whose road it is: the day's, the same for everyone.)
      const dated = this.day !== '' && attempt === 1;
      this.paper(g, 36, top, WORLD.w - 72, dated ? 72 : 54);
      text(g, attempt > 1 ? `Attempt ${attempt}` : (snap.card.name ?? `Card ${snap.card.index + 1}`), WORLD.w / 2, top + 20, 17, INK, 'center', 900);
      if (dated) text(g, `The road of ${dayWords(this.day)}`, WORLD.w / 2, top + 40, 12, '#5c5a55', 'center', 700);
      // (v2.0 step 10b: a hero that drives waits for the pedal.)
      const drives = snap.bodies.some((b) => b.hero && !b.removed && this.drivers.has(b.thing));
      // (v2.0 step 10c: a snake waits for the finger that steers it.)
      const slithers = snap.bodies.some((b) => b.hero && !b.removed && b.kind === 'slithers');
      // (v2.0 step 19: a hero that shines waits for the finger that lights its way.)
      const shines = snap.bodies.some((b) => b.hero && !b.removed && this.shiners.has(b.thing));
      const line = snap.waiting ? (drives ? 'Hold to drive' : slithers ? 'Drag sideways to steer' : shines ? 'Hold to light the way' : 'Tap to start') : snap.card.goalText;
      if (line) text(g, line, WORLD.w / 2, top + (dated ? 58 : 40), 12, snap.waiting ? PINK : '#5c5a55', 'center', snap.waiting ? 800 : 600);
      this.box({ kind: 'text', id: 'title' }, 36, top, WORLD.w - 72, dated ? 72 : 54);
      g.globalAlpha = 1;
    } else if (snap.card.limit !== null) {
      // (v2.0 step 20c: in paper's colour over a dark card, where ink was lost on the darkness.)
      // (v2.0 step 21: under the progress chip when it stands there.)
      text(g, `${Math.max(0, Math.ceil(snap.card.limit - snap.card.time))} s`, WORLD.w / 2, line ? PROGRESS_CHIP_Y + 22 : 70, 13, snap.darkness === 'none' ? INK : PAPER, 'center', 700);
    }
  }

  /** v2.0 step 19: the battery gauge: its icon, a bar of its charge over its ceiling (lime, pink when low), at the top right. */
  private drawBattery(g: CanvasRenderingContext2D, c: { label: string; value: number; max: number | null }): void {
    const max = Math.max(1, c.max ?? 100);
    const k = Math.max(0, Math.min(1, c.value / max));
    const x = WORLD.w - 122;
    const icon = this.packState === 'ready' ? this.frame('ui-battery') : null;
    if (icon) g.drawImage(icon.img, icon.sx, icon.sy, icon.sw, icon.sh, x - 2, 14, 26, 26);
    else {
      g.fillStyle = INK;
      roundRect(g, x + 4, 17, 14, 22, 3);
      g.fill();
      g.fillRect(x + 8, 14, 6, 4);
      g.fillStyle = k < 0.25 ? PINK : LIME;
      g.fillRect(x + 7, 20 + 16 * (1 - k), 8, 16 * k);
    }
    g.fillStyle = INK;
    roundRect(g, x + 28, 20, 84, 16, 8);
    g.fill();
    g.fillStyle = 'rgba(255,253,248,0.25)';
    roundRect(g, x + 30, 22, 80, 12, 6);
    g.fill();
    if (k > 0) {
      g.fillStyle = k < 0.25 ? PINK : LIME;
      roundRect(g, x + 30, 22, Math.max(10, 80 * k), 12, 6);
      g.fill();
    }
  }

  private drawOver(g: CanvasRenderingContext2D, snap: Snapshot): void {
    if (!snap.over) return;
    g.fillStyle = 'rgba(20,20,19,0.35)';
    g.fillRect(0, 0, WORLD.w, WORLD.h);
    // The fix after v2.0 step 25: the feed card's result sticker carries the paper's words; the canvas keeps only its dim.
    if (!this.overPaper) return;
    this.overPapers += 1;
    // v2.0 step 21: what the run did for the player's progress, under the paper (a new best, an unlock, the level next time).
    const news = overNews(snap);
    if (news.length) {
      const top = WORLD.h / 2 + 70;
      this.paper(g, 40, top, WORLD.w - 80, 16 + news.length * 22);
      news.forEach((n, i) => text(g, n.text, WORLD.w / 2, top + 19 + i * 22, 14, n.loud ? PINK : INK, 'center', n.loud ? 900 : 700, WORLD.w - 100));
    }
    this.paper(g, 40, WORLD.h / 2 - 60, WORLD.w - 80, 120);
    text(g, snap.over.won ? 'You did it!' : 'Game over', WORLD.w / 2, WORLD.h / 2 - 20, 24, snap.over.won ? '#2a6a1a' : PINK, 'center', 900);
    // (v2.0 step 10b: a distance score reads in metres.)
    const metres = !snap.counts.some((c) => c.role === 'score') && snap.counts.some((c) => c.role === 'distance');
    text(g, metres ? `${snap.over.score} m` : `Score ${snap.over.score}`, WORLD.w / 2, WORLD.h / 2 + (this.overHint ? 12 : 22), 16, INK, 'center', 700);
    // v2.0 step 10: on a page that restarts on a tap (no host to offer Play again), it says so.
    if (this.overHint) text(g, this.overHint, WORLD.w / 2, WORLD.h / 2 + 38, 13, PINK, 'center', 800);
  }
}

/** v2.0 step 21: the progress chip's middle (under the score sticker) and how far the Beat card's misses chip steps down for it. */
export const PROGRESS_CHIP_Y = 62;
export const PROGRESS_CHIP_LIFT = 14;

/** v2.0 step 21: the progress chip's words ("Level 2 of 4 · Best 42", "Today's best 30 m"), empty without progression. */
export function progressLine(snap: Snapshot): string {
  const p = snap.progress;
  if (!p) return '';
  const parts: string[] = [];
  if (p.level !== null) parts.push(`Level ${p.level + 1} of ${p.levels}`);
  if (p.best !== null) {
    const metres = !snap.counts.some((c) => c.role === 'score') && snap.counts.some((c) => c.role === 'distance');
    parts.push(`${p.daily ? "Today's best" : 'Best'} ${p.best}${metres ? ' m' : ''}`);
  }
  return parts.join(' · ');
}

/**
 * v2.0 step 21: the game over's progress lines: a new best (loud), what this run unlocked (loud), the level the next run starts on.
 * Since the fix after step 25 each line says its kind: a card host shows them on its result sticker (`over-words`).
 */
export function overNews(snap: Snapshot): OverLine[] {
  const p = snap.progress;
  if (!p || !snap.over) return [];
  const out: OverLine[] = [];
  if (p.newBest) out.push({ kind: 'new-best', text: 'New best!', loud: true });
  else if (p.best !== null) out.push({ kind: 'best', text: `${p.daily ? "Today's best" : 'Your best'}: ${p.best}`, loud: false });
  if (p.unlocked.length) out.push({ kind: 'unlock', text: `You unlocked ${p.unlocked.map((n) => `the ${lowerWords(n)}`).join(' and ')}!`, loud: true });
  if (p.level !== null) out.push({ kind: 'level', text: snap.over.won ? `All ${p.levels} levels done!` : `Next time: level ${p.level + 1}`, loud: false });
  return out;
}

const lowerWords = (name: string) =>
  name
    .split(' ')
    .map((w) => (/^[A-Z][a-z'’-]*$/.test(w) ? w.toLowerCase() : w))
    .join(' ');

/** Draw order: a pair's columns under the ground (v2.0 step 10: planted in it), the ground and still things, ghosts (coins, signs) next, the cast, the hero last. */
function layer(b: Body): number {
  // v2.0 step 10b: a car's wheels over its body (its picture's own wheels stay under them).
  if (b.wheelOf !== undefined) return 5;
  // A thing that rides with the hero (a car's driver) in front of it.
  if (b.move?.does === 'with-you') return 4.5;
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
