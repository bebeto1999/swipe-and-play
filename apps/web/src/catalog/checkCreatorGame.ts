import { getManifest, validateCreatorGame, variantOf } from '@sap/templates';
import { isDeckJson, validateDeckForPlay } from '@sap/deck';
import { isMood } from '@sap/shared';
import type { CreatorGameRow } from '../social/creators';
import { creatorPreview } from '../create/creations';
import type { CatalogEntry } from './catalog';
import { CATALOG_V2_ALLOWED, catalogV2Page } from './gate';

/**
 * v1.1 step 3, the LAZY chunk (it carries the templates and zod, like Create): a published creator game's
 * definition checked against its template's schema and the creator rules (`validateCreatorGame`: an engine
 * game, library paths of its own slots or a checked picture key, no clip, no handle mode, at most 64 KB)
 * before it may play. The name on the card is the server's (`row.creator`), never the definition's.
 *
 * v2.0 step 22 (`e2remix`), BEHIND THE CATALOG GATE (`gate.ts`: Studio games open to players with the rebuilt catalog): a
 * published Studio game (a deck, `v: 2`) is checked by the player's own check (`validateDeckForPlay` at the Studio tier) and
 * plays inline on the v2 runtime, its card carrying its cards' kinds, a remix's credit and its maker's "no remix". With the
 * gate off a deck is dropped as before (the live feed of v1.2 plays v1 games only).
 */
export function checkCreatorGame(row: CreatorGameRow): CatalogEntry | null {
  if (isDeckJson(row.definition)) return CATALOG_V2_ALLOWED && catalogV2Page() ? checkCreatorDeck(row) : null;
  const manifest = getManifest(row.template);
  if (!manifest) return null;
  const checked = validateCreatorGame(manifest, { ...row.definition, id: row.id, creator: row.creator }, { photos: true });
  if (!checked.ok) return null;
  const game = checked.value as unknown as Record<string, unknown>;
  // v1.2 step 3: the variant the feed's spread counts beside the template.
  const variant = variantOf(manifest, checked.value.params);
  return {
    id: row.id,
    source: 'engine',
    template: row.template,
    ...(variant ? { variant } : {}),
    ...(row.category ? { category: row.category } : {}),
    title: row.title,
    creator: row.creator,
    ...(row.creator_handle ? { creatorHandle: row.creator_handle } : {}),
    ...(row.avatar ? { creatorAvatar: row.avatar } : {}),
    tags: row.moods.filter(isMood),
    length: row.length === 'medium' ? 'medium' : 'short',
    url: '',
    // v1.2 step 1: poster first (made on the creator's device at publish), the recorded clip once it is there.
    ...((preview) => (preview ? { preview } : {}))(creatorPreview(row.preview)),
    game,
    ...addedOf(row),
  };
}

/** v2.0 step 26: the UTC day a published game went live ("New this week" on Discover), when the server said. */
function addedOf(row: CreatorGameRow): { added?: string } {
  const at = row.published_at ? Date.parse(row.published_at) : NaN;
  return Number.isFinite(at) ? { added: new Date(at).toISOString().slice(0, 10) } : {};
}

/** v2.0 step 22: a published Studio game's card (above), or null when its deck would not play. */
export function checkCreatorDeck(row: CreatorGameRow): CatalogEntry | null {
  const checked = validateDeckForPlay({ ...row.definition, id: row.id, creator: row.creator }, { tier: 'studio' });
  if (!checked.ok) return null;
  const deck = checked.deck;
  const kinds = deck.cards.map((c) => c.kind);
  return {
    id: row.id,
    source: 'engine',
    template: row.template,
    ...(row.category ? { category: row.category } : {}),
    title: row.title,
    creator: row.creator,
    ...(row.creator_handle ? { creatorHandle: row.creator_handle } : {}),
    ...(row.avatar ? { creatorAvatar: row.avatar } : {}),
    tags: row.moods.filter(isMood),
    length: row.length === 'medium' ? 'medium' : 'short',
    url: '',
    ...((preview) => (preview ? { preview } : {}))(creatorPreview(row.preview)),
    game: deck as unknown as Record<string, unknown>,
    kinds,
    // v2.0 step 26: a deck a player published from Studio ("Made in Studio", the lime tag on its tile) and its day.
    studio: true,
    ...addedOf(row),
    ...(deck.remix ? { remix: { of: deck.remix.of, chain: deck.remix.chain.map((c) => ({ id: c.id, creator: c.creator, ...(c.title ? { title: c.title } : {}) })) } } : {}),
    ...(deck.noRemix ? { noRemix: true } : {}),
  };
}
