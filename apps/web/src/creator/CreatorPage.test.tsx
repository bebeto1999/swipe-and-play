import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { runner, starterGame } from '@sap/templates';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore, creatorReportTarget } from '../moderation/reports';
import { createFollowsStore } from '../social/follows';
import type { CreatorActions } from '../social/CreatorLine';
import type { CreatorPageData, SocialSource } from '../social/creators';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { CREATOR_HOUSE_LINE, CREATOR_MISSING, CreatorPage, remixesLabel } from './CreatorPage';
import { STARTERS } from '../studio/starters';
import { resetCatalogV2Page } from '../catalog/gate';

/** v2.0 step 30: a valid deck (the Run starter's) for a Studio game the server sends. */
const fixtureDeck = () => structuredClone(STARTERS.find((s) => s.name === 'run-hop')!.deck) as unknown as Record<string, unknown>;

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
    const game = { ...starterGame(runner, { id: 'c-mia1', creator: 'mia_plays', title: 'Mia Run' }) } as unknown as Record<string, unknown>;
    const server = social(
      { handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-mia1', title: 'Mia Run' }], plays: 1240, followers: 31, remixes: null, following: false },
      { creatorGames: vi.fn(async () => [{ id: 'c-mia1', template: 'runner', category: 'runner', title: 'Mia Run', creator: 'mia_plays', creator_handle: 'mia_plays', avatar: 'star-pink', moods: [], length: 'short', definition: game }]) },
    );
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
    // The game the device had not loaded was fetched and checked like the feed's.
    expect(within(page).getAllByTestId('tile').map((t) => t.textContent)).toEqual([expect.stringContaining('Mia Run')]);
    fireEvent.click(within(page).getByTestId('follow'));
    expect(actions.follows.has('mia_plays')).toBe(true);
    fireEvent.click(within(page).getByTestId('creator-report'));
    expect(onReport).toHaveBeenCalledWith('mia_plays');
  });

  it('v2.0 step 30: the scorecard’s third figure (remixes), the lime Studio tag on a Studio game’s tile and the remix line under a remixed one', async () => {
    // A published Studio game is a deck, which the app plays behind the catalog gate (`checkCreatorGame`): the gate is on here.
    resetCatalogV2Page(true);
    const deck = fixtureDeck();
    const parent = { ...deck, id: 'c-mia-run', title: 'Mia Run', creator: 'mia_plays' } as Record<string, unknown>;
    const remix = { ...deck, id: 'c-mia-remix', title: 'Mia Run Again', creator: 'mia_plays', remix: { of: 'puff-flyer', chain: [{ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }] } } as Record<string, unknown>;
    const row = (id: string, title: string, definition: Record<string, unknown>) => ({ id, template: 'deck-run', category: 'runner', title, creator: 'mia_plays', creator_handle: 'mia_plays', avatar: 'star-pink', moods: [], length: 'short', definition });
    const server = social(
      { handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-mia-remix', title: 'Mia Run Again' }, { id: 'c-mia-run', title: 'Mia Run' }], plays: 1240, followers: 31, remixes: 3, following: false },
      { creatorGames: vi.fn(async () => [row('c-mia-remix', 'Mia Run Again', remix), row('c-mia-run', 'Mia Run', parent)]) },
    );
    mount('mia_plays', server);
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    const stats = within(page).getByTestId('creator-stats');
    expect(stats.getAttribute('data-stats')).toBe('3');
    expect(stats.querySelector('[data-stat="remixes"] dd')?.textContent).toBe('3');
    expect(stats.querySelector('[data-stat="remixes"] dt')?.textContent).toBe('remixes');
    const tiles = within(page).getAllByTestId('tile');
    expect(tiles.map((t) => t.getAttribute('data-studio'))).toEqual(['true', 'true']);
    expect(tiles.map((t) => t.textContent)).toEqual([expect.stringContaining('Studio'), expect.stringContaining('Studio')]);
    expect(within(tiles[0]!).getByTestId('creator-tile-remix').textContent).toBe('Remix of Puff Flyer by Swipe And Play');
    expect(within(tiles[1]!).queryByTestId('creator-tile-remix')).toBeNull();
    // One remix reads singular; a server without the figure (an older one) shows the two figures as before.
    expect(remixesLabel(1)).toBe('remix');
    resetCatalogV2Page(null);
  });

  it('a teen creator (the server sends no counts): the handle, the avatar and the games only', async () => {
    mount('tia_t', social({ handle: 'tia_t', name: 'tia_t', avatar: 'heart-ink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, remixes: null, following: false }));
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
    mount('mia_plays', social({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, remixes: null, following: false }), { reports });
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
