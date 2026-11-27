import type { Deck } from '@sap/deck';
import type { RunProgress } from './progress';
import { Sim } from './sim';
import type { SimEvent, SimInput } from './types';

/**
 * The replay harness (v2.0 step 4): a run is its deck, its seed and its input log (one entry per input, with
 * the tick it was queued for, in world units). `replay` plays it again and returns the state hash after every
 * tick; `record` plays a scripted thumb and keeps the log. The same deck, seed and log give the same hashes
 * on every machine (`replay.test.ts` proves it twice over the fixtures and against `golden.json`). The player
 * keeps a `Recorder` for the run it shows, so a challenge link or a ghost (later steps) can carry it.
 */
export interface LoggedInput {
  tick: number;
  input: SimInput;
}

export interface Replay {
  seed: number;
  ticks: number;
  log: LoggedInput[];
  /** v2.0 step 21: the player's progress the run started from (absent: none, every run before step 21). */
  progress?: RunProgress;
}

export interface ReplayResult {
  hashes: string[];
  score: number;
  state: Sim['state'];
  won: boolean;
  events: SimEvent[];
}

/** Plays `replay` on `deck` and returns the hash after every tick (the log's inputs queued before their tick). */
export function replay(deck: Deck, run: Replay): ReplayResult {
  const sim = new Sim(deck, { seed: run.seed, ...(run.progress ? { progress: run.progress } : {}) });
  sim.start();
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  let at = 0;
  for (let tick = 1; tick <= run.ticks; tick += 1) {
    while (at < run.log.length && (run.log[at] as LoggedInput).tick <= tick) {
      const entry = run.log[at] as LoggedInput;
      if (entry.tick === tick) sim.input(entry.input);
      at += 1;
    }
    sim.step();
    hashes.push(sim.hash());
    events.push(...sim.drain());
  }
  return { hashes, score: sim.score, state: sim.state, won: sim.won, events };
}

/** The input log of a run as it happens: the player feeds it every input it hands the simulation. */
export class Recorder {
  readonly log: LoggedInput[] = [];
  constructor(
    readonly seed: number,
    readonly progress?: RunProgress,
  ) {}
  add(tick: number, input: SimInput): void {
    this.log.push({ tick, input });
  }
  replay(ticks: number): Replay {
    return { seed: this.seed, ticks, log: this.log.map((e) => ({ tick: e.tick, input: e.input })), ...(this.progress ? { progress: this.progress } : {}) };
  }
}

/**
 * Records a run driven by `thumb` (called before each tick with the simulation and the tick number; it queues
 * inputs through `sim.input`), for `ticks` ticks or until the run is over.
 */
export function record(deck: Deck, seed: number, ticks: number, thumb: (sim: Sim, tick: number, queue: (input: SimInput) => void) => void): { replay: Replay; result: ReplayResult } {
  const sim = new Sim(deck, { seed });
  sim.start();
  const recorder = new Recorder(seed);
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  let tick = 0;
  for (tick = 1; tick <= ticks && sim.state === 'playing'; tick += 1) {
    const now = tick;
    thumb(sim, now, (input) => {
      recorder.add(now, input);
      sim.input(input);
    });
    sim.step();
    hashes.push(sim.hash());
    events.push(...sim.drain());
  }
  return { replay: recorder.replay(hashes.length), result: { hashes, score: sim.score, state: sim.state, won: sim.won, events } };
}
