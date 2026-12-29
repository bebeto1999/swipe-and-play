import { language } from '@sap/shared/i18n';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_NAME, encodeChallenge } from '@sap/shared';
import { ACCOUNT_NOTE_MS, App } from './App';
import type { CatalogEntry, CatalogIndex } from './catalog/catalog';
import { catalogHash, orderFeed } from './feed/order';
import { FEED_SESSION_KEY } from './feed/session';
import { createHistoryStore } from './profile/history';
import { createChallengesStore } from './social/challenges';
import { createReactionsStore } from './social/reactions';
import { TEST_WHO, labels, named, testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';
import { SKIPPED_ANSWER, TASTE_KEY } from './taste/answer';
import { GAMES_ORIGIN } from './game/origin';
import { GUEST_KEY, createGuestStore } from './identity/guest';
import { ACCOUNT_NOTES, ACCOUNT_NOTE_KEY, createAccounts, type Accounts } from './identity/account';
import { createReportsStore } from './moderation/reports';
import { reportedNote } from './moderation/ReportSheet';
import { createSettingsStore } from './settings/prefs';
import { OFFLINE_TOAST, OFFLINE_TOLD_KEY } from './shell/offline';
import { createAds } from './ads/ads';
import { createPlaceholderProvider } from './ads/placeholder';
import { createAdPolicy } from './ads/policy';

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: ['timing', 'rhythm'], length: 'short', url: '/catalog/neon-metronome.json', build: '/builds/neon-metronome/' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' },
  ],
};
const sixth = (id: string, template: string): CatalogEntry => ({ id, template, title: id, creator: 'Studio SAP', tags: [], length: 'short', url: `/catalog/${id}.json`, build: `/builds/${id}/` });
/** Six games, two per template, in hand order: enough for the shuffle to show (step 17). */
const SIX: CatalogIndex = { games: [sixth('tap-1', 'tap-timing'), sixth('tap-2', 'tap-timing'), sixth('run-1', 'runner'), sixth('run-2', 'runner'), sixth('flick-1', 'flick'), sixth('flick-2', 'flick')] };
/** The feed's games in the order it deals them. */
const dealt = () => [...document.querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));

const answer = (index: CatalogIndex) => vi.fn(async () => new Response(JSON.stringify(index), { status: 200, headers: { 'content-type': 'application/json' } }));

