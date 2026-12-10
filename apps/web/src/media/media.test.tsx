import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMediaResolver, type MediaManifest } from '@sap/shared';
import { previewUrl, type CatalogEntry } from '../catalog/catalog';
import { cardClipSources } from '../feed/GameCard';
import { assetUrls } from '../feed/prefetch';
import { GameTile } from '../grid/GameTile';
import { appMedia, appMediaConfig, loadAppMedia, mediaCrossOrigin, mediaKeyUrl, mediaUrl, setAppMedia } from './media';

const BASE = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';
const manifest: MediaManifest = {
  version: 1,
  objects: {
    '/catalog/assets/dune-dash/poster.svg': 'posters/dune-dash.11223344.svg',
    '/catalog/assets/dune-dash/preview.mp4': 'clips/dune-dash.0a1b2c3d.mp4',
    '/catalog/assets/dune-dash/preview.webm': 'clips/dune-dash.0a1b2c3e.webm',
    '/catalog/assets/dune-dash/preview.webp': 'stills/dune-dash.55667788.webp',
    '/library/runner/hero/neon.svg': 'library/runner/hero/neon.deadbeef.svg',
  },
};
const entry: CatalogEntry = {
  id: 'dune-dash',
  template: 'runner',
  title: 'Dune Dash',
  creator: 'Studio SAP',
  tags: [],
  length: 'short',
  url: '/catalog/dune-dash.json',
  preview: { poster: '/catalog/assets/dune-dash/poster.svg', clip: '/catalog/assets/dune-dash/preview.webm', clips: ['/catalog/assets/dune-dash/preview.mp4', '/catalog/assets/dune-dash/preview.webm'], still: '/catalog/assets/dune-dash/preview.webp' },
};
const onR2 = () => setAppMedia(createMediaResolver({ base: BASE, manifest, origin: location.origin, warn: vi.fn() }));

afterEach(() => setAppMedia(null));

describe('the feed’s media resolver (step 28)', () => {
  it('is off under the unit tests: nothing fetched, every URL local, no crossorigin', async () => {
    expect(appMediaConfig()).toBeNull();
    const fetchImpl = vi.fn();
    expect((await loadAppMedia(fetchImpl)).active).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(previewUrl(entry, entry.preview?.poster)).toBe(`${location.origin}/catalog/assets/dune-dash/poster.svg`);
    expect(mediaCrossOrigin(previewUrl(entry, entry.preview?.poster))).toBeUndefined();
    expect(cardClipSources(entry, () => 'probably').map((s) => s.src)).toEqual([`${location.origin}/catalog/assets/dune-dash/preview.mp4`, `${location.origin}/catalog/assets/dune-dash/preview.webm`]);
  });

  it('resolves the card’s clip sources, still and poster through the manifest when the build has a base', () => {
    onR2();
    expect(appMedia().active).toBe(true);
    expect(cardClipSources(entry, () => 'probably')).toEqual([
      { src: `${BASE}/clips/dune-dash.0a1b2c3d.mp4`, type: 'video/mp4; codecs="avc1.4D401F"' },
      { src: `${BASE}/clips/dune-dash.0a1b2c3e.webm`, type: 'video/webm; codecs="vp9"' },
    ]);
    expect(previewUrl(entry, entry.preview?.still)).toBe(`${BASE}/stills/dune-dash.55667788.webp`);
    expect(previewUrl(entry, entry.preview?.poster)).toBe(`${BASE}/posters/dune-dash.11223344.svg`);
    expect(mediaCrossOrigin(`${BASE}/posters/dune-dash.11223344.svg`)).toBe('anonymous');
    expect(mediaCrossOrigin(undefined)).toBeUndefined();
  });

  it('resolves what the prefetch warms, the very URLs the player will load', () => {
    onR2();
    const json = { assets: { hero: '/library/runner/hero/neon.svg', jump: '/library/runner/jump/chip.wav' } };
    expect(assetUrls(json, `${location.origin}/catalog/dune-dash.json`)).toEqual([`${BASE}/library/runner/hero/neon.deadbeef.svg`, `${location.origin}/library/runner/jump/chip.wav`]);
    expect(mediaUrl('/catalog/index.json')).toBe('/catalog/index.json');
  });

  it('gives the grid’s tile its R2 still (the game’s own picture, 2026-12-09), asked for with CORS', () => {
    onR2();
    const { container } = render(<GameTile entry={entry} href="/?g=dune-dash" onOpen={() => undefined} />);
    const img = container.querySelector('img.tile__poster');
    expect(img?.getAttribute('src')).toBe(`${BASE}/stills/dune-dash.55667788.webp`);
    expect(img?.getAttribute('crossorigin')).toBe('anonymous');
  });

  it('makes a Studio game’s preview keys (part 5b) URLs: on the media origin with a base, on this page without one', () => {
    const key = 'creator/u-bbbbbbbbbbbb/preview.0123abcd.mp4';
    expect(mediaKeyUrl(key)).toBe(`${location.origin}/${key}`);
    onR2();
    expect(mediaKeyUrl(key)).toBe(`${BASE}/${key}`);
    expect(mediaKeyUrl(`/${key}`)).toBe(`${BASE}/${key}`);
    expect(mediaKeyUrl('creator/u-bbbbbbbbbbbb/poster.89abcdef.webp')).toBe(`${BASE}/creator/u-bbbbbbbbbbbb/poster.89abcdef.webp`);
  });
});
