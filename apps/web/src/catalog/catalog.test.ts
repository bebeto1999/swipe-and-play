import { describe, expect, it } from 'vitest';
import { absoluteGameUrl, isThirdParty, pictureUrls, previewUrl, sourceOf, type CatalogEntry } from './catalog';

const entry: Pick<CatalogEntry, 'url'> = { url: '/catalog/dune-dash.json' };

describe('catalog URLs', () => {
  it('makes a game URL absolute against the page', () => {
    expect(absoluteGameUrl(entry)).toBe(`${window.location.origin}/catalog/dune-dash.json`);
  });

  it('resolves a preview clip or poster against the game JSON, like the game’s assets (step 12)', () => {
    expect(previewUrl(entry, '/catalog/assets/dune-dash/poster.svg')).toBe(`${window.location.origin}/catalog/assets/dune-dash/poster.svg`);
    expect(previewUrl(entry, 'assets/dune-dash/preview.webm')).toBe(`${window.location.origin}/catalog/assets/dune-dash/preview.webm`);
    expect(previewUrl(entry, 'https://cdn.example/clips/dune-dash.mp4')).toBe('https://cdn.example/clips/dune-dash.mp4');
    expect(previewUrl(entry, undefined)).toBeUndefined();
    expect(previewUrl(entry, '')).toBeUndefined();
    expect(previewUrl({ url: 'http://[bad' }, 'poster.svg')).toBeUndefined();
  });

  it('2026-12-09: a small view shows the game’s own picture (its still) first, then the drawn poster', () => {
    const o = window.location.origin;
    const both = { ...entry, preview: { poster: '/catalog/assets/dune-dash/poster.svg', still: '/catalog/assets/dune-dash/preview.webp' } };
    expect(pictureUrls(both)).toEqual([`${o}/catalog/assets/dune-dash/preview.webp`, `${o}/catalog/assets/dune-dash/poster.svg`]);
    expect(pictureUrls({ ...entry, preview: { poster: '/p.svg' } })).toEqual([`${o}/p.svg`]);
    expect(pictureUrls({ ...entry, preview: { poster: '/same.webp', still: '/same.webp' } }), 'once').toEqual([`${o}/same.webp`]);
    expect(pictureUrls(entry)).toEqual([]);
  });

  it('2026-12-16: a Studio game without a preview still shows its creator’s poster (the bucket key), last', () => {
    const o = window.location.origin;
    const key = 'creator/u-0b0f3c529a1e/poster.0a1b2c3d.webp';
    // 2026-12-22: the creator's own screenshot before the still and the preview's picture; those stay behind it should it not load.
    const shot = `photos/00000000-0000-4000-8000-000000000000/${'a'.repeat(64)}.webp`;
    expect(pictureUrls({ ...entry, preview: { still: '/s.webp' }, poster: key, cover: shot })).toEqual([`${o}/${shot}`, `${o}/s.webp`, `${o}/${key}`]);
    expect(pictureUrls({ ...entry, poster: key })).toEqual([`${o}/${key}`]);
    expect(pictureUrls({ ...entry, preview: { still: '/s.webp' }, poster: key })).toEqual([`${o}/s.webp`, `${o}/${key}`]);
  });
});

describe('catalog sources (step 21)', () => {
  it('reads an entry without a source as an engine game, and a submitted or licensed one as a third-party build', () => {
    expect(sourceOf({})).toBe('engine');
    expect(isThirdParty({})).toBe(false);
    expect(isThirdParty({ source: 'engine' })).toBe(false);
    for (const source of ['submitted', 'licensed'] as const) {
      expect(sourceOf({ source })).toBe(source);
      expect(isThirdParty({ source })).toBe(true);
    }
  });
});
