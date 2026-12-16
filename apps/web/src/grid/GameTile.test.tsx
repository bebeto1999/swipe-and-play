import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { GameTile } from './GameTile';

afterEach(cleanup);

const base = { id: 'u-0b0f3c529a1e', title: 'Sprout Patch', creator: 'Swipe And Play', url: '/catalog/u-0b0f3c529a1e.json' } as unknown as CatalogEntry;

describe('GameTile pictures (2026-12-16: "the game created don’t show picture in the profile")', () => {
  it('shows a Studio game’s own poster when it has no preview', () => {
    const key = 'creator/u-0b0f3c529a1e/poster.0a1b2c3d.webp';
    const { container } = render(<GameTile entry={{ ...base, poster: key }} href="/?g=u-0b0f3c529a1e" onOpen={vi.fn()} studio />);
    expect(container.querySelector('img.tile__poster')?.getAttribute('src')).toBe(`${window.location.origin}/${key}`);
    expect(container.querySelector('.tile__poster--none')).toBeNull();
  });

  it('with no picture at all, shows the game’s name on a cover, never a blank block', () => {
    const { container } = render(<GameTile entry={base} href="/?g=u-0b0f3c529a1e" onOpen={vi.fn()} studio />);
    expect(container.querySelector('img')).toBeNull();
    const cover = container.querySelector('.tile__poster--none');
    expect(cover?.getAttribute('aria-hidden')).toBe('true');
    expect(cover?.textContent).toBe('Sprout Patch');
    // The link's name is still the title line (and the tag), read once.
    expect(screen.getByRole('link').getAttribute('href')).toBe('/?g=u-0b0f3c529a1e');
  });
});
