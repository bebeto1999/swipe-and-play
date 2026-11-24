import { rng } from '@sap/templates';
import type { HitBox, HitTarget } from '../bridge';
import type { TemplateContext } from '../template';

/**
 * What the three first-party templates share: level pacing read from the game JSON, image slots
 * that fill in as they load (a stand-in is drawn until then, or for ever when the slot is empty),
 * a seeded random source so a game plays the same way twice, and a few canvas helpers. Every
 * size is in CSS pixels on a phone-sized canvas; `scale(ctx)` keeps a 360 px wide design readable
 * on wider screens.
 */
export const INK = '#f4f1ea';
export const NIGHT = '#101418';
export const RED = '#ff5a5a';

export interface LevelInfo {
  index: number;
  pattern: string;
  /** Seconds the level lasts: the pattern's own length divided by the level's speed. */
  seconds: number;
  /** The level's speed multiplier (1 is the pattern's own pace). */
  speed: number;
  /** The level's seed, or its index when the game gives none. */
  seed: number;
}

/** The level at `index`, with the pattern's pace applied; falls back to the first pattern. */
export function levelInfo(ctx: TemplateContext, index: number): LevelInfo {
  const level = ctx.game.levels[index];
  const pattern = ctx.manifest.levelPatterns.find((p) => p.id === level?.pattern) ?? ctx.manifest.levelPatterns[0];
  const speed = level?.speed ?? 1;
  return {
    index,
    pattern: pattern?.id ?? '',
    seconds: (pattern?.seconds ?? 20) / speed,
    speed,
    seed: level?.seed ?? index + 1,
  };
}

/** A seeded random source for one level: the same level plays the same way every time. */
export function levelRandom(level: LevelInfo, salt = 0): () => number {
  return rng((level.seed * 7919 + level.index * 104729 + salt) >>> 0);
}

export type Slots<K extends string> = Record<K, HTMLImageElement | null>;

/** Starts loading the given image slots; each entry flips from null to the picture when it lands. */
export function loadSlots<K extends string>(ctx: TemplateContext, ids: ReadonlyArray<K>): Slots<K> {
  const slots = Object.fromEntries(ids.map((id) => [id, null])) as Slots<K>;
  for (const id of ids) {
    void ctx.assets.image(id).then(
      (img) => {
        slots[id] = img;
      },
      () => undefined,
    );
  }
  return slots;
}

export const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** 1 on a 360 px wide phone canvas, larger on tablets, never below 0.8. */
export function scale(ctx: TemplateContext): number {
  const { w, h } = ctx.size();
  return clamp(Math.min(w, h) / 360, 0.8, 1.8);
}

