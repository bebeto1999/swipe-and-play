import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Deck } from '../schema';
import { validateDeck } from '../validate';
import { GAME_MAX_BYTES } from '../vocabulary';
import { checkDeckWeight, deckArtRefs, deckPictureRefs } from './weight';

// A game's weight (v2.0 step 6): the deck's JSON, its pack and its own pictures, at most 6 MB.
const DIR = fileURLToPath(new URL('../../fixtures/', import.meta.url));
const fixture = (name: string): Deck => {
  const v = validateDeck(JSON.parse(readFileSync(`${DIR}${name}.json`, 'utf8')));
  if (!v.ok) throw new Error(name);
  return v.deck;
};
const PHOTO = 'photos/0f3c2b1a-5d6e-4f70-8a9b-0c1d2e3f4a5b/ab12cd34ab12cd34ab12cd34ab12cd34ab12cd34ab12cd34ab12cd34ab12cd34.png';

describe('the pictures a deck names', () => {
  it('lists every look once (things, their modes, Dress options) and the own pictures apart from the pack’s', () => {
    const dress = fixture('dress-frog');
    expect(deckArtRefs(dress)).toEqual(expect.arrayContaining(['pack:hero', 'pack:hero-hat', 'pack:tile', PHOTO]));
    expect(new Set(deckArtRefs(dress)).size).toBe(deckArtRefs(dress).length);
    expect(deckPictureRefs(dress)).toEqual([PHOTO]);
    expect(deckPictureRefs(fixture('run-hop'))).toEqual([]);
  });
});

describe('checkDeckWeight', () => {
  it('adds the JSON, the pack and the own pictures, each picture once', () => {
    const deck = fixture('dress-frog');
    const weight = checkDeckWeight(deck, { packBytes: 1_200_000, pictureBytes: (ref) => (ref === PHOTO ? 9000 : null) });
    expect(weight.deck).toBe(new TextEncoder().encode(JSON.stringify(deck)).length);
    expect(weight.pack).toBe(1_200_000);
    expect(weight.pictures).toBe(9000);
    expect(weight.bytes).toBe(weight.deck + 1_209_000);
    expect(weight.issues).toEqual([]);
  });

  it('refuses a game over 6 MB, in words', () => {
    const deck = fixture('run-hop');
    const weight = checkDeckWeight(deck, { deckBytes: 2000, packBytes: GAME_MAX_BYTES - 1000 });
    expect(weight.issues).toEqual([{ path: '', message: 'a game (its JSON, its pack and its own pictures) weighs at most 6 MB (6291456 bytes), this one weighs 6292456 bytes' }]);
    expect(checkDeckWeight(deck, { deckBytes: 1000, packBytes: GAME_MAX_BYTES - 1000 }).issues).toEqual([]);
  });

  it('a part it cannot weigh is an issue: a check that cannot weigh does not pass', () => {
    const weight = checkDeckWeight(fixture('dress-frog'), {});
    expect(weight.unknown).toEqual(['meadow', PHOTO]);
    expect(weight.issues.map((i) => i.message)).toEqual(['"meadow" could not be weighed', `"${PHOTO}" could not be weighed`]);
    expect(weight.issues[0]?.path).toBe('pack');
  });
});

describe('validateDeck with the files’ weights', () => {
  it('holds the whole game under the cap when the caller knows the weights, the JSON alone otherwise', () => {
    const json = readFileSync(`${DIR}run-hop.json`, 'utf8');
    expect(validateDeck(json).ok).toBe(true);
    expect(validateDeck(json, { weights: { packBytes: 1_000_000 } }).ok).toBe(true);
    const heavy = validateDeck(json, { weights: { packBytes: GAME_MAX_BYTES } });
    expect(heavy.ok).toBe(false);
    if (!heavy.ok) expect(heavy.issues[0]?.message).toContain('weighs at most 6 MB');
    const unweighed = validateDeck(json, { weights: {} });
    expect(unweighed.ok ? [] : unweighed.issues).toEqual([{ path: 'pack', message: '"meadow" could not be weighed' }]);
  });
});
