import { PHOTO_MAX_BYTES, PHOTO_MAX_SIDE_PX, PHOTO_MIN_SIDE_PX, type PhotoType } from '@sap/shared';

/**
 * What the photo check accepts before any model sees a picture (step 37): a PNG or a WebP (lossy, lossless
 * or extended), read from its own bytes (the declared type must agree), at most `PHOTO_MAX_BYTES`, each
 * side between `PHOTO_MIN_SIDE_PX` and `PHOTO_MAX_SIDE_PX` (the photo tool draws at most 1280 px).
 */
export interface Picture {
  type: PhotoType;
  width: number;
  height: number;
}

export type PictureProblem = 'empty' | 'too-big' | 'not-a-picture' | 'size';

const ascii = (bytes: Uint8Array, from: number, length: number): string => String.fromCharCode(...bytes.subarray(from, from + length));
const u16le = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16);
const u32le = (b: Uint8Array, at: number): number => (u24le(b, at) | ((b[at + 3] ?? 0) << 24)) >>> 0;
const u32be = (b: Uint8Array, at: number): number => (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readPng(b: Uint8Array): Picture | null {
  if (b.length < 45 || PNG_SIGNATURE.some((byte, i) => b[i] !== byte)) return null;
  if (u32be(b, 8) !== 13 || ascii(b, 12, 4) !== 'IHDR') return null;
  // The last chunk is IEND (length 0, then its CRC).
  if (ascii(b, b.length - 8, 4) !== 'IEND' || u32be(b, b.length - 12) !== 0) return null;
  return { type: 'image/png', width: u32be(b, 16), height: u32be(b, 20) };
}

function readWebp(b: Uint8Array): Picture | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  if (u32le(b, 4) + 8 !== b.length) return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8 ') {
    // A key frame: its start code, then 14-bit width and height.
    if (((b[20] ?? 1) & 1) !== 0 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { type: 'image/webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const [b1 = 0, b2 = 0, b3 = 0, b4 = 0] = b.subarray(21, 25);
    return { type: 'image/webp', width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
  }
  if (chunk === 'VP8X') return { type: 'image/webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
  return null;
}

/** The picture these bytes are, or why not. */
export function readPicture(bytes: Uint8Array): Picture | { problem: PictureProblem } {
  if (bytes.length === 0) return { problem: 'empty' };
  if (bytes.length > PHOTO_MAX_BYTES) return { problem: 'too-big' };
  const picture = readPng(bytes) ?? readWebp(bytes);
  if (!picture) return { problem: 'not-a-picture' };
  const sides = [picture.width, picture.height];
  if (sides.some((side) => !Number.isInteger(side) || side < PHOTO_MIN_SIDE_PX || side > PHOTO_MAX_SIDE_PX)) return { problem: 'size' };
  return picture;
}

/** Lower-case hex SHA-256 of the bytes (the bucket key's name). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Base64 of the bytes, in slices (a 200 KB picture in one `fromCharCode` call would overflow the stack). */
export function base64Of(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}
