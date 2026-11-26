import { describe, expect, it } from 'vitest';
import { TOUCH_EFFECTS, thingSentence, validateDeckForPlay } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { FATE_CHOICES, RULE_GRID, RULE_MORE, fateTitle, pairOf, ruleEffects, ruleReads, ruleStart, ruleTitle, ruleValues, withRule } from './rule';
import { tryEdit } from './tray';

// v2.0 step 14b: screen B as data. Two pinched things read "When Frog touches Coin…" (the player's own thing first), the
// grid is the canvas's eight then the rest of the one fixed list, each effect with a value the deck can give it, the
// fates, the rule in plain words; the rule sticks on as one edit that keeps the deck playable (or is refused in words),
// and every pair of every starter under every offered effect and fate plays.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');

describe('pinch two things: a rule', () => {
  it('reads the pair with the player’s thing first, and the canvas’s eight first', () => {
    const deck = starter('run-hop');
    expect(pairOf(deck, 'coin', 'frog')).toEqual({ thing: 'frog', other: 'coin' });
    expect(pairOf(deck, 'frog', 'coin')).toEqual({ thing: 'frog', other: 'coin' });
    expect(pairOf(deck, 'block', 'ground')).toEqual({ thing: 'block', other: 'ground' });
    const pair = pairOf(deck, 'coin', 'frog');
    expect(ruleTitle(deck, pair)).toBe('When Frog touches Coin…');
    expect(fateTitle(deck, pair)).toBe('And the coin');
    expect(RULE_GRID).toEqual(['count', 'ouch', 'bounce', 'carry', 'open', 'say', 'go', 'win']);
    expect([...RULE_GRID, ...RULE_MORE]).toEqual(TOUCH_EFFECTS);
    const tiles = ruleEffects(deck, pair);
    expect(tiles.slice(0, 8).map((t) => t.label)).toEqual(['+1', 'Ouch', 'Bounce', 'Carry it', 'Open a door', 'Say a line', 'Go to a card', 'Win']);
    // One card: nowhere to go.
    expect(tiles.find((t) => t.kind === 'go')?.effect).toBeNull();
    expect(FATE_CHOICES.map((f) => f.label)).toEqual(['Disappears', 'Stays', 'Comes back', 'Follows you']);
  });

  it('starts from the rule the pair wears, else a pickup that vanishes, and reads it in plain words', () => {
    const deck = starter('run-hop');
    const worn = ruleStart(deck, { thing: 'frog', other: 'coin' });
    expect(worn.then).toEqual(deck.things.find((t) => t.id === 'frog')?.touch?.find((r) => r.with === 'coin')?.then);
    const fresh = ruleStart(deck, { thing: 'block', other: 'ground' });
    expect(fresh.then.do).toBe('count');
    expect(fresh.other).toBe('vanishes');
    expect(ruleReads(deck, { thing: 'frog', other: 'coin' }, { then: { do: 'count', count: 'score', by: 1 }, other: 'vanishes' })).toBe('When Frog touches the coin: coins give +1 and vanish.');
    expect(ruleReads(deck, { thing: 'frog', other: 'block' }, { then: { do: 'ouch' }, other: 'stays' })).toBe('When Frog touches the block: blocks hurt.');
  });

  it('offers values from the deck: its counts, its things, its other cards, the words', () => {
    const deck = starter('mixed-frog');
    const pair = pairOf(deck, 'frog', 'coin');
    const counts = ruleValues(deck, pair, { do: 'count', count: deck.counts![0]!.id, by: 1 });
    expect(Array.isArray(counts) && counts.length).toBeGreaterThanOrEqual(deck.counts!.length);
    if (Array.isArray(counts) && deck.counts!.some((c) => c.role === 'lives')) expect(counts.some((v) => v.label.startsWith('−1'))).toBe(true);
    const go = ruleValues(deck, pair, { do: 'go', card: deck.cards[1]!.id });
    expect(Array.isArray(go) && go.length).toBe(deck.cards.length - 1);
    expect(ruleValues(deck, pair, { do: 'say', line: 'Hi' })).toBe('line');
    expect(ruleValues(deck, pair, { do: 'ouch' })).toBeNull();
    const sky = ruleValues(deck, pair, { do: 'sky', to: 'night' });
    expect(Array.isArray(sky) && sky.map((v) => v.label)).toEqual(['Dawn', 'Day', 'Dusk', 'Night']);
  });

  it('sticks the rule on as an edit the player can play, replacing the pair’s rule', () => {
    const deck = starter('run-hop');
    const pair = { thing: 'frog', other: 'coin' };
    const edited = tryEdit(deck, (d) => withRule(d, pair, { then: { do: 'bounce' }, other: 'returns' }));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const frog = edited.deck.things.find((t) => t.id === 'frog')!;
    expect(frog.touch?.filter((r) => r.with === 'coin')).toEqual([{ with: 'coin', then: { do: 'bounce' }, other: 'returns' }]);
    expect(frog.touch?.length).toBe(deck.things.find((t) => t.id === 'frog')!.touch!.length);
    expect(thingSentence(frog, edited.deck)).toContain('Coins bounce you off and come back');
    // A new pair adds a rule; the deck it came from is untouched.
    const added = withRule(deck, { thing: 'block', other: 'ground' }, { then: { do: 'ouch' }, other: 'stays' });
    expect(added.things.find((t) => t.id === 'block')?.touch).toEqual([{ with: 'ground', then: { do: 'ouch' } }]);
    expect(deck.things.find((t) => t.id === 'block')?.touch).toBeUndefined();
  });

  it('every pair of every starter, under every offered effect and fate, plays or is refused in words', () => {
    let stuck = 0;
    for (const s of STARTERS) {
      const deck = deckFromStarter(s, 's-test', 'a guest');
      for (const a of deck.things) {
        for (const b of deck.things) {
          if (a.id === b.id) continue;
          const pair = pairOf(deck, a.id, b.id);
          for (const tile of ruleEffects(deck, pair)) {
            if (!tile.effect) continue;
            for (const fate of FATE_CHOICES) {
              const result = tryEdit(deck, (d) => withRule(d, pair, { then: tile.effect!, other: fate.key }));
              if (result.ok) {
                stuck += 1;
                expect(validateDeckForPlay(result.deck).ok).toBe(true);
              } else expect(result.message).toMatch(/\w/);
            }
          }
        }
      }
    }
    expect(stuck).toBeGreaterThan(500);
    // (Some 4 s alone on this PC, over the 5 s default under the whole suite's load.)
  }, 30_000);
});
