import { describe, expect, it } from 'vitest';
import { deckKinds } from './deck';
import { randomDeck, rng } from './random';
import type { Deck } from './schema';
import { validateDeck } from './validate';
import { describeIssues } from './validation';
import { CARD_KINDS, EFFECT_KINDS, TRIGGER_KINDS } from './vocabulary';

const SEEDS = 500;

describe('randomDeck (the harness seam)', () => {
  it('only ever returns a valid deck: 500 seeds validate under their own tier', () => {
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomDeck(seed);
      const v = validateDeck(deck);
      expect(v.ok, `seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
    }
  });

  it('is the same deck for the same seed and another for the next', () => {
    expect(randomDeck(7)).toEqual(randomDeck(7));
    expect(randomDeck(7)).not.toEqual(randomDeck(8));
    expect(rng(3)()).toBe(rng(3)());
  });

  it('survives a JSON round trip (what a file or a message carries)', () => {
    for (const seed of [1, 2, 3, 50, 99]) {
      const json: unknown = JSON.parse(JSON.stringify(randomDeck(seed)));
      expect(validateDeck(json).ok, `seed ${seed}`).toBe(true);
    }
  });

  it('takes the card kinds and the tier it is asked for', () => {
    const deck = randomDeck(5, { kinds: ['run', 'ask', 'arena'], tier: 'studio' });
    expect(deckKinds(deck)).toEqual(['run', 'ask', 'arena']);
    expect(deck.tier).toBe('studio');
    expect(validateDeck(deck, { tier: 'studio' }).ok).toBe(true);
    for (const kind of CARD_KINDS) {
      const one = randomDeck(11, { kinds: [kind] });
      expect(deckKinds(one)).toEqual([kind]);
      expect(validateDeck(one).ok, kind).toBe(true);
    }
  });

  it('covers the vocabulary over the seeds: every card kind, trigger and effect, spawners, joints, lights, paths, beats, modes, a remix and the Lite seam', () => {
    const kinds = new Set<string>();
    const triggers = new Set<string>();
    const effects = new Set<string>();
    let spawners = 0;
    let joints = 0;
    let lights = 0;
    let paths = 0;
    let beats = 0;
    let modes = 0;
    let remixes = 0;
    let lite = 0;
    let studio = 0;
    let touch = 0;
    const effectsOf = (deck: Deck) => {
      for (const t of deck.things) for (const rule of t.touch ?? []) effects.add(rule.then.do);
      for (const c of deck.cards) for (const m of c.moments ?? []) effects.add(m.then.do);
    };
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomDeck(seed);
      for (const k of deckKinds(deck)) kinds.add(k);
      for (const c of deck.cards) {
        for (const m of c.moments ?? []) triggers.add(m.when.on);
        spawners += c.spawners?.length ?? 0;
        joints += c.joints?.length ?? 0;
        lights += c.lights?.length ?? 0;
      }
      effectsOf(deck);
      paths += deck.paths?.length ?? 0;
      beats += deck.beats?.length ?? 0;
      modes += deck.things.filter((t) => t.modes?.length).length;
      touch += deck.things.filter((t) => t.touch?.length).length;
      if (deck.remix) remixes += 1;
      if (deck.lite) lite += 1;
      if (deck.tier === 'studio') studio += 1;
    }
    expect([...kinds].sort()).toEqual([...CARD_KINDS].sort());
    expect([...triggers].sort()).toEqual([...TRIGGER_KINDS].sort());
    expect([...effects].sort()).toEqual([...EFFECT_KINDS].sort());
    for (const [name, n] of Object.entries({ spawners, joints, lights, paths, beats, modes, remixes, lite, studio, touch })) expect(n, name).toBeGreaterThan(10);
  });
});
