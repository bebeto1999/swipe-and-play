import { describe, expect, it } from 'vitest';
import {
  CRISP_TARGET_PX,
  DRAWING_LOOKS,
  DRAWING_PALETTE,
  TRANSPARENT,
  adler32,
  blankDrawing,
  crc32,
  crispScale,
  dataUrlBytesOf,
  decodeDrawing,
  drawingDataUrl,
  drawingPixelsOf,
  drawingProblem,
  drawingRgba,
  encodeDrawing,
  hexRgb,
  isPixelArtSize,
  paletteIndexOf,
  pngOf,
  quantizeToPalette,
  scaleNearest,
  storedZlib,
} from './index';

/** A drawing with a few known pixels. */
function sample(size = 32) {
  const drawing = blankDrawing(size);
  drawing.pixels[0] = 0;
  drawing.pixels[1] = 5;
  drawing.pixels[size + 2] = DRAWING_PALETTE.length - 1;
  drawing.pixels[size * size - 1] = 3;
  return drawing;
}

/** An RGBA PNG (stored deflate, filter 0) of these pixels. */
function rgbaPng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  return pngOf({ width, height, colourType: 6 }, raw);
}

describe('the palette', () => {
  it('is every look’s eleven colours, each once, as lower-case hex', () => {
    expect(DRAWING_LOOKS).toHaveLength(8);
    for (const look of DRAWING_LOOKS) expect(look.colours).toHaveLength(11);
    expect(new Set(DRAWING_PALETTE).size).toBe(DRAWING_PALETTE.length);
    for (const colour of DRAWING_PALETTE) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    // Shared colours (#ffffff, #ffd166...) appear once.
    expect(DRAWING_PALETTE.length).toBeLessThan(88);
    expect(DRAWING_PALETTE.length).toBeLessThan(255);
  });

  it('finds a colour’s place, and nothing off the palette', () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[7] as string);
    expect(paletteIndexOf(r, g, b)).toBe(7);
    expect(paletteIndexOf(1, 2, 3)).toBe(-1);
  });
});

describe('the PNG checks', () => {
  it('crc32 and adler32 match the known values', () => {
    expect((crc32(new TextEncoder().encode('IEND')) ^ 0xffffffff) >>> 0).toBe(0xae426082);
    expect(adler32(new TextEncoder().encode('Wikipedia'))).toBe(0x11e60398);
  });

  it('stored zlib splits long data into blocks of at most 65535 bytes', () => {
    const raw = new Uint8Array(70_000).map((_, i) => i & 255);
    const zlib = storedZlib(raw);
    expect(zlib.length).toBe(2 + 5 * 2 + raw.length + 4);
    expect(zlib[2]).toBe(0);
    expect(zlib[2 + 5 + 65535]).toBe(1);
  });
});

describe('encodeDrawing and decodeDrawing', () => {
  it('writes the same bytes for the same pixels, and reads them back exactly', () => {
    const drawing = sample();
    const bytes = encodeDrawing(drawing);
    expect(Array.from(encodeDrawing(sample()))).toEqual(Array.from(bytes));
    const decoded = decodeDrawing(bytes);
    if ('problem' in decoded) throw new Error(decoded.problem);
    expect([decoded.width, decoded.height]).toEqual([32, 32]);
    const back = drawingPixelsOf(decoded);
    expect(back && Array.from(back.pixels)).toEqual(Array.from(drawing.pixels));
    expect(decoded.rgba[3]).toBe(255);
    expect(decoded.rgba[2 * 4 + 3]).toBe(0);
  });

  it('keeps a 64 by 64 drawing small (indexed, one block)', () => {
    const bytes = encodeDrawing(sample(64));
    expect(bytes.length).toBeLessThan(5000);
    expect(drawingProblem(bytes)).toBeNull();
  });

  it('reads RGBA and every scanline filter', () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[2] as string);
    const width = 8;
    const height = 8;
    const rows: number[] = [];
    // Each row its own filter (0 to 4), the pixels encoded against it by hand.
    const plain = (x: number, y: number): [number, number, number, number] => ((x + y) % 2 ? [r, g, b, 255] : [0, 0, 0, 0]);
    const line = (y: number) => Array.from({ length: width }, (_, x) => plain(x, y)).flat();
    for (let y = 0; y < height; y += 1) {
      const filter = y % 5;
      const now = line(y);
      const up = y > 0 ? line(y - 1) : new Array(width * 4).fill(0);
      rows.push(filter);
      for (let i = 0; i < now.length; i += 1) {
        const left = i >= 4 ? (now[i - 4] ?? 0) : 0;
        const above = up[i] ?? 0;
        const corner = i >= 4 ? (up[i - 4] ?? 0) : 0;
        const p = left + above - corner;
        const paeth = Math.abs(p - left) <= Math.abs(p - above) && Math.abs(p - left) <= Math.abs(p - corner) ? left : Math.abs(p - above) <= Math.abs(p - corner) ? above : corner;
        const predicted = [0, left, above, (left + above) >> 1, paeth][filter] ?? 0;
        rows.push(((now[i] ?? 0) - predicted) & 255);
      }
    }
    const bytes = pngOf({ width, height, colourType: 6 }, Uint8Array.from(rows));
    const decoded = decodeDrawing(bytes);
    if ('problem' in decoded) throw new Error(decoded.problem);
    expect(Array.from(decoded.rgba)).toEqual(Array.from({ length: height }, (_, y) => line(y)).flat());
    expect(drawingProblem(bytes)).toBeNull();
  });
});

