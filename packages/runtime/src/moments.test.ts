import { CARD_KIND_PAIRS, cardKindsOf, describeIssues, deckReading, randomCardDeck, validateDeck, type Card, type Deck, type Thing } from '@sap/deck';
import { CARD_KINDS, EFFECT_KINDS, TRIGGER_KINDS } from '@sap/deck/vocabulary';
import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import type { Sim } from './sim';
import { TRIGGER_STATUS } from './stickers';
import { body, checked, deck, drag, fixture, heroOf, run, started, tap } from './test/decks';
import type { SimEvent, SimInput } from './types';

/**
 * v2.0 step 12 (`crlevel`): cards and moments on the runtime. A game is a deck of up to eight cards of the seven kinds; the
 * things and the counts travel from card to card (one count store, a card's `reset`, a thing's trays and rules wherever it is
 * placed, a mode and a Dress pick worn on); each card's rule cards fire on its timeline, the new `miss` among them; and the
 * cards' harness (`randomCardDeck`): every deck plays card to card under a thumb and replays to the tick, every kind and every
 * (kind, next kind) pair is visited, every trigger but `best` (step 21) fires and every effect runs.
 */

const COIN: Thing = { id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } };
const BOSS: Thing = { id: 'boss', name: 'Boss', look: { art: 'pack:enemy-1', size: 'big' }, body: { is: 'floats' }, modes: [{ id: 'angry', look: { art: 'pack:enemy-2', size: 'huge' } }] };
const COUNTS: Deck['counts'] = [
  { id: 'score', label: 'Score', start: 0, role: 'score' },
  { id: 'lives', label: 'Lives', start: 3, role: 'lives', max: 3 },
  { id: 'coins', label: 'Coins', start: 0, role: 'own' },
];
/** The hero lands on a coin at the first tick (its touch rule counts it); the boss floats out of the way. */
const PUT: Card['put'] = [{ of: 'hero', x: 148, y: 400 }, { of: 'coin', x: 150, y: 405 }, { of: 'ground', x: 0, y: 600 }, { of: 'boss', x: 280, y: 200 }];
const hero: Partial<Thing> = { touch: [{ with: 'coin', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' }], counts: ['coins', 'lives'] };
const go = (seconds: number, card: string) => ({ when: { on: 'time' as const, seconds }, then: { do: 'go' as const, card } });

describe('modes, a small state machine per thing (v2.0 step 14c: Studio writes them)', () => {
  it('a switch to a mode wears its trays, a switch to a mode that swaps nothing (Studio’s Normal) wears the thing’s own again', () => {
    const boss: Thing = { ...BOSS, modes: [{ id: 'normal' }, ...(BOSS.modes ?? [])] };
    const machine = deck({
      things: [boss],
      card: {
        put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, { of: 'boss', x: 280, y: 200 }],
        moments: [
          { when: { on: 'time', seconds: 0.5 }, then: { do: 'mode', thing: 'boss', mode: 'angry' } },
          { when: { on: 'time', seconds: 1 }, then: { do: 'mode', thing: 'boss', mode: 'normal' } },
        ],
      },
    });
    const sim = started(checked(machine));
    const big = body(sim, 'boss')?.w;
    run(sim, 40);
    expect(body(sim, 'boss')).toMatchObject({ mode: 'angry', w: 160 });
    run(sim, 30);
    expect(body(sim, 'boss')?.mode).toBe('normal');
    expect(body(sim, 'boss')?.w).toBe(big);
  });
});

describe('things and counts travel from card to card', () => {
  const travel = deck({
    hero,
    things: [COIN, BOSS],
    counts: COUNTS,
    cards: [
      { id: 'dress', kind: 'dress', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], thing: 'hero', options: [{ label: 'Plain', look: { art: 'pack:hero' } }, { label: 'Big hat', look: { art: 'pack:hero-2', size: 'big' } }] },
      { id: 'run', kind: 'run', put: [...PUT, { of: 'ground', x: 720, y: 600 }], moments: [{ when: { on: 'start' }, then: { do: 'count', count: 'score', by: 5 } }, { when: { on: 'count', count: 'coins', reaches: 1 }, then: { do: 'mode', thing: 'boss', mode: 'angry' } }, go(1, 'arena')] },
      { id: 'arena', kind: 'arena', put: PUT, reset: ['lives'], moments: [{ when: { on: 'start' }, then: { do: 'ouch' } }, go(1, 'ask')] },
      { id: 'ask', kind: 'ask', put: [{ of: 'hero', x: 148, y: 400 }], questions: [{ text: 'Two and two?', answers: ['Four', 'Five'], right: 0 }] },
    ],
  });

  it('the one count store carries every count on, a card’s reset starts the named ones afresh, the score never', () => {
    const sim = started(travel);
    const option = sim.snapshot().dress?.options[1]?.box;
    if (!option) throw new Error('no option');
    run(sim, 1, { 1: tap(option.x + option.w / 2, option.y + option.h / 2) });
    run(sim, 60);
    expect(sim.card.id).toBe('run');
    // The Run card: +5 at its start, the coin under the hero at its first tick.
    run(sim, 2);
    expect([sim.counts.get('score'), sim.counts.get('coins'), sim.counts.get('lives')]).toEqual([5, 1, 3]);
    run(sim, 60);
    expect(sim.card.id).toBe('arena');
    // The arena's start costs a life after its reset (3, then 2); the coins and the score came along; its coin counts again.
    run(sim, 2);
    expect([sim.counts.get('score'), sim.counts.get('coins'), sim.counts.get('lives')]).toEqual([5, 2, 2]);
    run(sim, 60);
    expect(sim.card.id).toBe('ask');
    expect(sim.inspect().cards).toBe(4);
  });

  it('a thing placed on several cards keeps its trays and rules; a Dress pick and a mode are worn on the later cards', () => {
    const sim = started(travel);
    const option = sim.snapshot().dress?.options[1]?.box;
    if (!option) throw new Error('no option');
    run(sim, 1, { 1: tap(option.x + option.w / 2, option.y + option.h / 2) });
    run(sim, 63);
    expect(sim.card.id).toBe('run');
    // The pick's big hat: the frog is 96 wide on the Run card, and the coin it lands on counts (its touch rule travelled).
    expect(heroOf(sim).w).toBe(96);
    expect(body(sim, 'boss')?.mode).toBe('angry');
    run(sim, 62);
    expect(sim.card.id).toBe('arena');
    expect(heroOf(sim).w).toBe(96);
    // The boss is still angry on the arena (a mode is the run's, like a pick): huge.
    expect(body(sim, 'boss')).toMatchObject({ mode: 'angry', w: 160 });
    expect(sim.counts.get('coins')).toBe(2);
    // The deck reads what travels.
    expect(deckReading(travel).travel).toBe('Your hero, your score, your lives, your coins and your rules travel with you from card to card.');
  });

  it('the cards’ caps hold at load: eight cards on the free tier, fifty on the Studio tier, twelve rule cards a card', () => {
    const cards = (n: number) => Array.from({ length: n }, (_, i): Card => ({ id: `c${i}`, kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], moments: [go(0.5, `c${(i + 1) % n}`)] }));
    const base = { v: 2, id: 'caps-cards', title: 'Caps', creator: 'test', tags: ['chill'], length: 'short', pack: 'test', counts: COUNTS, things: [{ id: 'hero', name: 'Hero', look: { art: 'pack:hero' }, body: { is: 'falls' }, control: [{ on: 'tap', does: 'jump' }] }, { id: 'ground', name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still' } }] };
    expect(() => loadDeck({ ...base, cards: cards(8) })).not.toThrow();
    expect(() => loadDeck({ ...base, cards: cards(9) })).toThrow(/at most 8 cards in a game, this one has 9 \(the Studio tier allows 50\)/);
    const fifty = loadDeck({ ...base, tier: 'studio', cards: cards(50) });
    const sim = started(fifty);
    run(sim, 31 * 50);
    // A Studio deck of fifty cards plays them all in turn (each goes on at half a second), back round to the first.
    expect(sim.inspect().cards).toBeGreaterThan(50);
    const twelve = cards(1);
    twelve[0]!.moments = Array.from({ length: 13 }, (_, i) => ({ when: { on: 'time' as const, seconds: i }, then: { do: 'say' as const, line: `Line ${i}` } }));
    expect(() => loadDeck({ ...base, cards: twelve })).toThrow(/at most 12 rule cards on a card/);
  });
});

describe('the `miss` rule card (“you miss 3”)', () => {
  const beat = (moments: Card['moments'], misses = 5) =>
    deck({
      counts: COUNTS,
      beats: [{ id: 'b', taps: [{ t: 0 }, { t: 400 }, { t: 800 }, { t: 1200 }] }],
      cards: [
        { id: 'beat', kind: 'beat', beat: 'b', misses, put: [], moments } as Card,
        { id: 'after', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive', seconds: 60 } },
      ],
    });
  /** Four stray taps (a tap with no note near it is a miss), at ticks 10, 20, 30 and 40. */
  const STRAYS = { 10: tap(), 20: tap(), 30: tap(), 40: tap() };
  const fired = (sim: Sim): SimEvent[] => sim.drain().filter((e) => e.kind === 'moment');

  it('runs: a Beat card’s misses fire it at its number, once, or every time with `every`; a stray tap is a miss', () => {
    expect(TRIGGER_STATUS.miss).toBe('runs');
    const once = started(beat([{ when: { on: 'miss', times: 2 }, then: { do: 'count', count: 'score', by: 10 } }]));
    run(once, 40, STRAYS);
    expect(once.inspect().misses).toBe(4);
    expect(once.counts.get('score')).toBe(10);
    const every = started(beat([{ when: { on: 'miss', times: 2 }, then: { do: 'count', count: 'score', by: 10 }, every: true }]));
    run(every, 40, STRAYS);
    expect(every.counts.get('score')).toBe(20);
  });

  it('a miss rule card that moves the run on comes before the card’s own loss; a note that passes the line unhit is a miss', () => {
    // The card is lost at 3 misses; a rule card at 3 switches to the next card first, so the run goes on.
    const sim = started(beat([{ when: { on: 'miss', times: 3 }, then: { do: 'go', card: 'after' } }], 3));
    run(sim, 30, STRAYS);
    expect(sim.state).toBe('playing');
    expect(sim.card.id).toBe('after');
    expect(fired(sim)).toHaveLength(1);
    // Without it the third miss loses the card (and, not a `retry` card, the game).
    const lost = started(beat([], 3));
    run(lost, 30, STRAYS);
    expect(lost.state).toBe('over');
    // A note that passes the line unhit is a miss too: no taps, the notes go by.
    const passed = started(beat([{ when: { on: 'miss', times: 1 }, then: { do: 'say', line: 'Missed one!' } }]));
    run(passed, 60 * 2.5);
    expect(passed.drain().some((e) => e.kind === 'say' && e.line === 'Missed one!')).toBe(true);
  });

  it('an Ask card’s wrong answer is a miss', () => {
    const ask = deck({
      counts: COUNTS,
      cards: [
        {
          id: 'quiz',
          kind: 'ask',
          put: [],
          questions: [
            { text: 'Two and two?', answers: ['Four', 'Five'], right: 0 },
            { text: 'Three and three?', answers: ['Six', 'Seven'], right: 0 },
          ],
          moments: [{ when: { on: 'miss', times: 1 }, then: { do: 'count', count: 'coins', by: 7 } }],
        },
      ],
    });
    const sim = started(ask);
    const wrong = sim.snapshot().ask?.answers?.[1]?.box;
    if (!wrong) throw new Error('no answer');
    run(sim, 2, { 2: tap(wrong.x + wrong.w / 2, wrong.y + wrong.h / 2) });
    expect(sim.counts.get('lives')).toBe(2);
    expect(sim.counts.get('coins')).toBe(7);
  });

  it('a miss on a card a player cannot miss on is refused before it plays', () => {
    expect(() => checked({ ...fixture('run-hop'), cards: [{ ...fixture('run-hop').cards[0], moments: [{ when: { on: 'miss', times: 1 }, then: { do: 'win' } }] }] })).toThrow(/"You miss" plays on a Beat or an Ask card/);
  });
});

/** The harness thumb: a tap high on the screen every 40 ticks (it starts a tap-to-start card; a stray on a Beat card), a sideways pull now and then. */
const THUMB = (_sim: Sim, tick: number, queue: (input: SimInput) => void) => {
  if (tick % 40 === 20) queue(tap(180, 120));
  if (tick % 400 === 100) queue(drag('start', 0, 500));
  if (tick % 400 === 102) queue(drag('move', -60, 560));
  if (tick % 400 === 104) queue(drag('end', -60, 560));
};

describe('the cards’ harness: every deck of cards plays card to card and replays to the tick', () => {
  const SEEDS = 64;
  it(`${SEEDS} decks of one to eight cards validate, load, play every card in turn, and replay; every kind, pair, trigger and effect comes up`, () => {
    const visited = new Set<string>();
    const pairs = new Set<string>();
    const triggers = new Set<string>();
    const effects = new Set<string>();
    let reachedLast = 0;
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const d = randomCardDeck(seed);
      const v = validateDeck(d);
      expect(v.ok, `seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      const loaded = loadDeck(JSON.parse(JSON.stringify(d)));
      const { replay: log, result } = record(loaded, d.seed ?? 0, 60 * 40, THUMB);
      let last: Card | null = null;
      for (const e of result.events) {
        if (e.kind === 'card') {
          const card = loaded.cards[e.index] as Card;
          visited.add(card.kind);
          if (last && seed < CARD_KIND_PAIRS.length && e.index === loaded.cards.indexOf(last) + 1) pairs.add(`${last.kind}>${card.kind}`);
          last = card;
        }
        if (e.kind === 'moment') {
          const m = loaded.cards.find((c) => c.id === e.card)?.moments?.[e.index];
          if (m) {
            triggers.add(m.when.on);
            effects.add(m.then.do);
          }
        }
      }
      if (last && loaded.cards.indexOf(last) === loaded.cards.length - 1) reachedLast += 1;
      expect(cardKindsOf(seed)).toEqual(loaded.cards.map((c) => c.kind));
      if (seed % 4 === 0) expect(replay(loaded, log).hashes, `seed ${seed}`).toEqual(result.hashes);
    }
    expect([...visited].sort()).toEqual([...CARD_KINDS].sort());
    for (const [a, b] of CARD_KIND_PAIRS) expect(pairs.has(`${a}>${b}`), `${a} → ${b}`).toBe(true);
    // Every trigger fires but the best (step 21 keeps a player's best); every effect runs.
    expect([...triggers].sort()).toEqual(TRIGGER_KINDS.filter((t) => t !== 'best').sort());
    expect([...effects].sort()).toEqual([...EFFECT_KINDS].sort());
    // Nearly every run reaches its last card (a loss on the way ends a few).
    expect(reachedLast).toBeGreaterThan(SEEDS * 0.8);
  }, 300_000);
});
