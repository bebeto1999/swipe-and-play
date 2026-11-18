import type { Palette } from '../looks';
import { circle, path, stroke } from '../svg';

/**
 * One drawing: the palette of its look, a seeded random source (the same picture every run) and a
 * namer for gradient ids, which embed the entry's id so pictures nested in one poster never clash.
 * Returns the SVG elements in paint order.
 */
export type Draw = (p: Palette, r: () => number, id: (name: string) => string) => string[];

/** Two eyes `2 * dx` apart with a shine in each. */
export function eyes(cx: number, cy: number, dx: number, r: number, ink: string, light: string): string[] {
  return [circle(cx - dx, cy, r, ink), circle(cx + dx, cy, r, ink), circle(cx - dx + r * 0.35, cy - r * 0.35, r * 0.35, light), circle(cx + dx + r * 0.35, cy - r * 0.35, r * 0.35, light)];
}

/** A smile `2 * w` wide under (cx, cy). */
export function smile(cx: number, cy: number, w: number, color: string, width: number): string {
  return path(`M${cx - w} ${cy} Q${cx} ${cy + w * 0.9} ${cx + w} ${cy}`, 'none', stroke(color, width));
}
