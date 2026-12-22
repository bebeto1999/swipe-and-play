/**
 * v1.2 step 6 (`crdraw0`): a creator's own DRAWING, the 13-to-15 band's way to put something of their own in
 * a game without a photo. Plain TS, no imports: the editor, the engine, the templates' creator rules and the
 * web functions on the server all read it.
 *
 * A drawing is a small pixel picture: a square of `DRAWING_SIZES` (32 by 32, 64 by 64 as an option), every
 * pixel a colour of the asset library's palette (`DRAWING_LOOKS`, the eight picture looks' colours, kept equal
 * to `@sap/assets` `IMAGE_LOOKS` by a test there) or transparent. It is stored as the tool's own PNG
 * (`encodeDrawing`: 8-bit indexed colour over the whole fixed palette, index 0 transparent, uncompressed deflate
 * blocks, no interlace), so the same pixels always make the same bytes (the screening's key is their SHA-256).
 * It travels exactly like a creator's own picture (step 36 and 37: a `photo:` path on the device, then the
 * bucket key `photos/<user>/<sha256>.png` once the picture check approved it).
 *
 * `drawingProblem(bytes)` is the one test of "is this a drawing" (the picture check, `validateCreatorGame` on
 * the server and on the device): a PNG this module can read (the tool's encoding: uncompressed; indexed, RGB or
 * RGBA at 8 bits), at most `DRAWING_MAX_SIDE_PX` a side, every pixel fully transparent or fully opaque in a
 * palette colour. A photo dressed as a drawing fails it (too big, compressed, or colours off the palette).
 */

import { t } from './i18n';
export const DRAWING_SIZES = [32, 64] as const;
export type DrawingSize = (typeof DRAWING_SIZES)[number];
export const DRAWING_DEFAULT_SIZE: DrawingSize = 32;
/** The largest side a drawing may have (and the smallest a picture may: `PHOTO_MIN_SIDE_PX` 8). */
export const DRAWING_MAX_SIDE_PX = 64;
export const DRAWING_MIN_SIDE_PX = 8;
export const DRAWING_TYPE = 'image/png';
/** A transparent pixel in `DrawingPixels`. */
export const TRANSPARENT = -1;

/** The palette's colour roles, in the order every look lists them (`@sap/assets` `Palette`). */
export const DRAWING_COLOUR_KEYS = ['sky', 'sky2', 'body', 'body2', 'trim', 'accent', 'pop', 'ink', 'light', 'ground', 'ground2'] as const;
export type DrawingColourKey = (typeof DRAWING_COLOUR_KEYS)[number];
/** Each role's word, for a swatch's accessible name ("Neon main"). */
export const DRAWING_COLOUR_WORDS: Readonly<Record<DrawingColourKey, string>> = {
  sky: 'sky',
  sky2: 'deep sky',
  body: 'main',
  body2: 'shade',
  trim: 'trim',
  accent: 'accent',
  pop: 'pop',
  ink: 'ink',
  light: 'light',
  ground: 'ground',
  ground2: 'deep ground',
};

export interface DrawingLook {
  id: string;
  label: string;
  /** Its eleven colours, `#rrggbb` lower case, in `DRAWING_COLOUR_KEYS` order. */
  colours: readonly string[];
}

