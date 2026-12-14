import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoryRecent, StoryStatusAnswer } from '@sap/shared/teasers';
import type { CatalogEntry } from '../catalog/catalog';
import type { Accounts, AccountView } from '../identity/account';
import { createReportsStore } from '../moderation/reports';
import { createChallengesStore } from '../social/challenges';
import type { SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { teaserSeenStore, TeasersContext, type TeaserActions } from '../teasers/teaserState';
import type { TeasersSource } from '../teasers/teaserSource';
import { testTracker } from '../test/events';
import { ACTIVITY_TEASERS, ACTIVITY_TEASERS_LINE, Activity, momentItems, teaserItems, teaserLine } from './Activity';

// Stories (2026-12-11; "Your teasers" before): Activity's "Your stories": live, ended, being checked, refused with the
// calm reason and then WHY on its own line, dropped after 48 hours unchecked. A story needs no game.

const NOW = Date.parse('2026-12-10T12:00:00Z');
const CATALOG: CatalogEntry[] = [{ id: 'paint-grab', template: 'flick', title: 'Paint Grab', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: '/catalog/paint-grab.json' }];
const id = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const at = (ms: number) => new Date(NOW - ms).toISOString();
const recent = (n: number, extra: Partial<StoryRecent>): StoryRecent => ({ id: id(n), kind: 'video', game: 'paint-grab', title: 'Paint Grab', caption: null, status: 'live', reason: null, at: at(n * 60_000), rule: null, atMs: null, score: null, ...extra });
const RECENT: StoryRecent[] = [
  recent(1, {}),
  recent(2, { status: 'refused', reason: 'picture', rule: 'violence', atMs: 4200, score: 0.62 }),
  recent(3, { status: 'error', reason: 'time' }),
  recent(4, { status: 'waiting' }),
  recent(5, { status: 'ended' }),
  // No game at all: a photo with a caption, a video without one, a photo the picture check refused.
  recent(6, { kind: 'photo', game: null, title: null, caption: 'Day 3 of my platformer' }),
  recent(7, { game: null, title: null, status: 'queued' }),
  recent(8, { kind: 'photo', game: null, title: null, status: 'refused', reason: 'picture', rule: 'person', score: 0.4 }),
  // A game that is not listed here (reported on this device, or gone): the row stays, plain.
  recent(9, { game: 'gone-game', title: 'Gone', status: 'refused', reason: 'words', rule: 'word' }),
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

describe('Activity: your stories', () => {
  it('says a refusal in a story’s words: a photo is "the photo", and faces are for people 16 and over (not "creators")', () => {
    expect(teaserLine({ status: 'refused', reason: 'media', kind: 'photo' })).toBe('Your story couldn’t be used: the photo could not be read.');
    expect(teaserLine({ status: 'refused', reason: 'media', kind: 'video' })).toBe('Your story couldn’t be used: the video could not be read.');
    expect(teaserLine({ status: 'refused', reason: 'age', kind: 'video' })).toBe('Your story couldn’t be used: faces and voices are for people 16 and over.');
    expect(teaserLine({ status: 'error', reason: 'check', kind: 'photo' })).toBe('Your story couldn’t be used: it could not be checked right now.');
    expect(teaserLine({ status: 'error', reason: 'time', kind: 'photo' })).toBe("Your story was dropped: we couldn't check it within 48 hours.");
  });

  it('says what became of each story, with or without a game, and why a refused one was refused', () => {
    const items = teaserItems(RECENT, CATALOG);
    expect(items.map((item) => item.line)).toEqual([
      'Your story is live',
      'Your story couldn’t be used: something in it did not pass the picture check.',
      "Your story was dropped: we couldn't check it within 48 hours.",
      'Your story is being checked',
      'Your story was live for 24 hours',
      'Your story is live',
      'Your story is being checked',
      'Your story couldn’t be used: something in it did not pass the picture check.',
      'Your story couldn’t be used: something said in it did not pass the word check.',
    ]);
    expect(items.map((item) => item.detail)).toEqual([
      null,
      'The picture check flagged the frame at 0:04.',
      null,
      null,
      null,
      null,
      null,
      "The picture check saw a real person in the photo. Under 16, a story can't show one.",
      'The word check flagged something said in it.',
    ]);
    expect(items.map((item) => item.entry?.id ?? null)).toEqual(['paint-grab', 'paint-grab', 'paint-grab', 'paint-grab', 'paint-grab', null, null, null, null]);
    expect(items.slice(5).map((item) => item.title)).toEqual(['Day 3 of my platformer', 'Video story', 'Photo story', 'Video story']);
  });

  it('a refused moment says why on a second line too; the others have none', () => {
    const moments = [
      { id: 'm1', game: 'paint-grab', title: 'Paint Grab', status: 'refused' as const, reason: 'picture', at: NOW - 1000, rule: 'sexual', atMs: 12_900, score: 0.71 },
      { id: 'm2', game: 'paint-grab', title: 'Paint Grab', status: 'refused' as const, reason: 'claim', at: NOW - 2000 },
      { id: 'm3', game: 'paint-grab', title: 'Paint Grab', status: 'live' as const, reason: null, at: NOW - 3000, rule: 'sexual', atMs: 100 },
    ];
    expect(momentItems(moments, CATALOG).map((item) => item.detail)).toEqual(['The picture check flagged the frame at 0:12.', null, null]);
  });

  it('a signed-in player sees the group first, from my_teaser_status: a game’s row opens the game, a plain one opens nothing', async () => {
    const status = vi.fn(async (): Promise<StoryStatusAnswer> => ({ can: true, adult: true, today: 1, limit: 5, opens: 3, opensLimit: 15, games: [], recent: RECENT }));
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
    expect(ACTIVITY_TEASERS).toBe('Your stories');
    expect(within(group).getByRole('heading', { name: 'Your stories' })).toBeTruthy();
    const rows = within(group).getAllByTestId('activity-teaser');
    expect(rows).toHaveLength(9);
    expect(screen.getByText(ACTIVITY_TEASERS_LINE)).toBeTruthy();
    expect(group.textContent).not.toMatch(/teaser/i);
    // With a game: the game's row, a link that opens it.
    expect(rows[0]?.tagName).toBe('A');
    expect(rows[0]?.textContent).toContain('Paint Grab');
    expect(rows[0]?.textContent).toContain('Your story is live');
    // Refused: what happened, then why and where on its own line.
    const detail = within(rows[1]!).getByTestId('activity-detail');
    expect(detail.textContent).toBe('The picture check flagged the frame at 0:04.');
    expect(rows[1]?.textContent).toContain('Your story couldn’t be used: something in it did not pass the picture check.');
    // No game: a plain row (not a link), titled by its caption or its kind.
    expect(rows[5]?.tagName).toBe('DIV');
    expect(rows[5]?.querySelector('.profile__row-title')?.textContent).toBe('Day 3 of my platformer');
    expect(rows[5]?.closest('li')?.getAttribute('data-story')).toBe('photo');
    expect(rows[5]?.closest('li')?.hasAttribute('data-game')).toBe(false);
    expect(rows[6]?.querySelector('.profile__row-title')?.textContent).toBe('Video story');
    expect(within(rows[7]!).getByTestId('activity-detail').textContent).toBe("The picture check saw a real person in the photo. Under 16, a story can't show one.");
    expect(within(group).getAllByTestId('activity-detail')).toHaveLength(3);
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
