import { ALPHA_SOLID, SHEET_GRID, type RgbaImage } from '@sap/deck/art';
import { blank, blit, parseHex } from './pixels';

/**
 * A sheet in, frames out (v2.0 step 8, `e2pipe0`; the art spec's "How a sheet becomes an atlas"). A generated sheet
 * is a 4 by 4 grid of sprites on one flat key colour (`keyColourFor`). The steps, each a pure function on raw RGBA:
 *
 * 1. `measureKey`: the background as the sheet really has it (the median of its outer ring; a model never paints
 *    `#ff00ff` exactly), refused when it is not near the asked key.
 * 2. `keyMask`: a pixel is art when its largest channel difference from the key is at least `KEY_THRESHOLD`; hard,
 *    at the sheet's own resolution (the anti-aliased ring comes back from the downscale: "keyed at twice the size").
 * 3. `sheetCells`: the art's connected pieces, specks and drawn grid lines dropped, each piece given to the cell its
 *    centre falls in (a model's grid is never exactly on the quarters).
 * 4. `cutCell`: the cell's pieces trimmed to their box, the key's spill on the edge band replaced by the nearest
 *    inside colour (so the rim is not pink).
 * 5. `scaleArea`: area averaging down (premultiplied alpha), never up; `fitFrame` centres the art in its slot's
 *    square at a fill (a sprite's clear margin), `stretchFrame` fills a tile to its edges.
 *
 * Then the pack's palette (`extractPalette`, median cut over every frame), `hardenAlpha` and `quantize` (pixels.ts),
 * `despeckle`, and `checkFrame` with the palette, as step 7's builder does.
 */

/** The largest channel difference from the key at which a pixel is still background. */
export const KEY_THRESHOLD = 64;
/** How far (largest channel) the sheet's measured background may sit from the asked key. */
export const KEY_DRIFT_MAX = 72;
/** A piece smaller than this share of a cell is a speck, dropped. */
export const SPECK_SHARE = 0.0004;
/** How far into the art the key's spill is cleaned (pixels at the sheet's resolution). */
export const SPILL_BAND = 2;
/** A sprite's art fills this share of its frame's side (the art spec's 80 to 95 percent; a clear margin all round). */
export const SPRITE_FILL = 0.88;

export type Rgb = readonly [number, number, number];
export const rgbOf = (hex: string): Rgb => {
  const n = parseHex(hex);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const diff = (rgba: ArrayLike<number>, i: number, key: Rgb): number => Math.max(Math.abs((rgba[i] ?? 0) - key[0]), Math.abs((rgba[i + 1] ?? 0) - key[1]), Math.abs((rgba[i + 2] ?? 0) - key[2]));

/** At or above this alpha a pixel of a see-through sheet is art (the model's own anti-aliased rim is cut in half). */
export const ALPHA_KEY = 128;

/**
 * The sheet's background: the per-channel median of its outer ring (8 pixels deep). A sheet whose ring is mostly
 * see-through (the provider returned it with alpha, as `gpt_image_2_6` did for every sheet of step 8 although the
 * prompt names the key colour) is keyed by its alpha instead (`alpha: true`).
 */
export function measureKey(image: RgbaImage, asked: string): { key: Rgb; drift: number; alpha: boolean } {
  const { width: w, height: h, rgba } = image;
  const depth = Math.max(1, Math.min(8, Math.floor(Math.min(w, h) / 16)));
  const chans: number[][] = [[], [], []];
  let ring = 0;
  let clear = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x >= depth && y >= depth && x < w - depth && y < h - depth) continue;
      const i = (y * w + x) * 4;
      ring += 1;
      if ((rgba[i + 3] ?? 0) < ALPHA_KEY) clear += 1;
      if ((rgba[i + 3] ?? 0) < ALPHA_SOLID) continue;
      for (let c = 0; c < 3; c += 1) chans[c]!.push(rgba[i + c] ?? 0);
    }
  }
  if (ring > 0 && clear / ring >= 0.9) return { key: [0, 0, 0], drift: 0, alpha: true };
  const median = (list: number[]) => {
    if (list.length === 0) return 0;
    const sorted = [...list].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  const key: Rgb = [median(chans[0]!), median(chans[1]!), median(chans[2]!)];
  const want = rgbOf(asked);
  const drift = Math.max(Math.abs(key[0] - want[0]), Math.abs(key[1] - want[1]), Math.abs(key[2] - want[2]));
  return { key, drift, alpha: false };
}

