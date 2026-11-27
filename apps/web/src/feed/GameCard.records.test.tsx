import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord, RecordClaimAnswer } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { CreatorContext, type CreatorActions } from '../social/CreatorLine';
import type { SocialSource } from '../social/creators';
import type { ShareEnv } from '../social/share';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { GameCard, type GameCardProps } from './GameCard';

// v2.0 step 23: the game's replay-verified record on the feed card, in jsdom (the GameCard.challenge pattern: the game side is
// spoken for with MessageEvents whose `source` is the frame's window). The record source is a fake: the reads, whether the
// device is an account, and the claim (the server's replay is the api's own test).

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' };
const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };
const RUN = { seed: 0, ticks: 600, log: [{ tick: 3, input: { kind: 'tap', x: 10, y: 10 } }] };

function source(record: GameRecord | null, options: { account?: boolean; claim?: (game: string, score: number, run: unknown) => Promise<RecordClaimAnswer> } = {}) {
  const claims: Array<{ game: string; score: number; run: unknown }> = [];
  const src: RecordSource = {
    records: vi.fn(async (ids: readonly string[]) => new Map(record && ids.includes(record.game) ? [[record.game, record]] : [])),
    account: async () => options.account ?? true,
    claim: async (game, score, run) => {
      claims.push({ game, score, run });
      return options.claim ? options.claim(game, score, run) : { ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } };
    },
  };
  return { src, claims };
}

function mount(props: Partial<GameCardProps> & { records: RecordSource | null }, actions?: CreatorActions) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  const copied: string[] = [];
  const share: ShareEnv = { writeText: async (text) => void copied.push(text) };
  const card0 = (
    <GameCard
      entry={ENTRY}
      gamesOrigin={GAMES}
      previewEnv={{ reducedMotion: false, saveData: false }}
      perf={perf}
      events={events}
      history={createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t })}
      challenges={createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
      share={share}
      social={null}
      {...props}
    />
  );
  const utils = render(actions ? <CreatorContext.Provider value={actions}>{card0}</CreatorContext.Provider> : card0);
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow;
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(() => {});
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win })));
  const press = (name: string) => act(() => within(card).getByRole('button', { name }).click());
  const start = () => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    press('Play');
  };
  const over = async (score: number, run: unknown = RUN) => {
    t += 3000;
    if (run) fromGame({ type: 'sap:event', name: 'run', data: run });
    fromGame({ type: 'sap:over', score, seconds: 10 });
    await act(async () => {
      await Promise.resolve();
    });
  };
  return { card, fromGame, press, start, over, copied, unmount: utils.unmount };
}

beforeEach(() => resetAppRecords());
afterEach(() => vi.restoreAllMocks());

