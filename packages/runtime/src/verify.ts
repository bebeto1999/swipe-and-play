import { RECORD_MAX_INPUTS, RECORD_MAX_TICKS } from '@sap/shared';
import type { Deck } from '@sap/deck';
import type { RunProgress } from './progress';
import { seedOf } from './random';
import { replay, type LoggedInput, type Replay } from './replay';
import type { SimInput } from './types';
import { TICK_HZ } from './words';

/**
 * v2.0 step 23 (`srp0dt9`): a run checked by replaying it. The record of a game is kept only for a run the server played
 * again on this deterministic runtime and saw end the same way, with the same score: the same deck, the same seed, the same
 * input log give the same ticks on every machine (`replay.test.ts`, `golden.json`), so a faked score (a number typed into a
 * bridge message, an edited log) never matches its replay. Node-safe and DOM-free: the server function imports this door
 * (`@sap/runtime/verify`), which reaches only the simulation, never the player, the renderer or the input layer.
 *
 * What a record run is (the rules, PROVISIONAL in step 23):
 * - a deck that keeps score (a score, progress or distance count: the number the feed gets) and is NOT a new game every day
 *   (a daily deck's world changes each day: a record would compare different games);
 * - played from the deck's own seed, from the first card (a Levels run that started past it is the player's own progress,
 *   not the game), with its unlocks as the player's device kept them (an unlock adds a thing, never a point);
 * - at most `RECORD_MAX_TICKS` ticks and `RECORD_MAX_INPUTS` inputs, each input one of the input rule's four gestures in
 *   finite numbers, logged in tick order within the run;
 * - ending in a game over on its last tick with the score claimed.
 */
export type RunProblem = 'run' | 'game' | 'replay';

