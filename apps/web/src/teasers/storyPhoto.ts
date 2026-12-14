import { TEASER_PHOTO_RULES, teaserPhotoProblem } from '@sap/shared/teasers';
import { coverRect } from './importVideo';

/**
 * Stories (docs/stories.md 2.3, "The photo the app sends"): a photo story's picture, made small on the phone before it is
 * sent. The server takes the pixels as stored and does not read the EXIF turn, so the app:
 * 1. decodes the chosen picture upright (`createImageBitmap` with `imageOrientation: 'from-image'`, else an `<img>`, which
 *    browsers draw upright);
 * 2. draws it on a canvas, longest side at most 1920 and never under 64 on a side, the aspect kept, nothing cropped;
 * 3. encodes it as JPEG, lowering the quality (then the size) until it is at most `TEASER_PHOTO_RULES.maxBytes`;
 * 4. checks it with `teaserPhotoProblem` (the check the server runs).
 * Drawing on a canvas also leaves the original's metadata (the place it was taken above all) on the phone; the server
 * strips it again. A camera photo is the live view's frame drawn the same way: the part of it the player saw on the
 * screen (the view covers its box, so the frame's edges are cut there), no more.
 */

/** Why a picture could not be made into a story's photo. */
export type StoryPhotoProblem = 'unreadable' | 'shape' | 'too-big' | 'unsupported';

export interface StoryPhoto {
  blob: Blob;
  width: number;
  height: number;
}

export type StoryPhotoAnswer = { ok: true; photo: StoryPhoto } | { ok: false; problem: StoryPhotoProblem };

/** The JPEG qualities tried in turn, then the picture is made smaller (each time by `PHOTO_SHRINK`, at most `PHOTO_SHRINKS` times). */
export const PHOTO_QUALITIES = [0.86, 0.76, 0.66, 0.56] as const;
export const PHOTO_SHRINK = 0.8;
export const PHOTO_SHRINKS = 4;
/** What a picture with clear parts (a PNG) is drawn over: JPEG has none. The app's ground (tokens.css `--color-bg`), which the viewer shows around it too. */
export const PHOTO_GROUND = '#0E0A14';

/**
 * The size a `width` x `height` picture is sent at: the longest side at most 1920 (never made bigger, but for a picture
 * under 64 on a side, which grows to 64), the aspect kept. Null when no size fits both rules (a strip narrower than
 * 64:1920), or the picture has no size.
 */
export function storyPhotoSize(width: number, height: number): { width: number; height: number } | null {
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  const { maxSide, minSide } = TEASER_PHOTO_RULES;
  let scale = Math.min(1, maxSide / Math.max(width, height));
  if (Math.min(width, height) * scale < minSide) scale = minSide / Math.min(width, height);
  const out = { width: Math.round(width * scale), height: Math.round(height * scale) };
  if (Math.max(out.width, out.height) > maxSide || Math.min(out.width, out.height) < minSide) return null;
  return out;
}

/** What is drawn: a decoded picture, or a video's current frame (`width` x `height`), whole or the `part` of it that was seen. */
export interface PhotoSource {
  image: CanvasImageSource;
  width: number;
  height: number;
  part?: { x: number; y: number; width: number; height: number };
  close?: () => void;
}

const bytesOf = async (blob: Blob): Promise<Uint8Array> => {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
};

const toJpeg = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    } catch {
      resolve(null);
    }
  });

