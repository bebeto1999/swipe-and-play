import { describe, expect, it } from 'vitest';
import {
  ADVICE_COPY,
  ADVICE_MAX_LINES,
  ADVICE_MIN_PLAYERS,
  MY_GAMES_REACTIONS_RPC,
  adviceFor,
  adviceMargin,
  createRpcReactionsSource,
  isMissingFunction,
  numberLines,
  parseReactions,
  seedReactionsAnswer,
  seedReactionsSource,
  type GameReactions,
  type TypicalRates,
} from './reactions';

const TYPICAL: TypicalRates = { from: 'games', games: 24, start: 0.4, hold: 0.4, quickExit: 0.2, replay: 0.1 };

/** A game with `plays` runs and `seen` views whose rates are the given ones (null under the minimum, as the server sends them). */
function gameWith(rates: { start: number; hold: number; quickExit: number; replay: number }, seen = 400, plays = 200): GameReactions {
  const replays = Math.round(rates.replay * plays);
  const known = (value: number, base: number) => (base >= ADVICE_MIN_PLAYERS ? value : null);
  return {
    game: 'u-test',
    title: 'Test Hop',
    status: 'published',
    publishedAt: null,
    seen,
    started: Math.round(rates.start * seen),
    plays,
    held: Math.round(rates.hold * plays),
    quickExits: Math.round(rates.quickExit * plays),
    replays,
    rates: { start: known(rates.start, seen), hold: known(rates.hold, plays), quickExit: known(rates.quickExit, plays), replay: known(rates.replay, plays) },
  };
}

const ids = (game: GameReactions, typical: TypicalRates = TYPICAL) => adviceFor(game, typical).map((line) => line.id);

describe('parseReactions', () => {
  const row = { game: 'u-1', title: 'Pond Hop', status: 'published', published_at: '2026-12-09T10:00:00Z', seen: 200, started: 80, plays: 100, held: 60, quick_exits: 10, replays: 20, start_rate: 0.4, hold_rate: 0.6, quick_exit_rate: 0.1, replay_rate: 0.2 };
  const answer = { days: 90, min_players: 30, at: '2026-12-09T10:05:00Z', typical: { from: 'games', games: 6, start_rate: 0.4, hold_rate: 0.35, quick_exit_rate: 0.15, replay_rate: 0.1 }, games: [row] };

  it('reads the server’s answer: the window, the minimum, the typical rates and each game’s counts and rates', () => {
    const parsed = parseReactions(answer);
    expect(parsed).toMatchObject({ days: 90, minPlayers: 30, at: '2026-12-09T10:05:00Z', typical: { from: 'games', games: 6, start: 0.4, hold: 0.35, quickExit: 0.15, replay: 0.1 } });
    expect(parsed.games).toEqual([
      { game: 'u-1', title: 'Pond Hop', status: 'published', publishedAt: '2026-12-09T10:00:00Z', seen: 200, started: 80, plays: 100, held: 60, quickExits: 10, replays: 20, rates: { start: 0.4, hold: 0.6, quickExit: 0.1, replay: 0.2 } },
    ]);
  });

  it('keeps null rates (under the minimum), leaves a malformed game out and refuses an answer without typical rates', () => {
    const small = { ...row, game: 'u-2', start_rate: null, hold_rate: null, quick_exit_rate: null, replay_rate: null };
    const parsed = parseReactions({ ...answer, games: [small, { ...row, game: 'u-3', seen: -1 }, { ...row, game: 'u-4', hold_rate: 1.5 }, { ...row, status: 'draft' }, 'nope'] });
    expect(parsed.games.map((g) => g.game)).toEqual(['u-2']);
    expect(parsed.games[0]?.rates).toEqual({ start: null, hold: null, quickExit: null, replay: null });
    expect(() => parseReactions({ ...answer, typical: null })).toThrow();
    expect(() => parseReactions(null)).toThrow();
    expect(() => parseReactions([row])).toThrow();
  });

  it('reads the defaults the server stands in with before enough games have players', () => {
    expect(parseReactions({ ...answer, typical: { ...answer.typical, from: 'defaults', games: 2 } }).typical.from).toBe('defaults');
  });
});

