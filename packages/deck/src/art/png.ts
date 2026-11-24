import { crc32 } from '@sap/shared';
import type { RgbaImage } from './image';

/**
 * A PNG reader for the art checks (v2.0 step 6): any non-interlaced 8-bit PNG (grey, grey with alpha, RGB, indexed,
 * RGBA) to RGBA, inflated with the platform's own `DecompressionStream` (Cloudflare Workers, node and browsers all
 * have it), so the server's upload check and node scripts read the same pixels without a library. A v2 upload is a
 * PNG for this reason (the checker reads its pixels; a WebP has no decoder here: packs' WebP atlases are checked in
 * node from the frames they were cut from, `atlas.ts`). The inflated size is bounded by the header's, so a
 * decompression bomb stops at the size the picture claims.
 */

export type PngProblem = 'not-png' | 'broken' | 'unsupported' | 'too-large';

export interface PngHeader {
  width: number;
  height: number;
  depth: number;
  colourType: number;
  interlace: number;
}

/** The most pixels a decoded PNG may have (an atlas of 2048 by 2048). */
export const PNG_MAX_PIXELS = 2048 * 2048;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const u32 = (b: Uint8Array, at: number): number => (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;
const type = (b: Uint8Array, at: number): string => String.fromCharCode(b[at] ?? 0, b[at + 1] ?? 0, b[at + 2] ?? 0, b[at + 3] ?? 0);

/** The header of a PNG, or null when the bytes are not one (no inflating: cheap). */
export function readPngHeader(bytes: Uint8Array): PngHeader | null {
  if (bytes.length < 33 || SIGNATURE.some((byte, i) => bytes[i] !== byte) || u32(bytes, 8) !== 13 || type(bytes, 12) !== 'IHDR') return null;
  return { width: u32(bytes, 16), height: u32(bytes, 20), depth: bytes[24] ?? 0, colourType: bytes[25] ?? 0, interlace: bytes[28] ?? 0 };
}

const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Inflates zlib data to exactly `expected` bytes, or null (broken, or more than claimed). */
async function inflate(data: Uint8Array, expected: number): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate'));
    const reader = stream.getReader();
    const out = new Uint8Array(expected);
    let put = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (put + value.length > expected) {
        await reader.cancel();
        return null;
      }
      out.set(value, put);
      put += value.length;
    }
    return put === expected ? out : null;
  } catch {
    return null;
  }
}

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/**
 * RGBA to a PNG (8-bit RGBA, each row filtered Sub, deflated by the platform's `CompressionStream`): what node
 * scripts write frames and contact sheets with (step 8) and what the tests feed `decodePng`. Not byte-stable across
 * platforms (the deflater is the platform's); the pixels are.
 */