/** The library's picture looks and their palettes (`packages/assets/src/looks.ts`; a test there keeps them equal). */
export const DRAWING_LOOKS: readonly DrawingLook[] = [
  { id: 'neon', label: 'Neon', colours: ['#120a2e', '#3a0f6e', '#ff4fa3', '#b8237a', '#43e0ff', '#b6f542', '#ffe66d', '#0a0518', '#f4f1ea', '#1a0b3a', '#2b1257'] },
  { id: 'desert', label: 'Desert', colours: ['#ffd59a', '#ff8a50', '#3f9b5a', '#2c7443', '#d9713a', '#ffd166', '#ff5d8f', '#3a200e', '#fff3df', '#e8b86a', '#c98a3e'] },
  { id: 'night-city', label: 'Night city', colours: ['#070b1a', '#26305c', '#5b63d9', '#3a3f8f', '#ffd166', '#ff5d8f', '#ff8c42', '#05070f', '#e8ecff', '#3a4060', '#262b44'] },
  { id: 'beach', label: 'Beach', colours: ['#bfefff', '#4cc9f0', '#ff6b5a', '#d94a3d', '#2ec4b6', '#ffd166', '#ff9f1c', '#123a4f', '#fffaf0', '#f6dca0', '#e3b96b'] },
  { id: 'ice', label: 'Ice', colours: ['#e6f6ff', '#9fd3f0', '#2f4f73', '#1d3550', '#7fc4e8', '#ff9f1c', '#ff5a5a', '#10283d', '#ffffff', '#f2faff', '#b9def2'] },
  { id: 'candy', label: t('Candy'), colours: ['#ffe3f1', '#ffa8d5', '#ff5fae', '#d93d8c', '#7ad7f0', '#fff07a', '#e5383b', '#5a1f3d', '#ffffff', '#7a4a2e', '#5a3320'] },
  { id: 'ember', label: 'Ember', colours: ['#2a0a0a', '#6a1c07', '#ff7a2f', '#d94f14', '#ffd23f', '#ff3d3d', '#fff1a8', '#1a0805', '#ffe8c8', '#3a1a12', '#24100b'] },
  { id: 'jungle', label: 'Jungle', colours: ['#c9f29b', '#4caf50', '#3fae49', '#2a7d33', '#ffd23f', '#ff6f3c', '#e5383b', '#0f2a12', '#f4ffe8', '#6b4a2b', '#4a3320'] },
];

/** Every library colour once, in look order: what a drawing's pixels index (and the PNG's palette, after transparent). */
export const DRAWING_PALETTE: readonly string[] = DRAWING_LOOKS.flatMap((look) => look.colours).filter((colour, i, all) => all.indexOf(colour) === i);

/** `#rrggbb` to its three channels. */
export function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const rgbKey = (r: number, g: number, b: number): number => (r << 16) | (g << 8) | b;
const PALETTE_RGB: ReadonlyArray<readonly [number, number, number]> = DRAWING_PALETTE.map(hexRgb);
const PALETTE_INDEX: ReadonlyMap<number, number> = new Map(PALETTE_RGB.map(([r, g, b], i) => [rgbKey(r, g, b), i]));

/** A colour's place in `DRAWING_PALETTE`, or -1 when the library has no such colour. */
export function paletteIndexOf(r: number, g: number, b: number): number {
  return PALETTE_INDEX.get(rgbKey(r, g, b)) ?? -1;
}

/** A drawing as the tool edits it: row by row, each pixel an index into `DRAWING_PALETTE` or `TRANSPARENT`. */
export interface DrawingPixels {
  width: number;
  height: number;
  pixels: Int16Array;
}

/** A clear drawing of `size` by `size`. */
export function blankDrawing(size: number = DRAWING_DEFAULT_SIZE): DrawingPixels {
  return { width: size, height: size, pixels: new Int16Array(size * size).fill(TRANSPARENT) };
}

// ---------------------------------------------------------------------------------------------
// PNG: the tool's encoding, and a reader for what a drawing may be.
// ---------------------------------------------------------------------------------------------
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let crcTable: Uint32Array | null = null;
/** CRC-32 (PNG's chunk check). */
export function crc32(bytes: Uint8Array, crc = 0xffffffff): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = crc;
  for (let i = 0; i < bytes.length; i += 1) c = (crcTable[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return c >>> 0;
}

/** Adler-32 (zlib's check of the raw bytes). */
export function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + (bytes[i] ?? 0)) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const u32be = (value: number): number[] => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const readU32 = (b: Uint8Array, at: number): number => (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;
const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

function chunk(type: string, data: Uint8Array | number[]): number[] {
  const body = Uint8Array.from([...ascii(type), ...data]);
  return [...u32be(data.length), ...body, ...u32be(crc32(body) ^ 0xffffffff)];
}

/** zlib around uncompressed deflate blocks (deterministic, and what `decodeDrawing` reads). */
export function storedZlib(raw: Uint8Array): Uint8Array {
  const out: number[] = [0x78, 0x01];
  const BLOCK = 0xffff;
  let at = 0;
  do {
    const length = Math.min(BLOCK, raw.length - at);
    const last = at + length >= raw.length;
    out.push(last ? 1 : 0, length & 255, length >> 8, ~length & 255, (~length >> 8) & 255);
    for (let i = 0; i < length; i += 1) out.push(raw[at + i] ?? 0);
    at += length;
  } while (at < raw.length);
  out.push(...u32be(adler32(raw)));
  return Uint8Array.from(out);
}

/** A PNG from its header fields and raw (already filtered) scanlines, with optional PLTE and tRNS. */
export function pngOf(head: { width: number; height: number; colourType: 2 | 3 | 6 }, raw: Uint8Array, palette?: { plte: number[]; trns?: number[] }): Uint8Array {
  const ihdr = [...u32be(head.width), ...u32be(head.height), 8, head.colourType, 0, 0, 0];
  return Uint8Array.from([
    ...PNG_SIGNATURE,
    ...chunk('IHDR', ihdr),
    ...(palette ? chunk('PLTE', palette.plte) : []),
    ...(palette?.trns ? chunk('tRNS', palette.trns) : []),
    ...chunk('IDAT', storedZlib(raw)),
    ...chunk('IEND', []),
  ]);
}

/**
 * The tool's PNG of a drawing: 8-bit indexed over a FIXED palette (transparent, then `DRAWING_PALETTE`), so the
 * bytes depend on the pixels only. A pixel that names no palette colour is written transparent.
 */
export function encodeDrawing(drawing: DrawingPixels): Uint8Array {
  const { width, height, pixels } = drawing;
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const index = pixels[y * width + x] ?? TRANSPARENT;
      raw[y * (width + 1) + 1 + x] = index >= 0 && index < DRAWING_PALETTE.length ? index + 1 : 0;
    }
  }
  const plte = [0, 0, 0, ...PALETTE_RGB.flatMap((rgb) => [...rgb])];
  return pngOf({ width, height, colourType: 3 }, raw, { plte, trns: [0] });
}

