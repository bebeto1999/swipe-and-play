import { POSTER_SIZE, isScreenedPhotoPath } from '@sap/shared';
import { packSlotOf } from './art/packs';
import { dialsOf } from './deck';
import type { Card, Deck, Thing } from './schema';
import { SIZE_UNITS, WORLD } from './vocabulary';

/**
 * A deck's poster plan (v2.0 step 14d, moved here from the web app's `studio/deckPoster.ts` for the catalog's deck posters):
 * its FIRST card as the world draws it before anything moves, phone-shaped (`POSTER_SIZE`, the world's own 360 by 640): the
 * sky of the card's time of day, the pack's three scenery layers (none for a card that shows the sky only), then every thing
 * the card places where it puts it, at its size, in its pack picture (a ground strip as its tile across, a library picture as
 * it is). Pure (what goes where): Studio's publish draws it on a canvas (`apps/web/src/studio/deckPoster.ts`
 * `renderDeckPoster`), the catalog form writes it as a deterministic SVG (`tools/catalog-form/src/deckPoster.ts`).
 */

/** The runtime's skies (`@sap/runtime` render.ts `SKIES`): the poster is the game's picture, outside the app's tokens. */
export const POSTER_SKIES: Readonly<Record<string, { top: string; bottom: string }>> = {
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
  const sky = POSTER_SKIES[dialsOf(deck, card).timeOfDay] ?? { top: '#8ED3F5', bottom: '#DDF3FF' };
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
