import { describe, expect, it, vi } from 'vitest';
import {
  MEDIA_CACHE_CONTROL,
  MEDIA_MANIFEST_URL,
  MEDIA_MANIFEST_VERSION,
  createMediaResolver,
  fetchMediaManifest,
  isMediaKey,
  isMediaPath,
  loadMediaResolver,
  mediaBaseOf,
  mediaConfig,
  parseMediaManifest,
  type MediaManifest,
} from './media';

const BASE = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';
const WEB = 'https://swipeandplay.pages.dev';
const manifest: MediaManifest = {
  version: MEDIA_MANIFEST_VERSION,
  objects: {
    '/catalog/assets/dune-dash/preview.mp4': 'clips/dune-dash.0a1b2c3d.mp4',
    '/catalog/assets/dune-dash/poster.svg': 'posters/dune-dash.11223344.svg',
    '/library/runner/hero/neon.svg': 'library/runner/hero/neon.deadbeef.svg',
  },
};

describe('the media base (step 28)', () => {
  it('takes an https address, drops trailing slashes and gives its origin', () => {
    expect(mediaBaseOf(`${BASE}/`)).toEqual({ base: BASE, origin: BASE });
    expect(mediaBaseOf('https://media.example.com/sap/')).toEqual({ base: 'https://media.example.com/sap', origin: 'https://media.example.com' });
    expect(mediaBaseOf('http://localhost:9000')).toEqual({ base: 'http://localhost:9000', origin: 'http://localhost:9000' });
  });

  it('refuses anything else', () => {
    for (const raw of ['', '   ', undefined, null, 'pub-x.r2.dev', 'http://pub-x.r2.dev', `${BASE}?v=1`, `${BASE}#x`, 'https://user:pw@x.dev', 'ftp://x.dev']) expect(mediaBaseOf(raw)).toBeNull();
  });

  it('is off in test and lint builds, with VITE_MEDIA_OFF, and in a dev build under automation', () => {
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, MODE: 'production' })).toEqual({ base: BASE, origin: BASE });
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, MODE: 'development', DEV: true })).not.toBeNull();
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, MODE: 'test' })).toBeNull();
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, MODE: 'lint' })).toBeNull();
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, VITE_MEDIA_OFF: '1' })).toBeNull();
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, DEV: true }, { automated: true })).toBeNull();
    expect(mediaConfig({ VITE_MEDIA_BASE: BASE, DEV: false }, { automated: true }), 'production ignores automation (the live smoke test)').not.toBeNull();
    expect(mediaConfig({})).toBeNull();
  });
});

describe('the media manifest', () => {
  it('accepts paths under /catalog/assets/ and /library/ mapped to keys under the four prefixes', () => {
    expect(parseMediaManifest(manifest)).toEqual(manifest);
    expect(parseMediaManifest({ version: 1, objects: {} })).toEqual({ version: 1, objects: {} });
    expect(isMediaKey('stills/dune-dash.0a1b2c3d.webp')).toBe(true);
    expect(isMediaPath('/catalog/assets/dune-dash/preview.webp')).toBe(true);
  });

  it('refuses another version, a path outside the media, a key outside the prefixes or with odd characters', () => {
    expect(parseMediaManifest(null)).toBeNull();
    expect(parseMediaManifest({ version: 2, objects: {} })).toBeNull();
    expect(parseMediaManifest({ version: 1, objects: [] })).toBeNull();
    expect(parseMediaManifest({ version: 1, objects: { '/catalog/index.json': 'clips/a.12345678.mp4' } })).toBeNull();
    expect(parseMediaManifest({ version: 1, objects: { '/library/a.svg': 'other/a.svg' } })).toBeNull();
    for (const key of ['clips/../x.mp4', 'clips//x.mp4', 'Clips/x.mp4', '/clips/x.mp4', 'clips/x y.mp4', 'library']) expect(isMediaKey(key), key).toBe(false);
    expect(isMediaPath('/library/../catalog/x.svg')).toBe(false);
  });

  it('has a year-long immutable cache header', () => {
    expect(MEDIA_CACHE_CONTROL).toBe('public, max-age=31536000, immutable');
  });
});

