import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deck } from '@sap/deck';
import type { Sim } from '../sim';
import type { SimInput } from '../types';
import { checked } from './decks';

/**
 * v2.0 step 10 (`e2five0`): the five proven loops' decks (`packages/deck/fixtures/loops/<name>.json`) and the thumbs
 * that play them in the tests: the flyer's (a flap whenever the songbird sinks below the next gap's middle) and the
 * runner's (a tap on every beat of its recorded track, moved by a few milliseconds to prove the timing window).
 */
const LOOPS = `${join(__dirname, '..', '..', '..', 'deck', 'fixtures', 'loops')}/`;
export const LOOP_NAMES = ['puff-flyer', 'neon-rhythm-run', 'hilltop-buggy', 'owlet-sling', 'glow-snake-arena', 'glow-road'] as const;
export type LoopName = (typeof LOOP_NAMES)[number];

export function loopJson(name: LoopName | string): unknown {
  return JSON.parse(readFileSync(`${LOOPS}${name}.json`, 'utf8'));
}
export function loop(name: LoopName): Deck {
  return checked(loopJson(name));
}

/** The flyer's thumb: a flap when the hero is below the next gate's middle and not already rising fast (the first tap starts the card). */
export function flyerThumb(sim: Sim, _tick: number, queue: (input: SimInput) => void): void {
  const hero = sim.hero();
  if (!hero) return;
  if (sim.inspect().waiting) {
    queue({ kind: 'tap', x: 180, y: 320 });
    return;
  }
  // The next pair whose columns the hero has not wholly passed: aim a little under its gap's middle.
  const bottom = sim.bodies.filter((b) => !b.removed && b.pair === 'bottom' && b.x + b.w / 2 > hero.x - hero.w / 2).sort((a, b) => a.x - b.x)[0];
  const top = bottom ? sim.bodies.find((b) => !b.removed && b.pair === 'top' && b.x === bottom.x) : undefined;
  const aim = bottom && top ? (bottom.y - bottom.h / 2 + top.y + top.h / 2) / 2 + 12 : 300;
  if (hero.y > aim && hero.vy > -40) queue({ kind: 'tap', x: 180, y: 320 });
}

/** The runner's thumb: a tap `offsetMs` after every tap of the deck's recorded track (the card's clock, from its start). */
export function runnerThumb(deck: Deck, offsetMs = 0): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  const taps = deck.beats?.[0]?.taps ?? [];
  const due = new Set(taps.map((t) => Math.round(((t.t + offsetMs) / 1000) * 60)));
  return (sim, _tick, queue) => {
    // The card's clock in ticks: the tap is queued for the tick on which the clock reaches it.
    const at = Math.round(sim.cardTime * 60) + 1;
    if (due.has(at) && !sim.inspect().crashing) queue({ kind: 'tap', x: 180, y: 320 });
  };
}

/**
 * v2.0 step 10b: the hill driver's thumb. On the garage it taps the paint `paint` (a row-0 option) and Drive!; on the hill
 * it holds the gas (the right half), and in the air it keeps the buggy level: the brake (the left half) while it noses
 * down, the gas while it noses up, nothing in between. A hold counts from its start, as the input layer sends it.
 */
export function driverThumb(paint = 0): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let pedal: -1 | 0 | 1 = 0;
  let picked = false;
  return (sim, tick, queue) => {
    const s = sim.inspect();
    if (s.cardKind === 'dress') {
      const dress = sim.snapshot().dress;
      const box = !picked && paint > 0 ? dress?.options[paint]?.box : dress?.confirm?.box;
      if (box && tick % 10 === 0) {
        queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
        picked = true;
      }
      return;
    }
    const angle = Number(s.carAngle);
    const air = Number(s.wheelsDown) === 0;
    const want: -1 | 0 | 1 = s.waiting ? 1 : air ? (angle > 0.3 ? -1 : angle < -0.3 ? 1 : 0) : angle > 0.7 ? 0 : 1;
    if (want === pedal) return;
    if (pedal !== 0) queue({ kind: 'hold', phase: 'end', x: pedal === 1 ? 270 : 90, y: 480, ms: 400 });
    if (want !== 0) queue({ kind: 'hold', phase: 'start', x: want === 1 ? 270 : 90, y: 480, ms: 0 });
    pedal = want;
  };
}

