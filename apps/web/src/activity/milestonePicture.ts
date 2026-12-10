import { APP_NAME, milestoneNumber, milestoneUnit, type Milestone } from '@sap/shared';
import { avatarPath } from '../identity/Avatar';
import { mediaCrossOrigin } from '../media/media';

/**
 * Creator milestones (part 4b, "fame Phase 1", the owner's decisions of 2026-12-09): the picture a creator of 16 and over
 * shares when a game of theirs reaches 100, 1,000 or 10,000 plays, or they reach that many followers. Drawn on the phone, on a
 * canvas, 1080 by 1920 (a phone's story and WhatsApp's status), in Afterglow: the dark ground with a coral and a cyan glow,
 * the number in Unbounded with the coral-to-cyan fill (the avatar ring's gradient), the game's picture (else a title tile)
 * or, for followers, the creator's face; under it the face, @handle with the badge and the app's address. Nothing is sent
 * anywhere to make it: the PNG goes to the phone's share menu (`navigator.share({files})`, which offers WhatsApp) or is saved.
 * Under 16 no picture is made at all (Activity offers the plain link instead: `docs/safety.md`).
 */
export const PICTURE_WIDTH = 1080;
export const PICTURE_HEIGHT = 1920;
/** The address the picture shows (the live app's). */
export const PICTURE_HOST = 'play.sholagames.com';

export interface MilestonePictureData {
  milestone: Milestone;
  handle: string;
  /** The creator's library avatar (drawn when there is no photo, or it does not load). */
  avatar?: string | undefined;
  /** The creator's screened photo's address (16 and over: the only age that gets a picture at all). */
  photoUrl?: string | null | undefined;
  verified: boolean;
  /** The game's picture's address (plays), else the title tile. */
  pictureUrl?: string | null | undefined;
}

/** The pictures the drawing uses, loaded (a missing one is drawn without). */
export interface PictureImages {
  picture?: CanvasImageSource;
  photo?: CanvasImageSource;
}

/** The Afterglow colours, read from the app's tokens (`tokens.css`) when there is a page, else their values. */
export interface PictureColours {
  bg: string;
  text: string;
  text2: string;
  muted: string;
  coral: string;
  cyan: string;
  raised: string;
  green: string;
  violet: string;
  coralInk: string;
  cyanInk: string;
}

const FALLBACK: PictureColours = {
  bg: '#0E0A14',
  text: '#F6F1FF',
  text2: '#D9D0E6',
  muted: '#B9AECB',
  coral: '#FF6A4D',
  cyan: '#7EE0FF',
  raised: '#231B30',
  green: '#6EDC8C',
  violet: '#3F2560',
  coralInk: '#1A0B07',
  cyanInk: '#0E0A14',
};

export function pictureColours(doc: Document | null = typeof document === 'undefined' ? null : document): PictureColours {
  if (!doc?.documentElement || typeof getComputedStyle !== 'function') return FALLBACK;
  const style = getComputedStyle(doc.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    bg: read('--color-bg', FALLBACK.bg),
    text: read('--color-text', FALLBACK.text),
    text2: read('--color-text-2', FALLBACK.text2),
    muted: read('--color-muted', FALLBACK.muted),
    coral: read('--color-accent', FALLBACK.coral),
    cyan: read('--color-info', FALLBACK.cyan),
    raised: read('--color-raised', FALLBACK.raised),
    green: read('--color-win', FALLBACK.green),
    violet: read('--color-tone-violet', FALLBACK.violet),
    coralInk: read('--color-accent-ink', FALLBACK.coralInk),
    cyanInk: read('--color-info-ink', FALLBACK.cyanInk),
  };
}

const DISPLAY = '"Unbounded", "Arial Black", sans-serif';
const BODY = '"Manrope", system-ui, sans-serif';

/** The minimal canvas the drawing needs (a real 2D context, or a test's recorder). */
export type PictureContext = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'globalAlpha'
  | 'fillRect'
  | 'fillText'
  | 'measureText'
  | 'beginPath'
  | 'arc'
  | 'roundRect'
  | 'fill'
  | 'stroke'
  | 'save'
  | 'restore'
  | 'clip'
  | 'drawImage'
  | 'createLinearGradient'
  | 'createRadialGradient'
  | 'translate'
  | 'scale'
>;

