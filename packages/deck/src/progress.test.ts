import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Deck } from './schema';
import { describeIssues } from './validation';
import { validateDeck } from './validate';
import { bestChoices, bestCountsOf, fixedThings, isProgressive, keptCountOf, progressReading, unlockableThings, unlockReads, withBest, withDaily, withLevels, withUnlock, withoutUnlock } from './progress';
import { UNLOCKS_MAX } from './vocabulary';

const read = (path: string): Deck => {
  const v = validateDeck(JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', path), 'utf8')));
  if (!v.ok) throw new Error(describeIssues(v.issues));
  return v.deck;
};
const levels = read('progress/coin-levels.json');
const frog = read('mixed-frog.json');
const issues = (deck: unknown) => {
  const v = validateDeck(deck);
  return v.ok ? [] : v.issues.map((i) => `${i.path}: ${i.message}`);
};

describe('the progression stickers (v2.0 step 21)', () => {
  it('the test deck wears all three and reads them in plain words', () => {
    expect(keptCountOf(levels)?.id).toBe('coins');
    expect(bestCountsOf(levels)).toEqual(['coins']);
    expect(isProgressive(levels)).toBe(true);
    expect(isProgressive(frog)).toBe(false);
    expect(progressReading(levels)).toEqual([
      'Keeps your best run of coins.',
      'Every card is a level (3 in all), and you go on from the one you reached.',
      'The star comes at level 2.',
      'The gem comes when your best run reaches 1 coins.',
    ]);
    expect(progressReading(withDaily(levels, true)).at(-1)).toBe('A new game every day, the same for everyone.');
    expect(progressReading(withDaily(levels, true))[0]).toBe('Keeps your best run of coins of the day.');
  });

  it('a best rule card keeps its count without the sticker', () => {
    const card = frog.cards[0];
    if (!card) throw new Error('no card');
    const deck = { ...frog, cards: [{ ...card, moments: [...(card.moments ?? []), { when: { on: 'best' as const, count: (frog.counts ?? [])[0]?.id ?? 'score' }, then: { do: 'sky' as const, to: 'night' as const } }] }, ...frog.cards.slice(1)] };
    expect(bestCountsOf(deck)).toHaveLength(1);
    expect(isProgressive(deck)).toBe(true);
  });

  it('refuses what cannot work, in plain words', () => {
    expect(issues({ ...levels, progress: { best: 'nope' } })).toEqual(['progress.best: no count "nope" in this game to keep the best of']);
    expect(issues({ ...levels, progress: { levels: true, unlocks: [{ thing: 'frog', level: 2 }] } })).toEqual(['progress.unlocks[0].thing: The frog is in the game from the start: it is the player on a card']);
    expect(issues({ ...levels, progress: { unlocks: [{ thing: 'star', level: 2 }] } })).toEqual(['progress.unlocks[0].level: an unlock by level needs Levels on']);
    expect(issues({ ...levels, progress: { levels: true, unlocks: [{ thing: 'star', level: 4 }] } })).toEqual(['progress.unlocks[0].level: this game has 3 levels, not 4']);
    expect(issues({ ...levels, progress: { unlocks: [{ thing: 'gem', best: 3 }] } })).toEqual(['progress.unlocks[0].best: an unlock by your best needs Best run on']);
    expect(issues({ ...levels, progress: { best: 'coins', unlocks: [{ thing: 'gem', best: 3, level: 2 }] } })[0]).toContain('one of the two');
  });

  it('a card player, a goal thing, a Dress card thing and a joint stay out of unlocks', () => {
    expect(unlockableThings(levels).map((t) => t.id)).toEqual(['coin', 'star', 'gem', 'ground']);
    const fixed = fixedThings(frog);
    expect(fixed.get('frog')).toBe('it is the player on a card');
  });

  it('the edits are pure and keep the deck valid; turning a sticker off takes its unlocks with it', () => {
    const plain = { ...levels, progress: undefined };
    delete (plain as { progress?: unknown }).progress;
    const best = withBest(plain, 'coins');
    expect(best.progress).toEqual({ best: 'coins' });
    const both = withLevels(best, true);
    const one = withUnlock(both, { thing: 'star', level: 2 });
    expect(one?.progress?.unlocks).toEqual([{ thing: 'star', level: 2 }]);
    const two = one && withUnlock(one, { thing: 'gem', best: 5 });
    expect(two && issues(two)).toEqual([]);
    expect(two && unlockReads(two, { thing: 'gem', best: 5 })).toBe('The gem comes when your best run reaches 5 coins.');
    // The same thing's unlock is replaced, not doubled.
    expect(two && withUnlock(two, { thing: 'gem', best: 10 })?.progress?.unlocks).toEqual([{ thing: 'star', level: 2 }, { thing: 'gem', best: 10 }]);
    expect(withUnlock(both, { thing: 'frog', level: 2 })).toBeNull();
    expect(two && withLevels(two, false).progress).toEqual({ best: 'coins', unlocks: [{ thing: 'gem', best: 5 }] });
    expect(two && withBest(two, null).progress).toEqual({ levels: true, unlocks: [{ thing: 'star', level: 2 }] });
    expect(two && withoutUnlock(withoutUnlock(two, 'gem'), 'star').progress).toEqual({ best: 'coins', levels: true });
    expect('progress' in withBest(withLevels(plain, false), null)).toBe(false);
    expect(withDaily(plain, true).daily).toBe(true);
    expect('daily' in withDaily(withDaily(plain, true), false)).toBe(false);
    expect(plain.progress).toBeUndefined();
  });

  it('at most UNLOCKS_MAX unlocks; the best choices are the counts that grow', () => {
    expect(UNLOCKS_MAX).toBe(8);
    expect(bestChoices(levels).map((c) => c.id)).toEqual(['coins']);
  });
});