beforeEach(() => {
  // A returning visitor: the welcome (step 15, welcome/Welcome.test.tsx) is behind them, `/` opens on the feed.
  window.localStorage.setItem(WELCOME_KEY, '1');
  // v1.1 step 5: and the mood question answered long ago (skipped), so no mood card in the feed (as the
  // e2e's `skipTaste`); the mood card's own tests below remove it.
  window.localStorage.setItem(TASTE_KEY, JSON.stringify(SKIPPED_ANSWER));
  // The catalog's hand order (step 17's dev hook, as the e2e's `handOrder`): these tests name the first card.
  window.__sapFeedOrder = 'hand';
  // The swipe arm (step 18's dev hook, as the e2e's `swipeArm`): these tests expect the feed after the welcome.
  window.__sapLanding = 'feed';
  vi.stubGlobal('fetch', answer(INDEX));
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapFeedSeed;
  delete window.__sapLanding;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('App shell', () => {
  it('renders the feed with no top bar (v1.1 step 1) and the tab bar over its foot (v1.1 step 2): the catalog as cards, the first one active', async () => {
    render(<App />);
    const shell = screen.getByTestId('shell');
    expect(shell.className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--feed', 'app--immersive']));
    expect(within(shell).queryByRole('banner'), 'no top bar on the feed').toBeNull();
    expect(within(shell).getByRole('heading', { level: 1, name: APP_NAME }).classList.contains('visually-hidden'), 'the page keeps its h1').toBe(true);
    expect(shell.className.split(' ')).toContain('app--tabs');
    const bar = within(shell).getByRole('navigation', { name: 'Main' });
    expect(bar.getAttribute('data-variant'), 'translucent over the feed').toBe('overlay');
    expect(within(bar).getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
    expect(within(bar).getByRole('link', { name: 'Feed' }).getAttribute('aria-current')).toBe('page');
    expect(bar.hasAttribute('data-hidden')).toBe(false);
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(within(shell).queryByTestId('overlay-icons'), 'step 1’s icons went into the tab bar').toBeNull();
    const stage = within(shell).getByRole('main');
    expect(stage.contains(bar), 'the bar is the shell’s, outside the stage').toBe(false);
    expect(stage.classList.contains('stage--feed')).toBe(true);
    const feed = await within(stage).findByRole('list', { name: 'Games' });
    expect(feed.querySelectorAll(':scope > li')).toHaveLength(3); // two games and the closing card
    const cards = screen.getAllByTestId('game-card');
    expect(cards).toHaveLength(2);
    const active = document.querySelectorAll('[data-testid="game-card"][data-active="true"]');
    expect(active).toHaveLength(1);
    const card = active[0] as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(document.querySelectorAll('iframe[sandbox]'), 'the active frame alone: the next card’s game waits until this one came (2026-12-28)').toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="game-host"][data-held="true"]')).toHaveLength(0);
    // The URL is written by an effect after the list renders: wait for it (a loaded machine runs it late).
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('g')).toBe('neon-metronome'));
  });

  it('sets the Play pill as the one pink fill of the screen (design.md: Sticker): the other cards are inert, off-screen', async () => {
    render(<App />);
    await screen.findByTestId('feed');
    expect(document.querySelectorAll('[data-active="true"] .btn--primary, .fill')).toHaveLength(1);
    for (const pill of document.querySelectorAll('.btn--primary')) {
      const item = pill.closest('li');
      if (item?.getAttribute('data-active') !== 'true') expect(item?.hasAttribute('inert')).toBe(true);
    }
    expect(document.querySelector('.tagline')).toBeNull();
  });

  it('does not claim offline readiness before the service worker reports it', async () => {
    render(<App />);
    await screen.findByTestId('feed');
    expect(screen.queryByText(/offline/i)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says so when the catalog cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('No connection. Check your internet and try again.');
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('keeps the game host demo on a scrolling stage for /?host=<id>', async () => {
    window.history.replaceState({}, '', '/?host=dune-dash');
    render(<App />);
    expect(screen.getByTestId('shell').classList.contains('app--feed')).toBe(false);
    expect(screen.getByRole('main').classList.contains('stage--feed')).toBe(false);
    expect(await screen.findByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    expect(screen.queryByTestId('game-card')).toBeNull();
    expect(document.querySelector('iframe[sandbox]')).not.toBeNull();
  });

  it('keeps /?debug=1 in the URL beside the game id; the card’s game is its build page, without it', async () => {
    // The merge's step 9: debug=1 went to the old engine's play page; a build page takes no parameters of ours.
    window.history.replaceState({}, '', '/?debug=1');
    render(<App />);
    await screen.findByTestId('feed');
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`${GAMES_ORIGIN}/builds/neon-metronome/`);
    await waitFor(() => expect(window.location.search).toBe('?debug=1&g=neon-metronome'));
  });

  it('tracks app-open as the first event, before the first card’s impression; the next app open is a return (step 16)', async () => {
    const events = testTracker();
    const first = render(<App events={events} />);
    await screen.findByTestId('feed');
    // Part 4a: the swipe-versus-grid test ended: no `variant`, no arm on app-open.
    await waitFor(() => expect(labels(events.recent()).slice(0, 3)).toEqual(['app-open', 'feed-order', 'impression:neon-metronome']));
    expect(events.recent()[0]).toMatchObject({ who: TEST_WHO, data: { visit: 'first', flow: 'taste-card' } });
    expect(events.recent()[0]?.data).not.toHaveProperty('arm');
    expect(named(events.recent(), 'variant')).toEqual([]);
    expect(events.recent()[1]).toMatchObject({ data: { algo: 'hand', mode: 'non-personalized' } });
    expect(events.recent()[2]).toMatchObject({ template: 'tap-timing', data: { position: 0 } });
    first.unmount();

    const reopened = testTracker();
    render(<App events={reopened} />);
    await screen.findByTestId('feed');
    expect(reopened.recent()[0]).toMatchObject({ name: 'app-open', data: { visit: 'return', daysSince: 0 } });
    expect(named(reopened.recent(), 'app-open')).toHaveLength(1);
  });

  it('opens the dev events page on /?events=1 (dev builds): no welcome, no feed, no app-open', async () => {
    window.history.replaceState({}, '', '/?events=1');
    const events = testTracker();
    events.track('replay', {}, { game: 'neon-metronome' });
    render(<App events={events} />);
    expect(await screen.findByTestId('events-page')).toBeDefined();
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(screen.getByTestId('shell').classList.contains('app--feed')).toBe(false);
    expect((await screen.findAllByTestId('event-row')).map((row) => row.dataset.name)).toEqual(['replay']);
    expect(named(events.recent(), 'app-open')).toHaveLength(0);
  });

  it('the host demo is a dev route too: no app-open', async () => {
    window.history.replaceState({}, '', '/?host=dune-dash');
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByRole('heading', { level: 2, name: 'Dune Dash' });
    expect(events.recent()).toEqual([]);
  });

  it('deals the session’s shuffle (step 17): the plan’s order, logged once as feed-order before the first impression', async () => {
    delete window.__sapFeedOrder;
    window.__sapFeedSeed = 7;
    vi.stubGlobal('fetch', answer(SIX));
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByTestId('feed');
    const expected = orderFeed(SIX.games, { seed: 7, isNewPlayer: true }).map((g) => g.id);
    expect(expected, 'the seed changes the hand order').not.toEqual(SIX.games.map((g) => g.id));
    expect(dealt()).toEqual(expected);
    await waitFor(() => expect(labels(events.recent()).slice(0, 3)).toEqual(['app-open', 'feed-order', `impression:${expected[0]}`]));
    expect(named(events.recent(), 'feed-order')[0]?.data).toEqual({ algo: 'shuffle-v1', mode: 'personalized', seed: 7, catalog: catalogHash(SIX.games), opening: 'variety' });
    expect(new Set(SIX.games.filter((g) => expected.slice(0, 3).includes(g.id)).map((g) => g.template)).size, 'three templates first').toBe(3);
    expect(JSON.parse(window.sessionStorage.getItem(FEED_SESSION_KEY) ?? '{}')).toMatchObject({ seed: 7 });
  });

  it('keeps the tab session’s order on the next app open, and a deep link’s game comes first with the rest in that order', async () => {
    delete window.__sapFeedOrder;
    vi.stubGlobal('fetch', answer(SIX));
    const first = render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    const order = dealt();
    first.unmount();
    window.history.replaceState({}, '', '/');
    const again = render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    expect(dealt(), 'the same seed from sessionStorage').toEqual(order);
    again.unmount();

    const last = order[order.length - 1] ?? '';
    window.history.replaceState({}, '', `/?g=${last}`);
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByTestId('feed');
    expect(dealt()).toEqual([last, ...order.filter((id) => id !== last)]);
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe(last);
    await waitFor(() => expect(named(events.recent(), 'feed-order')[0]?.data).toMatchObject({ linked: true }));
  });

  it('opens on the game /?g=<id> names', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    render(<App />);
    await screen.findByTestId('feed');
    const active = document.querySelector('[data-testid="game-card"][data-active="true"]') as HTMLElement;
    expect(within(active).getByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`${GAMES_ORIGIN}/builds/dune-dash/`);
  });
});

describe('Saved and shared links in the app (step 29)', () => {
  const memoryReactions = () => createReactionsStore({ storage: null, owner: () => 'guest-under-test' });

  it('2026-12-09: Saved is a tab of the profile’s grid (Games, Liked, Saved): the tab bar’s Profile opens the profile (one history entry above the feed), the Saved tab swaps in place, See all saved swaps the Saved screen in place (its way back the profile), and the phone’s back returns to the same card', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    const reactions = memoryReactions();
    reactions.set('save', 'neon-metronome', true);
    const events = testTracker();
    render(<App events={events} reactions={reactions} />);
    await screen.findByTestId('feed');
    const bar = screen.getByRole('navigation', { name: 'Main' });
    const profileTab = within(bar).getByRole('link', { name: 'Profile' });
    expect(new URL(profileTab.getAttribute('href') ?? '', window.location.href).searchParams.get('profile'), 'a real link (a new tab opens the tab)').toBe('1');
    const before = window.history.length;
    act(() => profileTab.click());
    const profile = await screen.findByTestId('profile');
    expect(window.history.length, 'one entry above the home').toBe(before + 1);
    const tabs = within(profile).getByRole('tablist', { name: 'Your games' });
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Games', 'Liked', 'Saved']);
    expect(within(tabs).getByRole('tab', { name: 'Games' }).getAttribute('aria-selected')).toBe('true');
    act(() => within(tabs).getByRole('tab', { name: 'Saved' }).click());
    expect(within(tabs).getByRole('tab', { name: 'Saved' }).getAttribute('aria-selected')).toBe('true');
    expect(window.history.length, 'a grid tab never pushes').toBe(before + 1);
    expect(within(screen.getByTestId('profile-grid')).getAllByTestId('profile-tile').map((t) => t.closest('li')?.dataset.game)).toEqual(['neon-metronome']);
    act(() => screen.getByTestId('profile-saved-all').click());
    expect(await screen.findByTestId('saved')).toBeDefined();
    expect(window.history.length, 'the Saved screen replaces, never pushes').toBe(before + 1);
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(document.querySelector('iframe'), 'no game runs behind the list').toBeNull();
    expect(screen.getByTestId('shell').className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--saved', 'app--tabs']));
    expect(screen.getByTestId('shell').classList.contains('app--immersive'), 'the list has its bar').toBe(false);
    expect(screen.getByRole('main').classList.contains('stage--saved')).toBe(true);
    expect(within(screen.getByRole('banner')).getAllByRole('link').map((l) => l.textContent)).toEqual([APP_NAME]);
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Back to your profile' }), 'a small round way back').toBeDefined();
    expect(new URLSearchParams(window.location.search).get('saved')).toBe('1');
    expect(new URLSearchParams(window.location.search).get('g'), 'the home’s card stays in the URL').toBe('dune-dash');
    expect(within(screen.getByTestId('saved')).getAllByTestId('tile').map((t) => t.closest('li')?.dataset.game)).toEqual(['neon-metronome']);
    act(() => screen.getByRole('button', { name: 'Back to your profile' }).click());
    await screen.findByTestId('profile');
    expect(screen.queryByTestId('saved')).toBeNull();
    expect(window.history.length, 'the way back replaces too').toBe(before + 1);
    act(() => within(screen.getByRole('tablist', { name: 'Your games' })).getByRole('tab', { name: 'Saved' }).click());
    act(() => screen.getByTestId('profile-saved-all').click());
    await screen.findByTestId('saved');
    act(() => window.history.back());
    await screen.findByTestId('feed');
    expect(screen.queryByTestId('saved')).toBeNull();
    expect(window.location.search).toBe('?g=dune-dash');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    expect(named(events.recent(), 'nav').map((e) => e.data), 'two moves, the Saved screen none').toEqual([
      { tab: 'profile', from: 'feed' },
      { tab: 'feed', from: 'profile' },
    ]);
  });

  it('/?saved=1 opens the screen even before the welcome was answered, with the home put under it: the phone’s back lands on the feed, not out of the app', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    window.history.replaceState({}, '', '/?saved=1');
    render(<App events={testTracker()} reactions={memoryReactions()} />);
    expect(await screen.findByTestId('saved-empty')).toBeDefined();
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect((window.history.state as { sapDepth?: number } | null)?.sapDepth, 'the home under the deep link').toBe(1);
    expect(window.location.search).toBe('?saved=1');
    act(() => window.history.back());
    await screen.findByTestId('feed');
    expect(new URLSearchParams(window.location.search).has('saved')).toBe(false);
  });

  it('part 4a: with Home the landing (every player’s), the phone’s back from Saved lands on Home', async () => {
    delete window.__sapLanding;
    window.history.replaceState({}, '', '/?saved=1');
    render(<App events={testTracker()} reactions={memoryReactions()} />);
    await screen.findByTestId('saved');
    act(() => window.history.back());
    expect(await screen.findByTestId('home')).toBeDefined();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
  });

  it('dev builds: ?saved=1&seed=<id> saves that game first (the design lint’s list)', async () => {
    window.history.replaceState({}, '', '/?saved=1&seed=dune-dash');
    const reactions = memoryReactions();
    render(<App events={testTracker()} reactions={reactions} />);
    await screen.findByTestId('saved');
    expect(reactions.has('save', 'dune-dash')).toBe(true);
    expect(within(screen.getByTestId('saved')).getAllByTestId('tile')).toHaveLength(1);
  });

  it('a shared link (/?g=<id>&s=share) opens that game first, skips the welcome, logs app-open from a share and drops the mark', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    window.history.replaceState({}, '', '/?g=dune-dash&s=share');
    const events = testTracker();
    render(<App events={events} reactions={memoryReactions()} />);
    await screen.findByTestId('feed');
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    expect(named(events.recent(), 'app-open')[0]?.data).toEqual({ visit: 'first', from: 'share', flow: 'taste-card' });
    expect(new URLSearchParams(window.location.search).has('s')).toBe(false);
    expect(new URLSearchParams(window.location.search).get('g')).toBe('dune-dash');
  });

  it('a link from an app in French changes nothing of this one’s language, and its mark leaves the address (2026-12-29)', async () => {
    for (const address of ['/?g=dune-dash&s=share&l=fr', '/?g=dune-dash&l=fr']) {
      window.history.replaceState({}, '', address);
      const { unmount } = render(<App events={testTracker()} reactions={memoryReactions()} />);
      await screen.findByTestId('feed');
      const query = new URLSearchParams(window.location.search);
      expect([query.get('g'), query.has('l'), query.has('s')], address).toEqual(['dune-dash', false, false]);
      expect([language(), document.documentElement.lang === 'fr'], address).toEqual(['en', false]);
      unmount();
    }
  });

  it('a plain open says nothing about where it came from', async () => {
    const events = testTracker();
    render(<App events={events} reactions={memoryReactions()} />);
    await screen.findByTestId('feed');
    expect(named(events.recent(), 'app-open')[0]?.data).not.toHaveProperty('from');
  });
});

describe('the profile in the app (step 30)', () => {
  const memoryReactions = () => createReactionsStore({ storage: null, owner: () => 'guest-under-test' });
  const memoryHistory = () => createHistoryStore({ storage: null, owner: () => 'guest-under-test' });

  it('v1.1 step 2: the Profile tab is the profile (its history), Saved beside it as a sub-tab and Settings an entry; no Back pill and no Create pill (the + Create tab is)', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    const history = memoryHistory();
    history.started('neon-metronome');
    history.ended('neon-metronome', { seconds: 12, score: 30, held: false });
    render(<App events={testTracker()} reactions={memoryReactions()} history={history} />);
    await screen.findByTestId('feed');
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    act(() => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' }).click());
    const profile = await screen.findByTestId('profile');
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(document.querySelector('iframe'), 'no game runs behind the profile').toBeNull();
    expect(screen.getByTestId('shell').className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--profile']));
    expect(screen.getByRole('main').classList.contains('stage--profile')).toBe(true);
    expect(screen.getByRole('navigation', { name: 'Main' }).getAttribute('data-variant'), 'solid on a screen that is not a game').toBe('solid');
    expect(new URLSearchParams(window.location.search).get('profile')).toBe('1');
    expect(new URLSearchParams(window.location.search).get('g')).toBe('dune-dash');
    expect(within(profile).getAllByTestId('history-row').map((r) => r.closest('li')?.dataset.game)).toEqual(['neon-metronome']);
    expect(within(profile).getByRole('tablist', { name: 'Your games' })).toBeDefined();
    expect(screen.getByTestId('profile-settings').getAttribute('href')).toBe('/?settings=1');
    expect(screen.queryByTestId('profile-create'), 'Create is a tab now').toBeNull();
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
    act(() => window.history.back());
    await screen.findByTestId('feed');
    expect(window.location.search).toBe('?g=dune-dash');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
  });

  it('the profile’s Sign in opens the sheet over it', async () => {
    window.history.replaceState({}, '', '/?profile=1');
    render(<App events={testTracker()} reactions={memoryReactions()} history={memoryHistory()} />);
    const profile = await screen.findByTestId('profile');
    act(() => within(profile).getByRole('button', { name: 'Sign in' }).click());
    expect(screen.getByTestId('sign-in-sheet')).toBeDefined();
  });

  it('/?profile=1 opens it even before the welcome was answered; the phone’s back lands on the feed', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    window.history.replaceState({}, '', '/?profile=1');
    render(<App events={testTracker()} reactions={memoryReactions()} history={memoryHistory()} />);
    expect(await screen.findByTestId('profile-empty')).toBeDefined();
    expect(screen.queryByTestId('welcome')).toBeNull();
    act(() => window.history.back());
    await screen.findByTestId('feed');
    expect(new URLSearchParams(window.location.search).has('profile')).toBe(false);
  });

  it('dev builds: ?profile=1&seed=<id> records a run of that game with a best, once (the design lint’s profile)', async () => {
    window.history.replaceState({}, '', '/?profile=1&seed=dune-dash');
    const history = memoryHistory();
    const first = render(<App events={testTracker()} reactions={memoryReactions()} history={history} />);
    await screen.findByTestId('profile-bests');
    expect(history.get('dune-dash')).toMatchObject({ plays: 1, best: { score: 120, held: true } });
    first.unmount();
    render(<App events={testTracker()} reactions={memoryReactions()} history={history} />);
    await screen.findByTestId('profile-bests');
    expect(history.get('dune-dash')?.plays).toBe(1);
  });
});

describe('friend challenges in the app (step 31)', () => {
  const memoryReactions = () => createReactionsStore({ storage: null, owner: () => 'guest-under-test' });
  const memoryChallenges = () => createChallengesStore({ storage: null, owner: () => 'guest-under-test' });
  const DARE = { game: 'dune-dash', target: 1240, id: 'Ab3_x-', issuedAt: 1_763_500_000_000 };
  const link = (token: string, game = 'dune-dash') => `/?g=${game}&c=${token}&s=challenge`;
  const activeCard = () => document.querySelector('[data-testid="game-card"][data-active="true"]') as HTMLElement;

  it('a challenge link opens its game first as a guest (no welcome) with the target on the card; app-open says challenge, opened is logged once, the link’s marks leave the bar', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    window.history.replaceState({}, '', link(encodeChallenge(DARE)));
    const events = testTracker();
    const challenges = memoryChallenges();
    const first = render(<App events={events} reactions={memoryReactions()} challenges={challenges} />);
    await screen.findByTestId('feed');
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    expect(within(activeCard()).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    expect(document.querySelectorAll('[data-testid="challenge-target"]'), 'only its own game’s card').toHaveLength(1);
    expect(named(events.recent(), 'app-open')[0]?.data).toEqual({ visit: 'first', from: 'challenge', flow: 'taste-card' });
    expect(named(events.recent(), 'challenge').map((e) => [e.game, e.data])).toEqual([['dune-dash', { act: 'opened', target: 1240 }]]);
    expect(labels(events.recent()).slice(0, 2), 'right after app-open').toEqual(['app-open', 'challenge:dune-dash']);
    expect(challenges.get('received', DARE.id)).toMatchObject({ game: 'dune-dash', target: 1240, tries: 0 });
    const query = new URLSearchParams(window.location.search);
    expect(query.has('c') || query.has('s')).toBe(false);
    expect(query.get('g')).toBe('dune-dash');
    first.unmount();

    // The same link again (a second tap on it): the target shows, but this device had opened it already.
    window.history.replaceState({}, '', link(encodeChallenge(DARE)));
    const again = testTracker();
    render(<App events={again} reactions={memoryReactions()} challenges={challenges} />);
    await screen.findByTestId('feed');
    expect(within(activeCard()).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    expect(named(again.recent(), 'challenge')).toEqual([]);
  });

  it('a tampered link opens the game all the same, without a target, logs challenge invalid (app-level) and drops the token', async () => {
    const edited = encodeChallenge(DARE).replace('.1240.', '.99999.');
    window.history.replaceState({}, '', link(edited));
    const events = testTracker();
    const challenges = memoryChallenges();
    render(<App events={events} reactions={memoryReactions()} challenges={challenges} />);
    await screen.findByTestId('feed');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    expect(document.querySelector('[data-testid="challenge-target"]')).toBeNull();
    const logged = named(events.recent(), 'challenge');
    expect(logged.map((e) => e.data)).toEqual([{ act: 'invalid' }]);
    expect(logged[0]?.game).toBeUndefined();
    expect(named(events.recent(), 'app-open')[0]?.data).toMatchObject({ from: 'challenge' });
    expect(challenges.list()).toEqual([]);
    expect(new URLSearchParams(window.location.search).has('c')).toBe(false);
  });

  it('a token pasted onto another game’s link is ignored the same way', async () => {
    window.history.replaceState({}, '', link(encodeChallenge(DARE), 'neon-metronome'));
    const events = testTracker();
    render(<App events={events} reactions={memoryReactions()} challenges={memoryChallenges()} />);
    await screen.findByTestId('feed');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('neon-metronome');
    expect(document.querySelector('[data-testid="challenge-target"]')).toBeNull();
    expect(named(events.recent(), 'challenge').map((e) => e.data)).toEqual([{ act: 'invalid' }]);
  });

  it('part 4a: with Home the landing, a challenge link is still the Feed at its game, the target on the card, Home under it', async () => {
    delete window.__sapLanding;
    window.history.replaceState({}, '', link(encodeChallenge(DARE)));
    render(<App events={testTracker()} reactions={memoryReactions()} challenges={memoryChallenges()} />);
    await screen.findByTestId('feed');
    await waitFor(() => expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash'));
    expect(within(activeCard()).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    expect((window.history.state as { sapDepth?: number } | null)?.sapDepth, 'Home under the link').toBe(1);
    act(() => window.history.back());
    expect(await screen.findByTestId('home')).toBeDefined();
  });

  it('dev builds: ?g=<id>&c=seed stands for a challenge of 1,240 on that game (the design lint’s card), and the profile seed lists two challenges', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash&c=seed');
    const first = render(<App events={testTracker()} reactions={memoryReactions()} challenges={memoryChallenges()} />);
    await screen.findByTestId('feed');
    expect(within(activeCard()).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    first.unmount();

    window.history.replaceState({}, '', '/?profile=1&seed=dune-dash');
    const challenges = memoryChallenges();
    render(<App events={testTracker()} reactions={memoryReactions()} history={createHistoryStore({ storage: null, owner: () => 'guest-under-test' })} challenges={challenges} />);
    const list = await screen.findByTestId('profile-challenges');
    expect(within(list).getAllByTestId('challenge-row')).toHaveLength(2);
    expect(challenges.list().map((r) => r.kind).sort()).toEqual(['received', 'sent']);
  });
});

describe('Home, the landing (part 4a; step 18’s swipe-versus-grid test ended)', () => {
  it('every player lands on Home: the bare address, the wordmark row, Home shown in the bar, no game frame, no variant event and no arm (an old ?variant= is ignored)', async () => {
    delete window.__sapLanding;
    window.history.replaceState({}, '', '/?variant=grid');
    const events = testTracker();
    render(<App events={events} />);
    const home = await screen.findByTestId('home');
    const shell = screen.getByTestId('shell');
    expect(shell.className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--home']));
    expect(shell.className.split(' ')).not.toContain('app--immersive');
    expect(shell.dataset.arm).toBeUndefined();
    expect(screen.getByRole('main').classList.contains('stage--home')).toBe(true);
    expect(screen.queryByTestId('feed')).toBeNull();
    expect((await within(home).findAllByTestId('post')).length).toBeGreaterThan(0);
    expect(document.querySelector('iframe'), 'posts are pictures: no game runs on Home').toBeNull();
    expect(within(screen.getByRole('banner')).getAllByRole('link').map((l) => l.textContent)).toEqual([APP_NAME]);
    const bar = screen.getByRole('navigation', { name: 'Main' });
    expect(within(bar).getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
    expect(within(bar).getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    expect(new URL(within(bar).getByRole('link', { name: 'Feed' }).getAttribute('href') ?? '', window.location.href).searchParams.get('feed')).toBe('1');
    await waitFor(() => expect(named(events.recent(), 'app-open')).toHaveLength(1));
    expect(named(events.recent(), 'app-open')[0]?.data).toEqual({ visit: 'first', flow: 'taste-card' });
    expect(named(events.recent(), 'variant')).toEqual([]);
    expect(named(events.recent(), 'impression'), 'Home logs no impressions').toEqual([]);
  });

  it('/?results=1 opens the results page (every build): no welcome, no home, no app-open', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    window.history.replaceState({}, '', '/?results=1');
    const events = testTracker();
    render(<App events={events} />);
    expect(await screen.findByTestId('results')).toBeDefined();
    expect(await screen.findByTestId('results-device')).toBeDefined();
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(screen.queryByTestId('home')).toBeNull();
    expect(events.recent()).toEqual([]);
  });
});

describe('moderation and minors in the app (step 32)', () => {
  const memoryReactions = () => createReactionsStore({ storage: null, owner: () => 'guest-under-test' });
  const memoryReports = () => createReportsStore({ storage: null, owner: () => 'guest-under-test' });
  const activeCard = () => document.querySelector('[data-testid="game-card"][data-active="true"]') as HTMLElement;
  const reportFrom = (card: HTMLElement, reason: string, note = '') => {
    // v2.0 step 24: Report waits under the rail's More (two taps).
    act(() => within(within(card).getByRole('list', { name: 'Actions' })).getByRole('button', { name: 'More' }).click());
    act(() => within(within(card).getByRole('list', { name: 'Actions' })).getByRole('button', { name: 'Report' }).click());
    const sheet = screen.getByRole('dialog', { name: 'Report this game' });
    // Afterglow: the reasons are a radio group of chips (a select before).
    act(() => within(within(sheet).getByRole('radiogroup', { name: 'What’s wrong?' })).getAllByRole<HTMLInputElement>('radio').find((r) => r.value === reason)!.click());

    if (note) fireEvent.change(within(sheet).getByLabelText('Anything else? (optional)'), { target: { value: note } });
    act(() => within(sheet).getByRole('button', { name: 'Report and hide' }).click());
  };
  /** Speaks for the game in `card`'s frame; what the host sends it lands in `posted`. */
  const gameIn = (card: HTMLElement) => {
    const win = (card.querySelector('iframe') as HTMLIFrameElement).contentWindow as Window;
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
    const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    return { say, posted };
  };

  afterEach(() => {
    globalThis.__sapTestOfflineReady = undefined;
  });

  it('Report on the card opens the sheet over an inert app; Report and hide hides the game at once, the next card takes its place, report carries the reason only and the note waits in the queue', async () => {
    const events = testTracker();
    const reports = memoryReports();
    render(<App events={events} reactions={memoryReactions()} reports={reports} />);
    await screen.findByTestId('feed');
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('neon-metronome');
    act(() => within(activeCard()).getByRole('button', { name: 'More' }).click());
    act(() => within(activeCard()).getByRole('button', { name: 'Report' }).click());
    expect(screen.getByRole('dialog', { name: 'Report this game' })).toBeDefined();
    expect(document.querySelector('header.topbar'), 'no top bar on the feed (v1.1 step 1)').toBeNull();
    expect(document.querySelector('main')?.hasAttribute('inert'), 'the stage and its overlay icons').toBe(true);
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reports.hidden(), 'a cancel hides nothing').toEqual([]);

    reportFrom(activeCard(), 'scary', 'too scary for me');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('li[data-game="neon-metronome"]')).toBeNull();
    expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe('dune-dash');
    const logged = named(events.recent(), 'report');
    expect(logged.map((e) => [e.game, e.template, e.data])).toEqual([['neon-metronome', 'tap-timing', { reason: 'scary' }]]);
    expect(JSON.stringify(events.recent()), 'the note is never in an event').not.toContain('too scary');
    expect(reports.queue()).toMatchObject([{ game: 'neon-metronome', reason: 'scary', note: 'too scary for me' }]);
    expect(screen.getByTestId('report-note').textContent).toBe(reportedNote('Neon Metronome'));
    await waitFor(() => expect(document.activeElement?.closest('li')?.getAttribute('data-game'), 'focus on the next card’s Play').toBe('dune-dash'));
  });

  it('part 4a: Report under a post’s ⋯ opens the same sheet; Report and hide drops the post from Home at once', async () => {
    delete window.__sapLanding;
    const reports = memoryReports();
    const events = testTracker();
    render(<App events={events} reactions={memoryReactions()} reports={reports} />);
    const home = await screen.findByTestId('home');
    const post = (await within(home).findAllByTestId('post')).find((p) => p.dataset.game === 'dune-dash')!;
    act(() => within(post).getByTestId('post-more').click());
    act(() => within(post).getByTestId('post-report').click());
    const sheet = screen.getByRole('dialog', { name: 'Report this game' });
    act(() => within(within(sheet).getByRole('radiogroup', { name: 'What’s wrong?' })).getAllByRole<HTMLInputElement>('radio').find((r) => r.value === 'broken')!.click());
    act(() => within(sheet).getByRole('button', { name: 'Report and hide' }).click());
    await waitFor(() => expect(home.querySelector('[data-testid="post"][data-game="dune-dash"]')).toBeNull());
    expect(reports.isHidden('dune-dash')).toBe(true);
    expect(named(events.recent(), 'report').map((e) => [e.game, e.data])).toEqual([['dune-dash', { reason: 'broken' }]]);
  });

  it('v1.1 step 1: Offline ready is a one-time note, remembered on the device (the next app open says nothing); no tag anywhere', async () => {
    globalThis.__sapTestOfflineReady = true;
    const first = render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    await screen.findByTestId('feed');
    expect((await screen.findByTestId('offline-toast')).textContent).toBe(OFFLINE_TOAST);
    expect(window.localStorage.getItem(OFFLINE_TOLD_KEY)).toBe('1');
    expect(screen.queryByTestId('offline-tag'), 'the step 32 tag is gone').toBeNull();
    act(() => screen.getByRole('button', { name: 'Dismiss' }).click());
    expect(screen.queryByTestId('offline-toast')).toBeNull();
    first.unmount();
    // The next app open.
    window.history.replaceState({}, '', '/');
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    await screen.findByTestId('feed');
    await act(async () => {});
    expect(screen.queryByTestId('offline-toast'), 'once per install').toBeNull();
  });

  it('v1.1 step 2: in play the tab bar fades (inert) and a game that starts takes the offline note away; the bar comes back with the result sticker', async () => {
    globalThis.__sapTestOfflineReady = true;
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    await screen.findByTestId('feed');
    expect(await screen.findByTestId('offline-toast')).toBeDefined();
    // The feed rendered after the catalog's async load: flush that commit's effects (the host's bridge
    // listener) before the game speaks, or a busy run drops `sap:ready` (step 42 saw it under load).
    await act(async () => {});
    const { say } = gameIn(activeCard());
    say({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(activeCard()).getByRole('button', { name: 'Play' }).click());
    expect(activeCard().getAttribute('data-phase')).toBe('playing');
    const overlay = screen.getByTestId('tab-bar');
    expect(overlay.getAttribute('data-hidden'), 'faded with the chrome').toBe('true');
    expect(overlay.hasAttribute('inert'), 'the game gets every touch').toBe(true);
    expect(screen.queryByTestId('offline-toast'), 'never during play').toBeNull();
    say({ type: 'sap:over', score: 2, seconds: 3 });
    expect(activeCard().getAttribute('data-phase')).toBe('over');
    expect(overlay.hasAttribute('data-hidden'), 'back with the result sticker').toBe(false);
    expect(overlay.hasAttribute('inert')).toBe(false);
    expect(screen.queryByTestId('offline-toast'), 'said once: a run does not bring it back').toBeNull();
  });

  it('v1.1 step 1: Settings says whether the app works offline', async () => {
    globalThis.__sapTestOfflineReady = true;
    window.history.replaceState({}, '', '/?settings=1');
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} settings={createSettingsStore({ storage: null })} />);
    expect((await screen.findByTestId('offline-status')).textContent).toBe('Opens offline: ready');
    expect(screen.getByRole('banner'), 'Settings keeps its top bar').toBeDefined();
  });

  it('part 4a: Home keeps the wordmark row and a solid tab bar; a post’s game opens in the full-screen Feed (no top bar, the bar over the card), and the back brings Home again where it was', async () => {
    delete window.__sapLanding;
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    const home = await screen.findByTestId('home');
    expect(screen.getByRole('banner'), 'Home keeps the bar').toBeDefined();
    expect(screen.getByTestId('tab-bar').getAttribute('data-variant')).toBe('solid');
    const posts = await within(home).findAllByTestId('post');
    const second = posts[1]!;
    act(() => within(second).getByTestId('post-media').click());
    await screen.findByTestId('feed', {}, { timeout: 3000 });
    expect(screen.queryByRole('banner'), 'no bar over the game').toBeNull();
    expect(screen.getByTestId('shell').classList.contains('app--immersive')).toBe(true);
    expect(screen.getByTestId('tab-bar').getAttribute('data-variant'), 'translucent over the card').toBe('overlay');
    await waitFor(() => expect(document.querySelector('li[data-active="true"]')?.getAttribute('data-game')).toBe(second.dataset.game));
    act(() => window.history.back());
    const again = await screen.findByTestId('home');
    expect(screen.getByRole('banner')).toBeDefined();
    expect(within(again).getAllByTestId('post').map((p) => p.dataset.game), 'the same posts, kept').toEqual(posts.map((p) => p.dataset.game));
  });

  it('the profile’s Settings pill opens Settings over it (a history entry); Back returns to the profile', async () => {
    window.history.replaceState({}, '', '/?profile=1');
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} settings={createSettingsStore({ storage: null })} history={createHistoryStore({ storage: null, owner: () => 'guest-under-test' })} />);
    const pill = await screen.findByTestId('profile-settings');
    expect(pill.getAttribute('href')).toBe('/?settings=1');
    act(() => pill.click());
    expect(await screen.findByTestId('settings')).toBeDefined();
    expect(screen.getByTestId('shell').className.split(' ')).toContain('app--settings');
    expect(new URLSearchParams(window.location.search).get('settings')).toBe('1');
    expect(within(screen.getByRole('banner')).queryByText('Settings'), 'not in the top bar').toBeNull();
    act(() => screen.getByRole('button', { name: 'Back to your profile' }).click());
    await waitFor(() => expect(screen.queryByTestId('profile')).not.toBeNull());
  });

  it('settings in force: Reduce motion puts the class on the root, Personalized feed off deals the non-personalized order, Sound off reaches the games', async () => {
    delete window.__sapFeedOrder;
    window.__sapFeedSeed = 7;
    vi.stubGlobal('fetch', answer(SIX));
    const settings = createSettingsStore({ storage: null });
    settings.set('personalized', false);
    settings.set('reduceMotion', true);
    settings.set('sound', false);
    const events = testTracker();
    render(<App events={events} reactions={memoryReactions()} reports={memoryReports()} settings={settings} />);
    await screen.findByTestId('feed');
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(true);
    await waitFor(() => expect(named(events.recent(), 'feed-order')[0]?.data).toEqual({ algo: 'shuffle-v1', mode: 'non-personalized', seed: 7, catalog: catalogHash(SIX.games), opening: 'variety' }));
    const { say, posted } = gameIn(activeCard());
    say({ type: 'sap:ready', needsVerticalInput: false });
    expect(posted[0]).toEqual({ type: 'sap:sound', on: false });
    act(() => void settings.set('reduceMotion', false));
    expect(document.documentElement.classList.contains('reduce-motion')).toBe(false);
  });

  it('Clear everything (asked first) empties the device and starts the app over', async () => {
    window.localStorage.setItem('sap:taste', JSON.stringify({ moods: ['aim'] }));
    window.localStorage.setItem(GUEST_KEY, JSON.stringify({ id: 'old-guest', createdAt: '2026-11-01T00:00:00.000Z' }));
    window.sessionStorage.setItem(FEED_SESSION_KEY, JSON.stringify({ seed: 1, seen: [] }));
    window.history.replaceState({}, '', '/?settings=1');
    const navigate = vi.fn();
    const events = testTracker();
    events.track('like', {}, { game: 'dune-dash' });
    render(<App events={events} reactions={memoryReactions()} reports={memoryReports()} navigate={navigate} />);
    act(() => screen.getByRole('button', { name: 'Clear everything on this device' }).click());
    act(() => screen.getByRole('button', { name: 'Clear everything' }).click());
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith('sap:'))).toEqual([]);
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith('sap:'))).toEqual([]);
    expect(await events.queued()).toEqual([]);
  });

  it('dev and lint builds: ?settings=1&seed=<id> lists that game as hidden; ?g=<id>&report=seed opens the sheet on it', async () => {
    window.history.replaceState({}, '', '/?settings=1&seed=dune-dash');
    const first = render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    const row = await screen.findByTestId('hidden-game');
    expect(row.getAttribute('data-game')).toBe('dune-dash');
    first.unmount();
    window.history.replaceState({}, '', '/?g=neon-metronome&report=seed');
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    const sheet = await screen.findByRole('dialog', { name: 'Report this game' });
    expect(within(sheet).getByText(/Neon Metronome/)).toBeDefined();
  });

  it('step 34: hands its ads to the feed (none by default in this build); the lint seeds show a break and a Continue offer', async () => {
    window.history.replaceState({}, '', '/?g=neon-metronome&ad=seed');
    const quiet = render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} />);
    await screen.findByTestId('feed');
    expect(document.querySelector('li[data-ad]'), 'unit-test builds default to no ads').toBeNull();
    quiet.unmount();
    const ads = createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy() });
    window.history.replaceState({}, '', '/?g=neon-metronome&ad=seed');
    const seeded = render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} ads={ads} />);
    const feed = await screen.findByTestId('feed');
    expect(feed.querySelector('li[data-ad][data-active="true"] [data-testid="house-ad"]')).not.toBeNull();
    seeded.unmount();
    window.history.replaceState({}, '', '/?g=neon-metronome&continue=seed');
    render(<App events={testTracker()} reactions={memoryReactions()} reports={memoryReports()} ads={ads} />);
    expect((await screen.findByTestId('continue-offer')).textContent).toBe('Watch an ad to continue');
  });
});

