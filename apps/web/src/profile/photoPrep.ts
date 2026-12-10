import { PHOTO_MAX_BYTES, PHOTO_MAX_SIDE_PX, PHOTO_MIN_SIDE_PX } from '@sap/shared';

/**
 * The profile photo before it is sent (the Instagram-style profile, 2026-12-09): the picked picture (the camera's or the
 * library's) cut to the square at its middle, drawn at most 1080 px a side, and written as WebP small enough for the photo
 * check (`@sap/shared` photo.ts: at most 200 KB, each side 8 to 1280 px). A browser that cannot write WebP gets a PNG at a
 * smaller size. Nothing leaves the device here; the check is the next step (`ProfileSource.setPhoto`).
 */
export const PHOTO_SIDES: readonly number[] = [1080, 800, 640, 480, 360, 240];
export const PHOTO_QUALITIES: readonly number[] = [0.86, 0.76, 0.64, 0.5];
const PNG_SIDES: readonly number[] = [480, 360, 240, 160];

export type PrepProblem = 'not-a-picture' | 'too-small' | 'too-big';
export type PreparedPhoto = { ok: true; blob: Blob; side: number } | { ok: false; problem: PrepProblem };

interface Drawable {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

/** The picture decoded (its EXIF turn applied where the browser does it). */
async function decode(file: Blob): Promise<Drawable | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Some browsers refuse the options or the type: the <img> below.
    }
  }
  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => undefined };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** The middle square of the picture at `side` px. */
function square(picture: Drawable, side: number): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const crop = Math.min(picture.width, picture.height);
  const sx = Math.floor((picture.width - crop) / 2);
  const sy = Math.floor((picture.height - crop) / 2);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture.source, sx, sy, crop, crop, 0, 0, side, side);
  return canvas;
}

/** The picked file as a square WebP (or PNG) the photo check takes. */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  if (!file.type.startsWith('image/')) return { ok: false, problem: 'not-a-picture' };
  const picture = await decode(file);
  if (!picture) return { ok: false, problem: 'not-a-picture' };
  try {
    const crop = Math.min(picture.width, picture.height);
    if (crop < PHOTO_MIN_SIDE_PX) return { ok: false, problem: 'too-small' };
    // Never drawn larger than the picture: its own side first when it is smaller than the first step.
    const sides = [...new Set([Math.min(crop, PHOTO_SIDES[0] ?? 1080, PHOTO_MAX_SIDE_PX), ...PHOTO_SIDES.filter((side) => side < crop)])];
    let webp = true;
    for (const side of sides) {
      const canvas = square(picture, side);
      if (!canvas) return { ok: false, problem: 'not-a-picture' };
      for (const quality of PHOTO_QUALITIES) {
        const blob = await toBlob(canvas, 'image/webp', quality);
        if (!blob || blob.type !== 'image/webp') {
          webp = false; // no WebP writer here: the PNG below
          break;
        }
        if (blob.size <= PHOTO_MAX_BYTES) return { ok: true, blob, side };
      }
      if (!webp) break;
    }
    for (const want of PNG_SIDES) {
      const side = Math.min(want, crop);
      const canvas = square(picture, side);
      const blob = canvas ? await toBlob(canvas, 'image/png') : null;
      if (blob && blob.type === 'image/png' && blob.size <= PHOTO_MAX_BYTES) return { ok: true, blob, side };
    }
    return { ok: false, problem: 'too-big' };
  } finally {
    picture.close();
  }
}
