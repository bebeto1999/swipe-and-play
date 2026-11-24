import { chromium, type Browser } from '@playwright/test';
import { DRAWING_PALETTE, blankDrawing, decodeDrawing, encodeDrawing } from '@sap/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIGHT_RULES, bakedLight, measureArt, type ArtMeasures, type RgbaImage } from './image';

// The art checker on the art that exists (v2.0 step 6): every one of the asset library's 136 pictures
// (`apps/web/public/library`, drawn as the player draws them: the headless shell rasterizes each SVG at its own size)
// and the drawings (the catalog's Pixel Pup, drawings made in the tool's terms) pass the baked-light heuristic with a
// margin. The backdrops are parallax layers (`shading: false`: their skies are gradients). The thresholds were tuned
// on exactly this set (`docs/engine-v2/art-spec.md` records the numbers).

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const LIBRARY = `${ROOT}apps/web/public/library/`;
/** The library's slots that are scenery behind the game (a v2 pack's parallax layers). */
const LAYERS = /^(quiz\/backdrop|tap-timing\/backdrop|story\/(inside|outside|night))\//;

const files: string[] = [];
for (const template of readdirSync(LIBRARY)) {
  if (template.endsWith('.json')) continue;
  for (const slot of readdirSync(`${LIBRARY}${template}`)) for (const file of readdirSync(`${LIBRARY}${template}/${slot}`)) if (file.endsWith('.svg')) files.push(`${template}/${slot}/${file}`);
}

let browser: Browser;
const pictures = new Map<string, RgbaImage>();

beforeAll(async () => {
  browser = await chromium.launch();
  const page = await browser.newPage();
  for (const file of files) {
    const svg = readFileSync(`${LIBRARY}${file}`, 'utf8');
    const { w, h, data } = await page.evaluate(async (text) => {
      const img = new Image();
      img.src = `data:image/svg+xml;base64,${btoa(text)}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.drawImage(img, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let binary = '';
      for (let i = 0; i < pixels.length; i += 0x8000) binary += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
      return { w: canvas.width, h: canvas.height, data: btoa(binary) };
    }, svg);
    pictures.set(file, { width: w, height: h, rgba: new Uint8Array(Buffer.from(data, 'base64')) });
  }
}, 180_000);

afterAll(async () => {
  await browser?.close();
});

const worst = (list: ArtMeasures[], key: 'soft' | 'tones' | 'glow' | 'shade' | 'shadow') => Math.max(...list.map((m) => m[key]));

describe('the asset library against the art checker', () => {
  it('rasterizes all 136 pictures (17 slots, 8 looks)', () => {
    expect(files.length).toBe(136);
    expect(pictures.size).toBe(136);
  });

  it('every sprite, ground and wall passes the baked-light heuristic, with a margin on every rule', () => {
    const measures: ArtMeasures[] = [];
    for (const [file, image] of pictures) {
      if (LAYERS.test(file)) continue;
      const verdict = bakedLight(image);
      expect(verdict.problems, `${file}: ${JSON.stringify(verdict.measures)}`).toEqual([]);
      measures.push(verdict.measures);
    }
    expect(measures.length).toBe(96);
    expect(worst(measures, 'soft')).toBeLessThan(LIGHT_RULES.softMax * 0.7);
    expect(worst(measures, 'tones')).toBeLessThanOrEqual(LIGHT_RULES.tonesMax / 2);
    expect(worst(measures, 'glow')).toBeLessThan(LIGHT_RULES.glowMax / 10);
    expect(worst(measures, 'shade')).toBeLessThan(LIGHT_RULES.shadeMax / 5);
    expect(worst(measures, 'shadow')).toBeLessThan(LIGHT_RULES.shadowMax * 0.8);
  }, 60_000);

  it('every backdrop passes as a parallax layer (its sky is a gradient: the shading rules do not apply to layers)', () => {
    let layers = 0;
    for (const [file, image] of pictures) {
      if (!LAYERS.test(file)) continue;
      layers += 1;
      expect(bakedLight(image, { shading: false }).problems, file).toEqual([]);
    }
    expect(layers).toBe(40);
  }, 60_000);
});

describe('drawings against the art checker', () => {
  it('the catalog’s Pixel Pup (a 32 by 32 drawing) passes', () => {
    const picture = decodeDrawing(new Uint8Array(readFileSync(`${ROOT}apps/web/public/catalog/assets/pixel-pup/runner.png`)));
    if ('problem' in picture) throw new Error(picture.problem);
    expect(bakedLight(picture).problems).toEqual([]);
  });

  it('drawings in the tool’s terms pass at 32 and 64: an outlined blob with a cel shade, and noise of every palette colour', () => {
    for (const size of [32, 64]) {
      const blob = blankDrawing(size);
      const ink = DRAWING_PALETTE.indexOf('#3a200e');
      const fur = DRAWING_PALETTE.indexOf('#c98a3e');
      const shade = DRAWING_PALETTE.indexOf('#d9713a');
      const noise = blankDrawing(size);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
          blob.pixels[y * size + x] = d > 0.85 ? -1 : d > 0.75 ? ink : y > size * 0.62 ? shade : fur;
          noise.pixels[y * size + x] = (x * 7 + y * 13 + x * y) % DRAWING_PALETTE.length;
        }
      }
      for (const drawing of [blob, noise]) {
        const picture = decodeDrawing(encodeDrawing(drawing));
        if ('problem' in picture) throw new Error(picture.problem);
        expect(bakedLight(picture).problems, `${size}: ${JSON.stringify(measureArt(picture))}`).toEqual([]);
      }
    }
  });
});
