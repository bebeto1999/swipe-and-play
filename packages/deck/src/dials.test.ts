import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dialsReads } from './cards';
import { dialReadingsOf, dialsOf } from './deck';
import type { Deck } from './schema';
import { dialRangeIssues, validateDeck, validateDeckForPlay } from './validate';
import { DIALS, DIAL_CUSTOM_KEYS, DIAL_DEFAULTS, DIAL_RANGES, DIAL_WORDS, DIAL_WORD_LEVELS, clampDial, dialNumberLabel, dialOwnLabel, dialWordFor } from './vocabulary';

// v2.0 step 29 (`xovyv8y`): a custom number beside a dial's word. The number wins on its layer, a card's layer hides the
// deck's per dial, the runtime clamps, `validateDeck` names a value past the cap and `validateDeckForPlay` lets it play.

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const fixture = (name: string): Deck => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as Deck;
const runHop = () => fixture('run-hop');
const withDials = (deck: Deck, dials: Record<string, unknown>, card?: Record<string, unknown>): Deck => {
  const next = structuredClone(deck);
  next.dials = { ...(next.dials ?? {}), ...dials } as Deck['dials'];
  if (card) next.cards[0]!.dials = { ...(next.cards[0]!.dials ?? {}), ...card } as Deck['dials'];
  return next;
};

describe('the custom scale', () => {
  it('has one key, one range and every word placed, for every dial', () => {
    for (const dial of DIALS) {
      expect(DIAL_CUSTOM_KEYS[dial]).toMatch(/^[a-z][A-Za-z]+$/);
      expect(DIAL_RANGES[dial].min).toBeLessThan(DIAL_RANGES[dial].max);
      for (const word of DIAL_WORDS[dial]) {
        const at = DIAL_WORD_LEVELS[dial][word];
        expect(at, `${dial} ${word}`).toBeDefined();
        expect(at!).toBeGreaterThanOrEqual(DIAL_RANGES[dial].min);
        expect(at!).toBeLessThanOrEqual(DIAL_RANGES[dial].max);
        // The word's level reads back as that word.
        expect(dialWordFor(dial, at!)).toBe(word);
      }
    }
    expect(DIAL_WORD_LEVELS.gravity.normal).toBe(1);
    expect(DIAL_WORD_LEVELS.speed.normal).toBe(1);
    expect(DIAL_WORD_LEVELS.bounce.rubber).toBe(DIAL_RANGES.bounce.max);
    expect(DIAL_WORD_LEVELS.chaos.wild).toBe(100);
  });
  it('clamps to the cap, reads a bad value as the default word’s level, and the hours wrap', () => {
    expect(clampDial('gravity', 4)).toBe(3);
    expect(clampDial('gravity', -1)).toBe(0);
    expect(clampDial('speed', 0.1)).toBe(0.5);
    expect(clampDial('speed', 1.3)).toBe(1.3);
    expect(clampDial('darkness', 250)).toBe(100);
    expect(clampDial('gravity', NaN)).toBe(1);
    expect(clampDial('timeOfDay', 'noon')).toBe(12);
    expect(dialWordFor('timeOfDay', 23)).toBe('night');
    expect(dialWordFor('timeOfDay', 7)).toBe('dawn');
    expect(dialWordFor('timeOfDay', 15)).toBe('day');
    expect(dialWordFor('gravity', 0.2)).toBe('none');
    expect(dialWordFor('gravity', 2.9)).toBe('heavy');
  });
  it('reads as a figure: 1.6x, 60%, 7:00, and the row’s pill', () => {
    expect(dialNumberLabel('gravity', 1.6)).toBe('1.6x');
    expect(dialNumberLabel('speed', 2)).toBe('2x');
    expect(dialNumberLabel('chaos', 60)).toBe('60%');
    expect(dialNumberLabel('timeOfDay', 7)).toBe('7:00');
    expect(dialOwnLabel('gravity', 1.6)).toBe('Your own · 1.6x');
  });
});

describe('what a card reads', () => {
  it('a deck of words reads as it always did (every fixture)', () => {
    for (const file of readdirSync(FIXTURES).filter((f) => f.endsWith('.json'))) {
      const deck = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as Deck;
      for (const card of deck.cards) {
        expect(dialsOf(deck, card)).toEqual({ ...DIAL_DEFAULTS, ...deck.dials, ...card.dials });
        for (const dial of DIALS) expect(dialReadingsOf(deck, card)[dial].custom).toBeNull();
      }
    }
  });
  it('the number wins over the word on its layer, clamped, and reads as its nearest word', () => {
    const deck = withDials(runHop(), { gravity: 'heavy', gravityX: 0.3 });
    const r = dialReadingsOf(deck, deck.cards[0]);
    expect(r.gravity).toEqual({ word: 'floaty', custom: 0.3 });
    expect(dialsOf(deck, deck.cards[0]).gravity).toBe('floaty');
    const past = withDials(runHop(), { gravityX: 9 });
    expect(dialReadingsOf(past, past.cards[0]).gravity).toEqual({ word: 'heavy', custom: 3 });
  });
  it('a card that says anything about a dial hides the deck’s, word or number', () => {
    const wordOverNumber = withDials(runHop(), { gravityX: 2.5 }, { gravity: 'none' });
    expect(dialReadingsOf(wordOverNumber, wordOverNumber.cards[0]).gravity).toEqual({ word: 'none', custom: null });
    const numberOverWord = withDials(runHop(), { gravity: 'heavy' }, { gravityX: 0 });
    expect(dialReadingsOf(numberOverWord, numberOverWord.cards[0]).gravity).toEqual({ word: 'none', custom: 0 });
    // Another dial on the card leaves this one to the deck.
    const other = withDials(runHop(), { speedX: 1.5 }, { gravity: 'heavy' });
    expect(dialReadingsOf(other, other.cards[0]).speed).toEqual({ word: 'hectic', custom: 1.5 });
  });
  it('reads a custom as its figure', () => {
    expect(dialsReads({ gravity: 'heavy', gravityX: 1.6, hour: 7, darknessPct: 40 } as Deck['dials'])).toEqual(['gravity 1.6x', 'at 7:00', 'darkness 40%']);
    expect(dialsReads({ gravity: 'heavy' })).toEqual(['heavy gravity']);
  });
});

describe('the validator', () => {
  it('lets a custom within its cap through, on the deck and on a card', () => {
    const deck = withDials(runHop(), { gravityX: 1.6, speedX: 0.5 }, { hour: 23, chaosPct: 100 });
    expect(validateDeck(deck).ok).toBe(true);
    expect(dialRangeIssues(deck)).toEqual([]);
  });
  it('refuses one past the cap in plain words, where the player still plays it at the clamp', () => {
    const deck = withDials(runHop(), { gravityX: 4 }, { darknessPct: 120 });
    const checked = validateDeck(deck);
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.issues.map((i) => i.path)).toEqual(['dials.gravityX', 'cards.0.dials.darknessPct']);
      expect(checked.issues[0]?.message).toBe('Gravity goes from 0x to 3x: 4x plays at 3x');
      expect(checked.issues[1]?.message).toBe('Darkness goes from 0% to 100%: 120% plays at 100%');
    }
    expect(validateDeckForPlay(deck).ok).toBe(true);
  });
  it('refuses a custom that is not a number at the shape', () => {
    const deck = withDials(runHop(), { gravityX: 'lots' });
    expect(validateDeckForPlay(deck).ok).toBe(false);
    expect(dialRangeIssues({ dials: { gravityX: Number.NaN } as Deck['dials'], cards: [] })[0]?.message).toBe('Gravity wants a number from 0x to 3x');
  });
});
