import { MOODS } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { validateGame, type Game } from './game';
import { MANIFESTS, flick, runner, tapTiming } from './manifests/index';
import { randomGame } from './random';
import { LENGTH_MARGIN_SECONDS, MEDIUM_MAX_SECONDS, SHORT_MAX_SECONDS, categoryOf, checkLength, expectedRunSeconds, lengthFor } from './vocabulary';

// Step 20: the controlled vocabulary in the game schema. Tags are moods (closed), the category is the
// template's, and the declared length is checked against the levels' pacing:
//   expected run = sum over the levels of pattern.seconds / (level.speed ?? 1).

const issuesOf = (game: unknown) => {
  const v = validateGame(tapTiming, game);
  return v.ok ? [] : v.issues;
};
/** A tap-timing game with these levels and length, otherwise valid. */
const tap = (levels: Game['levels'], length: Game['length'], tags: Game['tags'] = ['rhythm']): Game =>
  randomGame(tapTiming, 1, { overrides: { params: { bpm: 120 }, texts: { title: 'Beat It' }, levels, length, tags } });

describe('tags are moods from the vocabulary', () => {
  it('takes moods, at most three, each once', () => {
    expect(issuesOf(tap([{ pattern: 'steady' }], 'short', []))).toEqual([]);
    expect(issuesOf(tap([{ pattern: 'steady' }], 'short', ['chill', 'silly', 'aim']))).toEqual([]);
    expect(issuesOf(tap([{ pattern: 'steady' }], 'short', ['chill', 'silly', 'aim', 'rhythm']))).toEqual([{ path: 'tags', message: 'at most 3 moods' }]);
    expect(issuesOf(tap([{ pattern: 'steady' }], 'short', ['chill', 'chill']))).toEqual([{ path: 'tags', message: 'a mood is listed twice' }]);
  });

  it('rejects an unknown tag, naming the vocabulary', () => {
    const neon = issuesOf({ ...tap([{ pattern: 'steady' }], 'short'), tags: ['rhythm', 'neon'] });
    expect(neon).toEqual([{ path: 'tags[1]', message: `"neon" is not a mood of the vocabulary (${MOODS.join(', ')})` }]);
    expect(issuesOf({ ...tap([{ pattern: 'steady' }], 'short'), tags: ['Chill'] }).map((i) => i.path), 'case matters').toEqual(['tags[0]']);
  });
});

describe('the category is derived from the template', () => {
  it('reads it from the manifest; a game carries none of its own', () => {
    expect(categoryOf(tapTiming)).toBe('timing');
    expect(categoryOf(runner)).toBe('runner');
    expect(categoryOf(flick)).toBe('physics');
    expect(new Set(MANIFESTS.map(categoryOf)).size, 'one category per first-party template').toBe(MANIFESTS.length);
    expect(issuesOf({ ...tap([{ pattern: 'steady' }], 'short'), category: 'timing' }).map((i) => i.path)).toEqual(['']);
  });
});