describe('drawingProblem: what a drawing may be', () => {
  it('takes the tool’s PNG of 32 or 64', () => {
    expect(drawingProblem(encodeDrawing(sample(32)))).toBeNull();
    expect(drawingProblem(encodeDrawing(sample(64)))).toBeNull();
  });

  it('refuses a picture over 64 pixels a side', () => {
    expect(drawingProblem(encodeDrawing(blankDrawing(65)))).toMatch(/8 to 64 pixels/);
    expect(drawingProblem(encodeDrawing(blankDrawing(4)))).toMatch(/8 to 64 pixels/);
  });

  it('refuses a colour off the palette, and a half see-through pixel', () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[0] as string);
    expect(drawingProblem(rgbaPng(16, 16, () => [r, g, b, 255]))).toBeNull();
    expect(drawingProblem(rgbaPng(16, 16, (x) => (x === 3 ? [r, g, (b + 1) & 255, 255] : [r, g, b, 255])))).toMatch(/off the library palette/);
    expect(drawingProblem(rgbaPng(16, 16, (x) => (x === 3 ? [r, g, b, 128] : [0, 0, 0, 0])))).toMatch(/off the library palette/);
  });

  it('refuses a photo dressed as a drawing: compressed, or not a PNG at all', () => {
    const bytes = encodeDrawing(sample(16));
    // The same PNG with its IDAT's first deflate block marked compressed (and the CRC made right again).
    const idat = bytes.findIndex((_, i) => bytes[i] === 0x49 && bytes[i + 1] === 0x44 && bytes[i + 2] === 0x41 && bytes[i + 3] === 0x54);
    const forged = Uint8Array.from(bytes);
    forged[idat + 4 + 2] = 0x03;
    const length = (forged[idat - 4]! << 24) | (forged[idat - 3]! << 16) | (forged[idat - 2]! << 8) | forged[idat - 1]!;
    const crc = (crc32(forged.subarray(idat, idat + 4 + length)) ^ 0xffffffff) >>> 0;
    forged.set([(crc >>> 24) & 255, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255], idat + 4 + length);
    expect(drawingProblem(forged)).toMatch(/compressed/);
    expect(drawingProblem(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('not a PNG');
    // A flipped byte breaks a chunk's CRC.
    const broken = Uint8Array.from(bytes);
    broken[40] = (broken[40] ?? 0) ^ 1;
    expect(drawingProblem(broken)).toMatch(/broken|kind/);
  });
});

describe('data URLs', () => {
  it('round-trips a drawing through its data URL', () => {
    const bytes = encodeDrawing(sample());
    const data = drawingDataUrl(bytes);
    expect(data.startsWith('data:image/png;base64,')).toBe(true);
    expect(Array.from(dataUrlBytesOf(data) ?? [])).toEqual(Array.from(bytes));
    expect(dataUrlBytesOf('/library/x.svg')).toBeNull();
  });
});

describe('crisp scaling', () => {
  it('names pixel art by its size and scales by whole factors towards the target', () => {
    expect(isPixelArtSize(32, 32)).toBe(true);
    expect(isPixelArtSize(64, 64)).toBe(true);
    expect(isPixelArtSize(65, 40)).toBe(false);
    expect(crispScale(32, 32)).toBe(CRISP_TARGET_PX / 32);
    expect(crispScale(64, 64)).toBe(8);
    expect(crispScale(48, 20)).toBe(10);
    expect(crispScale(1000, 10)).toBe(1);
  });

  it('scaleNearest turns every pixel into a block of its own colour, nothing blended', () => {
    const rgba = Uint8Array.from([255, 0, 0, 255, 0, 0, 255, 0]);
    const out = scaleNearest(rgba, 2, 1, 3);
    expect(out.length).toBe(6 * 3 * 4);
    for (let y = 0; y < 3; y += 1) {
      for (let x = 0; x < 6; x += 1) {
        const at = (y * 6 + x) * 4;
        expect(Array.from(out.subarray(at, at + 4))).toEqual(x < 3 ? [255, 0, 0, 255] : [0, 0, 255, 0]);
      }
    }
  });

  it('drawingRgba paints the palette colours and leaves transparent pixels clear', () => {
    const drawing = blankDrawing(8);
    drawing.pixels[9] = 4;
    const rgba = drawingRgba(drawing);
    expect(Array.from(rgba.subarray(36, 40))).toEqual([...hexRgb(DRAWING_PALETTE[4] as string), 255]);
    expect(rgba[3]).toBe(0);
  });
});

describe('quantizeToPalette', () => {
  it('takes the nearest library colour and drops what is under half opaque', () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[10] as string);
    const rgba = Uint8Array.from([r + 1, g, b, 255, 10, 10, 10, 40]);
    const out = quantizeToPalette(rgba, 2, 1);
    expect(out.pixels[0]).toBe(10);
    expect(out.pixels[1]).toBe(TRANSPARENT);
  });

  it('keeps to one look’s colours when asked', () => {
    const look = [0, 1, 2];
    const out = quantizeToPalette(Uint8Array.from([255, 255, 255, 255]), 1, 1, look);
    expect(look).toContain(out.pixels[0]);
  });
});
