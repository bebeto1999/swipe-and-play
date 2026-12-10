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

// v1.1 step 2 (`soctabs`; part 4a): the bottom tab bar in the app. One URL per tab, Home (the landing) under every
// other tab (one history entry above it, tabs replacing each other there), so the phone's back from any
// tab lands on Home; the current tab tapped again goes back to its root; moves logged as `nav`.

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
  vi.stubGlobal('fetch', answer(INDEX));
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('the tab bar in the app (v1.1 step 2; part 4a)', () => {
  it('five tabs, Home first, Create in the middle; each shows its screen one history entry above Home, the tabs replace each other there, and the phone’s back lands on Home', async () => {
    const events = testTracker();
    render(<App events={events} {...stores()} />);
    await screen.findByTestId('home');
    expect(within(bar()).getAllByRole('link').map((l) => l.getAttribute('data-tab'))).toEqual(['home', 'feed', 'create', 'activity', 'profile']);
    expect(current()).toBe('Home');
    expect(window.location.search, 'Home is the bare address').toBe('');
    const home = window.history.length;

    act(() => tab('Feed').click());
    expect(await screen.findByTestId('feed')).toBeDefined();
    expect(current()).toBe('Feed');
    expect(new URLSearchParams(window.location.search).get('feed')).toBe('1');
    expect(window.history.length, 'one entry above Home').toBe(home + 1);
    expect(depth()).toBe(1);

    act(() => tab('Activity').click());
    expect(await screen.findByTestId('activity')).toBeDefined();
    expect(current()).toBe('Activity');
    expect(new URLSearchParams(window.location.search).get('activity')).toBe('1');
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
    await screen.findByTestId('home');
    expect(current()).toBe('Home');
    expect(window.location.search).toBe('');
    expect(named(events.recent(), 'nav').map((e) => e.data)).toEqual([
      { tab: 'feed', from: 'home' },
      { tab: 'activity', from: 'feed' },
      { tab: 'create', from: 'activity' },
      { tab: 'profile', from: 'create' },
      { tab: 'home', from: 'profile' },
    ]);
    expect(named(events.recent(), 'nav').every((e) => e.game === undefined), 'app-level').toBe(true);
  });

  it('a game’s link is the Feed at that game, Home under it; Home from there is a step back, and the Feed comes back to its card', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    const events = testTracker();
    render(<App events={events} {...stores()} />);
    await screen.findByTestId('feed');
    expect(current()).toBe('Feed');
    expect(depth(), 'Home is under it').toBe(1);
    await waitFor(() => expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash'));
    const length = window.history.length;
    act(() => tab('Home').click());
    await screen.findByTestId('home');
    expect(depth()).toBe(0);
    expect(window.location.search, 'Home carries no game').toBe('');
    act(() => tab('Home').click());
    expect(screen.getByTestId('home')).toBeDefined();
    expect(window.history.length, 'nothing new on the stack').toBe(length);
    act(() => tab('Feed').click());
    await screen.findByTestId('feed');
    expect(new URLSearchParams(window.location.search).get('g'), 'the card the player left').toBe('dune-dash');
    await waitFor(() => expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash'));
    expect(named(events.recent(), 'nav').map((e) => e.data)).toEqual([
      { tab: 'home', from: 'feed' },
      { tab: 'feed', from: 'home' },
    ]);
  });

  it('deep links open their tab with Home put under it: ?feed=1, ?activity=1, ?create=1; the back lands on Home; an old ?discover=1 is Home', async () => {
    for (const [search, testId, name] of [
      ['?feed=1', 'feed', 'Feed'],
      ['?activity=1', 'activity', 'Activity'],
      ['?create=1', 'create', 'Create'],
    ] as const) {
      window.history.replaceState({}, '', `/${search}`);
      const view = render(<App events={testTracker()} {...stores()} />);
      expect(await screen.findByTestId(testId, {}, { timeout: 5000 }), search).toBeDefined();
      expect(current(), search).toBe(name);
      expect(depth(), `${search}: Home is under it`).toBe(1);
      act(() => window.history.back());
      await screen.findByTestId('home');
      expect(window.location.search, search).toBe('');
      view.unmount();
    }
    window.history.replaceState({}, '', '/?discover=1');
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('home');
    expect(current()).toBe('Home');
  });

  it('a post opens the full-screen Feed at its game, one entry above Home; the back returns to Home', async () => {
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('home');
    const post = (await screen.findAllByTestId('post'))[0]!;
    const game = post.getAttribute('data-game');
    act(() => within(post).getByTestId('post-media').click());
    // A single tap waits out the double tap's window.
    await screen.findByTestId('feed', {}, { timeout: 3000 });
    expect(current()).toBe('Feed');
    expect(depth()).toBe(1);
    expect(new URLSearchParams(window.location.search).get('g')).toBe(game);
    await waitFor(() => expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe(game));
    act(() => window.history.back());
    await screen.findByTestId('home');
    expect(current()).toBe('Home');
  });

  it('the dev hook’s Feed landing (the older specs): the bare address is the Feed, Home one entry above it', async () => {
    window.__sapLanding = 'feed';
    try {
      render(<App events={testTracker()} {...stores()} />);
      await screen.findByTestId('feed');
      expect(current()).toBe('Feed');
      act(() => tab('Home').click());
      await screen.findByTestId('home');
      expect(new URLSearchParams(window.location.search).get('home')).toBe('1');
      expect(depth()).toBe(1);
      act(() => window.history.back());
      await screen.findByTestId('feed');
    } finally {
      delete window.__sapLanding;
    }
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
