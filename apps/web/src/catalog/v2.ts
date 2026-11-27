import { fetchMediaManifest, type MediaManifest } from '@sap/shared';
import { retiredIds, type CatalogV2Index } from '@sap/shared/catalog-v2';
import { appMediaConfig, extendAppMedia, loadAppMedia } from '../media/media';
import type { CatalogEntry, CatalogIndex } from './catalog';
import { CATALOG_V2_INDEX_URL, CATALOG_V2_MEDIA_URL } from './gate';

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
  // The deck media step: the decks' media manifest, read beside the gated index (only with a media base, as the published one).
  const media = catalogV2Media();
  let gated: CatalogV2Index;
  try {
    // The deck media fix: the gated index fresh (a stale one, from before the decks had media, left their tiles blank).
    const response = await fetch(new URL(CATALOG_V2_INDEX_URL, window.location.href).toString(), { signal, cache: 'no-cache' });
    if (!response.ok) return index;
    gated = (await response.json()) as CatalogV2Index;
  } catch {
    return index;
  }
  const manifest = await media;
  if (manifest) {
    // After the published manifest (the same memoised load `loadCatalogIndex` waits for), so neither replaces the other.
    await loadAppMedia();
    extendAppMedia(manifest);
  }
  return { games: mergeCatalogV2(index.games, gated, today) };
}

/**
 * The deck media step: the gated catalog's media manifest (`/catalog/v2/media.json`, written by `npm run media:upload` beside
 * the decks: their posters, clips and stills in R2), or null: no request without a media base (tests, the lint, the e2e, a dev
 * build under automation), and a manifest that cannot be read leaves the decks' media on the feed origin.
 */
export async function catalogV2Media(fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>): Promise<MediaManifest | null> {
  if (!appMediaConfig()) return null;
  return fetchMediaManifest(new URL(CATALOG_V2_MEDIA_URL, window.location.href).toString(), fetchImpl);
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
      // The deck media step: its poster, clips and still (the gated media.json resolves them to R2, `withCatalogV2`).
      ...(d.preview ? { preview: d.preview } : {}),
      // v2.0 step 26: the day it entered the catalog ("New this week" on Discover).
      ...(/^\d{4}-\d{2}-\d{2}$/.test(d.entered) ? { added: d.entered } : {}),
      trial: true,
      ...(retired.has(d.id) ? { retired: true } : {}),
    }));
  return [...v1, ...decks];
}
