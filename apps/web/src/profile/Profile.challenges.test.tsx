import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeChallenge, type Challenge } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { BACK_TO_FEED } from '../saved/Saved';
import { createChallengesStore, type ChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { LINK_COPIED, type ShareEnv } from '../social/share';
import { named, testTracker } from '../test/events';
import { createHistoryStore, type HistoryStore } from './history';
import { BACK_TO_PROFILE, CLEAR_CONFIRM, CLEAR_HISTORY, PROFILE_CHALLENGES, Profile, challengeLine, profileChallenges } from './Profile';

// The profile's challenges (step 31) in jsdom: the Challenges list (sent and received, newest first,
// how each received one stands), a best's Challenge (the share route with fakes), a received row that
// opens its game with the target, and Clear my history taking them too.

const GAMES = 'http://games.test';
const DAY = 86_400_000;
const NOW = new Date(2026, 10, 18, 15, 0, 0).getTime();
const ISSUED = NOW - 2 * DAY;
const CATALOG: CatalogEntry[] = ['tap-timing', 'runner', 'flick', 'tap-timing'].map((template, i) => ({
  id: `game-${i + 1}`,
  template,
  title: `Game ${i + 1}`,
  creator: `Maker ${i + 1}`,
  tags: [],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`,
  preview: { poster: `/catalog/assets/game-${i + 1}/poster.svg` },
}));
const BUILD: CatalogEntry = { ...(CATALOG[3] as CatalogEntry), id: 'build-1', template: 'html5', source: 'submitted', title: 'Build 1', url: '/catalog/build-1.json', build: '/builds/build-1/' };

const dare = (id: string, game: string, target: number, issuedAt = ISSUED): Challenge => ({ id, game, target, issuedAt });

/** A history written as the card writes it. */
function played(runs: { game: string; at: number; seconds: number; score?: number }[]): HistoryStore {
  let t = NOW;
  const history = createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t });
  for (const run of runs) {
    t = run.at;
    history.started(run.game);
    t = run.at + run.seconds * 1000;
    history.ended(run.game, { seconds: run.seconds, score: run.score, held: false });
  }
  return history;
}

function mount(history: HistoryStore, setup: (store: ChallengesStore, clock: (at: number) => void) => void = () => {}, games: CatalogEntry[] = CATALOG) {
  let t = NOW;
  const challenges = createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t });
  setup(challenges, (at) => void (t = at));
  const events = testTracker();
  const copied: string[] = [];
  const share: ShareEnv = { writeText: async (text) => void copied.push(text) };
  const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
  const utils = render(<Profile games={games} backLabel={BACK_TO_FEED} onBack={vi.fn()} history={history} reactions={reactions} challenges={challenges} share={share} events={events} gamesOrigin={GAMES} now={() => NOW} />);
  const profile = () => screen.getByTestId('profile');
  return { ...utils, challenges, events, copied, profile, list: () => within(profile()).queryByTestId('profile-challenges') };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('Profile (step 31): challenges', () => {
  it('lists the challenges sent and received, newest first, with how each received one stands; a game no longer in the catalog drops out', () => {
    const history = played([{ game: 'game-1', at: NOW - DAY, seconds: 30, score: 5 }]);
    const { list } = mount(history, (store, clock) => {
      clock(NOW - 5 * DAY);
      store.addReceived(dare('RECV01', 'game-1', 1240));
      store.addTry(dare('RECV01', 'game-1', 1240), 1300);
      clock(NOW - 4 * DAY);
      store.addReceived(dare('RECV02', 'game-2', 50));
      store.addTry(dare('RECV02', 'game-2', 50), 50);
      clock(NOW - 3 * DAY);
      store.addReceived(dare('RECV03', 'game-3', 0));
      store.addTry(dare('RECV03', 'game-3', 0), -2);
      clock(NOW - DAY);
      store.addReceived(dare('RECV04', 'game-4', 7));
      store.addSent(dare('SENT01', 'game-1', 5, NOW));
      store.addSent(dare('GONE01', 'game-gone', 5, NOW));
    });
    const section = list() as HTMLElement;
    expect(section).not.toBeNull();
    expect(within(section).getByRole('heading', { level: 3 }).textContent).toBe(PROFILE_CHALLENGES);
    const items = [...section.querySelectorAll('li[data-challenge]')];
    expect(items.map((li) => [li.getAttribute('data-kind'), li.getAttribute('data-challenge'), li.getAttribute('data-outcome')])).toEqual([
      ['sent', 'SENT01', null],
      ['received', 'RECV04', 'open'],
      ['received', 'RECV03', 'missed'],
      ['received', 'RECV02', 'tied'],
      ['received', 'RECV01', 'beat'],
    ]);
    expect(items.map((li) => li.querySelector('.profile__row-line')?.textContent)).toEqual(['Your 5, sent to a friend', 'A friend’s 7, not played yet', 'A friend’s 0, your best -2', 'A friend’s 50, tied', 'A friend’s 1,240, beaten with 1,300']);
    expect(items.slice(0, 2).map((li) => li.querySelector('time')?.textContent)).toEqual(['Today', 'Yesterday']);
    expect(within(section).getAllByTestId('challenge-row')[0]?.getAttribute('href')).toBe('/?g=game-1');
  });

  it('a best’s Challenge hands that score on: the link copied, a note, the send logged and listed', async () => {
    const history = played([{ game: 'game-1', at: NOW - DAY, seconds: 30, score: 1240 }]);
    const { profile, copied, events, list } = mount(history);
    const button = within(profile()).getByTestId('profile-bests').querySelector('li[data-game="game-1"] [data-testid="best-challenge"]') as HTMLButtonElement;
    expect(button.textContent).toBe('Challenge');
    expect(button.classList.contains('btn--ghost'), 'no pink on the profile').toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Challenge a friend to beat your 1,240 on Game 1');
    expect(list(), 'nothing sent yet').toBeNull();
    await act(async () => button.click());
    const read = decodeChallenge(new URL(copied[0] ?? '').searchParams.get('c'), 'game-1');
    expect(read.ok && read.challenge.target).toBe(1240);
    expect(screen.getByTestId('profile-note').textContent).toBe(LINK_COPIED);
    expect(named(events.recent(), 'challenge').map((e) => [e.game, e.template, e.data])).toEqual([['game-1', 'tap-timing', { act: 'sent', target: 1240, via: 'link' }]]);
    expect(list()?.querySelector('li[data-kind="sent"] .profile__row-line')?.textContent).toBe('Your 1,240, sent to a friend');
  });

  it('a third-party build’s best offers no Challenge until the build sent a live score', async () => {
    const history = played([{ game: 'build-1', at: NOW - DAY, seconds: 5, score: 3 }]);
    const { profile } = mount(history, () => {}, [...CATALOG, BUILD]);
    const tile = () => within(profile()).getByTestId('profile-bests').querySelector('li[data-game="build-1"]') as HTMLElement;
    expect(tile().querySelector('[data-testid="best-challenge"]')).toBeNull();
    act(() => void history.ended('build-1', { seconds: 1, score: 1, held: false, scored: true }));
    await waitFor(() => expect(tile().querySelector('[data-testid="best-challenge"]')).not.toBeNull());
  });

  it('a received challenge’s row opens its game with the target on the card; the recent row opens it plain', async () => {
    const history = played([{ game: 'game-2', at: NOW - DAY, seconds: 30, score: 5 }]);
    const { profile } = mount(history, (store) => void store.addReceived(dare('RECV01', 'game-2', 1240)));
    act(() => (within(profile()).getByTestId('profile-challenges').querySelector('[data-testid="challenge-row"]') as HTMLAnchorElement).click());
    const player = await screen.findByTestId('profile-player');
    expect(within(player).getByTestId('challenge-target').textContent).toBe('Beat 1,240');
    act(() => within(player).getByRole('button', { name: BACK_TO_PROFILE }).click());
    await waitFor(() => expect(screen.queryByTestId('profile-player')).toBeNull());
    act(() => (within(profile()).getAllByTestId('history-row')[0] as HTMLAnchorElement).click());
    const plain = await screen.findByTestId('profile-player');
    expect(within(plain).queryByTestId('challenge-target')).toBeNull();
  });

  it('shows the challenges of a guest with no runs yet, and Clear my history takes them too', () => {
    const history = played([]);
    const { profile, list, challenges } = mount(history, (store) => void store.addReceived(dare('RECV01', 'game-1', 9)));
    expect(within(profile()).getByTestId('profile-empty')).toBeDefined();
    expect(list()).not.toBeNull();
    act(() => within(profile()).getByRole('button', { name: CLEAR_HISTORY }).click());
    expect(within(profile()).getByTestId('profile-confirm').textContent).toContain('challenges');
    act(() => within(profile()).getByRole('button', { name: CLEAR_CONFIRM.yes }).click());
    expect(challenges.list()).toEqual([]);
    expect(list()).toBeNull();
  });

  it('challengeLine says each case in a few words; profileChallenges keeps catalog games only', () => {
    expect(challengeLine({ kind: 'sent', id: 'a', game: 'g', target: 1240, at: 1 })).toBe('Your 1,240, sent to a friend');
    expect(challengeLine({ kind: 'received', id: 'a', game: 'g', target: 1240, issuedAt: 1, at: 1, tries: 0 })).toBe('A friend’s 1,240, not played yet');
    expect(challengeLine({ kind: 'received', id: 'a', game: 'g', target: 0, issuedAt: 1, at: 1, tries: 2, best: 0 })).toBe('A friend’s 0, tied');
    expect(profileChallenges([{ kind: 'sent', id: 'a', game: 'nope', target: 1, at: 1 }], CATALOG)).toEqual([]);
  });
});
