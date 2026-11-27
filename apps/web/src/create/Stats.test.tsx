import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, runner, starterGame, type Library } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { statsRow } from '../test/stats';
import { Create } from './Create';
import { createCreationsStore, type Creation, type CreationsStore, type GameJson } from './creations';
import { ADVICE, EMPTY_COPY, NOT_ENOUGH, STATS_COUNTED_NOTE, STATUS_LINES, MY_GAME_REMIXES_RPC, createRpcStatsSource, remixesLine, type StatsSource } from './gameStats';
import { STATS_FAILED, STATS_TITLE, Stats } from './Stats';

// The stats screen in jsdom: the server is a fake stats source answering as my_game_stats would.

const ID = 'c-stats00001';
const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const weekAndMonth = (over: Record<string, unknown> = {}, exits: Array<[number, number]> = []) => [statsRow({ days: 7, impressions: 30, play_taps: 12, play_rate: 0.4, holds: 4, hold_rate: null, ...over }, exits), statsRow({ ...over }, exits)];

function sourceOf(answer: () => unknown[] | Promise<unknown[]>): StatsSource & { calls: string[] } {
  const calls: string[] = [];
  const source = createRpcStatsSource(async (fn, args) => {
    // v2.0 step 22: the remix counts are their own call (none here: the screen shows no Remixes section).
    if (fn === MY_GAME_REMIXES_RPC) return null;
    calls.push(`${fn}:${String(args?.p_id ?? '')}`);
    return answer();
  });
  return Object.assign(source, { calls });
}

function creation(over: Partial<Creation> = {}): Creation {
  const draft = { ...(starterGame(runner, { id: ID, creator: 'a guest', title: 'Dune Dash' }) as unknown as GameJson) };
  return { id: ID, template: 'runner', draft, createdAt: 1, updatedAt: 2, published: draft, publishedAt: 2, submission: { state: 'review', at: 2 }, ...over };
}

