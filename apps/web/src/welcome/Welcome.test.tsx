import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_NAME, TAGLINE } from '@sap/shared';
import { App } from '../App';
import type { CatalogIndex } from '../catalog/catalog';
import { orderFeed } from '../feed/order';
import { gamePrefetcher } from '../feed/prefetch';
import { GUEST_KEY, type KeyValueStore } from '../identity/guest';
import { SIGN_IN_BACK, SIGN_IN_GIVES, SIGN_IN_TITLE } from '../identity/SignInSheet';
import { TASTE_KEY } from '../taste/answer';
import { TEST_WHO, labels, testTracker } from '../test/events';
import { PLAY_AS_GUEST, SIGN_IN, WELCOME_KEY, WELCOME_LINE, Welcome, hasWelcomed, markWelcomed, welcomeWanted } from './Welcome';

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: ['timing'], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  // The catalog's hand order (step 17's dev hook, as the e2e's `handOrder`): these tests name the first card.
  window.__sapFeedOrder = 'hand';
  // The Feed as the landing (part 4a's dev hook, as the e2e's `swipeArm`): these tests expect the feed after the welcome.
  window.__sapLanding = 'feed';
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

function memoryStorage(): KeyValueStore {
  const map = new Map<string, string>();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
}

const fetched = (part: string) => fetchMock.mock.calls.some(([url]) => String(url).includes(part));
const activeCard = () => document.querySelector<HTMLElement>('[data-testid="game-card"][data-active="true"]');
const banner = () => screen.getByRole('banner');

describe('welcomeWanted: shown once, skipped by a deep link, forced by ?welcome=1', () => {
  it('shows the welcome until the visitor chose to play; a game link skips it; ?welcome=1 brings it back', () => {
    const storage = memoryStorage();
    expect(welcomeWanted('', storage)).toBe(true);
    expect(welcomeWanted('?debug=1', storage)).toBe(true);
    expect(welcomeWanted('?g=dune-dash', storage), 'the link is the invitation').toBe(false);
    expect(hasWelcomed(storage)).toBe(false);

    expect(markWelcomed(storage)).toBe(true);
    expect(hasWelcomed(storage)).toBe(true);
    expect(welcomeWanted('', storage)).toBe(false);
    expect(welcomeWanted('?welcome=1', storage)).toBe(true);
    expect(welcomeWanted('?g=dune-dash&welcome=1', storage)).toBe(true);
  });

  it('without storage the welcome shows on every fresh load and nothing throws', () => {
    expect(welcomeWanted('', null)).toBe(true);
    expect(markWelcomed(null)).toBe(false);
    const refusing: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(hasWelcomed(refusing)).toBe(false);
    expect(markWelcomed(refusing)).toBe(false);
    expect(welcomeWanted('', refusing)).toBe(true);
  });
});

