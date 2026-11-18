import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES } from '@sap/shared';
import { OUTPUT_MAX_PX, WORKING_MAX_PX, ZOOM_MAX, boxToImage, centreCrop, clampCrop, containedBox, coverRect, cropRect, encodeWithin, outputSize, panCrop, workingSize, zoomCrop, type Encoder } from './photoMath';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP_HEAD = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')];
const picture = (type: 'image/png' | 'image/webp', bytes: number) => {
  const head = type === 'image/png' ? PNG_HEAD : WEBP_HEAD;
  return `data:${type};base64,${Buffer.concat([Buffer.from(head), Buffer.alloc(bytes - head.length)]).toString('base64')}`;
};

describe('sizes', () => {
  it('works on a phone photo downscaled to 1024 on its longest side, never upscaled', () => {
    expect(workingSize(4032, 3024)).toEqual({ w: WORKING_MAX_PX, h: 768 });
    expect(workingSize(3024, 4032)).toEqual({ w: 768, h: WORKING_MAX_PX });
    expect(workingSize(300, 200)).toEqual({ w: 300, h: 200 });
  });

  it('makes each slot’s picture at the manifest’s size, twice the pixels, at most 1280 long', () => {
    expect(outputSize({ w: 128, h: 128 })).toEqual({ w: 256, h: 256 }); // runner
    expect(outputSize({ w: 720, h: 160 })).toEqual({ w: OUTPUT_MAX_PX, h: 284 }); // ground strip
    expect(outputSize({ w: 720, h: 1280 })).toEqual({ w: 720, h: 1280 }); // backdrop
    expect(outputSize({ w: 64, h: 256 })).toEqual({ w: 128, h: 512 }); // wall
  });
});

describe('the crop: the slot’s aspect, inside the picture', () => {
  const image = { w: 1000, h: 500 };

  it('covers the slot at zoom 1: the largest rectangle of its aspect, centred', () => {
    expect(coverRect(image, 1)).toEqual({ w: 500, h: 500 });
    expect(coverRect(image, 4.5)).toEqual({ w: 1000, h: 1000 / 4.5 });
    expect(cropRect(image, 1, centreCrop(image))).toEqual({ x: 250, y: 0, w: 500, h: 500 });
  });

  it('zooms between 1 and the most, around the same centre', () => {
    const zoomed = zoomCrop(image, 1, centreCrop(image), 2);
    expect(cropRect(image, 1, zoomed)).toEqual({ x: 375, y: 125, w: 250, h: 250 });
    expect(zoomCrop(image, 1, centreCrop(image), 99).zoom).toBe(ZOOM_MAX);
    expect(zoomCrop(image, 1, centreCrop(image), 0.2).zoom).toBe(1);
    expect(zoomCrop(image, 1, centreCrop(image), Number.NaN).zoom).toBe(1);
  });

  it('a drag moves the picture with the finger and never past its edge', () => {
    const start = centreCrop(image);
    // A box 250 CSS px wide shows 500 picture px: a 50 px drag right shows 100 px more of the left.
    const moved = panCrop(image, 1, start, 50, 0, 250);
    expect(moved.cx).toBe(400);
    const far = panCrop(image, 1, start, 5000, 5000, 250);
    expect(cropRect(image, 1, far)).toEqual({ x: 0, y: 0, w: 500, h: 500 });
    const other = panCrop(image, 1, start, -5000, -5000, 250);
    expect(cropRect(image, 1, other)).toEqual({ x: 500, y: 0, w: 500, h: 500 });
    expect(clampCrop(image, 1, { zoom: 1, cx: Number.NaN, cy: 250 }).cx).toBe(500);
  });

  it('a tap in the box lands on the picture pixel under it; outside the box, nowhere', () => {
    const crop = centreCrop(image);
    expect(boxToImage(image, 1, crop, 0, 0, { w: 250, h: 250 })).toEqual({ x: 250, y: 0 });
    expect(boxToImage(image, 1, crop, 125, 125, { w: 250, h: 250 })).toEqual({ x: 500, y: 250 });
    expect(boxToImage(image, 1, crop, 250, 250, { w: 250, h: 250 })).toEqual({ x: 750, y: 499 });
    expect(boxToImage(image, 1, crop, -1, 10, { w: 250, h: 250 })).toBeNull();
  });

  it('finds the canvas’s picture inside a letterboxed element', () => {
    expect(containedBox({ width: 400, height: 200 }, { w: 100, h: 100 })).toEqual({ x: 100, y: 0, w: 200, h: 200 });
    expect(containedBox({ width: 300, height: 300 }, { w: 300, h: 150 })).toEqual({ x: 0, y: 75, w: 300, h: 150 });
  });
});

describe('the size cap: under 200 KB whatever the picture', () => {
  it('takes the first WebP quality that fits', () => {
    const tried: string[] = [];
    const encode: Encoder = (type, quality, scale) => {
      tried.push(`${type} ${quality} ${scale}`);
      return { data: picture(type, quality >= 0.8 ? 300_000 : 150_000), width: Math.round(256 * scale), height: Math.round(256 * scale) };
    };
    const out = encodeWithin(encode);
    expect(out).toMatchObject({ type: 'image/webp', bytes: 150_000, width: 256 });
    expect(tried).toEqual(['image/webp 0.9 1', 'image/webp 0.8 1', 'image/webp 0.7 1']);
  });

  it('makes it smaller when no quality fits; uses PNG where the browser cannot encode WebP', () => {
    const shrink = encodeWithin((type, _quality, scale) => ({ data: picture(type, scale >= 0.7 ? 400_000 : 90_000), width: Math.round(720 * scale), height: Math.round(1280 * scale) }));
    expect(shrink).toMatchObject({ type: 'image/webp', bytes: 90_000, width: Math.round(720 * 0.55) });
    // toDataURL answers PNG to a WebP request where there is no WebP encoder.
    const noWebp = encodeWithin((_type, _quality, scale) => ({ data: picture('image/png', scale >= 0.85 ? 260_000 : 180_000), width: 10, height: 10 }));
    expect(noWebp).toMatchObject({ type: 'image/png', bytes: 180_000 });
    expect(encodeWithin(() => ({ data: picture('image/png', PHOTO_MAX_BYTES + 10), width: 1, height: 1 }))).toBeNull();
  });

  it('never returns more than the cap', () => {
    const out = encodeWithin((type, quality) => ({ data: picture(type, Math.round(PHOTO_MAX_BYTES * (quality + 0.15))), width: 8, height: 8 }));
    expect(out?.bytes).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
  });
});
