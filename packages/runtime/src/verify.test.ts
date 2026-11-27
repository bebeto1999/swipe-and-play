import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RECORD_MAX_INPUTS, RECORD_MAX_TICKS } from '@sap/shared';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { Demo } from './demo';
import { record, replay, type Replay } from './replay';
import { fixture } from './test/decks';
import { keepsScore, parseRun, recordable, verifyRun } from './verify';

/**
 * v2.0 step 23: a record is a run the server replays. A run recorded by a thumb (the preview's `Demo` in play mode) verifies
 * with its own score; the same run with another score, an input moved, a tick added past its over, another seed or a log out
 * of order is refused; a deck with no score or a new game every day keeps no record; Levels and unlocks follow the rules.
 */
const LOOPS = join(__dirname, '..', '..', 'deck', 'fixtures');
const deckAt = (path: string): Deck => {
  const v = validateDeckForPlay(JSON.parse(readFileSync(join(LOOPS, path), 'utf8')));
  if (!v.ok) throw new Error(path);
  return v.deck;
};

/** A finished run of `deck` driven by the demo thumb (it ends in a game over within the ticks given). */
function finished(deck: Deck, ticks = 6000): Replay {
  const demo = new Demo(1);
  const { replay, result } = record(deck, deck.seed ?? 0, ticks, (sim, tick, queue) => demo.tick(sim, tick, queue));
  expect(result.state).toBe('over');
  return replay;
}

describe('verifyRun', () => {
  const deck = fixture('run-hop');
  const run = finished(deck);
  const score = (() => {
    const v = verifyRun(deck, run, 0);
    return v.ok ? -1 : Number(/scored (\d+)/.exec(v.detail)?.[1] ?? -1);
  })();

  it('a finished run verifies with its own score, its length in seconds', () => {
    expect(score).toBeGreaterThan(0);
    const v = verifyRun(deck, JSON.parse(JSON.stringify(run)), score);
    expect(v).toEqual({ ok: true, score, seconds: Math.round((run.ticks / 60) * 10) / 10, ticks: run.ticks });
  });

  it('another score, a moved input, an input dropped, a tick past the over or another seed is refused', () => {
    expect(verifyRun(deck, run, score + 1)).toMatchObject({ ok: false, problem: 'replay' });
    const tap = run.log.findIndex((e) => e.input.kind === 'tap');
    const moved = { ...run, log: run.log.map((e, i) => (i === tap ? { ...e, tick: e.tick + 7 } : e)) };
    expect(verifyRun(deck, moved, score).ok).toBe(false);
    const dropped = { ...run, log: [] };
    expect(verifyRun(deck, dropped, score).ok).toBe(false);
    expect(verifyRun(deck, { ...run, ticks: run.ticks + 1 }, score)).toMatchObject({ ok: false, problem: 'replay' });
    expect(verifyRun(deck, { ...run, ticks: run.ticks - 1 }, score)).toMatchObject({ ok: false, problem: 'replay' });
    expect(verifyRun(deck, { ...run, seed: run.seed + 1 }, score)).toMatchObject({ ok: false, problem: 'run' });
  });

  it('a run that is not one is refused before any replay', () => {
    const bad: unknown[] = [
      null,
      [],
      { ...run, extra: 1 },
      { ...run, ticks: RECORD_MAX_TICKS + 1 },
      { ...run, ticks: 0 },
      { ...run, seed: -1 },
      { ...run, seed: 1.5 },
      { ...run, log: [...run.log].reverse() },
      { ...run, log: [{ tick: 1, input: { kind: 'swipe', x: 1, y: 1 } }] },
      { ...run, log: [{ tick: 1, input: { kind: 'tap', x: Number.NaN, y: 1 } }] },
      { ...run, log: [{ tick: 1, input: { kind: 'tap', x: 1, y: 1, extra: true } }] },
      { ...run, log: [{ tick: run.ticks + 5, input: { kind: 'tap', x: 1, y: 1 } }] },
      { ...run, log: Array.from({ length: RECORD_MAX_INPUTS + 1 }, () => ({ tick: 1, input: { kind: 'tap', x: 1, y: 1 } })) },
      { ...run, progress: { level: 'two' } },
      { ...run, progress: { owner: 'me' } },
    ];
    for (const value of bad) {
      expect(parseRun(value), JSON.stringify(value)?.slice(0, 80)).toBeNull();
      expect(verifyRun(deck, value, score)).toMatchObject({ ok: false, problem: 'run' });
    }
    expect(parseRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('a game that keeps no score, or is a new game every day, keeps no record', () => {
    const tell = fixture('tell-fork');
    expect(keepsScore(tell)).toBe(false);
    expect(verifyRun(tell, run, 0)).toMatchObject({ ok: false, problem: 'game' });
    const daily = deckAt('loops/glow-road.json');
    expect(daily.daily).toBe(true);
    expect(recordable(daily)).toBe(false);
    expect(verifyRun(daily, run, 0)).toMatchObject({ ok: false, problem: 'game' });
    expect(recordable(deck)).toBe(true);
  });

  it('Levels: a run from the first card verifies, one that started past it does not; a deck with unlocks wants the run’s progress', () => {
    const levels = deckAt('progress/coin-levels.json');
    expect(levels.progress?.levels).toBe(true);
    const demo = new Demo(1);
    const fresh = record(levels, levels.seed ?? 0, 6000, (sim, tick, queue) => demo.tick(sim, tick, queue));
    expect(verifyRun(levels, fresh.replay, fresh.result.score)).toMatchObject({ ok: false, problem: 'run', detail: 'a run without its progress' });
    expect(verifyRun(levels, { ...fresh.replay, progress: { level: 1 } }, fresh.result.score)).toMatchObject({ ok: false, problem: 'run', detail: 'a run that started past the first card' });
    // The same thumb's inputs played as a run of play plays them (from a fresh device's progress: the unlocks wait), cut at its over.
    const long = replay(levels, { ...fresh.replay, progress: {}, ticks: 6000 });
    expect(long.state).toBe('over');
    const last = long.hashes.at(-1);
    const overAt = long.hashes.findIndex((h) => h === last) + 1;
    const ofPlay: Replay = { seed: fresh.replay.seed, ticks: overAt, log: fresh.replay.log.filter((e) => e.tick <= overAt), progress: {} };
    expect(verifyRun(levels, ofPlay, long.score)).toMatchObject({ ok: true, score: long.score });
    expect(verifyRun(levels, { ...ofPlay, progress: { level: 0, top: 99, furthest: 2 } }, long.score).ok).toBe(true);
  });
});
