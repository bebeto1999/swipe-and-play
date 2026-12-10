import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChallenge } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { createHistoryStore } from './history';
import { Profile } from './Profile';

// The merge with mMiner (2026-12-08): a published Studio game played here, or challenged on, that the loaded catalog does not
// carry (older than the newest) still lists with its title: Profile fetches it by id; without Supabase it stays out.

const GAMES = 'http://games.test';
const NOW = new Date(2026, 11, 8, 15, 0, 0).getTime();
const PLAYED = 'u-0000000000cc';
const DARED = 'u-0000000000dd';
const CATALOG: CatalogEntry[] = [{ id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' }];
const studioEntry = (id: string, title: string): CatalogEntry => ({ id, source: 'submitted', template: 'html5', category: 'timing', title, creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `${GAMES}/u/${id}/`, build: `/u/${id}/`, added: '2026-11-01', studio: true });
const OLD_GAMES = [studioEntry(PLAYED, 'Old But Gold'), studioEntry(DARED, 'Dare Devil Dash')];

function mount(studio: StudioCatalog | null) {
  let t = NOW - 60_000;
  const history = createHistoryStore({ storage: null, owner: () => 'guest-under-test', now: () => t });
  for (const game of ['pop-parade', PLAYED]) {
    t += 1_000;
    history.started(game);
    t += 30_000;
    history.ended(game, { seconds: 30, score: 12, held: true });
  }
  const challenges = createChallengesStore({ storage: null, owner: () => 'guest-under-test', now: () => NOW - 5_000 });
  challenges.addReceived(createChallenge({ game: DARED, target: 120, now: NOW - 6_000 }));
  render(
    <Profile
      games={CATALOG}
      studio={studio}
      history={history}
      challenges={challenges}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-under-test' })}
      reports={createReportsStore({ storage: null, owner: () => 'guest-under-test' })}
      events={testTracker()}
      gamesOrigin={GAMES}
      now={() => NOW}
    />,
  );
  const profile = () => screen.getByTestId('profile');
  return {
    // 2026-12-09: the played games are the Recent games rows (the poster grid is the player's own games, liked and saved now).
    played: () => within(profile()).queryAllByTestId('history-row').map((row) => row.closest('li')?.dataset.game),
    dares: () => within(profile()).queryByTestId('profile-challenges'),
  };
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('Profile with Studio games', () => {
  it('lists a played and a challenged Studio game the catalog does not carry, fetched by id, with their titles', async () => {
    const byIds = vi.fn(async (ids: readonly string[]) => OLD_GAMES.filter((game) => ids.includes(game.id)));
    const { played, dares } = mount({ newest: vi.fn(async () => []), byIds });
    await waitFor(() => expect(played()).toEqual([PLAYED, 'pop-parade']));
    expect(byIds).toHaveBeenCalledWith([PLAYED, DARED]);
    expect(within(screen.getByTestId('profile')).getAllByText('Old But Gold').length).toBeGreaterThan(0);
    await within(dares() as HTMLElement).findByText('Dare Devil Dash');
  });

  it('without Supabase they wait out (the catalog’s own games only)', async () => {
    const { played, dares } = mount(null);
    await waitFor(() => expect(played()).toEqual(['pop-parade']));
    expect(screen.queryByText('Old But Gold')).toBeNull();
    expect(dares()?.textContent ?? '').not.toContain('Dare Devil Dash');
  });
});
