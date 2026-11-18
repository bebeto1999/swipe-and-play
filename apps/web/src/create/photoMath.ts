import { PHOTO_MAX_BYTES, readPhotoData, type PhotoType } from '@sap/shared';

/**
 * The photo tool's arithmetic (step 36), pure so it is unit-tested: the working size a picture is
 * downscaled to when it opens, the output size for a slot, the crop (the slot's aspect, zoom and position,
 * always inside the picture), where a tap in the box lands on the picture, and the encoding ladder that
 * keeps a picture under `PHOTO_MAX_BYTES` (WebP from quality 0.9 down, PNG where there is no WebP
 * encoder, smaller each round).
 */

/** The longest side a picture is worked on at (a phone's 12-megapixel photo becomes about 1024×768). */
export const WORKING_MAX_PX = 1024;
/** The output is the slot's size from the manifest at twice its pixels (sharp on a 2x phone screen)... */
export const OUTPUT_SCALE = 2;
/** ...but never longer than this on its longest side (the backdrop stays at its own 720×1280). */
export const OUTPUT_MAX_PX = 1280;
/** How far the tool zooms in, from "the picture just covers the slot". */
export const ZOOM_MAX = 4;
/** A file larger than this is not opened (it would not fit in a phone's memory as pixels). */
export const FILE_MAX_BYTES = 30 * 1024 * 1024;
/** The crop box's canvas is at most this many pixels on its longest side. */
export const BOX_MAX_PX = 720;

export interface Size {
  w: number;
  h: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the slot's frame sits on the picture: the zoom (1 = just covers it) and its centre in picture pixels. */
export interface Crop {
  zoom: number;
  cx: number;
  cy: number;
}

/** `w`×`h` scaled to fit `max` on its longest side (never up), whole pixels, at least 1. */
export function fitWithin(w: number, h: number, max: number): Size {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** The size a picture is worked on at. */
export const workingSize = (w: number, h: number): Size => fitWithin(w, h, WORKING_MAX_PX);

/** The size a slot's picture is made at: the manifest's size at `OUTPUT_SCALE`, at most `OUTPUT_MAX_PX` long, at least 8. */
export function outputSize(slot: Size): Size {
  const scale = Math.min(OUTPUT_SCALE, OUTPUT_MAX_PX / Math.max(slot.w, slot.h));
  return { w: Math.max(8, Math.round(slot.w * scale)), h: Math.max(8, Math.round(slot.h * scale)) };
}

/** The largest rectangle of `aspect` (width over height) inside the picture: the frame at zoom 1. */
export function coverRect(image: Size, aspect: number): Size {
  return image.w / image.h > aspect ? { w: image.h * aspect, h: image.h } : { w: image.w, h: image.w / aspect };
}

/** The crop with its zoom within 1 to `ZOOM_MAX` and its centre where the frame stays inside the picture. */
export function clampCrop(image: Size, aspect: number, crop: Crop): Crop {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, Number.isFinite(crop.zoom) ? crop.zoom : 1));
  const cover = coverRect(image, aspect);
  const halfW = cover.w / zoom / 2;
  const halfH = cover.h / zoom / 2;
  const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : (lo + hi) / 2));
  return { zoom, cx: clamp(crop.cx, halfW, image.w - halfW), cy: clamp(crop.cy, halfH, image.h - halfH) };
}

/** The picture's middle, just covered. */
export const centreCrop = (image: Size): Crop => ({ zoom: 1, cx: image.w / 2, cy: image.h / 2 });

/** The part of the picture inside the frame, in picture pixels. */
export function cropRect(image: Size, aspect: number, crop: Crop): Rect {
  const c = clampCrop(image, aspect, crop);
  const cover = coverRect(image, aspect);
  const w = cover.w / c.zoom;
  const h = cover.h / c.zoom;
  return { x: c.cx - w / 2, y: c.cy - h / 2, w, h };
}

