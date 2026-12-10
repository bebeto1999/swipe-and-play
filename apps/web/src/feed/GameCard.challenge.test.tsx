import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeChallenge, type Challenge } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { CHALLENGE_A_FRIEND, CHALLENGE_BACK } from '../social/challengeLink';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { LINK_COPIED, type ShareEnv } from '../social/share';
import { named, testTracker } from '../test/events';
import { GameCard, rankLine, type GameCardProps } from './GameCard';
import type { SocialSource } from '../social/creators';

// Friend challenges on the card (step 31), in jsdom: the game side is spoken for with MessageEvents
// whose `source` is the frame's window (the GameCard.test pattern; a build's come from origin 'null').

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const BUILD: CatalogEntry = { id: 'pop-parade', template: 'html5', source: 'submitted', title: 'Pop Parade', creator: 'Kite Lab', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' };
const DARE: Challenge = { game: 'dune-dash', target: 1240, id: 'Ab3_x-', issuedAt: 1_763_500_000_000 };

function mount(props: Partial<GameCardProps> = {}) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  const history = props.history ?? createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t });
  const challenges = props.challenges ?? createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t });
  const copied: string[] = [];
  const share: ShareEnv = { writeText: async (text) => void copied.push(text) };
  const entry = props.entry ?? ENTRY;
  const utils = render(<GameCard entry={entry} gamesOrigin={GAMES} previewEnv={{ reducedMotion: false, saveData: false }} perf={perf} events={events} history={history} challenges={challenges} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} share={share} {...props} />);
  const card = screen.getByTestId('game-card');
  const iframe = document.querySelector('iframe');
  const win = iframe?.contentWindow;
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(() => {});
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const button = (name: string) => within(card).getByRole('button', { name });
  const press = (name: string) => act(() => button(name).click());
  const over = (score: number) => {
    t += 3000;
    fromGame({ type: 'sap:over', score, seconds: 3 });
  };
  const start = () => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    press('Play');
  };
  return { ...utils, card, events, history, challenges, copied, fromGame, button, press, over, start };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GameCard: a friend’s challenge (step 31)', () => {
  it('shows the target as a small lime sticker on the card, and under the live score during the run', () => {
    const { card, start, fromGame } = mount({ challenge: DARE });
    const target = within(card).getByTestId('challenge-target');
    expect(target.textContent).toBe('Beat 1,240');
    expect(target.classList.contains('tag'), 'lime marks a state; Play stays the one pink fill').toBe(true);
    expect(card.querySelectorAll('.btn--primary')).toHaveLength(1);
    start();
    fromGame({ type: 'sap:score', score: 300 });
    expect(within(card).getByTestId('score').textContent).toBe('300');
    expect(within(card).getByTestId('challenge-goal').textContent).toBe('Beat 1,240');
  });

  it('ignores a challenge for another game', () => {
    const { card } = mount({ challenge: { ...DARE, game: 'neon-metronome' } });
    expect(within(card).queryByTestId('challenge-target')).toBeNull();
  });

  it('says how each run did, logs it and keeps the try: beat, then tied and missed after Play again (the challenge stays)', () => {
    const { card, start, over, press, events, challenges } = mount({ challenge: DARE });
    start();
    over(1300);
    const result = within(card).getByTestId('challenge-result');
    expect(result.getAttribute('data-outcome')).toBe('beat');
    expect(result.textContent).toBe('You beat your friend’s 1,240.');
    expect(within(within(card).getByTestId('over')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Play again', 'Next', CHALLENGE_BACK]);

    press('Play again');
    expect(within(card).queryByTestId('challenge-result'), 'gone with the result').toBeNull();
    expect(within(card).getByTestId('challenge-goal').textContent, 'Play again keeps the challenge').toBe('Beat 1,240');
    over(1240);
    expect(within(card).getByTestId('challenge-result').textContent).toBe('You tied your friend’s 1,240.');
    press('Play again');
    over(900);
    expect(within(card).getByTestId('challenge-result').getAttribute('data-outcome')).toBe('missed');
    expect(within(card).getByTestId('challenge-result').textContent).toBe('Not this time: your friend’s 1,240 still stands.');

    expect(named(events.recent(), 'challenge').map((e) => [e.game, e.template, e.data])).toEqual([
      ['dune-dash', 'runner', { act: 'beat', target: 1240, score: 1300 }],
      ['dune-dash', 'runner', { act: 'tied', target: 1240, score: 1240 }],
      ['dune-dash', 'runner', { act: 'missed', target: 1240, score: 900 }],
    ]);
    expect(challenges.get('received', DARE.id)).toMatchObject({ kind: 'received', tries: 3, best: 1300, target: 1240 });
  });

  it('a target of 0: a run at 0 ties it, any point beats it', () => {
    const zero = { ...DARE, target: 0 };
    const { card, start, over, press } = mount({ challenge: zero });
    expect(within(card).getByTestId('challenge-target').textContent).toBe('Beat 0');
    start();
    over(0);
    expect(within(card).getByTestId('challenge-result').getAttribute('data-outcome')).toBe('tied');
    press('Play again');
    over(1);
    expect(within(card).getByTestId('challenge-result').getAttribute('data-outcome')).toBe('beat');
  });

  it('Challenge back hands on a new challenge with the run’s score: the link copied, Link copied on the card, the send logged and kept', async () => {
    const { card, start, over, copied, events, challenges } = mount({ challenge: DARE });
    start();
    over(1300);
    await act(async () => within(card).getByRole('button', { name: CHALLENGE_BACK }).click());
    expect(copied).toHaveLength(1);
    const url = new URL(copied[0] ?? '');
    expect(url.searchParams.get('g')).toBe('dune-dash');
    expect(url.searchParams.get('s')).toBe('challenge');
    const read = decodeChallenge(url.searchParams.get('c'), 'dune-dash');
    expect(read.ok && read.challenge.target, 'the new score').toBe(1300);
    expect(read.ok && read.challenge.id).not.toBe(DARE.id);
    expect(within(card).getByTestId('share-note').textContent).toBe(LINK_COPIED);
    expect(named(events.recent(), 'challenge').at(-1)?.data).toEqual({ act: 'sent', target: 1300, via: 'link' });
    expect(challenges.list().map((r) => `${r.kind}:${r.target}`).sort()).toEqual(['received:1240', 'sent:1300']);
  });

  it('offers Challenge a friend after any engine game’s run, a score of 0 included, without a received challenge', async () => {
    const { card, start, over, copied } = mount();
    expect(within(card).queryByTestId('challenge-target')).toBeNull();
    start();
    over(0);
    const send = within(within(card).getByTestId('over')).getByRole('button', { name: CHALLENGE_A_FRIEND });
    expect(send.classList.contains('btn--ghost'), 'a ghost: Play again keeps the pink').toBe(true);
    expect(within(card).queryByTestId('challenge-result')).toBeNull();
    await act(async () => send.click());
    const read = decodeChallenge(new URL(copied[0] ?? '').searchParams.get('c'), 'dune-dash');
    expect(read.ok && read.challenge.target).toBe(0);
  });

  it('a third-party build offers none until it sent a live score (sap:score); then its runs and history do', () => {
    const history = createHistoryStore({ storage: null, owner: () => 'guest-1' });
    const quiet = mount({ entry: BUILD, history });
    quiet.start();
    quiet.over(0);
    expect(within(quiet.card).getByTestId('over')).toBeDefined();
    expect(within(within(quiet.card).getByTestId('over')).queryByRole('button', { name: CHALLENGE_A_FRIEND }), 'only the bridge’s required over score: not a game that keeps score').toBeNull();
    expect(history.get('pop-parade')?.scored).toBeUndefined();
    quiet.press('Play again');
    quiet.fromGame({ type: 'sap:score', score: 2 });
    quiet.over(2);
    expect(within(within(quiet.card).getByTestId('over')).getByRole('button', { name: CHALLENGE_A_FRIEND })).toBeDefined();
    expect(history.get('pop-parade')?.scored, 'remembered for the profile and later runs').toBe(true);
    quiet.unmount();

    // A new card of the same build: a run without a live score still offers one, from the history.
    const later = mount({ entry: BUILD, history });
    later.start();
    later.over(0);
    expect(within(within(later.card).getByTestId('over')).getByRole('button', { name: CHALLENGE_A_FRIEND })).toBeDefined();
  });

  it('a dismissed share sheet sends nothing and keeps nothing', async () => {
    const challenges = createChallengesStore({ storage: null, owner: () => 'guest-1' });
    const { card, start, over, events } = mount({ challenges, share: { share: () => Promise.reject(Object.assign(new Error('no'), { name: 'AbortError' })) } });
    start();
    over(5);
    await act(async () => within(within(card).getByTestId('over')).getByRole('button', { name: CHALLENGE_A_FRIEND }).click());
    expect(named(events.recent(), 'challenge').map((e) => e.data)).toEqual([{ act: 'sent', target: 5, via: 'native', cancelled: true }]);
    expect(challenges.list()).toEqual([]);
    expect(within(card).getByTestId('share-note').textContent).toBe('');
  });
});

