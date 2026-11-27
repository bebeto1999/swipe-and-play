import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import { BEAT_LEAD_SECONDS, Sim } from './sim';
import { aimThumb, beatThumb, cardDeck, cardDeckJson, CARD_DECK_NAMES, type CardDeckName } from './test/cards';
import { checked } from './test/decks';
import type { SimEvent } from './types';

/**
 * v2.0 step 18 (`crtmpl2`): the card kinds' decks played on the runtime, as step 10 proved its loops: a scripted good
 * player wins (an Aim deck with the pulls a search over a pull's angle and length found, card by card; a Beat deck with a
 * tap on every note), an idle one loses, the twist fires, and a run replays to the tick. Part 18a: Aim and Beat.
 */
type Pulls = Record<string, Array<{ x: number; y: number }>>;
const events = <K extends SimEvent['kind']>(list: readonly SimEvent[], kind: K) => list.filter((e): e is Extract<SimEvent, { kind: K }> => e.kind === kind);
const cardsOf = (list: readonly SimEvent[]) => events(list, 'card').map((e) => e.id);
const one = (name: CardDeckName, card: string) => {
  const json = cardDeckJson(name) as { cards: Array<{ id: string }> };
  return checked({ ...json, cards: [json.cards.find((c) => c.id === card)] });
};

/** The good players' pulls (stage units back and down from the shot), found by the search and kept here as the deck's proof. */
export const GOOD_PULLS: Readonly<Record<'pearl-ricochet' | 'ghost-knock' | 'moon-putt', Pulls>> = {
  'pearl-ricochet': { lagoon: [{ x: 74, y: -50 }], cave: [{ x: 92, y: -34 }], wreck: [{ x: 27, y: 0 }, { x: -99, y: -28 }, { x: -108, y: -31 }] },
  'ghost-knock': { hall: [{ x: -64, y: 109 }], library: [{ x: -44, y: 116 }], attic: [{ x: -59, y: 100 }, { x: -34, y: 118 }] },
  'moon-putt': { 'hole-1': [{ x: -84, y: 84 }, { x: -73, y: 104 }], 'hole-2': [{ x: -111, y: 69 }], 'hole-3': [{ x: -98, y: 85 }] },
};

describe('the card kinds’ decks load for play and replay to the tick (step 18)', () => {
  for (const name of CARD_DECK_NAMES) {
    it(`${name} loads as the player loads it and a run of it replays to the tick`, () => {
      expect(loadDeck(cardDeckJson(name)).id).toBe(`cards-${name}`);
      const deck = cardDeck(name);
      const thumb = name in GOOD_PULLS ? aimThumb(GOOD_PULLS[name as keyof typeof GOOD_PULLS]) : beatThumb(30, 7);
      const first = record(deck, 2, 60 * 25, thumb);
      expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
    });
  }
});

describe('Aim: pull and release', () => {
  for (const name of ['pearl-ricochet', 'ghost-knock', 'moon-putt'] as const) {
    it(`${name}: the good player clears every card; an idle one loses to the clock`, () => {
      const deck = cardDeck(name);
      const good = record(deck, 1, 60 * 240, aimThumb(GOOD_PULLS[name]));
      expect(good.result.state).toBe('over');
      expect(good.result.won).toBe(true);
      expect(cardsOf(good.result.events)).toEqual(deck.cards.map((c) => c.id));
      expect(good.result.score).toBeGreaterThan(0);
      const idle = record(deck, 1, 60 * 100, aimThumb({}));
      expect(idle.result.state).toBe('over');
      expect(idle.result.won).toBe(false);
      expect(cardsOf(idle.result.events)).toEqual([deck.cards[0]!.id]);
    });
  }

  it('Pearl Ricochet’s twist: no gravity, so the fish flies straight and banks off the rocks to a pearl behind them', () => {
    const sim = new Sim(one('pearl-ricochet', 'lagoon'));
    sim.start();
    const fish = sim.hero()!;
    for (let i = 0; i < 120; i += 1) sim.step();
    expect(fish.y).toBe(fish.homeY);
    const { result } = record(one('pearl-ricochet', 'lagoon'), 1, 60 * 8, aimThumb({ lagoon: GOOD_PULLS['pearl-ricochet'].lagoon!.slice(0, 1) }));
    const touches = events(result.events, 'touch').filter((e) => e.a === 'fish');
    // It meets a rock (a bank) before a pearl.
    const rock = touches.findIndex((e) => e.b === 'rock' || e.b === 'stone');
    const pearl = touches.findIndex((e) => e.b === 'pearl');
    expect(rock).toBeGreaterThanOrEqual(0);
    expect(pearl).toBeGreaterThan(rock);
  });

  it('Ghost Knock’s twist: the dark hall lit by the kid’s lantern and the candles; the ghosts drift and glow', () => {
    const sim = new Sim(cardDeck('ghost-knock'));
    sim.start();
    sim.step();
    expect(sim.darkness()).toBe('dark');
    const lit = sim.litLights().map((l) => l.thing);
    expect(lit).toEqual(expect.arrayContaining(['kid', 'candle', 'ghost']));
    const ghost = sim.bodies.find((b) => b.thing === 'ghost')!;
    const y0 = ghost.y;
    for (let i = 0; i < 60; i += 1) sim.step();
    expect(ghost.y).not.toBe(y0);
  });

  it('Moon Putt’s twist: the next shot waits where the last one stopped, never pulled back into the ground', () => {
    const deck = one('moon-putt', 'hole-1');
    const pulls = GOOD_PULLS['moon-putt']['hole-1']!;
    const sim = new Sim(deck);
    sim.start();
    const thumb = aimThumb({ 'hole-1': [pulls[0]!] });
    const rover = sim.hero()!;
    const tee = { x: rover.homeX, y: rover.homeY };
    let pulled = false;
    for (let t = 1; t <= 60 * 9 && Number(sim.inspect().shots) === 4; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
      if (sim.inspect().inFlight === false && Math.round(sim.cardTime * 60) > 31) pulled ||= rover.x === tee.x && rover.y === tee.y;
    }
    expect(pulled).toBe(true);
    for (let t = 0; t < 60 * 8 && sim.inspect().inFlight !== false; t += 1) sim.step();
    expect(sim.inspect()).toMatchObject({ shots: 3, inFlight: false });
    expect(rover.homeX).not.toBe(tee.x);
    expect(Math.abs(rover.x - rover.homeX) + Math.abs(rover.y - rover.homeY)).toBe(0);
  });
});

