import { describe, expect, it, vi } from 'vitest';
import {
  ADVICE,
  EMPTY_COPY,
  EXIT_BUCKETS,
  MY_GAMES_STATS_RPC,
  MY_GAME_STATS_RPC,
  NOT_ENOUGH,
  STATS_MIN_SAMPLE,
  adviceFor,
  bucketLabel,
  bucketWords,
  chartOf,
  chartSummary,
  createRpcStatsSource,
  emptyOf,
  funnelOf,
  hasNumbers,
  otherNumbers,
  parseGameStats,
  percent,
  readGameStats,
  seedStatsRows,
  seedStatsSource,
  statsFor,
  type GameStats,
} from './gameStats';
import { statsRow } from '../test/stats';

const stats = (over: Record<string, unknown> = {}, exits: Array<[number, number]> = []): GameStats => readGameStats(statsRow(over, exits)) as GameStats;

describe('reading the server’s rows', () => {
  it('reads a row of my_game_stats into numbers, its nine buckets in order', () => {
    const row = stats({}, [[5, 0], [3, 1]]);
    expect(row).toMatchObject({ game: 'c-stats00001', title: 'Dune Dash', status: 'published', days: 28, impressions: 200, playTaps: 100, playRate: 0.5, holdRate: 0.4, comebacks: 9, likes: 12, smallSample: false, minSample: 20 });
    expect(row.exits.map((b) => [b.from, b.to])).toEqual(EXIT_BUCKETS.map((b) => [b.from, b.to]));
    expect(row.exits[0]).toEqual({ from: 0, to: 1, left: 5, over: 0 });
  });

  it('keeps a null rate (the small numbers rule) and drops what is not a row: an unknown status or window, a negative count, a rate over 1, missing buckets', () => {
    expect(stats({ hold_rate: null }).holdRate).toBeNull();
    const rows = parseGameStats([
      statsRow(),
      statsRow({ status: 'deleted' }),
      statsRow({ days: 30 }),
      statsRow({ impressions: -1 }),
      statsRow({ play_rate: 1.4 }),
      statsRow({ exits: [] }),
      statsRow({ exits: EXIT_BUCKETS.map((b) => ({ from: b.from + 1, to: b.to, left: 0, over: 0 })) }),
      'nonsense',
    ]);
    expect(rows).toHaveLength(1);
    expect(parseGameStats(null)).toEqual([]);
  });

  it('finds a game’s row for a window', () => {
    const rows = parseGameStats([statsRow({ days: 7, impressions: 30 }), statsRow({ days: 28 })]);
    expect(statsFor(rows, 'c-stats00001', 7)?.impressions).toBe(30);
    expect(statsFor(rows, 'c-other', 7)).toBeUndefined();
  });

  it('asks my_game_stats for one game (p_id) and my_games_stats for all, keeping only the asked game’s rows', async () => {
    const rpc = vi.fn(async (fn: string) => (fn === MY_GAME_STATS_RPC ? [statsRow(), statsRow({ game: 'c-someone' })] : [statsRow(), statsRow({ game: 'c-second' })]));
    const source = createRpcStatsSource(rpc);
    expect((await source.game('c-stats00001')).map((r) => r.game)).toEqual(['c-stats00001']);
    expect(rpc).toHaveBeenLastCalledWith(MY_GAME_STATS_RPC, { p_id: 'c-stats00001' });
    expect((await source.all()).map((r) => r.game)).toEqual(['c-stats00001', 'c-second']);
    expect(rpc).toHaveBeenLastCalledWith(MY_GAMES_STATS_RPC);
  });
});

describe('the funnel and the other numbers', () => {
  it('saw it, tapped Play, held past 20 s, came back: each count with its share', () => {
    expect(funnelOf(stats())).toEqual([
      { id: 'saw', label: 'Saw it', count: 200 },
      { id: 'tapped', label: 'Tapped Play', count: 100, line: '50% of views' },
      { id: 'held', label: 'Held past 20 s', count: 48, line: '40% of runs' },
      { id: 'back', label: 'Came back', count: 9, line: '30% of return visits' },
    ]);
  });

  it('a rate the server held back reads “Not enough plays yet”, never a percentage; the count still shows', () => {
    const few = stats({ impressions: 12, play_taps: 5, play_rate: null, holds: 1, hold_rate: null, comebacks: 0, comeback_rate: null, small_sample: true });
    expect(funnelOf(few).map((s) => [s.count, s.line])).toEqual([[12, undefined], [5, NOT_ENOUGH], [1, NOT_ENOUGH], [0, NOT_ENOUGH]]);
    expect(otherNumbers(stats({ preview_ratio: null, replay_rate: null })).slice(0, 2).map((l) => l.value)).toEqual([NOT_ENOUGH, '20']);
    expect(percent(null)).toBe(NOT_ENOUGH);
    expect(percent(0.4375)).toBe('44%');
  });

  it('the other numbers: preview watched, played again, left within 5 s, likes, saves', () => {
    expect(otherNumbers(stats({ likes: 1240 }))).toEqual([
      { id: 'preview', label: 'Preview watched', value: '55% of it, on average' },
      { id: 'replays', label: 'Played again at once', value: '20, 17% of runs' },
      { id: 'quick', label: 'Left within 5 s', value: '18, 15% of runs' },
      { id: 'likes', label: 'Likes', value: '1,240' },
      { id: 'saves', label: 'Saves', value: '4' },
    ]);
  });
});

