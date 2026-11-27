import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord, RecordClaimAnswer } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { REMIX_DOOR_COPY, RemixContext, type RemixActions } from '../create/remixStart';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import type { SocialSource } from '../social/creators';
import type { ShareEnv } from '../social/share';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { GameCard, type GameCardProps } from './GameCard';

// v2.0 step 25 (`myfrh3b`): the result sticker v2, the box's two states. The record STANDS: "Game over", the score as the one
// figure, "New best" only for the player's own best, "Next rung: top 10 at 980." then "@sam’s 1,300 still stands." and the
// holder's tag. The record is BEATEN: "You did it!" in the win green with "New record", "You beat @sam’s 1,300.", the tag
// "Best · you · 1,340". "Remix this" under Challenge a friend is step 22's door (behind the gate: only with a RemixContext),
// dimmed with its reason on a no-remix game. No Play again or Next on screen (the keyboard's quiet pair only). jsdom, the
// GameCard.records pattern (the game side spoken for with MessageEvents from the frame's window).

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' };
const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };
const RUN = { seed: 0, ticks: 600, log: [{ tick: 3, input: { kind: 'tap', x: 10, y: 10 } }] };
const LADDER = { players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } };

function source(record: GameRecord | null, options: { account?: boolean; claim?: () => Promise<RecordClaimAnswer> } = {}): RecordSource {
  return {
    records: vi.fn(async (ids: readonly string[]) => new Map(record && ids.includes(record.game) ? [[record.game, record]] : [])),
    account: async () => options.account ?? true,
    claim: async (game, score) => (options.claim ? options.claim() : { ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } }),
  };
}

function mount(props: Partial<GameCardProps> & { records: RecordSource | null }, remix?: RemixActions | null) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  const share: ShareEnv = { writeText: async () => undefined };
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
      tutorial={null}
      {...props}
    />
  );
  const utils = render(remix !== undefined ? <RemixContext.Provider value={remix}>{card0}</RemixContext.Provider> : card0);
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
    fromGame({ type: 'sap:score', score });
    if (run) fromGame({ type: 'sap:event', name: 'run', data: run });
    fromGame({ type: 'sap:over', score, seconds: 10 });
    await act(async () => {
      await Promise.resolve();
    });
  };
  return { card, fromGame, press, start, over, unmount: utils.unmount };
}

const lineTexts = (card: HTMLElement) => [...within(card).getByTestId('record-result').querySelectorAll('.card__record-line')].map((p) => p.textContent);

beforeEach(() => resetAppRecords());
afterEach(() => vi.restoreAllMocks());

