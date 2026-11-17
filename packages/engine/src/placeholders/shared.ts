import type { TemplateContext } from '../template';

/**
 * Drawing helpers for the placeholder templates. These stand-ins (moving shapes and a score
 * counter) prove the runtime; the real games arrive with the first-party catalog (step 7).
 */
export const PALETTE = {
  night: '#101418',
  ink: '#f4f1ea',
  pink: '#ff4fa3',
  lime: '#b6f542',
  sky: '#43b0ff',
  sand: '#f7c873',
  red: '#ff5a5a',
} as const;

export function clear(ctx: TemplateContext, color: string): { w: number; h: number } {
  const { w, h } = ctx.size();
  ctx.g.fillStyle = color;
  ctx.g.fillRect(0, 0, w, h);
  return { w, h };
}

export function label(ctx: TemplateContext, text: string, x: number, y: number, px: number, color: string = PALETTE.ink, align: CanvasTextAlign = 'center'): void {
  ctx.g.fillStyle = color;
  ctx.g.font = `700 ${px}px system-ui, sans-serif`;
  ctx.g.textAlign = align;
  ctx.g.textBaseline = 'middle';
  ctx.g.fillText(text, x, y);
}

export function hud(ctx: TemplateContext, score: number, lives?: number): void {
  const { w } = ctx.size();
  label(ctx, String(score), w / 2, 48, 40);
  if (lives !== undefined) {
    for (let i = 0; i < lives; i += 1) {
      ctx.g.fillStyle = PALETTE.pink;
      ctx.g.beginPath();
      ctx.g.arc(24 + i * 22, 24, 7, 0, Math.PI * 2);
      ctx.g.fill();
    }
  }
}

export function disc(ctx: TemplateContext, x: number, y: number, r: number, color: string, stroke = false): void {
  ctx.g.beginPath();
  ctx.g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  if (stroke) {
    ctx.g.strokeStyle = color;
    ctx.g.lineWidth = 4;
    ctx.g.stroke();
  } else {
    ctx.g.fillStyle = color;
    ctx.g.fill();
  }
}

export function box(ctx: TemplateContext, x: number, y: number, w: number, h: number, color: string): void {
  ctx.g.fillStyle = color;
  ctx.g.fillRect(x, y, w, h);
}

/** Seconds a level lasts: the pattern's own length divided by the level's speed. */
export function levelSeconds(ctx: TemplateContext, index: number): number {
  const level = ctx.game.levels[index];
  const pattern = ctx.manifest.levelPatterns.find((p) => p.id === level?.pattern) ?? ctx.manifest.levelPatterns[0];
  return (pattern?.seconds ?? 20) / (level?.speed ?? 1);
}
