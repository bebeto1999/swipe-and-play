import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { createReportsStore } from '../moderation/reports';
import type { CreatorPageData, SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { CreatorPage } from './CreatorPage';

// The merge with mMiner (2026-12-08): a Studio creator's page lists their published games; one the loaded catalog does
// not carry (older than the newest) is fetched by id, one that does not come is left out.

const GAMES = 'http://games.test';
const OLD = 'u-0000000000aa';
const NEW = 'u-bbbbbbbbbbbb';
const studioGame = (id: string, title: string): CatalogEntry => ({ id, source: 'submitted', template: 'html5', category: 'timing', title, creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `${GAMES}/u/${id}/`, build: `/u/${id}/`, added: '2026-12-01', studio: true });
const CATALOG: CatalogEntry[] = [{ id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }, studioGame(NEW, 'New One')];
const PAGE: CreatorPageData = { handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: NEW, title: 'New One' }, { id: OLD, title: 'Old One' }, { id: 'u-cccccccccccc', title: 'Gone' }], plays: null, followers: null, following: false };

function social(page: CreatorPageData | null): SocialSource {
  return { creatorPage: vi.fn(async () => page), counts: vi.fn(), scoreRank: vi.fn(), creatorGames: vi.fn(async () => []), checkHandle: vi.fn(), setIdentity: vi.fn(), myIdentity: vi.fn() } as unknown as SocialSource;
}

function mount(studio: StudioCatalog | null) {
  render(
    <CreatorPage
      handle="mia_plays"
      games={CATALOG}
      social={social(PAGE)}
      studio={studio}
      onBack={vi.fn()}
      reports={createReportsStore({ storage: null, owner: () => 'guest-1' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
      events={testTracker()}
      gamesOrigin={GAMES}
    />,
  );
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('a Studio creator’s page', () => {
  it('fetches the published Studio games the catalog does not carry by id, in the page’s order, with the Studio tag', async () => {
    const byIds = vi.fn(async (ids: readonly string[]) => (ids.includes(OLD) ? [studioGame(OLD, 'Old One')] : []));
    mount({ newest: vi.fn(async () => []), byIds });
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(byIds).toHaveBeenCalledWith([OLD, 'u-cccccccccccc']);
    const tiles = within(page).getAllByTestId('tile');
    expect(tiles.map((t) => t.textContent)).toEqual([expect.stringContaining('New One'), expect.stringContaining('Old One')]);
    expect(tiles.every((t) => t.getAttribute('data-studio') === 'true')).toBe(true);
  });

  it('without Supabase: the games the catalog carries', async () => {
    mount(null);
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).getAllByTestId('tile').map((t) => t.textContent)).toEqual([expect.stringContaining('New One')]);
  });
});
