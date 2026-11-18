/**
 * Prefetch for the cards around the active one (step 11): the game JSON and the assets it names,
 * fetched by the feed at low priority with the same absolute URLs the game origin's player will
 * ask for, so the player's requests are answered from the HTTP cache (the catalog responses carry
 * wildcard CORS and no `Vary: Origin`, so one cached copy serves both origins; the HTTP cache
 * partition is shared because both origins are one site, see HANDOFF). Each URL is fetched once per
 * page; bodies are read to the end so the cache keeps them. `<link rel="prefetch">` was the
 * fallback considered: `fetch` is universal and `priority: 'low'` is ignored where unsupported.
 */
import { absoluteGameUrl, isInline, isThirdParty, type CatalogEntry } from '../catalog/catalog';
import { mediaUrl } from '../media/media';

export interface PrefetchResult {
  url: string;
  /** The asset URLs the game names, absolute. */
  assets: string[];
  /** The JSON and every asset were fetched successfully. */
  ok: boolean;
}

export interface Prefetcher {
  /** Prefetches a game JSON and its assets; the same URL is fetched once (the first promise is reused). */
  prefetch(url: string): Promise<PrefetchResult>;
  has(url: string): boolean;
  readonly size: number;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const LOW: RequestInit = { priority: 'low', credentials: 'omit' };

/**
 * The absolute asset URLs a game JSON names (`assets: {slot: url}`), resolved against the JSON's URL.
 * Step 28: then through the media resolver (`mediaUrl` by default), so the feed warms the very URL the
 * player will load: the R2 copy when the manifest lists it, else the feed origin's file.
 */
export function assetUrls(json: unknown, base: string, resolve: (href: string) => string = mediaUrl): string[] {
  if (typeof json !== 'object' || json === null) return [];
  const assets = (json as { assets?: unknown }).assets;
  if (typeof assets !== 'object' || assets === null) return [];
  const urls: string[] = [];
  for (const href of Object.values(assets as Record<string, unknown>)) {
    if (typeof href !== 'string' || !href) continue;
    try {
      urls.push(resolve(new URL(href, base).href));
    } catch {
      // A URL the player cannot resolve either: nothing to warm.
    }
  }
  return [...new Set(urls)];
}

/** Fetches `url` at low priority and reads the body to the end (a cache entry needs the whole body). */
export async function warmUrl(url: string, fetchImpl: FetchLike): Promise<boolean> {
  try {
    const response = await fetchImpl(url, LOW);
    if (!response.ok) return false;
    await response.arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

export function createPrefetcher(fetchImpl: FetchLike = (input, init) => fetch(input, init)): Prefetcher {
  const pending = new Map<string, Promise<PrefetchResult>>();
  const prefetch = async (url: string): Promise<PrefetchResult> => {
    let json: unknown;
    try {
      const response = await fetchImpl(url, LOW);
      if (!response.ok) return { url, assets: [], ok: false };
      json = await response.json();
    } catch {
      return { url, assets: [], ok: false };
    }
    const assets = assetUrls(json, url);
    const results = await Promise.all(assets.map((asset) => warmUrl(asset, fetchImpl)));
    return { url, assets, ok: results.every(Boolean) };
  };
  return {
    prefetch(url) {
      const known = pending.get(url);
      if (known) return known;
      const result = prefetch(url);
      pending.set(url, result);
      return result;
    },
    has: (url) => pending.has(url),
    get size() {
      return pending.size;
    },
  };
}

/**
 * What the feed warms for a catalog entry (step 21): an engine game's JSON and the assets it names;
 * nothing for a third-party build. A build is a page with no engine JSON: its entry JSON is never
 * read at runtime, and its page and scripts load in a sandboxed (opaque-origin) frame whose requests
 * do not share the feed's HTTP cache partition (a page fetched by the feed is keyed apart from the
 * same page navigated in a frame), so a fetch from here would cost bandwidth and save nothing. The
 * warm next card's held frame is the build's prefetch: it loads the page and waits for its mode.
 * Returns null when nothing is fetched (step 35: nor for a game handed over as JSON, which has no URL).
 */
export function prefetchEntry(prefetcher: Prefetcher, entry: Pick<CatalogEntry, 'url' | 'source' | 'game'>): Promise<PrefetchResult> | null {
  if (isThirdParty(entry) || isInline(entry)) return null;
  return prefetcher.prefetch(absoluteGameUrl(entry));
}

/** The app's one prefetcher: one fetch per URL for the page's life. */
export const gamePrefetcher: Prefetcher = createPrefetcher();
