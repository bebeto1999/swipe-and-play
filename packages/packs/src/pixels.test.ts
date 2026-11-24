import { ALPHA_SOLID, measureArt, offPaletteShare, type RgbaImage } from '@sap/deck/art';
import { describe, expect, it } from 'vitest';
import { blank, blit, firstArtRow, flatColours, hardenAlpha, paletteFor, quantize } from './pixels';

// The pixel work of the pack builder (v2.0 step 7): hard alpha, the palette, the quantize.

/** A disc of `colour` with a translucent aura of `auraAlpha` around it, anti-aliased by one pixel ring. */
function discWithAura(size: number, colour: [number, number, number], auraAlpha: number): RgbaImage {
  const img = blank(size, size);
  const c = size / 2;
  const r = size * 0.3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const i = (y * size + x) * 4;
      let a = 0;
      let rgb: [number, number, number] = colour;
      if (d < r - 0.5) a = 255;
      else if (d < r + 0.5) a = Math.round(255 * (r + 0.5 - d));
      else if (d < size * 0.55) {
        a = auraAlpha;
        rgb = [255, 255, 0];
      }
      img.rgba[i] = rgb[0];
      img.rgba[i + 1] = rgb[1];
      img.rgba[i + 2] = rgb[2];
      img.rgba[i + 3] = a;
    }
  }
  return img;
}

const alphaAt = (img: RgbaImage, x: number, y: number) => img.rgba[(y * img.width + x) * 4 + 3] ?? 0;

describe('hardenAlpha', () => {
  it('drops a translucent aura but keeps the anti-aliased rim and the opaque body', () => {
    const img = discWithAura(64, [200, 40, 120], 70);
    expect(measureArt(img).edgeClear).toBe(false);
    const hard = hardenAlpha(img);
    // The aura's outer edge is gone; the body is opaque; a rim pixel next to the body stays partial.
    expect(alphaAt(hard, 2, 32)).toBe(0);
    expect(alphaAt(hard, 32, 32)).toBe(255);
    let partial = 0;
    let translucentOffRim = 0;
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        const a = alphaAt(hard, x, y);
        if (a === 0 || a === 255) continue;
        partial += 1;
        let nextToSolid = false;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && alphaAt(hard, x + dx, y + dy) === 255) nextToSolid = true;
        if (!nextToSolid) translucentOffRim += 1;
      }
    }
    expect(partial).toBeGreaterThan(20);
    expect(translucentOffRim).toBe(0);
    expect(measureArt(hard).edgeClear).toBe(true);
    expect(measureArt(hard).glow).toBe(0);
  });
});

describe('the palette and the quantize', () => {
  it('counts flat colours, starts the palette from the look’s own colours and fills it with the biggest blends, then snaps every opaque pixel to it', () => {
    const img = blank(32, 32);
    const paint = (x0: number, x1: number, rgb: [number, number, number]) => {
      for (let y = 0; y < 32; y += 1) for (let x = x0; x < x1; x += 1) img.rgba.set([...rgb, 255], (y * 32 + x) * 4);
    };
    paint(0, 12, [255, 0, 0]);
    paint(12, 20, [0, 255, 0]);
    paint(20, 32, [0, 0, 255]);
    const counts = flatColours(img);
    expect([...counts.keys()].map((c) => c.toString(16))).toEqual(['ff0000', 'ff00', 'ff']);
    const palette = paletteFor(['#ff0000', '#0000ff', '#FF0000'], counts, 3);
    expect(palette).toEqual(['#ff0000', '#0000ff', '#00ff00']);
    // Quantized to red and blue alone, the green band snaps to the nearest (red, the tie's first) and nothing is off.
    const two = ['#ff0000', '#0000ff'];
    const q = quantize(img, two);
    expect(offPaletteShare(img, two)).toBeGreaterThan(0.2);
    expect(offPaletteShare(q, two)).toBe(0);
    expect([...q.rgba.subarray((5 * 32 + 15) * 4, (5 * 32 + 15) * 4 + 4)]).toEqual([255, 0, 0, 255]);
    expect([...q.rgba.subarray((5 * 32 + 25) * 4, (5 * 32 + 25) * 4 + 4)]).toEqual([0, 0, 255, 255]);
    // The cap holds: no more than `max` colours even with more blends on offer.
    expect(paletteFor(['#000000'], counts, 2).length).toBe(2);
  });

  it('finds the first row with art, with one row of margin, and the height of a clear image', () => {
    const img = blank(8, 16);
    expect(firstArtRow(img)).toBe(16);
    img.rgba.set([10, 10, 10, 255], (9 * 8 + 3) * 4);
    expect(firstArtRow(img)).toBe(8);
    img.rgba.set([10, 10, 10, 200], (0 * 8 + 7) * 4);
    expect(firstArtRow(img)).toBe(0);
  });

  it('blits a frame into an atlas at a cell', () => {
    const atlas = blank(8, 8);
    const frame = blank(2, 2);
    frame.rgba.fill(255);
    blit(atlas, frame, 4, 6);
    expect(alphaAt(atlas, 4, 6)).toBe(ALPHA_SOLID + 7);
    expect(alphaAt(atlas, 5, 7)).toBe(255);
    expect(alphaAt(atlas, 3, 6)).toBe(0);
    expect(alphaAt(atlas, 6, 6)).toBe(0);
  });
});
