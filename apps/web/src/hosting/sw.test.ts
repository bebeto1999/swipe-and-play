import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEDIA_CACHE_MAX_AGE_SECONDS, MEDIA_CACHE_MAX_ENTRIES, MEDIA_CACHE_NAME, mediaRoutePattern, mediaRuntimeCaching, wholeFile } from './sw';

const MEDIA = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';

describe('a new release (2026-12-28)', () => {
  it('waits for the app to take it (src/shell/quietUpdate.ts), and the first install still takes charge of the open page', () => {
    const config = readFileSync(join(__dirname, '../../vite.config.ts'), 'utf8');
    expect(config).toMatch(/^\s*registerType: 'prompt',$/m);
    expect(config).toMatch(/^\s*clientsClaim: true,$/m);
    expect(config).not.toMatch(/skipWaiting:/);
  });
});

describe('the service worker’s media route (step 28)', () => {
  it('caches the bucket CacheFirst, capped, readable 200s only, ranges cut from the cache', () => {
    const [route] = mediaRuntimeCaching(`${MEDIA}/`);
    expect(route?.handler).toBe('CacheFirst');
    expect(route?.options).toEqual({
      cacheName: MEDIA_CACHE_NAME,
      plugins: [wholeFile],
      cacheableResponse: { statuses: [200] },
      expiration: { maxEntries: MEDIA_CACHE_MAX_ENTRIES, maxAgeSeconds: MEDIA_CACHE_MAX_AGE_SECONDS, purgeOnQuotaError: true },
      rangeRequests: true,
    });
    expect(MEDIA_CACHE_MAX_ENTRIES).toBeGreaterThanOrEqual(14 * 3);
  });

  it('has no route when the build reads media locally', () => {
    expect(mediaRuntimeCaching(null)).toEqual([]);
  });

  it('matches the bucket’s origin from the start and nothing else', () => {
    const pattern = mediaRoutePattern(MEDIA);
    expect(pattern.test(`${MEDIA}/clips/neon-metronome.fe8ed7f7.mp4`)).toBe(true);
    expect(pattern.test(`${MEDIA}/library/runner/hero/neon.10cb889b.svg`)).toBe(true);
    for (const url of [`https://evil.example/?u=${MEDIA}/clips/a.mp4`, 'https://pub-0123456789abcdef0123456789abcdef.r2.dev.evil.example/a.mp4', 'https://swipeandplay.pages.dev/catalog/assets/a/preview.mp4', 'https://pubx0123456789abcdef0123456789abcdef.r2.dev/a.mp4']) {
      expect(pattern.test(url), url).toBe(false);
    }
    // Workbox writes the pattern into sw.js with toString(): a plain literal.
    expect(String(pattern)).toBe('/^https:\\/\\/pub-0123456789abcdef0123456789abcdef\\.r2\\.dev\\//');
  });

  it('fetches a range request whole (a 200 the cache keeps), anything else as it is', async () => {
    const ranged = new Request(`${MEDIA}/clips/a.mp4`, { headers: { Range: 'bytes=0-', Accept: 'video/*' }, mode: 'cors', credentials: 'same-origin' });
    const whole = await wholeFile.requestWillFetch({ request: ranged });
    expect(whole.headers.has('range')).toBe(false);
    expect(whole.headers.get('accept')).toBe('video/*');
    expect(whole.url).toBe(ranged.url);
    expect(whole.mode).toBe('cors');
    const plain = new Request(`${MEDIA}/posters/a.svg`);
    expect(await wholeFile.requestWillFetch({ request: plain })).toBe(plain);
  });

  it('is self-contained, as Workbox copies its source into sw.js', () => {
    const source = String(wholeFile.requestWillFetch);
    expect(source).toMatch(/^async \(\{ request \}\) =>/);
    for (const outside of ['MEDIA_', 'escapeRegExp', 'mediaRoutePattern', 'import']) expect(source).not.toContain(outside);
  });
});
