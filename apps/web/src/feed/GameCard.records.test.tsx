import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BestReportAnswer, GameRecord, RecordClaimAnswer } from '@sap/shared';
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

// v2.0 step 23, global best scores since 2026-12-08: the game's best score on the feed card, in jsdom (the GameCard.challenge
// pattern: the game side is spoken for with MessageEvents whose `source` is the frame's window). The record source is a fake:
// the reads, whether the device is an account, and the claim (claim_best's checks are supabase/tests/best_scores.sql's).

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };

function source(
  record: GameRecord | null,
  options: { account?: boolean; claim?: (game: string, score: number, seconds: number) => Promise<RecordClaimAnswer>; report?: (game: string) => Promise<BestReportAnswer> } = {},
) {
  const claims: Array<{ game: string; score: number; seconds: number }> = [];
  const src: RecordSource = {
    records: vi.fn(async (ids: readonly string[]) => new Map(record && ids.includes(record.game) ? [[record.game, record]] : [])),
    account: async () => options.account ?? true,
    claim: async (game, score, seconds) => {
      claims.push({ game, score, seconds });
      return options.claim ? options.claim(game, score, seconds) : { ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } };
    },
    ...(options.report ? { report: options.report } : {}),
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
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const press = (name: string) => act(() => within(card).getByRole('button', { name }).click());
  const start = () => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    press('Play');
  };
  // `seconds` is the game's own word; `playedMs` the time the card's clock sees pass before the over (the app's measure).
  const over = async (score: number, seconds = 10, playedMs = 3000) => {
    t += playedMs;
    fromGame({ type: 'sap:over', score, seconds });
    await act(async () => {
      await Promise.resolve();
    });
  };
  return { card, fromGame, press, start, over, copied, unmount: utils.unmount };
}

beforeEach(() => resetAppRecords());
afterEach(() => vi.restoreAllMocks());

