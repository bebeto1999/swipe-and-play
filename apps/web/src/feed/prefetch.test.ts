import { describe, expect, it, vi } from 'vitest';
import { assetUrls, createPrefetcher, prefetchEntry, warmUrl } from './prefetch';

const GAME = 'http://feed.test/catalog/dune-dash.json';
const JSON_BODY = { id: 'dune-dash', assets: { hero: '/catalog/assets/dune-dash/hero.svg', jump: 'assets/dune-dash/jump.wav', same: '/catalog/assets/dune-dash/hero.svg', none: '' } };

function server(status = 200) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith('.json')) return new Response(JSON.stringify(JSON_BODY), { status, headers: { 'content-type': 'application/json' } });
    return new Response(new Uint8Array([1, 2, 3]), { status });
  });
  return { fetchImpl, calls };
}

describe('prefetch: the next card’s game and assets', () => {
  it('resolves the asset URLs against the game JSON’s URL, once each, skipping what is not a URL', () => {
    expect(assetUrls(JSON_BODY, GAME)).toEqual(['http://feed.test/catalog/assets/dune-dash/hero.svg', 'http://feed.test/catalog/assets/dune-dash/jump.wav']);
    expect(assetUrls({}, GAME)).toEqual([]);
    expect(assetUrls(null, GAME)).toEqual([]);
    expect(assetUrls({ assets: 'nope' }, GAME)).toEqual([]);
  });

  it('fetches the JSON and every asset at low priority without credentials, reading the bodies', async () => {
    const { fetchImpl, calls } = server();
    const prefetcher = createPrefetcher(fetchImpl);
    const result = await prefetcher.prefetch(GAME);
    expect(result).toEqual({ url: GAME, assets: ['http://feed.test/catalog/assets/dune-dash/hero.svg', 'http://feed.test/catalog/assets/dune-dash/jump.wav'], ok: true });
    expect(calls.map((c) => c.url)).toEqual([GAME, 'http://feed.test/catalog/assets/dune-dash/hero.svg', 'http://feed.test/catalog/assets/dune-dash/jump.wav']);
    for (const call of calls) expect(call.init).toMatchObject({ priority: 'low', credentials: 'omit' });
  });

  it('fetches a URL once for the page’s life, even when asked again while in flight', async () => {
    const { fetchImpl } = server();
    const prefetcher = createPrefetcher(fetchImpl);
    const first = prefetcher.prefetch(GAME);
    const second = prefetcher.prefetch(GAME);
    expect(second).toBe(first);
    await first;
    await prefetcher.prefetch(GAME);
    expect(fetchImpl).toHaveBeenCalledTimes(3); // the JSON and its two assets, nothing twice
    expect(prefetcher.has(GAME)).toBe(true);
    expect(prefetcher.size).toBe(1);
  });

  it('reports a failure without throwing: a bad status, a network error, bad JSON, a missing asset', async () => {
    const bad = createPrefetcher(server(404).fetchImpl);
    expect(await bad.prefetch(GAME)).toEqual({ url: GAME, assets: [], ok: false });
    const offline = createPrefetcher(vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await offline.prefetch(GAME)).toEqual({ url: GAME, assets: [], ok: false });
    const notJson = createPrefetcher(vi.fn(async () => new Response('<html>', { status: 200 })));
    expect((await notJson.prefetch(GAME)).ok).toBe(false);
    const missingAsset = createPrefetcher(vi.fn(async (url: string) => (url.endsWith('.json') ? new Response(JSON.stringify(JSON_BODY)) : new Response('', { status: 404 }))));
    const result = await missingAsset.prefetch(GAME);
    expect(result.ok).toBe(false);
    expect(result.assets).toHaveLength(2);
    expect(await warmUrl('http://feed.test/x', vi.fn(async () => new Response('', { status: 500 })))).toBe(false);
  });
});

describe('prefetchEntry (step 21): what the feed warms per source', () => {
  it('warms an engine game’s JSON and assets, and nothing at all for a third-party build (a page with no engine JSON)', async () => {
    const { fetchImpl, calls } = server();
    const prefetcher = createPrefetcher(fetchImpl);
    const engine = await prefetchEntry(prefetcher, { url: GAME });
    expect(engine?.ok).toBe(true);
    expect(calls.map((c) => c.url)[0]).toBe(GAME);
    calls.length = 0;
    for (const source of ['submitted', 'licensed'] as const) {
      expect(prefetchEntry(prefetcher, { url: 'http://feed.test/catalog/pop-parade.json', source }), source).toBeNull();
    }
    expect(calls, 'no request for a build: its held frame loads the page').toEqual([]);
    expect(prefetcher.has('http://feed.test/catalog/pop-parade.json')).toBe(false);
    expect(await prefetchEntry(prefetcher, { url: GAME, source: 'engine' }), 'an engine entry that names its source, once per URL').toEqual(engine);
  });
});
