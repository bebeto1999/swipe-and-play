import { describe, expect, it } from 'vitest';
import { blank } from './pixels';
import { decodeWebp, encodeWebp, fixRiff, riffIssue } from './webp';

// The WebP framing (v2.0 step 8): ffmpeg's webp muxer writing to a pipe leaves the RIFF size at 0 and appends the
// four size bytes at the end once a file outgrows its 32 KB buffer, and Chromium refuses that file (two generated
// atlases of step 8 were such files until `fixRiff`; `packs:check` now names a broken framing).

/** A noisy image that compresses to well over 32 KB losslessly. */
function noisy(w: number, h: number) {
  const img = blank(w, h);
  let seed = 7;
  for (let i = 0; i < w * h; i += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    img.rgba.set([seed & 255, (seed >>> 8) & 255, (seed >>> 16) & 255, 255], i * 4);
  }
  return img;
}

describe('encodeWebp framing', () => {
  it('writes a whole RIFF header for a file over 32 KB, and the pixels come back', () => {
    const img = noisy(256, 256);
    const bytes = encodeWebp(img);
    expect(bytes.length).toBeGreaterThan(64 * 1024);
    expect(riffIssue(bytes)).toBeNull();
    expect(Buffer.from(decodeWebp(bytes).rgba).equals(Buffer.from(img.rgba))).toBe(true);
  });

  it('mends a broken framing (size 0, four stray bytes after the last chunk) and leaves a whole file alone', () => {
    const good = encodeWebp(noisy(64, 64));
    const broken = new Uint8Array(good.length + 4);
    broken.set(good);
    new DataView(broken.buffer).setUint32(4, 0, true);
    broken.set([1, 2, 3, 4], good.length);
    expect(riffIssue(broken)).toMatch(/RIFF header says 8 bytes/);
    const mended = fixRiff(broken);
    expect(Buffer.from(mended).equals(Buffer.from(good))).toBe(true);
    expect(fixRiff(good)).toBe(good);
  });
});