describe('the media resolver', () => {
  it('without a base, returns every address unchanged and logs nothing', () => {
    const warn = vi.fn();
    const local = createMediaResolver({ manifest, origin: WEB, warn });
    expect(local.active).toBe(false);
    expect(local.base).toBeNull();
    expect(local.resolve('/catalog/assets/dune-dash/preview.mp4')).toBe('/catalog/assets/dune-dash/preview.mp4');
    expect(local.resolve(`${WEB}/library/runner/hero/neon.svg`)).toBe(`${WEB}/library/runner/hero/neon.svg`);
    expect(createMediaResolver({ base: BASE, manifest: null, origin: WEB, warn }).resolve('/library/runner/hero/neon.svg')).toBe('/library/runner/hero/neon.svg');
    expect(warn).not.toHaveBeenCalled();
  });

  it('with a base, maps a listed path (relative or absolute on the local origin) to <base>/<key>', () => {
    const media = createMediaResolver({ base: BASE, manifest, origin: `${WEB}/`, warn: vi.fn() });
    expect(media.active).toBe(true);
    expect(media.base).toBe(BASE);
    expect(media.resolve('/catalog/assets/dune-dash/preview.mp4')).toBe(`${BASE}/clips/dune-dash.0a1b2c3d.mp4`);
    expect(media.resolve(`${WEB}/catalog/assets/dune-dash/poster.svg`)).toBe(`${BASE}/posters/dune-dash.11223344.svg`);
    expect(media.resolve(`${WEB}/library/runner/hero/neon.svg`)).toBe(`${BASE}/library/runner/hero/neon.deadbeef.svg`);
    expect(media.keyOf('/library/runner/hero/neon.svg')).toBe('library/runner/hero/neon.deadbeef.svg');
    expect(media.keyOf('/toString')).toBeNull();
  });

  it('leaves another origin, a query or hash, and non-media paths alone, silently', () => {
    const warn = vi.fn();
    const media = createMediaResolver({ base: BASE, manifest, origin: WEB, warn });
    for (const href of ['https://other.example/library/runner/hero/neon.svg', `${BASE}/clips/dune-dash.0a1b2c3d.mp4`, '/library/runner/hero/neon.svg?v=2', '/catalog/index.json', '/catalog/dune-dash.json']) expect(media.resolve(href)).toBe(href);
    expect(warn).not.toHaveBeenCalled();
  });

  it('falls back to the local file for a media path the manifest lacks, and logs it once', () => {
    const warn = vi.fn();
    const media = createMediaResolver({ base: BASE, manifest, origin: WEB, warn });
    const missing = `${WEB}/catalog/assets/moon-hop/preview.mp4`;
    expect(media.resolve(missing)).toBe(missing);
    expect(media.resolve('/catalog/assets/moon-hop/preview.mp4')).toBe('/catalog/assets/moon-hop/preview.mp4');
    expect(media.resolve(missing)).toBe(missing);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('/catalog/assets/moon-hop/preview.mp4');
    media.resolve('/library/flick/puck/ice.svg');
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('a gated catalog’s media (the deck media step)', () => {
  const gated = { version: 1 as const, objects: { '/catalog/v2/assets/puff-flyer/preview.mp4': 'clips/puff-flyer.99aabbcc.mp4', '/catalog/v2/assets/puff-flyer/poster.svg': 'posters/puff-flyer.12345678.svg' } };

  it('a gated folder’s assets are media paths (by shape, never by the folder’s name); its manifest parses', () => {
    expect(isMediaPath('/catalog/v2/assets/puff-flyer/preview.mp4')).toBe(true);
    expect(isMediaPath('/catalog/v2/puff-flyer.json')).toBe(false);
    expect(isMediaPath('/catalog/v2/assets/../index.json')).toBe(false);
    expect(parseMediaManifest(gated)).toEqual(gated);
  });

  it('extends the page’s resolver with the gated manifest, keeping the published entries; without a base it stays local', () => {
    const warn = vi.fn();
    const media = createMediaResolver({ base: BASE, manifest, origin: WEB, warn }).extend(gated);
    expect(media.active).toBe(true);
    expect(media.resolve('/catalog/v2/assets/puff-flyer/preview.mp4')).toBe(`${BASE}/clips/puff-flyer.99aabbcc.mp4`);
    expect(media.resolve(`${WEB}/catalog/v2/assets/puff-flyer/poster.svg`)).toBe(`${BASE}/posters/puff-flyer.12345678.svg`);
    expect(media.resolve('/catalog/assets/dune-dash/preview.mp4')).toBe(`${BASE}/clips/dune-dash.0a1b2c3d.mp4`);
    expect(media.resolve('/catalog/v2/assets/glow-road/preview.mp4')).toBe('/catalog/v2/assets/glow-road/preview.mp4');
    expect(warn).toHaveBeenCalledTimes(1);
    const local = createMediaResolver({ manifest, origin: WEB, warn }).extend(gated);
    expect(local.active).toBe(false);
    expect(local.resolve('/catalog/v2/assets/puff-flyer/preview.mp4')).toBe('/catalog/v2/assets/puff-flyer/preview.mp4');
    // A published manifest that could not be read: the gated entries still resolve.
    expect(createMediaResolver({ base: BASE, manifest: null, origin: WEB, warn }).extend(gated).resolve('/catalog/v2/assets/puff-flyer/poster.svg')).toBe(`${BASE}/posters/puff-flyer.12345678.svg`);
  });
});

describe('loading the manifest', () => {
  const answer = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

  it('fetches /catalog/media.json from the local origin without credentials', async () => {
    const fetchImpl = vi.fn((_url: string, _init?: RequestInit) => answer(manifest));
    const media = await loadMediaResolver({ config: { base: BASE, origin: BASE }, origin: WEB, fetchImpl, warn: vi.fn() });
    expect(fetchImpl).toHaveBeenCalledWith(`${WEB}${MEDIA_MANIFEST_URL}`, { credentials: 'omit', cache: 'no-cache' });
    expect(media.resolve('/library/runner/hero/neon.svg')).toBe(`${BASE}/library/runner/hero/neon.deadbeef.svg`);
  });

  it('makes no request without a config', async () => {
    const fetchImpl = vi.fn();
    const media = await loadMediaResolver({ config: null, origin: WEB, fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(media.active).toBe(false);
  });

  it('stays local, logging once, when the manifest is missing, not JSON or not a manifest', async () => {
    for (const fetchImpl of [() => answer({}, 404), () => Promise.resolve(new Response('<html>')), () => answer({ version: 9 }), () => Promise.reject(new Error('offline'))]) {
      const warn = vi.fn();
      const media = await loadMediaResolver({ config: { base: BASE, origin: BASE }, origin: WEB, fetchImpl, warn });
      expect(media.active).toBe(false);
      expect(media.resolve('/library/runner/hero/neon.svg')).toBe('/library/runner/hero/neon.svg');
      expect(warn).toHaveBeenCalledTimes(1);
    }
    expect(await fetchMediaManifest(`${WEB}${MEDIA_MANIFEST_URL}`, () => answer(manifest))).toEqual(manifest);
  });
});
