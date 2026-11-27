import { retiredIds, type CatalogV2Index } from '@sap/shared/catalog-v2';
import type { CatalogEntry, CatalogIndex } from './catalog';
import { CATALOG_V2_INDEX_URL } from './gate';

/**
 * v2.0 step 20 (`e2catlg`), the LAZY gated chunk: the rebuilt catalog over the published one, loaded only on a page whose
 * gate is on (`gate.ts`; never in a production build without `VITE_SAP_V2_CATALOG=1`, where this module is not even in the
 * bundle). From `/catalog/v2/index.json` (`tools/catalog-form` `deckCatalog.ts`):
 *
 * - the v1 games keep their ids and their places; those the converter takes play on the v2 runtime (`converted`: the card
 *   asks the player page for it, `GameHost`), the first three templates' games are marked for the Classic shelf (`classic`);
 * - a game whose sunset has come (`retire.sunsets`, by hold rate) leaves the feed's deal (`retired`; a link, Saved, the
 *   profile and the Classic shelf still open it);
 * - the first-party decks join as trial games (`trial`): the feed deals them into its exploration slots (`session.ts`
 *   `applyPlan`, `@sap/shared/catalog-v2` `dealExplore`).
 *
 * A gated index that cannot be read leaves the published catalog as it is.
 */
export async function withCatalogV2(index: CatalogIndex, signal?: AbortSignal, today: string = new Date().toISOString().slice(0, 10)): Promise<CatalogIndex> {
  let gated: CatalogV2Index;
  try {
    const response = await fetch(new URL(CATALOG_V2_INDEX_URL, window.location.href).toString(), { signal });
    if (!response.ok) return index;
    gated = (await response.json()) as CatalogV2Index;
  } catch {
    return index;
  }
  return { games: mergeCatalogV2(index.games, gated, today) };
}

/** The published games with the gated index laid over them (pure; `withCatalogV2` fetches). */
export function mergeCatalogV2(games: readonly CatalogEntry[], gated: CatalogV2Index, today: string): CatalogEntry[] {
  const converted = new Set(gated.converted);
  const classic = new Set(gated.classic);
  const retired = retiredIds(gated.retire.sunsets, today);
  const ids = new Set(games.map((g) => g.id));
  const v1 = games.map((game): CatalogEntry => {
    const marks = {
      ...(converted.has(game.id) ? { converted: true } : {}),
      ...(classic.has(game.id) ? { classic: true } : {}),
      ...(retired.has(game.id) ? { retired: true } : {}),
    };
    return Object.keys(marks).length ? { ...game, ...marks } : game;
  });
  const decks = gated.games
    .filter((d) => !ids.has(d.id))
    .map((d): CatalogEntry => ({
      id: d.id,
      source: 'engine',
      template: d.template,
      category: d.category,
      title: d.title,
      creator: d.creator,
      creatorHandle: d.creatorHandle,
      tags: d.tags,
      length: d.length,
      url: d.url,
      kinds: d.kinds,
      shelf: d.shelf,
      lite: d.lite,
      // v2.0 step 26: the day it entered the catalog ("New this week" on Discover).
      ...(/^\d{4}-\d{2}-\d{2}$/.test(d.entered) ? { added: d.entered } : {}),
      trial: true,
      ...(retired.has(d.id) ? { retired: true } : {}),
    }));
  return [...v1, ...decks];
}
