import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord, RecordClaimAnswer } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import type { SocialSource } from '../social/creators';
import type { ShareEnv } from '../social/share';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { GameCard, type GameCardProps } from './GameCard';

// v2.0 step 25 (`myfrh3b`): the result sticker v2, the box's two states. The best score STANDS: "Game over", the score as the
// one figure, "New best" only for the player's own best, "Next rung: top 10 at 980." then "@sam’s 1,300 still stands." and the
// holder's tag. The best score is BEATEN: "You did it!" in the win green with "New best score", "You beat @sam’s 1,300.", the
// tag "Best · you · 1,340" (global best scores, 2026-12-08: the words say "best score", never "record").
// ("Remix this", step 22's door into Studio, went with the engine: branch app-without-engine.)
// No Play again or Next on screen (the keyboard's quiet pair only). jsdom, the
// GameCard.records pattern (the game side spoken for with MessageEvents from the frame's window).

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };
const LADDER = { players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } };

function source(record: GameRecord | null, options: { account?: boolean; claim?: () => Promise<RecordClaimAnswer> } = {}): RecordSource {
  return {
    records: vi.fn(async (ids: readonly string[]) => new Map(record && ids.includes(record.game) ? [[record.game, record]] : [])),
    account: async () => options.account ?? true,
    claim: async (game, score) => (options.claim ? options.claim() : { ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } }),
  };
}

function mount(props: Partial<GameCardProps> & { records: RecordSource | null }) {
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
  const utils = render(card0);
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow;
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(() => {});
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const press = (name: string) => act(() => within(card).getByRole('button', { name }).click());
  const start = () => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    press('Play');
  };
  const over = async (score: number) => {
    t += 3000;
    fromGame({ type: 'sap:score', score });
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
  it('the best stands: Game over, the score, the next rung then the best that stands, the holder’s tag; no leaderboard count, no win green', async () => {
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

  it('the rungs climb: top 3 past the top 10, then the best score itself (always a reachable target, the figure named once)', async () => {
    const social = { scoreRank: vi.fn(async () => LADDER) } as unknown as SocialSource;
    const one = mount({ records: source(SAM), social });
    await within(one.card).findByTestId('record-tag-button');
    one.start();
    await one.over(1000);
    await waitFor(() => expect(lineTexts(one.card)).toEqual(['Next rung: top 3 at 1,200.', '@sam’s 1,300 still stands.']));
    one.unmount();
    // No leaderboard yet (under 20 players, or offline): the best score is the next rung.
    const two = mount({ records: source(SAM) });
    await within(two.card).findByTestId('record-tag-button');
    two.start();
    await two.over(1250);
    expect(lineTexts(two.card)).toEqual(['Next rung: the best score.', '@sam’s 1,300 still stands.']);
  });

  it('the player’s own best standing: no rung above the top, the best named as theirs', async () => {
    const mine: GameRecord = { ...SAM, holder: { handle: 'robin_r', house: false }, mine: true, score: 1340 };
    const { card, start, over } = mount({ records: source(mine) });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(500);
    expect(lineTexts(card)).toEqual(['Your 1,340 is still the best score.']);
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · you · 1,340');
  });

  it('"New best" only for the player’s own best, beside Game over while the best score stands', async () => {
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
    expect(lineTexts(card)).toEqual(['Next rung: the best score.', '@sam’s 1,300 still stands.']);
    press('Play again');
    await over(600);
    expect(within(card).queryByTestId('new-best'), 'under the best: no tag').toBeNull();
  });

  it('the best beaten: You did it! in the win green, New best score (never New best), You beat @sam’s 1,300, Best · you · 1,340', async () => {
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
    expect(within(card).getByTestId('new-record').textContent).toBe('New best score');
    expect(within(card).queryByTestId('new-best'), 'the best score’s tag in the best’s place').toBeNull();
    expect(lineTexts(card)).toEqual(['You beat @sam’s 1,300.']);
  });

  it('a game with no best score (under 20 plays, or no score): the plain result, no best-score lines', async () => {
    const { card, start, over } = mount({ records: source(null) });
    start();
    await over(80);
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).queryByTestId('record-result')).toBeNull();
  });

  it('the result’s own row: Challenge a friend alone (Remix this game is the end card’s since 2026-12-16), and the keyboard’s quiet Play again and Next', async () => {
    const { card, start, over } = mount({ records: source(SAM) });
    await within(card).findByTestId('record-tag-button');
    start();
    await over(640);
    const actions = within(card).getByTestId('over').querySelector('.card__result-actions');
    const buttons = [...(actions?.querySelectorAll('button:not(.card__quiet)') ?? [])].map((b) => b.getAttribute('data-testid'));
    expect(buttons).toEqual(['challenge-send']);
    expect(within(card).queryByTestId('remix-this')).toBeNull();
    for (const name of ['Play again', 'Next']) expect(within(card).getByRole('button', { name }).classList.contains('card__quiet')).toBe(true);
  });
});