describe('numberLines', () => {
  it('says the five numbers in plain words, each share beside its count and the typical game’s share', () => {
    const lines = numberLines(gameWith({ start: 0.4, hold: 0.6, quickExit: 0.1, replay: 0.2 }, 1200, 100), TYPICAL);
    expect(lines.map((l) => [l.label, l.count, l.share, l.typical])).toEqual([
      ['Saw it', '1,200', undefined, undefined],
      ['Started it', '480', '40% of those who saw it', 'Typical: 40%'],
      ['Kept playing past 20 s', '60', '60% of runs', 'Typical: 40%'],
      ['Left within 5 s', '10', '10% of runs', 'Typical: 20%'],
      ['Played again', '20', '20% of runs', 'Typical: 10%'],
    ]);
  });

  it('gives no share under the minimum, and no typical share while the typical numbers are only the defaults', () => {
    const few = numberLines(gameWith({ start: 0.4, hold: 0.6, quickExit: 0.1, replay: 0.2 }, 20, 8), TYPICAL);
    expect(few.every((l) => l.share === undefined && l.typical === undefined)).toBe(true);
    const defaults = numberLines(gameWith({ start: 0.4, hold: 0.6, quickExit: 0.1, replay: 0.2 }), { ...TYPICAL, from: 'defaults', games: 2 });
    expect(defaults[2]).toMatchObject({ share: '60% of runs' });
    expect(defaults.every((l) => l.typical === undefined)).toBe(true);
  });
});

describe('adviceFor', () => {
  it('waits for the minimum of players: one line saying when advice comes', () => {
    const advice = adviceFor(gameWith({ start: 0.1, hold: 0.1, quickExit: 0.9, replay: 0 }, 12, 5), TYPICAL);
    expect(advice).toEqual([{ id: 'wait', tone: 'wait', text: ADVICE_COPY.wait(ADVICE_MIN_PLAYERS, 12) }]);
    expect(advice[0]?.text).toBe('Advice after 30 players (12 so far).');
  });

  it('many quick exits: make the start clearer', () => {
    expect(ids(gameWith({ start: 0.4, hold: 0.4, quickExit: 0.45, replay: 0.1 }))).toEqual(['quick']);
    expect(adviceFor(gameWith({ start: 0.4, hold: 0.4, quickExit: 0.45, replay: 0.1 }), TYPICAL)[0]?.text).toBe('Make the start clearer: show the goal in the first 5 seconds.');
  });

  it('few starts after being seen: the cover and first moment', () => {
    expect(ids(gameWith({ start: 0.15, hold: 0.4, quickExit: 0.2, replay: 0.1 }))).toEqual(['starts']);
  });

  it('a low hold: add feedback', () => {
    expect(ids(gameWith({ start: 0.4, hold: 0.15, quickExit: 0.2, replay: 0.1 }))).toEqual(['hold']);
    expect(adviceFor(gameWith({ start: 0.4, hold: 0.15, quickExit: 0.2, replay: 0.1 }), TYPICAL)[0]).toEqual({ id: 'hold', tone: 'tip', text: 'Add feedback: sounds, effects, a score that climbs.' });
  });

  it('few replays: keep a run short and the next try one tap away', () => {
    expect(ids(gameWith({ start: 0.4, hold: 0.4, quickExit: 0.2, replay: 0.01 }))).toEqual(['replays']);
  });

  it('good numbers: praise, the best one named', () => {
    expect(ids(gameWith({ start: 0.4, hold: 0.7, quickExit: 0.2, replay: 0.1 }))).toEqual(['praise-hold']);
    expect(ids(gameWith({ start: 0.4, hold: 0.4, quickExit: 0.2, replay: 0.1 }))).toEqual(['praise']);
    expect(adviceFor(gameWith({ start: 0.4, hold: 0.4, quickExit: 0.2, replay: 0.1 }), TYPICAL)[0]?.tone).toBe('praise');
  });

  it('praise first, then the tips, in the funnel’s order', () => {
    expect(ids(gameWith({ start: 0.15, hold: 0.7, quickExit: 0.45, replay: 0.1 }))).toEqual(['praise-hold', 'starts', 'quick']);
  });

  it('at most three lines: the three furthest from typical, in the funnel’s order, no room for praise', () => {
    const advice = ids(gameWith({ start: 0.3, hold: 0.1, quickExit: 0.6, replay: 0.0 }, 2000, 300));
    expect(advice).toHaveLength(ADVICE_MAX_LINES);
    expect(advice).toEqual(['quick', 'hold', 'replays']);
  });

  it('a small gap is not advice: the margin grows as the players get fewer', () => {
    expect(adviceMargin(0.4, 30)).toBeGreaterThan(adviceMargin(0.4, 3000));
    expect(adviceMargin(0.4, 3000)).toBeCloseTo(0.06);
    expect(adviceMargin(0, 100)).toBe(0.02);
    // 0.33 against 0.4 is a tip with 2,000 runs behind it, not with 40.
    expect(ids(gameWith({ start: 0.4, hold: 0.33, quickExit: 0.2, replay: 0.1 }, 4000, 2000))).toEqual(['hold']);
    expect(ids(gameWith({ start: 0.4, hold: 0.33, quickExit: 0.2, replay: 0.1 }, 80, 40))).toEqual(['praise']);
  });

  it('enough views but too few plays: the start is judged, the rest waits', () => {
    expect(ids(gameWith({ start: 0.05, hold: 0, quickExit: 0, replay: 0 }, 300, 15))).toEqual(['starts']);
    const waiting = adviceFor(gameWith({ start: 0.4, hold: 0, quickExit: 0, replay: 0 }, 60, 24), TYPICAL);
    expect(waiting.map((l) => l.id)).toEqual(['more']);
    expect(waiting[0]?.text).toBe('More advice after 30 plays (24 so far).');
    expect(ids(gameWith({ start: 0.8, hold: 0, quickExit: 0, replay: 0 }, 300, 15))).toEqual(['praise-starts', 'more']);
  });

  it('uses the ranking’s defaults as typical when the platform has too few games with players', () => {
    expect(ids(gameWith({ start: 0.4, hold: 0.15, quickExit: 0.2, replay: 0.1 }), { ...TYPICAL, from: 'defaults', games: 1 })).toEqual(['hold']);
  });
});

