import { checkFrame, measureArt } from '@sap/deck/art';
import { describe, expect, it } from 'vitest';
import { hardenAlpha, quantize } from './pixels';
import { layerFrom } from './fromSheets';
import { cutCell, cutSheet, despeckle, extractPalette, fitFrame, fitScale, keyMask, measureKey, mirror, scaleArea, stretchFrame, SPRITE_FILL } from './sheetcut';
import { INK, box, disc, peak, px, sheetOf, type Rgb } from './testSheets';
import { blank } from './pixels';

// The sheet pipeline of v2.0 step 8 on synthetic sheets: the key measured or the alpha used, the cells found by the
// pieces' centres, specks and drawn grid lines dropped, the key's spill cleaned off the rim, area averaging down
// (never up), the palette by median cut, the despeckle, the layers, and the frames passing the art spec.

const MAGENTA: Rgb = [255, 0, 255];
const YELLOW: Rgb = [255, 210, 63];
const TEAL: Rgb = [43, 181, 168];
const CORAL: Rgb = [255, 122, 89];

/** A 1024 sheet (256 cells): a disc in cell 1, a smaller disc off-centre in cell 2, a tile in cell 3, a peak in cell 16. */
function sheet(background: Rgb | null) {
  const s = sheetOf(1024, background);
  disc(s, 128, 128, 100, YELLOW, 8);
  disc(s, 256 + 100, 140, 60, TEAL, 6);
  box(s, 512 + 28, 28, 200, 200, CORAL, 8);
  peak(s, 768 + 128, 1024 - 30, 180, 190, TEAL, 6);
  return s;
}

describe('cutSheet', () => {
  it('measures a key colour sheet, finds the art by cell and leaves the empty cells empty', () => {
    const s = sheet(MAGENTA);
    const cut = cutSheet(s, '#ff00ff');
    expect(cut.alpha).toBe(false);
    expect(cut.key).toEqual([255, 0, 255]);
    expect(cut.drift).toBe(0);
    expect(cut.cells.filter((c) => c.box).map((c) => c.index)).toEqual([0, 1, 2, 15]);
    const first = cut.cells[0]!.box!;
    expect(first.x1 - first.x0 + 1).toBeGreaterThanOrEqual(200);
    expect(first.x1 - first.x0 + 1).toBeLessThanOrEqual(203);
    expect(cut.cells[0]!.touchesBorder).toBe(false);
  });

  it('keys a see-through sheet by its alpha (as the provider returned every step 8 sheet)', () => {
    const s = sheet(null);
    const key = measureKey(s, '#ff00ff');
    expect(key.alpha).toBe(true);
    const cut = cutSheet(s, '#ff00ff');
    expect(cut.alpha).toBe(true);
    expect(cut.cells.filter((c) => c.box).map((c) => c.index)).toEqual([0, 1, 2, 15]);
  });

  it('refuses a sheet whose background is neither the key nor see-through', () => {
    expect(() => cutSheet(sheet([30, 200, 30]), '#ff00ff')).toThrow(/not the key/);
  });

  it('drops specks and drawn grid lines, and gives a piece to the cell its centre is in', () => {
    const s = sheet(MAGENTA);
    // A speck in cell 6 and a grid line along the first column boundary.
    disc(s, 256 + 128, 256 + 128, 2, INK, 2);
    for (let y = 0; y < 1024; y += 1) for (let x = 255; x < 258; x += 1) s.rgba.set([20, 20, 19, 255], (y * 1024 + x) * 4);
    // A piece that crosses into cell 5 but whose centre is in cell 1's column 0, row 1.
    disc(s, 120, 256 + 20, 40, CORAL, 6);
    const cut = cutSheet(s, '#ff00ff');
    expect(cut.dropped.lines).toBe(1);
    expect(cut.dropped.specks).toBeGreaterThanOrEqual(1);
    expect(cut.cells[5]!.box).toBeNull();
    expect(cut.cells[4]!.box).not.toBeNull();
    expect(cut.cells[4]!.touchesBorder).toBe(true);
  });

  it('cleans the key spill off the rim: no pink at the edge of a cut, scaled and hardened frame', () => {
    const s = sheet(MAGENTA);
    const cut = cutSheet(s, '#ff00ff');
    const art = cutCell(s, cut, cut.cells[0]!)!;
    // Every opaque pixel of the cut is the art's (ink or yellow), none the key's blend.
    for (let i = 0; i < art.rgba.length; i += 4) {
      if ((art.rgba[i + 3] ?? 0) < 255) continue;
      const pinkish = (art.rgba[i] ?? 0) > 150 && (art.rgba[i + 1] ?? 0) < 90 && (art.rgba[i + 2] ?? 0) > 150;
      expect(pinkish).toBe(false);
    }
    const frame = hardenAlpha(fitFrame(art, 128, 128, fitScale(art.width, art.height, 128)));
    expect(measureArt(frame).edgeClear).toBe(true);
    // The anti-aliased rim is back (partial pixels next to the opaque body), and its colour is ink-dark.
    let rim = 0;
    for (let i = 0; i < frame.rgba.length; i += 4) {
      const a = frame.rgba[i + 3] ?? 0;
      if (a > 8 && a < 248) {
        rim += 1;
        expect((frame.rgba[i] ?? 0) + (frame.rgba[i + 2] ?? 0)).toBeLessThan(200);
      }
    }
    expect(rim).toBeGreaterThan(50);
  });
});

