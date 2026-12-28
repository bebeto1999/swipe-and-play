import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore, creatorReportTarget } from '../moderation/reports';
import { createFollowsStore } from '../social/follows';
import type { CreatorActions } from '../social/CreatorLine';
import type { CreatorPageData, SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import type { ShareEnv } from '../social/share';
import { CREATOR_FAILED, CREATOR_GAMES_EMPTY, CREATOR_HOUSE_LINE, CREATOR_MISSING, CREATOR_PLAYER_LINE, CREATOR_RECORDS_EMPTY, CreatorPage, PLAY_THEIR_GAMES } from './CreatorPage';

// v1.1 step 3: a creator's page: the house account's from the catalog, a player's from the server with
// real counts (none under 20, none for a teen), Follow, Report, and the games playable in the usual player.

const GAMES = 'http://games.test';
const PHOTO_KEY = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'a'.repeat(64)}.webp`;
const house = (id: string, title: string): CatalogEntry => ({ id, template: 'runner', title, creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: `/catalog/${id}.json` });
const CATALOG: CatalogEntry[] = [house('dune-dash', 'Dune Dash'), house('moon-hop', 'Moon Hop'), { id: 'other', template: 'runner', title: 'Other', creator: 'x', tags: [], length: 'short', url: '/catalog/other.json' }];

function social(page: CreatorPageData | null, over: Partial<SocialSource> = {}): SocialSource {
  return { creatorPage: vi.fn(async () => page), counts: vi.fn(), scoreRank: vi.fn(), creatorGames: vi.fn(async () => []), checkHandle: vi.fn(), setIdentity: vi.fn(), myIdentity: vi.fn(), ...over } as SocialSource;
}

function mount(handle: string, source: SocialSource | null, options: { actions?: CreatorActions | null; onReport?: (handle: string) => void; reports?: ReturnType<typeof createReportsStore>; onPlay?: (game: string) => void; share?: ShareEnv } = {}) {
  const onBack = vi.fn();
  render(
    <CreatorPage
      handle={handle}
      games={CATALOG}
      social={source}
      actions={options.actions ?? null}
      onBack={onBack}
      onReport={options.onReport}
      onPlay={options.onPlay}
      share={options.share}
      reports={options.reports ?? createReportsStore({ storage: null, owner: () => 'guest-1' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
      events={testTracker()}
      gamesOrigin={GAMES}
    />,
  );
  return { onBack };
}

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('the creator page', () => {
  it('the house account without a server: its mark, its name, its line, the catalog’s games as tiles, no counts, no Report', async () => {
    mount(HOUSE_HANDLE, null, { onReport: vi.fn() });
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).getByRole('heading', { level: 2 }).textContent).toBe('Swipe And Play');
    expect(page.querySelector('[data-avatar="mark"]')).not.toBeNull();
    expect(within(page).getByTestId('creator-line-text').textContent).toBe(CREATOR_HOUSE_LINE);
    expect(within(page).getAllByTestId('tile').map((t) => t.textContent)).toEqual([expect.stringContaining('Dune Dash'), expect.stringContaining('Moon Hop')]);
    expect(within(page).queryByTestId('creator-stats')).toBeNull();
    expect(within(page).queryByTestId('creator-report')).toBeNull();
  });

  it('a player from the server: the handle and avatar, the real counts (followers, plays), Follow and Report', async () => {
    const creatorGames = vi.fn(async () => []);
    const server = social({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }, { id: 'c-mia1', title: 'Mia Run' }], plays: 1240, followers: 31, following: false }, { creatorGames });
    const onReport = vi.fn();
    const actions: CreatorActions = { follows: createFollowsStore({ storage: null, owner: () => 'acct-1' }), account: {}, open: vi.fn(), signIn: vi.fn() };
    mount('mia_plays', server, { actions, onReport });
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).getByRole('heading', { level: 2 }).textContent).toBe('@mia_plays');
    expect(page.querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    const stats = within(page).getByTestId('creator-stats');
    expect(stats.querySelector('[data-stat="followers"] dd')?.textContent).toBe('31');
    expect(stats.querySelector('[data-stat="plays"] dd')?.textContent, 'Instagram’s way (2026-12-09)').toBe('1.2K');
    // Branch app-without-engine: a published creator game the device has not loaded (an engine game) is not fetched: the catalog's alone show.
    expect(within(page).getAllByTestId('tile').map((t) => t.textContent)).toEqual([expect.stringContaining('Dune Dash')]);
    expect(creatorGames).not.toHaveBeenCalled();
    fireEvent.click(within(page).getByTestId('follow'));
    expect(actions.follows.has('mia_plays')).toBe(true);
    // 2026-12-09: Report sits in the More menu (beside Share).
    fireEvent.click(within(page).getByTestId('creator-more'));
    const menu = within(page).getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Share profile', expect.stringContaining('Report')]);
    fireEvent.click(within(menu).getByTestId('creator-report'));
    expect(onReport).toHaveBeenCalledWith('mia_plays');
    expect(within(page).queryByRole('menu')).toBeNull();
  });

  it('2026-12-09, the Instagram-style page: the photo, three counts from 0, the name with the badge, the bio, the trophies, Play their games and the Records tab', async () => {
    const onPlay = vi.fn();
    const server = social({
      handle: 'mia_plays',
      name: 'mia_plays',
      avatar: 'star-pink',
      house: false,
      games: [{ id: 'dune-dash', title: 'Dune Dash' }],
      plays: null,
      followers: null,
      following: false,
      photo: PHOTO_KEY,
      displayName: 'Mia',
      bio: 'I make tiny games.\nMostly about cats.',
      verified: true,
      gamesCount: 1,
      followerCount: 0,
      followingCount: 3,
      records: [{ game: 'dune-dash', title: 'Dune Dash', score: 1520 }],
      trophies: { handle: 'mia_plays', crowns: 1, bests: 1, podiums: 0, streak: 4 },
    });
    mount('mia_plays', server, { onPlay });
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    const stats = within(page).getByTestId('creator-stats');
    expect([...stats.querySelectorAll('.creator__stat')].map((stat) => [stat.getAttribute('data-stat'), stat.querySelector('dd')?.textContent])).toEqual([
      ['games', '1'],
      ['followers', '0'],
      ['following', '3'],
    ]);
    expect(page.querySelector('[data-face="photo"]')?.getAttribute('src')).toContain(PHOTO_KEY);
    expect(within(page).getByTestId('creator-display-name').textContent).toContain('Mia');
    expect(within(within(page).getByTestId('creator-display-name')).getByTestId('verified')).toBeTruthy();
    expect(within(page).getByTestId('creator-bio').textContent).toBe('I make tiny games.\nMostly about cats.');
    expect(within(page).queryByTestId('creator-line-text')).toBeNull();
    const trophies = within(page).getByTestId('creator-trophies');
    expect([...trophies.querySelectorAll('[data-trophy]')].map((item) => item.getAttribute('data-trophy'))).toEqual(['crowns', 'bests', 'podiums', 'streak']);
    fireEvent.click(within(page).getByRole('button', { name: PLAY_THEIR_GAMES }));
    expect(onPlay).toHaveBeenCalledWith('dune-dash');
    fireEvent.click(within(page).getByRole('tab', { name: 'Records' }));
    expect(within(page).getByRole('tab', { name: 'Records' }).getAttribute('aria-selected')).toBe('true');
    expect(within(page).getByTestId('record-score').textContent).toContain('1,520');
    expect(within(page).queryByTestId('creator-games')).toBeNull();
  });

  it('an ask that gets no answer is not "no such creator": it says so, and Try again asks again', async () => {
    const page: CreatorPageData = { handle: 'zoe_z', name: 'zoe_z', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false };
    const creatorPage = vi.fn(async (): Promise<CreatorPageData | null> => page).mockRejectedValueOnce(new Error('offline'));
    mount('zoe_z', social(null, { creatorPage }));
    const failed = await screen.findByTestId('creator-failed');
    expect(failed.textContent).toContain(CREATOR_FAILED.title);
    expect(failed.textContent).toContain(CREATOR_FAILED.line);
    expect(screen.getByTestId('creator-page').textContent).not.toContain(CREATOR_MISSING.title);
    act(() => within(failed).getByRole('button', { name: CREATOR_FAILED.again }).click());
    await screen.findByTestId('creator-games');
    expect(creatorPage).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('creator-failed')).toBeNull();
  });

  it('a teen creator on the new server: no photo, no name, no counts; the bio and an empty Records tab', async () => {
    const server = social({ handle: 'tia_t', name: 'tia_t', avatar: 'heart-ink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false, photo: null, displayName: null, bio: 'Puzzles!', verified: false, gamesCount: 1, followerCount: null, followingCount: null, records: [], trophies: { handle: 'tia_t', crowns: 0, bests: 0, podiums: 0, streak: null } });
    mount('tia_t', server);
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).queryByTestId('creator-stats')).toBeNull();
    expect(page.querySelector('[data-face="photo"]')).toBeNull();
    expect(within(page).queryByTestId('creator-display-name')).toBeNull();
    expect(within(page).getByTestId('creator-bio').textContent).toBe('Puzzles!');
    expect(within(page).getByTestId('creator-trophies').querySelector('[data-trophy="streak"]')).toBeNull();
    fireEvent.click(within(page).getByRole('tab', { name: 'Records' }));
    expect(within(page).getByTestId('creator-records-empty').textContent).toBe(CREATOR_RECORDS_EMPTY);
  });

  it('2026-12-09, a player with a handle and no game (a best’s holder): a page, opened on Records (anyone’s games), Games says no games yet; Follow, no Creator tag, no Play', async () => {
    const actions: CreatorActions = { follows: createFollowsStore({ storage: null, owner: () => 'guest-1' }), account: null, signIn: vi.fn(), open: vi.fn() };
    const server = social({ handle: 'ben_b', name: 'ben_b', avatar: 'wave-pink', house: false, games: [], plays: null, followers: null, following: false, photo: null, displayName: 'Ben', bio: null, verified: false, gamesCount: 0, followerCount: 0, followingCount: 2, records: [{ game: 'moon-hop', title: 'Moon Hop', score: 900 }], trophies: { handle: 'ben_b', crowns: 0, bests: 1, podiums: 0, streak: 0 } });
    mount('ben_b', server, { actions, onPlay: vi.fn() });
    const page = await screen.findByTestId('creator-page');
    const records = await within(page).findByTestId('creator-records');
    expect(within(page).getByRole('tab', { name: 'Records' }).getAttribute('aria-selected')).toBe('true');
    expect(records.querySelector('[data-game="moon-hop"]')).not.toBeNull();
    expect(within(page).getByTestId('creator-stats').querySelector('[data-stat="games"] dd')?.textContent).toBe('0');
    expect(within(page).getByTestId('creator-line-text').textContent).toBe(CREATOR_PLAYER_LINE);
    expect(page.querySelector('.creator__tag')).toBeNull();
    expect(within(page).queryByTestId('creator-play')).toBeNull();
    expect(within(page).getByTestId('follow')).toBeTruthy();
    fireEvent.click(within(page).getByRole('tab', { name: 'Games' }));
    expect(within(page).getByTestId('creator-games-empty').textContent).toBe(CREATOR_GAMES_EMPTY);
    // No bests either: Games first, the calm line.
    const none = social({ handle: 'ida_i', name: 'ida_i', avatar: 'note-ink', house: false, games: [], plays: null, followers: null, following: false, photo: null, displayName: null, bio: null, verified: false, gamesCount: 0, followerCount: null, followingCount: null, records: [], trophies: null });
    mount('ida_i', none);
    const pages = await screen.findAllByTestId('creator-page');
    const second = pages[1] as HTMLElement;
    expect(await within(second).findByTestId('creator-games-empty')).toBeTruthy();
    expect(within(second).getByRole('tab', { name: 'Games' }).getAttribute('aria-selected')).toBe('true');
  });

  it('More, Share profile: the page link through the share menu, else copied with a note', async () => {
    const writeText = vi.fn(async () => undefined);
    mount('mia_plays', social({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false }), { share: { writeText } });
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).queryByTestId('creator-report'), 'no Report without the app’s sheet').toBeNull();
    fireEvent.click(within(page).getByTestId('creator-more'));
    await act(async () => {
      fireEvent.click(within(page).getByTestId('creator-share'));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?creator=mia_plays`);
    expect(screen.getByTestId('creator-note').textContent).toBe('Link copied');
  });

  it('the merge’s step 9: a server that still sends v2.0 step 30’s remixes figure shows two figures, never a remix one', async () => {
    const server = social({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: 1240, followers: 31, following: false, ...{ remixes: 3 } });
    mount('mia_plays', server);
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    const stats = within(page).getByTestId('creator-stats');
    expect(stats.getAttribute('data-stats')).toBe('2');
    expect(stats.querySelector('[data-stat="remixes"]')).toBeNull();
    expect(page.textContent).not.toMatch(/remix/i);
  });

  it('a teen creator (the server sends no counts): the handle, the avatar and the games only', async () => {
    mount('tia_t', social({ handle: 'tia_t', name: 'tia_t', avatar: 'heart-ink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false }));
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(within(page).queryByTestId('creator-stats')).toBeNull();
    expect(page.textContent).not.toMatch(/follower|plays/);
  });

  it('no such creator (or held for review): one calm sticker', async () => {
    mount('nobody_here', social(null));
    await screen.findByTestId('creator-empty');
    expect(screen.getByTestId('creator-empty').textContent).toContain(CREATOR_MISSING.title);
  });

  it('a creator reported on this device: hidden here, games and all', async () => {
    const reports = createReportsStore({ storage: null, owner: () => 'guest-1' });
    reports.report(creatorReportTarget('mia_plays'), 'other');
    mount('mia_plays', social({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false }), { reports });
    const page = await screen.findByTestId('creator-page');
    await act(async () => {});
    expect(page.getAttribute('data-view')).toBe('hidden');
    expect(within(page).queryByTestId('creator-games')).toBeNull();
  });

  it('opens a game in the usual player over the page; its Back returns to the page', async () => {
    mount(HOUSE_HANDLE, null);
    const tiles = await screen.findAllByTestId('tile');
    fireEvent.click(tiles[0]!);
    expect(await screen.findByTestId('creator-player')).toBeTruthy();
    expect(screen.getByTestId('creator-home').getAttribute('data-open')).toBe('true');
    fireEvent.click(screen.getByTestId('player-back'));
    expect(screen.queryByTestId('creator-player')).toBeNull();
  });
});