/** Text that fits `max` pixels: the font shrinks to `min`, then the words end in an ellipsis. */
function fitText(ctx: PictureContext, text: string, max: number, weight: string, size: number, min: number, family: string): string {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (ctx.measureText(text).width > max && px > min) {
    px -= 4;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** An image drawn to cover a box (its middle kept), clipped to a rounded rectangle or a circle. */
function cover(ctx: PictureContext, image: CanvasImageSource, x: number, y: number, w: number, h: number): void {
  const sw = (image as { width?: number }).width || w;
  const sh = (image as { height?: number }).height || h;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

const GROUND_COLOURS = (c: PictureColours): Record<string, [string, string]> => ({
  coral: [c.coral, c.coralInk],
  cyan: [c.cyan, c.cyanInk],
  green: [c.green, c.cyanInk],
  violet: [c.violet, c.text],
});

/** The face: the photo in a circle, else the drawn avatar (its ground and glyph), inside the coral-to-cyan ring. */
function drawFace(ctx: PictureContext, data: MilestonePictureData, images: PictureImages, c: PictureColours, cx: number, cy: number, r: number): void {
  const ring = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, c.coral);
  ring.addColorStop(1, c.cyan);
  ctx.beginPath();
  ctx.arc(cx, cy, r + Math.max(6, r * 0.08), 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = c.bg;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - Math.max(3, r * 0.04), 0, Math.PI * 2);
  ctx.clip();
  const inner = r - Math.max(3, r * 0.04);
  if (images.photo) {
    cover(ctx, images.photo, cx - inner, cy - inner, inner * 2, inner * 2);
  } else {
    const drawn = avatarPath(data.avatar);
    const [ground, ink] = drawn ? (GROUND_COLOURS(c)[drawn.ground] ?? [c.raised, c.text]) : [c.raised, c.text];
    ctx.fillStyle = ground;
    ctx.fillRect(cx - inner, cy - inner, inner * 2, inner * 2);
    if (drawn && typeof Path2D === 'function') {
      // The glyph at 60% of the round, as the app draws it (`.avatar svg`), on its 24-unit square.
      const size = inner * 2 * 0.6;
      ctx.translate(cx - size / 2, cy - size / 2);
      ctx.scale(size / 24, size / 24);
      ctx.fillStyle = ink;
      (ctx as CanvasRenderingContext2D).fill(new Path2D(drawn.d));
    }
  }
  ctx.restore();
}

/** The verified badge: a cyan disc with a dark check. */
function drawBadge(ctx: PictureContext, c: PictureColours, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = c.cyan;
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = c.cyanInk;
  ctx.lineWidth = r * 0.28;
  ctx.beginPath();
  const path = ctx as unknown as CanvasPath;
  path.moveTo(cx - r * 0.45, cy + r * 0.02);
  path.lineTo(cx - r * 0.1, cy + r * 0.36);
  path.lineTo(cx + r * 0.48, cy - r * 0.32);
  ctx.stroke();
  ctx.restore();
}

/** The whole picture on a 1080 by 1920 context. Pure but for the context: a test passes a recorder. */
export function drawMilestone(ctx: PictureContext, data: MilestonePictureData, images: PictureImages, c: PictureColours = FALLBACK): void {
  const W = PICTURE_WIDTH;
  const H = PICTURE_HEIGHT;
  const { milestone } = data;
  ctx.globalAlpha = 1;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  // The glow: coral from the top left, cyan from the bottom right, soft.
  for (const [x, y, colour] of [
    [W * 0.05, H * 0.12, c.coral],
    [W * 0.95, H * 0.78, c.cyan],
  ] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, W * 0.95);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'rgba(14, 10, 20, 0)');
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // The app's name, small, at the top.
  ctx.fillStyle = c.text2;
  ctx.font = `800 44px ${BODY}`;
  ctx.fillText(APP_NAME, W / 2, 150);

  // The picture: the game's (plays), else its title tile; the creator's face for followers.
  const gradient = ctx.createLinearGradient(0, 0, W, 0);
  gradient.addColorStop(0, c.coral);
  gradient.addColorStop(1, c.cyan);
  if (milestone.kind === 'plays') {
    const w = 600;
    const h = 750;
    const x = (W - w) / 2;
    const y = 220;
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 10, w + 20, h + 20, 58);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 48);
    ctx.clip();
    if (images.picture) {
      ctx.fillStyle = c.raised;
      ctx.fillRect(x, y, w, h);
      cover(ctx, images.picture, x, y, w, h);
    } else {
      ctx.fillStyle = c.raised;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = c.text;
      const title = fitText(ctx, milestone.title ?? '', w - 80, '700', 72, 40, DISPLAY);
      ctx.fillText(title, W / 2, y + h / 2 + 24);
    }
    ctx.restore();
  } else {
    drawFace(ctx, data, images, c, W / 2, 560, 300);
  }

  // The number, the screen's one figure, in the ring's gradient.
  ctx.fillStyle = gradient;
  ctx.font = `700 ${milestone.step >= 10000 ? 210 : 250}px ${DISPLAY}`;
  ctx.fillText(milestoneNumber(milestone.step), W / 2, 1250);
  ctx.fillStyle = c.text;
  ctx.font = `800 72px ${BODY}`;
  ctx.fillText(milestoneUnit(milestone.kind), W / 2, 1350);
  if (milestone.kind === 'plays' && milestone.title) {
    ctx.fillStyle = c.text2;
    ctx.fillText(fitText(ctx, milestone.title, 920, '700', 56, 36, DISPLAY), W / 2, 1450);
  }

  // Who made it: the face, @handle and the badge, in one row, centred.
  const handle = fitText(ctx, `@${data.handle}`, 640, '800', 54, 36, BODY);
  const textWidth = ctx.measureText(handle).width;
  const face = 112;
  const badge = data.verified ? 44 : 0;
  const gap = 28;
  const rowWidth = face + gap + textWidth + (badge ? 16 + badge : 0);
  const left = (W - rowWidth) / 2;
  const rowY = 1620;
  drawFace(ctx, data, images, c, left + face / 2, rowY, face / 2);
  ctx.fillStyle = c.text;
  ctx.textAlign = 'left';
  ctx.fillText(handle, left + face + gap, rowY + 19);
  if (badge) drawBadge(ctx, c, left + face + gap + textWidth + 16 + badge / 2, rowY, badge / 2);

  // The app's address at the foot.
  ctx.textAlign = 'center';
  ctx.fillStyle = c.muted;
  ctx.font = `700 40px ${BODY}`;
  ctx.fillText(PICTURE_HOST, W / 2, 1830);
}

