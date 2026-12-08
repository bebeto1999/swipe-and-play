import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChallenge } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { Activity } from './Activity';

// The merge with mMiner (2026-12-08): a challenge on a published Studio game the loaded catalog does not carry (older than
// the newest) still lists it: Activity fetches it by id; without Supabase, or when it is not published any more, it stays out.

const GAMES = 'http://games.test';
const NOW = 1_765_000_000_000;
const OLD = 'u-0000000000aa';
const CATALOG: CatalogEntry[] = [{ id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }];
const old: CatalogEntry = { id: OLD, source: 'submitted', template: 'html5', category: 'timing', title: 'Old But Gold', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `${GAMES}/u/${OLD}/`, build: `/u/${OLD}/`, added: '2026-11-01', studio: true };

function mount(studio: StudioCatalog | null) {
  const challenges = createChallengesStore({ storage: null, owner: () => 'guest-under-test', now: () => NOW - 5_000 });
  challenges.addReceived(createChallenge({ game: 'pop-parade', target: 40, now: NOW - 9_000 }));
  challenges.addReceived(createChallenge({ game: OLD, target: 120, now: NOW - 6_000 }));
  render(
    <Activity
      games={CATALOG}
      studio={studio}
      challenges={challenges}
      reports={createReportsStore({ storage: null, owner: () => 'guest-under-test' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-under-test' })}
      events={testTracker()}
      gamesOrigin={GAMES}
      now={() => NOW}
    />,
  );
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('Activity with Studio games', () => {
  it('lists a challenge on a Studio game the catalog does not carry, fetched by id', async () => {
    const byIds = vi.fn(async (ids: readonly string[]) => (ids.includes(OLD) ? [old] : []));
    mount({ newest: vi.fn(async () => []), byIds });
    const list = await screen.findByTestId('activity-challenges');
    await within(list).findByText('Old But Gold');
    expect(byIds).toHaveBeenCalledWith([OLD]);
    expect(within(list).getAllByTestId('activity-row')).toHaveLength(2);
  });

  it('without Supabase the row waits out (the catalog’s own rows only)', async () => {
    mount(null);
    const list = await screen.findByTestId('activity-challenges');
    expect(within(list).getAllByTestId('activity-row')).toHaveLength(1);
    expect(within(list).queryByText('Old But Gold')).toBeNull();
  });
});
