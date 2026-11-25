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
export const LOOP_NAMES = ['puff-flyer', 'neon-rhythm-run'] as const;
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