describe('accounts in the app (step 24)', () => {
  /** Accounts without Supabase (as in the e2e), a guest or a signed-in account. */
  function accountsFor(kind: 'guest' | 'account', note: string | null = null): Accounts {
    const guest = createGuestStore({ storage: null, randomId: () => 'guest-1' });
    if (kind === 'account') guest.upgrade('acct-1', { name: 'Ana' });
    const stores = { reactions: createReactionsStore({ storage: null }), history: createHistoryStore({ storage: null }), challenges: createChallengesStore({ storage: null }), reports: createReportsStore({ storage: null }) };
    const notes = memoryNotes();
    if (note) notes.setItem(ACCOUNT_NOTE_KEY, note);
    return createAccounts({ client: null, session: null, guest, stores: () => stores, notes });
  }
  function memoryNotes() {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  }
  const save = (events: ReturnType<typeof testTracker>) => act(() => void events.track('save', {}, { game: 'neon-metronome', template: 'tap-timing' }));

  it('2026-12-09: a signed-in device that never pressed Play as guest opens on the feed, not the welcome; ?welcome=1 still shows it', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    const first = render(<App events={testTracker()} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('account')} />);
    expect(await screen.findByRole('list', { name: 'Games' })).toBeTruthy();
    expect(screen.queryByTestId('welcome')).toBeNull();
    first.unmount();

    window.history.replaceState({}, '', '/?welcome=1');
    render(<App events={testTracker()} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('account')} />);
    expect(await screen.findByTestId('welcome')).toBeTruthy();
  });

  it('2026-12-09: a guest who never pressed Play as guest still gets the welcome first', async () => {
    window.localStorage.removeItem(WELCOME_KEY);
    render(<App events={testTracker()} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('guest')} />);
    expect(await screen.findByTestId('welcome')).toBeTruthy();
  });

  it('after a saved game a guest is offered, once a session, to keep their bests on any device; Not now, and nothing more', async () => {
    const events = testTracker();
    render(<App events={events} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('guest')} />);
    await screen.findByTestId('feed');
    expect(screen.queryByTestId('sign-in-prompt')).toBeNull();
    save(events);
    const prompt = screen.getByTestId('sign-in-prompt');
    expect(prompt.textContent).toContain('Keep your bests on any device');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Not now' }));
    expect(screen.queryByTestId('sign-in-prompt')).toBeNull();
    act(() => void events.track('best', { score: 12, prev: 9 }, { game: 'neon-metronome', template: 'tap-timing' }));
    save(events);
    expect(screen.queryByTestId('sign-in-prompt'), 'at most once a session').toBeNull();
  });

  it('the prompt’s Sign in opens the Sign in screen; an un-save, or an account, gets no prompt', async () => {
    const events = testTracker();
    const first = render(<App events={events} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('guest')} />);
    await screen.findByTestId('feed');
    act(() => void events.track('save', { undo: true }, { game: 'neon-metronome', template: 'tap-timing' }));
    expect(screen.queryByTestId('sign-in-prompt')).toBeNull();
    act(() => void events.track('best', { score: 12, prev: 9 }, { game: 'neon-metronome', template: 'tap-timing' }));
    fireEvent.click(within(screen.getByTestId('sign-in-prompt')).getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('dialog', { name: 'Keep your games' })).toBeDefined();
    expect(screen.queryByTestId('sign-in-prompt')).toBeNull();
    first.unmount();
    window.sessionStorage.clear();

    const signedIn = testTracker();
    render(<App events={signedIn} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('account')} />);
    await screen.findByTestId('feed');
    save(signedIn);
    expect(screen.queryByTestId('sign-in-prompt'), 'an account keeps its bests already').toBeNull();
  });

  it('says the account’s one line under the top bar (kept across the restart after signing out), then lets it go', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      render(<App events={testTracker()} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('guest', ACCOUNT_NOTES.signedOut)} />);
      expect(screen.getByTestId('account-note').textContent).toBe(ACCOUNT_NOTES.signedOut);
      act(() => void vi.advanceTimersByTime(ACCOUNT_NOTE_MS));
      expect(screen.getByTestId('account-note').textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('dev and lint builds: ?signin=1 opens the Sign in screen at load', () => {
    window.history.replaceState({}, '', '/?profile=1&signin=1');
    render(<App events={testTracker()} reactions={createReactionsStore({ storage: null })} reports={createReportsStore({ storage: null })} accounts={accountsFor('guest')} />);
    expect(screen.getByRole('dialog', { name: 'Keep your games' })).toBeDefined();
  });
});
