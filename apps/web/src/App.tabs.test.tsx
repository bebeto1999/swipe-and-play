import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { createHistoryStore } from './profile/history';
import { createChallengesStore } from './social/challenges';
import { createReactionsStore } from './social/reactions';
import { depthOf } from './shell/history';
import { named, testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// v1.1 step 2 (`soctabs`): the bottom tab bar in the app. One URL per tab, the arm's home under every
// other tab (one history entry above it, tabs replacing each other there), so the phone's back from any
// tab lands on the home; the current tab tapped again goes back to its root; moves logged as `nav`.

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};
const answer = (index: CatalogIndex) => vi.fn(async () => new Response(JSON.stringify(index), { status: 200, headers: { 'content-type': 'application/json' } }));
const stores = () => ({
  reactions: createReactionsStore({ storage: null, owner: () => 'guest-under-test' }),
  history: createHistoryStore({ storage: null, owner: () => 'guest-under-test' }),
  challenges: createChallengesStore({ storage: null, owner: () => 'guest-under-test' }),
});
const bar = () => screen.getByRole('navigation', { name: 'Main' });
const tab = (name: string) => within(bar()).getByRole('link', { name });
const current = () => within(bar()).getAllByRole('link').find((l) => l.getAttribute('aria-current') === 'page')?.textContent;
const depth = () => depthOf(window.history.state);

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  window.__sapVariant = 'swipe';
  vi.stubGlobal('fetch', answer(INDEX));
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapVariant;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('the tab bar in the app (v1.1 step 2)', () => {
  it('five tabs, Create in the middle; each shows its screen one history entry above the feed, the tabs replace each other there, and the phone’s back lands on the feed', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    const events = testTracker();
    render(<App events={events} {...stores()} />);
    await screen.findByTestId('feed');
    expect(within(bar()).getAllByRole('link').map((l) => l.getAttribute('data-tab'))).toEqual(['feed', 'discover', 'create', 'activity', 'profile']);
    expect(current()).toBe('Feed');
    const home = window.history.length;

    act(() => tab('Discover').click());
    expect(await screen.findByTestId('grid')).toBeDefined();
    expect(current()).toBe('Discover');
    expect(new URLSearchParams(window.location.search).get('discover')).toBe('1');
    expect(window.history.length, 'one entry above the home').toBe(home + 1);
    expect(depth()).toBe(1);

    act(() => tab('Activity').click());
    expect(await screen.findByTestId('activity')).toBeDefined();
    expect(current()).toBe('Activity');
    expect(window.location.search).toBe('?g=dune-dash&activity=1');
    expect(window.history.length, 'replaced, not pushed').toBe(home + 1);

    act(() => tab('Create').click());
    expect(await screen.findByTestId('create', {}, { timeout: 5000 })).toBeDefined();
    expect(current()).toBe('Create');
    expect(screen.queryByTestId('sub-back'), 'Your games is the tab’s root: no way back on it').toBeNull();
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();

    act(() => tab('Profile').click());
    expect(await screen.findByTestId('profile')).toBeDefined();
    expect(window.history.length).toBe(home + 1);

    act(() => window.history.back());
    await screen.findByTestId('feed');
    expect(current()).toBe('Feed');
    expect(window.location.search).toBe('?g=dune-dash');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    expect(named(events.recent(), 'nav').map((e) => e.data)).toEqual([
      { tab: 'discover', from: 'feed' },
      { tab: 'activity', from: 'discover' },
      { tab: 'create', from: 'activity' },
      { tab: 'profile', from: 'create' },
      { tab: 'feed', from: 'profile' },
    ]);
    expect(named(events.recent(), 'nav').every((e) => e.game === undefined), 'app-level').toBe(true);
  });

  it('the Feed tab from another tab is a step back (no entry piles up); the feed itself tapped again does nothing', async () => {
    const events = testTracker();
    render(<App events={events} {...stores()} />);
    await screen.findByTestId('feed');
    act(() => tab('Profile').click());
    await screen.findByTestId('profile');
    const length = window.history.length;
    act(() => tab('Feed').click());
    await screen.findByTestId('feed');
    expect(depth()).toBe(0);
    act(() => tab('Feed').click());
    expect(screen.getByTestId('feed')).toBeDefined();
    expect(window.history.length, 'nothing new on the stack').toBe(length);
    expect(named(events.recent(), 'nav')).toHaveLength(2);
  });

  it('deep links open their tab with the home put under it: ?discover=1, ?activity=1, ?create=1; the back lands on the feed', async () => {
    for (const [search, testId, name] of [
      ['?discover=1', 'grid', 'Discover'],
      ['?activity=1', 'activity', 'Activity'],
      ['?create=1', 'create', 'Create'],
    ] as const) {
      window.history.replaceState({}, '', `/${search}`);
      const view = render(<App events={testTracker()} {...stores()} />);
      expect(await screen.findByTestId(testId, {}, { timeout: 5000 }), search).toBeDefined();
      expect(current(), search).toBe(name);
      expect(depth(), `${search}: the home is under it`).toBe(1);
      act(() => window.history.back());
      await screen.findByTestId('feed');
      expect(new URLSearchParams(window.location.search).has(search.slice(1, -2)), search).toBe(false);
      view.unmount();
    }
  });

  it('the arms land on their own tab with the same bar: swipe on the Feed, grid on Discover (whose Feed is ?feed=1, and its back lands on Discover)', async () => {
    const swipe = render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('feed');
    expect(current()).toBe('Feed');
    swipe.unmount();

    window.history.replaceState({}, '', '/?variant=grid');
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('grid');
    expect(current()).toBe('Discover');
    expect(screen.getByTestId('shell').dataset.arm).toBe('grid');
    act(() => tab('Feed').click());
    await screen.findByTestId('feed');
    expect(new URLSearchParams(window.location.search).get('feed')).toBe('1');
    act(() => window.history.back());
    await screen.findByTestId('grid');
    expect(current()).toBe('Discover');
  });

  it('from a game opened over Discover, another tab is shown at the tab level (the game’s entry goes), and Discover tapped again closes the game', async () => {
    window.history.replaceState({}, '', '/?discover=1');
    render(<App events={testTracker()} {...stores()} />);
    const grid = await screen.findByTestId('grid');
    act(() => (grid.querySelector('li[data-game="dune-dash"] [data-testid="tile"]') as HTMLElement).click());
    await screen.findByTestId('grid-player');
    expect(depth(), 'the opened game is one deeper').toBe(2);
    expect(bar().getAttribute('data-variant'), 'over the game card').toBe('overlay');
    act(() => tab('Discover').click());
    await waitFor(() => expect(screen.queryByTestId('grid-player')).toBeNull());
    expect(depth()).toBe(1);
    expect(current()).toBe('Discover');

    act(() => (grid.querySelector('li[data-game="dune-dash"] [data-testid="tile"]') as HTMLElement).click());
    await screen.findByTestId('grid-player');
    act(() => tab('Activity').click());
    await screen.findByTestId('activity');
    expect(screen.queryByTestId('grid-player')).toBeNull();
    expect(depth()).toBe(1);
    act(() => window.history.back());
    await screen.findByTestId('feed');
  });

  it('Settings over the profile keeps one small way back to it; the Profile tab tapped there goes to the profile too', async () => {
    window.history.replaceState({}, '', '/?profile=1');
    render(<App events={testTracker()} {...stores()} />);
    const pill = await screen.findByTestId('profile-settings');
    act(() => pill.click());
    await screen.findByTestId('settings');
    expect(current(), 'Settings is in the Profile tab').toBe('Profile');
    const back = screen.getByTestId('sub-back');
    expect(back.getAttribute('aria-label')).toBe('Back to your profile');
    expect(back.textContent, 'a round chevron, not a pill of words').toBe('');
    expect(depth()).toBe(2);
    act(() => tab('Profile').click());
    await screen.findByTestId('profile');
    expect(depth()).toBe(1);
  });

  it('no tab bar during onboarding or on the tool routes', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    const first = render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('welcome');
    expect(screen.queryByTestId('tab-bar')).toBeNull();
    first.unmount();
    window.history.replaceState({}, '', '/?results=1');
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('results');
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });
});
