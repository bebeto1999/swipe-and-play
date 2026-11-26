import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RULE_THENS, RULE_WHENS, cardSentence, momentSentence, spawnerSentence, thenReads, thenStarter, travelSentence, triggerReads, whenStarter } from './cards';
import { randomCardDeck, randomDeck, randomThingDeck } from './random';
import type { Card, Deck } from './schema';
import { MODE_WORDS, NORMAL_MODE, effectReads, thingSentence } from './trays';

/**
 * v2.0 step 14d: the readings in plain English. A mode switch once read "the frog turns hat" (step 12's THEN of a mode
 * effect); every mode word and Normal now reads naturally, and a sweep over every reading the harness can make (the fixtures,
 * the loops and 192 random decks: cards, spawners, things, touch rules, every WHEN with every THEN that fits) flags the
 * broken patterns a template can leave (a doubled article, "a" before a vowel's sound in a word we write, an empty slot, a
 * stray space before punctuation, a singular count that "start"s).
 */
const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Deck;
const frogDeck = (mode: string): Deck => {
  const deck = read(`${fixtures}mixed-frog.json`);
  return { ...deck, things: deck.things.map((t) => (t.id === 'frog' ? { ...t, modes: [{ id: mode }] } : t)) };
};

describe('a mode switch reads as plain English (v2.0 step 14d)', () => {
  const then: Record<string, string> = {
    angry: 'the frog gets angry',
    happy: 'the frog gets happy',
    sleepy: 'the frog gets sleepy',
    fast: 'the frog speeds up',
    giant: 'the frog grows giant',
    tiny: 'the frog shrinks to tiny',
    ghost: 'the frog turns into a ghost',
    hat: 'the frog puts on a hat',
    normal: 'the frog goes back to normal',
  };
  const touch: Record<string, string> = {
    angry: 'make the frog angry',
    happy: 'make the frog happy',
    sleepy: 'make the frog sleepy',
    fast: 'speed the frog up',
    giant: 'make the frog giant',
    tiny: 'shrink the frog to tiny',
    ghost: 'turn the frog into a ghost',
    hat: 'put a hat on the frog',
    normal: 'turn the frog back to normal',
  };

  it('every one of the eight names and Normal, as a rule card’s THEN and after a touch’s subject', () => {
    expect(Object.keys(then).sort()).toEqual([...MODE_WORDS, NORMAL_MODE].sort());
    for (const mode of [...MODE_WORDS, NORMAL_MODE]) {
      const deck = frogDeck(mode);
      const card = deck.cards[0] as Card;
      const effect = { do: 'mode', thing: 'frog', mode } as const;
      expect(thenReads(effect, deck, card), mode).toBe(then[mode]);
      expect(momentSentence({ when: { on: 'time', seconds: 30 }, then: effect }, deck, card), mode).toBe(`At 30 s, ${then[mode]}.`);
      expect(effectReads(effect, deck), mode).toBe(touch[mode]);
    }
  });

  it('the mixed starter’s own switch, and a mode named outside the list', () => {
    const deck = read(`${fixtures}mixed-frog.json`);
    const card = deck.cards[0] as Card;
    expect(deck.cards.flatMap((c) => (c.moments ?? []).map((m) => momentSentence(m, deck, c)))).toContain('When homework eaten reaches 20, the frog puts on a hat.');
    expect(thenReads({ do: 'mode', thing: 'frog', mode: 'super-boost' }, deck, card)).toBe('the frog switches to its super boost mode');
    expect(effectReads({ do: 'mode', thing: 'frog', mode: 'super-boost' }, deck)).toBe('switch the frog to its super boost mode');
  });
});

describe('every reading the harness can make (the sweep)', () => {
  const decks: Deck[] = [];
  for (const dir of ['', 'loops/', 'swap/']) for (const file of readdirSync(`${fixtures}${dir}`)) if (file.endsWith('.json') && !file.includes('recording')) decks.push(read(`${fixtures}${dir}${file}`));
  for (let seed = 0; seed < 64; seed += 1) decks.push(randomCardDeck(seed), randomThingDeck(seed), randomDeck(seed));

  /** Patterns no reading should have. Proportionate: what a template's slip leaves, not English at large. */
  const BROKEN: ReadonlyArray<[string, RegExp]> = [
    ['an empty or unfilled slot', /\{\w+\}|undefined|NaN|\[object|null\b/],
    ['two spaces', / {2}/],
    ['a space before punctuation', / [,.:;!?]/],
    ['doubled punctuation', /[,.]{2}|, ,/],
    ['a doubled article', /\b(a|an|the) (a|an|the)\b/i],
    ['"a" before a vowel in our own words', /\ba (angry|apple|answer|arena|aim|ask|egg|empty|ending|extra|ice|orange|owl|umbrella)\b/i],
    ['"an" before a consonant in our own words', /\ban (b|c|d|f|g|h|j|k|l|m|n|p|q|r|s|t|v|w|x|y|z)[a-z]*\b/],
    ['a mode word after "turns"', /\bturns? (the [a-z ]+ )?(angry|happy|sleepy|fast|giant|tiny|hat|normal)\b/],
    ['a singular count that "start"s afresh', /\b(Score|Progress|Battery|Fuel|Timer|Distance) start afresh\b/],
  ];
  const lines = new Map<string, string>();
  const add = (where: string, text: string) => {
    if (!lines.has(text)) lines.set(text, where);
  };
  for (const deck of decks) {
    add(`${deck.id} travel`, travelSentence(deck));
    for (const thing of deck.things) {
      add(`${deck.id} ${thing.id}`, thingSentence(thing, deck));
      for (const rule of thing.touch ?? []) add(`${deck.id} ${thing.id} touch`, effectReads(rule.then, deck));
    }
    for (const card of deck.cards) {
      add(`${deck.id} ${card.id}`, cardSentence(card, deck));
      for (const s of card.spawners ?? []) add(`${deck.id} ${card.id} ${s.id}`, spawnerSentence(s, deck));
      for (const w of RULE_WHENS) {
        const when = whenStarter(w, deck, card);
        if (!when) continue;
        add(`${deck.id} ${card.id} when ${w}`, triggerReads(when, deck, card));
        for (const t of RULE_THENS) {
          const effect = thenStarter(t, deck, card, when);
          if (!effect) continue;
          add(`${deck.id} ${card.id} ${w} → ${t}`, momentSentence({ when, then: effect }, deck, card));
          add(`${deck.id} ${card.id} touch ${t}`, effectReads(effect, deck));
        }
      }
    }
  }

  it('reads thousands of lines and none has a broken pattern', () => {
    expect(lines.size).toBeGreaterThan(5000);
    const broken = [...lines].flatMap(([text, where]) => BROKEN.filter(([, pattern]) => pattern.test(text)).map(([why]) => `${why} (${where}): ${text}`));
    expect(broken.slice(0, 10)).toEqual([]);
  });

  it('every sentence of a card and a thing starts with a capital and ends with a full stop', () => {
    for (const [text, where] of lines) {
      if (!/ (travel|touch)$|when |→| touch /.test(where) && /^[a-z]/.test(text)) expect.soft(text, where).toMatch(/^[A-Z“]/);
    }
    for (const deck of decks.slice(0, 20)) for (const card of deck.cards) expect(cardSentence(card, deck)).toMatch(/[.!?”]$/);
  });
});
