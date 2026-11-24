import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Demo } from './demo';
import { record, replay, type Replay } from './replay';
import { Sim } from './sim';
import { FIXTURE_NAMES, fixture } from './test/decks';
import type { SimInput } from './types';

/**
 * The replay harness over the fixtures (v2.0 step 4): each fixture is played for `TICKS` ticks by a scripted
 * thumb (the preview's `Demo` in play mode, plus a few fixed taps), its input log kept, and the state hash
 * taken every `EVERY` ticks. `golden.json` was written by this file (`SAP_WRITE_GOLDEN_V2=1 npx vitest run
 * --project runtime src/replay.test.ts`) from the runtime as it stood in step 4; the test replays every log
 * on today's runtime and compares the checkpoints. Never rewrite the file to make it pass: a difference means
 * a deck plays differently from how it was recorded (a physics or sticker change), and the converter of step
 * 13 depends on these runs replaying exactly.
 */
const TICKS = 900;
const EVERY = 30;
const GOLDEN = join(__dirname, 'golden.json');

interface Run {
  key: string;
  seed: number;
  ticks: number;
  log: Replay['log'];
  checkpoints: Array<{ tick: number; hash: string }>;
  score: number;
  state: string;
  won: boolean;
}
interface Golden {
  made: string;
  ticks: number;
  runs: Run[];
}

function thumb(seed: number) {
  const demo = new Demo(seed);
  return (sim: Sim, tick: number, queue: (input: SimInput) => void) => {
    demo.tick(sim, tick, queue);
    if (tick % 137 === 60) queue({ kind: 'tap', x: 180, y: 300 });
  };
}

function play(key: string, seed: number): Run {
  const deck = fixture(key as (typeof FIXTURE_NAMES)[number]);
  const { replay: run, result } = record(deck, seed, TICKS, thumb(seed));
  const checkpoints = result.hashes.map((hash, i) => ({ tick: i + 1, hash })).filter((c) => c.tick % EVERY === 0 || c.tick === result.hashes.length);
  return { key, seed, ticks: run.ticks, log: run.log, checkpoints, score: result.score, state: result.state, won: result.won };
}

describe('a run replays to the tick', () => {
  it('the same deck, seed and input log give the same hash every tick, twice', () => {
    for (const name of FIXTURE_NAMES) {
      const deck = fixture(name);
      const first = record(deck, 5, 300, thumb(5));
      const again = replay(deck, first.replay);
      expect(again.hashes, name).toEqual(first.result.hashes);
      const third = replay(deck, first.replay);
      expect(third.hashes, name).toEqual(again.hashes);
      expect(again.score).toBe(first.result.score);
    }
  });
  it('an input moved by one tick changes the hashes from that tick on', () => {
    const deck = fixture('run-hop');
    const first = record(deck, 5, 240, thumb(5));
    const firstInput = first.replay.log.findIndex((e) => e.input.kind === 'tap');
    expect(firstInput).toBeGreaterThanOrEqual(0);
    const moved: Replay = { ...first.replay, log: first.replay.log.map((e, i) => (i === firstInput ? { ...e, tick: e.tick + 1 } : e)) };
    const other = replay(deck, moved);
    const at = first.replay.log[firstInput]?.tick ?? 1;
    expect(other.hashes.slice(0, at - 1)).toEqual(first.result.hashes.slice(0, at - 1));
    expect(other.hashes[at - 1]).not.toBe(first.result.hashes[at - 1]);
  });
  it('a preview (the Demo thumb) is a run like any other: it replays', () => {
    const deck = fixture('aim-knock');
    const demo = new Demo(11);
    const first = record(deck, 11, 400, (sim, tick, queue) => demo.tick(sim, tick, queue));
    expect(first.replay.log.length).toBeGreaterThan(0);
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });
});

describe('the fixtures replay as recorded (golden.json)', () => {
  if (process.env.SAP_WRITE_GOLDEN_V2 === '1') {
    it('writes golden.json from this runtime', () => {
      const runs = FIXTURE_NAMES.flatMap((name) => [1, 2].map((seed) => play(name, seed)));
      const golden: Golden = { made: 'v2.0 step 4 (e2runtm), the runtime as first shipped', ticks: TICKS, runs };
      writeFileSync(GOLDEN, `${JSON.stringify(golden)}\n`);
      expect(runs.length).toBe(FIXTURE_NAMES.length * 2);
    }, 120_000);
    return;
  }
  const golden = existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden) : null;
  it('has its file with two seeds per fixture', () => {
    expect(golden).not.toBeNull();
    expect(golden?.runs.length).toBe(FIXTURE_NAMES.length * 2);
    expect(golden?.ticks).toBe(TICKS);
  });
  for (const run of golden?.runs ?? []) {
    it(`${run.key} seed ${run.seed} replays its log to the same hashes, score and end`, () => {
      const deck = fixture(run.key as (typeof FIXTURE_NAMES)[number]);
      const now = replay(deck, { seed: run.seed, ticks: run.ticks, log: run.log });
      const checkpoints = now.hashes.map((hash, i) => ({ tick: i + 1, hash })).filter((c) => c.tick % EVERY === 0 || c.tick === now.hashes.length);
      expect(checkpoints).toEqual(run.checkpoints);
      expect(now.score).toBe(run.score);
      expect(now.state).toBe(run.state);
      expect(now.won).toBe(run.won);
      // The thumb that made the log makes the same log again today.
      const again = play(run.key, run.seed);
      expect(again.log).toEqual(run.log);
    });
  }
});
