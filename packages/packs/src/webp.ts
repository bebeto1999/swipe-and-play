import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import type { RgbaImage } from '@sap/deck/art';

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

/** RGBA to a lossless WebP file. */
export function encodeWebp(image: RgbaImage): Uint8Array {
  const { width, height } = image;
  return run(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', '-quality', '100', '-f', 'webp', 'pipe:1'], new Uint8Array(image.rgba.buffer, image.rgba.byteOffset, image.rgba.byteLength));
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