describe('the source', () => {
  it('calls my_games_reactions and reads the answer', async () => {
    const calls: string[] = [];
    const source = createRpcReactionsSource(async (fn) => {
      calls.push(fn);
      return seedReactionsAnswer(Date.parse('2026-12-09T12:00:00Z'));
    });
    const answer = await source.load();
    expect(calls).toEqual([MY_GAMES_REACTIONS_RPC]);
    expect(answer?.games.map((g) => g.title)).toEqual(['Lantern Leap', 'Moon Mortar', 'Dune Dash']);
  });

  it('a server without the function answers null (the section stays out); any other failure rejects', async () => {
    expect(isMissingFunction({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true);
    expect(isMissingFunction(Object.assign(new Error('not found'), { status: 404 }))).toBe(true);
    expect(isMissingFunction(new Error('offline'))).toBe(false);
    expect(isMissingFunction('PGRST202')).toBe(false);
    await expect(createRpcReactionsSource(() => Promise.reject({ code: 'PGRST202', status: 404 })).load()).resolves.toBeNull();
    await expect(createRpcReactionsSource(() => Promise.reject(new Error('offline'))).load()).rejects.toThrow('offline');
    await expect(createRpcReactionsSource(async () => ({ nope: true })).load()).rejects.toThrow();
  });

  it('the seed shows one game doing well, one with things to fix and one too new to say', async () => {
    const answer = await seedReactionsSource(Date.parse('2026-12-09T12:00:00Z')).load();
    expect(answer).not.toBeNull();
    const advice = Object.fromEntries((answer?.games ?? []).map((g) => [g.title, adviceFor(g, answer!.typical, answer!.minPlayers).map((l) => l.id)]));
    expect(advice).toEqual({ 'Lantern Leap': ['wait'], 'Moon Mortar': ['quick', 'hold', 'replays'], 'Dune Dash': ['praise-replays'] });
  });
});
