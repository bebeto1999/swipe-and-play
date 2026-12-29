import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { BACK_TO_FEED } from '../saved/Saved';
import { liftPerf } from '../events/fromPerf';
import { createPerf } from '../perf/perf';
import { createReactionsStore, type ReactionsStore } from '../social/reactions';
import { named, testTracker } from '../test/events';
import { createHistoryStore, type HistoryStore } from './history';
import { BACK_TO_PROFILE, CLEARED, CLEAR_CONFIRM, CLEAR_HISTORY, PROFILE_EMPTY, PROFILE_GAME_STATE, PROFILE_PRIVATE, PROFILE_TITLE, Profile, dayLabel, playTimeLabel, playsLabel, profileGames, profileWanted } from './Profile';

// The profile (step 30) in jsdom: the device's play history (a memory store with a fake clock), the
// numbers counted from it, the personal bests as the grid's tiles, the recent games as rows, Clear
// my history behind a confirmation; a game opens in the grid's player (the same card and GameHost),
// whose frame is spoken for with MessageEvents whose `source` is its window (the Saved.test pattern).

const GAMES = 'http://games.test';
const DAY = 86_400_000;
const NOW = new Date(2026, 10, 18, 15, 0, 0).getTime();
const CATALOG: CatalogEntry[] = ['tap-timing', 'runner', 'flick', 'tap-timing'].map((template, i) => ({
  id: `game-${i + 1}`,
  template,
  title: `Game ${i + 1}`,
  creator: `Maker ${i + 1}`,
  tags: [],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`, build: `/builds/game-${i + 1}/`,
  preview: { poster: `/catalog/assets/game-${i + 1}/poster.svg` },
}));

/** A history written as the card writes it: `started`, then `ended` with the ring's exit, at given times. */
function played(runs: { game: string; at: number; seconds: number; score?: number }[]) {
  let t = NOW;
  const history = createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t });
  for (const run of runs) {
    t = run.at;
    history.started(run.game);
    t = run.at + run.seconds * 1000;
    history.ended(run.game, { seconds: run.seconds, score: run.score, held: run.seconds >= 20 });
  }
  return { history, clock: { set: (at: number) => void (t = at), now: () => t } };
}

function reactionsOf(saves: string[] = [], likes: string[] = []): ReactionsStore {
  const store = createReactionsStore({ storage: null, owner: () => 'guest-1' });
  for (const id of saves) store.set('save', id, true);
  for (const id of likes) store.set('like', id, true);
  return store;
}

function mount(history: HistoryStore, options: { reactions?: ReactionsStore; games?: CatalogEntry[]; onSignIn?: () => void; now?: () => number } = {}) {
  let t = NOW;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  liftPerf(perf, events);
  const onBack = vi.fn();
  const reactions = options.reactions ?? reactionsOf();
  const utils = render(<Profile games={options.games ?? CATALOG} backLabel={BACK_TO_FEED} onBack={onBack} onSignIn={options.onSignIn} history={history} reactions={reactions} events={events} perf={perf} gamesOrigin={GAMES} now={options.now ?? (() => NOW)} />);
  const profile = () => screen.getByTestId('profile');
  const rows = () => within(profile()).queryAllByTestId('history-row');
  const tiles = () => within(profile()).queryAllByTestId('tile');
  const player = () => screen.queryByTestId('profile-player');
  const stat = (name: string) => profile().querySelector(`[data-stat="${name}"]`)?.textContent;
  return { ...utils, events, perf, onBack, reactions, profile, rows, tiles, player, stat, tick: (ms: number) => void (t += ms) };
}

function gameIn() {
  const win = document.querySelector('iframe')?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  return { posted, say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('Profile (step 30): the screen', () => {
  it('a new guest: the head, the private line with Sign in, and an empty state; no numbers, no lists, nothing to clear', () => {
    const onSignIn = vi.fn();
    const { profile } = mount(played([]).history, { onSignIn });
    expect(within(profile()).getByRole('heading', { level: 2, name: PROFILE_TITLE })).toBeDefined();
    expect(screen.getByTestId('profile-private').textContent).toBe(PROFILE_PRIVATE);
    const empty = screen.getByTestId('profile-empty');
    expect(within(empty).getByRole('heading', { level: 3 }).textContent).toBe(PROFILE_EMPTY.title);
    expect(empty.textContent).toContain(PROFILE_EMPTY.line);
    expect(screen.queryByTestId('profile-stats')).toBeNull();
    expect(screen.queryByTestId('profile-bests')).toBeNull();
    expect(screen.queryByTestId('profile-recent')).toBeNull();
    expect(screen.queryByRole('button', { name: CLEAR_HISTORY })).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    const signIn = within(profile()).getByRole('button', { name: 'Sign in' });
    expect(signIn.getAttribute('aria-haspopup')).toBe('dialog');
    act(() => signIn.click());
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('the numbers are counted from the history only: games tried, time played without pauses, personal bests', () => {
    const { history } = played([
      { game: 'game-1', at: NOW - 3 * DAY, seconds: 30, score: 12 },
      { game: 'game-2', at: NOW - 2 * DAY, seconds: 95 },
      { game: 'game-1', at: NOW - DAY, seconds: 20, score: 18 },
    ]);
    const { stat } = mount(history, { reactions: reactionsOf(['game-3'], ['game-4']) });
    expect(stat('games')).toBe('games tried2');
    expect(stat('time')).toBe('played2 min');
    expect(stat('bests')).toBe('personal best1');
    const figures = [...screen.getByTestId('profile-stats').querySelectorAll('dd')].map((dd) => dd.textContent);
    expect(figures).toEqual(['2', '2 min', '1']);
  });

  it('lists the personal bests as poster tiles (best score, the day it was set) and the recent games newest first; games no longer in the catalog are left out', () => {
    const { history } = played([
      { game: 'game-3', at: NOW - 40 * DAY, seconds: 12, score: 7 },
      { game: 'gone-game', at: NOW - 3 * DAY, seconds: 5, score: 1 },
      { game: 'game-2', at: NOW - DAY - 3_600_000, seconds: 50 },
      { game: 'game-1', at: NOW - 600_000, seconds: 30, score: 140 },
      { game: 'game-1', at: NOW - 300_000, seconds: 10, score: 90 },
    ]);
    const { tiles, rows } = mount(history);
    expect(tiles().map((t) => t.closest('li')?.dataset.game), 'newest best first').toEqual(['game-1', 'game-3']);
    const best = tiles()[0]!;
    expect(best.getAttribute('href')).toBe('/?g=game-1');
    expect(within(best).getByTestId('best-score').textContent).toBe('Best 140');
    expect(best.querySelector('time')?.textContent).toBe('Today');
    expect(best.querySelector('img')?.getAttribute('src')).toBe(new URL('/catalog/assets/game-1/poster.svg', window.location.href).toString());
    expect(within(tiles()[1]!).getByTestId('best-score').textContent).toBe('Best 7');
    expect(tiles()[1]!.querySelector('time')?.textContent).toBe(dayLabel(NOW - 40 * DAY + 12_000, NOW));

    expect(rows().map((r) => r.closest('li')?.dataset.game)).toEqual(['game-1', 'game-2', 'game-3']);
    expect(rows()[0]!.textContent).toBe('Game 1Played 2 times, 40 sToday');
    expect(rows()[1]!.textContent).toBe('Game 2Played once, 50 sYesterday');
    expect(rows()[0]!.getAttribute('href')).toBe('/?g=game-1');
    expect(screen.getByRole('list', { name: 'Recent games' })).toBeDefined();
    expect(screen.getByRole('list', { name: 'Personal bests' })).toBeDefined();
  });

  it('follows the store: a run recorded elsewhere shows at once', () => {
    const { history, clock } = played([{ game: 'game-2', at: NOW - DAY, seconds: 10 }]);
    const { rows } = mount(history);
    expect(rows()).toHaveLength(1);
    clock.set(NOW);
    act(() => void history.started('game-4'));
    expect(rows().map((r) => r.closest('li')?.dataset.game)).toEqual(['game-4', 'game-2']);
  });

  it('Back to the feed leaves the screen', () => {
    const { onBack } = mount(played([]).history);
    act(() => screen.getByRole('button', { name: BACK_TO_FEED }).click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('loads the catalog itself when the app has none yet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ games: CATALOG }), { status: 200 })));
    const { history } = played([{ game: 'game-2', at: NOW - DAY, seconds: 10 }]);
    render(<Profile backLabel={BACK_TO_FEED} onBack={() => {}} history={history} reactions={reactionsOf()} events={testTracker()} gamesOrigin={GAMES} />);
    expect(screen.getByText('Finding your games')).toBeDefined();
    await waitFor(() => expect(within(screen.getByTestId('profile')).getAllByTestId('history-row')).toHaveLength(1));
  });
});

describe('Profile (step 30): Clear my history', () => {
  it('asks first (Keep it focused, Keep it or Escape changes nothing), then wipes this device’s history, likes and saves: the empty state', async () => {
    const { history } = played([{ game: 'game-1', at: NOW - DAY, seconds: 10, score: 3 }]);
    const reactions = reactionsOf(['game-2'], ['game-3']);
    const { rows } = mount(history, { reactions });
    const ask = () => screen.getByRole('button', { name: CLEAR_HISTORY });
    act(() => ask().click());
    const confirm = screen.getByTestId('profile-confirm');
    expect(within(confirm).getByRole('heading', { level: 3 }).textContent).toBe(CLEAR_CONFIRM.title);
    expect(confirm.textContent).toContain('likes and saves');
    expect(confirm.getAttribute('role')).toBe('group');
    await waitFor(() => expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: CLEAR_CONFIRM.no })));
    act(() => within(confirm).getByRole('button', { name: CLEAR_CONFIRM.no }).click());
    expect(screen.queryByTestId('profile-confirm')).toBeNull();
    expect(rows()).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(ask()));

    act(() => ask().click());
    act(() => void fireEvent.keyDown(screen.getByTestId('profile-confirm'), { key: 'Escape' }));
    expect(screen.queryByTestId('profile-confirm')).toBeNull();
    expect(history.list()).toHaveLength(1);

    act(() => ask().click());
    act(() => within(screen.getByTestId('profile-confirm')).getByRole('button', { name: CLEAR_CONFIRM.yes }).click());
    expect(history.list()).toEqual([]);
    expect(reactions.list('save')).toEqual([]);
    expect(reactions.list('like')).toEqual([]);
    expect(screen.getByTestId('profile-empty')).toBeDefined();
    expect(screen.queryByTestId('profile-stats')).toBeNull();
    expect(screen.queryByRole('button', { name: CLEAR_HISTORY }), 'nothing left to clear').toBeNull();
    expect(screen.getByTestId('profile-cleared').textContent).toBe(CLEARED);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: PROFILE_TITLE })));
  });

  it('with no history but likes or saves, Clear is still there (it wipes them too)', () => {
    mount(played([]).history, { reactions: reactionsOf([], ['game-1']) });
    expect(screen.getByTestId('profile-empty')).toBeDefined();
    expect(screen.getByRole('button', { name: CLEAR_HISTORY })).toBeDefined();
  });
});

describe('Profile (step 30): playing from the profile', () => {
  it('a tap opens the game in the same card and GameHost over the profile kept behind (a history entry); a run is recorded; Back returns with focus on the tile', async () => {
    const { history } = played([{ game: 'game-2', at: NOW - DAY, seconds: 10, score: 3 }]);
    const { tiles, player, events, tick, rows, profile } = mount(history);
    const before = window.history.length;
    act(() => (tiles()[0] as HTMLElement).click());
    const open = player();
    expect(open?.getAttribute('aria-label')).toBe('Game 2');
    const card = within(open!).getByTestId('game-card');
    expect(card.classList.contains('card--standalone')).toBe(true);
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.activeElement).toBe(within(card).getByRole('button', { name: 'Play' }));
    expect(profile().closest('.profile__screen')?.hasAttribute('inert')).toBe(true);
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as Record<string, unknown>)[PROFILE_GAME_STATE]).toBe('game-2');

    const game = gameIn();
    game.ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    game.say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } }); // drawn: the play clock runs
    tick(6000);
    game.say({ type: 'sap:over', score: 9, seconds: 6 });
    expect(within(within(card).getByTestId('over')).getByTestId('new-best')).toBeDefined();
    expect(named(events.recent(), 'best')[0]?.data).toEqual({ score: 9, prev: 3 });
    act(() => within(player()!).getByRole('button', { name: BACK_TO_PROFILE }).click());
    expect(player()).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.activeElement).toBe(tiles()[0]);
    expect(within(tiles()[0]!).getByTestId('best-score').textContent).toBe('Best 9');
    expect(rows()[0]!.textContent).toContain('Played 2 times, 16 s');
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.[PROFILE_GAME_STATE]).toBeUndefined());
  });

  it('a recent row opens its game too; Escape and the browser’s Back close it', async () => {
    const { history } = played([{ game: 'game-4', at: NOW - DAY, seconds: 10 }]);
    const { rows, player } = mount(history);
    act(() => (rows()[0] as HTMLElement).click());
    expect(player()?.getAttribute('aria-label')).toBe('Game 4');
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(player()).toBeNull();
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.[PROFILE_GAME_STATE]).toBeUndefined());
    act(() => (rows()[0] as HTMLElement).click());
    expect(player()).not.toBeNull();
    act(() => window.history.back());
    await waitFor(() => expect(player()).toBeNull());
  });
});

describe('Profile (step 30): the helpers', () => {
  it('says time, plays and days plainly', () => {
    expect(playTimeLabel(0)).toBe('0 s');
    expect(playTimeLabel(59.4)).toBe('59 s');
    expect(playTimeLabel(60)).toBe('1 min');
    expect(playTimeLabel(3599)).toBe('59 min');
    expect(playTimeLabel(3600)).toBe('1 h');
    expect(playTimeLabel(3600 + 5 * 60 + 20)).toBe('1 h 5 min');
    expect(playsLabel(1)).toBe('Played once');
    expect(playsLabel(4)).toBe('Played 4 times');
    expect(dayLabel(NOW - 60_000, NOW)).toBe('Today');
    expect(dayLabel(NOW - DAY, NOW)).toBe('Yesterday');
    expect(dayLabel(NOW - 5 * DAY, NOW, 'en-GB')).toBe('13 Nov');
    expect(dayLabel(new Date(2025, 2, 3).getTime(), NOW, 'en-GB')).toBe('3 Mar 2025');
    expect(profileWanted('?profile=1')).toBe(true);
    expect(profileWanted('?g=a&profile=1')).toBe(true);
    expect(profileWanted('?profile=0')).toBe(false);
    expect(profileGames([{ game: 'x', first: 1, last: 1, plays: 1, seconds: 1 }], CATALOG)).toEqual([]);
  });
});
