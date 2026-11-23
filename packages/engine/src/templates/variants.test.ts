import { describe, expect, it } from 'vitest';
import { run, type Harness } from '../test/harness';
import type { GameInput } from '../template';
import { flick } from './flick';
import { DUCK_SECONDS, MAGNET_SECONDS, SLOW_FACTOR, runner } from './runner';
import { HOLD_LAG, tapTiming } from './tap-timing';

// v1.2 step 3 (`crvarnt`): what each variant does to the play, through the same synthetic inputs the input
// layer produces (tap, hold, horizontal drag, tilt: never a vertical swipe). The canvas is 360 x 640, so the
// runner's lower half (the duck) starts at y 320.
const HIGH = 200;
const LOW = 560;
const tapAt = (y: number, x = 180): GameInput => ({ kind: 'tap', x, y });
const holdAt = (phase: 'start' | 'end', y: number, ms = 0): GameInput => ({ kind: 'hold', phase, x: 180, y, ms });
const drag = (phase: 'start' | 'move' | 'end', total: number): GameInput => ({ kind: 'hdrag', phase, x: 180 + total, y: 560, dx: 0, total });

const runnerGame = (extra: Record<string, string | number | boolean>, pattern = 'flat', seed = 11) => ({
  params: { speed: 6, gravity: 1, coins: true, theme: 'day', ...extra },
  levels: [{ pattern, seed }],
});

interface RunnerPlay {
  /** Duck the bars (else stand). */
  duck?: boolean;
  /** Jump a second time over the wide holes (else one jump). */
  twice?: boolean;
  /** Jump the crates (else run into them). */
  jumpCrates?: boolean;
  /** Stop as soon as this holds. */
  until?: (s: Record<string, number | boolean | string>) => boolean;
}

/** A scripted runner player; returns how many bars and wide holes it passed. */
function playRunner(h: Harness, seconds: number, how: RunnerPlay = {}): { bars: number; wide: number } {
  const { duck = true, twice = true, jumpCrates = true, until } = how;
  let release = -1;
  let air = -1;
  let last: { duck: boolean; double: boolean; at: number } | null = null;
  const passed = { bars: 0, wide: 0 };
  while (h.t < seconds && !h.over) {
    const s = h.inspect();
    if (until?.(s)) break;
    const next = Number(s.nextHazardIn);
    // A hazard counts as passed once the next one is another (its time jumped up).
    if (last && next > last.at + 0.05) {
      if (last.duck) passed.bars += 1;
      if (last.double) passed.wide += 1;
    }
    last = next > 0 ? { duck: s.nextHazardDuck === true, double: s.nextHazardDouble === true, at: next } : last;
    if (s.grounded && next > 0) {
      if (s.nextHazardDuck) {
        if (duck && next < 0.25 && !s.ducking) h.input(tapAt(LOW));
      } else if (next < 0.3 && (jumpCrates || s.nextHazardWidth === 0)) {
        if (s.nextHazardDouble) {
          h.input(tapAt(HIGH));
          if (twice) air = h.t + 0.32;
        } else if (s.nextHazardHold) {
          h.input(holdAt('start', HIGH));
          release = h.t + 0.45;
        } else h.input(tapAt(HIGH));
      }
    }
    if (air > 0 && h.t >= air) {
      h.input(tapAt(HIGH));
      air = -1;
    }
    if (release > 0 && h.t >= release) {
      h.input(holdAt('end', HIGH, 450));
      release = -1;
    }
    h.frames(1);
  }
  return passed;
}

