import { describe, expect, it } from 'vitest';
import type { RuleCard } from './cards';
import { starterGame } from './editor';
import type { Game } from './game';
import { addGameLevel, duplicateGameLevel, moveGameLevel, nextLevelSeed, remapLevelCards, removeGameLevel } from './levelEdit';
import { runner, tapTiming } from './manifests/index';
import { validateCreatorGame, withDerivedLength } from './editor';

/** The creator rules on a draft whose length its levels give (the editor derives it on every change). */
const valid = (game: Game) => {
  const checked = validateCreatorGame(runner, withDerivedLength(runner, game));
  return checked.ok ? true : checked.issues;
};

/** A runner draft with three levels (the first and the last painted) and cards on levels 2 and 3, and one on time. */
function draft(): Game {
  const game = starterGame(runner, { id: 'level-edit', creator: 'a guest', title: 'Moves' });
  game.levels = [
    { pattern: 'flat', seed: 1, pieces: [{ at: 3, kind: 'crate' }] },
    { pattern: 'hills', seed: 2 },
    { pattern: 'gaps', seed: 3, pieces: [{ at: 4, kind: 'coins' }, { at: 8, kind: 'tower' }] },
  ];
  game.rules = [
    { when: 'level', value: 2, effect: 'sky', to: 'night' },
    { when: 'level', value: 3, effect: 'boss' },
    { when: 'time', value: 30, effect: 'speed', to: 'faster' },
  ];
  return game;
}
const shape = (game: Game) => game.levels.map((l) => `${l.pattern}:${(l.pieces ?? []).map((p) => `${p.at}${p.kind}`).join('+')}`);
const cards = (game: Game) => (game.rules ?? []).map((c) => `${c.when}${c.value}${c.effect}`);

describe('the level list on a whole draft (v1.2 step 5): what belongs to a level follows it', () => {
  it('a move takes the pieces with the level and renumbers the level cards', () => {
    const moved = moveGameLevel(draft(), 2, 0);
    if (!moved) throw new Error('refused');
    expect(shape(moved)).toEqual(['gaps:4coins+8tower', 'flat:3crate', 'hills:']);
    // "level 3" was gaps, now first; "level 2" was hills, now third; the time card is untouched.
    expect(cards(moved)).toEqual(['level3sky', 'level1boss', 'time30speed']);
    expect(valid(moved)).toBe(true);
    const back = moveGameLevel(moved, 0, 2);
    expect(back && shape(back)).toEqual(shape(draft()));
    expect(back && cards(back)).toEqual(cards(draft()));
  });

  it('a move one step later or earlier swaps the two levels and their cards', () => {
    const later = moveGameLevel(draft(), 1, 2);
    expect(later && cards(later)).toEqual(['level3sky', 'level2boss', 'time30speed']);
    const earlier = moveGameLevel(draft(), 1, 0);
    expect(earlier && cards(earlier)).toEqual(['level1sky', 'level3boss', 'time30speed']);
  });

  it('refuses a move in place or out of range', () => {
    expect(moveGameLevel(draft(), 1, 1)).toBeNull();
    expect(moveGameLevel(draft(), 0, 3)).toBeNull();
    expect(moveGameLevel(draft(), -1, 0)).toBeNull();
  });

  it('duplicate: a copy right after the original (pattern, seed, pieces), later cards shift on, the copy gets none', () => {
    const copied = duplicateGameLevel(runner, draft(), 0);
    if (!copied) throw new Error('refused');
    expect(shape(copied)).toEqual(['flat:3crate', 'flat:3crate', 'hills:', 'gaps:4coins+8tower']);
    expect(copied.levels[1]?.seed).toBe(1);
    expect(copied.levels[1]?.pieces).not.toBe(copied.levels[0]?.pieces);
    expect(cards(copied)).toEqual(['level3sky', 'level4boss', 'time30speed']);
    expect(valid(copied)).toBe(true);
  });

  it('duplicate refuses at the level maximum and past the game’s painted maximum', () => {
    const full = draft();
    full.levels = Array.from({ length: runner.levels.max }, (_, i) => ({ pattern: 'flat', seed: i + 1 }));
    expect(duplicateGameLevel(runner, full, 0)).toBeNull();
    const crowded = draft();
    const pieces = Array.from({ length: 40 }, (_, i) => ({ at: 2 + i * 0.5, kind: 'coins' as const }));
    crowded.levels = [0, 1, 2, 3].map((i) => ({ pattern: 'hills', seed: i + 1, pieces }));
    expect(duplicateGameLevel(runner, crowded, 0)).toBeNull();
    expect(duplicateGameLevel(runner, crowded, 0) === null && crowded.levels.length).toBe(4);
  });

  it('delete: the level’s own cards go with it, the later ones shift back; refused at the minimum', () => {
    const gone = removeGameLevel(runner, draft(), 1);
    if (!gone) throw new Error('refused');
    expect(shape(gone)).toEqual(['flat:3crate', 'gaps:4coins+8tower']);
    expect(cards(gone)).toEqual(['level2boss', 'time30speed']);
    expect(valid(gone)).toBe(true);
    const one = draft();
    one.levels = [{ pattern: 'flat', seed: 1 }];
    one.rules = [{ when: 'level', value: 1, effect: 'boss' }];
    expect(removeGameLevel(runner, one, 0)).toBeNull();
    // The last card going takes the `rules` key with it.
    const lone = draft();
    lone.rules = [{ when: 'level', value: 2, effect: 'boss' }];
    expect(removeGameLevel(runner, lone, 1)).not.toHaveProperty('rules');
  });

  it('add: at the end with a new seed, nothing renumbered; refused at the maximum or for a pattern the template lacks', () => {
    const base = draft();
    const added = addGameLevel(runner, base, 'hills', nextLevelSeed(base.levels));
    expect(added && shape(added)).toEqual([...shape(base), 'hills:']);
    expect(added?.levels.at(-1)?.seed).toBe(4);
    expect(added && cards(added)).toEqual(cards(base));
    expect(addGameLevel(runner, base, 'loops')).toBeNull();
    expect(addGameLevel(tapTiming, { levels: Array.from({ length: tapTiming.levels.max }, () => ({ pattern: 'steady' })) }, 'steady')).toBeNull();
  });

  it('remapLevelCards keeps every other card and drops the ones whose level went', () => {
    const rules: RuleCard[] = [{ when: 'score', value: 100, effect: 'boss' }, { when: 'level', value: 1, effect: 'boss' }];
    expect(remapLevelCards(rules, () => null)).toEqual([{ when: 'score', value: 100, effect: 'boss' }]);
    expect(remapLevelCards(undefined, (i) => i)).toBeUndefined();
  });
});