export interface DecodedPicture {
  width: number;
  height: number;
  /** RGBA, row by row. */
  rgba: Uint8Array;
}

/** Reads the uncompressed deflate a drawing's PNG holds (null: compressed, broken or not zlib). */
function readStoredZlib(data: Uint8Array, limit: number): Uint8Array | null {
  if (data.length < 7) return null;
  const cmf = data[0] ?? 0;
  const flg = data[1] ?? 0;
  if ((cmf & 0x0f) !== 8 || (cmf * 256 + flg) % 31 !== 0 || flg & 0x20) return null;
  const parts: Uint8Array[] = [];
  let total = 0;
  let at = 2;
  for (;;) {
    const head = data[at];
    if (head === undefined || ((head >> 1) & 3) !== 0) return null;
    const length = (data[at + 1] ?? 0) | ((data[at + 2] ?? 0) << 8);
    const check = (data[at + 3] ?? 0) | ((data[at + 4] ?? 0) << 8);
    if ((length ^ 0xffff) !== check || at + 5 + length > data.length) return null;
    total += length;
    if (total > limit) return null;
    parts.push(data.subarray(at + 5, at + 5 + length));
    at += 5 + length;
    if (head & 1) break;
  }
  const out = new Uint8Array(total);
  let put = 0;
  for (const part of parts) {
    out.set(part, put);
    put += part.length;
  }
  if (at + 4 > data.length || readU32(data, at) !== adler32(out)) return null;
  return out;
}

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/**
 * The pixels of a PNG a drawing may be (8 bits, indexed, RGB or RGBA, no interlace, uncompressed deflate), at most
 * `DRAWING_MAX_SIDE_PX` a side; or why not, in a few words. Never throws.
 */