describe('scaleArea, fitFrame, stretchFrame', () => {
  it('averages areas with premultiplied alpha and never scales up', () => {
    const img = blank(2, 2);
    img.rgba.set([255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 0, 0, 255, 0, 0]);
    const one = scaleArea(img, 1, 1);
    // Half covered: alpha 128; the clear pixels' colours never bleed in (red and blue only).
    expect(px(one, 0, 0)).toEqual([128, 0, 128, 128]);
    expect(() => scaleArea(img, 3, 3)).toThrow(/down only/);
    expect(() => fitFrame(img, 256, 256, 2)).toThrow(/scaled up/);
    expect(() => stretchFrame(img, 128, 128)).toThrow(/too small/);
  });

  it('centres a sprite at the margin and stretches a tile to its edges', () => {
    const s = sheet(MAGENTA);
    const cut = cutSheet(s, '#ff00ff');
    const sprite = cutCell(s, cut, cut.cells[0]!)!;
    expect(fitScale(sprite.width, sprite.height, 128)).toBeCloseTo((128 * SPRITE_FILL) / Math.max(sprite.width, sprite.height), 6);
    // A 200 pixel cut is too small for a 256 hero at the margin: the sheet would be scaled up, so it is refused.
    expect(() => fitFrame(sprite, 256, 256, fitScale(sprite.width, sprite.height, 256))).toThrow(/scaled up/);
    const frame = hardenAlpha(fitFrame(sprite, 128, 128, fitScale(sprite.width, sprite.height, 128)));
    const m = measureArt(frame);
    expect(m.edgeClear).toBe(true);
    const tile = hardenAlpha(stretchFrame(cutCell(s, cut, cut.cells[2]!)!, 128, 128));
    expect(px(tile, 0, 0)[3]).toBe(255);
    expect(px(tile, 127, 127)[3]).toBe(255);
    expect(px(tile, 64, 64).slice(0, 3)).toEqual([...CORAL]);
  });
});

describe('extractPalette, despeckle', () => {
  it('finds the flat colours of noisy art, folds near ones, darkest first', () => {
    const img = blank(64, 64);
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        const base: Rgb = x < 20 ? INK : x < 42 ? YELLOW : TEAL;
        const n = ((x * 7 + y * 13) % 5) - 2;
        img.rgba.set([base[0] + n, base[1] + n, base[2] + n, 255], (y * 64 + x) * 4);
      }
    }
    const palette = extractPalette([img], 32, 16);
    expect(palette.length).toBe(3);
    expect(palette[0]).toMatch(/^#1[0-9a-f]1[0-9a-f]1[0-9a-f]$/);
    const snapped = quantize(img, palette);
    expect(new Set(Array.from({ length: 64 * 64 }, (_, i) => px(snapped, i % 64, Math.floor(i / 64)).join())).size).toBe(3);
  });

  it('folds a lone pixel into its neighbours and leaves edges alone', () => {
    const img = blank(5, 5);
    for (let i = 0; i < 25; i += 1) img.rgba.set([10, 10, 10, 255], i * 4);
    img.rgba.set([200, 0, 0, 255], (2 * 5 + 2) * 4);
    img.rgba.set([0, 200, 0, 255], 0);
    const clean = despeckle(img);
    expect(px(clean, 2, 2)).toEqual([10, 10, 10, 255]);
    expect(px(clean, 0, 0)).toEqual([0, 200, 0, 255]);
  });
});

describe('layerFrom', () => {
  it('lays copies of the scenery across 512 without crossing an edge, mirrored in turn, over the far band', () => {
    const s = sheet(MAGENTA);
    const cut = cutSheet(s, '#ff00ff');
    const art = cutCell(s, cut, cut.cells[15]!)!;
    const layer = layerFrom(art, 'far', { height: 150, copies: 2, band: { top: 900, colour: '#2bb5a8' } });
    expect([layer.width, layer.height]).toEqual([512, 1024]);
    for (let y = 0; y < 900; y += 1) {
      expect(px(layer, 0, y)[3]).toBe(0);
      expect(px(layer, 511, y)[3]).toBe(0);
    }
    expect(px(layer, 0, 1000)).toEqual([43, 181, 168, 255]);
    expect(px(layer, 256, 400)[3]).toBe(0);
    expect(mirror(mirror(art)).rgba).toEqual(art.rgba);
    expect(checkFrame(layer, 'layer').issues).toEqual([]);
    expect(() => layerFrom(art, 'near', { height: 900, copies: 1 })).toThrow(/too small/);
  });
});

describe('keyMask', () => {
  it('is art where far from the key, background where near it or see-through', () => {
    const s = sheetOf(4, MAGENTA);
    s.rgba.set([240, 20, 240, 255], 0);
    s.rgba.set([20, 20, 19, 255], 4);
    s.rgba.set([20, 20, 19, 40], 8);
    expect(Array.from(keyMask(s, [255, 0, 255]).subarray(0, 4))).toEqual([0, 1, 0, 0]);
    expect(Array.from(keyMask(s, null).subarray(0, 4))).toEqual([1, 1, 0, 1]);
  });
});
