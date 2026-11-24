import { hitKey, type HitBox, type PartBox } from '@sap/shared';
import { paramValue, type EditorPart, type Game, type Library, type TemplateManifest } from '@sap/templates';
import { lookLabel, slotLooks } from './library';

/**
 * v2.0 step 2 (`credit0`, "Lite in Style 3"): the CALLOUTS that sit on the things of the paused game. The engine
 * says what it drew where (`sap:parts`: every box of the last frame, bottom to top); this file turns that into one
 * callout per part the editor knows (`editorParts`): the box to stand on, the words ("Your runner: Ice", "Sky: Day"),
 * the hint under them ("tap for dusk or night") and a place on the stage clear of the pill, the rail, the mode chips
 * and each other. Pure functions: the Editor polls the frame and renders what comes back. Nothing here reads layout
 * to guess a part: the boxes are the engine's own (the decision of v1.2 step 5 holds).
 */
export interface Size {
  w: number;
  h: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/**
 * A callout's place on the stage: where its top-left corner goes, which side of its thing it sits on, and where along
 * its edge the tail points (the thing's middle, kept within the sticker).
 */
export interface Placed {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'above' | 'below' | 'beside' | 'inside';
  /** Along the top or bottom edge for above and below; down the left edge for beside. */
  tail: number;
}

/** The words of one callout: its first line and the hint under it. */
export interface CalloutWords {
  label: string;
  hint: string;
}

/** How often the editor asks the frame for its parts while the paused game idles (ms). */
export const CALLOUT_REFRESH_MS = 700;
/** The widest a callout grows before its hint wraps (CSS pixels). */
export const CALLOUT_MAX_W = 176;
const PAD_X = 8;
const LABEL_PX = 7.1;
const HINT_PX = 5.9;
const LABEL_LINE = 19;
const HINT_LINE = 16;
const PAD_Y = 10;
const GAP = 6;
const EDGE = 8;

/** A box is "the scene" (a sky, a backdrop, a table) when it covers more than this share of the stage. */
export const SCENE_SHARE = 0.5;

const centre = (box: HitBox) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
const inside = (stage: Size, box: HitBox): boolean => {
  const c = centre(box);
  return c.x >= 0 && c.x <= stage.w && c.y >= 0 && c.y <= stage.h;
};

/**
 * The stage the boxes were drawn on: the element's own size when the page has layout, else the widest box the
 * frame drew (the scene fills the canvas), else a phone.
 */
export function stageSizeOf(rect: Size | null | undefined, parts: readonly PartBox[]): Size {
  if (rect && rect.w > 0 && rect.h > 0) return { w: rect.w, h: rect.h };
  let best: Size | null = null;
  for (const part of parts) if (!best || part.box.w * part.box.h > best.w * best.h) best = { w: part.box.w, h: part.box.h };
  return best ?? { w: 360, h: 640 };
}

/**
 * One box per part key (`hitKey`): of the boxes drawn for it whose middle is on the stage, the one nearest the
 * stage's middle (a coin arc is many boxes; an obstacle row scrolls through: the nearest reads calmest). A part
 * drawn only off the stage gets none. Answers and choices count for their question or scene.
 */
export function pickCalloutBoxes(parts: readonly PartBox[], stage: Size): Map<string, HitBox> {
  const picked = new Map<string, { box: HitBox; score: number }>();
  const mid = { x: stage.w / 2, y: stage.h / 2 };
  for (const part of mergeTiles(parts)) {
    if (!inside(stage, part.box)) continue;
    const key = hitKey(part.target);
    const c = centre(part.box);
    const score = (c.x - mid.x) ** 2 + (c.y - mid.y) ** 2;
    const was = picked.get(key);
    if (!was || score < was.score) picked.set(key, { box: { ...part.box }, score });
  }
  return new Map([...picked].map(([key, { box }]) => [key, box]));
}

/**
 * A part drawn as a row of tiles (the runner's ground is one box per step) becomes one wide box: boxes of the same
 * part with the same top and height that touch or overlap sideways are joined, in drawing order. Other boxes pass.
 */
export function mergeTiles(parts: readonly PartBox[]): PartBox[] {
  const out: PartBox[] = [];
  for (const part of parts) {
    const key = hitKey(part.target);
    const last = out.at(-1);
    if (last && hitKey(last.target) === key && Math.abs(last.box.y - part.box.y) <= 1 && Math.abs(last.box.h - part.box.h) <= 1 && part.box.x <= last.box.x + last.box.w + 2 && part.box.x + part.box.w >= last.box.x - 2) {
      const x = Math.min(last.box.x, part.box.x);
      const right = Math.max(last.box.x + last.box.w, part.box.x + part.box.w);
      last.box = { x, y: last.box.y, w: right - x, h: last.box.h };
      continue;
    }
    out.push({ target: part.target, box: { ...part.box } });
  }
  return out;
}

/** A picture slot this big or smaller holds a character or a thing; a wider one is a backdrop, a strip, a place. */
export const CHARACTER_PX = 256;

/**
 * The part that wears lime: the thing the player is (the manifest's first character-sized image slot: the runner,
 * the hero, the puck, the quiz's host; failing that its first image slot), or, in a text template once the game
 * shows a question or a scene, that item (what the player reads now). The open sheet's part wins over both (the
 * selected thing).
 */
export function heroKey(manifest: TemplateManifest, shown: ReadonlySet<string>, open: string | null): string | null {
  if (open) return open;
  if (manifest.content) {
    const item = [...shown].find((key) => key.startsWith('question:') || key.startsWith('scene:'));
    if (item) return item;
  }
  const images = manifest.assetSlots.filter((slot) => slot.kind === 'image');
  const character = images.find((slot) => !slot.size || (slot.size.w <= CHARACTER_PX && slot.size.h <= CHARACTER_PX)) ?? images[0];
  return character ? hitKey({ kind: 'slot', id: character.id }) : null;
}

const firstWords = (text: string, max = 22): string => {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1).trimEnd()}…`;
};

/** "dusk or night", "crates, long rows or towers": the other choices, lowercased, in the manifest's order. */
export function listOthers(labels: readonly string[]): string {
  const words = labels.map((label) => label.toLowerCase());
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;
}

export interface CalloutContext {
  manifest: TemplateManifest;
  draft: Game;
  library: Library | null;
  /** The creator's own picture in a slot, by its name ("Your drawing", "Your picture"), or null for a library look. */
  ownName: (slot: string) => string | null;
  /** The lime part: it reads "Your runner" and its hint offers the pencil. */
  hero: string | null;
}

/** The words on a callout: what the part is and what it holds now, then what a tap does. */
export function calloutWords(part: EditorPart, ctx: CalloutContext): CalloutWords {
  const { manifest, draft } = ctx;
  const hero = ctx.hero === part.key;
  if (part.kind === 'slot') {
    const slot = manifest.assetSlots.find((s) => s.id === part.id);
    const chosen = draft.assets[part.id];
    let value = 'None';
    if (chosen !== undefined) {
      const own = ctx.ownName(part.id);
      const entry = slotLooks(ctx.library, manifest.id, part.id).find((look) => look.url === chosen);
      value = own ?? (entry ? lookLabel(ctx.library, entry.look) : lookFromPath(chosen));
    }
    const name = hero ? `Your ${part.label.toLowerCase()}` : part.label;
    const hint = hero ? 'tap to change or draw it' : slot?.optional ? 'tap for another, or none' : 'tap for another look';
    return { label: `${name}: ${value}`, hint };
  }
  if (part.kind === 'part') {
    const param = manifest.params.find((p) => p.id === part.param);
    if (param?.type === 'choice') {
      const value = paramValue(param, draft);
      const chosen = param.choices.find((choice) => choice.id === value);
      const others = listOthers(param.choices.filter((choice) => choice.id !== value).map((choice) => choice.label));
      // Two or three short words fit on one line; a longer list would wrap the sticker: say less.
      return { label: `${part.label}: ${chosen?.label ?? String(value)}`, hint: !others ? 'tap to change it' : others.length <= 22 ? `tap for ${others}` : 'tap for another one' };
    }
    return { label: part.label, hint: 'tap to change it' };
  }
  if (part.kind === 'text') {
    const slot = manifest.textSlots.find((t) => t.id === part.id);
    const words = draft.texts[part.id] ?? slot?.default ?? draft.title;
    return { label: `${part.label}: ${firstWords(words) || 'nothing yet'}`, hint: 'tap to change the words' };
  }
  if (part.kind === 'question') {
    const content = draft.content?.kind === 'quiz' ? draft.content : null;
    const words = firstWords(content?.questions[part.index]?.text ?? '');
    return { label: `${part.label}: ${words || 'not written yet'}`, hint: 'tap to change the words' };
  }
  const content = draft.content?.kind === 'story' ? draft.content : null;
  const words = firstWords(content?.scenes[part.index]?.text ?? '');
  return { label: `${part.label}: ${words || 'not written yet'}`, hint: 'tap to change the words' };
}

/** "/library/runner/runner/ice.svg" → "Ice": a look the library manifest does not name (a damaged draft). */
function lookFromPath(path: string): string {
  const name = path.split('/').at(-1)?.replace(/\.[a-z0-9]+$/i, '') ?? '';
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Picked';
}

/** How big a callout renders, estimated from its words (the CSS caps the width; a long hint wraps). */
export function calloutSize(words: CalloutWords): Size {
  const want = Math.max(words.label.length * LABEL_PX, words.hint.length * HINT_PX) + 2 * PAD_X;
  const w = Math.min(CALLOUT_MAX_W, Math.max(72, Math.ceil(want)));
  const hintLines = Math.max(1, Math.ceil((words.hint.length * HINT_PX) / (w - 2 * PAD_X)));
  const labelLines = Math.max(1, Math.ceil((words.label.length * LABEL_PX) / (w - 2 * PAD_X)));
  return { w, h: PAD_Y + labelLines * LABEL_LINE + hintLines * HINT_LINE };
}

/* The estimate of a sticker's size is a few pixels short of the rendered one: two are "apart" only with a margin between them. */
const APART = 4;
/* How far from its wanted spot a sticker may be moved to find room (CSS pixels); the search steps this far each try. */
const REACH = 132;
const STEP = 12;
const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w + APART && a.x + a.w + APART > b.x && a.y < b.y + b.h + APART && a.y + a.h + APART > b.y;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export interface ToPlace {
  key: string;
  box: HitBox;
  size: Size;
  /** The lime one is placed first, so it gets its spot and the others make way. */
  first?: boolean;
}

/**
 * Where each callout goes on the stage. A scene-sized box (the sky, a backdrop) takes the top-left corner under the
 * pill; a strip along the bottom edge (the ground) is labelled on the strip itself, at its right end, when it is
 * tall enough (else from above); the lime thing (`first`: the hero, who jumps) is called out from beside it, to its
 * right, so a jump never lands under the label (above it when there is no room); any other thing is called out from
 * above its middle, or from below when the top is taken. Then each callout, the lime one first and the rest in
 * reading order, is moved until it overlaps nothing (the rail, the mode chips, `reserved`; the callouts placed
 * before it): sideways first (it keeps standing by its thing, the tail follows), then down, then up, then the nearest
 * free spot within `REACH`. One with no free spot in reach is left out this frame (the thing still answers a finger, and
 * the Parts row lists it): better a missing label than two on top of each other.
 */
export function placeCallouts(items: readonly ToPlace[], stage: Size, reserved: readonly Rect[], topClear: number): Placed[] {
  const placed: Placed[] = [];
  const taken: Rect[] = [...reserved];
  const sorted = [...items].sort((a, b) => Number(b.first ?? false) - Number(a.first ?? false) || a.box.y - b.box.y || a.box.x - b.box.x);
  const fits = (rect: Rect) => rect.x >= EDGE && rect.x + rect.w <= stage.w - EDGE && rect.y >= topClear && rect.y + rect.h <= stage.h - EDGE && !taken.some((other) => overlaps(rect, other));
  for (const item of sorted) {
    const { box, size } = item;
    const maxX = Math.max(EDGE, stage.w - size.w - EDGE);
    const maxY = Math.max(topClear, stage.h - size.h - EDGE);
    const middle = box.x + box.w / 2;
    let side: Placed['side'] = 'above';
    let x: number;
    let y: number;
    const scene = box.w * box.h > SCENE_SHARE * stage.w * stage.h;
    const besideFits = item.first && !scene && box.x + box.w + GAP + size.w <= stage.w - EDGE && !taken.some((other) => overlaps({ x: box.x + box.w + GAP, y: box.y - size.h + 12, w: size.w, h: size.h }, other));
    if (scene) {
      side = 'inside';
      x = EDGE + 4;
      y = topClear;
    } else if (besideFits) {
      side = 'beside';
      x = box.x + box.w + GAP;
      y = box.y - size.h + 12;
    } else if (box.y + box.h >= stage.h - 4 && box.y > stage.h * 0.5 && box.w > stage.w * 0.8) {
      if (box.h >= size.h + 2 * GAP) {
        side = 'inside';
        x = maxX;
        y = box.y + GAP;
      } else {
        x = maxX;
        y = box.y - size.h - GAP;
      }
    } else {
      x = clamp(middle - size.w / 2, EDGE, maxX);
      y = box.y - size.h - GAP;
      if (y < topClear) {
        side = 'below';
        y = box.y + box.h + GAP;
      }
    }
    y = clamp(y, topClear, maxY);
    let rect: Rect = { x, y, w: size.w, h: size.h };
    const hit = taken.find((other) => overlaps(rect, other));
    if (hit) {
      const tries: Rect[] = [
        { ...rect, x: hit.x - size.w - GAP },
        { ...rect, x: hit.x + hit.w + GAP },
        { ...rect, y: hit.y + hit.h + GAP },
        { ...rect, y: hit.y - size.h - GAP },
      ];
      const free = tries.find(fits) ?? nearestFree(rect, fits);
      if (!free) continue;
      rect = free;
    }
    if (side === 'beside' && rect.x < box.x + box.w) side = 'above';
    if (side !== 'inside' && side !== 'beside') side = rect.y + rect.h <= box.y + 1 ? 'above' : 'below';
    const tail = side === 'beside' ? clamp(box.y + Math.min(box.h / 2, 24) - rect.y, 14, size.h - 14) : clamp(middle - rect.x, 14, size.w - 14);
    taken.push(rect);
    placed.push({ key: item.key, x: Math.round(rect.x), y: Math.round(rect.y), w: size.w, h: size.h, side, tail: Math.round(tail) });
  }
  return placed;
}

/**
 * The rail's "Shuffle the look": every library picture slot takes another of its looks and every scene part (the
 * sky, the table) another of its choices, all in ONE change (one undo step). A slot holding the creator's own
 * picture or drawing (`keep`) stays theirs; sounds, moves and rules are not the look. Null when nothing can change.
 */
export function shuffleLook(manifest: TemplateManifest, draft: Game, library: Library | null, random: () => number, keep: (slot: string) => boolean): Game | null {
  const assets = { ...draft.assets };
  const params = { ...draft.params };
  let changed = false;
  const pickOther = <T,>(options: readonly T[], current: T | undefined): T | undefined => {
    const others = options.filter((option) => option !== current);
    if (!others.length) return undefined;
    return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
  };
  for (const slot of manifest.assetSlots) {
    if (slot.kind !== 'image' || keep(slot.id)) continue;
    const urls = slotLooks(library, manifest.id, slot.id).map((look) => look.url);
    const next = pickOther(urls, assets[slot.id]);
    if (next === undefined) continue;
    assets[slot.id] = next;
    changed = true;
  }
  for (const part of manifest.parts ?? []) {
    const param = manifest.params.find((p) => p.id === part.param);
    if (param?.type !== 'choice') continue;
    const next = pickOther(
      param.choices.map((choice) => choice.id),
      paramValue(param, draft) as string | undefined,
    );
    if (next === undefined) continue;
    params[param.id] = next;
    changed = true;
  }
  return changed ? { ...draft, assets, params } : null;
}

/** The free spot nearest to `want` within REACH (a grid of STEP), or null when there is none: the sticker is left out. */
function nearestFree(want: Rect, fits: (rect: Rect) => boolean): Rect | null {
  let best: { rect: Rect; d: number } | null = null;
  for (let dy = -REACH; dy <= REACH; dy += STEP) {
    for (let dx = -REACH; dx <= REACH; dx += STEP) {
      const d = dx * dx + dy * dy;
      if (best && d >= best.d) continue;
      const rect = { ...want, x: want.x + dx, y: want.y + dy };
      if (fits(rect)) best = { rect, d };
    }
  }
  return best?.rect ?? null;
}

/** The same boxes, or not (so the editor renders only when the frame moved something). */
export function sameBoxes(a: ReadonlyMap<string, HitBox>, b: ReadonlyMap<string, HitBox>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, box] of a) {
    const other = b.get(key);
    if (!other || Math.round(other.x) !== Math.round(box.x) || Math.round(other.y) !== Math.round(box.y) || Math.round(other.w) !== Math.round(box.w) || Math.round(other.h) !== Math.round(box.h)) return false;
  }
  return true;
}
