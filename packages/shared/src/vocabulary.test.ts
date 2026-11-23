import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  GAME_LENGTHS,
  GAME_MOODS_MAX,
  MOODS,
  MOOD_LABELS,
  TASTE_CODE_MAX,
  TASTE_MOODS_MAX,
  TASTE_TIMES,
  TASTE_TIME_LABELS,
  isCategory,
  isMood,
  isTasteTime,
  moodLabel,
  tasteCode,
  tasteOfCode,
  tasteSteers,
  type Taste,
} from './vocabulary';

describe('the vocabulary (step 20)', () => {
  it('is a short closed list of moods in players’ words, each with a sentence-case label', () => {
    expect(MOODS.length).toBeGreaterThanOrEqual(5);
    expect(MOODS.length).toBeLessThanOrEqual(8);
    expect(new Set(MOODS).size).toBe(MOODS.length);
    for (const mood of MOODS) {
      expect(mood).toMatch(/^[a-z][a-z-]*$/);
      const label = MOOD_LABELS[mood];
      expect(label, mood).toMatch(/^[A-Z][a-z ]+$/);
      expect(label.split(' ').length, `${label}: a chip, not a sentence`).toBeLessThanOrEqual(2);
    }
    expect(isMood('chill')).toBe(true);
    expect(isMood('neon')).toBe(false);
    expect(isMood(3)).toBe(false);
    expect(moodLabel('quick-reflex')).toBe('Quick reflexes');
    expect(moodLabel('neon'), 'an unknown tag reads as itself').toBe('neon');
    expect(GAME_MOODS_MAX).toBe(3);
    expect(TASTE_MOODS_MAX).toBe(3);
  });

  it('names one category per first-party template, and two lengths', () => {
    expect([...CATEGORIES]).toEqual(['timing', 'runner', 'physics', 'quiz', 'story']);
    for (const category of CATEGORIES) expect(CATEGORY_LABELS[category]).toBeTruthy();
    expect(isCategory('physics')).toBe(true);
    expect(isCategory('puzzle')).toBe(false);
    expect([...GAME_LENGTHS]).toEqual(['short', 'medium']);
  });

  it('offers three answers to how long you have', () => {
    expect([...TASTE_TIMES]).toEqual(['couple', 'ten', 'longer']);
    expect(Object.values(TASTE_TIME_LABELS)).toEqual(['A couple of minutes', 'About ten minutes', 'Longer']);
    expect(isTasteTime('ten')).toBe(true);
    expect(isTasteTime('forever')).toBe(false);
  });

  it('a taste steers the feed when it picks a mood or has only a couple of minutes', () => {
    expect(tasteSteers(null)).toBe(false);
    expect(tasteSteers({ moods: [] })).toBe(false);
    expect(tasteSteers({ moods: [], time: 'ten' })).toBe(false);
    expect(tasteSteers({ moods: [], time: 'longer' })).toBe(false);
    expect(tasteSteers({ moods: [], time: 'couple' })).toBe(true);
    expect(tasteSteers({ moods: ['aim'] })).toBe(true);
  });

  it('packs a taste into one small number and back (the feed-order code), 0 for none', () => {
    expect(TASTE_CODE_MAX).toBe(255);
    expect(tasteCode(null)).toBe(0);
    expect(tasteCode({ moods: [] })).toBe(0);
    expect(tasteCode({ moods: [], time: 'couple' })).toBe(1);
    expect(tasteCode({ moods: ['chill'] })).toBe(4);
    expect(tasteCode({ moods: [...MOODS], time: 'longer' })).toBe(TASTE_CODE_MAX);
    // Every taste of up to three moods and any time survives the round trip (moods in vocabulary order).
    const times = [undefined, ...TASTE_TIMES];
    let seen = 0;
    for (let mask = 0; mask < 2 ** MOODS.length; mask += 1) {
      const moods = MOODS.filter((_, i) => mask & (1 << i));
      if (moods.length > TASTE_MOODS_MAX) continue;
      for (const time of times) {
        const taste: Taste = time ? { moods, time } : { moods };
        const code = tasteCode(taste);
        if (code === 0) continue;
        expect(code).toBeLessThanOrEqual(TASTE_CODE_MAX);
        expect(tasteOfCode(code)).toEqual(taste);
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(tasteCode({ moods: ['silly', 'aim'] }), 'the order of the picks does not matter').toBe(tasteCode({ moods: ['aim', 'silly'] }));
    expect(tasteOfCode(0)).toBeNull();
    expect(tasteOfCode(256)).toBeNull();
    expect(tasteOfCode(1.5)).toBeNull();
  });
});