/** 1 where a pixel is art: at least half opaque, and (unless the sheet is keyed by alpha: `key` null) far enough from the key. */
export function keyMask(image: RgbaImage, key: Rgb | null, threshold = KEY_THRESHOLD): Uint8Array {
  const { width: w, height: h, rgba } = image;
  const mask = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p += 1) {
    const i = p * 4;
    if ((rgba[i + 3] ?? 0) < ALPHA_KEY) continue;
    if (!key || diff(rgba, i, key) >= threshold) mask[p] = 1;
  }
  return mask;
}

export interface Piece {
  id: number;
  area: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
}

/** The mask's 8-connected pieces (labels from 1) and their boxes, areas and centres. */
export function pieces(mask: Uint8Array, w: number, h: number): { labels: Int32Array; pieces: Piece[] } {
  const labels = new Int32Array(w * h);
  const found: Piece[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start += 1) {
    if (!mask[start] || labels[start]) continue;
    const id = found.length + 1;
    const piece: Piece = { id, area: 0, x0: w, y0: h, x1: -1, y1: -1, cx: 0, cy: 0 };
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      piece.area += 1;
      piece.cx += x;
      piece.cy += y;
      if (x < piece.x0) piece.x0 = x;
      if (x > piece.x1) piece.x1 = x;
      if (y < piece.y0) piece.y0 = y;
      if (y > piece.y1) piece.y1 = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= w || (!dx && !dy)) continue;
          const q = ny * w + nx;
          if (mask[q] && !labels[q]) {
            labels[q] = id;
            stack.push(q);
          }
        }
      }
    }
    piece.cx /= piece.area;
    piece.cy /= piece.area;
    found.push(piece);
  }
  return { labels, pieces: found };
}

/** One cell of a sheet: its pieces (ids into the labels), their joint box, and what was dropped. */
export interface SheetCell {
  index: number;
  pieces: number[];
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  area: number;
  /** Whether the art reaches the cell's own border (a model that ignored the margin; the cut still works). */
  touchesBorder: boolean;
}

export interface SheetCut {
  width: number;
  height: number;
  key: Rgb;
  drift: number;
  /** Keyed by the sheet's own alpha (its background came see-through). */
  alpha: boolean;
  mask: Uint8Array;
  labels: Int32Array;
  cells: SheetCell[];
  /** Pieces dropped as specks or drawn grid lines. */
  dropped: { specks: number; lines: number };
}

/**
 * Cuts a sheet into its `grid` by `grid` cells: the key measured from the sheet, the mask, the pieces, each kept piece
 * given to the cell its centre is in. A piece is a speck under `SPECK_SHARE` of a cell, and a drawn grid line when it
 * is longer than 0.8 of a cell one way and thinner than 0.04 of a cell the other.
 */
export function cutSheet(image: RgbaImage, askedKey: string, grid = SHEET_GRID): SheetCut {
  const { width: w, height: h } = image;
  const { key, drift, alpha } = measureKey(image, askedKey);
  if (!alpha && drift > KEY_DRIFT_MAX) throw new SheetCutError(`the sheet's background is #${key.map((v) => v.toString(16).padStart(2, '0')).join('')}, not the key ${askedKey} (or see-through)`);
  const mask = keyMask(image, alpha ? null : key);
  const { labels, pieces: all } = pieces(mask, w, h);
  const cw = w / grid;
  const ch = h / grid;
  const cells: SheetCell[] = Array.from({ length: grid * grid }, (_, index) => ({ index, pieces: [], box: null, area: 0, touchesBorder: false }));
  let specks = 0;
  let lines = 0;
  for (const piece of all) {
    const pw = piece.x1 - piece.x0 + 1;
    const ph = piece.y1 - piece.y0 + 1;
    if (piece.area < SPECK_SHARE * cw * ch) {
      specks += 1;
      continue;
    }
    if ((pw > 0.8 * cw && ph < 0.04 * ch) || (ph > 0.8 * ch && pw < 0.04 * cw) || ((pw > 1.5 * cw || ph > 1.5 * ch) && piece.area < 0.08 * pw * ph)) {
      lines += 1;
      continue;
    }
    const col = Math.min(grid - 1, Math.max(0, Math.floor(piece.cx / cw)));
    const row = Math.min(grid - 1, Math.max(0, Math.floor(piece.cy / ch)));
    const cell = cells[row * grid + col]!;
    cell.pieces.push(piece.id);
    cell.area += piece.area;
    cell.box = cell.box ? { x0: Math.min(cell.box.x0, piece.x0), y0: Math.min(cell.box.y0, piece.y0), x1: Math.max(cell.box.x1, piece.x1), y1: Math.max(cell.box.y1, piece.y1) } : { x0: piece.x0, y0: piece.y0, x1: piece.x1, y1: piece.y1 };
  }
  for (const cell of cells) {
    if (!cell.box) continue;
    const col = cell.index % grid;
    const row = Math.floor(cell.index / grid);
    cell.touchesBorder = cell.box.x0 <= Math.floor(col * cw) || cell.box.y0 <= Math.floor(row * ch) || cell.box.x1 >= Math.ceil((col + 1) * cw) - 1 || cell.box.y1 >= Math.ceil((row + 1) * ch) - 1;
  }
  return { width: w, height: h, key, drift, alpha, mask, labels, cells, dropped: { specks, lines } };
}

