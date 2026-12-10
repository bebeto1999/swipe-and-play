import { describe, expect, it } from 'vitest';
import { COMMENT_FLAGS, COMMENT_LIKES_PER_DAY, COMMENT_MAX, commentBodyProblem, commentLength, normalizeComment, replyMention } from './comments';

describe('comments (v1.1 step 6)', () => {
  it('normalizes a body: hidden characters out, white space one space, trimmed', () => {
    expect(normalizeComment('  nice\n\n  game\t!  ')).toBe('nice game !');
    expect(normalizeComment('f​u‍n‮')).toBe('fun');
    expect(normalizeComment('\u0007­')).toBe('');
  });

  it('keeps the emoji style right after a pictograph only (2026-12-09: the quick ❤️), never a stand-in of its own', () => {
    expect(normalizeComment('Love it ❤️')).toBe('Love it ❤️');
    expect(normalizeComment('🔥🙌 nice')).toBe('🔥🙌 nice');
    expect(normalizeComment('f️un')).toBe('fun');
    expect(normalizeComment('❤️️️')).toBe('❤️');
    expect(normalizeComment('ab ❤')).toBe('ab ❤');
    expect(commentLength(normalizeComment('❤️'))).toBe(2);
  });

  it('reads a reply’s "@handle " and the words after it (nothing else is a mention)', () => {
    expect(replyMention('@mia_plays so true')).toEqual({ handle: 'mia_plays', rest: 'so true' });
    expect(replyMention('@mia_plays')).toBeNull();
    expect(replyMention('@Mia so true')).toBeNull();
    expect(replyMention('@ab hi')).toBeNull();
    expect(replyMention('hi @mia_plays')).toBeNull();
    expect(COMMENT_LIKES_PER_DAY).toBe(300);
  });

  it('counts code points, as Postgres does', () => {
    expect(commentLength('héllo')).toBe(5);
    expect(commentLength('🎮🎮')).toBe(2);
  });

  it('refuses an empty or too long body before anything is sent', () => {
    expect(commentBodyProblem('   ')).toBe('empty');
    expect(commentBodyProblem('a'.repeat(COMMENT_MAX))).toBeNull();
    expect(commentBodyProblem('a'.repeat(COMMENT_MAX + 1))).toBe('long');
    expect(commentBodyProblem(`${'🎮'.repeat(COMMENT_MAX)}  `)).toBeNull();
  });

  it('keeps the flags append only, uncertain last', () => {
    expect(COMMENT_FLAGS.at(-1)).toBe('uncertain');
    expect(new Set(COMMENT_FLAGS).size).toBe(COMMENT_FLAGS.length);
  });
});
