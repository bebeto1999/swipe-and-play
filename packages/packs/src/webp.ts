import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readPngHeader, type RgbaImage } from '@sap/deck/art';

/**
 * Lossless WebP through ffmpeg-static's libwebp (v2.0 step 7): the atlases are encoded from raw RGBA and decoded
 * back the same way, so the pixels the checker reads are the pixels that ship. No WebP library in the repo: ffmpeg
 * is already a dev dependency (the clip recorder).
 */
const require = createRequire(import.meta.url);

let binary: string | null = null;
/** The ffmpeg binary's path. */
export function ffmpegPath(): string {
  if (binary) return binary;
  const found = require('ffmpeg-static') as string | null;
  if (!found) throw new Error('ffmpeg-static has no binary for this platform');
  binary = found;
  return found;
}

function run(args: string[], input: Uint8Array): Uint8Array {
  const result = spawnSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { input, maxBuffer: 256 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`ffmpeg failed (${result.status}): ${result.stderr.toString('utf8').trim()}`);
  return new Uint8Array(result.stdout);
}

/**
 * A WebP file's RIFF framing made whole (v2.0 step 8): ffmpeg's webp muxer, writing to a pipe it cannot seek back
 * on, leaves the RIFF size at 0 and appends the four size bytes at the end once a file outgrows its 32 KB buffer
 * (Chromium refuses such a file; ffmpeg itself reads it). The chunks are walked by their own sizes, anything after
 * the last whole chunk dropped, and the RIFF size written; a whole file comes back unchanged.
 */
export function fixRiff(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP') return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = 12;
  while (end + 8 <= bytes.length) {
    const size = view.getUint32(end + 4, true);
    const next = end + 8 + size + (size & 1);
    if (next > bytes.length) break;
    end = next;
  }
  if (end === bytes.length && view.getUint32(4, true) === bytes.length - 8) return bytes;
  const out = bytes.slice(0, end);
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(4, end - 8, true);
  return out;
}

/** What is wrong with a WebP file's RIFF framing for a browser (its size field against the file's length), or null. */
export function riffIssue(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return 'not a WebP file';
  const said = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8;
  return said === bytes.length ? null : `the RIFF header says ${said} bytes, the file has ${bytes.length}: a browser refuses it`;
}

/** RGBA to a lossless WebP file (its RIFF framing made whole: `fixRiff`). */
export function encodeWebp(image: RgbaImage): Uint8Array {
  const { width, height } = image;
  return fixRiff(run(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', '-quality', '100', '-f', 'webp', 'pipe:1'], new Uint8Array(image.rgba.buffer, image.rgba.byteOffset, image.rgba.byteLength)));
}

/** A WebP file's size (from its header) without decoding it. */
export function webpSize(bytes: Uint8Array): { width: number; height: number } | null {
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 30 || text(0) !== 'RIFF' || text(8) !== 'WEBP') return null;
  const chunk = text(12);
  if (chunk === 'VP8L') {
    const b0 = bytes[21] ?? 0;
    const b1 = bytes[22] ?? 0;
    const b2 = bytes[23] ?? 0;
    const b3 = bytes[24] ?? 0;
    return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
  }
  if (chunk === 'VP8X') return { width: 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16)), height: 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16)) };
  if (chunk === 'VP8 ') return { width: ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff, height: ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff };
  return null;
}

/** A WebP file to RGBA (its header gives the size; ffmpeg gives the pixels). */
export function decodeWebp(bytes: Uint8Array): RgbaImage {
  const size = webpSize(bytes);
  if (!size) throw new Error('not a WebP file');
  const raw = run(['-f', 'webp_pipe', '-i', 'pipe:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], bytes);
  if (raw.length !== size.width * size.height * 4) throw new Error(`decoded ${raw.length} bytes for ${size.width} by ${size.height}`);
  return { width: size.width, height: size.height, rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength) };
}

/**
 * A provider's sheet (PNG or WebP, any bit depth or interlace) to RGBA through ffmpeg (v2.0 step 8): the size from the
 * file's header, the pixels from ffmpeg, so a 2048 sheet is read whole (the art spec's own PNG reader stops at 2048 by
 * 2048 and 8 bits, as an upload must).
 */
export function decodeImage(bytes: Uint8Array): RgbaImage {
  const png = readPngHeader(bytes);
  const size = png ? { width: png.width, height: png.height } : webpSize(bytes);
  if (!size) throw new Error('not a PNG or WebP file');
  const raw = run(['-f', png ? 'png_pipe' : 'webp_pipe', '-i', 'pipe:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], bytes);
  if (raw.length !== size.width * size.height * 4) throw new Error(`decoded ${raw.length} bytes for ${size.width} by ${size.height}`);
  return { width: size.width, height: size.height, rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength) };
}

/** Raw RGBA to a PNG file through ffmpeg (any size; the contact sheets and the saved cells). */
export function encodePngFile(image: RgbaImage): Uint8Array {
  return run(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${image.width}x${image.height}`, '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'], new Uint8Array(image.rgba.buffer, image.rgba.byteOffset, image.rgba.byteLength));
}

/** Any sound file ffmpeg reads (OGG, MP3, WAV) to the packs' WAV: 16 kHz mono 8-bit, at most `seconds` long, the last 50 ms faded. */
export function soundToWav(bytes: Uint8Array, seconds: number): Uint8Array {
  const fade = Math.max(0, seconds - 0.05);
  return run(['-i', 'pipe:0', '-t', String(seconds), '-af', `afade=t=out:st=${fade.toFixed(3)}:d=0.05`, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_u8', '-f', 'wav', 'pipe:1'], bytes);
}