describe('GameCard: the best score (v2.0 step 23, global best scores)', () => {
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

  it('Beat 1,300 arms the challenge and plays: the target under the live score; a run under it says the best stands', async () => {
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

  it('an account’s run over the best: "You did it!", New best score, the claim carries the run’s score and the seconds the app measured, the tag reads Best · you', async () => {
    const { src, claims } = source(SAM);
    const { card, start, over } = mount({ records: src });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(1340, 999, 42_500);
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('fell'));
    expect(claims, 'the play-exit’s secondsPlayed, never the game’s own 999').toEqual([{ game: 'dune-dash', score: 1340, seconds: 42.5 }]);
    expect(within(card).getByTestId('result-title').textContent).toBe('You did it!');
    expect(within(card).getByTestId('new-record').textContent).toBe('New best score');
    expect(within(card).queryByTestId('new-best')).toBeNull();
    expect(within(card).getByTestId('record-result').textContent).toContain('You beat @sam’s 1,300.');
    await waitFor(() => expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · you · 1,340'));
  });

  it('a run the server would not show (no play-start it knew of, offline): Game over again, a calm line, the old best stays', async () => {
    for (const claim of [async (): Promise<RecordClaimAnswer> => ({ ok: false, reason: 'no-run' }), async (): Promise<RecordClaimAnswer> => Promise.reject(new Error('offline'))]) {
      resetAppRecords();
      const { src } = source(SAM, { claim });
      const { card, start, over, unmount } = mount({ records: src });
      await within(card).findByTestId('record-tag-button');
      start();
      await over(1500);
      await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('refused'));
      expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
      expect(within(card).queryByTestId('new-record')).toBeNull();
      expect(within(card).getByTestId('record-result').textContent).toContain('This run wasn’t kept, so the best score stays as it was.');
      expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
      unmount();
    }
  });

  it('a wild jump held for a look: Game over, the held line (never "verified"), the old best stays', async () => {
    const { src } = source(SAM, { claim: async () => ({ ok: false, reason: 'held' }) });
    const { card, start, over } = mount({ records: src });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(9000);
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('held'));
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    const lines = [...within(card).getByTestId('record-result').querySelectorAll('.card__record-line')].map((p) => p.textContent);
    expect(lines).toEqual(['You beat @sam’s 1,300.', 'Big jump! It shows once we’ve had a look.']);
    expect(card.textContent).not.toMatch(/verif|record/i);
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
  });

  it('a guest’s run over the best: Game over, how to hold it; nothing sent', async () => {
    const guest = source(SAM, { account: false });
    const one = mount({ records: guest.src });
    await within(one.card).findByTestId('record-tag-button');
    one.start();
    await one.over(2000);
    await waitFor(() => expect(within(one.card).getByTestId('record-result').getAttribute('data-outcome')).toBe('guest'));
    expect(within(one.card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(one.card).getByTestId('record-result').textContent).toContain('Sign in on your profile to hold the best score.');
    expect(guest.claims).toEqual([]);
  });

  it('the player’s own best reads Best · you, and offers a friend challenged to beat it', async () => {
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

  it('step 24 (the lead’s check of step 23), step 25: the leaderboard’s "N of M players beat this score" is left out when the best falls; where it stands the next rung from the same leaderboard is the line', async () => {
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
    expect(within(one.card).queryByTestId('score-rank'), 'no contradiction under "New best score"').toBeNull();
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
    // A game with no best to show (under the gate): the leaderboard's line as before.
    const none = source(null);
    const three = mount({ records: none.src, social });
    await waitFor(() => expect(none.src.records).toHaveBeenCalled());
    three.start();
    await three.over(40);
    expect((await within(three.card).findByTestId('score-rank')).textContent).toBe('21 of 25 players beat this score.');
    expect(within(three.card).queryByTestId('record-result')).toBeNull();
  });

  it('a signed-in account reports someone else’s best from the tag’s menu: asked in place (Keep it focused), then one calm line; once', async () => {
    const report = vi.fn(async (): Promise<BestReportAnswer> => 'reported');
    const { src } = source(SAM, { report });
    const { card } = mount({ records: src });
    const tag = await within(card).findByTestId('record-tag-button');
    // Offered once the source says the device is an account.
    const note = await within(card).findByTestId('record-tag-note');
    expect(note.getAttribute('role'), 'a polite live region, there before it speaks').toBe('status');
    expect(note.textContent).toBe('');
    act(() => tag.click());
    const pill = await within(card).findByTestId('record-tag-report');
    expect(pill.textContent).toBe('Report this score');
    expect(pill.classList.contains('btn--ghost'), 'a glass pill, never coral').toBe(true);
    act(() => pill.click());
    const ask = within(card).getByTestId('record-tag-ask');
    expect(ask.textContent).toContain('Report this score as not a real run?');
    expect(document.activeElement, 'the safe answer is focused').toBe(within(card).getByTestId('record-tag-keep'));
    act(() => within(card).getByTestId('record-tag-keep').click());
    expect(within(card).queryByTestId('record-tag-ask')).toBeNull();
    expect(report).not.toHaveBeenCalled();
    act(() => tag.click());
    act(() => within(card).getByTestId('record-tag-report').click());
    await act(async () => within(card).getByTestId('record-tag-send').click());
    expect(report).toHaveBeenCalledWith('dune-dash');
    await waitFor(() => expect(within(card).getByTestId('record-tag-note').textContent).toBe('Thanks, we’ll take a look.'));
    act(() => tag.click());
    expect(within(card).queryByTestId('record-tag-report'), 'one report per best').toBeNull();
    expect(within(card).getByTestId('record-tag-arm').textContent).toBe('Beat 1,300');
    expect(card.textContent).not.toMatch(/verif/i);
  });

  it('a report that did not go says so and can go again; the day’s reports spent says so calmly', async () => {
    let answer: () => Promise<BestReportAnswer> = async () => Promise.reject(new Error('offline'));
    const { src } = source(SAM, { report: () => answer() });
    const { card } = mount({ records: src });
    const tag = await within(card).findByTestId('record-tag-button');
    await within(card).findByTestId('record-tag-note');
    act(() => tag.click());
    act(() => within(card).getByTestId('record-tag-report').click());
    await act(async () => within(card).getByTestId('record-tag-send').click());
    await waitFor(() => expect(within(card).getByTestId('record-tag-note').textContent).toBe('That didn’t send. Try again later.'));
    answer = async () => 'limit';
    act(() => tag.click());
    act(() => within(card).getByTestId('record-tag-report').click());
    expect(within(card).getByTestId('record-tag-note').textContent, 'the old line goes while it asks').toBe('');
    await act(async () => within(card).getByTestId('record-tag-send').click());
    await waitFor(() => expect(within(card).getByTestId('record-tag-note').textContent).toBe('That’s a lot of reports for one day. Try again tomorrow.'));
  });

  it('no Report for a guest, on the player’s own best, or where the source takes no report', async () => {
    const report = vi.fn(async (): Promise<BestReportAnswer> => 'reported');
    const guest = mount({ records: source(SAM, { account: false, report }).src });
    const guestTag = await within(guest.card).findByTestId('record-tag-button');
    await act(async () => {
      await Promise.resolve();
    });
    act(() => guestTag.click());
    expect(within(guest.card).queryByTestId('record-tag-report')).toBeNull();
    guest.unmount();
    resetAppRecords();
    const mine = mount({ records: source({ ...SAM, mine: true, score: 1340 }, { report }).src });
    const mineTag = await within(mine.card).findByTestId('record-tag-button');
    await act(async () => {
      await Promise.resolve();
    });
    act(() => mineTag.click());
    expect(within(mine.card).queryByTestId('record-tag-report')).toBeNull();
    mine.unmount();
    resetAppRecords();
    const none = mount({ records: source(SAM).src });
    const noneTag = await within(none.card).findByTestId('record-tag-button');
    act(() => noneTag.click());
    expect(within(none.card).queryByTestId('record-tag-report')).toBeNull();
    expect(within(none.card).queryByTestId('record-tag-note')).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('the result’s tag of a best that stands offers Report too', async () => {
    const report = vi.fn(async (): Promise<BestReportAnswer> => 'hidden');
    const { src } = source(SAM, { report });
    const { card, start, over } = mount({ records: src });
    await within(card).findByTestId('record-tag-button');
    await within(card).findByTestId('record-tag-note');
    start();
    await over(40);
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('stands'));
    act(() => within(card).getByTestId('result-record-tag-button').click());
    act(() => within(card).getByTestId('result-record-tag-report').click());
    await act(async () => within(card).getByTestId('result-record-tag-send').click());
    await waitFor(() => expect(within(card).getByTestId('result-record-tag-note').textContent, 'a report never says it hid the best').toBe('Thanks, we’ll take a look.'));
  });

  it('reads the best once the card is on screen (not while it waits off screen)', async () => {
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
