import { crc32, encodeDrawing, blankDrawing, pngOf } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, readPngHeader, PNG_MAX_PIXELS } from './png';
import { celSprite } from './testSprites';

// The art checks' PNG reader (v2.0 step 6): every 8-bit colour type, every row filter, compressed (the platform's
// deflate) or stored (the drawing tool's), and the refusals (interlaced, 16-bit, broken, a decompression bomb).

const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function chunk(kind: string, data: Uint8Array | number[]): number[] {
  const body = Uint8Array.from([...Array.from(kind, (c) => c.charCodeAt(0)), ...data]);
  return [...be(data.length), ...body, ...be((crc32(body) ^ 0xffffffff) >>> 0)];
}
async function deflate(raw: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([raw as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
/** A PNG from its IHDR fields and filtered scanlines, compressed. */
async function png(w: number, h: number, colourType: number, raw: Uint8Array, extra: number[] = [], depth = 8, interlace = 0): Promise<Uint8Array> {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be(w), ...be(h), depth, colourType, 0, 0, interlace]), ...extra, ...chunk('IDAT', await deflate(raw)), ...chunk('IEND', [])]);
}

describe('decodePng', () => {
  it('round-trips encodePng (RGBA, every row filtered Sub, deflated)', async () => {
    const image = celSprite(64);
    const bytes = await encodePng(image);
    expect(readPngHeader(bytes)).toEqual({ width: 64, height: 64, depth: 8, colourType: 6, interlace: 0 });
    const back = await decodePng(bytes);
    if ('problem' in back) throw new Error(back.problem);
    expect(back.width).toBe(64);
    expect(Array.from(back.rgba)).toEqual(Array.from(image.rgba));
  });

  it('undoes each of the five row filters', async () => {
    // 3 by 5 RGB: the same pixels written with filter 0, 1, 2, 3 and 4 on the five rows.
    const pixels = [
      [10, 20, 30, 40, 50, 60, 70, 80, 90],
      [15, 25, 35, 45, 55, 65, 75, 85, 95],
      [200, 100, 50, 210, 110, 60, 220, 120, 70],
      [5, 6, 7, 8, 9, 10, 11, 12, 13],
      [250, 240, 230, 220, 210, 200, 190, 180, 170],
    ];
    const paeth = (a: number, b: number, c: number) => {
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    };
    const raw: number[] = [];
    pixels.forEach((row, y) => {
      raw.push(y);
      row.forEach((v, x) => {
        const left = x >= 3 ? (row[x - 3] ?? 0) : 0;
        const up = y > 0 ? (pixels[y - 1]?.[x] ?? 0) : 0;
        const corner = x >= 3 && y > 0 ? (pixels[y - 1]?.[x - 3] ?? 0) : 0;
        const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][y] ?? 0;
        raw.push((v - predicted) & 255);
      });
    });
    const out = await decodePng(await png(3, 5, 2, Uint8Array.from(raw)));
    if ('problem' in out) throw new Error(out.problem);
    const rgb = Array.from(out.rgba).filter((_, i) => i % 4 !== 3);
    expect(rgb).toEqual(pixels.flat());
    expect(Array.from(out.rgba).filter((_, i) => i % 4 === 3)).toEqual(new Array<number>(15).fill(255));
  });

  it('reads grey, grey with alpha, indexed with tRNS, and RGB with a see-through key colour', async () => {
    const grey = await decodePng(await png(2, 1, 0, Uint8Array.from([0, 7, 200])));
    expect('problem' in grey ? grey : Array.from(grey.rgba)).toEqual([7, 7, 7, 255, 200, 200, 200, 255]);
    const greyAlpha = await decodePng(await png(1, 1, 4, Uint8Array.from([0, 90, 128])));
    expect('problem' in greyAlpha ? greyAlpha : Array.from(greyAlpha.rgba)).toEqual([90, 90, 90, 128]);
    const indexed = await decodePng(await png(2, 1, 3, Uint8Array.from([0, 0, 1]), [...chunk('PLTE', [1, 2, 3, 4, 5, 6]), ...chunk('tRNS', [0])]));
    expect('problem' in indexed ? indexed : Array.from(indexed.rgba)).toEqual([1, 2, 3, 0, 4, 5, 6, 255]);
    const keyed = await decodePng(await png(2, 1, 2, Uint8Array.from([0, 9, 9, 9, 1, 2, 3]), chunk('tRNS', [0, 9, 0, 9, 0, 9])));
    expect('problem' in keyed ? keyed : Array.from(keyed.rgba)).toEqual([9, 9, 9, 0, 1, 2, 3, 255]);
  });

  it('reads the drawing tool’s stored (uncompressed) PNG and the shared pngOf', async () => {
    const drawing = blankDrawing(32);
    drawing.pixels[0] = 3;
    const out = await decodePng(encodeDrawing(drawing));
    if ('problem' in out) throw new Error(out.problem);
    expect([out.width, out.height, out.rgba[3], out.rgba[7]]).toEqual([32, 32, 255, 0]);
    const rgba = await decodePng(pngOf({ width: 1, height: 1, colourType: 6 }, Uint8Array.from([0, 1, 2, 3, 4])));
    expect('problem' in rgba ? rgba : Array.from(rgba.rgba)).toEqual([1, 2, 3, 4]);
  });

  it('refuses what it does not read: not a PNG, interlaced, 16-bit, too many pixels, broken data', async () => {
    expect(await decodePng(new TextEncoder().encode('not a png at all, just some words'))).toEqual({ problem: 'not-png' });
    expect(await decodePng(await png(1, 1, 6, Uint8Array.from([0, 1, 2, 3, 4]), [], 8, 1))).toEqual({ problem: 'unsupported' });
    expect(await decodePng(await png(1, 1, 6, Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]), [], 16))).toEqual({ problem: 'unsupported' });
    expect(await decodePng(await png(4096, 4097, 6, Uint8Array.from([0])))).toEqual({ problem: 'too-large' });
    expect(4096 * 4097).toBeGreaterThan(PNG_MAX_PIXELS);
    // The scanlines are shorter than the header claims; a filter byte out of range; no IEND.
    expect(await decodePng(await png(4, 4, 6, Uint8Array.from([0, 1, 2])))).toEqual({ problem: 'broken' });
    expect(await decodePng(await png(1, 1, 6, Uint8Array.from([9, 1, 2, 3, 4])))).toEqual({ problem: 'broken' });
    const whole = await png(1, 1, 6, Uint8Array.from([0, 1, 2, 3, 4]));
    expect(await decodePng(whole.subarray(0, whole.length - 12))).toEqual({ problem: 'broken' });
    expect(await decodePng(await png(1, 1, 3, Uint8Array.from([0, 0])))).toEqual({ problem: 'broken' });
  });

  it('stops a decompression bomb at the size the header claims', async () => {
    // 8 by 8 RGBA claims 264 bytes of scanlines; the data inflates to a megabyte.
    const bomb = await png(8, 8, 6, new Uint8Array(1024 * 1024));
    expect(bomb.length).toBeLessThan(8 * 1024);
    expect(await decodePng(bomb)).toEqual({ problem: 'broken' });
  });
});
