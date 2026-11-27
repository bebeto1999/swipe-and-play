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
export const ASK_DECKS = ['dino-hop-quiz', 'ice-quiz-slide', 'sun-riddles'] as const;
export const TELL_DECKS = ['lost-kite', 'candy-clock', 'lantern-path'] as const;
export const DRESS_DECKS = ['pollen-bug', 'show-day', 'beach-ball'] as const;
export const CARD_DECK_NAMES = [...AIM_DECKS, ...BEAT_DECKS, ...ASK_DECKS, ...TELL_DECKS, ...DRESS_DECKS] as const;
export type CardDeckName = (typeof CARD_DECK_NAMES)[number];

/**
 * v2.0 step 20c (`e2catlg`): the mixed decks made for the catalog (`packages/deck/fixtures/catalog/<name>.json`, ids
 * `catalog-<name>`), each two or more card kinds that make one game, played by the same thumbs.
 */
const CATALOG = `${join(__dirname, '..', '..', '..', 'deck', 'fixtures', 'catalog')}/`;
export const CATALOG_DECK_NAMES = ['driving-test', 'pearl-dive', 'snack-shack', 'candy-parade', 'moon-base', 'ogre-gate', 'hatchling-hike', 'two-pots'] as const;
export type CatalogDeckName = (typeof CATALOG_DECK_NAMES)[number];
export function catalogDeckJson(name: CatalogDeckName | string): unknown {
  return JSON.parse(readFileSync(`${CATALOG}${name}.json`, 'utf8'));
}
export function catalogDeck(name: CatalogDeckName): Deck {
  return checked(catalogDeckJson(name));
}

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

const centre = (box: { x: number; y: number; w: number; h: number }) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/**
 * v2.0 step 18b: the cards a deck of mixed kinds holds, each to its own thumb: an Ask card answered (`right`: a pill tapped,
 * or the hero steered under the platform with a sideways drag and jumped onto it; `wrong` the first wrong answer; every
 * `every` frames at most), a Tell card's choices tapped by their words in order (a page that goes on or ends is tapped
 * through), a Run card's hero hopping what comes (`runThumb`), an Aim card by `aimThumb`'s pulls.
 */
export function cardsThumb(options: { pick?: number; beat?: (sim: Sim, tick: number, queue: (input: SimInput) => void) => void; arena?: (sim: Sim, tick: number, queue: (input: SimInput) => void) => void; answer?: 'right' | 'wrong' | readonly ('right' | 'wrong')[]; choices?: readonly string[]; pace?: number; pulls?: Readonly<Record<string, ReadonlyArray<{ x: number; y: number }>>>; run?: (sim: Sim, tick: number, queue: (input: SimInput) => void) => void } = {}): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  const aim = aimThumb(options.pulls ?? {});
  const choices = [...(options.choices ?? [])];
  let dragging = false;
  let wait = 0;
  let answered = 0;
  return (sim, tick, queue) => {
    const s = sim.inspect();
    const snap = sim.snapshot();
    if (wait > 0) {
      wait -= 1;
      return;
    }
    if (s.cardKind === 'aim') return aim(sim, tick, queue);
    if (s.cardKind === 'run') return options.run?.(sim, tick, queue);
    if (s.cardKind === 'arena') return options.arena?.(sim, tick, queue);
    // v2.0 step 20c: a Beat card in a deck of mixed kinds, to its own thumb (`beatThumb`).
    if (s.cardKind === 'beat') return options.beat?.(sim, tick, queue);
    // v2.0 step 18c: a Dress card: the `pick`th look of its (first) row, then its confirm pill when it has rows.
    if (s.cardKind === 'dress' && snap.dress && options.pick !== undefined) {
      const mine = snap.dress.options.find((o) => o.target.kind === 'part' && (o.target.id === `dress-${(options.pick ?? 0) + 1}` || o.target.id === `dress-r0-${options.pick}`));
      const box = mine && mine.state !== 'picked' ? mine.box : snap.dress.confirm?.box;
      if (box) {
        queue({ kind: 'tap', ...centre(box) });
        wait = 20;
      }
      return;
    }
    if (s.cardKind === 'tell' && snap.tell) {
      const want = choices[0];
      const pick = snap.tell.choices.find((c) => c.text === want);
      if (pick) {
        choices.shift();
        queue({ kind: 'tap', ...centre(pick.box) });
        wait = options.pace ?? 20;
      } else if (!snap.tell.choices.length) {
        queue({ kind: 'tap', x: 180, y: 500 });
        wait = 30;
      }
      return;
    }
    if (s.cardKind === 'ask' && snap.ask && options.answer) {
      const card = sim.deck.cards.find((c) => c.id === s.card);
      const q = card?.kind === 'ask' ? card.questions[snap.ask.index] : undefined;
      if (!q || snap.ask.answers.some((a) => a.state !== 'plain')) return;
      const policy = typeof options.answer === 'string' ? options.answer : (options.answer[answered] ?? 'right');
      const want = policy === 'right' ? q.right : q.right === 0 ? 1 : 0;
      const box = snap.ask.answers.find((a) => a.target.kind === 'question' && a.target.answer === want)?.box;
      if (!box) return;
      if (box.h > 24) {
        queue({ kind: 'tap', ...centre(box) });
        answered += 1;
        wait = 20;
        return;
      }
      // A platform (solid from below too): run to beside it, jump, and steer over it on the way up.
      const hero = sim.hero();
      if (!hero) return;
      const middle = box.x + box.w / 2;
      const side = middle < 180 ? 1 : -1;
      const spot = middle + side * (box.w / 2 + hero.w / 2 + 6);
      const steer = (to: number) => {
        const total = Math.max(-80, Math.min(80, (to - hero.x) * 2));
        queue({ kind: 'hdrag', phase: dragging ? 'move' : 'start', x: 180 + total, y: 560, dx: 0, total });
        dragging = true;
      };
      if (hero.grounded && hero.y > box.y) {
        if (Math.abs(spot - hero.x) > 6) return steer(spot);
        if (dragging) {
          queue({ kind: 'hdrag', phase: 'end', x: 180, y: 560, dx: 0, total: 0 });
          dragging = false;
          return;
        }
        queue({ kind: 'tap', x: 180, y: 560 });
        answered += 1;
        return;
      }
      if (!hero.grounded && hero.y + hero.h / 2 < box.y) steer(middle);
    }
  };
}

