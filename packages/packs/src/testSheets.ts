import type { RgbaImage } from '@sap/deck/art';
import { blank } from './pixels';

/**
 * Synthetic sheets for the tests of the sheet pipeline (v2.0 step 8): a 4 by 4 grid of flat, outlined sprites on a
 * flat key colour or on see-through, with the anti-aliased edge a model draws (each edge pixel a blend of the art
 * and the background by its coverage). Test-only; nothing ships.
 */
export type Rgb = [number, number, number];
export const INK: Rgb = [20, 20, 19];

/** A sheet of `size` by `size`, all background: the key colour, or see-through with `alpha` false. */
export function sheetOf(size: number, background: Rgb | null): RgbaImage {
  const image = blank(size, size);
  if (background) for (let i = 0; i < size * size; i += 1) image.rgba.set([...background, 255], i * 4);
  return image;
}

/** Blends `rgb` at `coverage` (0 to 1) over pixel (x, y): over the key colour by mixing, over see-through by alpha. */
function blend(image: RgbaImage, x: number, y: number, rgb: Rgb, coverage: number): void {
  if (coverage <= 0 || x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * 4;
  const a = (image.rgba[i + 3] ?? 0) / 255;
  const c = Math.min(1, coverage);
  const out = c + a * (1 - c);
  for (let k = 0; k < 3; k += 1) image.rgba[i + k] = Math.round(((rgb[k] ?? 0) * c + (image.rgba[i + k] ?? 0) * a * (1 - c)) / (out || 1));
  image.rgba[i + 3] = Math.round(out * 255);
}

/** An outlined disc: ink from `r` in by `outline`, then the fill; anti-aliased by its distance to each edge. */
export function disc(image: RgbaImage, cx: number, cy: number, r: number, fill: Rgb, outline: number): void {
  for (let y = Math.floor(cy - r - 2); y <= Math.ceil(cy + r + 2); y += 1) {
    for (let x = Math.floor(cx - r - 2); x <= Math.ceil(cx + r + 2); x += 1) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      blend(image, x, y, INK, r + 0.5 - d);
      if (d < r - outline + 0.5) blend(image, x, y, fill, Math.min(1, r - outline + 0.5 - d));
    }
  }
}

/** An outlined axis-aligned box (a tile), with hard inside edges and a one-pixel blended rim. */
export function box(image: RgbaImage, x0: number, y0: number, w: number, h: number, fill: Rgb, outline: number): void {
  for (let y = y0 - 1; y <= y0 + h; y += 1) {
    for (let x = x0 - 1; x <= x0 + w; x += 1) {
      const rim = x < x0 || y < y0 || x >= x0 + w || y >= y0 + h;
      if (rim) {
        blend(image, x, y, INK, 0.5);
        continue;
      }
      const inside = x >= x0 + outline && y >= y0 + outline && x < x0 + w - outline && y < y0 + h - outline;
      blend(image, x, y, inside ? fill : INK, 1);
    }
  }
}

/** A filled triangle standing on its base (scenery), outlined by `outline`. */
export function peak(image: RgbaImage, cx: number, base: number, w: number, h: number, fill: Rgb, outline: number): void {
  for (let y = base - h - 1; y <= base + 1; y += 1) {
    for (let x = Math.floor(cx - w / 2) - 1; x <= Math.ceil(cx + w / 2) + 1; x += 1) {
      const t = (base - (y + 0.5)) / h;
      const half = (w / 2) * (1 - t);
      const d = Math.min(half - Math.abs(x + 0.5 - cx), base - (y + 0.5));
      if (t < 0 || t > 1) continue;
      blend(image, x, y, INK, d + 0.5);
      if (d > outline) blend(image, x, y, fill, Math.min(1, d - outline));
    }
  }
}

/** A pixel's RGBA. */
export const px = (image: RgbaImage, x: number, y: number): number[] => Array.from(image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