async function openStats(source: StatsSource | null, made: Creation | undefined = creation()) {
  const onBack = vi.fn();
  render(<Stats id={ID} creation={made} source={source} onBack={onBack} />);
  await act(async () => {});
  return { onBack, root: screen.getByTestId('stats') };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('a game’s stats', () => {
  it('shows the funnel of the last 28 days from the server’s numbers, then the last 7 on the chip', async () => {
    const source = sourceOf(() => weekAndMonth());
    const { root } = await openStats(source);
    expect(source.calls).toEqual([`my_game_stats:${ID}`]);
    expect(root.getAttribute('data-view')).toBe('numbers');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(STATS_TITLE);
    expect(screen.getByTestId('stats-game').textContent).toBe(`Dune Dash. ${STATUS_LINES.published}`);
    expect(screen.getByTestId('stats-counted').textContent).toBe(STATS_COUNTED_NOTE);
    // v1.1 step 3: other players' feeds deal published creator games now: the reach note went.
    expect(screen.queryByTestId('stats-reach')).toBeNull();
    const counts = () => screen.getAllByTestId('funnel-count').map((c) => c.textContent);
    const shares = () => screen.getAllByTestId('funnel-share').map((c) => c.textContent);
    expect(counts()).toEqual(['200', '100', '48', '9']);
    expect(shares()).toEqual(['50% of views', '40% of runs', '30% of return visits']);

    const week = within(screen.getByTestId('stats-windows')).getByRole('button', { name: 'Last 7 days' });
    expect(week.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(week);
    expect(week.getAttribute('aria-pressed')).toBe('true');
    expect(root.getAttribute('data-window')).toBe('7');
    expect(counts()).toEqual(['30', '12', '4', '9']);
    expect(shares()).toEqual(['40% of views', NOT_ENOUGH, '30% of return visits']);
  });

  it('draws where players left as bars with labelled axes, says where most left, and gives the same numbers as a table', async () => {
    await openStats(sourceOf(() => weekAndMonth({}, [[12, 0], [6, 1], [3, 0], [0, 4], [0, 0], [0, 0], [0, 0], [0, 0], [1, 2]])));
    const chart = screen.getByTestId('stats-chart');
    expect(chart.getAttribute('data-max')).toBe('12');
    expect(within(chart).getAllByTestId('chart-bar').map((b) => [b.getAttribute('data-bucket'), b.getAttribute('data-left'), b.getAttribute('height')])).toEqual([
      ['0', '12', '100'],
      ['1', '6', '50'],
      ['2', '3', '25'],
      ['60', '1', String((1 / 12) * 100)],
    ]);
    expect(chart.textContent).toContain('Players who left');
    expect(chart.textContent).toContain('Seconds into the run');
    expect(screen.getByTestId('chart-summary').textContent).toBe('22 players left a run early; the most, 12, at 0 to 1 s.');
    // The plot is drawn for the eye; the figure is named by its caption and the table carries every number.
    expect(chart.querySelector('.stats__plot')?.getAttribute('aria-hidden')).toBe('true');
    const table = screen.getByTestId('stats-table');
    expect(within(table).getAllByRole('row').slice(1).map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ['0 to 1 s', '12', '0'],
      ['1 to 2 s', '6', '1'],
      ['2 to 3 s', '3', '0'],
      ['3 to 5 s', '0', '4'],
      ['5 to 10 s', '0', '0'],
      ['10 to 20 s', '0', '0'],
      ['20 to 30 s', '0', '0'],
      ['30 to 60 s', '0', '0'],
      ['60 s and over', '1', '2'],
    ]);
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Seconds into the run', 'Left early', 'Game over']);
  });

  it('gives one or two sentences of advice from the numbers, and the other numbers as rows', async () => {
    await openStats(sourceOf(() => weekAndMonth({ hold_rate: 0.18 }, [[25, 0], [2, 0]])));
    expect(screen.getAllByTestId('advice-line').map((l) => l.textContent)).toEqual([ADVICE.early, ADVICE.hold('18%')]);
    const more = screen.getByTestId('stats-more');
    expect([...more.querySelectorAll('[data-stat]')].map((r) => r.getAttribute('data-stat'))).toEqual(['preview', 'replays', 'quick', 'likes', 'saves']);
    expect(within(more).getByText('55% of it, on average')).toBeTruthy();
  });

  it('under the small numbers rule a rate says “Not enough plays yet”, and the advice waits', async () => {
    const few = { impressions: 6, plays: 2, play_taps: 2, play_rate: null, holds: 0, hold_rate: null, replay_rate: null, quick_exit_rate: null, comeback_rate: null, preview_ratio: null, small_sample: true };
    await openStats(sourceOf(() => weekAndMonth(few)));
    expect(screen.getAllByTestId('funnel-share').map((s) => s.textContent)).toEqual([NOT_ENOUGH, NOT_ENOUGH, NOT_ENOUGH]);
    expect(screen.getAllByTestId('advice-line').map((l) => l.textContent)).toEqual([ADVICE.wait]);
    expect(screen.getByTestId('stats').textContent).not.toMatch(/\d+%/);
  });
});

describe('when there is nothing to count', () => {
  it.each([
    ['a draft never published', creation({ published: undefined, publishedAt: undefined, submission: undefined }), 'draft'],
    ['a game only on this device (no server here)', creation({ submission: { state: 'local', at: 2 } }), 'device'],
    ['a game waiting to be sent', creation({ submission: { state: 'waiting', at: 2 } }), 'device'],
    ['a game with an unchecked picture', creation({ submission: { state: 'held', at: 2 } }), 'held'],
    ['a game the review did not accept', creation({ submission: { state: 'refused', at: 2, message: 'No' } }), 'refused'],
    ['a game the server does not know as this player’s', creation(), 'unknown'],
  ] as const)('%s: says why, honestly', async (_, made, reason) => {
    await openStats(sourceOf(() => []), made);
    const empty = screen.getByTestId('stats-empty');
    expect(empty.getAttribute('data-reason')).toBe(reason);
    expect(empty.textContent).toBe(`${EMPTY_COPY[reason].title}${EMPTY_COPY[reason].line}`);
    expect(screen.queryByTestId('stats-funnel')).toBeNull();
  });

  it('a game in review with nothing counted: it gets impressions once it is published for everyone', async () => {
    await openStats(sourceOf(() => weekAndMonth({ status: 'review', impressions: 0, plays: 0, play_taps: 0, holds: 0, comebacks: 0 })));
    expect(screen.getByTestId('stats-empty').getAttribute('data-reason')).toBe('review');
    expect(screen.getByTestId('stats-empty').textContent).toContain('only once it is published for everyone');
  });

  it('a game back in review after it was published keeps its numbers, and says so', async () => {
    await openStats(sourceOf(() => weekAndMonth({ status: 'review' })));
    expect(screen.getByTestId('stats-game').textContent).toBe(`Dune Dash. ${STATUS_LINES.review}`);
    expect(screen.getByTestId('stats-funnel')).toBeTruthy();
  });

  it('no server here: the game’s state on this device says why, nothing is asked', async () => {
    await openStats(null, creation({ submission: { state: 'local', at: 2 } }));
    expect(screen.getByTestId('stats-empty').getAttribute('data-reason')).toBe('device');
  });

  it('while asking, a polite line; a failure says so and Try again asks once more', async () => {
    let fail = true;
    let release: (rows: unknown[]) => void = () => undefined;
    const source = sourceOf(() => (fail ? Promise.reject(new Error('offline')) : new Promise<unknown[]>((resolve) => (release = resolve))));
    await openStats(source);
    expect(screen.getByTestId('stats-failed').textContent).toContain(STATS_FAILED);
    fail = false;
    fireEvent.click(screen.getByTestId('stats-retry'));
    expect(screen.getByTestId('stats-loading').getAttribute('role')).toBe('status');
    await act(async () => release(weekAndMonth()));
    expect(screen.getByTestId('stats').getAttribute('data-view')).toBe('numbers');
    expect(source.calls).toHaveLength(2);
  });
});

describe('from Your games', () => {
  function storeWith(): CreationsStore {
    let clock = 1_700_000_000_000;
    const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
    const draft = starterGame(runner, { id: 'c-draft00001', creator: 'a guest' }) as unknown as GameJson;
    store.create(draft, 'runner');
    const game = starterGame(runner, { id: ID, creator: 'a guest', title: 'Dune Dash' }) as unknown as GameJson;
    store.create(game, 'runner');
    void store.publish(ID, game);
    return store;
  }

  it('a published game’s ⋯ has See its stats (a draft’s has none) that opens its stats; Back returns to the list', async () => {
    window.history.replaceState(null, '', '/?create=1');
    const source = sourceOf(() => weekAndMonth());
    render(<Create backLabel="Back to your profile" onBack={() => undefined} onPublished={() => undefined} store={storeWith()} library={LIBRARY} statsSource={source} />);
    await act(async () => {});
    // v2.0 step 27: the stats moved under each row's ⋯ (the row shows its plays and hold rate itself).
    const more = (id: string) => document.querySelector(`li[data-creation="${id}"] [data-testid="creation-more"]`) as HTMLElement;
    fireEvent.click(more('c-draft00001'));
    expect(screen.getByTestId('creation-menu')).toBeTruthy();
    expect(screen.queryByTestId('creation-stats')).toBeNull();
    fireEvent.click(more(ID));
    expect(screen.getAllByTestId('creation-menu')).toHaveLength(1);
    const pills = screen.getAllByTestId('creation-stats');
    expect(pills).toHaveLength(1);
    expect(pills[0]?.getAttribute('aria-label')).toBe('See its stats: Dune Dash');
    expect(new URL(pills[0]?.getAttribute('href') ?? '', window.location.href).search).toBe(`?create=1&stats=${ID}`);
    fireEvent.click(pills[0] as HTMLElement);
    expect(window.location.search).toBe(`?create=1&stats=${ID}`);
    await act(async () => {});
    expect(screen.getByTestId('stats').getAttribute('data-view')).toBe('numbers');
    // A guest's root asks for no figures (v2.0 step 27: an account's does); the screen for its game.
    expect(source.calls).toEqual([`my_game_stats:${ID}`]);
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: /Back to your games/ }));
    expect(back).toHaveBeenCalled();
  });

  it('a page opened on the stats of a game not on this device asks the server all the same', async () => {
    window.history.replaceState(null, '', '/?create=1&stats=c-elsewhere1');
    const source = sourceOf(() => [statsRow({ game: 'c-elsewhere1', title: 'From my phone', days: 7 }), statsRow({ game: 'c-elsewhere1', title: 'From my phone' })]);
    render(<Create backLabel="Back to your profile" onBack={() => undefined} onPublished={() => undefined} store={storeWith()} library={LIBRARY} statsSource={source} />);
    await act(async () => {});
    expect(screen.getByTestId('stats-game').textContent).toBe(`From my phone. ${STATUS_LINES.published}`);
    fireEvent.click(screen.getByRole('button', { name: /Back to your games/ }));
    expect(window.location.search).toBe('?create=1');
  });
});