describe('the length is checked against the pacing', () => {
  it('computes the full run: each level’s pattern seconds over its speed, summed (tenths)', () => {
    // tap-timing: steady 20 s, syncopated 25 s, accelerating 30 s.
    expect(expectedRunSeconds(tapTiming, [{ pattern: 'steady' }])).toBe(20);
    expect(expectedRunSeconds(tapTiming, [{ pattern: 'steady' }, { pattern: 'syncopated' }, { pattern: 'accelerating' }])).toBe(75);
    expect(expectedRunSeconds(tapTiming, [{ pattern: 'accelerating', speed: 1.2 }, { pattern: 'steady', speed: 0.5 }])).toBe(65);
    expect(expectedRunSeconds(tapTiming, [{ pattern: 'syncopated', speed: 0.9 }])).toBe(27.8);
    expect(expectedRunSeconds(tapTiming, [])).toBe(0);
    expect(expectedRunSeconds(tapTiming, [{ pattern: 'waltz' }]), 'an unknown pattern plays as the first').toBe(20);
  });

  it('bands the run: short up to 60 s, medium up to 300 s, nothing above', () => {
    expect(SHORT_MAX_SECONDS).toBe(60);
    expect(MEDIUM_MAX_SECONDS).toBe(300);
    expect(LENGTH_MARGIN_SECONDS).toBe(10);
    expect(lengthFor(0)).toBe('short');
    expect(lengthFor(60)).toBe('short');
    expect(lengthFor(60.1)).toBe('medium');
    expect(lengthFor(300)).toBe('medium');
    expect(lengthFor(300.1)).toBeNull();
  });

  it('ok inside the band, a warning within 10 s of it, rejected further off', () => {
    const check = (levels: Game['levels'], length: Game['length']) => checkLength(tapTiming, { levels, length });
    expect(check([{ pattern: 'steady' }, { pattern: 'syncopated' }], 'short')).toEqual({ declared: 'short', expected: 45, fits: 'short', verdict: 'ok' });
    expect(check([{ pattern: 'steady' }, { pattern: 'steady' }, { pattern: 'steady' }], 'short').verdict, '60 s is still short').toBe('ok');
    expect(check([{ pattern: 'steady' }, { pattern: 'steady' }, { pattern: 'steady' }], 'medium').verdict, '60 s is not medium').toBe('warn');
    expect(check([{ pattern: 'syncopated' }, { pattern: 'syncopated' }, { pattern: 'steady' }], 'short')).toMatchObject({ expected: 70, fits: 'medium', verdict: 'warn' });
    const long = check([{ pattern: 'steady' }, { pattern: 'syncopated' }, { pattern: 'accelerating' }], 'short');
    expect(long).toMatchObject({ expected: 75, fits: 'medium', verdict: 'reject' });
    expect(long.message).toBe("declared short, but its levels run 75 s (the sum of each level's seconds over its speed); short is up to 60 s, this is medium");
    expect(check([{ pattern: 'steady' }, { pattern: 'syncopated' }], 'medium')).toMatchObject({ expected: 45, fits: 'short', verdict: 'reject' });
    expect(check([{ pattern: 'steady' }, { pattern: 'accelerating' }], 'medium').verdict, '50 s: within the margin of medium').toBe('warn');
    expect(check(Array.from({ length: 6 }, () => ({ pattern: 'accelerating', speed: 0.5 })), 'medium')).toMatchObject({ expected: 360, fits: null, verdict: 'reject' });
  });

  it('validateGame rejects a declared length that disagrees by more than the margin, at `length`', () => {
    expect(issuesOf(tap([{ pattern: 'steady' }, { pattern: 'syncopated' }], 'short'))).toEqual([]);
    expect(issuesOf(tap([{ pattern: 'steady' }, { pattern: 'syncopated' }, { pattern: 'accelerating' }], 'medium'))).toEqual([]);
    expect(issuesOf(tap([{ pattern: 'steady' }, { pattern: 'syncopated' }, { pattern: 'accelerating' }], 'short'))).toEqual([
      { path: 'length', message: expect.stringMatching(/^declared short, but its levels run 75 s/) },
    ]);
    expect(issuesOf(tap([{ pattern: 'syncopated' }, { pattern: 'syncopated' }, { pattern: 'steady' }], 'short')), 'a warning is not an issue').toEqual([]);
    // Unsound levels are named on their own: no length issue on top.
    expect(issuesOf(tap([], 'medium')).map((i) => i.path)).toEqual(['levels']);
    expect(issuesOf(tap([{ pattern: 'waltz' }], 'medium')).map((i) => i.path)).toEqual(['levels[0].pattern']);
  });

  it('randomGame always declares the length its levels run, unless told otherwise', () => {
    for (const m of MANIFESTS) {
      for (let seed = 0; seed < 40; seed += 1) {
        const game = randomGame(m, seed);
        expect(game.length, `${m.id} ${seed}`).toBe(lengthFor(expectedRunSeconds(m, game.levels, game)));
        for (const tag of game.tags) expect(MOODS).toContain(tag);
      }
    }
    expect(randomGame(runner, 1, { overrides: { levels: [{ pattern: 'flat' }] } }).length).toBe('short');
    expect(randomGame(runner, 1, { overrides: { levels: [{ pattern: 'flat' }], length: 'medium' } }).length).toBe('medium');
  });
});
