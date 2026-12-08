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
import { CREATOR_HOUSE_LINE, CREATOR_MISSING, CreatorPage } from './CreatorPage';

// v1.1 step 3: a creator's page: the house account's from the catalog, a player's from the server with
// real counts (none under 20, none for a teen), Follow, Report, and the games playable in the usual player.

const GAMES = 'http://games.test';
const house = (id: string, title: string): CatalogEntry => ({ id, template: 'runner', title, creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: `/catalog/${id}.json` });
const CATALOG: CatalogEntry[] = [house('dune-dash', 'Dune Dash'), house('moon-hop', 'Moon Hop'), { id: 'other', template: 'runner', title: 'Other', creator: 'x', tags: [], length: 'short', url: '/catalog/other.json' }];

function social(page: CreatorPageData | null, over: Partial<SocialSource> = {}): SocialSource {
  return { creatorPage: vi.fn(async () => page), counts: vi.fn(), scoreRank: vi.fn(), creatorGames: vi.fn(async () => []), checkHandle: vi.fn(), setIdentity: vi.fn(), myIdentity: vi.fn(), ...over } as SocialSource;
}

function mount(handle: string, source: SocialSource | null, options: { actions?: CreatorActions | null; onReport?: (handle: string) => void; reports?: ReturnType<typeof createReportsStore> } = {}) {
  const onBack = vi.fn();
  render(
    <CreatorPage
      handle={handle}
      games={CATALOG}
      social={source}
      actions={options.actions ?? null}
      onBack={onBack}
      onReport={options.onReport}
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
    expect(stats.querySelector('[data-stat="plays"] dd')?.textContent).toBe('1,240');
    // Branch app-without-engine: a published creator game the device has not loaded (an engine game) is not fetched: the catalog's alone show.
    expect(within(page).getAllByTestId('tile').map((t) => t.textContent)).toEqual([expect.stringContaining('Dune Dash')]);
    expect(creatorGames).not.toHaveBeenCalled();
    fireEvent.click(within(page).getByTestId('follow'));
    expect(actions.follows.has('mia_plays')).toBe(true);
    fireEvent.click(within(page).getByTestId('creator-report'));
    expect(onReport).toHaveBeenCalledWith('mia_plays');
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
