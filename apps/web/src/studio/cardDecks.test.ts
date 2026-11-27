import { describe, expect, it } from 'vitest';
import { deckReading, validateDeckForPlay, type Deck } from '@sap/deck';
import beachBall from '@sap/deck/fixtures/cards/beach-ball.json';
import candyClock from '@sap/deck/fixtures/cards/candy-clock.json';
import dinoHopQuiz from '@sap/deck/fixtures/cards/dino-hop-quiz.json';
import dumplingDrums from '@sap/deck/fixtures/cards/dumpling-drums.json';
import ghostKnock from '@sap/deck/fixtures/cards/ghost-knock.json';
import iceQuizSlide from '@sap/deck/fixtures/cards/ice-quiz-slide.json';
import keepTheFire from '@sap/deck/fixtures/cards/keep-the-fire.json';
import lanternPath from '@sap/deck/fixtures/cards/lantern-path.json';
import lostKite from '@sap/deck/fixtures/cards/lost-kite.json';
import moonPutt from '@sap/deck/fixtures/cards/moon-putt.json';
import pearlRicochet from '@sap/deck/fixtures/cards/pearl-ricochet.json';
import pollenBug from '@sap/deck/fixtures/cards/pollen-bug.json';
import rooftopRecords from '@sap/deck/fixtures/cards/rooftop-records.json';
import showDay from '@sap/deck/fixtures/cards/show-day.json';
import sunRiddles from '@sap/deck/fixtures/cards/sun-riddles.json';
import catalogDrivingTest from '@sap/deck/fixtures/catalog/driving-test.json';
import catalogPearlDive from '@sap/deck/fixtures/catalog/pearl-dive.json';
import catalogSnackShack from '@sap/deck/fixtures/catalog/snack-shack.json';
import catalogCandyParade from '@sap/deck/fixtures/catalog/candy-parade.json';
import catalogMoonBase from '@sap/deck/fixtures/catalog/moon-base.json';
import catalogOgreGate from '@sap/deck/fixtures/catalog/ogre-gate.json';
import catalogHatchlingHike from '@sap/deck/fixtures/catalog/hatchling-hike.json';
import catalogTwoPots from '@sap/deck/fixtures/catalog/two-pots.json';
import { deckRow, renamed, takeOutCard, worldDeck } from './deckrow';
import { timelineRows } from './moments';
import { deckFromStarter } from './starters';
import { lessonsFor } from './teach';
import { dialRows, setCardDial, thingTray, tryEdit } from './tray';

// v2.0 step 18 (`crtmpl2`): Studio opens the card kinds' decks as it opens a starter (a copy under a new id): the deck row,
// every card's world, every thing's tray and lessons, every card's rule cards and dials, an edit held to the player's
// check, a card taken out with what only it used (a Beat card's note things go with it).

const DECKS: ReadonlyArray<[string, unknown]> = [
  ['pearl-ricochet', pearlRicochet],
  ['ghost-knock', ghostKnock],
  ['moon-putt', moonPutt],
  ['dumpling-drums', dumplingDrums],
  ['keep-the-fire', keepTheFire],
  ['rooftop-records', rooftopRecords],
  ['dino-hop-quiz', dinoHopQuiz],
  ['ice-quiz-slide', iceQuizSlide],
  ['sun-riddles', sunRiddles],
  ['lost-kite', lostKite],
  ['candy-clock', candyClock],
  ['lantern-path', lanternPath],
  ['pollen-bug', pollenBug],
  ['show-day', showDay],
  ['beach-ball', beachBall],
  // v2.0 step 20c: the catalog's mixed decks (`fixtures/catalog/`).
  ['driving-test', catalogDrivingTest],
  ['pearl-dive', catalogPearlDive],
  ['snack-shack', catalogSnackShack],
  ['candy-parade', catalogCandyParade],
  ['moon-base', catalogMoonBase],
  ['ogre-gate', catalogOgreGate],
  ['hatchling-hike', catalogHatchlingHike],
  ['two-pots', catalogTwoPots],
];

describe('Studio opens the card kinds’ decks (step 18)', () => {
  for (const [name, json] of DECKS) {
    it(`${name}: the row, every card’s world, every thing’s tray, rule cards and dials; an edit plays`, () => {
      const deck = deckFromStarter({ name, kind: (json as Deck).cards[0]!.kind, deck: json as Deck }, 's-cards', 'a guest');
      expect(validateDeckForPlay(deck).ok).toBe(true);
      const row = deckRow(deck);
      expect(row.map((c) => c.kind)).toEqual(deck.cards.map((c) => c.kind));
      expect(deckReading(deck).cards).toHaveLength(deck.cards.length);
      for (const card of deck.cards) {
        expect(validateDeckForPlay(worldDeck(deck, card.id)).ok, card.id).toBe(true);
        expect(Array.isArray(timelineRows(deck, card))).toBe(true);
        expect(dialRows(deck, card.id).length).toBeGreaterThan(0);
        const edit = tryEdit(deck, (d) => setCardDial(d, card.id, 'timeOfDay', 'dusk'));
        expect(edit.ok, card.id).toBe(true);
      }
      for (const thing of deck.things) {
        expect(thingTray(deck, thing.id).length, thing.id).toBeGreaterThan(0);
        expect(Array.isArray(lessonsFor(deck, thing.id, deck.cards[0]!.id))).toBe(true);
      }
    });
  }

  it('a Beat card’s note things are its own: renamed with the thing, gone with the card that alone used them', () => {
    const deck = deckFromStarter({ name: 'rooftop-records', kind: 'beat', deck: rooftopRecords as Deck }, 's-cards', 'a guest');
    const moved = renamed(deck.cards[1]!, { things: new Map([['moon-cat', 'moon-cat-2']]), counts: new Map(), paths: new Map(), beats: new Map() });
    expect(moved.kind === 'beat' && moved.notes).toEqual(['record', 'star', 'moon-cat-2']);
    const out = takeOutCard(deck, 'chorus');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.deck.things.map((t) => t.id)).not.toContain('moon-cat');
    expect(out.deck.things.map((t) => t.id)).toContain('record');
    expect(validateDeckForPlay(out.deck).ok).toBe(true);
  });

  it('18b: an answer’s pictures are its own things (renamed with them); a card a story goes into is kept, the story’s other cards can go', () => {
    const quiz = deckFromStarter({ name: 'dino-hop-quiz', kind: 'ask', deck: dinoHopQuiz as Deck }, 's-cards', 'a guest');
    const moved = renamed(quiz.cards[0]!, { things: new Map([['raptor', 'raptor-2']]), counts: new Map(), paths: new Map(), beats: new Map() });
    expect(moved.kind === 'ask' && moved.questions[0]?.shows).toEqual(['raptor-2', 'ptero', 'horns']);
    const kite = deckFromStarter({ name: 'lost-kite', kind: 'tell', deck: lostKite as Deck }, 's-cards', 'a guest');
    expect(takeOutCard(kite, 'chase')).toEqual({ ok: false, message: 'a story goes into this card: change that page first' });
    const out = takeOutCard(kite, 'home');
    expect(out.ok).toBe(true);
    if (out.ok) expect(validateDeckForPlay(out.deck).ok).toBe(true);
    expect(deckRow(kite).map((c) => c.kind)).toEqual(['tell', 'run', 'aim', 'tell']);
  });
});
