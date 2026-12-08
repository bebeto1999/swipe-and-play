import { describe, expect, it } from 'vitest';
import { OVER_LINES_MAX, parseOverWords } from './overWords';

// The fix after v2.0 step 25: the over paper's words the feed card shows on its result sticker. (The card host mode,
// `?host=card` on the old engine's player page, went with that page: the merge's step 9.)

describe('parseOverWords', () => {
  it('reads the win and the news lines', () => {
    expect(parseOverWords({ won: true, lines: [] })).toEqual({ won: true, lines: [] });
    expect(
      parseOverWords({
        won: false,
        lines: [
          { kind: 'new-best', text: 'New best!', loud: true },
          { kind: 'unlock', text: ' You unlocked the star! ', loud: true },
          { kind: 'level', text: 'Next time: level 2', loud: false },
        ],
      }),
    ).toEqual({
      won: false,
      lines: [
        { kind: 'new-best', text: 'New best!', loud: true },
        { kind: 'unlock', text: 'You unlocked the star!', loud: true },
        { kind: 'level', text: 'Next time: level 2', loud: false },
      ],
    });
  });
  it('refuses anything else (the data crosses the bridge)', () => {
    for (const bad of [null, 1, 'x', {}, { won: 'yes', lines: [] }, { won: true }, { won: true, lines: [{ kind: 'boast', text: 'x', loud: true }] }, { won: true, lines: [{ kind: 'best', text: '  ', loud: false }] }, { won: true, lines: [{ kind: 'best', text: 'x' }] }]) {
      expect(parseOverWords(bad)).toBeNull();
    }
  });
  it('keeps at most four lines of at most 120 characters', () => {
    const many = Array.from({ length: 9 }, () => ({ kind: 'best', text: 'y'.repeat(300), loud: false }));
    const read = parseOverWords({ won: false, lines: many });
    expect(read?.lines).toHaveLength(OVER_LINES_MAX);
    expect(read?.lines[0]?.text).toHaveLength(120);
  });
});
