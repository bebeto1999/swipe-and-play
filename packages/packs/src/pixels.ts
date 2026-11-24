import { ALPHA_CLEAR, ALPHA_SOLID, type RgbaImage } from '@sap/deck/art';

/**
 * Pixel work on a rendered frame (v2.0 step 7). The library's SVGs come out of the headless shell with anti-aliased
 * edges, translucent overlays blended into opaque colours, and a few translucent AURAS over the clear background (the
 * quiz hosts' discs, the tap-timing targets' rings). The art spec wants hard alpha and a palette, so a frame is
 * hardened (every see-through pixel off the one-pixel rim goes), its flat colours are counted for the pack's palette,
 * and every opaque pixel is snapped to the nearest palette colour.
 */

/** A copy of the image with hard alpha: pixels are opaque, clear, or on the anti-aliased rim next to an opaque pixel. */
export function hardenAlpha(image: RgbaImage): RgbaImage {
  const { width: w, height: h } = image;
  const src = image.rgba;
  const out = new Uint8ClampedArray(src);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && (src[(y * w + x) * 4 + 3] ?? 0) >= ALPHA_SOLID;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const a = src[i + 3] ?? 0;
      if (a >= ALPHA_SOLID) {
        out[i + 3] = 255;
        continue;
      }
      let keep = false;
      if (a > ALPHA_CLEAR) {
        for (let dy = -1; dy <= 1 && !keep; dy += 1) for (let dx = -1; dx <= 1 && !keep; dx += 1) if ((dx || dy) && solid(x + dx, y + dy)) keep = true;
      }
      if (!keep) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
      }
    }
  }
  return { width: w, height: h, rgba: out };
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
export const parseHex = (text: string): number => Number.parseInt(text.slice(1), 16);

/** The flat colours of a frame (3 by 3 patches of one opaque colour, as the checker counts them) and how many pixels each covers. */
export function flatColours(image: RgbaImage, into: Map<number, number> = new Map()): Map<number, number> {
  const { width: w, height: h, rgba } = image;
  const colour = (i: number) => ((rgba[i * 4] ?? 0) << 16) | ((rgba[i * 4 + 1] ?? 0) << 8) | (rgba[i * 4 + 2] ?? 0);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if ((rgba[i * 4 + 3] ?? 0) < ALPHA_SOLID) continue;
      const c = colour(i);
      let flat = true;
      for (let dy = -1; dy <= 1 && flat; dy += 1) for (let dx = -1; dx <= 1 && flat; dx += 1) if ((rgba[((y + dy) * w + x + dx) * 4 + 3] ?? 0) < ALPHA_SOLID || colour((y + dy) * w + x + dx) !== c) flat = false;
      if (flat) into.set(c, (into.get(c) ?? 0) + 1);
    }
  }
  return into;
}

/**
 * The pack's palette: the look's own colours first, then the most-covering other flat colours of its frames (the
 * blends its translucent overlays make) until `max`. Lower-case `#rrggbb`, no colour twice.
 */
export function paletteFor(own: ReadonlyArray<string>, counts: ReadonlyMap<number, number>, max = 32): string[] {
  const palette: number[] = [];
  for (const c of own) {
    const n = parseHex(c.toLowerCase());
    if (!palette.includes(n)) palette.push(n);
  }
  const rest = [...counts.entries()].filter(([c]) => !palette.includes(c)).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (const [c] of rest) {
    if (palette.length >= max) break;
    palette.push(c);
  }
  return palette.map(hex);
}

/** A copy with every opaque pixel snapped to the nearest palette colour (plain RGB distance); the rim and the clear pixels stay. */
export function quantize(image: RgbaImage, palette: ReadonlyArray<string>): RgbaImage {
  const colours = palette.map(parseHex).map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const);
  const out = new Uint8ClampedArray(image.rgba);
  const cache = new Map<number, number>();
  for (let i = 0; i < out.length; i += 4) {
    if ((out[i + 3] ?? 0) < ALPHA_SOLID) continue;
    const key = ((out[i] ?? 0) << 16) | ((out[i + 1] ?? 0) << 8) | (out[i + 2] ?? 0);
    let best = cache.get(key);
    if (best === undefined) {
      let bestD = Number.POSITIVE_INFINITY;
      best = 0;
      colours.forEach(([r, g, b], k) => {
        const d = (r - (out[i] ?? 0)) ** 2 + (g - (out[i + 1] ?? 0)) ** 2 + (b - (out[i + 2] ?? 0)) ** 2;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      });
      cache.set(key, best);
    }
    const [r, g, b] = colours[best] ?? [0, 0, 0];
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  return { width: image.width, height: image.height, rgba: out };
}

/** The first row with any art (alpha over the clear threshold), one row of margin above it; the height when the image is clear. */
export function firstArtRow(image: RgbaImage): number {
  const { width: w, height: h, rgba } = image;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if ((rgba[(y * w + x) * 4 + 3] ?? 0) > ALPHA_CLEAR) return Math.max(0, y - 1);
  return h;
}

/** A blank see-through image. */
export const blank = (width: number, height: number): RgbaImage => ({ width, height, rgba: new Uint8ClampedArray(width * height * 4) });

/** Copies `frame` into `atlas` at (x, y). */
export function blit(atlas: RgbaImage, frame: RgbaImage, x: number, y: number): void {
  for (let row = 0; row < frame.height; row += 1) {
    const from = row * frame.width * 4;
    atlas.rgba.set(frame.rgba.subarray(from, from + frame.width * 4), ((y + row) * atlas.width + x) * 4);
  }
}
