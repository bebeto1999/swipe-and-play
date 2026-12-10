import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TeaserStatusAnswer } from '@sap/shared/teasers';
import type { CatalogEntry } from '../catalog/catalog';
import type { Accounts, AccountView } from '../identity/account';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import type { SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { teaserSeenStore, TeasersContext, type TeaserActions } from '../teasers/teaserState';
import type { TeasersSource } from '../teasers/teaserSource';
import { testTracker } from '../test/events';
import { ACTIVITY_TEASERS, ACTIVITY_TEASERS_LINE, Activity, teaserItems } from './Activity';

// Part 2: Activity's "Your teasers": live, ended, checking, refused with the calm reason, dropped after 48 hours unchecked.

const NOW = Date.parse('2026-12-10T12:00:00Z');
const CATALOG: CatalogEntry[] = [{ id: 'paint-grab', template: 'flick', title: 'Paint Grab', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: '/catalog/paint-grab.json' }];
const id = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const at = (ms: number) => new Date(NOW - ms).toISOString();
const RECENT: TeaserStatusAnswer['recent'] = [
  { id: id(1), game: 'paint-grab', title: 'Paint Grab', status: 'live', reason: null, at: at(60_000) },
  { id: id(2), game: 'paint-grab', title: 'Paint Grab', status: 'refused', reason: 'picture', at: at(120_000) },
  { id: id(3), game: 'paint-grab', title: 'Paint Grab', status: 'error', reason: 'time', at: at(180_000) },
  { id: id(4), game: 'paint-grab', title: 'Paint Grab', status: 'waiting', reason: null, at: at(240_000) },
  { id: id(5), game: 'paint-grab', title: 'Paint Grab', status: 'ended', reason: null, at: at(300_000) },
  { id: id(6), game: 'gone-game', title: 'Gone', status: 'live', reason: null, at: at(30_000) },
];
const accountsOf = (view: AccountView): Accounts => ({ view: () => view, subscribe: () => () => undefined, version: () => 0 }) as unknown as Accounts;
const actionsOf = (status: TeasersSource['status'], signedIn: boolean): TeaserActions => ({
  source: { status, home: vi.fn(), post: vi.fn(), remove: vi.fn() } as unknown as TeasersSource,
  account: () => (signedIn ? { handle: 'mia_plays', adult: true } : null),
  make: vi.fn(),
  view: vi.fn(),
  seen: teaserSeenStore(null),
  version: 0,
});

describe('Activity: your teasers (Part 2)', () => {
  it('says what became of each teaser; a game no longer listed is left out', () => {
    expect(teaserItems(RECENT, CATALOG).map((item) => item.line)).toEqual([
      'Your teaser for Paint Grab is live',
      "Your teaser for Paint Grab couldn't be used: something in it did not pass the picture check.",
      "Your teaser for Paint Grab was dropped: we couldn't check it within 48 hours.",
      'Checking your teaser for Paint Grab…',
      'Your teaser for Paint Grab was live for 24 hours',
    ]);
  });

  it('a signed-in creator sees the group first, from my_teaser_status', async () => {
    const status = vi.fn(async () => ({ can: true, adult: true, today: 1, limit: 3, games: [{ id: 'paint-grab', title: 'Paint Grab' }], recent: RECENT }));
    render(
      <TeasersContext.Provider value={actionsOf(status, true)}>
        <Activity
          games={CATALOG}
          social={{} as SocialSource}
          profile={null}
          accounts={accountsOf({ kind: 'account', id: 'acct-1', handle: 'mia_plays', band: 'adult' })}
          challenges={createChallengesStore({ storage: null, owner: () => 'acct-1' })}
          reports={createReportsStore({ storage: null, owner: () => 'acct-1' })}
          reactions={createReactionsStore({ storage: null, owner: () => 'acct-1' })}
          events={testTracker()}
          now={() => NOW}
        />
      </TeasersContext.Provider>,
    );
    const group = await screen.findByTestId('activity-teasers');
    expect(within(group).getByRole('heading', { name: ACTIVITY_TEASERS })).toBeTruthy();
    expect(within(group).getAllByTestId('activity-teaser')).toHaveLength(5);
    expect(screen.getByText(ACTIVITY_TEASERS_LINE)).toBeTruthy();
  });

  it('a guest: nothing asked', async () => {
    const status = vi.fn(async () => null);
    render(
      <TeasersContext.Provider value={actionsOf(status, false)}>
        <Activity games={CATALOG} social={{} as SocialSource} profile={null} accounts={accountsOf({ kind: 'guest' })} challenges={createChallengesStore({ storage: null, owner: () => 'g' })} reports={createReportsStore({ storage: null, owner: () => 'g' })} events={testTracker()} now={() => NOW} />
      </TeasersContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId('activity')).toBeTruthy());
    expect(status).not.toHaveBeenCalled();
    expect(screen.queryByTestId('activity-teasers')).toBeNull();
  });
});