describe('runner variants', () => {
  it('move: jump keeps the old thumb: a tap low on the screen jumps, as before', () => {
    const h = run(runner, 'play', { overrides: runnerGame({}) });
    h.frames(5);
    h.input(tapAt(LOW));
    h.frames(10);
    expect(Number(h.inspect().height)).toBeGreaterThan(20);
    expect(h.inspect().ducking).toBe(false);
  });

  it('move: duck: a tap on the lower half ducks for a moment, the top half still jumps', () => {
    const h = run(runner, 'play', { overrides: runnerGame({ move: 'duck' }) });
    h.frames(5);
    h.input(tapAt(LOW));
    expect(h.inspect().ducking).toBe(true);
    expect(Number(h.inspect().height)).toBe(0);
    h.frames(Math.ceil(DUCK_SECONDS * 60) + 2);
    expect(h.inspect().ducking).toBe(false);
    // A hold on the lower half keeps it down until the finger lifts.
    h.input(holdAt('start', LOW));
    h.frames(90);
    expect(h.inspect().ducking).toBe(true);
    h.input(holdAt('end', LOW, 1800));
    expect(h.inspect().ducking).toBe(false);
    h.input(tapAt(HIGH));
    h.frames(10);
    expect(Number(h.inspect().height)).toBeGreaterThan(20);
  });

  it('move: duck: ducking passes under a hanging bar; standing or jumping into it crashes', () => {
    const ducked = run(runner, 'play', { overrides: runnerGame({ move: 'duck' }) });
    const passed = playRunner(ducked, 14);
    expect(ducked.over).toBe(false);
    expect(passed.bars).toBeGreaterThanOrEqual(1);

    const stood = run(runner, 'play', { overrides: runnerGame({ move: 'duck' }) });
    playRunner(stood, 14, { duck: false });
    expect(stood.over).toBe(true);
    expect(stood.inspect().ending).toBe('crash');
    expect(stood.inspect().nextHazardDuck).toBe(true);
  });

  it('move: duck: the track has bars only in the duck variant', () => {
    for (const move of ['jump', 'double-jump']) {
      const h = run(runner, 'play', { overrides: runnerGame({ move }) });
      let bars = 0;
      while (h.t < 12 && !h.over) {
        if (h.inspect().nextHazardDuck) bars += 1;
        playRunner(h, h.t + 0.5);
      }
      expect(bars, move).toBe(0);
    }
  });

  it('move: double-jump: a second tap in the air clears a wide hole one jump cannot', () => {
    const twice = run(runner, 'play', { overrides: runnerGame({ move: 'double-jump' }, 'gaps', 7) });
    const passed = playRunner(twice, 14);
    expect(twice.over).toBe(false);
    expect(passed.wide).toBeGreaterThanOrEqual(1);

    const once = run(runner, 'play', { overrides: runnerGame({ move: 'double-jump' }, 'gaps', 7) });
    playRunner(once, 14, { twice: false });
    expect(once.over).toBe(true);
    expect(once.inspect().ending).toBe('fall');
  });

  it('move: double-jump: one air jump per jump, none in the plain runner', () => {
    const h = run(runner, 'play', { overrides: runnerGame({ move: 'double-jump' }) });
    h.frames(5);
    h.input(tapAt(HIGH));
    h.frames(12);
    h.input(tapAt(HIGH));
    expect(h.inspect().airJumps).toBe(1);
    h.input(tapAt(HIGH));
    expect(h.inspect().airJumps).toBe(1);
    const plain = run(runner, 'play', { overrides: runnerGame({}) });
    plain.frames(5);
    plain.input(tapAt(HIGH));
    plain.frames(12);
    const rising = Number(plain.inspect().height);
    plain.input(tapAt(HIGH));
    plain.frames(6);
    expect(plain.inspect().airJumps).toBe(0);
    expect(Number(plain.inspect().height)).toBeLessThan(rising + 40);
  });

  it('obstacles: rows put three to five crates in a row, towers stack them two high', () => {
    const seen = (obstacles: string) => {
      const h = run(runner, 'play', { overrides: runnerGame({ obstacles }) });
      const widths: number[] = [];
      const heights: number[] = [];
      while (h.t < 16 && !h.over) {
        const s = h.inspect();
        if (Number(s.nextHazardWidth) > 0) {
          widths.push(Number(s.nextHazardWidth));
          heights.push(Number(s.nextHazardHeight));
        }
        playRunner(h, h.t + 0.25);
      }
      return { widths: [...new Set(widths)], heights: [...new Set(heights)] };
    };
    const crates = seen('crates');
    const rows = seen('rows');
    const towers = seen('towers');
    expect(Math.min(...rows.widths)).toBeGreaterThanOrEqual(3 * 32 - 2);
    expect(Math.max(...rows.widths)).toBeGreaterThan(Math.max(...crates.widths));
    expect(towers.heights).toEqual([64]);
    expect(Math.max(...crates.heights)).toBeLessThan(64);
  });

  it('powerup: shield: taken from the track, it takes one crash and the run goes on', () => {
    const h = run(runner, 'play', { overrides: runnerGame({ powerup: 'shield' }) });
    playRunner(h, 15, { until: (s) => Number(s.bubble) > 0 });
    expect(Number(h.inspect().bubble)).toBeGreaterThan(0);
    // Now run into the next crate: the bubble pops, the run goes on.
    playRunner(h, h.t + 6, { jumpCrates: false });
    expect(h.inspect().bubble).toBe(0);
    expect(h.over).toBe(true);
    expect(h.sounds.filter((s) => s === 'crash').length).toBe(2);
  });

  it('powerup: magnet pulls for a few seconds; slow-mo slows the run down', () => {
    const m = run(runner, 'play', { overrides: runnerGame({ powerup: 'magnet' }) });
    playRunner(m, 15, { until: (s) => Number(s.magnet) > 0 });
    expect(Number(m.inspect().magnet)).toBeGreaterThan(MAGNET_SECONDS - 0.1);
    playRunner(m, m.t + MAGNET_SECONDS + 0.2);
    expect(m.inspect().magnet).toBe(0);

    const s = run(runner, 'play', { overrides: runnerGame({ powerup: 'slow' }) });
    playRunner(s, 15, { until: (q) => Number(q.slow) > 0 });
    const state = s.inspect();
    expect(Number(state.slow)).toBeGreaterThan(0);
    expect(Number(state.runSpeed)).toBeCloseTo(Number(state.speed) * SLOW_FACTOR, 5);
  });

  it('preview: every move, obstacle style and power-up plays itself, never ending and never asking for input', () => {
    for (const move of ['jump', 'duck', 'double-jump'])
      for (const powerup of ['none', 'shield', 'magnet', 'slow'])
        for (const obstacles of ['crates', 'rows', 'towers']) {
          const h = run(runner, 'preview', { overrides: { params: { speed: 6, gravity: 1, coins: true, theme: 'day', move, obstacles, powerup }, levels: [{ pattern: 'flat', seed: 3 }, { pattern: 'gaps', seed: 4 }, { pattern: 'hills', seed: 5 }] } });
          h.frames(1500);
          const label = `${move} ${obstacles} ${powerup}`;
          expect(h.over, label).toBe(false);
          expect(h.scores.length, label).toBeGreaterThan(0);
          // The demo runs on a while before a crash restarts it: the clip and the feed's live preview show play.
          expect(h.overs.length, label).toBeLessThanOrEqual(6);
        }
  });
});