/**
 * The art of one cell, trimmed to its box: opaque where its pieces are, clear elsewhere. The key's spill on the edge
 * band (`SPILL_BAND` pixels in from the background) takes the colour of the nearest pixel further in, so the
 * anti-aliased rim the downscale makes is the art's colour, not the key's.
 */
export function cutCell(image: RgbaImage, cut: SheetCut, cell: SheetCell): RgbaImage | null {
  if (!cell.box) return null;
  const { x0, y0, x1, y1 } = cell.box;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const keep = new Set(cell.pieces);
  const out = blank(w, h);
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const sp = (y0 + y) * cut.width + x0 + x;
      if (!keep.has(cut.labels[sp] ?? 0)) continue;
      inside[y * w + x] = 1;
      const si = sp * 4;
      const oi = (y * w + x) * 4;
      out.rgba[oi] = image.rgba[si] ?? 0;
      out.rgba[oi + 1] = image.rgba[si + 1] ?? 0;
      out.rgba[oi + 2] = image.rgba[si + 2] ?? 0;
      out.rgba[oi + 3] = 255;
    }
  }
  cleanSpill(out, inside, SPILL_BAND);
  return out;
}

/** Replaces the colour of every art pixel within `band` of the background by the nearest pixel further in. */
export function cleanSpill(image: RgbaImage, inside: Uint8Array, band: number): void {
  const { width: w, height: h, rgba } = image;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && inside[y * w + x] === 1;
  const deep = new Uint8Array(w * h);
  const queue: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!at(x, y)) continue;
      let ok = true;
      for (let dy = -band; dy <= band && ok; dy += 1) for (let dx = -band; dx <= band && ok; dx += 1) if (!at(x + dx, y + dy)) ok = false;
      if (ok) {
        deep[y * w + x] = 1;
        queue.push(y * w + x);
      }
    }
  }
  // Breadth first from the deep pixels into the band: each band pixel takes its first deep-reached neighbour's colour.
  for (let head = 0; head < queue.length; head += 1) {
    const p = queue[head]!;
    const x = p % w;
    const y = (p - x) / w;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (!at(nx, ny)) continue;
        const q = ny * w + nx;
        if (deep[q]) continue;
        deep[q] = 1;
        rgba[q * 4] = rgba[p * 4] ?? 0;
        rgba[q * 4 + 1] = rgba[p * 4 + 1] ?? 0;
        rgba[q * 4 + 2] = rgba[p * 4 + 2] ?? 0;
        queue.push(q);
      }
    }
  }
}

/** Weights of an area-averaging resample from `from` to `to` samples (`to` at most `from`). */
function areaWeights(from: number, to: number): Array<Array<[number, number]>> {
  const scale = from / to;
  const out: Array<Array<[number, number]>> = [];
  for (let o = 0; o < to; o += 1) {
    const a = o * scale;
    const b = a + scale;
    const list: Array<[number, number]> = [];
    for (let s = Math.floor(a); s < Math.ceil(b) && s < from; s += 1) {
      const wgt = Math.min(b, s + 1) - Math.max(a, s);
      if (wgt > 1e-9) list.push([s, wgt / scale]);
    }
    out.push(list);
  }
  return out;
}