describe('GameCard: the rail’s Share sheet (2026-12-09: Challenge a friend moved into it)', () => {
  const rail = (card: HTMLElement) => within(card).getByRole('list', { name: 'Actions' });
  /** Opens the rail's Share sheet; returns it. */
  const openShare = (card: HTMLElement) => {
    act(() => within(rail(card)).getByRole('button', { name: 'Share' }).click());
    return screen.getByRole('dialog', { name: 'Share' });
  };

  it('no score yet: the link alone (copied here, tracked as share), no Challenge a friend', async () => {
    const { card, copied, events } = mount();
    const sheet = openShare(card);
    expect(within(sheet).queryByRole('button', { name: CHALLENGE_A_FRIEND })).toBeNull();
    await act(async () => within(sheet).getByRole('button', { name: 'Copy link' }).click());
    expect(new URL(copied[0] ?? '').searchParams.get('s')).toBe('share');
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'link' });
    expect(named(events.recent(), 'challenge')).toEqual([]);
  });

  it('with a best on this game: a challenge to beat it; on the result: this run’s score', async () => {
    const history = createHistoryStore({ storage: null, owner: () => 'guest-1' });
    history.started('dune-dash');
    history.ended('dune-dash', { seconds: 20, score: 900, held: true, scored: true });
    const { card, copied, events, start, over } = mount({ history });
    let sheet = openShare(card);
    expect(within(sheet).getByRole('button', { name: CHALLENGE_A_FRIEND }).textContent).toContain('They get your 900 to beat.');
    await act(async () => within(sheet).getByRole('button', { name: CHALLENGE_A_FRIEND }).click());
    const best = decodeChallenge(new URL(copied[0] ?? '').searchParams.get('c'), 'dune-dash');
    expect(best.ok && best.challenge.target).toBe(900);
    start();
    over(450);
    sheet = openShare(card);
    await act(async () => within(sheet).getByRole('button', { name: CHALLENGE_A_FRIEND }).click());
    const run = decodeChallenge(new URL(copied[1] ?? '').searchParams.get('c'), 'dune-dash');
    expect(run.ok && run.challenge.target).toBe(450);
    expect(named(events.recent(), 'challenge').map((e) => e.data)).toEqual([
      { act: 'sent', target: 900, via: 'link' },
      { act: 'sent', target: 450, via: 'link' },
    ]);
    expect(named(events.recent(), 'share')).toEqual([]);
  });

  it('a third-party build that never sent a live score has no score to beat: the sheet offers the link alone', async () => {
    const { card, start, over, copied } = mount({ entry: BUILD });
    start();
    over(3);
    const sheet = openShare(card);
    expect(within(sheet).queryByRole('button', { name: CHALLENGE_A_FRIEND })).toBeNull();
    await act(async () => within(sheet).getByRole('button', { name: 'Copy link' }).click());
    expect(new URL(copied[0] ?? '').searchParams.get('c')).toBeNull();
  });
});