/**
 * v2.0 step 10b: the slingshot's thumb: when the owlet waits in its sling, a pull from its spot (sideways first, as a
 * finger must: the input rule’s claim) to the next `pulls` entry (stage units back and down) over 20 ticks, then the release; the
 * next pull when the next shot waits.
 */
export function slingThumb(pulls: ReadonlyArray<{ x: number; y: number }>): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let shot = 0;
  let from: number | null = null;
  return (sim, tick, queue) => {
    const s = sim.inspect();
    const hero = sim.hero();
    if (!hero || s.cardKind !== 'aim') return;
    const want = pulls[Math.min(shot, pulls.length - 1)];
    if (!want) return;
    if (from === null) {
      if (s.inFlight || sim.cardTime < 0.5 || tick % 20 !== 0) return;
      from = tick;
    }
    const k = tick - from;
    const x0 = hero.homeX;
    const y0 = hero.homeY;
    if (k === 0) queue({ kind: 'hdrag', phase: 'start', x: x0 - 13, y: y0, dx: -13, total: -13 });
    else if (k < 20) queue({ kind: 'hdrag', phase: 'move', x: x0 + (want.x * k) / 20, y: y0 + (want.y * k) / 20, dx: want.x / 20, total: (want.x * k) / 20 });
    else {
      queue({ kind: 'hdrag', phase: 'end', x: x0 + want.x, y: y0 + want.y, dx: 0, total: want.x });
      from = null;
      shot += 1;
    }
  };
}

/**
 * v2.0 step 10c: the snake arena's thumb: one drag held from the start, moved every few ticks to the steer a forager would
 * take for the hero (toward berries, away from bodies and the walls: `Sim.forageSteer`, which never draws from the run's
 * stream for it), and from `boostAt` a hold (the dash: a boost) for `boostTicks` ticks.
 */
export function snakeThumb(boostAt = -1, boostTicks = 30): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let down = false;
  return (sim, tick, queue) => {
    const hero = sim.hero();
    if (!hero) return;
    if (!down) {
      queue({ kind: 'hdrag', phase: 'start', x: 180, y: 500, dx: 0, total: 0 });
      down = true;
      return;
    }
    if (tick === boostAt) queue({ kind: 'hold', phase: 'start', x: 180, y: 500, ms: 0 });
    if (tick === boostAt + boostTicks) queue({ kind: 'hold', phase: 'end', x: 180, y: 500, ms: 500 });
    if (tick % 4 === 0) {
      const total = sim.forageSteer(hero) * 80;
      queue({ kind: 'hdrag', phase: 'move', x: 180 + total, y: 500, dx: 0, total });
    }
  };
}

/**
 * v2.0 step 19: Glow Road's thumb: the first tap starts the card; then a hold pressed `lead` ahead of the moth and `down`
 * below it once it comes down (its upward speed under 230), lifted once it has hopped off again (rising faster than 320),
 * so the beam lights the road where it lands and rests the battery in between; after `until` ticks it lets go for good.
 */
export function glowThumb(until = Number.POSITIVE_INFINITY, lead = 70, down = 130): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let holding = false;
  return (sim, tick, queue) => {
    const hero = sim.hero();
    if (!hero) return;
    const spot = { x: hero.x - sim.snapshot().camera.x + lead, y: Math.min(620, hero.y + down) };
    if (sim.inspect().waiting) {
      queue({ kind: 'tap', ...spot });
      return;
    }
    if (tick > until) {
      if (holding) queue({ kind: 'hold', phase: 'end', ...spot, ms: 300 });
      holding = false;
      return;
    }
    if (!holding && hero.vy > -230) {
      queue({ kind: 'hold', phase: 'start', ...spot, ms: 0 });
      holding = true;
    } else if (holding && hero.vy < -320) {
      queue({ kind: 'hold', phase: 'end', ...spot, ms: 300 });
      holding = false;
    }
  };
}
