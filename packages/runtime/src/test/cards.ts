import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deck } from '@sap/deck';
import { BEAT_LEAD_SECONDS, type Sim } from '../sim';
import type { SimInput } from '../types';
import { checked } from './decks';

/**
 * v2.0 step 18 (`crtmpl2`): the card kinds' decks (`packages/deck/fixtures/cards/<name>.json`, three a kind: Aim, Beat,
 * Ask, Tell, Dress) and the thumbs that play them in the tests. Aim decks are played by `slingThumb` (`./loops`) with the
 * pulls a search over the pull's angle and length found, card after card.
 */
const CARDS = `${join(__dirname, '..', '..', '..', 'deck', 'fixtures', 'cards')}/`;
export const AIM_DECKS = ['pearl-ricochet', 'ghost-knock', 'moon-putt'] as const;
export const BEAT_DECKS = ['dumpling-drums', 'keep-the-fire', 'rooftop-records'] as const;
export const CARD_DECK_NAMES = [...AIM_DECKS, ...BEAT_DECKS] as const;
export type CardDeckName = (typeof CARD_DECK_NAMES)[number];

export function cardDeckJson(name: CardDeckName | string): unknown {
  return JSON.parse(readFileSync(`${CARDS}${name}.json`, 'utf8'));
}
export function cardDeck(name: CardDeckName): Deck {
  return checked(cardDeckJson(name));
}

/**
 * A Beat card's thumb: on every Beat card it meets, a tap in the note's lane `offsetMs` after the note reaches the hit
 * line (a hold for a hold note, lifted when the hold is over); every `skip`th note is let go by (0: none).
 */
export function beatThumb(offsetMs = 0, skip = 0): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let card = '';
  let due = new Map<number, { lane: number; hold: number }>();
  let lanes = 1;
  let n = 0;
  return (sim, _tick, queue) => {
    const s = sim.inspect();
    if (s.card !== card) {
      card = String(s.card);
      const c = sim.deck.cards.find((x) => x.id === card);
      due = new Map();
      lanes = c?.kind === 'beat' ? (c.lanes ?? 1) : 1;
      if (c?.kind === 'beat') {
        const beat = sim.deck.beats?.find((b) => b.id === c.beat);
        for (const t of beat?.taps ?? []) due.set(Math.round(((t.t + BEAT_LEAD_SECONDS * 1000 + offsetMs) / 1000) * 60), { lane: t.lane ?? 0, hold: t.hold ?? 0 });
      }
    }
    // The card's clock in ticks: the input is queued for the tick on which the clock reaches it.
    const at = Math.round(sim.cardTime * 60) + 1;
    const x = (lane: number) => ((lane + 0.5) * 360) / lanes;
    const note = due.get(at);
    if (note) {
      n += 1;
      if (!(skip && n % skip === 0)) queue(note.hold ? { kind: 'hold', phase: 'start', x: x(note.lane), y: 500, ms: 0 } : { kind: 'tap', x: x(note.lane), y: 500 });
    }
    for (const [k, v] of due) if (v.hold && k + Math.round((v.hold / 1000) * 60) === at) queue({ kind: 'hold', phase: 'end', x: x(v.lane), y: 500, ms: v.hold });
  };
}

/**
 * An Aim card's thumb on the card's own clock (so a card's pulls play the same alone or in its deck): when the shot waits,
 * from half a second into the card on every twentieth tick of it, a pull from the shot's spot (sideways first, as a finger
 * must: the input rule's claim) to the card's next pull (stage units: back and down) over 20 ticks, then the release.
 * `pulls` maps a card's id to its pulls in order; a card with none left is not touched (an idle thumb: `{}`).
 */
export function aimThumb(pulls: Readonly<Record<string, ReadonlyArray<{ x: number; y: number }>>>): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let card = '';
  let shot = 0;
  let from: number | null = null;
  return (sim, _tick, queue) => {
    const s = sim.inspect();
    const hero = sim.hero();
    if (s.card !== card) {
      card = String(s.card);
      shot = 0;
      from = null;
    }
    const want = pulls[card]?.[shot];
    if (!hero || s.cardKind !== 'aim' || !want) return;
    const k0 = Math.round(sim.cardTime * 60);
    if (from === null) {
      if (s.inFlight || sim.cardTime < 0.5 || k0 % 20 !== 0) return;
      from = k0;
    }
    const k = k0 - from;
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
