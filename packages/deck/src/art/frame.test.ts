import { describe, expect, it } from 'vitest';
import { checkFrame, cutFrame, isClear, offPaletteShare } from './frame';
import type { RgbaImage } from './image';
import { ART_SLOTS, ART_SLOT_KINDS, PALETTE_SLACK } from './spec';
import { celSprite, flatSprite, gradientSprite, paint, SPRITES } from './testSprites';

// Every rule of the art spec on one frame (v2.0 step 6): size, bytes, clear edge, something there, the palette, and
// the baked-light heuristic's problems, each with its code and plain words.
const PALETTE = ['#141413', '#c8f03a', '#96ba28', '#fffdf8'];
const codes = (image: RgbaImage, kind: Parameters<typeof checkFrame>[1], options?: Parameters<typeof checkFrame>[2]) => checkFrame(image, kind, options).issues.map((i) => i.code);

describe('checkFrame', () => {
  it('passes a flat or cel frame of the slot’s size, on its pack’s palette', () => {
    for (const kind of ['hero', 'enemy'] as const) {
      expect(codes(flatSprite(256), kind, { bytes: 9000, palette: PALETTE })).toEqual([]);
      expect(codes(celSprite(256), kind, { palette: PALETTE })).toEqual([]);
    }
    for (const kind of ['prop', 'tile', 'fx'] as const) expect(codes(celSprite(128), kind, { palette: PALETTE })).toEqual([]);
    expect(codes(flatSprite(64), 'ui', { palette: PALETTE })).toEqual([]);
  });

  it('wants the slot’s fixed size, and says it in words (nothing else is measured on a wrong size)', () => {
    const check = checkFrame(flatSprite(128), 'hero');
    expect(check.issues).toEqual([{ code: 'size', message: 'a hero frame is 256 by 256 pixels, this one is 128 by 128' }]);
    expect(check.light).toBeUndefined();
    expect(codes(flatSprite(256), 'ui')).toEqual(['size']);
  });

  it('holds a frame that is its own file to the slot’s byte cap', () => {
    const check = checkFrame(flatSprite(64), 'ui', { bytes: ART_SLOTS.ui.maxBytes + 1 });
    expect(check.issues.map((i) => i.code)).toEqual(['bytes']);
    expect(check.issues[0]?.message).toBe('a ui bit frame weighs at most 12 KB (12288 bytes), this one weighs 12289 bytes');
    expect(codes(flatSprite(64), 'ui', { bytes: ART_SLOTS.ui.maxBytes })).toEqual([]);
  });

  it('a sprite keeps a clear pixel all round; a tile and a layer may run to their edges', () => {
    const full = paint(128, [() => [120, 200, 60, 1]]);
    expect(codes(full, 'prop')).toEqual(['edge']);
    expect(codes(full, 'tile')).toEqual([]);
    const layer = paint(64, [() => [120, 200, 60, 1]]);
    expect(codes({ ...layer, width: 64, height: 64 }, 'layer')).toEqual(['size']);
  });

  it('an empty frame is refused as empty', () => {
    const empty: RgbaImage = { width: 128, height: 128, rgba: new Uint8ClampedArray(128 * 128 * 4) };
    expect(codes(empty, 'prop')).toEqual(['empty']);
  });

  it('holds the flat patches to the pack’s palette, with a little slack for a keyed edge', () => {
    expect(codes(celSprite(256), 'hero', { palette: ['#141413', '#c8f03a', '#fffdf8', '#000000'] })).toEqual(['palette']);
    const share = offPaletteShare(celSprite(256), ['#141413', '#c8f03a', '#fffdf8', '#000000']);
    expect(share).toBeGreaterThan(PALETTE_SLACK);
    expect(offPaletteShare(celSprite(256), PALETTE)).toBe(0);
    // Without a palette (an upload outside any pack) the rule does not apply.
    expect(checkFrame(celSprite(256), 'hero').offPalette).toBeUndefined();
  });

  it('carries the heuristic’s problems with their words; a layer skips the shading rules', () => {
    const check = checkFrame(gradientSprite(256), 'hero');
    expect(check.issues).toEqual([{ code: 'soft-shading', message: expect.stringContaining('soft shading') }]);
    expect(codes(SPRITES.glow(128), 'fx')).toEqual(['glow']);
    expect(codes(SPRITES['hard-shadow'](256), 'enemy')).toEqual(['drop-shadow']);
    const sky = paint(512, [(_, y) => [Math.round(140 + 100 * y), Math.round(200 + 40 * y), 250, 1]]);
    const tall: RgbaImage = { width: 512, height: 1024, rgba: new Uint8ClampedArray(512 * 1024 * 4) };
    tall.rgba.set(sky.rgba);
    tall.rgba.set(sky.rgba, sky.rgba.length);
    expect(codes(tall, 'layer')).toEqual([]);
  });

  it('every kind has a label, a hint and a size the check names', () => {
    for (const kind of ART_SLOT_KINDS) {
      const spec = ART_SLOTS[kind];
      const wrong: RgbaImage = { width: spec.w + 1, height: spec.h, rgba: new Uint8ClampedArray((spec.w + 1) * spec.h * 4) };
      expect(checkFrame(wrong, kind).issues[0]?.message).toContain(`${spec.w} by ${spec.h}`);
    }
  });
});

describe('cutFrame and isClear', () => {
  it('cuts a cell out of an atlas pixel for pixel', () => {
    const atlas: RgbaImage = { width: 4, height: 2, rgba: Uint8ClampedArray.from({ length: 32 }, (_, i) => i) };
    expect(Array.from(cutFrame(atlas, 2, 0, 2, 2).rgba)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 24, 25, 26, 27, 28, 29, 30, 31]);
    expect(isClear({ width: 1, height: 1, rgba: Uint8ClampedArray.from([255, 255, 255, 0]) })).toBe(true);
    expect(isClear(cutFrame(atlas, 2, 0, 2, 2))).toBe(false);
  });
});
