import { act, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import type { Accounts, AccountView } from '../identity/account';
import { createReportsStore } from '../moderation/reports';
import type { MyProfile, ProfileSource } from '../profile/profileData';
import { createChallengesStore } from '../social/challenges';
import type { CreatorActivityRow, SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { named, testTracker } from '../test/events';
import { ACTIVITY_MILESTONES, ACTIVITY_MILESTONES_LINE, Activity, milestoneItems } from './Activity';
import { SheetBackContext, type SheetBack } from '../shell/sheetBack';
import { MILESTONE_SHARE_COPY, MilestoneShareSheet, milestoneShareText, whatsappHref } from './MilestoneShare';

// Part 4b (creator milestones): Activity's "Milestones" group, its Share (a picture for 16 and over, the plain link under 16).

const NOW = 1_763_600_000_000;
const CATALOG: CatalogEntry[] = [{ id: 'hoop', template: 'flick', title: 'Hoop Hero', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: '/catalog/hoop.json' }];
const ROWS: CreatorActivityRow[] = [
  { kind: 'milestone', milestone: { kind: 'followers', step: 100, game: null, title: null, at: NOW - 5_000 }, at: NOW - 5_000 },
  { kind: 'milestone', milestone: { kind: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: NOW - 1_000 }, at: NOW - 1_000 },
  { kind: 'milestone', milestone: { kind: 'plays', step: 100, game: 'gone', title: 'Gone', at: NOW - 2_000 }, at: NOW - 2_000 },
];
const social = (rows: CreatorActivityRow[]): SocialSource => ({ creatorActivity: async () => rows }) as unknown as SocialSource;

function accountsOf(view: AccountView): Accounts {
  return { view: () => view, subscribe: () => () => undefined, version: () => 0 } as unknown as Accounts;
}
const profileOf = (mine: Partial<MyProfile>): ProfileSource => ({ mine: async () => ({ handle: 'mia_plays', avatar: 'star-pink', adult: true, photo: null, displayName: null, bio: null, verified: true, games: [], gamesCount: 0, followerCount: 0, followingCount: 0, page: true, trophies: null, ...mine }) }) as unknown as ProfileSource;

function mount(options: { band: 'adult' | 'teen'; files?: boolean; share?: (data: ShareData) => Promise<void> }) {
  const events = testTracker();
  const make = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
  const share = vi.fn(options.share ?? (async () => undefined));
  const linkShare = vi.fn(async (_data: ShareData) => undefined);
  render(
    <Activity
      games={CATALOG}
      social={social(ROWS)}
      accounts={accountsOf({ kind: 'account', id: 'acct-1', handle: 'mia_plays', avatar: 'star-pink', band: options.band })}
      profile={profileOf({ adult: options.band === 'adult' })}
      challenges={createChallengesStore({ storage: null, owner: () => 'acct-1' })}
      reports={createReportsStore({ storage: null, owner: () => 'acct-1' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'acct-1' })}
      events={events}
      now={() => NOW}
      share={{ share: linkShare }}
      fileShare={{ share, canShare: () => options.files !== false }}
      makePicture={make}
    />,
  );
  return { events, make, share, linkShare };
}

describe('Activity: milestones (part 4b)', () => {
  // jsdom has no object URLs: the sheet's picture gets a stand-in address.
  beforeAll(() => {
    URL.createObjectURL = vi.fn(() => 'blob:milestone');
    URL.revokeObjectURL = vi.fn();
  });

  it('lists the milestones newest first in plain words; a game no longer listed is left out; followers need no game', () => {
    const items = milestoneItems(
      ROWS.flatMap((row) => (row.kind === 'milestone' ? [row.milestone] : [])),
      CATALOG,
    );
    expect(items.map((item) => item.line)).toEqual(['Your game Hoop Hero reached 1,000 plays', 'You reached 100 followers']);
  });

  it('shows the group first, each row with its Share; the plays row opens its game', async () => {
    mount({ band: 'adult' });
    const group = await screen.findByTestId('activity-milestones');
    expect(within(group).getByRole('heading', { level: 3 }).textContent).toBe(ACTIVITY_MILESTONES);
    expect(screen.getByText(ACTIVITY_MILESTONES_LINE)).toBeDefined();
    const rows = within(group).getAllByTestId('activity-milestone');
    expect(rows[0]?.getAttribute('href')).toBe('/?g=hoop');
    expect(rows[1]?.getAttribute('href')).toBe('/?creator=mia_plays');
    expect(within(group).getAllByTestId('milestone-share').map((b) => b.getAttribute('aria-label'))).toEqual([
      MILESTONE_SHARE_COPY.shareLabel('Your game Hoop Hero reached 1,000 plays'),
      MILESTONE_SHARE_COPY.shareLabel('You reached 100 followers'),
    ]);
  });

  it('16 and over: Share makes the picture and hands it to the share menu as a file; a game’s share is counted', async () => {
    const { make, share, events } = mount({ band: 'adult' });
    const [button] = await screen.findAllByTestId('milestone-share');
    act(() => button!.click());
    const sheet = screen.getByTestId('milestone-sheet');
    expect(within(sheet).getByRole('dialog', { name: MILESTONE_SHARE_COPY.title })).toBeDefined();
    expect(make).toHaveBeenCalledWith(expect.objectContaining({ handle: 'mia_plays', verified: true, milestone: expect.objectContaining({ kind: 'plays', step: 1000, title: 'Hoop Hero' }) }));
    const go = await within(sheet).findByTestId('milestone-share-picture');
    expect(within(sheet).getByTestId('milestone-picture').getAttribute('alt')).toContain('1,000 plays');
    act(() => go.click());
    await waitFor(() => expect(screen.queryByTestId('milestone-sheet')).toBeNull());
    const sent = share.mock.calls[0]?.[0] as ShareData;
    expect(sent.files?.[0]?.name).toBe('swipe-and-play-1000-plays.png');
    expect(sent.text).toContain('Hoop Hero just reached 1,000 plays');
    expect(named(events.recent(), 'share')[0]).toMatchObject({ game: 'hoop', data: { via: 'native' } });
  });

  it('16 and over without a file share: Save picture and a WhatsApp link with the words and the game’s link', async () => {
    mount({ band: 'adult', files: false });
    const [button] = await screen.findAllByTestId('milestone-share');
    act(() => button!.click());
    const sheet = screen.getByTestId('milestone-sheet');
    const save = await within(sheet).findByTestId('milestone-save');
    expect(save.getAttribute('download')).toBe('swipe-and-play-1000-plays.png');
    const { text, url } = milestoneShareText({ kind: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: NOW }, 'mia_plays');
    expect(within(sheet).getByTestId('milestone-whatsapp').getAttribute('href')).toBe(whatsappHref(text, url));
    expect(url).toBe(`${window.location.origin}/?g=hoop&s=share`);
    expect(milestoneShareText({ kind: 'followers', step: 100, game: null, title: null, at: NOW }, 'mia_plays').url).toBe(`${window.location.origin}/?creator=mia_plays`);
    act(() => within(sheet).getByTestId('milestone-cancel').click());
    expect(screen.queryByTestId('milestone-sheet')).toBeNull();
  });

  it('the phone’s Back closes the sheet, as every sheet’s (2026-12-28)', async () => {
    const closers: Array<() => void> = [];
    const back: SheetBack = { add: (close) => (closers.push(close), () => undefined), open: () => closers.length > 0, settle: () => undefined, hold: () => () => undefined, tookPop: () => false, leave: (go) => go() };
    const onClose = vi.fn();
    render(
      <SheetBackContext.Provider value={back}>
        <MilestoneShareSheet data={{ milestone: { kind: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: NOW }, handle: 'mia_plays', verified: true }} onClose={onClose} make={async () => new Blob([])} />
      </SheetBackContext.Provider>,
    );
    await screen.findByTestId('milestone-save');
    expect(closers).toHaveLength(1);
    closers[0]!();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('under 16: the row shows, but Share hands on the plain game link, never a picture with numbers', async () => {
    const { make, linkShare, events } = mount({ band: 'teen' });
    const [button] = await screen.findAllByTestId('milestone-share');
    act(() => button!.click());
    expect(screen.queryByTestId('milestone-sheet')).toBeNull();
    expect(make).not.toHaveBeenCalled();
    await waitFor(() => expect(linkShare).toHaveBeenCalledTimes(1));
    expect(linkShare.mock.calls[0]?.[0]).toMatchObject({ title: 'Hoop Hero', url: expect.stringContaining('g=hoop') });
    await waitFor(() => expect(named(events.recent(), 'share')).toHaveLength(1));
  });
});
