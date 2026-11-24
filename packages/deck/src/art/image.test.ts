import { describe, expect, it } from 'vitest';
import { LIGHT_PROBLEM_WORDS, LIGHT_PROBLEMS, LIGHT_RULES, bakedLight, lumaOf, measureArt, type RgbaImage } from './image';
import { SPRITES, celSprite, flatSprite, gradientSprite, paint } from './testSprites';

// The baked-light heuristic (v2.0 step 6) on synthetic sprites drawn with anti-aliased edges, at the slot sizes
// (64 for UI bits, 128 for props, tiles and effects, 256 for heroes and enemies). Flat and cel pass; every
// baked-light finish is refused for the reason it shows. The library's own pictures: `library.test.ts`.
const SIZES = [64, 128, 256] as const;
const EXPECTED = {
  flat: [],
  cel: [],
  gradient: ['soft-shading'],
  sphere: ['soft-shading'],
  'soft-shadow': ['soft-shadow'],
  glow: ['glow'],
  'hard-shadow': ['drop-shadow'],
  'contact-shadow': ['soft-shadow'],
} as const;

describe('the baked-light heuristic on synthetic sprites', () => {
  for (const size of SIZES) {
    it(`at ${size} by ${size}: flat and cel pass, a gradient, a lit sphere, a glow, a soft, hard or contact shadow are refused`, () => {
      for (const [name, problems] of Object.entries(EXPECTED)) {
        const verdict = bakedLight(SPRITES[name as keyof typeof SPRITES](size));
        expect(verdict.problems, `${name} at ${size}: ${JSON.stringify(verdict.measures)}`).toEqual(problems);
      }
    });
  }

  it('a gradient cut into bands is refused: soft shading where the bands are narrow, too many tones where they are wide', () => {
    expect(bakedLight(SPRITES.stepped(128)).problems).toEqual(['soft-shading']);
    const wide = bakedLight(SPRITES.stepped(256));
    expect(wide.problems).toEqual(['stepped-light']);
    expect(wide.measures.tones).toBeGreaterThan(LIGHT_RULES.tonesMax);
    expect(wide.measures.soft).toBeLessThan(LIGHT_RULES.softMax);
  });

  it('keeps its margins on both sides (the numbers the art spec records)', () => {
    for (const size of SIZES) {
      for (const pass of [flatSprite(size), celSprite(size)]) {
        const m = measureArt(pass);
        expect(m.soft).toBeLessThan(LIGHT_RULES.softMax / 2);
        expect(m.tones).toBeLessThanOrEqual(LIGHT_RULES.tonesMax / 2);
        expect(m.glow).toBe(0);
        expect(m.shade).toBe(0);
        expect(m.shadow).toBeLessThan(LIGHT_RULES.shadowMax / 2);
      }
      expect(measureArt(gradientSprite(size)).soft).toBeGreaterThan(LIGHT_RULES.softMax * 2);
      expect(measureArt(SPRITES.glow(size)).glow).toBeGreaterThan(LIGHT_RULES.glowMax * 3);
      expect(measureArt(SPRITES['soft-shadow'](size)).shade).toBeGreaterThan(LIGHT_RULES.shadeMax * 3);
      expect(measureArt(SPRITES['hard-shadow'](size)).shadow).toBeGreaterThan(LIGHT_RULES.shadowMax + 0.1);
    }
  });

  it('names the side of a drop shadow and the brightness of a fade', () => {
    const shadow = measureArt(SPRITES['hard-shadow'](128));
    expect(shadow.shadowSide).toBe('down-right');
    expect(measureArt(SPRITES.glow(128)).glowLuma).toBeGreaterThan(200);
    expect(measureArt(SPRITES['soft-shadow'](128)).glowLuma).toBeLessThanOrEqual(LIGHT_RULES.darkLuma);
  });

  it('reports the light direction as a number without refusing on it (a cel band passes)', () => {
    const cel = measureArt(celSprite(256));
    const gradient = measureArt(gradientSprite(256));
    expect(gradient.trendSpan).toBeGreaterThan(cel.trendSpan);
    expect(gradient.trend).toBeGreaterThan(cel.trend);
    expect(bakedLight(celSprite(256)).problems).toEqual([]);
  });

  it('is deterministic and leaves the image as it was', () => {
    const image = SPRITES.sphere(128);
    const before = Array.from(image.rgba);
    expect(measureArt(image)).toEqual(measureArt(image));
    expect(Array.from(image.rgba)).toEqual(before);
  });

  it('a frame too small to judge passes the shading rules but not the halo rules', () => {
    // A 6 by 6 inside: a smooth ramp there is not judged.
    const tiny = paint(12, [(x, y) => (x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9 ? [Math.round(255 * x), 40, 40, 1] : null)]);
    expect(measureArt(tiny).inside).toBeLessThan(LIGHT_RULES.insideMin);
    expect(bakedLight(tiny).problems).toEqual([]);
  });

  it('an opaque tile that runs to its edges has no silhouette there: a dark bottom row is not a drop shadow', () => {
    const tile = paint(128, [(_, y) => (y > 0.75 ? [30, 20, 10, 1] : [120, 200, 60, 1])]);
    const m = measureArt(tile);
    expect(m.edge).toBe(0);
    expect(m.shadow).toBe(0);
    expect(bakedLight(tile).problems).toEqual([]);
  });

  it('a parallax layer may carry a sky gradient: `shading: false` skips the shading rules only', () => {
    const sky: RgbaImage = paint(64, [(_, y) => [Math.round(140 + 100 * y), Math.round(200 + 40 * y), 250, 1]]);
    expect(bakedLight(sky).problems).toEqual(['soft-shading']);
    expect(bakedLight(sky, { shading: false }).problems).toEqual([]);
    expect(bakedLight(SPRITES.glow(128), { shading: false }).problems).toEqual(['glow']);
  });

  it('an empty frame measures zeros and passes the light rules (the frame check refuses it as empty)', () => {
    const empty: RgbaImage = { width: 32, height: 32, rgba: new Uint8ClampedArray(32 * 32 * 4) };
    const m = measureArt(empty);
    expect([m.opaque, m.inside, m.soft, m.glow, m.shade, m.shadow]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(m.edgeClear).toBe(true);
  });

  it('has words for every problem, and Rec. 709 brightness', () => {
    for (const problem of LIGHT_PROBLEMS) expect(LIGHT_PROBLEM_WORDS[problem].length).toBeGreaterThan(20);
    expect(lumaOf(255, 255, 255)).toBeCloseTo(255);
    expect(lumaOf(0, 255, 0)).toBeGreaterThan(lumaOf(255, 0, 0));
  });
});