const tapGame = (extra: Record<string, string | number | boolean>) => ({
  params: { bpm: 90, 'hit-window': 200, lives: 5, mirror: false, beat: 'pulse', ...extra },
  levels: [{ pattern: 'steady', seed: 4 }],
});

/** Plays until the next unjudged note is due (or `limit`), hitting every note on the way in its lane when `hit`. */
function untilNote(h: Harness, test: (s: Record<string, number | boolean | string>) => boolean, limit = 20): Record<string, number | boolean | string> {
  while (h.t < limit && !h.over) {
    const s = h.inspect();
    const at = Number(s.nextNoteAt);
    if (at > 0 && h.t >= at - 0.004) {
      if (test(s)) return s;
      const y = Number(s[`lane${Number(s.nextNoteLane)}y`]);
      if (Number(s.nextNoteHold) > 0) {
        h.frames(Math.round(HOLD_LAG * 60));
        h.input(holdAt('start', y));
        while (h.inspect().holding && !h.over) h.frames(1);
      } else h.input(tapAt(y));
    }
    h.frames(1);
  }
  throw new Error('no such note');
}

describe('tap-timing variants', () => {
  it('lanes: a tap judges only the lane it lands in', () => {
    const h = run(tapTiming, 'play', { overrides: tapGame({ lanes: 'two' }) });
    expect(h.inspect().lanes).toBe(2);
    const first = untilNote(h, () => true);
    const lane = Number(first.nextNoteLane);
    const other = Number(first[`lane${1 - lane}y`]);
    const lives = Number(first.lives);
    h.input(tapAt(other));
    expect(h.inspect().lives).toBe(lives - 1);
    expect(h.score).toBe(0);
    const next = untilNote(h, () => true);
    h.input(tapAt(Number(next[`lane${Number(next.nextNoteLane)}y`])));
    expect(h.inspect().lives).toBe(lives - 1);
    expect(h.score).toBeGreaterThan(0);
  });

  it('lanes: notes ride in every lane of three', () => {
    const h = run(tapTiming, 'play', { overrides: tapGame({ lanes: 'three' }) });
    const lanes = new Set<number>();
    untilNote(h, (s) => {
      lanes.add(Number(s.nextNoteLane));
      return lanes.size === 3;
    });
    expect([...lanes].sort()).toEqual([0, 1, 2]);
  });

  it('holds: a long note needs the hold: a tap on it misses, a hold to its end scores, letting go early misses', () => {
    const h = run(tapTiming, 'play', { overrides: tapGame({ holds: true }) });
    const long = untilNote(h, (s) => Number(s.nextNoteHold) > 0);
    const lives = Number(long.lives);
    h.input(tapAt(380));
    expect(h.inspect().lives).toBe(lives - 1);

    const second = untilNote(h, (s) => Number(s.nextNoteHold) > 0);
    const score = h.score;
    h.frames(Math.round(HOLD_LAG * 60));
    h.input(holdAt('start', 380));
    expect(h.inspect().holding).toBe(true);
    expect(h.score).toBeGreaterThan(score);
    h.frames(Math.ceil(Number(second.nextNoteHold) * 60) - Math.round(HOLD_LAG * 60) + 1);
    h.input(holdAt('end', 380, 1000));
    expect(h.inspect().holding).toBe(false);
    expect(h.inspect().heldDone).toBe(1);
    expect(h.inspect().lives).toBe(lives - 1);

    const third = untilNote(h, (s) => Number(s.nextNoteHold) > 0);
    h.frames(Math.round(HOLD_LAG * 60));
    h.input(holdAt('start', 380));
    h.frames(3);
    h.input(holdAt('end', 380, 400));
    expect(h.inspect().lives).toBe(Number(third.lives) - 1);
    expect(h.inspect().heldDone).toBe(1);
  });

  it('holds off: a hold is ignored, as the tap-only game never heard one', () => {
    const h = run(tapTiming, 'play', { overrides: tapGame({}) });
    h.frames(30);
    h.input(holdAt('start', 380));
    h.input(holdAt('end', 380, 900));
    expect(h.inspect().lives).toBe(5);
  });

  it('preview: every lane count, with and without hold notes, plays itself and scores', () => {
    for (const lanes of ['one', 'two', 'three'])
      for (const holds of [false, true]) {
        const h = run(tapTiming, 'preview', { overrides: { params: { bpm: 110, 'hit-window': 140, lives: 3, mirror: true, beat: 'ring', lanes, holds }, levels: [{ pattern: 'steady', seed: 2 }, { pattern: 'syncopated', seed: 3 }] } });
        h.frames(1500);
        expect(h.over, `${lanes} ${holds}`).toBe(false);
        expect(h.scores.length, `${lanes} ${holds}`).toBeGreaterThan(3);
        if (holds) expect(Number(h.inspect().heldDone) + h.overs.length, `${lanes} holds`).toBeGreaterThan(0);
      }
  });
});

