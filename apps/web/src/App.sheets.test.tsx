import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { createAccounts } from './identity/account';
import { createGuestStore } from './identity/guest';
import { createReportsStore } from './moderation/reports';
import { createHistoryStore } from './profile/history';
import { depthOf } from './shell/history';
import { createChallengesStore } from './social/challenges';
import type { CommentsSource } from './social/comments';
import { createFollowsStore } from './social/follows';
import { createReactionsStore } from './social/reactions';
import { testTracker } from './test/events';
import { memoryKeyValue } from './test/supabase';
import { WELCOME_KEY } from './welcome/Welcome';

// 2026-12-28: the phone's Back with a sheet open closes the sheet and nothing else (`shell/sheetBack.ts`), in the whole app:
// Share, the comments, the story viewer and the maker, a sheet over an opened game, and the sheets that lead somewhere.

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/dune-dash.json' },
    { id: 'mia-run', template: 'runner', title: 'Mia Run', creator: '@mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: '/catalog/mia-run.json' },
  ],
};
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const story = (n: number, mine = false) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  kind: 'video',
  source: 'run',
  game: 'dune-dash',
  title: 'Dune Dash',
  sticker: null,
  best: null,
  caption: null,
  video: `teasers/${USER}/00000000-0000-4000-8000-00000000000${n}.0123abcd.mp4`,
  poster: `teasers/${USER}/00000000-0000-4000-8000-00000000000${n}.0123abcd.webp`,
  face: false,
  at: new Date(Date.now() - 3_600_000).toISOString(),
  until: new Date(Date.now() + 80_000_000).toISOString(),
  mine,
});
const comments: CommentsSource = {
  counts: async (ids: readonly string[]) => new Map(ids.map((id) => [id, { open: true, comments: 21, shares: 40 }])),
  list: async () => ({ rows: [{ id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'Love it', at: '2026-11-23T10:00:00Z', likes: 0 }], social: true }),
  post: async () => ({ ok: false as const, problem: 'refused' as const }),
  remove: async () => true,
  report: async () => true,
  like: async () => ({ likes: 1, liked: true }),
  pin: async () => true,
};
const activeCard = () => document.querySelector<HTMLElement>('[data-active="true"] [data-testid="game-card"]')!;
const depth = () => depthOf(window.history.state);
const back = () => act(() => window.history.back());
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name });
/** The entries have settled: whatever a sheet still had to take back has landed. */
const settled = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));