describe('Beat: timing to music', () => {
  for (const name of ['dumpling-drums', 'keep-the-fire', 'rooftop-records'] as const) {
    it(`${name}: a tap on every note wins (on time and 60 ms late); every fifth let go loses; an idle player loses`, () => {
      const deck = cardDeck(name);
      const notes = deck.cards.reduce((n, c) => n + (c.kind === 'beat' ? (deck.beats?.find((b) => b.id === c.beat)?.taps.length ?? 0) : 0), 0);
      for (const offset of [0, 60]) {
        const { result } = record(deck, 1, 60 * 120, beatThumb(offset));
        expect(result.won, `${offset} ms`).toBe(true);
        expect(result.score).toBe(notes);
      }
      const sloppy = record(deck, 1, 60 * 120, beatThumb(0, 5));
      expect(sloppy.result.won).toBe(false);
      const idle = record(deck, 1, 60 * 120, () => {});
      expect(idle.result).toMatchObject({ state: 'over', won: false, score: 0 });
      // Idle, the card is lost within its misses' worth of notes after the first reaches the line.
      expect(idle.result.hashes.length).toBeLessThan(60 * 20);
    });
  }

  it('Dumpling Drums’ twist: every eight snacks a cupcake drops onto the counter, and they pile up', () => {
    const { result } = record(cardDeck('dumpling-drums'), 1, 60 * 120, beatThumb());
    const spawned = events(result.events, 'moment').length;
    expect(spawned).toBeGreaterThanOrEqual(7);
    const sim = new Sim(cardDeck('dumpling-drums'));
    sim.start();
    const thumb = beatThumb();
    for (let t = 1; t <= 60 * 30; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
    }
    const cupcakes = sim.bodies.filter((b) => b.thing === 'cupcake' && !b.removed);
    expect(cupcakes.length).toBeGreaterThanOrEqual(4);
    for (const c of cupcakes) expect(c.y).toBeLessThan(600);
  });

  it('Keep the Fire’s twist: every second miss puts a flame out (the fire goes dark), a run of hits lights one again', () => {
    const sim = new Sim(cardDeck('keep-the-fire'));
    sim.start();
    sim.step();
    expect(sim.litLights().map((l) => l.thing).sort()).toEqual(['flame-a', 'flame-b', 'flame-c']);
    // Let the first two notes go by: the left flame goes out.
    for (let t = 0; t < 60 * (BEAT_LEAD_SECONDS + 4); t += 1) sim.step();
    expect(sim.litLights().map((l) => l.thing)).not.toContain('flame-a');
    // A good player keeps every flame; a sloppy one loses two and wins one back at 16.
    const sloppy = record(cardDeck('keep-the-fire'), 1, 60 * 120, beatThumb(0, 4));
    const lights = events(sloppy.result.events, 'light').map((e) => `${e.thing}:${e.lit ? 'on' : 'off'}`);
    expect(lights).toEqual(expect.arrayContaining(['flame-a:off', 'flame-b:off', 'flame-a:on']));
  });

  it('Rooftop Records’ twist: the verse in two lanes, then the chorus in three, stricter, the score carried', () => {
    const { result } = record(cardDeck('rooftop-records'), 1, 60 * 120, beatThumb());
    expect(cardsOf(result.events)).toEqual(['verse', 'chorus']);
    const deck = cardDeck('rooftop-records');
    const [verse, chorus] = deck.cards;
    expect(verse?.kind === 'beat' && [verse.lanes, verse.window]).toEqual([2, 'forgiving']);
    expect(chorus?.kind === 'beat' && [chorus.lanes, chorus.window]).toEqual([3, 'strict']);
    // Two ticks late is inside the verse's window (forgiving, 180 ms) and far outside the chorus's (strict, 70 ms): the verse
    // is played whole, the chorus lost.
    const late = record(deck, 1, 60 * 120, beatThumb(120));
    expect(cardsOf(late.result.events)).toEqual(['verse', 'chorus']);
    expect(late.result.won).toBe(false);
    const verseNotes = deck.beats?.find((b) => b.id === 'verse')?.taps.length ?? 0;
    expect(late.result.score).toBe(verseNotes);
  });
});