export type RunCheck = { ok: true; score: number; seconds: number; ticks: number } | { ok: false; problem: RunProblem; detail: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

/** Whether `deck` keeps score: a score count, else a progress count, else a distance count (the Sim's score, in that order). */
export function keepsScore(deck: Pick<Deck, 'counts'>): boolean {
  return (deck.counts ?? []).some((c) => c.role === 'score' || c.role === 'progress' || c.role === 'distance');
}

/** Whether a run of `deck` can be a record: it keeps score and is not a new game every day. */
export function recordable(deck: Pick<Deck, 'counts' | 'daily'>): boolean {
  return keepsScore(deck) && deck.daily !== true;
}

function parseInput(value: unknown): SimInput | null {
  if (!isRecord(value)) return null;
  const { kind, x, y } = value;
  if (!finite(x) || !finite(y)) return null;
  switch (kind) {
    case 'tap':
      return Object.keys(value).length === 3 ? { kind: 'tap', x, y } : null;
    case 'hold':
      if ((value.phase !== 'start' && value.phase !== 'end') || !finite(value.ms) || Object.keys(value).length !== 5) return null;
      return { kind: 'hold', phase: value.phase, x, y, ms: value.ms };
    case 'hdrag':
      if ((value.phase !== 'start' && value.phase !== 'move' && value.phase !== 'end') || !finite(value.dx) || !finite(value.total) || Object.keys(value).length !== 6) return null;
      return { kind: 'hdrag', phase: value.phase, x, y, dx: value.dx, total: value.total };
    case 'tilt':
      return Object.keys(value).length === 3 ? { kind: 'tilt', x, y } : null;
    default:
      return null;
  }
}

function parseProgress(value: unknown): RunProgress | null {
  if (!isRecord(value)) return null;
  const out: RunProgress = {};
  for (const key of Object.keys(value)) if (!['bests', 'top', 'furthest', 'level'].includes(key)) return null;
  if (value.bests !== undefined) {
    if (!isRecord(value.bests)) return null;
    const bests: Record<string, number> = {};
    for (const [id, n] of Object.entries(value.bests)) {
      if (!finite(n)) return null;
      bests[id] = n;
    }
    out.bests = bests;
  }
  for (const key of ['top', 'furthest', 'level'] as const) {
    const n = value[key];
    if (n === undefined) continue;
    if (!finite(n)) return null;
    out[key] = n;
  }
  return out;
}

/**
 * A run as the bridge carries it (`Replay`: `{seed, ticks, log: [{tick, input}], progress?}`), read strictly: every field its
 * type, no other field, the log in tick order within the run, under the caps. Null when it is not one.
 */
export function parseRun(value: unknown): Replay | null {
  if (!isRecord(value)) return null;
  for (const key of Object.keys(value)) if (!['seed', 'ticks', 'log', 'progress'].includes(key)) return null;
  const { seed, ticks, log } = value;
  if (!whole(seed) || seed < 0 || seed > 0xffffffff) return null;
  if (!whole(ticks) || ticks < 1 || ticks > RECORD_MAX_TICKS) return null;
  if (!Array.isArray(log) || log.length > RECORD_MAX_INPUTS) return null;
  const entries: LoggedInput[] = [];
  let last = 0;
  for (const entry of log) {
    if (!isRecord(entry) || Object.keys(entry).length !== 2 || !whole(entry.tick) || entry.tick < last || entry.tick < 1 || entry.tick > ticks + 1) return null;
    const input = parseInput(entry.input);
    if (!input) return null;
    last = entry.tick;
    entries.push({ tick: entry.tick, input });
  }
  const run: Replay = { seed, ticks, log: entries };
  if (value.progress !== undefined) {
    const progress = parseProgress(value.progress);
    if (!progress) return null;
    run.progress = progress;
  }
  return run;
}

/**
 * Replays `raw` on `deck` and says whether it is the record run it claims: a run of the deck's own (its seed, from its first
 * card), over on its last tick with `claimed` as its score. The deck is the server's (the games table's definition, a v1 game
 * converted by `@sap/deck/convert` exactly as the game origin converts it), never the device's.
 */
export function verifyRun(deck: Deck, raw: unknown, claimed: number): RunCheck {
  if (!recordable(deck)) return { ok: false, problem: 'game', detail: deck.daily ? 'a new game every day keeps no record' : 'the game keeps no score' };
  const run = parseRun(raw);
  if (!run) return { ok: false, problem: 'run', detail: 'not a run' };
  if (run.seed !== seedOf(deck)) return { ok: false, problem: 'run', detail: 'not the game’s own seed' };
  if (deck.progress?.levels && (run.progress?.level ?? 0) > 0) return { ok: false, problem: 'run', detail: 'a run that started past the first card' };
  // A run of play of a deck with unlocks always starts from progress (the player passes it): without it, everything is in.
  if ((deck.progress?.unlocks?.length ?? 0) > 0 && !run.progress) return { ok: false, problem: 'run', detail: 'a run without its progress' };
  if (!finite(claimed)) return { ok: false, problem: 'run', detail: 'no score' };
  let result: ReturnType<typeof replay>;
  try {
    result = replay(deck, run);
  } catch (error) {
    return { ok: false, problem: 'replay', detail: `the replay failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (result.state !== 'over') return { ok: false, problem: 'replay', detail: 'the replay did not end in a game over' };
  const overAt = overTick(result);
  if (overAt !== run.ticks) return { ok: false, problem: 'replay', detail: `the replay ended on tick ${overAt}, not ${run.ticks}` };
  if (result.score !== claimed) return { ok: false, problem: 'replay', detail: `the replay scored ${result.score}, not ${claimed}` };
  return { ok: true, score: result.score, seconds: Math.round((run.ticks / TICK_HZ) * 10) / 10, ticks: run.ticks };
}

/** The tick the replay's game over came on (the hashes stop changing after it: the state is over from then). */
function overTick(result: ReturnType<typeof replay>): number {
  // `replay` steps every tick of the run; a Sim that is over does not move again (its tick, part of the hash, stops), so the
  // over came on the first tick from which every hash is the last one. A run that went on past its over is not the run it claims.
  const last = result.hashes.at(-1);
  let i = result.hashes.length - 1;
  while (i > 0 && result.hashes[i - 1] === last) i -= 1;
  return i + 1;
}
