import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogRuntimeCaching, CATALOG_CACHE_NAME } from '../hosting/sw';
import { loadCatalogIndex } from './catalog';
import { resetCatalogV2Page } from './gate';

/**
 * The deck media fix (2026-11-27, found on the live site after the media upload and the gated redeploy): the decks' tiles
 * stayed blank for a returning player because the catalog's index was read STALE, from the service worker's
 * stale-while-revalidate cache (and the HTTP cache's `stale-while-revalidate`): the gated index from before the decks had a
 * `preview`. The index and the manifests are now fetched `no-cache` and the worker answers them NetworkFirst.
 */
const at = '/catalog/v2/assets/puff-flyer/';
const preview = { poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: 7 };
const deck = { id: 'puff-flyer', source: 'engine', template: 'deck-run', category: 'runner', kinds: ['run'], shelf: 'run', title: 'Puff Flyer', creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: ['quick-reflex'], length: 'short', url: '/catalog/v2/puff-flyer.json', pack: 'puff-sky', entered: '2026-11-27', lite: ['speed'], preview };
const gated = { v: 2, gate: 'VITE_SAP_V2_CATALOG', games: [deck], converted: [], classic: [], retire: { rules: {}, sunsets: [] } };
const published = { games: [{ id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', tags: ['chill'], length: 'short', url: '/catalog/dune-dash.json' }] };

afterEach(() => {
  vi.unstubAllGlobals();
  resetCatalogV2Page(null);
});

describe('the catalog is never read stale (the deck media fix)', () => {
  it('asks for the published and the gated index with no-cache, and a deck keeps the preview the fresh index names', async () => {
    resetCatalogV2Page(true);
    const asked: Array<{ url: string; cache: RequestCache | undefined }> = [];
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      asked.push({ url: new URL(input).pathname, cache: init?.cache });
      return new Response(JSON.stringify(input.includes('/catalog/v2/') ? gated : published), { status: 200 });
    });
    const index = await loadCatalogIndex();
    expect(asked).toEqual([
      { url: '/catalog/index.json', cache: 'no-cache' },
      { url: '/catalog/v2/index.json', cache: 'no-cache' },
    ]);
    expect(index.games.find((g) => g.id === 'puff-flyer')?.preview).toEqual(preview);
  });

  it('the service worker answers the catalog’s manifests NetworkFirst and the rest of its data stale-while-revalidate', () => {
    const [manifests, data] = catalogRuntimeCaching();
    const route = (path: string, sameOrigin = true) => catalogRuntimeCaching().find((r) => r.urlPattern({ url: new URL(`https://swipeandplay.pages.dev${path}`), sameOrigin }))?.handler ?? null;
    expect(manifests?.handler).toBe('NetworkFirst');
    expect(manifests?.options.cacheName).toBe(CATALOG_CACHE_NAME);
    expect(manifests?.options.networkTimeoutSeconds).toBeGreaterThan(0);
    expect(data?.handler).toBe('StaleWhileRevalidate');
    for (const path of ['/catalog/index.json', '/catalog/media.json', '/catalog/clips.json', '/catalog/v2/index.json', '/catalog/v2/media.json', '/catalog/v2/clips.json']) expect(route(path), path).toBe('NetworkFirst');
    for (const path of ['/catalog/v2/puff-flyer.json', '/catalog/dune-dash.json', '/catalog/v2/assets/puff-flyer/poster.svg', '/library/library.json', '/packs/packs.json', '/packs/reef/pack.json']) expect(route(path), path).toBe('StaleWhileRevalidate');
    expect(route('/catalog/index.json', false)).toBeNull();
    expect(route('/index.html')).toBeNull();
  });
});