export function decodeDrawing(bytes: Uint8Array): DecodedPicture | { problem: string } {
  if (bytes.length < 8 || PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return { problem: 'not a PNG' };
  let at = 8;
  let head: { width: number; height: number; colourType: number } | null = null;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let ended = false;
  while (at + 12 <= bytes.length) {
    const length = readU32(bytes, at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + length > bytes.length) return { problem: 'a broken PNG' };
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (crc32(bytes.subarray(at + 4, at + 8 + length)) ^ 0xffffffff ^ readU32(bytes, at + 8 + length)) return { problem: 'a broken PNG' };
    at += 12 + length;
    if (type === 'IHDR') {
      if (length !== 13 || head) return { problem: 'a broken PNG' };
      const [depth, colourType, compression, filter, interlace] = [body[8], body[9], body[10], body[11], body[12]];
      if (depth !== 8 || compression !== 0 || filter !== 0 || interlace !== 0 || (colourType !== 2 && colourType !== 3 && colourType !== 6)) return { problem: 'not the drawing tool’s kind of PNG' };
      head = { width: readU32(body, 0), height: readU32(body, 4), colourType };
      if (head.width < DRAWING_MIN_SIDE_PX || head.height < DRAWING_MIN_SIDE_PX || head.width > DRAWING_MAX_SIDE_PX || head.height > DRAWING_MAX_SIDE_PX) return { problem: `not ${DRAWING_MIN_SIDE_PX} to ${DRAWING_MAX_SIDE_PX} pixels a side` };
    } else if (!head) {
      return { problem: 'a broken PNG' };
    } else if (type === 'PLTE') {
      if (length % 3 !== 0 || length === 0) return { problem: 'a broken PNG' };
      plte = body;
    } else if (type === 'tRNS') {
      trns = body;
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      ended = true;
      break;
    } else if ((type.charCodeAt(0) & 0x20) === 0) {
      return { problem: 'not the drawing tool’s kind of PNG' };
    }
  }
  if (!head || !ended || idat.length === 0) return { problem: 'a broken PNG' };
  if (head.colourType === 3 && !plte) return { problem: 'a broken PNG' };
  const joined = new Uint8Array(idat.reduce((sum, part) => sum + part.length, 0));
  let put = 0;
  for (const part of idat) {
    joined.set(part, put);
    put += part.length;
  }
  const bpp = head.colourType === 3 ? 1 : head.colourType === 2 ? 3 : 4;
  const stride = head.width * bpp;
  const expected = (stride + 1) * head.height;
  const raw = readStoredZlib(joined, expected);
  if (!raw) return { problem: 'compressed, not the drawing tool’s PNG' };
  if (raw.length !== expected) return { problem: 'a broken PNG' };
  // Undo each scanline's filter.
  const lines = new Uint8Array(stride * head.height);
  for (let y = 0; y < head.height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter === undefined || filter > 4) return { problem: 'a broken PNG' };
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = x >= bpp ? (lines[y * stride + x - bpp] ?? 0) : 0;
      const up = y > 0 ? (lines[(y - 1) * stride + x] ?? 0) : 0;
      const corner = x >= bpp && y > 0 ? (lines[(y - 1) * stride + x - bpp] ?? 0) : 0;
      const predicted = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner);
      lines[y * stride + x] = (value + predicted) & 255;
    }
  }
  const rgba = new Uint8Array(head.width * head.height * 4);
  for (let i = 0; i < head.width * head.height; i += 1) {
    if (head.colourType === 3) {
      const index = lines[i] ?? 0;
      if (!plte || index * 3 + 2 >= plte.length) return { problem: 'a broken PNG' };
      rgba.set([plte[index * 3] ?? 0, plte[index * 3 + 1] ?? 0, plte[index * 3 + 2] ?? 0, trns && index < trns.length ? (trns[index] ?? 255) : 255], i * 4);
    } else if (head.colourType === 2) {
      rgba.set([lines[i * 3] ?? 0, lines[i * 3 + 1] ?? 0, lines[i * 3 + 2] ?? 0, 255], i * 4);
    } else {
      rgba.set(lines.subarray(i * 4, i * 4 + 4), i * 4);
    }
  }
  return { width: head.width, height: head.height, rgba };
}

/**
 * The drawing's own pixels from RGBA (each pixel transparent or a palette colour, else null): how the tool opens a
 * drawing again, and the colour test of `drawingProblem`.
 */
export function drawingPixelsOf(picture: DecodedPicture): DrawingPixels | null {
  const pixels = new Int16Array(picture.width * picture.height);
  for (let i = 0; i < pixels.length; i += 1) {
    const alpha = picture.rgba[i * 4 + 3] ?? 0;
    if (alpha === 0) {
      pixels[i] = TRANSPARENT;
      continue;
    }
    if (alpha !== 255) return null;
    const index = paletteIndexOf(picture.rgba[i * 4] ?? 0, picture.rgba[i * 4 + 1] ?? 0, picture.rgba[i * 4 + 2] ?? 0);
    if (index < 0) return null;
    pixels[i] = index;
  }
  return { width: picture.width, height: picture.height, pixels };
}

/** Why these bytes are not a drawing, in a few words, or null when they are one. */
export function drawingProblem(bytes: Uint8Array): string | null {
  const picture = decodeDrawing(bytes);
  if ('problem' in picture) return picture.problem;
  return drawingPixelsOf(picture) ? null : 'a colour off the library palette (or half see-through)';
}