describe('Welcome', () => {
  it('states the promise (the tagline, one line) with Play as guest as the one pink pill and a ghost Sign in, in under 80 words', () => {
    const onPlay = vi.fn();
    const onSignIn = vi.fn();
    const events = testTracker();
    render(<Welcome onPlay={onPlay} onSignIn={onSignIn} events={events} />);
    const welcome = screen.getByTestId('welcome');
    expect(within(welcome).getByRole('heading', { level: 2, name: TAGLINE })).toBeDefined();
    expect(within(welcome).getByText(WELCOME_LINE)).toBeDefined();
    const buttons = within(welcome).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([PLAY_AS_GUEST, SIGN_IN]);
    expect(welcome.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(buttons[0]?.classList.contains('btn--primary')).toBe(true);
    expect(buttons[1]?.classList.contains('btn--ghost')).toBe(true);
    expect(buttons[1]?.getAttribute('aria-haspopup')).toBe('dialog');
    expect((welcome.textContent ?? '').trim().split(/\s+/).length).toBeLessThanOrEqual(80);
    expect(welcome.querySelector('img, svg, video, blockquote'), 'nothing else: no art, no quotes').toBeNull();

    fireEvent.click(buttons[0]!);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(labels(events.recent()), 'Play as guest is tracked (step 16)').toEqual(['welcome-play']);
    expect(events.recent()[0]).toMatchObject({ who: TEST_WHO, data: {} });
    fireEvent.click(buttons[1]!);
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(events.recent(), 'Sign in is not an event yet').toHaveLength(1);
  });
});

describe('the welcome in the app', () => {
  // Step 20: these proofs go from the welcome to the feed, so the mood-and-session screen counts as
  // answered (skipped), as the e2e's `skipTaste` does; taste/Taste.test.tsx covers the screen itself.
  beforeEach(() => {
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: [], skipped: true }));
  });

  it('opens a first visit on the welcome; Play as guest lands on the feed with the first card active and focused, and remembers the choice', async () => {
    render(<App />);
    const welcome = screen.getByTestId('welcome');
    expect(screen.getByTestId('shell').classList.contains('app--welcome')).toBe(true);
    expect(screen.queryByTestId('feed')).toBeNull();
    expect(document.querySelector('iframe'), 'no game runs behind the welcome').toBeNull();
    expect(within(banner()).getByRole('link', { name: APP_NAME }).getAttribute('aria-current')).toBe('page');
    expect(within(banner()).queryByRole('button', { name: SIGN_IN }), 'the welcome carries Sign in itself').toBeNull();
    expect(window.localStorage.getItem(GUEST_KEY), 'a guest from the first visit').toMatch(/"id":"[0-9a-f-]{36}"/);

    // Behind the welcome: the catalog and the first game's JSON, so Play lands on a ready card.
    await waitFor(() => expect(fetched('/catalog/neon-metronome.json')).toBe(true));
    await act(async () => {});

    fireEvent.click(within(welcome).getByRole('button', { name: PLAY_AS_GUEST }));
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(screen.getByTestId('feed')).toBeDefined();
    expect(screen.getByTestId('shell').classList.contains('app--feed')).toBe(true);
    const card = activeCard();
    expect(card).not.toBeNull();
    expect(within(card!).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(document.activeElement, 'focus on the first card’s Play').toBe(within(card!).getByRole('button', { name: 'Play' }));
    expect(window.localStorage.getItem(WELCOME_KEY)).toBe('1');
    // Step 30, v1.1 step 1 and 2: no bar over the feed; the tab bar lies over its foot (Profile among its tabs); Sign in lives on the profile (and here).
    expect(screen.queryByRole('banner')).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
    expect(screen.queryByRole('button', { name: SIGN_IN })).toBeNull();
  });

  it('part 4a: with Home the landing (every player’s), Play as guest lands on Home, its first post’s picture focused; the welcome shows once', async () => {
    delete window.__sapLanding;
    const first = render(<App />);
    fireEvent.click(within(screen.getByTestId('welcome')).getByRole('button', { name: PLAY_AS_GUEST }));
    expect(screen.queryByTestId('welcome')).toBeNull();
    const home = await screen.findByTestId('home');
    expect(screen.getByTestId('shell').classList.contains('app--home')).toBe(true);
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    await waitFor(() => expect(document.activeElement, 'focus on the first post').toBe(within(home).getAllByTestId('post-media')[0]));
    expect(window.localStorage.getItem(WELCOME_KEY)).toBe('1');
    first.unmount();
    render(<App />);
    expect(screen.queryByTestId('welcome'), 'once').toBeNull();
    expect(await screen.findByTestId('home')).toBeDefined();
  });

  it('with the session’s shuffle (step 17), the game prefetched behind the welcome is the first card the feed deals', async () => {
    delete window.__sapFeedOrder;
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => orderFeed(INDEX.games, { seed: s, isNewPlayer: true })[0]?.id === 'dune-dash') ?? 0;
    window.__sapFeedSeed = seed;
    // The app's prefetcher is a page-wide singleton (one fetch per URL): read what it was asked for.
    const prefetch = vi.spyOn(gamePrefetcher, 'prefetch');
    render(<App />);
    await waitFor(() => expect(prefetch).toHaveBeenCalled());
    expect(prefetch.mock.calls[0]?.[0]).toContain('/catalog/dune-dash.json');
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    expect(within(activeCard()!).getByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    prefetch.mockRestore();
  });

  it('a reload after Play as guest goes straight to the feed', async () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    first.unmount();
    render(<App />);
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(await screen.findByTestId('feed')).toBeDefined();
  });

  it('a deep link /?g=<id> skips the welcome and opens that game', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    render(<App />);
    expect(screen.queryByTestId('welcome')).toBeNull();
    await screen.findByTestId('feed');
    expect(within(activeCard()!).getByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    expect(window.localStorage.getItem(WELCOME_KEY), 'the visitor has not chosen yet').toBeNull();
  });

  it('?welcome=1 shows it again to a returning visitor; Play takes the parameter out of the URL', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.history.replaceState({}, '', '/?welcome=1');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    expect(await screen.findByTestId('feed')).toBeDefined();
    await waitFor(() => expect(window.location.search).toBe('?g=neon-metronome'));
  });

  it('the wordmark (About; on the screens with a bar since v1.1 step 1, not over the feed) opens the welcome, Play returns to the feed’s card, and Back in the browser leaves it', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    render(<App />);
    await screen.findByTestId('feed');
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    await waitFor(() => expect(window.location.search).toBe('?g=dune-dash'));
    expect(screen.queryByRole('link', { name: APP_NAME }), 'no wordmark over the feed').toBeNull();
    act(() => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' }).click());
    await screen.findByTestId('profile');

    const wordmark = within(banner()).getByRole('link', { name: APP_NAME });
    expect(wordmark.getAttribute('href')).toBe('/?welcome=1');
    fireEvent.click(wordmark);
    expect(screen.getByTestId('welcome')).toBeDefined();
    expect(screen.queryByTestId('profile')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('welcome')).toBe('1');
    expect(new URLSearchParams(window.location.search).get('profile')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('g')).toBe('dune-dash');

    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    await waitFor(() => expect(activeCard()).not.toBeNull());
    expect(within(activeCard()!).getByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();

    // Back and forward: the URL decides (the wordmark pushed an entry).
    window.history.replaceState({}, '', '/?g=dune-dash&welcome=1');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByTestId('welcome')).toBeDefined();
    window.history.replaceState({}, '', '/?g=dune-dash');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(await screen.findByTestId('feed')).toBeDefined();
  });

  it('Sign in opens a sheet: accounts arrive soon, what one will keep; Back, Escape and the scrim close it and focus returns', () => {
    render(<App />);
    const opener = within(screen.getByTestId('welcome')).getByRole('button', { name: SIGN_IN });
    const open = () => {
      opener.focus();
      fireEvent.click(opener);
      return screen.getByRole('dialog', { name: SIGN_IN_TITLE });
    };

    let dialog = open();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    for (const give of SIGN_IN_GIVES) expect(within(dialog).getByText(give)).toBeDefined();
    expect(within(dialog).getByText(/guest id/)).toBeDefined();
    expect(screen.getByRole('main').hasAttribute('inert'), 'the screen behind is inert').toBe(true);
    expect(banner().hasAttribute('inert')).toBe(true);
    const back = within(dialog).getByRole('button', { name: SIGN_IN_BACK });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(false);
    expect(document.activeElement, 'focus back on Sign in').toBe(opener);

    dialog = open();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);

    dialog = open();
    fireEvent.click(within(dialog).getByText(SIGN_IN_GIVES[0]));
    expect(screen.getByRole('dialog'), 'a tap on the sheet itself keeps it').toBeDefined();
    fireEvent.click(screen.getByTestId('sign-in-sheet'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('past the welcome, Sign in sits on the profile (step 30; v1.1 step 2: the tab bar’s Profile); its sheet takes every key and gives focus back', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    render(<App />);
    await screen.findByTestId('feed');
    expect(screen.queryByRole('button', { name: SIGN_IN })).toBeNull();
    act(() => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' }).click());
    const profile = await screen.findByTestId('profile');
    const signIn = within(profile).getByRole('button', { name: SIGN_IN });
    expect(signIn.getAttribute('aria-haspopup')).toBe('dialog');
    signIn.focus();
    fireEvent.click(signIn);
    expect(screen.getByRole('dialog', { name: SIGN_IN_TITLE })).toBeDefined();
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(true);
    const keys = vi.fn();
    window.addEventListener('keydown', keys);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'ArrowDown' });
    expect(keys, 'the sheet stops every key').not.toHaveBeenCalled();
    window.removeEventListener('keydown', keys);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(signIn);
  });
});
