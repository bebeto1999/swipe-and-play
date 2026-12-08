/**
 * The creator's own pictures in a game: what the Swipe & Play review's photo check looks at.
 *
 * Library art (files shipped from library/, listed with their sha256 in library/index.json) is
 * mMiner's own; the review recognises it by hash. Everything else is the creator's own: photos,
 * drawings, sprite sheets and models they imported, a face photo, and pictures the studio drew for
 * them (a letter icon, a drawn library sprite). The photo check has a small daily allowance, so a
 * game in the feed carries at most OWN_PICTURE_LIMIT of them, each at most OWN_PICTURE_SIDE px on
 * its longest side (the feed build downscales bigger ones).
 */
import type { Asset, Project } from '../core/schema';
import { clone } from '../core/defaults';

export const OWN_PICTURE_LIMIT = 12;
export const OWN_PICTURE_SIDE = 1024;

const PICTURE_KINDS = new Set<Asset['kind']>(['image', 'spritesheet', 'model', 'character']);

/** An image, sprite sheet or model file (what the review treats as a picture). */
export function isPictureAsset(a: Asset): boolean {
  if (PICTURE_KINDS.has(a.kind)) return true;
  return typeof a.mime === 'string' && a.mime.startsWith('image/');
}

/** A file of mMiner's art library, shipped as is from library/ (never a blob made on the device). */
export function isLibraryFile(a: Asset): boolean {
  return !a.blobKey && typeof a.meta.url === 'string' && /^(?:\.?\/)?library\//.test(a.meta.url);
}

/** The creator's own pictures and models in the project; with used, only those the game uses. */
export function ownPictures(project: Project, used?: ReadonlySet<string>): Asset[] {
  return project.assets.filter((a) => isPictureAsset(a) && !isLibraryFile(a) && (!used || used.has(a.id)));
}

/** The words the studio shows when a game already has all the own pictures the feed takes. */
export const OWN_PICTURES_FULL = `A game can have up to ${OWN_PICTURE_LIMIT} of your own pictures and models (the feed checks each one). Remove one you no longer use in Assets to add another.`;

/** Downscales one picture to maxSide on its longest side; null when it is already that small or cannot be read. */
export type PictureResizer = (bytes: Uint8Array, mime: string, maxSide: number) => Promise<{ bytes: Uint8Array; mime: string; width: number; height: number } | null>;

/**
 * The creator's own images bigger than OWN_PICTURE_SIDE, downscaled for a feed build. Returns the
 * project to pack (a copy when a picture changed: its new size, and its type if the browser encoded
 * another one) and the asset bytes to ship. Library art and models stay as they are.
 */
export async function downscaleOwnPictures(project: Project, assets: Record<string, Uint8Array>, resize: PictureResizer): Promise<{ project: Project; assets: Record<string, Uint8Array> }> {
  const out = { ...assets };
  let p = project;
  for (const a of ownPictures(project)) {
    const bytes = assets[a.id];
    if (!bytes || a.kind === 'model' || a.kind === 'character') continue;
    const w = Number(a.meta.width) || 0, h = Number(a.meta.height) || 0;
    if (w && h && Math.max(w, h) <= OWN_PICTURE_SIDE) continue; // known to be small: no decoding
    const r = await resize(bytes, a.mime ?? 'image/png', OWN_PICTURE_SIDE);
    if (!r) continue;
    out[a.id] = r.bytes;
    if (p === project) p = clone(project);
    const c = p.assets.find((x) => x.id === a.id)!;
    c.mime = r.mime;
    c.bytes = r.bytes.byteLength;
    c.meta = { ...c.meta, width: r.width, height: r.height };
  }
  return { project: p, assets: out };
}