/** Loads a picture for the canvas (a CORS request on another origin, so the canvas stays readable); null when it fails. */
export function loadPicture(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    const origin = mediaCrossOrigin(url);
    if (origin) image.crossOrigin = origin;
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** The fonts the picture writes in, loaded first (a font not loaded yet would draw in the fallback). */
async function loadFonts(doc: Document): Promise<void> {
  try {
    await Promise.all([doc.fonts?.load(`700 250px ${DISPLAY}`), doc.fonts?.load(`800 72px ${BODY}`), doc.fonts?.load(`700 40px ${BODY}`)]);
  } catch {
    // The fallback faces draw it.
  }
}

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

/**
 * Makes the PNG. A picture that taints the canvas (a server without CORS) makes `toBlob` refuse: the picture is drawn again
 * without the pictures (the title tile, the drawn avatar), so there is always one to share.
 */
export async function makeMilestonePicture(data: MilestonePictureData, doc: Document = document): Promise<Blob> {
  const [picture, photo] = await Promise.all([data.milestone.kind === 'plays' ? loadPicture(data.pictureUrl) : Promise.resolve(null), loadPicture(data.photoUrl)]);
  await loadFonts(doc);
  const colours = pictureColours(doc);
  const draw = async (images: PictureImages): Promise<Blob | null> => {
    const canvas = doc.createElement('canvas');
    canvas.width = PICTURE_WIDTH;
    canvas.height = PICTURE_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawMilestone(ctx, data, images, colours);
    try {
      return await toBlob(canvas);
    } catch {
      return null;
    }
  };
  const images: PictureImages = { ...(picture ? { picture } : {}), ...(photo ? { photo } : {}) };
  const blob = (await draw(images)) ?? (Object.keys(images).length ? await draw({}) : null);
  if (!blob) throw new Error('The picture could not be made.');
  return blob;
}

/** The file the share menu gets: "swipe-and-play-1000-plays.png". */
export const pictureFileName = (milestone: Pick<Milestone, 'kind' | 'step'>): string => `swipe-and-play-${milestone.step}-${milestone.kind}.png`;