/** Area averaging down to `w` by `h` (premultiplied alpha, so a clear pixel's colour never bleeds in); never up. */
export function scaleArea(image: RgbaImage, w: number, h: number): RgbaImage {
  if (w > image.width || h > image.height) throw new Error(`scaleArea scales down only: ${image.width} by ${image.height} to ${w} by ${h}`);
  const { width: sw, height: sh, rgba } = image;
  const xs = areaWeights(sw, w);
  const ys = areaWeights(sh, h);
  // Horizontal pass into premultiplied floats.
  const mid = new Float32Array(w * sh * 4);
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const [s, wgt] of xs[x]!) {
        const i = (y * sw + s) * 4;
        const al = ((rgba[i + 3] ?? 0) / 255) * wgt;
        r += (rgba[i] ?? 0) * al;
        g += (rgba[i + 1] ?? 0) * al;
        b += (rgba[i + 2] ?? 0) * al;
        a += al;
      }
      const o = (y * w + x) * 4;
      mid[o] = r;
      mid[o + 1] = g;
      mid[o + 2] = b;
      mid[o + 3] = a;
    }
  }
  const out = blank(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const [s, wgt] of ys[y]!) {
        const i = (s * w + x) * 4;
        r += (mid[i] ?? 0) * wgt;
        g += (mid[i + 1] ?? 0) * wgt;
        b += (mid[i + 2] ?? 0) * wgt;
        a += (mid[i + 3] ?? 0) * wgt;
      }
      const o = (y * w + x) * 4;
      if (a <= 1e-6) continue;
      out.rgba[o] = Math.round(r / a);
      out.rgba[o + 1] = Math.round(g / a);
      out.rgba[o + 2] = Math.round(b / a);
      out.rgba[o + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  return out;
}

/** The scale that fits art of `w` by `h` into a `frame` square at `fill` of its side. */
export const fitScale = (w: number, h: number, frame: number, fill = SPRITE_FILL): number => (frame * fill) / Math.max(w, h);

export class SheetCutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetCutError';
  }
}

/** The art scaled by `scale` (at most 1: never up) and centred in a `fw` by `fh` frame. */
export function fitFrame(art: RgbaImage, fw: number, fh: number, scale: number): RgbaImage {
  if (scale > 1 + 1e-9) throw new SheetCutError(`the art is ${art.width} by ${art.height} pixels in its cell, too small for a ${fw} pixel frame at the margin (it would be scaled up ${scale.toFixed(2)} times)`);
  const w = Math.max(1, Math.round(art.width * scale));
  const h = Math.max(1, Math.round(art.height * scale));
  if (w > fw || h > fh) throw new SheetCutError(`the art scaled to ${w} by ${h} does not fit a ${fw} by ${fh} frame`);
  const frame = blank(fw, fh);
  blit(frame, scaleArea(art, w, h), Math.floor((fw - w) / 2), Math.floor((fh - h) / 2));
  return frame;
}

/** A tile: the art stretched to fill its frame to the edges (a block joins its neighbours). */
export function stretchFrame(art: RgbaImage, fw: number, fh: number): RgbaImage {
  if (art.width < fw || art.height < fh) throw new SheetCutError(`the tile is ${art.width} by ${art.height} pixels in its cell, too small for a ${fw} by ${fh} frame`);
  return scaleArea(art, fw, fh);
}

/** A mirrored copy (left to right). */
export function mirror(image: RgbaImage): RgbaImage {
  const { width: w, height: h } = image;
  const out = blank(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) out.rgba.set(image.rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (y * w + (w - 1 - x)) * 4);
  return out;
}

/** Draws `art` over `onto` at (x, y) (source over, hard: an opaque source pixel replaces, a partial one blends). */
export function over(onto: RgbaImage, art: RgbaImage, x: number, y: number): void {
  for (let row = 0; row < art.height; row += 1) {
    const ty = y + row;
    if (ty < 0 || ty >= onto.height) continue;
    for (let col = 0; col < art.width; col += 1) {
      const tx = x + col;
      if (tx < 0 || tx >= onto.width) continue;
      const s = (row * art.width + col) * 4;
      const a = (art.rgba[s + 3] ?? 0) / 255;
      if (a <= 0) continue;
      const t = (ty * onto.width + tx) * 4;
      const b = (onto.rgba[t + 3] ?? 0) / 255;
      const out = a + b * (1 - a);
      for (let c = 0; c < 3; c += 1) onto.rgba[t + c] = Math.round(((art.rgba[s + c] ?? 0) * a + (onto.rgba[t + c] ?? 0) * b * (1 - a)) / out);
      onto.rgba[t + 3] = Math.round(out * 255);
    }
  }
}

/**
 * The pack's palette from its frames: median cut over every opaque pixel (5 bits a channel), `max` boxes, each the
 * weighted mean of its pixels, then colours closer than `merge` (largest channel) folded together, the heavier kept.
 * Lower-case `#rrggbb`, darkest first.
 */
