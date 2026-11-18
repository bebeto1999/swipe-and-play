import { describe, expect, it } from 'vitest';
import { absoluteGameUrl, previewUrl, type CatalogEntry } from './catalog';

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
});