describe('the chart of where players left', () => {
  it('one bar per bucket, its height the share of the tallest, the peak and the totals', () => {
    const chart = chartOf(stats({}, [[12, 0], [6, 1], [3, 0], [0, 4], [0, 0], [0, 0], [0, 0], [0, 0], [1, 2]]).exits);
    expect(chart.bars.map((b) => [b.label, b.share])).toEqual([['0', 1], ['1', 0.5], ['2', 0.25], ['3', 0], ['5', 0], ['10', 0], ['20', 0], ['30', 0], ['60+', 1 / 12]]);
    expect(chart).toMatchObject({ max: 12, left: 22, over: 7 });
    expect(chart.peak?.from).toBe(0);
    expect(chartSummary(chart)).toBe('22 players left a run early; the most, 12, at 0 to 1 s.');
  });

  it('labels and words for the axis and the table; a chart with nothing in it says so', () => {
    expect(bucketLabel({ from: 60, to: null })).toBe('60+');
    expect(bucketWords({ from: 3, to: 5 })).toBe('3 to 5 s');
    expect(bucketWords({ from: 60, to: null })).toBe('60 s and over');
    expect(chartSummary(chartOf(stats().exits))).toBe('No runs ended yet.');
    expect(chartSummary(chartOf(stats({}, [[0, 3]]).exits))).toBe('No player left a run early: every run ended at game over.');
    expect(chartOf(stats().exits).bars.every((b) => b.share === 0)).toBe(true);
  });
});

describe('the advice: one or two sentences, from the numbers only', () => {
  it('most of those who leave do so in the first 3 seconds: make the first second clearer', () => {
    expect(adviceFor(stats({}, [[15, 0], [4, 0], [2, 0], [3, 0], [2, 0]]))).toEqual([ADVICE.early]);
    // Under 20 who left: no claim about where most leave.
    expect(adviceFor(stats({}, [[15, 0], [3, 0]]))).not.toContain(ADVICE.early);
  });

  it('most runs end in a game over within 5 seconds: make the start easier', () => {
    expect(adviceFor(stats({}, [[0, 8], [0, 6], [0, 4], [0, 2], [0, 5]]))).toEqual([ADVICE.hard]);
  });

  it('few taps, few holds, many quick exits: the first two rules that hold, in funnel order', () => {
    expect(adviceFor(stats({ play_rate: 0.12 }))).toEqual([ADVICE.taps('12%')]);
    expect(adviceFor(stats({ hold_rate: 0.18 }))).toEqual([ADVICE.hold('18%')]);
    expect(adviceFor(stats({ quick_exit_rate: 0.4 }))).toEqual([ADVICE.quick('40%')]);
    expect(adviceFor(stats({ play_rate: 0.12, hold_rate: 0.18, quick_exit_rate: 0.4 }))).toEqual([ADVICE.taps('12%'), ADVICE.hold('18%')]);
    expect(adviceFor(stats({ play_rate: 0.1, hold_rate: 0.1 }, [[30, 0], [0, 0]]))).toEqual([ADVICE.early, ADVICE.taps('10%')]);
  });

  it('a strong hold says players stay; nothing standing out says so; too few plays says to wait', () => {
    expect(adviceFor(stats({ hold_rate: 0.62 }))).toEqual([ADVICE.strong('62%')]);
    expect(adviceFor(stats())).toEqual([ADVICE.calm]);
    expect(adviceFor(stats({ impressions: 8, plays: 3, play_rate: null, hold_rate: null }, [[3, 0]]))).toEqual([ADVICE.wait]);
    // A rate the small numbers rule held back is never advice.
    expect(adviceFor(stats({ play_rate: null, hold_rate: null, quick_exit_rate: null }))).toEqual([ADVICE.calm]);
  });

  it('never states a number the server did not send: every figure in the advice is a rate it gave', () => {
    const lines = adviceFor(stats({ play_rate: 0.123, hold_rate: 0.19 }));
    expect(lines.join(' ').match(/\d+%/g)).toEqual(['12%', '19%']);
    expect(STATS_MIN_SAMPLE).toBe(20);
  });
});

describe('the empty states', () => {
  it('say why a game has no numbers, from where it stands on this device', () => {
    expect(emptyOf('draft')).toBe('draft');
    expect(emptyOf('held')).toBe('held');
    expect(emptyOf('refused')).toBe('refused');
    for (const state of ['local', 'sending', 'waiting'] as const) expect(emptyOf(state)).toBe('device');
    for (const state of ['review', 'published', undefined] as const) expect(emptyOf(state)).toBe('unknown');
    expect(EMPTY_COPY.review.line).toMatch(/only once it is published for everyone/);
  });

  it('a game in review with nothing counted has no numbers yet; one that was published keeps its own', () => {
    expect(hasNumbers(parseGameStats([statsRow({ status: 'review', impressions: 0, plays: 0 })]))).toBe(false);
    expect(hasNumbers(parseGameStats([statsRow({ status: 'review', impressions: 40 })]))).toBe(true);
    expect(hasNumbers(parseGameStats([statsRow({ status: 'published', impressions: 0, plays: 0 })]))).toBe(true);
  });
});

describe('the seed (dev and the design lint)', () => {
  it('gives a seeded draft two windows of numbers that read as rows, and nothing for any other game', async () => {
    expect(parseGameStats(seedStatsRows('seed-runner', 'My runner game')).map((r) => r.days)).toEqual([7, 28]);
    const source = seedStatsSource(() => 'My runner game');
    const rows = await source.game('seed-runner');
    expect(rows.map((r) => [r.title, r.days])).toEqual([['My runner game', 7], ['My runner game', 28]]);
    expect(adviceFor(rows[1] as GameStats)).toHaveLength(2);
    expect(await source.game('c-abcdefghij')).toEqual([]);
  });
});
