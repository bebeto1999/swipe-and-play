import { describe, expect, it } from 'vitest';
import type { EventDataMap, EventName, SapEvent } from '@sap/shared';
import { RESULTS_KIND, exportResults, jsonValues, mean, median, mergeResults, parseResults, sessionResults, summarize, summarizeArm, type SessionResult } from './results';

const T0 = Date.UTC(2026, 10, 18, 9, 0, 0);
let counter = 0;

/** One event of a session, `ms` after T0. */
function ev<N extends EventName>(session: string, ms: number, name: N, data: EventDataMap[N], game?: string): SapEvent {
  counter += 1;
  return { v: 1, id: `event-${String(counter).padStart(6, '0')}`, at: T0 + ms, who: 'guest-under-test', session, ...(game ? { game, template: 'tap-timing' } : {}), name, data } as SapEvent;
}

const open = (session: string, ms: number, arm?: 'swipe' | 'grid') => ev(session, ms, 'app-open', arm ? { visit: 'return', daysSince: 0, arm } : { visit: 'return' });
const variant = (session: string, ms: number, arm: 'swipe' | 'grid', how: 'assigned' | 'override' = 'override') => ev(session, ms, 'variant', { arm, how });
const order = (session: string, ms: number) => ev(session, ms, 'feed-order', { algo: 'hand', mode: 'non-personalized', seed: 1, catalog: '0a1b2c3d', opening: 'variety' });
const start = (session: string, ms: number, game: string) => ev(session, ms, 'play-start', {}, game);
const held = (session: string, ms: number, game: string) => ev(session, ms, 'hold-20s', {}, game);
const exit = (session: string, ms: number, game: string, quick = false) => ev(session, ms, 'play-exit', { reason: quick ? 'back' : 'over', secondsPlayed: quick ? 2 : 25, exitSecond: quick ? 2 : 25, swipeOutUnder5s: quick ? true : undefined }, game);

/** A fixed day of testing on one phone: three swipe sessions, two grid sessions, and noise. */
function day(): SapEvent[] {
  return [
    // Swipe 1: welcome up, Play as guest at 4 s, first play 6 s later; three plays of two games, one held, one quick.
    open('swipe-1', 0, 'swipe'),
    variant('swipe-1', 1, 'swipe'),
    ev('swipe-1', 4000, 'welcome-play', {}),
    order('swipe-1', 4010),
    ev('swipe-1', 4020, 'impression', { position: 0 }, 'a'),
    start('swipe-1', 10_000, 'a'),
    exit('swipe-1', 12_000, 'a', true),
    start('swipe-1', 20_000, 'b'),
    held('swipe-1', 40_000, 'b'),
    exit('swipe-1', 45_000, 'b'),
    ev('swipe-1', 46_000, 'replay', {}, 'b'),
    start('swipe-1', 46_000, 'b'),
    // Swipe 2: no welcome, first play 2 s after the open; one game.
    open('swipe-2', 100_000, 'swipe'),
    variant('swipe-2', 100_001, 'swipe'),
    order('swipe-2', 100_010),
    start('swipe-2', 102_000, 'c'),
    // Swipe 3: reached the feed, never played.
    open('swipe-3', 200_000, 'swipe'),
    variant('swipe-3', 200_001, 'swipe'),
    order('swipe-3', 200_010),
    // Grid 1: welcome, then 20 s to the first play; two games, one quick exit.
    open('grid-1', 300_000, 'grid'),
    variant('grid-1', 300_001, 'grid'),
    ev('grid-1', 302_000, 'welcome-play', {}),
    order('grid-1', 302_010),
    start('grid-1', 322_000, 'a'),
    exit('grid-1', 323_000, 'a', true),
    start('grid-1', 330_000, 'd'),
    // Grid 2: the arm on app-open only (an older build's variant missing), first play 10 s in.
    open('grid-2', 400_000, 'grid'),
    order('grid-2', 400_010),
    start('grid-2', 410_000, 'e'),
    held('grid-2', 431_000, 'e'),
    // Noise: a session that stayed on the welcome, and one from before the test (no arm).
    open('welcome-only', 500_000, 'grid'),
    variant('welcome-only', 500_001, 'grid'),
    open('before', 600_000),
    order('before', 600_010),
    start('before', 601_000, 'a'),
  ];
}