export function extractPalette(images: ReadonlyArray<RgbaImage>, max = 24, merge = 20): string[] {
  const counts = new Map<number, number>();
  for (const image of images) {
    const { rgba } = image;
    for (let i = 0; i < rgba.length; i += 4) {
      if ((rgba[i + 3] ?? 0) < ALPHA_SOLID) continue;
      const key = (((rgba[i] ?? 0) >> 3) << 10) | (((rgba[i + 1] ?? 0) >> 3) << 5) | ((rgba[i + 2] ?? 0) >> 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  type Bin = { c: [number, number, number]; n: number };
  const bins: Bin[] = [...counts.entries()].map(([k, n]) => ({ c: [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4], n }));
  if (bins.length === 0) return [];
  let boxes: Bin[][] = [bins];
  const range = (box: Bin[], ch: number) => {
    let lo = 255;
    let hi = 0;
    for (const b of box) {
      lo = Math.min(lo, b.c[ch]!);
      hi = Math.max(hi, b.c[ch]!);
    }
    return hi - lo;
  };
  while (boxes.length < max) {
    // Split the box with the most pixels times its widest range.
    let best = -1;
    let bestScore = 0;
    let bestCh = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const ranges = [0, 1, 2].map((ch) => range(box, ch));
      const ch = ranges.indexOf(Math.max(...ranges));
      const weight = box.reduce((n, b) => n + b.n, 0);
      const score = weight * ranges[ch]!;
      if (score > bestScore) {
        bestScore = score;
        best = i;
        bestCh = ch;
      }
    });
    if (best < 0) break;
    const box = [...boxes[best]!].sort((a, b) => a.c[bestCh]! - b.c[bestCh]! || a.c[0] - b.c[0] || a.c[1] - b.c[1] || a.c[2] - b.c[2]);
    const total = box.reduce((n, b) => n + b.n, 0);
    let acc = 0;
    let cutAt = 1;
    for (let i = 0; i < box.length - 1; i += 1) {
      acc += box[i]!.n;
      cutAt = i + 1;
      if (acc >= total / 2) break;
    }
    boxes = [...boxes.slice(0, best), box.slice(0, cutAt), box.slice(cutAt), ...boxes.slice(best + 1)];
  }
  let colours = boxes.map((box) => {
    const n = box.reduce((s, b) => s + b.n, 0);
    const mean = [0, 1, 2].map((ch) => Math.round(box.reduce((s, b) => s + b.c[ch]! * b.n, 0) / n)) as [number, number, number];
    return { c: mean, n };
  });
  // Fold near colours together, heaviest first.
  colours.sort((a, b) => b.n - a.n);
  const kept: Array<{ c: [number, number, number]; n: number }> = [];
  for (const col of colours) {
    const near = kept.find((k) => Math.max(Math.abs(k.c[0] - col.c[0]), Math.abs(k.c[1] - col.c[1]), Math.abs(k.c[2] - col.c[2])) < merge);
    if (near) near.n += col.n;
    else kept.push({ c: [...col.c], n: col.n });
  }
  colours = kept;
  const luma = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  return colours
    .sort((a, b) => luma(a.c) - luma(b.c))
    .map((col) => `#${((col.c[0] << 16) | (col.c[1] << 8) | col.c[2]).toString(16).padStart(6, '0')}`);
}

/**
 * A copy with lone pixels folded into their neighbours (after `quantize`): an opaque pixel inside the art whose colour
 * at most one of its eight neighbours shares takes the colour most of them have. Flat patches get flatter; the rim
 * and the clear pixels are untouched.
 */
export function despeckle(image: RgbaImage): RgbaImage {
  const { width: w, height: h, rgba } = image;
  const out = new Uint8ClampedArray(rgba);
  const colour = (p: number) => ((rgba[p * 4] ?? 0) << 16) | ((rgba[p * 4 + 1] ?? 0) << 8) | (rgba[p * 4 + 2] ?? 0);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      if ((rgba[p * 4 + 3] ?? 0) < ALPHA_SOLID) continue;
      const mine = colour(p);
      const tally = new Map<number, number>();
      let same = 0;
      let solid = true;
      for (let dy = -1; dy <= 1 && solid; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const q = (y + dy) * w + x + dx;
          if ((rgba[q * 4 + 3] ?? 0) < ALPHA_SOLID) {
            solid = false;
            break;
          }
          const c = colour(q);
          if (c === mine) same += 1;
          tally.set(c, (tally.get(c) ?? 0) + 1);
        }
      }
      if (!solid || same > 1) continue;
      let best = mine;
      let bestN = 0;
      for (const [c, n] of tally) if (n > bestN || (n === bestN && c < best)) [best, bestN] = [c, n];
      out[p * 4] = (best >> 16) & 255;
      out[p * 4 + 1] = (best >> 8) & 255;
      out[p * 4 + 2] = best & 255;
    }
  }
  return { width: w, height: h, rgba: out };
}