describe('GameCard: the result sticker v2 (v2.0 step 25)', () => {
  it('the record stands: Game over, the score, the next rung then the record that stands, the holder’s tag; no leaderboard count, no win green', async () => {
    const social = { scoreRank: vi.fn(async () => LADDER) } as unknown as SocialSource;
    const { card, start, over } = mount({ records: source(SAM), social });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(640);
    await waitFor(() => expect(lineTexts(card)).toEqual(['Next rung: top 10 at 980.', '@sam’s 1,300 still stands.']));
    const title = within(card).getByTestId('result-title');
    expect(title.textContent).toBe('Game over');
    expect(title.classList.contains('card__result-title--win')).toBe(false);
    expect(within(card).getByTestId('over').querySelector('.card__figure')?.textContent, 'the score is the one figure').toBe('640');
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
    expect(within(card).queryByTestId('new-best'), 'a first score is never a new best').toBeNull();
    expect(within(card).queryByTestId('new-record')).toBeNull();
    expect(within(card).queryByTestId('score-rank')).toBeNull();
  });

  it('the rungs climb: top 3 past the top 10, then the record itself (always a reachable target, the figure named once)', async () => {
    const social = { scoreRank: vi.fn(async () => LADDER) } as unknown as SocialSource;
    const one = mount({ records: source(SAM), social });
    await within(one.card).findByTestId('record-tag-button');
    one.start();
    await one.over(1000);
    await waitFor(() => expect(lineTexts(one.card)).toEqual(['Next rung: top 3 at 1,200.', '@sam’s 1,300 still stands.']));
    one.unmount();
    // No leaderboard yet (under 20 players, or offline): the record is the next rung.
    const two = mount({ records: source(SAM) });
    await within(two.card).findByTestId('record-tag-button');
    two.start();
    await two.over(1250);
    expect(lineTexts(two.card)).toEqual(['Next rung: the record.', '@sam’s 1,300 still stands.']);
  });

  it('the player’s own record standing: no rung above the top, the record named as theirs', async () => {
    const mine: GameRecord = { ...SAM, holder: { handle: 'robin_r', house: false }, mine: true, score: 1340 };
    const { card, start, over } = mount({ records: source(mine) });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(500);
    expect(lineTexts(card)).toEqual(['Your 1,340 is still the record.']);
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · you · 1,340');
  });

  it('"New best" only for the player’s own best, beside Game over while the record stands', async () => {
    const { card, start, over, press } = mount({ records: source(SAM) });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(500);
    expect(within(card).queryByTestId('new-best')).toBeNull();
    press('Play again');
    await over(700);
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).getByTestId('new-best').textContent).toBe('New best');
    expect(within(card).queryByTestId('new-record')).toBeNull();
    expect(lineTexts(card)).toEqual(['Next rung: the record.', '@sam’s 1,300 still stands.']);
    press('Play again');
    await over(600);
    expect(within(card).queryByTestId('new-best'), 'under the best: no tag').toBeNull();
  });

  it('the record beaten: You did it! in the win green, New record (never New best), You beat @sam’s 1,300, Best · you · 1,340', async () => {
    const { card, start, over, press } = mount({ records: source(SAM) });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(900);
    press('Play again');
    await over(1340);
    await waitFor(() => expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · you · 1,340'));
    const title = within(card).getByTestId('result-title');
    expect(title.textContent).toBe('You did it!');
    expect(title.classList.contains('card__result-title--win'), 'the engine’s win green').toBe(true);
    expect(within(card).getByTestId('new-record').textContent).toBe('New record');
    expect(within(card).queryByTestId('new-best'), 'the record’s tag in the best’s place').toBeNull();
    expect(lineTexts(card)).toEqual(['You beat @sam’s 1,300.']);
  });

  it('a game with no record (under 20 plays, or no score): the plain result, no record lines', async () => {
    const { card, start, over } = mount({ records: source(null) });
    start();
    await over(80);
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).queryByTestId('record-result')).toBeNull();
  });

  it('Remix this: a ghost under Challenge a friend that opens step 22’s door; no pink added; no Play again or Next on screen', async () => {
    const open = vi.fn();
    const { card, start, over } = mount({ records: source(SAM) }, { open });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(640);
    const actions = within(card).getByTestId('over').querySelector('.card__result-actions');
    const buttons = [...(actions?.querySelectorAll('button:not(.card__quiet)') ?? [])].map((b) => b.getAttribute('data-testid'));
    expect(buttons, 'Remix this right under Challenge a friend').toEqual(['challenge-send', 'remix-this']);
    const pill = within(card).getByTestId('remix-this');
    expect(pill.textContent).toBe('Remix this');
    expect(pill.classList.contains('btn--ghost')).toBe(true);
    expect(pill.getAttribute('aria-disabled')).toBeNull();
    // The keyboard's quiet pair stays the only Play again and Next (seen only while focused).
    for (const name of ['Play again', 'Next']) expect(within(card).getByRole('button', { name }).classList.contains('card__quiet')).toBe(true);
    act(() => pill.click());
    expect(open).toHaveBeenCalledWith(ENTRY);
  });

  it('Remix this on a game whose maker said no: dimmed, a tap says why and opens nothing; with the gate off (no door) there is none', async () => {
    const open = vi.fn();
    const closed = mount({ records: source(null), entry: { ...ENTRY, noRemix: true } }, { open });
    closed.start();
    await closed.over(40);
    const pill = within(closed.card).getByTestId('remix-this');
    expect(pill.getAttribute('aria-disabled')).toBe('true');
    expect(pill.getAttribute('aria-label')).toBe(REMIX_DOOR_COPY.resultNoLabel);
    act(() => pill.click());
    expect(open).not.toHaveBeenCalled();
    expect(within(closed.card).getByText(REMIX_DOOR_COPY.no)).toBeTruthy();
    closed.unmount();
    const off = mount({ records: source(null) });
    off.start();
    await off.over(40);
    expect(within(off.card).queryByTestId('remix-this')).toBeNull();
    off.unmount();
    const nobody = mount({ records: source(null) }, null);
    nobody.start();
    await nobody.over(40);
    expect(within(nobody.card).queryByTestId('remix-this')).toBeNull();
  });
});
