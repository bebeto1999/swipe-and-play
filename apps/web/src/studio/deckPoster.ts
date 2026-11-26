import { POSTER_MAX_BYTES, POSTER_SIZE, isScreenedPhotoPath } from '@sap/shared';
import { SIZE_UNITS, WORLD, dialsOf, isPackManifestData, packDir, packFrame, packManifestUrl, packSlotOf, type Card, type Deck, type PackManifestData, type Thing } from '@sap/deck';
import { POSTER_QUALITIES, browserPosterDeps, dataUrlBytes, type PosterDeps, type PosterImage } from '../create/poster';

/**
 * The poster a Studio game goes live with (v2.0 step 14d, `e2studi`; Lite's `create/poster.ts` for a v1 game): its FIRST
 * card as the world draws it before anything moves, phone-shaped (`POSTER_SIZE`, the world's own 360 by 640): the sky of
 * the card's time of day, the pack's three scenery layers (none for a card that shows the sky only), then every thing
 * the card places where it puts it, at its size, in its pack picture (a ground strip as its tile across, a library
 * picture as it is). Not the runtime's own frame: the world runs in the game origin's cross-origin frame, which the editor
 * cannot read. The creator's own pictures are drawn only once CHECKED (v2.0 step 16: a drawing's `photos/...` key, from
 * this device's copy, `pictures`): the publish function screens a poster that shows one like a photo, and a picture still
 * on the device is never sent (Publish has it checked first).
 *
 * `deckPosterPlan` is pure (what goes where); `renderDeckPoster` draws it and encodes it like Lite's (WebP, PNG where the
 * browser has none, under `POSTER_MAX_BYTES`), or answers null (no canvas, a pack or a picture that did not load, too big):
 * the game then goes live without a poster and the live preview shows from the start.
 */
/** The runtime's skies (`@sap/runtime` render.ts `SKIES`): the poster is the game's picture, outside the app's tokens. */
const SKIES: Readonly<Record<string, { top: string; bottom: string }>> = {
  dawn: { top: '#F6C9A0', bottom: '#FBE7C6' },
  day: { top: '#8ED3F5', bottom: '#DDF3FF' },
  dusk: { top: '#6B5FA8', bottom: '#F28C6B' },
  night: { top: '#141C3A', bottom: '#2B3566' },
};

export interface DeckPosterSprite {
  /** Where its picture comes from: a pack slot (`slot`) or a same-origin URL (`url`). */
  slot?: string;
  url?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** contain: the picture's whole frame in the box; tile: repeated across the box at its height (a ground strip). */
  fit: 'contain' | 'tile' | 'layer';
  /** v2.0 step 16: a drawing, scaled up without smoothing. */
  crisp?: boolean;
}

export interface DeckPosterPlan {
  width: number;
  height: number;
  top: string;
  bottom: string;
  pack: string | null;
  sprites: DeckPosterSprite[];
}

/** A ground strip as the runtime lays it (step 4: a `still` box of size `huge`). */
const isStrip = (thing: Thing) => thing.body.is === 'still' && thing.body.shape === 'box' && thing.look.size === 'huge';

/** The poster's layout from the deck's first card (pure); `pictures` are this device's copies of checked own pictures (key to data URL). */
export function deckPosterPlan(deck: Deck, pictures: Readonly<Record<string, string>> = {}): DeckPosterPlan {
  const card: Card | undefined = deck.cards[0];
  const sky = SKIES[dialsOf(deck, card).timeOfDay] ?? { top: '#8ED3F5', bottom: '#DDF3FF' };
  const sprites: DeckPosterSprite[] = [];
  const scale = POSTER_SIZE.width / WORLD.w;
  if (deck.pack !== undefined && card?.backdrop !== 'none') {
    for (const slot of ['layer-far', 'layer-mid', 'layer-near']) sprites.push({ slot, x: 0, y: 0, w: POSTER_SIZE.width, h: POSTER_SIZE.height, fit: 'layer' });
  }
  for (const p of card?.put ?? []) {
    const thing = deck.things.find((t) => t.id === p.of);
    if (!thing) continue;
    const size = SIZE_UNITS[thing.look.size ?? 'medium'];
    const strip = isStrip(thing);
    const w = (strip ? WORLD.w * 2 : size) * scale;
    const h = (strip ? 40 : size) * scale;
    const x = p.x * scale;
    const y = p.y * scale;
    if (x >= POSTER_SIZE.width || y >= POSTER_SIZE.height || x + w <= 0 || y + h <= 0) continue;
    const slot = packSlotOf(thing.look.art);
    const sprite: DeckPosterSprite = { x, y, w, h, fit: strip ? 'tile' : 'contain' };
    if (slot) sprites.push({ ...sprite, slot });
    else if (thing.look.art.startsWith('/library/')) sprites.push({ ...sprite, url: thing.look.art });
    else if (isScreenedPhotoPath(thing.look.art) && pictures[thing.look.art]) sprites.push({ ...sprite, url: pictures[thing.look.art] as string, crisp: true });
  }
  return { width: POSTER_SIZE.width, height: POSTER_SIZE.height, top: sky.top, bottom: sky.bottom, pack: deck.pack ?? null, sprites };
}

