import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { createReportsStore } from '../moderation/reports';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { Saved } from './Saved';

// The merge with mMiner (2026-12-08): a saved (or liked) published Studio game the loaded catalog does not carry (older than
// the newest) still lists with its title: Saved fetches it by id; without Supabase it stays out.

const GAMES = 'http://games.test';
const OLD = 'u-0000000000bb';
const CATALOG: CatalogEntry[] = [{ id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }];
const old: CatalogEntry = { id: OLD, source: 'submitted', template: 'html5', category: 'timing', title: 'Old But Gold', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `${GAMES}/u/${OLD}/`, build: `/u/${OLD}/`, added: '2026-11-01', studio: true };

function mount(studio: StudioCatalog | null) {
  let t = 1_000;
  const reactions = createReactionsStore({ storage: null, owner: () => 'guest-under-test', now: () => (t += 1) });
  reactions.set('save', 'pop-parade', true);
  reactions.set('save', OLD, true);
  render(
    <Saved
      games={CATALOG}
      studio={studio}
      reactions={reactions}
      reports={createReportsStore({ storage: null, owner: () => 'guest-under-test' })}
      events={testTracker()}
      gamesOrigin={GAMES}
    />,
  );
  return () => within(screen.getByTestId('saved')).queryAllByTestId('tile').map((tile) => tile.closest('li')?.dataset.game);
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('Saved with Studio games', () => {
  it('lists a saved Studio game the catalog does not carry, fetched by id, with its title', async () => {
    const byIds = vi.fn(async (ids: readonly string[]) => (ids.includes(OLD) ? [old] : []));
    const shown = mount({ newest: vi.fn(async () => []), byIds });
    await within(screen.getByTestId('saved')).findByText('Old But Gold', { selector: '.tile__title' });
    expect(byIds).toHaveBeenCalledWith([OLD]);
    expect(shown()).toEqual([OLD, 'pop-parade']);
  });

  it('without Supabase the saved Studio game waits out (the catalog’s own games only)', async () => {
    const shown = mount(null);
    await waitFor(() => expect(shown()).toEqual(['pop-parade']));
    expect(screen.queryByText('Old But Gold')).toBeNull();
  });
});
