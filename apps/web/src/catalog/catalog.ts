/**
 * The first-party catalog as the feed reads it: `/catalog/index.json` on the feed origin, written
 * by `tools/catalog-form` (`buildCatalog`). One entry per game, in hand order; `url` is the game
 * JSON, root-relative to the feed origin. The game origin's player fetches it cross-origin, so the
 * feed always hands it over as an absolute URL (see `GameHost`).
 */
/**
 * The card's preview (step 12), as the game JSON and the index carry it: a short muted clip
 * (MP4 or WebM) and a poster, URLs relative to the game JSON like its assets, and the clip's length.
 */
export interface CatalogPreview {
  clip?: string;
  poster?: string;
  seconds?: number;
}

export interface CatalogEntry {
  id: string;
  template: string;
  /** The template's category (step 20: `timing`, `runner`, `physics`), written by the form from the manifest. */
  category?: string;
  title: string;
  creator: string;
  /** Moods from the vocabulary (step 20, `@sap/shared` `MOODS`); the card shows them by their labels. */
  tags: string[];
  length: 'short' | 'medium';
  url: string;
  preview?: CatalogPreview;
  /**
   * Handle mode (step 13): the game needs vertical input of its own, so during play the feed
   * leaves the swipe to it and shows an edge handle to leave. The game also says so in `sap:ready`;
   * the index copy lets the card know before the game has loaded.
   */
  handleMode?: boolean;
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

/** The absolute URL of a preview file (clip or poster) named by an entry: relative to its game JSON, like the game's assets. */
export function previewUrl(entry: Pick<CatalogEntry, 'url'>, href: string | undefined): string | undefined {
  if (!href) return undefined;
  try {
    return new URL(href, absoluteGameUrl(entry)).toString();
  } catch {
    return undefined;
  }
}