/** Whether these bytes are a drawing. */
export const isDrawing = (bytes: Uint8Array): boolean => drawingProblem(bytes) === null;

/** The bytes of a base64 data URL, or null. */
export function dataUrlBytesOf(data: unknown): Uint8Array | null {
  if (typeof data !== 'string' || !data.startsWith('data:')) return null;
  const comma = data.indexOf(',');
  if (comma < 0 || !data.slice(0, comma).endsWith(';base64')) return null;
  try {
    const text = atob(data.slice(comma + 1));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** A drawing's PNG as a data URL. */
export function drawingDataUrl(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${DRAWING_TYPE};base64,${btoa(text)}`;
}

// ---------------------------------------------------------------------------------------------
// Crisp at play time: nearest-neighbour scaling.
// ---------------------------------------------------------------------------------------------
/** A picture this small (each side) is drawn as pixel art: scaled up nearest-neighbour, never smoothed. */
export const PIXEL_ART_MAX_SIDE_PX = DRAWING_MAX_SIDE_PX;
/** The side the engine scales pixel art up to before a game draws it (whole pixels only). */
export const CRISP_TARGET_PX = 512;

/** Whether a raster picture of this size is pixel art (a drawing). */
export const isPixelArtSize = (width: number, height: number): boolean => width > 0 && height > 0 && width <= PIXEL_ART_MAX_SIDE_PX && height <= PIXEL_ART_MAX_SIDE_PX;

/** The whole factor that brings pixel art's longest side to `target` or just under it (at least 1). */
export function crispScale(width: number, height: number, target: number = CRISP_TARGET_PX): number {
  return Math.max(1, Math.floor(target / Math.max(1, width, height)));
}

/** RGBA scaled up by a whole factor, nearest neighbour: every source pixel becomes a `factor` by `factor` block. */
export function scaleNearest(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, factor: number): Uint8ClampedArray {
  const k = Math.max(1, Math.floor(factor));
  const out = new Uint8ClampedArray(width * k * height * k * 4);
  const outWidth = width * k;
  for (let y = 0; y < height * k; y += 1) {
    const sy = Math.floor(y / k);
    for (let x = 0; x < outWidth; x += 1) {
      const from = (sy * width + Math.floor(x / k)) * 4;
      const to = (y * outWidth + x) * 4;
      out[to] = rgba[from] ?? 0;
      out[to + 1] = rgba[from + 1] ?? 0;
      out[to + 2] = rgba[from + 2] ?? 0;
      out[to + 3] = rgba[from + 3] ?? 0;
    }
  }
  return out;
}

/** A drawing's pixels as RGBA (transparent pixels clear). */
export function drawingRgba(drawing: DrawingPixels): Uint8ClampedArray {
  const out = new Uint8ClampedArray(drawing.width * drawing.height * 4);
  for (let i = 0; i < drawing.pixels.length; i += 1) {
    const index = drawing.pixels[i] ?? TRANSPARENT;
    const rgb = index >= 0 ? PALETTE_RGB[index] : undefined;
    if (!rgb) continue;
    out.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  }
  return out;
}

/**
 * Any picture's RGBA brought onto the palette (the tool's "Start from the picture"): a pixel under half opaque goes
 * transparent, the rest take the nearest library colour (of `among`, palette indexes, when given: one look's colours).
 */
export function quantizeToPalette(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, among?: readonly number[]): DrawingPixels {
  const choices = among && among.length ? among : DRAWING_PALETTE.map((_, i) => i);
  const pixels = new Int16Array(width * height);
  const memo = new Map<number, number>();
  for (let i = 0; i < pixels.length; i += 1) {
    if ((rgba[i * 4 + 3] ?? 0) < 128) {
      pixels[i] = TRANSPARENT;
      continue;
    }
    const r = rgba[i * 4] ?? 0;
    const g = rgba[i * 4 + 1] ?? 0;
    const b = rgba[i * 4 + 2] ?? 0;
    const key = rgbKey(r, g, b);
    let best = memo.get(key);
    if (best === undefined) {
      let bestDistance = Infinity;
      best = choices[0] ?? 0;
      for (const index of choices) {
        const [pr, pg, pb] = PALETTE_RGB[index] ?? [0, 0, 0];
        // Weighted for the eye (red 2, green 4, blue 3).
        const distance = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
      memo.set(key, best);
    }
    pixels[i] = best;
  }
  return { width, height, pixels };
}