/** v2.0 step 18b: a Run card's hero kept in the air by flaps (a flier) or hopping what comes along the ground (a jumper). */
export function hopThumb(flier: boolean, height = 300): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  return (sim, _tick, queue) => {
    const hero = sim.hero();
    if (!hero) return;
    if (flier) {
      if (hero.y > height && hero.vy > -40) queue({ kind: 'tap', x: 180, y: 320 });
      return;
    }
    const ahead = sim.bodies.some((b) => !b.removed && b !== hero && b.kind === 'still' && b.w < 100 && b.x > hero.x && b.x - hero.x < 70 && Math.abs(b.y - hero.y) < 40);
    if (ahead && hero.grounded) queue({ kind: 'tap', x: 180, y: 320 });
  };
}

/**
 * v2.0 step 18c: Pollen Bug's catcher: a sideways drag held under the lowest pollen, sliding away from a spider coming down
 * on it. v2.0 step 20c: any catch (`good` things caught, `bad` dodged); `floor` also walks to a good thing already lying on
 * the ground and dodges a bad one there.
 */
export function catchThumb(good: readonly string[] = ['pollen'], bad: readonly string[] = ['spider'], floor = false): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let down = false;
  return (sim, tick, queue) => {
    const hero = sim.hero();
    if (!hero || tick % 3) return;
    const live = (things: readonly string[]) => sim.bodies.filter((b) => !b.removed && things.includes(b.thing) && (floor ? b.y <= hero.y + 4 : b.y < hero.y));
    const food = live(good).sort((a, b) => b.y - a.y)[0];
    const foe = live(bad).find((b) => Math.abs(b.x - hero.x) < hero.w && hero.y - b.y < 220);
    let to = food ? food.x : 180;
    if (foe) to = foe.x < 180 ? foe.x + 140 : foe.x - 140;
    const total = Math.max(-80, Math.min(80, (to - hero.x) * 2));
    queue({ kind: 'hdrag', phase: down ? 'move' : 'start', x: 180 + total, y: 560, dx: 0, total });
    down = true;
  };
}

/**
 * v2.0 step 20c: a Run card played on a beat of the deck: a tap when the card's clock reaches each of its taps (`offsetMs`
 * late), the rhythm runner's thumb on the card's own clock (Candy Parade marches the beat its Beat card taught).
 */
export function onBeatThumb(beat: string, offsetMs = 0): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  return (sim, _tick, queue) => {
    const taps = sim.deck.beats?.find((b) => b.id === beat)?.taps ?? [];
    const at = Math.round(sim.cardTime * 60) + 1;
    if (taps.some((t) => Math.round(((t.t + offsetMs) / 1000) * 60) === at)) queue({ kind: 'tap', x: 180, y: 320 });
  };
}

/** v2.0 step 20c: a flier that flaps up to the next `thing` ahead (within 300 units), else keeps to `rest` (Pearl Dive's pearls). */
export function chaseThumb(thing: string, rest = 340): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  return (sim, _tick, queue) => {
    const hero = sim.hero();
    if (!hero) return;
    const next = sim.bodies.filter((b) => !b.removed && b.thing === thing && b.x + b.w / 2 > hero.x - hero.w / 2).sort((a, b) => a.x - b.x)[0];
    const target = next && next.x - hero.x < 300 ? next.y + 8 : rest;
    if (hero.y > target && hero.vy > -40) queue({ kind: 'tap', x: 180, y: 320 });
  };
}

/**
 * v2.0 step 20c: Hatchling Hike's hunter: walks (a sideways drag) to the nearest egg not yet following, jumps to one on a
 * ledge above it and over a `foe` close by.
 */
export function huntThumb(thing: string, foe: string): (sim: Sim, tick: number, queue: (input: SimInput) => void) => void {
  let down = false;
  return (sim, tick, queue) => {
    const hero = sim.hero();
    if (!hero || tick % 3) return;
    const left = sim.bodies.filter((b) => !b.removed && b.thing === thing && b.move?.does !== 'with-you');
    const target = left.sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];
    const near = sim.bodies.some((b) => !b.removed && b.thing === foe && Math.abs(b.x - hero.x) < 60 && Math.abs(b.y - hero.y) < 40);
    if (hero.grounded && (near || (target && target.y < hero.y - 30 && Math.abs(target.x - hero.x) < 70))) queue({ kind: 'tap', x: 180, y: 300 });
    const total = Math.max(-80, Math.min(80, ((target ? target.x : 180) - hero.x) * 2));
    queue({ kind: 'hdrag', phase: down ? 'move' : 'start', x: 180 + total, y: 560, dx: 0, total });
    down = true;
  };
}