/** Mixes a hex colour towards white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1] ?? '000000', 16);
  const parts = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const target = amount > 0 ? 255 : 0;
    return Math.round(lerp(c, target, Math.abs(clamp(amount, -1, 1))));
  });
  return `#${parts.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function clear(ctx: TemplateContext, color: string): { w: number; h: number } {
  const { w, h } = ctx.size();
  ctx.g.fillStyle = color;
  ctx.g.fillRect(0, 0, w, h);
  return { w, h };
}

/** A backdrop picture covering the canvas, or a flat colour when the slot is empty. */
export function backdrop(ctx: TemplateContext, img: HTMLImageElement | null, color: string): { w: number; h: number } {
  const { w, h } = clear(ctx, color);
  if (img && img.width > 0 && img.height > 0) {
    const k = Math.max(w / img.width, h / img.height);
    const dw = img.width * k;
    const dh = img.height * k;
    ctx.g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
  return { w, h };
}

/**
 * A vertical gradient fill from `top` to `bottom`; falls back to the bottom colour where the
 * context has no gradients (the unit tests' stubbed canvas).
 */
export function gradientRect(ctx: TemplateContext, x: number, y: number, w: number, h: number, top: string, bottom: string): void {
  const grad = ctx.g.createLinearGradient(x, y, x, y + h) as CanvasGradient | undefined;
  if (grad && typeof grad.addColorStop === 'function') {
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.g.fillStyle = grad;
  } else ctx.g.fillStyle = bottom;
  ctx.g.fillRect(x, y, w, h);
}

export function text(
  ctx: TemplateContext,
  value: string,
  x: number,
  y: number,
  px: number,
  color: string = INK,
  align: CanvasTextAlign = 'center',
  weight = 800,
): void {
  if (!value) return;
  ctx.g.fillStyle = color;
  ctx.g.font = `${weight} ${Math.round(px)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.g.textAlign = align;
  ctx.g.textBaseline = 'middle';
  ctx.g.fillText(value, x, y);
}

export function disc(ctx: TemplateContext, x: number, y: number, r: number, color: string): void {
  ctx.g.fillStyle = color;
  ctx.g.beginPath();
  ctx.g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.g.fill();
}

export function ring(ctx: TemplateContext, x: number, y: number, r: number, color: string, width = 4): void {
  ctx.g.strokeStyle = color;
  ctx.g.lineWidth = width;
  ctx.g.beginPath();
  ctx.g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.g.stroke();
}

export function rect(ctx: TemplateContext, x: number, y: number, w: number, h: number, color: string, radius = 0): void {
  ctx.g.fillStyle = color;
  if (radius <= 0) {
    ctx.g.fillRect(x, y, w, h);
    return;
  }
  const r = Math.min(radius, w / 2, h / 2);
  ctx.g.beginPath();
  ctx.g.moveTo(x + r, y);
  ctx.g.arcTo(x + w, y, x + w, y + h, r);
  ctx.g.arcTo(x + w, y + h, x, y + h, r);
  ctx.g.arcTo(x, y + h, x, y, r);
  ctx.g.arcTo(x, y, x + w, y, r);
  ctx.g.closePath();
  ctx.g.fill();
}

/**
 * Draws a slot picture fitted inside a `w` by `h` box centred on (x, y), or runs `fallback` to
 * draw the stand-in when the slot is empty or still loading.
 */
export function sprite(
  ctx: TemplateContext,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  fallback: () => void,
  flipX = false,
): void {
  if (!img || !(img.width > 0) || !(img.height > 0)) {
    fallback();
    return;
  }
  const k = Math.min(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  if (flipX) {
    ctx.g.save();
    ctx.g.translate(x, y);
    ctx.g.scale(-1, 1);
    ctx.g.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.g.restore();
  } else {
    ctx.g.drawImage(img, x - dw / 2, y - dh / 2, dw, dh);
  }
}

export interface HudState {
  score: number;
  lives?: number;
  maxLives?: number;
  /** A line under the score, such as a streak multiplier or shots left. */
  note?: string;
  accent?: string;
}

/** Score top centre, lives as pips top left, an optional note under the score. */
export function hud(ctx: TemplateContext, state: HudState): void {
  const { w } = ctx.size();
  const u = scale(ctx);
  const accent = state.accent ?? '#ff4fa3';
  ctx.g.save();
  ctx.g.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.g.shadowBlur = 8 * u;
  text(ctx, String(state.score), w / 2, 44 * u, 40 * u, INK, 'center', 900);
  ctx.g.restore();
  if (state.note) text(ctx, state.note, w / 2, 76 * u, 15 * u, accent, 'center', 700);
  if (state.lives !== undefined) {
    const total = Math.max(state.maxLives ?? state.lives, state.lives);
    for (let i = 0; i < total; i += 1) {
      const alive = i < state.lives;
      const x = 22 * u + i * 22 * u;
      const y = 26 * u;
      if (alive) disc(ctx, x, y, 7 * u, accent);
      else ring(ctx, x, y, 6 * u, 'rgba(244,241,234,0.4)', 2 * u);
    }
  }
}

/**
 * How long a run opens on the title card (step 22): the Player announces it as `sap:event intro`
 * so a host (the clip recorder) knows those seconds are not gameplay.
 */
export const TITLE_CARD_SECONDS = 2.6;

/**
 * The game's title in the first seconds of a round (and the mode, so a preview reads as one). Not on a
 * preview's silent loop (`ctx.intro()` false, step 22): the title showed when the preview started.
 */
export function titleCard(ctx: TemplateContext, title: string, t: number, preview: boolean): HitBox | null {
  const until = TITLE_CARD_SECONDS;
  if (t > until || ctx.intro?.() === false) return null;
  const { w, h } = ctx.size();
  const u = scale(ctx);
  const alpha = clamp((until - t) / 0.6, 0, 1);
  ctx.g.save();
  ctx.g.globalAlpha = alpha;
  rect(ctx, w * 0.1, h * 0.84 - 26 * u, w * 0.8, 52 * u, 'rgba(16,20,24,0.72)', 14 * u);
  text(ctx, title, w / 2, h * 0.84 - 4 * u, 20 * u, INK, 'center', 900);
  text(ctx, preview ? 'preview' : 'go!', w / 2, h * 0.84 + 16 * u, 12 * u, 'rgba(244,241,234,0.7)', 'center', 600);
  ctx.g.restore();
  // v1.2 step 5: where the card was drawn (the editor's tap to edit opens the title there).
  return { x: w * 0.1, y: h * 0.84 - 26 * u, w: w * 0.8, h: 52 * u };
}

/**
 * v1.2 step 5 (`credit0`), the editor's tap to edit: what a template drew where on its last frame, in the
 * manifest's words (`HitTarget`). A template clears it at the start of each frame it draws and adds each part as
 * it draws it, so a later part lies over an earlier one (`at` looks from the top); `TemplateInstance.hitTest`
 * reads it. Plain bookkeeping beside the drawing: no canvas call, no effect on the run (golden.test).
 */
export interface HitMap {
  clear(): void;
  add(target: HitTarget, x: number, y: number, w: number, h: number): void;
  at(x: number, y: number): { target: HitTarget; box: HitBox } | null;
  /** v2.0 step 2: every recorded part with a copy of its box, bottom to top (the editor's callouts, `sap:parts`). */
  all(): Array<{ target: HitTarget; box: HitBox }>;
}

/** A small part is hit within this many CSS pixels of its middle, whatever its drawn size (a coin is 24 px). */
export const HIT_MIN = 32;

export function hitMap(manifest?: TemplateContext['manifest']): HitMap {
  const parts: Array<{ target: HitTarget; box: HitBox }> = [];
  // Only what the manifest names: an image slot, a scene part, a text slot (content items are the game's own).
  const named = (target: HitTarget): boolean => {
    if (!manifest) return true;
    if (target.kind === 'slot') return manifest.assetSlots.some((slot) => slot.id === target.id && slot.kind === 'image');
    if (target.kind === 'part') return (manifest.parts ?? []).some((part) => part.id === target.id);
    if (target.kind === 'text') return manifest.textSlots.some((slot) => slot.id === target.id);
    return manifest.content !== undefined;
  };
  return {
    clear: () => {
      parts.length = 0;
    },
    add: (target, x, y, w, h) => {
      if (named(target) && Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0) parts.push({ target, box: { x, y, w, h } });
    },
    at: (x, y) => {
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const part = parts[i];
        if (!part) continue;
        const { box } = part;
        const padX = Math.max(0, (HIT_MIN - box.w) / 2);
        const padY = Math.max(0, (HIT_MIN - box.h) / 2);
        if (x >= box.x - padX && x <= box.x + box.w + padX && y >= box.y - padY && y <= box.y + box.h + padY) return { target: part.target, box: { ...box } };
      }
      return null;
    },
    all: () => parts.map((part) => ({ target: part.target, box: { ...part.box } })),
  };
}

/** The canvas's own box: a hit outside it answers nothing. */
export function inCanvas(ctx: TemplateContext, x: number, y: number): boolean {
  const { w, h } = ctx.size();
  return x >= 0 && y >= 0 && x <= w && y <= h;
}

/** A short line in the middle of the screen (level up, cheer, game over). */
export function toast(ctx: TemplateContext, value: string, y: number, px: number, color: string, alpha = 1): void {
  if (!value || alpha <= 0) return;
  const { w } = ctx.size();
  ctx.g.save();
  ctx.g.globalAlpha = clamp(alpha, 0, 1);
  ctx.g.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.g.shadowBlur = 10;
  text(ctx, value, w / 2, y, px, color, 'center', 900);
  ctx.g.restore();
}

/** Keeps a timer-like value ticking down to 0. */
export const decay = (value: number, dt: number) => Math.max(0, value - dt);

// ---- Text for the text templates (v1.2 step 2: quiz, story) ----------------------------------------

/** The font the text templates write with (`family` defaults to the system UI face). */
export function fontOf(px: number, weight = 700, family = "system-ui, -apple-system, 'Segoe UI', sans-serif"): string {
  return `${weight} ${Math.round(px)}px ${family}`;
}

/** A string's width at the context's current font; an estimate (0.56 em a character) where the canvas cannot measure (tests). */
export function measure(ctx: TemplateContext, value: string, px: number): number {
  const width = (ctx.g.measureText?.(value) as TextMetrics | undefined)?.width;
  return typeof width === 'number' && Number.isFinite(width) ? width : value.length * px * 0.56;
}

/**
 * `value` word-wrapped to `maxWidth` at `px` (a word wider than a line is cut where it must be). Sets the
 * context's font. Newlines in the text start new lines.
 */
export function wrapText(ctx: TemplateContext, value: string, maxWidth: number, px: number, weight = 700, family?: string): string[] {
  ctx.g.font = fontOf(px, weight, family);
  const lines: string[] = [];
  for (const paragraph of value.split(/\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(ctx, next, px) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      // A word longer than the line: cut it into pieces that fit.
      let rest = word;
      while (measure(ctx, rest, px) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(ctx, rest.slice(0, cut), px) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    if (line) lines.push(line);
  }
  return lines;
}

export interface FittedText {
  lines: string[];
  px: number;
  /** Line height in pixels. */
  lead: number;
}

/**
 * The largest size from `maxPx` down to `minPx` at which `value` wraps into at most `maxLines`; at the
 * smallest size, lines past the last are dropped and the last one ends in an ellipsis. Text sizes stay
 * capped and long text never spills out of its box.
 */
export function fitText(ctx: TemplateContext, value: string, maxWidth: number, maxLines: number, maxPx: number, minPx: number, weight = 700, family?: string): FittedText {
  let px = Math.max(minPx, maxPx);
  for (;;) {
    const lines = wrapText(ctx, value, maxWidth, px, weight, family);
    if (lines.length <= maxLines || px <= minPx) {
      if (lines.length > maxLines) {
        const kept = lines.slice(0, maxLines);
        let last = kept[maxLines - 1] ?? '';
        while (last.length > 1 && measure(ctx, `${last}…`, px) > maxWidth) last = last.slice(0, -1);
        kept[maxLines - 1] = `${last.trimEnd()}…`;
        return { lines: kept, px, lead: Math.round(px * 1.24) };
      }
      return { lines, px, lead: Math.round(px * 1.24) };
    }
    px = Math.max(minPx, px - 1);
  }
}

/** Draws fitted lines from `top` (the first line's top), left-aligned at `x` or centred on it. */
export function drawLines(ctx: TemplateContext, text: FittedText, x: number, top: number, color: string, align: CanvasTextAlign = 'center', weight = 700, family?: string): void {
  ctx.g.fillStyle = color;
  ctx.g.font = fontOf(text.px, weight, family);
  ctx.g.textAlign = align;
  ctx.g.textBaseline = 'middle';
  text.lines.forEach((line, i) => ctx.g.fillText(line, x, top + text.lead * (i + 0.5)));
}

/** A rounded rectangle's outline as the current path (fill or stroke it after). */
export function roundPath(ctx: TemplateContext, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.g.beginPath();
  ctx.g.moveTo(x + r, y);
  ctx.g.arcTo(x + w, y, x + w, y + h, r);
  ctx.g.arcTo(x + w, y + h, x, y + h, r);
  ctx.g.arcTo(x, y + h, x, y, r);
  ctx.g.arcTo(x, y, x + w, y, r);
  ctx.g.closePath();
}

/** The score sticker of the text templates: a lime tag tilted a few degrees at the top centre (the feed keeps its own tags in the top corners), popping when the score grows. */
export function scoreSticker(ctx: TemplateContext, score: number, pop: number, u: number): void {
  const { w } = ctx.size();
  const label = String(score);
  const px = 22 * u;
  ctx.g.font = fontOf(px, 900);
  const bw = Math.max(64 * u, measure(ctx, label, px) + 30 * u);
  const bh = 42 * u;
  const k = 1 + Math.max(0, pop) * 0.5;
  ctx.g.save();
  ctx.g.translate(w / 2, 26 * u + bh / 2);
  ctx.g.rotate(-0.07);
  ctx.g.scale(k, k);
  rect(ctx, -bw / 2 + 3 * u, -bh / 2 + 4 * u, bw, bh, 'rgba(16,20,24,0.55)', 12 * u);
  rect(ctx, -bw / 2 - 3 * u, -bh / 2 - 3 * u, bw + 6 * u, bh + 6 * u, '#ffffff', 14 * u);
  rect(ctx, -bw / 2, -bh / 2, bw, bh, '#b6f542', 11 * u);
  text(ctx, label, 0, 1 * u, px, '#101418', 'center', 900);
  ctx.g.restore();
}

/** A seeded order of `count` indexes (Fisher-Yates over `random`). */
export function shuffledIndexes(count: number, random: () => number): number[] {
  const out = Array.from({ length: count }, (_, i) => i);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/**
 * `fitText` with a memory (the text templates fit the same words every frame): the same words, box and sizes
 * give the same lines without measuring again. Forgets everything past `max` entries (a resize or many
 * edits), so it never grows without bound.
 */
export function fitTextCache(max = 160): typeof fitText {
  const memory = new Map<string, FittedText>();
  return (ctx, value, maxWidth, maxLines, maxPx, minPx, weight = 700, family) => {
    const key = `${Math.round(maxWidth)}|${maxLines}|${Math.round(maxPx * 10)}|${Math.round(minPx * 10)}|${weight}|${family ?? ''}|${value}`;
    const known = memory.get(key);
    if (known) return known;
    if (memory.size >= max) memory.clear();
    const fitted = fitText(ctx, value, maxWidth, maxLines, maxPx, minPx, weight, family);
    memory.set(key, fitted);
    return fitted;
  };
}

/**
 * `backdrop` drawn once into an offscreen bitmap per picture and canvas size, then copied every frame: a
 * library backdrop is an SVG, and painting a detailed vector over the whole canvas every frame costs a phone
 * more than the rest of a text template's frame (and delays its taps). Falls back to `backdrop` where no
 * offscreen canvas can be made.
 */
export function backdropCache(): (ctx: TemplateContext, img: HTMLImageElement | null, color: string) => { w: number; h: number } {
  let cached: { img: HTMLImageElement | null; color: string; pw: number; ph: number; canvas: HTMLCanvasElement } | null = null;
  return (ctx, img, color) => {
    const { w, h } = ctx.size();
    const pw = ctx.canvas.width || Math.round(w);
    const ph = ctx.canvas.height || Math.round(h);
    const ready = img !== null && img.width > 0 && img.height > 0;
    if (!ready || typeof document === 'undefined') return backdrop(ctx, img, color);
    if (!cached || cached.img !== img || cached.color !== color || cached.pw !== pw || cached.ph !== ph) {
      const canvas = cached?.canvas ?? document.createElement('canvas');
      canvas.width = pw;
      canvas.height = ph;
      const g = canvas.getContext('2d');
      if (!g) return backdrop(ctx, img, color);
      g.fillStyle = color;
      g.fillRect(0, 0, pw, ph);
      const k = Math.max(pw / img.width, ph / img.height);
      g.drawImage(img, (pw - img.width * k) / 2, (ph - img.height * k) / 2, img.width * k, img.height * k);
      cached = { img, color, pw, ph, canvas };
    }
    ctx.g.drawImage(cached.canvas, 0, 0, w, h);
    return { w, h };
  };
}
