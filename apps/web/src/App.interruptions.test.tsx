import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import type { HomeSource } from './home/homeSource';
import { createAccounts } from './identity/account';
import { createGuestStore } from './identity/guest';
import { createReportsStore } from './moderation/reports';
import { createHistoryStore } from './profile/history';
import { LONG_AWAY_MS } from './shell/longAway';
import { createChallengesStore } from './social/challenges';
import { createFollowsStore } from './social/follows';
import { createReactionsStore } from './social/reactions';
import { testTracker } from './test/events';
import { memoryKeyValue } from './test/supabase';
import { WELCOME_KEY } from './welcome/Welcome';

// Long sessions (2026-12-28): an installed app that comes back after hours (`shell/longAway.ts`), and the second half of a
// double tap (`shell/ghostTap.ts`), in the whole app.

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};
const server = { game: 'neon-metronome', down: false };
const shelves = vi.fn(async () => (server.down ? null : { day: '2026-12-27', dayGame: { game: server.game, why: 'played' as const, best: null }, trending: [], crowns: [] }));
const source: HomeSource = {
  page: async () => ({ posts: INDEX.games.map((game) => ({ game: game.id, why: 'recent' as const })), cursor: '', done: true }),
  rising: async () => [],
  playerOfWeek: async () => null,
  searchPlayers: async () => [],
  shelves,
};

let clock = 0;
const realNow = Date.now.bind(Date);
const show = (state: 'visible' | 'hidden') =>
  act(async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const away = async (ms: number) => {
  await show('hidden');
  clock += ms;
  await show('visible');
};
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name });
const day = () => screen.getByTestId('day-card').textContent;

function start(signOut = vi.fn(async () => ({ ok: true as const, saved: true }))) {
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-under-test' });
  guest.upgrade('acct-1', { name: 'Ada', handle: 'ada_plays', avatar: 'star-pink', band: 'adult' });
  const accounts = Object.assign(createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage }), { signOut });
  const owner = () => 'acct-1';
  render(
    <App
      events={testTracker()}
      accounts={accounts}
      follows={createFollowsStore({ storage: null, owner })}
      reactions={createReactionsStore({ storage: null, owner })}
      history={createHistoryStore({ storage: null, owner })}
      challenges={createChallengesStore({ storage: null, owner })}
      reports={createReportsStore({ storage: null, owner })}
    />,
  );
  return signOut;
}

beforeEach(() => {
  clock = 0;
  Object.assign(server, { game: 'neon-metronome', down: false });
  shelves.mockClear();
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + clock);
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  window.__sapHome = source;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapHome;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Home after a long time out of sight', () => {
  it('starts over with the new day’s game; a short look away leaves it as it was', async () => {
    start();
    await waitFor(() => expect(day()).toContain('Neon Metronome'));
    server.game = 'dune-dash';
    await away(LONG_AWAY_MS - 60_000);
    expect(shelves).toHaveBeenCalledTimes(1);
    expect(day()).toContain('Neon Metronome');
    await away(LONG_AWAY_MS);
    await waitFor(() => expect(day()).toContain('Dune Dash'));
  });

  it('without an answer the old one stays, and the next return tries again', async () => {
    start();
    await waitFor(() => expect(day()).toContain('Neon Metronome'));
    Object.assign(server, { game: 'dune-dash', down: true });
    await away(LONG_AWAY_MS);
    expect(day()).toContain('Neon Metronome');
    server.down = false;
    await away(1000);
    await waitFor(() => expect(day()).toContain('Dune Dash'));
  });

  it('not under an open screen of Home’s own; after hours on another tab Home is fresh too', async () => {
    start();
    await waitFor(() => expect(day()).toContain('Neon Metronome'));
    act(() => screen.getByRole('button', { name: /^Search/ }).click());
    server.game = 'dune-dash';
    await away(LONG_AWAY_MS);
    expect(screen.getByRole('searchbox')).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('searchbox')).toBeNull());
    expect(day()).toContain('Neon Metronome');
    act(() => tab('Activity').click());
    await waitFor(() => expect(screen.queryByTestId('home')).toBeNull());
    await away(1000);
    act(() => tab('Home').click());
    await waitFor(() => expect(day()).toContain('Dune Dash'));
  });
});

describe('a double tap on a button that closes its sheet', () => {
  it('Save on Edit profile never signs out', async () => {
    const signOut = start();
    act(() => tab('Profile').click());
    fireEvent.click(await screen.findByRole('button', { name: /Edit profile/ }));
    const at = { detail: 1, clientX: 195, clientY: 736 };
    fireEvent.click(await screen.findByTestId('identity-save'), at);
    await waitFor(() => expect(screen.queryByTestId('identity-save')).toBeNull());
    fireEvent.click(screen.getByTestId('sign-out'), at);
    expect(signOut).not.toHaveBeenCalled();
  });
});