describe('v2.0 step 22: remixes in the creator’s stats', () => {
  it('counts the games that remix this one, from the server’s own call; nothing while it cannot say', async () => {
    const calls: string[] = [];
    const source = createRpcStatsSource(async (fn, args) => {
      calls.push(fn);
      if (fn === MY_GAME_REMIXES_RPC) return { game: args?.p_id, remixes: 5, direct: 3 };
      return weekAndMonth();
    });
    await openStats(source);
    expect(calls).toContain(MY_GAME_REMIXES_RPC);
    const section = screen.getByTestId('stats-remixes');
    expect(section.getAttribute('data-remixes')).toBe('5');
    expect(screen.getByTestId('stats-remixes-line').textContent).toBe('5 games remix it, 3 of them straight from it.');
    cleanup();
    // Another game's answer, an unreadable one, or a refusal: no section.
    for (const answer of [{ game: 'someone-else', remixes: 2, direct: 2 }, { game: ID, remixes: 1, direct: 2 }, null]) {
      await openStats(createRpcStatsSource(async (fn) => (fn === MY_GAME_REMIXES_RPC ? answer : weekAndMonth())));
      expect(screen.queryByTestId('stats-remixes')).toBeNull();
      cleanup();
    }
  });

  it('the line in words', () => {
    expect(remixesLine({ game: 'g', remixes: 0, direct: 0 })).toBe('No one has remixed it yet. A remix carries your name on its card.');
    expect(remixesLine({ game: 'g', remixes: 1, direct: 1 })).toBe('1 game remixes it, made straight from it.');
    expect(remixesLine({ game: 'g', remixes: 4, direct: 4 })).toBe('4 games remix it, every one straight from it.');
    expect(remixesLine({ game: 'g', remixes: 2, direct: 0 })).toBe('2 games remix it, each a remix of a remix.');
    expect(remixesLine({ game: 'g', remixes: 1200, direct: 3 })).toBe('1,200 games remix it, 3 of them straight from it.');
  });
});
