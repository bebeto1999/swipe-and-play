import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogRuntimeCaching, CATALOG_CACHE_NAME } from '../hosting/sw';
import { loadCatalogIndex } from './catalog';

/**
 * The deck media fix (2026-11-27, found on the live site after the media upload): tiles stayed blank for a returning player
 * because the catalog's index was read STALE, from the service worker's stale-while-revalidate cache (and the HTTP cache's
 * `stale-while-revalidate`). The index and the manifests are now fetched `no-cache` and the worker answers them NetworkFirst.
 * Branch app-without-engine (2026-12-07): the gated catalog (`/catalog/v2/*`) and its decks went with the engine; the
 * published index's fix stays.
 */
const at = '/catalog/assets/pop-parade/';
const preview = { poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: 7 };
const build = { id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: ['quick-reflex'], length: 'short', url: '/catalog/pop-parade.json', preview };
const published = { games: [build] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the catalog is never read stale (the deck media fix)', () => {
  it('asks for the published index with no-cache, and a game keeps the preview the fresh index names', async () => {
    const asked: Array<{ url: string; cache: RequestCache | undefined }> = [];
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      asked.push({ url: new URL(input, window.location.href).pathname, cache: init?.cache });
      return new Response(JSON.stringify(published), { status: 200 });
    });
    const index = await loadCatalogIndex();
    expect(asked[0]).toEqual({ url: '/catalog/index.json', cache: 'no-cache' });
    expect(asked.some((a) => a.url.startsWith('/catalog/v2/'))).toBe(false);
    expect(index.games.find((g) => g.id === 'pop-parade')?.preview).toEqual(preview);
  });

  it('the service worker answers the catalog’s manifests NetworkFirst and the rest of its data stale-while-revalidate', () => {
    const [manifests, data] = catalogRuntimeCaching();
    const route = (path: string, sameOrigin = true) => catalogRuntimeCaching().find((r) => r.urlPattern({ url: new URL(`https://swipeandplay.pages.dev${path}`), sameOrigin }))?.handler ?? null;
    expect(manifests?.handler).toBe('NetworkFirst');
    expect(manifests?.options.cacheName).toBe(CATALOG_CACHE_NAME);
    expect(manifests?.options.networkTimeoutSeconds).toBeGreaterThan(0);
    expect(data?.handler).toBe('StaleWhileRevalidate');
    for (const path of ['/catalog/index.json', '/catalog/media.json', '/catalog/clips.json']) expect(route(path), path).toBe('NetworkFirst');
    for (const path of ['/catalog/pop-parade.json', '/catalog/assets/pop-parade/poster.svg']) expect(route(path), path).toBe('StaleWhileRevalidate');
    // Branch app-without-engine: the library and the packs went with the engine; the worker leaves those paths alone.
    for (const path of ['/library/library.json', '/packs/packs.json']) expect(route(path), path).toBeNull();
    expect(route('/catalog/index.json', false)).toBeNull();
    expect(route('/index.html')).toBeNull();
  });
});