describe('GameCard: the record (v2.0 step 23)', () => {
  it('shows "Best · @sam · 1,300" as a lime tag on the panel’s shoulder; a tap offers the holder’s page and Beat 1,300', async () => {
    const open = vi.fn();
    const actions: CreatorActions = { follows: { has: () => false, toggle: () => {}, subscribe: () => () => {}, version: () => 0 } as unknown as CreatorActions['follows'], account: null, open, signIn: () => {} };
    const { src } = source(SAM);
    const { card } = mount({ records: src }, actions);
    const tag = await within(card).findByTestId('record-tag-button');
    expect(tag.textContent).toBe('Best · @sam · 1,300');
    expect(tag.classList.contains('tag'), 'lime marks a state').toBe(true);
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelectorAll('.btn--primary'), 'no pink added').toHaveLength(1);
    act(() => tag.click());
    expect(within(card).getByTestId('record-tag-holder').textContent).toBe('@sam’s page');
    expect(within(card).getByTestId('record-tag-arm').textContent).toBe('Beat 1,300');
    act(() => within(card).getByTestId('record-tag-holder').click());
    expect(open).toHaveBeenCalledWith('sam');
  });

  it('a game under the gate (no record in the answer) shows no tag; no source, no tag', async () => {
    const { src } = source(null);
    const { card } = mount({ records: src });
    await waitFor(() => expect(src.records).toHaveBeenCalledWith(['dune-dash']));
    expect(within(card).queryByTestId('record-tag')).toBeNull();
  });

  it('Beat 1,300 arms the challenge and plays: the target under the live score; a run under it says the record stands', async () => {
    const { src, claims } = source(SAM);
    const { card, fromGame, over } = mount({ records: src });
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    const tag = await within(card).findByTestId('record-tag-button');
    act(() => tag.click());
    await act(async () => within(card).getByTestId('record-tag-arm').click());
    expect(card.getAttribute('data-phase')).toBe('playing');
    fromGame({ type: 'sap:score', score: 200 });
    expect(within(card).getByTestId('record-goal').textContent).toBe('Beat the best · 1,300');
    await over(980);
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    const lines = within(card).getByTestId('record-result');
    expect(lines.getAttribute('data-outcome')).toBe('stands');
    expect(lines.textContent).toContain('@sam’s 1,300 still stands.');
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
    expect(claims).toEqual([]);
  });

  it('an account’s run over the record: "You did it!", New record, the claim carries the run, the tag reads Best · you', async () => {
    const { src, claims } = source(SAM);
    const { card, start, over } = mount({ records: src });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(1340);
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('fell'));
    expect(claims).toEqual([{ game: 'dune-dash', score: 1340, run: RUN }]);
    expect(within(card).getByTestId('result-title').textContent).toBe('You did it!');
    expect(within(card).getByTestId('new-record').textContent).toBe('New record');
    expect(within(card).queryByTestId('new-best')).toBeNull();
    expect(within(card).getByTestId('record-result').textContent).toContain('You beat @sam’s 1,300.');
    await waitFor(() => expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · you · 1,340'));
  });

  it('a run the server would not keep (its replay differs): Game over again, a calm line, the old record stays', async () => {
    const { src } = source(SAM, { claim: async () => ({ ok: false, reason: 'replay' }) });
    const { card, start, over } = mount({ records: src });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(1500);
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('refused'));
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).getByTestId('record-result').textContent).toContain('the record stays as it was');
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
  });

  it('a guest’s run over the record: Game over, how to hold it; nothing sent. A run with no recording takes nothing', async () => {
    const guest = source(SAM, { account: false });
    const one = mount({ records: guest.src });
    await within(one.card).findByTestId('record-tag-button');
    one.start();
    await one.over(2000);
    await waitFor(() => expect(within(one.card).getByTestId('record-result').getAttribute('data-outcome')).toBe('guest'));
    expect(within(one.card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(one.card).getByTestId('record-result').textContent).toContain('Sign in on your profile to hold the record.');
    expect(guest.claims).toEqual([]);
    one.unmount();
    const v1 = source(SAM);
    const two = mount({ records: v1.src });
    await within(two.card).findByTestId('record-tag-button');
    two.start();
    await two.over(2000, null);
    expect(within(two.card).queryByTestId('record-result')).toBeNull();
    expect(within(two.card).getByTestId('result-title').textContent).toBe('Game over');
    expect(v1.claims).toEqual([]);
  });

  it('the player’s own record reads Best · you, and offers a friend challenged to beat it', async () => {
    const mine: GameRecord = { ...SAM, holder: { handle: 'robin_r', house: false }, mine: true, score: 1340 };
    const { src } = source(mine);
    const { card, copied } = mount({ records: src });
    const tag = await within(card).findByTestId('record-tag-button');
    expect(tag.textContent).toBe('Best · you · 1,340');
    act(() => tag.click());
    expect(within(card).queryByTestId('record-tag-arm')).toBeNull();
    await act(async () => within(card).getByTestId('record-tag-challenge').click());
    await waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toContain('c=v1.dune-dash.1340.');
  });

  it('step 24 (the lead’s check of step 23), step 25: the leaderboard’s "N of M players beat this score" is left out when the record falls; where it stands the next rung from the same leaderboard is the line', async () => {
    // The server's answer for any score (a stand-in: its numbers are not the point, only whether the line is shown).
    const social = { scoreRank: vi.fn(async () => ({ players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } })) } as unknown as SocialSource;
    const fell = source(SAM);
    const one = mount({ records: fell.src, social });
    await within(one.card).findByTestId('record-tag-button');
    one.start();
    await one.over(1340);
    await waitFor(() => expect(within(one.card).getByTestId('record-result').getAttribute('data-outcome')).toBe('fell'));
    await waitFor(() => expect(social.scoreRank).toHaveBeenCalledWith('dune-dash', 1340));
    await act(async () => {
      await Promise.resolve();
    });
    expect(within(one.card).getByTestId('result-title').textContent).toBe('You did it!');
    expect(within(one.card).queryByTestId('score-rank'), 'no contradiction under "New record"').toBeNull();
    one.unmount();
    resetAppRecords();
    const stands = source(SAM);
    const two = mount({ records: stands.src, social });
    await within(two.card).findByTestId('record-tag-button');
    two.start();
    await two.over(40);
    await waitFor(() => expect(social.scoreRank).toHaveBeenCalledWith('dune-dash', 40));
    await waitFor(() => expect(within(two.card).getByTestId('record-result').textContent).toContain('Next rung: top 10 at 980.'));
    expect(within(two.card).getByTestId('record-result').getAttribute('data-outcome')).toBe('stands');
    expect(within(two.card).queryByTestId('score-rank'), 'the rung is the leaderboard’s line here').toBeNull();
    two.unmount();
    resetAppRecords();
    // A game with no record to show (under the gate): the leaderboard's line as before.
    const none = source(null);
    const three = mount({ records: none.src, social });
    await waitFor(() => expect(none.src.records).toHaveBeenCalled());
    three.start();
    await three.over(40);
    expect((await within(three.card).findByTestId('score-rank')).textContent).toBe('21 of 25 players beat this score.');
    expect(within(three.card).queryByTestId('record-result')).toBeNull();
  });

  it('reads the record once the card is on screen (not while it waits off screen)', async () => {
    const { src } = source(SAM);
    mount({ records: src, active: false });
    await act(async () => {
      await Promise.resolve();
    });
    expect(src.records).not.toHaveBeenCalled();
  });
});

// The SocialSource type keeps the props' shape honest (most tests pass `social={null}`; the rank test a stand-in).
export type { SocialSource };
