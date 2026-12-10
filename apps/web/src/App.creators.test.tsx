import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { createAccounts } from './identity/account';
import { createGuestStore } from './identity/guest';
import { createReportsStore, creatorReportTarget } from './moderation/reports';
import { createHistoryStore } from './profile/history';
import { createChallengesStore } from './social/challenges';
import { createFollowsStore } from './social/follows';
import { createReactionsStore } from './social/reactions';
import { depthOf } from './shell/history';
import { memoryKeyValue } from './test/supabase';
import { testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// v1.1 step 3: creators in the app. The card's creator line opens the creator page over the tab (one
// history entry deeper; Back returns to the same card); a guest's Follow asks to sign in; `?creator=` is a
// deep link (no welcome, the home put under it); a creator report hides the page and its games here.

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/dune-dash.json' },
    { id: 'mia-run', template: 'runner', title: 'Mia Run', creator: 'mia_plays', creatorHandle: 'mia_plays', creatorAvatar: 'star-pink', tags: [], length: 'short', url: '/catalog/mia-run.json' },
  ],
};
const answer = (index: CatalogIndex) => vi.fn(async () => new Response(JSON.stringify(index), { status: 200, headers: { 'content-type': 'application/json' } }));
const stores = () => ({
  reactions: createReactionsStore({ storage: null, owner: () => 'guest-under-test' }),
  history: createHistoryStore({ storage: null, owner: () => 'guest-under-test' }),
  challenges: createChallengesStore({ storage: null, owner: () => 'guest-under-test' }),
});
const activeCard = () => document.querySelector<HTMLElement>('[data-active="true"] [data-testid="game-card"]')!;

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  window.__sapLanding = 'feed';
  vi.stubGlobal('fetch', answer(INDEX));
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapLanding;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('creators in the app (v1.1 step 3)', () => {
  it('the card’s creator line opens the house account’s page one entry deeper; its way back returns to the same card', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('feed');
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    const before = depthOf(window.history.state);
    act(() => within(activeCard()).getByTestId('creator-link').click());
    const page = await screen.findByTestId('creator-page');
    expect(page.getAttribute('data-handle')).toBe(HOUSE_HANDLE);
    expect(new URLSearchParams(window.location.search).get('creator')).toBe(HOUSE_HANDLE);
    expect(depthOf(window.history.state)).toBe(before + 1);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    await within(page).findByTestId('creator-games');
    expect(within(page).getAllByTestId('tile')).toHaveLength(2);
    act(() => screen.getByTestId('sub-back').click());
    await waitFor(() => expect(screen.queryByTestId('creator-page')).toBeNull());
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    expect(window.location.search).toBe('?g=dune-dash');
  });

  it('a guest’s Follow opens the Sign in sheet; an account’s follows', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    const { unmount } = render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('feed');
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    act(() => within(activeCard()).getByTestId('follow').click());
    expect(await screen.findByTestId('sign-in-sheet')).toBeTruthy();
    unmount();

    const storage = memoryKeyValue();
    const guest = createGuestStore({ storage, randomId: () => 'guest-under-test' });
    guest.upgrade('acct-1', { name: 'Mia', band: 'adult' });
    const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage });
    const follows = createFollowsStore({ storage: null, owner: () => 'acct-1' });
    render(<App events={testTracker()} {...stores()} accounts={accounts} follows={follows} />);
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    act(() => within(activeCard()).getByTestId('follow').click());
    expect(follows.has(HOUSE_HANDLE)).toBe(true);
    expect(within(activeCard()).getByTestId('follow').getAttribute('aria-pressed')).toBe('true');
  });

  it('`?creator=<handle>` is a deep link: no welcome, the home put under it', async () => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/?creator=mia_plays');
    render(<App events={testTracker()} {...stores()} />);
    const page = await screen.findByTestId('creator-page');
    expect(screen.queryByTestId('welcome')).toBeNull();
    await within(page).findByTestId('creator-games');
    expect(within(page).getByRole('heading', { level: 2 }).textContent).toBe('@mia_plays');
    expect(depthOf(window.history.state)).toBe(1);
  });

  it('Report on a player’s page: the report sheet for the creator; their page and games hidden here at once', async () => {
    window.history.replaceState({}, '', '/?g=mia-run');
    const reports = createReportsStore({ storage: null, owner: () => 'guest-under-test' });
    render(<App events={testTracker()} {...stores()} reports={reports} />);
    await waitFor(() => expect(activeCard()?.textContent).toContain('Mia Run'));
    act(() => within(activeCard()).getByTestId('creator-link').click());
    const page = await screen.findByTestId('creator-page');
    await within(page).findByTestId('creator-games');
    act(() => within(page).getByTestId('creator-more').click());
    act(() => within(page).getByTestId('creator-report').click());
    const sheet = await screen.findByTestId('report-sheet');
    expect(within(sheet).getByRole('heading').textContent).toBe('Report this creator');
    // Afterglow: the reasons are a radio group of chips (a select before).
    act(() => within(within(sheet).getByTestId('report-reason')).getAllByRole<HTMLInputElement>('radio').find((r) => r.value === 'hateful')!.click());

    act(() => within(sheet).getByTestId('report-submit').click());
    expect(reports.isHidden(creatorReportTarget('mia_plays'))).toBe(true);
    expect(reports.queue()).toEqual([expect.objectContaining({ game: '@mia_plays', reason: 'hateful' })]);
    await waitFor(() => expect(screen.queryByTestId('creator-page')).toBeNull());
    expect(screen.getByTestId('report-note').textContent).toContain('@mia_plays is hidden on this device');
    await waitFor(() => expect(document.querySelector('[data-game="mia-run"]')).toBeNull());
  });
});
