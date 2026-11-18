/**
 * The service worker's route for the media bucket (step 28; Workbox's `generateSW` via vite-plugin-pwa
 * in `apps/web/vite.config.ts`). Node-safe: the config builds it, nothing in the app imports it.
 *
 * Every request to the bucket's origin from the feed's own document (the card's clip and poster, the
 * grid's posters, the prefetch's library files) is answered CacheFirst from `sap-media`: the keys are
 * content-hashed, so a cached object is never stale. The cache is capped (`MEDIA_CACHE_MAX_ENTRIES`
 * newest entries, a 30-day age limit, emptied first when the origin runs out of quota); with every clip
 * under its 600 KB budget and a picture under 20 KB, the catalog's preview set fits in a few MB.
 *
 * Only readable responses are kept (status 200): the card asks for its clip and posters with
 * `crossOrigin="anonymous"` (`src/media/media.ts` `mediaCrossOrigin`), so they are CORS responses the
 * worker can store at their size and slice. A `<video>` asks for byte ranges: a range request the cache
 * cannot answer is fetched WHOLE (`wholeFile`: a clip is at most 600 KB) so the full 200 is stored, and
 * the later ranges are cut from it (`rangeRequests`). The game frames load from the game origin, which
 * this worker does not control: the player's own requests use the HTTP cache (the objects are
 * `immutable` for a year).
 */

/** The cache's name in Cache Storage. */
export const MEDIA_CACHE_NAME = 'sap-media';
/** At most this many objects (the oldest go first): the 14 games' clip, still and poster plus the library files the prefetch warms fit with room. */
export const MEDIA_CACHE_MAX_ENTRIES = 150;
/** An object unused this long is dropped. */
export const MEDIA_CACHE_MAX_AGE_SECONDS = 30 * 24 * 3600;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The route's pattern: every URL of the bucket's origin (Workbox needs a cross-origin pattern to match from the start). */
export function mediaRoutePattern(mediaOrigin: string): RegExp {
  return new RegExp(`^${escapeRegExp(new URL(mediaOrigin).origin)}/`);
}

/**
 * A Workbox plugin: a request with a `Range` header goes to the network without it, so the bucket
 * answers the whole file with 200 (cacheable) instead of a 206 (not). Workbox copies this function's
 * source into `sw.js`: it may not reference anything outside itself.
 */
export const wholeFile = {
  requestWillFetch: async ({ request }: { request: Request }): Promise<Request> => {
    if (!request.headers.has('range')) return request;
    const headers = new Headers(request.headers);
    headers.delete('range');
    return new Request(request.url, { method: request.method, headers, mode: request.mode === 'navigate' ? 'same-origin' : request.mode, credentials: request.credentials, redirect: request.redirect, referrerPolicy: request.referrerPolicy, integrity: request.integrity });
  },
};

/** The shape of one `workbox.runtimeCaching` entry this file writes (a subset of workbox-build's `RuntimeCaching`). */
export interface MediaRuntimeCaching {
  urlPattern: RegExp;
  handler: 'CacheFirst';
  options: {
    cacheName: string;
    plugins: Array<typeof wholeFile>;
    cacheableResponse: { statuses: number[] };
    expiration: { maxEntries: number; maxAgeSeconds: number; purgeOnQuotaError: boolean };
    rangeRequests: boolean;
  };
}

/** The runtime caching entry for the media bucket, or none when the build reads media locally. */
export function mediaRuntimeCaching(mediaOrigin: string | null): MediaRuntimeCaching[] {
  if (!mediaOrigin) return [];
  return [
    {
      urlPattern: mediaRoutePattern(mediaOrigin),
      handler: 'CacheFirst',
      options: {
        cacheName: MEDIA_CACHE_NAME,
        plugins: [wholeFile],
        cacheableResponse: { statuses: [200] },
        expiration: { maxEntries: MEDIA_CACHE_MAX_ENTRIES, maxAgeSeconds: MEDIA_CACHE_MAX_AGE_SECONDS, purgeOnQuotaError: true },
        rangeRequests: true,
      },
    },
  ];
}