const flickGame = (extra: Record<string, string | number | boolean>) => ({
  params: { friction: 0.05, power: 3, walls: 0, 'tilt-assist': false, table: 'felt', ...extra },
  levels: [{ pattern: 'open', seed: 5 }],
});

/** Flicks straight up (a sideways drag of 0) at the top of the power meter and returns the puck's x 0.5 s later. */
function flickUp(h: Harness): { x: number; launch: number } {
  h.frames(10);
  h.input(drag('start', 0));
  h.input(drag('move', 0));
  h.frames(36);
  h.input(drag('end', 0));
  h.frames(30);
  return { x: Number(h.inspect().puckX), launch: Number(h.inspect().launchX) };
}

describe('flick variants', () => {
  it('wind: pushes a flicked puck sideways, the way it blows; without it the puck flies straight', () => {
    const calm = flickUp(run(flick, 'play', { overrides: flickGame({}) }));
    expect(Math.abs(calm.x - calm.launch)).toBeLessThan(1);
    const windy = run(flick, 'play', { overrides: flickGame({ wind: true }) });
    const wind = Number(windy.inspect().wind);
    expect(Math.abs(wind)).toBeGreaterThan(80);
    const blown = flickUp(windy);
    expect(Math.sign(blown.x - blown.launch)).toBe(Math.sign(wind));
    expect(Math.abs(blown.x - blown.launch)).toBeGreaterThan(5);
  });

  it('wind needs no vertical drag: the same game takes only sideways drags and tilt', () => {
    // The demo player aims with the sideways aim and the meter alone and still scores against the wind.
    const h = run(flick, 'preview', { overrides: { ...flickGame({ wind: true }), levels: [{ pattern: 'open', seed: 5 }, { pattern: 'open', seed: 6 }, { pattern: 'corridor', seed: 7 }] } });
    h.frames(1800);
    expect(h.scores.length).toBeGreaterThan(0);
  });

  it('moving: goals slide from side to side; still goals stay put', () => {
    const still = run(flick, 'play', { overrides: flickGame({}) });
    const x0 = Number(still.inspect().targetX);
    still.frames(60);
    expect(still.inspect().targetX).toBe(x0);
    const moving = run(flick, 'play', { overrides: flickGame({ moving: true }) });
    const xs = new Set<number>();
    for (let i = 0; i < 6; i += 1) {
      xs.add(Math.round(Number(moving.inspect().targetX)));
      moving.frames(15);
    }
    expect(xs.size).toBeGreaterThan(3);
  });

  it('preview: moving goals and wind, alone and together, play themselves and score', () => {
    for (const [moving, wind] of [[true, false], [false, true], [true, true]] as const) {
      const h = run(flick, 'preview', { overrides: { params: { friction: 0.05, power: 3, walls: 1, 'tilt-assist': false, table: 'felt', moving, wind }, levels: [{ pattern: 'open', seed: 8 }, { pattern: 'corridor', seed: 9 }] } });
      h.frames(2400);
      expect(h.over, `${moving} ${wind}`).toBe(false);
      expect(h.scores.length, `${moving} ${wind}`).toBeGreaterThan(0);
    }
  });
});
