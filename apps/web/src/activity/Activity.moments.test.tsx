import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import type { Accounts, AccountView } from '../identity/account';
import { createReportsStore } from '../moderation/reports';
import type { MomentsSource } from '../moments/momentSource';
import { MomentsContext } from '../moments/offer';
import { createChallengesStore } from '../social/challenges';
import type { SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { ACTIVITY_MOMENTS, ACTIVITY_MOMENTS_LINE, Activity, momentItems } from './Activity';

// Part 6: Activity's "Your moments": what became of each moment (live, or not used with the calm reason, or still checked).

const NOW = Date.parse('2026-12-10T12:00:00Z');
const CATALOG: CatalogEntry[] = [{ id: 'paint-grab', template: 'flick', title: 'Paint Grab', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: '/catalog/paint-grab.json' }];
const id = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const RECENT = [
  { id: id(1), game: 'paint-grab', title: 'Paint Grab', status: 'live' as const, reason: null, at: NOW - 60_000 },
  { id: id(2), game: 'paint-grab', title: 'Paint Grab', status: 'refused' as const, reason: 'words', at: NOW - 120_000 },
  { id: id(3), game: 'paint-grab', title: 'Paint Grab', status: 'making' as const, reason: null, at: NOW - 30_000 },
  { id: id(4), game: 'gone-game', title: 'Gone', status: 'live' as const, reason: null, at: NOW - 30_000 },
];
const accountsOf = (view: AccountView): Accounts => ({ view: () => view, subscribe: () => () => undefined, version: () => 0 }) as unknown as Accounts;

describe('Activity: your moments (part 6)', () => {
  it('lists each moment with its line; a game no longer listed is left out', () => {
    expect(momentItems(RECENT, CATALOG).map((item) => item.line)).toEqual([
      'Your moment on Paint Grab is live',
      "Your moment on Paint Grab couldn't be used: something said in it did not pass the word check.",
      'Checking your moment on Paint Grab…',
    ]);
  });

  it('a signed-in player sees the group first, from my_moment_status', async () => {
    const status = vi.fn(async () => ({ today: 1, limit: 3, claim: null, recent: RECENT }));
    const source = { status } as unknown as MomentsSource;
    render(
      <MomentsContext.Provider value={{ source, account: () => ({ handle: 'mia_plays', adult: true }) }}>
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
      </MomentsContext.Provider>,
    );
    const group = await screen.findByTestId('activity-moments');
    expect(status).toHaveBeenCalledWith();
    expect(within(group).getByRole('heading', { name: ACTIVITY_MOMENTS })).toBeTruthy();
    expect(within(group).getAllByTestId('activity-moment')).toHaveLength(3);
    expect(screen.getByText(ACTIVITY_MOMENTS_LINE)).toBeTruthy();
    expect(within(group).getByText('Your moment on Paint Grab is live')).toBeTruthy();
  });

  it('a guest: nothing asked', async () => {
    const status = vi.fn(async () => null);
    render(
      <MomentsContext.Provider value={{ source: { status } as unknown as MomentsSource, account: () => null }}>
        <Activity games={CATALOG} social={{} as SocialSource} profile={null} accounts={accountsOf({ kind: 'guest' })} challenges={createChallengesStore({ storage: null, owner: () => 'g' })} reports={createReportsStore({ storage: null, owner: () => 'g' })} events={testTracker()} now={() => NOW} />
      </MomentsContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId('activity')).toBeTruthy());
    expect(status).not.toHaveBeenCalled();
    expect(screen.queryByTestId('activity-moments')).toBeNull();
  });
});