describe('the swipe-versus-grid results (step 18)', () => {
  it('median and mean: the middle value (the mean of the two middles), nothing for no values', () => {
    expect(median([])).toBeNull();
    expect(mean([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(mean([1, 2, 3, 4])).toBe(2.5);
  });

  it('reads one result per session that has an arm and reached the home, in session order', () => {
    const results = sessionResults(day());
    expect(results.map((r) => r.id)).toEqual(['swipe-1', 'swipe-2', 'swipe-3', 'grid-1', 'grid-2']);
    const by = Object.fromEntries(results.map((r) => [r.id, r]));
    expect(by['swipe-1']).toEqual({ id: 'swipe-1', arm: 'swipe', how: 'override', firstPlayS: 6, games: 2, plays: 3, held: 1, quick: 1 });
    expect(by['swipe-2']).toMatchObject({ firstPlayS: 2, games: 1, plays: 1, held: 0, quick: 0 });
    expect(by['swipe-3']).toMatchObject({ firstPlayS: null, games: 0, plays: 0 });
    expect(by['grid-1']).toMatchObject({ arm: 'grid', firstPlayS: 20, games: 2, plays: 2, quick: 1 });
    expect(by['grid-2'], 'the arm from app-open when the variant event is missing').toMatchObject({ arm: 'grid', how: 'assigned', firstPlayS: 10, games: 1, held: 1 });
  });

  it('times the first play from the welcome’s Play as guest when the welcome was up, else from the app open', () => {
    const events = [open('s', 0, 'swipe'), variant('s', 1, 'swipe'), ev('s', 30_000, 'welcome-play', {}), order('s', 30_010), start('s', 33_500, 'a')];
    expect(sessionResults(events)[0]?.firstPlayS).toBe(3.5);
    const later = [open('t', 0, 'grid'), variant('t', 1, 'grid'), order('t', 10), start('t', 7_250, 'a'), ev('t', 9_000, 'welcome-play', {})];
    expect(sessionResults(later)[0]?.firstPlayS, 'a welcome after the first play (About) is not the start').toBe(7.3);
  });

  it('v1.1 step 2: the arm is the tab a session LANDED on (intent to treat): a swipe session that moves to Discover and plays from the grid, or a grid session that plays on the Feed, stays in its arm', () => {
    const events = [
      open('s', 0, 'swipe'), variant('s', 1, 'swipe'), order('s', 10),
      ev('s', 4_000, 'nav', { tab: 'discover', from: 'feed' }), ev('s', 5_000, 'impression', { position: 0 }, 'a'), start('s', 8_000, 'a'),
      open('g', 0, 'grid'), variant('g', 1, 'grid'), order('g', 10),
      ev('g', 2_000, 'nav', { tab: 'feed', from: 'discover' }), start('g', 3_000, 'b'),
    ];
    const results = sessionResults(events);
    const by = Object.fromEntries(results.map((r) => [r.id, r]));
    expect(by['s']).toMatchObject({ arm: 'swipe', firstPlayS: 8, games: 1, plays: 1 });
    expect(by['g']).toMatchObject({ arm: 'grid', firstPlayS: 3, games: 1, plays: 1 });
    expect(summarize(results).map((arm) => [arm.arm, arm.sessions])).toEqual([
      ['swipe', 1],
      ['grid', 1],
    ]);
  });

  it('ignores the order events come in and events listed twice (the queue and the dev sink overlap)', () => {
    const events = day();
    const shuffled = [...events].reverse();
    expect(sessionResults([...shuffled, ...events.slice(0, 10)])).toEqual(sessionResults(events));
  });

  it('sums each arm: sessions, time to first play, games per session, held and quick-exit shares of the plays', () => {
    const [swipe, grid] = summarize(sessionResults(day()));
    expect(swipe).toEqual({
      arm: 'swipe',
      sessions: 3,
      played: 2,
      firstPlay: { median: 4, mean: 4 },
      games: { median: 1, mean: 1 },
      plays: 4,
      held: 1,
      quick: 1,
      heldShare: 0.25,
      quickShare: 0.25,
    });
    expect(grid).toEqual({
      arm: 'grid',
      sessions: 2,
      played: 2,
      firstPlay: { median: 15, mean: 15 },
      games: { median: 1.5, mean: 1.5 },
      plays: 3,
      held: 1,
      quick: 1,
      heldShare: 1 / 3,
      quickShare: 1 / 3,
    });
    expect(summarizeArm('grid', [])).toMatchObject({ sessions: 0, played: 0, firstPlay: { median: null, mean: null }, games: { median: null, mean: null }, heldShare: null, quickShare: null });
  });

  it('exports a small JSON summary with no guest id, no times of day and no game ids', () => {
    const summary = exportResults(sessionResults(day()), new Date(T0));
    const text = JSON.stringify(summary);
    expect(summary).toMatchObject({ kind: RESULTS_KIND, v: 1, exportedAt: '2026-11-18T09:00:00.000Z' });
    expect(summary.sessions).toHaveLength(5);
    expect(summary.arms.map((a) => a.arm)).toEqual(['swipe', 'grid']);
    expect(text.length).toBeLessThan(2000);
    expect(text).not.toContain('guest-under-test');
    expect(text).not.toContain(String(T0));
    expect(text).not.toMatch(/"game"/);
    expect(parseResults(text).exports[0]?.sessions).toEqual(summary.sessions);
  });

  it('imports several summaries pasted together (one after another, or as an array) and merges them, each session once', () => {
    const results = sessionResults(day());
    const phoneA = exportResults(results.slice(0, 3), new Date(T0));
    const phoneB = exportResults(results.slice(3), new Date(T0 + 1000));
    const pasted = `${JSON.stringify(phoneA)}\n\n${JSON.stringify(phoneB, null, 2)}\n${JSON.stringify(phoneA)}`;
    const { exports, issues } = parseResults(pasted);
    expect(issues).toEqual([]);
    expect(exports).toHaveLength(3);
    const merged = mergeResults(exports);
    expect(merged.map((s) => s.id), 'phone A pasted twice counts once').toEqual(['swipe-1', 'swipe-2', 'swipe-3', 'grid-1', 'grid-2']);
    expect(summarize(merged)).toEqual(summarize(results));
    expect(parseResults(JSON.stringify([phoneA, phoneB])).exports).toHaveLength(2);
    // A summary whose braces sit inside strings still splits right.
    const odd: SessionResult = { id: 'has}{brace"s', arm: 'grid', how: 'override', firstPlayS: 1, games: 1, plays: 1, held: 0, quick: 0 };
    const tricky = `${JSON.stringify(exportResults([odd]))}${JSON.stringify(phoneB)}`;
    expect(mergeResults(parseResults(tricky).exports).map((s) => s.id)).toEqual(['has}{brace"s', 'grid-1', 'grid-2']);
  });

  it('names what it cannot read and keeps the rest', () => {
    const good = exportResults(sessionResults(day()));
    const damaged = { ...good, sessions: [...good.sessions, { id: 'x', arm: 'list', games: 1, plays: 1, held: 0, quick: 0 }] };
    const { exports, issues } = parseResults(`${JSON.stringify(damaged)} {"broken": } {"kind":"other"} {"kind":"${RESULTS_KIND}","v":2,"sessions":[]}`);
    expect(exports).toHaveLength(1);
    expect(exports[0]?.sessions).toHaveLength(5);
    expect(issues).toEqual([
      'Summary 1: 1 session could not be read and was left out.',
      'Summary 2 is not valid JSON.',
      'Summary 3 is not a swipe-versus-grid summary.',
      'Summary 4 has a version this page cannot read.',
    ]);
    expect(jsonValues('   ')).toEqual({ values: [], issues: [] });
    expect(jsonValues('hello').issues).toEqual(['Nothing in the paste looks like a summary.']);
    expect(jsonValues('{"kind":').issues).toEqual(['The last summary is cut short (a closing brace is missing).']);
  });
});