/** The pack's manifest (same origin: `/packs/<id>/pack.json`), or null. */
async function loadManifest(id: string, fetcher: typeof fetch): Promise<PackManifestData | null> {
  const response = await fetcher(packManifestUrl(id));
  if (!response.ok) return null;
  const json: unknown = await response.json();
  return isPackManifestData(json) ? json : null;
}

export interface DeckPosterDeps extends PosterDeps {
  fetch: typeof fetch;
}

/** Draws a plan and encodes it, or null. */
export async function renderDeckPoster(plan: DeckPosterPlan, deps: DeckPosterDeps): Promise<string | null> {
  const canvas = deps.canvas();
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return null;
  canvas.width = plan.width;
  canvas.height = plan.height;
  const gradient = context.createLinearGradient(0, 0, 0, plan.height);
  gradient.addColorStop(0, plan.top);
  gradient.addColorStop(1, plan.bottom);
  context.fillStyle = gradient;
  context.fillRect(0, 0, plan.width, plan.height);
  const manifest = plan.pack !== null && plan.sprites.some((s) => s.slot) ? await loadManifest(plan.pack, deps.fetch) : null;
  if (plan.pack !== null && plan.sprites.some((s) => s.slot) && !manifest) return null;
  const sources = new Set<string>();
  for (const s of plan.sprites) {
    if (s.url) sources.add(s.url);
    const frame = s.slot && manifest ? packFrame(manifest, s.slot) : null;
    if (frame && plan.pack) sources.add(`${packDir(plan.pack)}${frame.atlas}`);
  }
  const loaded = new Map<string, PosterImage>();
  try {
    for (const [src, image] of await Promise.all([...sources].map(async (src) => [src, await deps.load(src)] as const))) loaded.set(src, image);
  } catch {
    return null;
  }
  for (const s of plan.sprites) {
    const frame = s.slot && manifest ? packFrame(manifest, s.slot) : null;
    const src = s.url ?? (frame && plan.pack ? `${packDir(plan.pack)}${frame.atlas}` : null);
    const picture = src ? loaded.get(src) : undefined;
    if (!picture) continue;
    const image = picture.image as never;
    const [sx, sy, sw, sh] = frame ? [frame.x, frame.y, frame.w, frame.h] : [0, 0, picture.width, picture.height];
    if (sw <= 0 || sh <= 0) continue;
    if (s.fit === 'layer') {
      // A layer is as wide as the poster, its foot on the poster's foot (the runtime's parallax at the camera's start).
      const h = (sh * s.w) / sw;
      context.drawImage(image, sx, sy, sw, sh, 0, s.y + s.h - h, s.w, h);
    } else if (s.fit === 'tile') {
      const w = (sw * s.h) / sh;
      for (let x = s.x; x < Math.min(s.x + s.w, plan.width); x += w) context.drawImage(image, sx, sy, sw, sh, x, s.y, w, s.h);
    } else {
      const scale = Math.min(s.w / sw, s.h / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      // (Lite's poster context type has no smoothing switch; a browser's 2D context has.)
      const smoothing = context as { imageSmoothingEnabled?: boolean };
      if (s.crisp) smoothing.imageSmoothingEnabled = false;
      context.drawImage(image, sx, sy, sw, sh, s.x + (s.w - dw) / 2, s.y + (s.h - dh) / 2, dw, dh);
      if (s.crisp) smoothing.imageSmoothingEnabled = true;
    }
  }
  for (const quality of POSTER_QUALITIES) {
    const webp = canvas.toDataURL('image/webp', quality);
    const url = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
    if (dataUrlBytes(url) <= POSTER_MAX_BYTES) return url;
    if (!webp.startsWith('data:image/webp')) return null;
  }
  return null;
}

export const browserDeckPosterDeps: DeckPosterDeps = { ...browserPosterDeps, fetch: (input, init) => fetch(input, init) };

/** The poster of a deck about to be published (a data URL), or null. Never rejects. */
export async function makeDeckPoster(deck: Deck, pictures: Readonly<Record<string, string>> = {}, deps: DeckPosterDeps = browserDeckPosterDeps): Promise<string | null> {
  try {
    return await renderDeckPoster(deckPosterPlan(deck, pictures), deps);
  } catch {
    return null;
  }
}
