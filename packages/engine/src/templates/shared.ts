import { rng } from '@sap/templates';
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
export function titleCard(ctx: TemplateContext, title: string, t: number, preview: boolean): void {
  const until = TITLE_CARD_SECONDS;
  if (t > until || ctx.intro?.() === false) return;
  const { w, h } = ctx.size();
  const u = scale(ctx);
  const alpha = clamp((until - t) / 0.6, 0, 1);
  ctx.g.save();
  ctx.g.globalAlpha = alpha;
  rect(ctx, w * 0.1, h * 0.84 - 26 * u, w * 0.8, 52 * u, 'rgba(16,20,24,0.72)', 14 * u);
  text(ctx, title, w / 2, h * 0.84 - 4 * u, 20 * u, INK, 'center', 900);
  text(ctx, preview ? 'preview' : 'go!', w / 2, h * 0.84 + 16 * u, 12 * u, 'rgba(244,241,234,0.7)', 'center', 600);
  ctx.g.restore();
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
