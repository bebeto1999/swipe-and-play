import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPackManifestData, packFrame, type Deck, type PackManifestData } from '@sap/deck';
import { deckPosterPlan, type DeckPosterPlan } from '@sap/deck/poster';

/**
 * The catalog decks' posters (the deck media step): each deck's `poster.svg`, the tile's and the card's first paint, as v1's
 * drawn `poster.svg` is a v1 game's. It is Studio's deck poster (`@sap/deck/poster` `deckPosterPlan`: the first card as the
 * world draws it before anything moves, the sky of its time of day, the pack's three layers, every thing it places), drawn
 * the way `apps/web/src/studio/deckPoster.ts` `renderDeckPoster` draws it on a canvas, but written as an SVG so the form can
 * make it in Node with no browser and `catalog:check` can hold it byte for byte: the same deck and pack give the same bytes.
 *
 * A pack picture is its atlas's frame: the atlas (the pack's own WebP, as the player loads it) is embedded ONCE as a data URL
 * (an SVG shown by `<img>` loads nothing outside itself) and each sprite shows its frame through a nested `<svg viewBox>`,
 * which crops it exactly as `drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)` does. A library picture is embedded whole.
 */

/** Where the poster's pictures come from: a pack's manifest, and the bytes of a file under the feed origin's `public/`. */
export interface DeckPosterSources {
  pack(id: string): PackManifestData | null;
  /** A root-relative path (`/packs/<id>/things-256.webp`, `/library/...svg`): its bytes, or null. */
  file(path: string): Uint8Array | null;
}

/** The web app's `public/` folder as the poster's sources (the packs and the library the feed origin serves). */
export function diskPosterSources(publicDir: string): DeckPosterSources {
  const read = (path: string): Uint8Array | null => {
    const file = join(publicDir, ...path.replace(/^\//, '').split('/'));
    return existsSync(file) ? readFileSync(file) : null;
  };
  return {
    pack(id) {
      const bytes = read(`/packs/${id}/pack.json`);
      if (!bytes) return null;
      const json: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
      return isPackManifestData(json) ? json : null;
    },
    file: read,
  };
}

/** Numbers as the SVG writes them: two places, no `-0`, no trailing zeros (stable text). */
export const svgNumber = (n: number): string => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

const TYPES: Readonly<Record<string, string>> = { webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml' };
const typeOf = (path: string): string | null => TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? null;

/** An SVG file's own size: its width and height, else its viewBox's. */
export function svgSize(text: string): { w: number; h: number } | null {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const attr = (name: string) => new RegExp(`\\s${name}="([0-9.]+)(?:px)?"`).exec(root)?.[1];
  const w = Number(attr('width'));
  const h = Number(attr('height'));
  if (w > 0 && h > 0) return { w, h };
  const box = /\sviewBox="([^"]+)"/.exec(root)?.[1]?.trim().split(/[\s,]+/).map(Number);
  if (box && box.length === 4 && (box[2] ?? 0) > 0 && (box[3] ?? 0) > 0) return { w: box[2] as number, h: box[3] as number };
  return null;
}

/** The plan as an SVG (null when a pack the plan names is missing: the catalog then refuses the deck). */
export function posterSvg(plan: DeckPosterPlan, sources: DeckPosterSources): string | null {
  const manifest = plan.pack !== null && plan.sprites.some((s) => s.slot) ? sources.pack(plan.pack) : null;
  if (plan.pack !== null && plan.sprites.some((s) => s.slot) && !manifest) return null;
  const images = new Map<string, { id: string; w: number; h: number; href: string }>();
  const image = (path: string, w: number, h: number) => {
    let found = images.get(path);
    if (!found) {
      const bytes = sources.file(path);
      const type = typeOf(path);
      if (!bytes || !type) return null;
      found = { id: `p${images.size}`, w, h, href: `data:${type};base64,${Buffer.from(bytes).toString('base64')}` };
      images.set(path, found);
    }
    return found;
  };
  const n = svgNumber;
  const body: string[] = [];
  /** One `drawImage(picture, sx, sy, sw, sh, dx, dy, dw, dh)`. */
  const draw = (id: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) =>
    body.push(`<svg x="${n(dx)}" y="${n(dy)}" width="${n(dw)}" height="${n(dh)}" viewBox="${n(sx)} ${n(sy)} ${n(sw)} ${n(sh)}" preserveAspectRatio="none"><use href="#${id}"/></svg>`);
  for (const s of plan.sprites) {
    const frame = s.slot && manifest ? packFrame(manifest, s.slot) : null;
    let picture: { id: string; w: number; h: number } | null = null;
    let rect: [number, number, number, number];
    if (frame && manifest && plan.pack) {
      const atlas = manifest.atlases.find((a) => a.file === frame.atlas);
      if (!atlas) continue;
      picture = image(`/packs/${plan.pack}/${frame.atlas}`, atlas.w, atlas.h);
      rect = [frame.x, frame.y, frame.w, frame.h];
    } else if (s.url && s.url.startsWith('/library/') && s.url.endsWith('.svg')) {
      const bytes = sources.file(s.url);
      const size = bytes ? svgSize(Buffer.from(bytes).toString('utf8')) : null;
      if (!size) continue;
      picture = image(s.url, size.w, size.h);
      rect = [0, 0, size.w, size.h];
    } else continue; // a creator's own picture never reaches a catalog deck
    if (!picture) continue;
    const [sx, sy, sw, sh] = rect;
    if (sw <= 0 || sh <= 0) continue;
    if (s.fit === 'layer') {
      // A layer is as wide as the poster, its foot on the poster's foot (the runtime's parallax at the camera's start).
      const h = (sh * s.w) / sw;
      draw(picture.id, sx, sy, sw, sh, 0, s.y + s.h - h, s.w, h);
    } else if (s.fit === 'tile') {
      const w = (sw * s.h) / sh;
      for (let x = s.x; x < Math.min(s.x + s.w, plan.width); x += w) draw(picture.id, sx, sy, sw, sh, x, s.y, w, s.h);
    } else {
      const scale = Math.min(s.w / sw, s.h / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      draw(picture.id, sx, sy, sw, sh, s.x + (s.w - dw) / 2, s.y + (s.h - dh) / 2, dw, dh);
    }
  }
  const defs = [...images.values()].map((i) => `<image id="${i.id}" width="${i.w}" height="${i.h}" href="${i.href}"/>`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}">`,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${plan.top}"/><stop offset="1" stop-color="${plan.bottom}"/></linearGradient>${defs.join('')}</defs>`,
    `<rect width="${plan.width}" height="${plan.height}" fill="url(#sky)"/>`,
    ...body,
    '</svg>',
    '',
  ].join('\n');
}

/** A catalog deck's poster SVG, or null (a pack missing on disk). */
export function deckPosterSvg(deck: Deck, sources: DeckPosterSources): string | null {
  return posterSvg(deckPosterPlan(deck), sources);
}
