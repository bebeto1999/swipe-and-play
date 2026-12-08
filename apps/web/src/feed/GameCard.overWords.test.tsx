import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_WON_TITLE, OVER_WORDS_EVENT, type GameRecord, type OverWords } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import type { ShareEnv } from '../social/share';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { GameCard, overResultLines, resultTitle, type GameCardProps } from './GameCard';

// The fix after v2.0 step 25: a game that hands the card its over paper's words (`sap:event over-words`; the old engine's
// page did when framed with `host=card`, gone with the merge's step 9) draws only its dim, and this card's result sticker
// carries what the paper said: the game's own win as the head (the fix after step 27: "You
// finished it!" in plain ink; "You did it!" stays the record's) and step 21's progress news ("Your best: 42", "You unlocked the star!", "Next time: level 2"),
// a progression best as the head's "New best" said once. jsdom, the GameCard.result pattern.

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };

function noRecords(record: GameRecord | null = null): RecordSource {
  return {
    records: vi.fn(async (ids: readonly string[]) => new Map(record && ids.includes(record.game) ? [[record.game, record]] : [])),
    account: async () => true,
    claim: async (game, score) => ({ ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } }),
  };
}

function mount(props: Partial<GameCardProps> = {}) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  const share: ShareEnv = { writeText: async () => undefined };
  render(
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
      records={noRecords()}
      {...props}
    />,
  );
  const card = screen.getByTestId('game-card');
  const frame = document.querySelector('iframe');
  const win = frame?.contentWindow;
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(() => {});
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const press = (name: string) => act(() => within(card).getByRole('button', { name }).click());
  const start = () => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    press('Play');
  };
  const over = async (score: number, words?: OverWords | unknown) => {
    t += 3000;
    if (words !== undefined) fromGame({ type: 'sap:event', name: OVER_WORDS_EVENT, data: words });
    fromGame({ type: 'sap:over', score, seconds: 10 });
    await act(async () => {
      await Promise.resolve();
    });
  };
  return { card, frame, start, over, press };
}

const news = (card: HTMLElement) => [...card.querySelectorAll('[data-testid="over-news"] li')].map((li) => [li.getAttribute('data-line'), li.textContent]);

beforeEach(() => resetAppRecords());
afterEach(() => vi.restoreAllMocks());

describe('GameCard: the over paper’s words on the result sticker (the fix after step 25)', () => {
  it('frames its game’s build page as it is: no `host=card` (that was the old engine’s player page, gone with the merge’s step 9)', () => {
    const { frame } = mount();
    expect(frame?.getAttribute('src')).toBe(`${GAMES}/builds/dune-dash/`);
  });

  it('the progress news under the score, in the paper’s order; the unlock said loudest; no pink', async () => {
    const { card, start, over } = mount();
    start();
    await over(12, {
      won: false,
      lines: [
        { kind: 'best', text: 'Your best: 30', loud: false },
        { kind: 'unlock', text: 'You unlocked the star and the gem!', loud: true },
        { kind: 'level', text: 'Next time: level 2', loud: false },
      ],
    });
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(news(card)).toEqual([
      ['best', 'Your best: 30'],
      ['unlock', 'You unlocked the star and the gem!'],
      ['level', 'Next time: level 2'],
    ]);
    expect(card.querySelector('[data-line="unlock"]')?.classList.contains('card__news-line--loud')).toBe(true);
    expect(within(card).queryByTestId('new-best')).toBeNull();
  });

  it('the game’s own win is the head, "You finished it!" in plain ink (the fix after step 27): no New record, no win green, no line for it', async () => {
    const { card, start, over } = mount();
    start();
    await over(40, { won: true, lines: [{ kind: 'level', text: 'All 3 levels done!', loud: false }] });
    const title = within(card).getByTestId('result-title');
    expect(title.textContent).toBe(GAME_WON_TITLE);
    expect(title.getAttribute('data-won')).toBe('true');
    expect(title.getAttribute('data-win')).toBeNull();
    expect(title.classList.contains('card__result-title--win')).toBe(false);
    expect(within(card).queryByTestId('new-record')).toBeNull();
    expect(news(card)).toEqual([['level', 'All 3 levels done!']]);
    expect(card.textContent).not.toContain('Game over');
  });

  it('the game’s "New best!" is the head’s New best tag, said once', async () => {
    const { card, start, over } = mount();
    start();
    await over(50, { won: false, lines: [{ kind: 'new-best', text: 'New best!', loud: true }, { kind: 'level', text: 'Next time: level 3', loud: false }] });
    const tag = within(card).getByTestId('new-best');
    expect(tag.textContent).toBe('New best');
    expect(tag.getAttribute('data-from')).toBe('game');
    expect(news(card)).toEqual([['level', 'Next time: level 3']]);
    expect(card.textContent?.match(/New best/g)).toHaveLength(1);
  });

  it('a game that sends no words (a build, an older page) shows the sticker as before; a malformed event is ignored', async () => {
    const { card, start, over, press } = mount();
    start();
    await over(10);
    expect(within(card).queryByTestId('over-news')).toBeNull();
    press('Play again');
    await over(11, { won: 'yes', lines: 'none' });
    expect(within(card).queryByTestId('over-news')).toBeNull();
  });

  it('a new run forgets the last run’s words', async () => {
    const { card, start, over, press } = mount();
    start();
    await over(10, { won: true, lines: [] });
    expect(within(card).getByTestId('result-title').textContent).toBe(GAME_WON_TITLE);
    press('Play again');
    await over(11);
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).queryByTestId('over-news')).toBeNull();
  });

  it('overResultLines: the news but its new best (the win is the head); resultTitle: the record first, then the game’s win, else Game over', () => {
    expect(overResultLines(null)).toEqual([]);
    expect(overResultLines({ won: true, lines: [{ kind: 'new-best', text: 'New best!', loud: true }, { kind: 'unlock', text: 'You unlocked the star!', loud: true }] })).toEqual([{ kind: 'unlock', text: 'You unlocked the star!', loud: true }]);
    expect(resultTitle(true, { won: true, lines: [] })).toBe('You did it!');
    expect(resultTitle(false, { won: true, lines: [] })).toBe(GAME_WON_TITLE);
    expect(resultTitle(false, { won: false, lines: [] })).toBe('Game over');
    expect(resultTitle(false, null)).toBe('Game over');
  });
});