describe('GameCard: how many players beat the score (v1.1 step 3)', () => {
  it('says it under the score when the server knows (20 players and more), and asks again for the next run', async () => {
    const scoreRank = vi.fn(async (_game: string, score: number) => (score > 100 ? { players: 25, beaten: 3 } : null));
    const { card, start, over, press } = mount({ social: { scoreRank } as unknown as SocialSource });
    start();
    over(150);
    await act(async () => {});
    expect(scoreRank).toHaveBeenCalledWith('dune-dash', 150);
    expect(within(card).getByTestId('score-rank').textContent).toBe(rankLine({ players: 25, beaten: 3 }));
    expect(within(card).getByTestId('score-rank').textContent).toBe('3 of 25 players beat this score.');
    press('Play again');
    over(40);
    await act(async () => {});
    expect(scoreRank).toHaveBeenLastCalledWith('dune-dash', 40);
    expect(within(card).queryByTestId('score-rank')).toBeNull();
  });

  it('says nothing without a server; the line for a score nobody beat', () => {
    const { card, start, over } = mount({ social: null });
    start();
    over(150);
    expect(within(card).queryByTestId('score-rank')).toBeNull();
    expect(rankLine({ players: 1240, beaten: 0 })).toBe('None of 1,240 players beat this score.');
    expect(rankLine({ players: 12_480, beaten: 1_500 }), 'a sentence keeps whole numbers').toBe('1,500 of 12,480 players beat this score.');
  });
});