export async function encodePng(image: RgbaImage): Promise<Uint8Array> {
  const { width: w, height: h, rgba } = image;
  const stride = w * 4;
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (stride + 1)] = 1;
    for (let x = 0; x < stride; x += 1) raw[y * (stride + 1) + 1 + x] = ((rgba[y * stride + x] ?? 0) - (x >= 4 ? (rgba[y * stride + x - 4] ?? 0) : 0)) & 255;
  }
  const deflated = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (kind: string, data: Uint8Array): Uint8Array => {
    const body = new Uint8Array(4 + data.length);
    body.set(Array.from(kind, (c) => c.charCodeAt(0)));
    body.set(data, 4);
    const out = new Uint8Array(12 + data.length);
    out.set(be(data.length));
    out.set(body, 4);
    out.set(be((crc32(body) ^ 0xffffffff) >>> 0), 8 + data.length);
    return out;
  };
  const parts = [Uint8Array.from(SIGNATURE), chunk('IHDR', Uint8Array.from([...be(w), ...be(h), 8, 6, 0, 0, 0])), chunk('IDAT', deflated), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A PNG's pixels as RGBA, or why not. Never throws. */
export async function decodePng(bytes: Uint8Array): Promise<RgbaImage | { problem: PngProblem }> {
  const head = readPngHeader(bytes);
  if (!head) return { problem: 'not-png' };
  const channels = CHANNELS[head.colourType];
  if (head.depth !== 8 || channels === undefined || head.interlace !== 0 || bytes[26] !== 0 || bytes[27] !== 0) return { problem: 'unsupported' };
  if (head.width < 1 || head.height < 1 || head.width * head.height > PNG_MAX_PIXELS) return { problem: 'too-large' };
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let ended = false;
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = u32(bytes, at);
    const kind = type(bytes, at + 4);
    if (at + 12 + length > bytes.length) return { problem: 'broken' };
    const body = bytes.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (kind === 'PLTE') plte = body;
    else if (kind === 'tRNS') trns = body;
    else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') {
      ended = true;
      break;
    }
  }
  if (!ended || idat.length === 0 || (head.colourType === 3 && !plte)) return { problem: 'broken' };
  const joined = new Uint8Array(idat.reduce((sum, part) => sum + part.length, 0));
  let put = 0;
  for (const part of idat) {
    joined.set(part, put);
    put += part.length;
  }
  const stride = head.width * channels;
  const raw = await inflate(joined, (stride + 1) * head.height);
  if (!raw) return { problem: 'broken' };
  const lines = new Uint8Array(stride * head.height);
  for (let y = 0; y < head.height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 255;
    if (filter > 4) return { problem: 'broken' };
    const from = y * (stride + 1) + 1;
    const row = y * stride;
    const above = row - stride;
    // One loop per filter (the common None and Sub rows stay cheap); the row above is zeros on the first row.
    if (filter === 0) lines.set(raw.subarray(from, from + stride), row);
    else if (filter === 1) for (let x = 0; x < stride; x += 1) lines[row + x] = ((raw[from + x] ?? 0) + (x >= channels ? (lines[row + x - channels] ?? 0) : 0)) & 255;
    else if (filter === 2) for (let x = 0; x < stride; x += 1) lines[row + x] = ((raw[from + x] ?? 0) + (y > 0 ? (lines[above + x] ?? 0) : 0)) & 255;
    else {
      for (let x = 0; x < stride; x += 1) {
        const left = x >= channels ? (lines[row + x - channels] ?? 0) : 0;
        const up = y > 0 ? (lines[above + x] ?? 0) : 0;
        const corner = x >= channels && y > 0 ? (lines[above + x - channels] ?? 0) : 0;
        lines[row + x] = ((raw[from + x] ?? 0) + (filter === 3 ? (left + up) >> 1 : paeth(left, up, corner))) & 255;
      }
    }
  }
  const n = head.width * head.height;
  const rgba = new Uint8ClampedArray(n * 4);
  // tRNS for grey and RGB: one colour (16-bit samples) that is see-through.
  const sample = (k: number) => (((trns?.[k * 2] ?? 0) << 8) | (trns?.[k * 2 + 1] ?? 0)) >>> 0;
  const key = trns && head.colourType === 0 && trns.length >= 2 ? [sample(0)] : trns && head.colourType === 2 && trns.length >= 6 ? [sample(0), sample(1), sample(2)] : null;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const s = i * channels;
    if (head.colourType === 6) {
      rgba[o] = lines[s] ?? 0;
      rgba[o + 1] = lines[s + 1] ?? 0;
      rgba[o + 2] = lines[s + 2] ?? 0;
      rgba[o + 3] = lines[s + 3] ?? 0;
    } else if (head.colourType === 2) {
      const [r, g, b] = [lines[s] ?? 0, lines[s + 1] ?? 0, lines[s + 2] ?? 0];
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = key && key[0] === r && key[1] === g && key[2] === b ? 0 : 255;
    } else if (head.colourType === 3) {
      const index = lines[s] ?? 0;
      if (!plte || index * 3 + 2 >= plte.length) return { problem: 'broken' };
      rgba[o] = plte[index * 3] ?? 0;
      rgba[o + 1] = plte[index * 3 + 1] ?? 0;
      rgba[o + 2] = plte[index * 3 + 2] ?? 0;
      rgba[o + 3] = trns && index < trns.length ? (trns[index] ?? 255) : 255;
    } else {
      const grey = lines[s] ?? 0;
      rgba[o] = grey;
      rgba[o + 1] = grey;
      rgba[o + 2] = grey;
      rgba[o + 3] = head.colourType === 4 ? (lines[s + 1] ?? 0) : key && key[0] === grey ? 0 : 255;
    }
  }
  return { width: head.width, height: head.height, rgba };
}
