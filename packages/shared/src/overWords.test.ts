import { describe, expect, it } from 'vitest';
import { CARD_HOST, HOST_PARAM, OVER_LINES_MAX, isCardHost, parseOverWords } from './overWords';

// The fix after v2.0 step 25: the feed card's host mode and the over paper's words it shows on its result sticker.
describe('the card host mode', () => {
  it('is the player page’s `host=card`, and nothing else', () => {
    expect(`${HOST_PARAM}=${CARD_HOST}`).toBe('host=card');
    expect(isCardHost('?game=x&host=card')).toBe(true);
    expect(isCardHost(new URLSearchParams('host=card&debug=1'))).toBe(true);
    expect(isCardHost('?game=x')).toBe(false);
    expect(isCardHost('?host=studio')).toBe(false);
    expect(isCardHost('?host=CARD')).toBe(false);
  });
});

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