/** A drag of `dx`, `dy` CSS pixels over a box `boxWidth` wide: the picture follows the finger. */
export function panCrop(image: Size, aspect: number, crop: Crop, dx: number, dy: number, boxWidth: number): Crop {
  const rect = cropRect(image, aspect, crop);
  const perPx = rect.w / Math.max(1, boxWidth);
  return clampCrop(image, aspect, { ...crop, cx: crop.cx - dx * perPx, cy: crop.cy - dy * perPx });
}

/** The crop at another zoom, around the same centre. */
export const zoomCrop = (image: Size, aspect: number, crop: Crop, zoom: number): Crop => clampCrop(image, aspect, { ...crop, zoom });

/** Where a point of the box (`px`, `py` within a box `box` big) lands on the picture, in whole picture pixels; null outside. */
export function boxToImage(image: Size, aspect: number, crop: Crop, px: number, py: number, box: Size): { x: number; y: number } | null {
  if (px < 0 || py < 0 || px > box.w || py > box.h || box.w <= 0 || box.h <= 0) return null;
  const rect = cropRect(image, aspect, crop);
  const x = Math.floor(rect.x + (px / box.w) * rect.w);
  const y = Math.floor(rect.y + (py / box.h) * rect.h);
  return { x: Math.min(image.w - 1, Math.max(0, x)), y: Math.min(image.h - 1, Math.max(0, y)) };
}

/**
 * Where a canvas's picture is drawn inside its element when the element letterboxes it (`object-fit:
 * contain`): the element's box, the canvas's own pixel size, the content box (left, top, size) in CSS px.
 */
export function containedBox(element: { width: number; height: number }, canvas: Size): Rect {
  const scale = Math.min(element.width / canvas.w, element.height / canvas.h);
  const w = canvas.w * scale;
  const h = canvas.h * scale;
  return { x: (element.width - w) / 2, y: (element.height - h) / 2, w, h };
}

/** A finished picture: its data URL, type, size in bytes and pixel size. */
export interface Encoded {
  data: string;
  type: PhotoType;
  bytes: number;
  width: number;
  height: number;
}

/** Draws the crop at `scale` of the output size and encodes it (`canvas.toDataURL`, which answers PNG where it cannot do WebP). */
export type Encoder = (type: PhotoType, quality: number, scale: number) => { data: string; width: number; height: number };

export const WEBP_QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5] as const;
export const SHRINK_STEPS = [1, 0.85, 0.7, 0.55, 0.4, 0.3] as const;

const typeOf = (data: string): PhotoType | null => (data.startsWith('data:image/webp;') ? 'image/webp' : data.startsWith('data:image/png;') ? 'image/png' : null);

/**
 * The picture encoded under `cap` bytes: WebP at falling quality, each round a little smaller; where the
 * browser answers PNG to a WebP request (no WebP encoder), PNG, each round smaller. Null when nothing
 * fits even at the smallest step.
 */
export function encodeWithin(encode: Encoder, cap: number = PHOTO_MAX_BYTES): Encoded | null {
  let webp = true;
  for (const scale of SHRINK_STEPS) {
    if (webp) {
      for (const quality of WEBP_QUALITIES) {
        const out = encode('image/webp', quality, scale);
        if (typeOf(out.data) !== 'image/webp') {
          webp = false; // no WebP encoder here: PNG from now on
          break;
        }
        const read = readPhotoData(out.data);
        if (!('problem' in read) && read.bytes <= cap) return { data: out.data, type: read.type, bytes: read.bytes, width: out.width, height: out.height };
      }
      if (webp) continue; // WebP works but did not fit: a smaller round
    }
    const out = encode('image/png', 1, scale);
    const read = readPhotoData(out.data);
    if (!('problem' in read) && read.type === 'image/png' && read.bytes <= cap) return { data: out.data, type: read.type, bytes: read.bytes, width: out.width, height: out.height };
  }
  return null;
}
