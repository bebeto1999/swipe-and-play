import { describe, expect, it } from 'vitest';
import { AVATARS, HANDLE_PROBLEM_WORDS, HOUSE_AVATAR, HOUSE_HANDLE, avatarParts, defaultAvatar, handleLetters, handleProblem, isAvatar, isHandle, normalizeHandle } from './creators';

describe('handles', () => {
  it('normalizes what a player types', () => {
    expect(normalizeHandle('  @Mia.Plays-Games ')).toBe('mia_plays_games');
    expect(normalizeHandle('Kai  Lee')).toBe('kai_lee');
  });

  it('takes lower-case letters, digits and underscores, 3 to 20', () => {
    expect(handleProblem('mia_plays')).toBeNull();
    expect(handleProblem('x9_')).toBeNull();
    expect(handleProblem('ab')).toBe('short');
    expect(handleProblem('a'.repeat(21))).toBe('long');
    expect(handleProblem('mia!')).toBe('characters');
    expect(handleProblem('Mia')).toBe('characters');
    expect(isHandle('mia_plays')).toBe(true);
    expect(isHandle('Mia')).toBe(false);
  });

  it('keeps the app’s words and refuses the house account’s look-alikes', () => {
    expect(handleProblem(HOUSE_HANDLE)).toBe('reserved');
    expect(handleProblem('admin')).toBe('reserved');
    expect(handleProblem('swipe_and_play_tv')).toBe('house');
    expect(handleProblem('swipeandp1ay')).toBe('house');
    expect(handleProblem('the0fficial')).toBe('house');
    expect(handleProblem('s_a_p')).toBe('house');
    expect(handleLetters('sw1pe_0')).toEqual(['swipeo', 'swlpeo']);
  });

  it('refuses a basic list of bad words, whole short words only as parts', () => {
    expect(handleProblem('xfuckx')).toBe('blocked');
    expect(handleProblem('sh1t_happens')).toBe('blocked');
    expect(handleProblem('ass')).toBe('blocked');
    expect(handleProblem('big_ass')).toBe('blocked');
    expect(handleProblem('class_clown')).toBeNull();
    expect(handleProblem('the_therapist')).toBeNull();
    expect(handleProblem('bass_guy')).toBeNull();
  });

  it('says every problem in plain words', () => {
    for (const words of Object.values(HANDLE_PROBLEM_WORDS)) expect(words).toMatch(/\.$/);
  });
});

describe('avatars', () => {
  it('are twelve library avatars, one per glyph, the house mark apart', () => {
    expect(AVATARS).toHaveLength(12);
    expect(new Set(AVATARS).size).toBe(12);
    expect(isAvatar(HOUSE_AVATAR)).toBe(false);
    expect(avatarParts(HOUSE_AVATAR)).toEqual({ glyph: 'mark', tone: 'pink' });
    expect(avatarParts('star-pink')).toEqual({ glyph: 'star', tone: 'pink' });
    expect(avatarParts('star-blue')).toBeNull();
  });

  it('starts a picker on a stable avatar per seed', () => {
    expect(defaultAvatar('user-1')).toBe(defaultAvatar('user-1'));
    expect(AVATARS).toContain(defaultAvatar('user-2'));
  });
});
