/**
 * The first-party catalog as the feed reads it: `/catalog/index.json` on the feed origin, written
 * by `tools/catalog-form` (`buildCatalog`). One entry per game, in hand order; `url` is the game
 * JSON, root-relative to the feed origin. The game origin's player fetches it cross-origin, so the
 * feed always hands it over as an absolute URL (see `GameHost`).
 */
export interface CatalogEntry {
  id: string;
  template: string;
  title: string;
  creator: string;
  tags: string[];
  length: 'short' | 'medium';
  url: string;
}

export interface CatalogIndex {
  games: CatalogEntry[];
}

export const CATALOG_INDEX_URL = '/catalog/index.json';

/** Fetches the catalog index from the feed origin. Throws on a network or HTTP failure. */
export async function loadCatalogIndex(signal?: AbortSignal): Promise<CatalogIndex> {
  const response = await fetch(new URL(CATALOG_INDEX_URL, window.location.href).toString(), { signal });
  if (!response.ok) throw new Error(`The catalog index answered ${response.status}`);
  return (await response.json()) as CatalogIndex;
}

/** The absolute URL of a catalog game's JSON, the form the game origin needs. */
export function absoluteGameUrl(entry: Pick<CatalogEntry, 'url'>): string {
  return new URL(entry.url, window.location.href).toString();
}
