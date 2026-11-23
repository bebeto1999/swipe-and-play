import { crispScale, isPixelArtSize } from '@sap/shared';

/**
 * v1.2 step 6 (`crdraw0`): a creator's drawing stays crisp at play time. A raster picture of at most 64 pixels a
 * side (`@sap/shared` `isPixelArtSize`: a drawing from the editor's pixel tool, never a library SVG or a photo, which
 * are larger) is scaled up ONCE, nearest neighbour, by a whole factor (`crispScale`, to about 512 px) onto a canvas
 * with smoothing off. The templates then draw that canvas at their sprite sizes like any picture: a downscale from a
 * big blocky bitmap keeps the pixels' edges, where the browser's smoothing would blur a 32 px picture into mush.
 *
 * No pixel is read back (the canvas may be tainted by a picture from the media bucket: drawing it into the game's
 * canvas is still allowed), and nothing changes for any other picture: golden.json is untouched.
 */
export function crispImage(img: HTMLImageElement, url: string, doc: Pick<Document, 'createElement'> | null = typeof document === 'undefined' ? null : document): HTMLImageElement {
  if (!doc || /\.svg(?:[?#]|$)/i.test(url) || /^data:image\/svg/i.test(url)) return img;
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!isPixelArtSize(width, height)) return img;
  const k = crispScale(width, height);
  if (k <= 1) return img;
  const canvas = doc.createElement('canvas');
  canvas.width = width * k;
  canvas.height = height * k;
  const g = canvas.getContext('2d');
  if (!g) return img;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, width * k, height * k);
  // The templates read `width` and `height` and hand the picture to `drawImage`, which a canvas answers like an image.
  return canvas as unknown as HTMLImageElement;
}