function start(address: string) {
  window.history.replaceState({}, '', address);
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-under-test' });
  guest.upgrade('acct-1', { name: 'Ada', handle: 'ada_plays', avatar: 'star-pink', band: 'adult' });
  const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage });
  const owner = () => 'acct-1';
  return render(
    <App
      events={testTracker()}
      accounts={accounts}
      comments={comments}
      follows={createFollowsStore({ storage: null, owner })}
      reactions={createReactionsStore({ storage: null, owner })}
      history={createHistoryStore({ storage: null, owner })}
      challenges={createChallengesStore({ storage: null, owner })}
      reports={createReportsStore({ storage: null, owner })}
    />,
  );
}
/** The Feed, one entry above Home, on Dune Dash. */
async function feed() {
  start('/');
  await screen.findByTestId('home');
  act(() => tab('Feed').click());
  await screen.findByTestId('feed');
  await waitFor(() => expect(activeCard()).toBeTruthy());
  await settled();
  expect(depth()).toBe(1);
}

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
  window.__sapTeasers = {
    home: async () => ({ mine: [story(1, true)], creators: [{ person: { handle: 'mia_plays', avatar: 'star-pink', adult: true }, followed: true, rising: false, stories: [story(2)] }] }),
    status: async () => ({ can: true, adult: true, today: 0, limit: 5, opens: 0, opens_limit: 15, games: [], recent: [] }),
    post: async () => ({ ok: false as const, error: 'unavailable' }),
    remove: async () => true,
  };
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapTeasers;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('the phone’s Back with a sheet open', () => {
  it('Share and the comments: Back closes the sheet over the same card; the next Back goes home as before', async () => {
    await feed();
    const card = activeCard().textContent;
    act(() => within(activeCard()).getByRole('button', { name: /^Share/ }).click());
    await screen.findByTestId('share-sheet');
    await settled();
    back();
    await waitFor(() => expect(screen.queryByTestId('share-sheet')).toBeNull());
    await settled();
    expect(screen.getByTestId('feed')).toBeTruthy();
    expect(activeCard().textContent).toBe(card);
    expect(depth()).toBe(1);

    act(() => within(activeCard()).getByTestId('rail-comment').click());
    await screen.findByTestId('comment-sheet');
    await settled();
    back();
    await waitFor(() => expect(screen.queryByTestId('comment-sheet')).toBeNull());
    await settled();
    expect(screen.getByTestId('feed')).toBeTruthy();

    // Closed by its own way out: its entry went with it, so one Back is Home.
    act(() => within(activeCard()).getByRole('button', { name: /^Share/ }).click());
    await screen.findByTestId('share-sheet');
    await settled();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('share-sheet')).toBeNull());
    await settled();
    expect(depth()).toBe(1);
    back();
    expect(await screen.findByTestId('home')).toBeTruthy();
  });

  it('a story on Home: Back closes the viewer and stays in the app; New story hands over to the maker, one Back closes it', async () => {
    start('/');
    const circle = await screen.findByTestId('teaser-circle');
    act(() => circle.click());
    await screen.findByTestId('teaser-viewer', {}, { timeout: 5000 });
    await settled();
    expect(depth()).toBe(1);
    back();
    await waitFor(() => expect(screen.queryByTestId('teaser-viewer')).toBeNull());
    expect(screen.getByTestId('home')).toBeTruthy();
    expect(depth()).toBe(0);

    act(() => screen.getByTestId('your-teaser').click());
    const own = await screen.findByTestId('teaser-viewer');
    await settled();
    act(() => within(own).getByTestId('teaser-new').click());
    await screen.findByTestId('story-maker', {}, { timeout: 5000 });
    await settled();
    expect(screen.queryByTestId('teaser-viewer')).toBeNull();
    expect(depth(), 'one entry for the two').toBe(1);
    back();
    await waitFor(() => expect(screen.queryByTestId('story-maker')).toBeNull());
    await settled();
    expect(depth()).toBe(0);
    expect(screen.getByTestId('home')).toBeTruthy();
  });

  it('a story’s Play goes to the Feed, one step above Home', async () => {
    start('/');
    const circle = await screen.findByTestId('teaser-circle');
    act(() => circle.click());
    const viewer = await screen.findByTestId('teaser-viewer', {}, { timeout: 5000 });
    await settled();
    act(() => within(viewer).getByTestId('teaser-play').click());
    await screen.findByTestId('feed');
    await settled();
    expect(screen.queryByTestId('teaser-viewer')).toBeNull();
    expect(depth()).toBe(1);
    expect(activeCard().textContent).toContain('Dune Dash');
    back();
    expect(await screen.findByTestId('home')).toBeTruthy();
  });

  it('a small More menu is closed by Back too: the screen stays, on Home the app stays open', async () => {
    await feed();
    act(() => within(activeCard()).getByTestId('rail-more').click());
    expect(within(activeCard()).getByTestId('rail-menu')).toBeTruthy();
    await settled();
    expect(depth()).toBe(2);
    back();
    await waitFor(() => expect(screen.queryByTestId('rail-menu')).toBeNull());
    await settled();
    expect(screen.getByTestId('feed')).toBeTruthy();
    expect(depth()).toBe(1);
    // More hands over to Report: one entry for the two, so one Back is back on the card.
    act(() => within(activeCard()).getByTestId('rail-more').click());
    await settled();
    act(() => within(activeCard()).getByTestId('rail-report').click());
    await screen.findByTestId('report-sheet');
    await settled();
    expect(depth()).toBe(2);
    back();
    await waitFor(() => expect(screen.queryByTestId('report-sheet')).toBeNull());
    await settled();
    expect(depth()).toBe(1);
    back();
    await screen.findByTestId('home');

    const more = (await screen.findAllByTestId('post-more'))[0]!;
    act(() => more.click());
    await settled();
    expect(depth()).toBe(1);
    back();
    await waitFor(() => expect(screen.queryByTestId('post-menu')).toBeNull());
    await settled();
    expect(screen.getByTestId('home')).toBeTruthy();
    expect(depth()).toBe(0);
    // Closed by a tap beside it: nothing stays behind.
    act(() => more.click());
    await settled();
    act(() => more.click());
    await settled();
    expect(screen.queryByTestId('post-menu')).toBeNull();
    expect(depth()).toBe(0);
  });

  it('a creator’s More: Back closes the menu, the page stays', async () => {
    start('/?creator=mia_plays');
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    const under = depth();
    act(() => within(page).getByTestId('creator-more').click());
    await settled();
    expect(depth()).toBe(under + 1);
    back();
    await waitFor(() => expect(screen.queryByTestId('creator-menu')).toBeNull());
    await settled();
    expect(screen.getByTestId('creator-page')).toBeTruthy();
    expect(depth()).toBe(under);
  });

  it('over an opened game: Back closes the sheet, the game stays; the next Back closes the game', async () => {
    start(`/?creator=${HOUSE_HANDLE}`);
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    act(() => within(page).getAllByTestId('tile')[0]!.click());
    const player = await screen.findByTestId('creator-player');
    act(() => within(player).getByRole('button', { name: /^Share/ }).click());
    await screen.findByTestId('share-sheet');
    await settled();
    back();
    await waitFor(() => expect(screen.queryByTestId('share-sheet')).toBeNull());
    await settled();
    expect(screen.getByTestId('creator-player')).toBeTruthy();
    back();
    await waitFor(() => expect(screen.queryByTestId('creator-player')).toBeNull());
    expect(screen.getByTestId('creator-page')).toBeTruthy();
  });

  it('a game reported from the opened game: the sheet and the game close together, the page under them stays', async () => {
    start('/?creator=mia_plays');
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    const under = depth();
    act(() => within(page).getAllByTestId('tile')[0]!.click());
    const player = await screen.findByTestId('creator-player');
    act(() => within(player).getByRole('button', { name: 'More' }).click());
    act(() => within(player).getByRole('button', { name: 'Report' }).click());
    const sheet = await screen.findByTestId('report-sheet');
    await settled();
    expect(depth()).toBe(under + 2);
    act(() => within(within(sheet).getByTestId('report-reason')).getAllByRole<HTMLInputElement>('radio').find((r) => r.value === 'hateful')!.click());
    act(() => within(sheet).getByTestId('report-submit').click());
    await waitFor(() => expect(screen.queryByTestId('creator-player')).toBeNull());
    await settled();
    expect(screen.queryByTestId('report-sheet')).toBeNull();
    expect(screen.getByTestId('creator-page')).toBeTruthy();
    expect(depth()).toBe(under);
  });

  it('a creator reported: the sheet and the page are gone, the screen under them is back', async () => {
    await feed();
    act(() => window.history.replaceState(window.history.state, '', '/?feed=1&g=mia-run'));
    while (!activeCard().textContent?.includes('Mia Run')) await act(async () => void fireEvent.keyDown(window, { key: 'ArrowDown' }));
    act(() => within(activeCard()).getByTestId('creator-link').click());
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    expect(depth()).toBe(2);
    act(() => within(page).getByTestId('creator-more').click());
    act(() => within(page).getByTestId('creator-report').click());
    const sheet = await screen.findByTestId('report-sheet');
    await settled();
    expect(depth()).toBe(3);
    act(() => within(within(sheet).getByTestId('report-reason')).getAllByRole<HTMLInputElement>('radio').find((r) => r.value === 'hateful')!.click());
    act(() => within(sheet).getByTestId('report-submit').click());
    await waitFor(() => expect(screen.queryByTestId('creator-page')).toBeNull());
    await settled();
    expect(screen.queryByTestId('report-sheet')).toBeNull();
    expect(screen.getByTestId('feed')).toBeTruthy();
    expect(depth()).toBe(1);
  });
});