/** Decodes a chosen picture upright; null when this browser cannot read it. */
export async function decodePhoto(file: Blob, doc: Document = document): Promise<PhotoSource | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
    } catch {
      // Not one this decoder takes: the <img> below has the last word.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = doc.createElement('img');
    img.decoding = 'async';
    const loaded = new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
    });
    img.src = url;
    if (!(await loaded) || !img.naturalWidth || !img.naturalHeight) return null;
    return { image: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws a picture at its story size and encodes it under the cap; the answer is checked as the server checks it. */
export async function encodePhoto(source: PhotoSource, doc: Document = document): Promise<StoryPhotoAnswer> {
  const part = source.part ?? { x: 0, y: 0, width: source.width, height: source.height };
  const fit = storyPhotoSize(part.width, part.height);
  if (!fit) return { ok: false, problem: part.width > 0 && part.height > 0 ? 'shape' : 'unreadable' };
  const canvas = doc.createElement('canvas');
  let { width, height } = fit;
  for (let shrunk = 0; shrunk <= PHOTO_SHRINKS; shrunk += 1) {
    canvas.width = width;
    canvas.height = height;
    const paint = canvas.getContext('2d');
    if (!paint) return { ok: false, problem: 'unsupported' };
    paint.fillStyle = PHOTO_GROUND;
    paint.fillRect(0, 0, width, height);
    try {
      if (source.part) paint.drawImage(source.image, part.x, part.y, part.width, part.height, 0, 0, width, height);
      else paint.drawImage(source.image, 0, 0, width, height);
    } catch {
      return { ok: false, problem: 'unreadable' };
    }
    for (const quality of PHOTO_QUALITIES) {
      const blob = await toJpeg(canvas, quality);
      if (!blob) return { ok: false, problem: 'unsupported' };
      if (blob.size > TEASER_PHOTO_RULES.maxBytes) continue;
      const problem = teaserPhotoProblem(await bytesOf(blob));
      if (problem === null) return { ok: true, photo: { blob, width, height } };
      return { ok: false, problem: problem === 'too-big' ? 'too-big' : problem === 'size' ? 'shape' : 'unreadable' };
    }
    // Still over the cap at the lowest quality: a smaller picture, while it keeps 64 on its short side.
    const next = { width: Math.round(width * PHOTO_SHRINK), height: Math.round(height * PHOTO_SHRINK) };
    if (Math.min(next.width, next.height) < TEASER_PHOTO_RULES.minSide) break;
    ({ width, height } = next);
  }
  return { ok: false, problem: 'too-big' };
}

/** A picture from the gallery (or the phone's own camera) as a story's photo. */
export async function makeStoryPhoto(file: Blob, doc: Document = document): Promise<StoryPhotoAnswer> {
  const source = await decodePhoto(file, doc).catch(() => null);
  if (!source) return { ok: false, problem: 'unreadable' };
  try {
    return await encodePhoto(source, doc);
  } finally {
    source.close?.();
  }
}

/**
 * The part of a camera's `width` x `height` frame that a view of `boxWidth` x `boxHeight` shows when the frame covers it
 * (`object-fit: cover`, centred), in whole pixels of the frame. A view with no size (not laid out) shows the whole frame.
 */
export function seenPart(width: number, height: number, boxWidth: number, boxHeight: number): { x: number; y: number; width: number; height: number } {
  if (!(boxWidth > 0) || !(boxHeight > 0) || !(width > 0) || !(height > 0)) return { x: 0, y: 0, width, height };
  const cut = coverRect(width, height, boxWidth, boxHeight);
  const w = Math.max(1, Math.min(width, Math.round(cut.sw)));
  const h = Math.max(1, Math.min(height, Math.round(cut.sh)));
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
}

/**
 * The live camera's current frame as a story's photo: what the player saw in the view (the view covers its box, so the
 * frame's edges are cut the same way), as the camera sees it (the mirror is only the view's).
 */
export async function takeStoryPhoto(video: HTMLVideoElement, doc: Document = video.ownerDocument): Promise<StoryPhotoAnswer> {
  if (!video.videoWidth || !video.videoHeight) return { ok: false, problem: 'unreadable' };
  const part = seenPart(video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight);
  const whole = part.width === video.videoWidth && part.height === video.videoHeight;
  return encodePhoto({ image: video, width: video.videoWidth, height: video.videoHeight, ...(whole ? {} : { part }) }, doc);
}
