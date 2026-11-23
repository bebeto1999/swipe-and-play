import { describe, expect, it } from 'vitest';
import { EVENT_MAX_BYTES, eventBytes, validateEvent } from '@sap/shared';
import type { KeyValueStore } from '../identity/guest';
import { TEST_WHO, testTracker } from '../test/events';
import { MOOD_CARD_AFTER, SKIPPED_ANSWER, TASTE_CARD_FLOW, TASTE_KEY, readTaste, saveTaste, tasteOf, tasteWanted, toggleMood, toggleTime, trackTaste } from './answer';

function memoryStorage(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
}

describe('the taste answer on the device (step 20)', () => {
  it('keeps the picks, or a skip, as small JSON beside the guest id', () => {
    const storage = memoryStorage();
    expect(readTaste(storage), 'not answered yet').toBeNull();
    expect(saveTaste({ moods: ['aim', 'chill'], time: 'couple' }, storage)).toBe(true);
    expect(storage.map.get(TASTE_KEY)).toBe('{"moods":["aim","chill"],"time":"couple"}');
    expect(readTaste(storage)).toEqual({ moods: ['aim', 'chill'], time: 'couple' });
    saveTaste({ moods: ['silly'] }, storage);
    expect(readTaste(storage), 'the time is optional').toEqual({ moods: ['silly'] });
    saveTaste({ moods: [], skipped: true }, storage);
    expect(storage.map.get(TASTE_KEY)).toBe('{"moods":[],"skipped":true}');
    expect(readTaste(storage)).toEqual({ moods: [], skipped: true });
  });

  it('reads what it can: unknown moods dropped, at most three, nonsense ignored', () => {
    const storage = memoryStorage();
    storage.setItem(TASTE_KEY, JSON.stringify({ moods: ['aim', 'neon', 'aim', 'chill', 'silly', 'rhythm'], time: 'forever' }));
    expect(readTaste(storage)).toEqual({ moods: ['aim', 'chill', 'silly'] });
    storage.setItem(TASTE_KEY, '{not json');
    expect(readTaste(storage)).toBeNull();
    storage.setItem(TASTE_KEY, JSON.stringify({ time: 'ten' }));
    expect(readTaste(storage)).toBeNull();
    storage.setItem(TASTE_KEY, 'null');
    expect(readTaste(storage)).toBeNull();
  });

  it('copes without storage: nothing read, nothing kept, nothing thrown', () => {
    expect(readTaste(null)).toBeNull();
    expect(saveTaste({ moods: ['aim'] }, null)).toBe(false);
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readTaste(throwing)).toBeNull();
    expect(saveTaste({ moods: ['aim'] }, throwing)).toBe(false);
  });

  it('?taste=1 asks for the screen', () => {
    expect(tasteWanted('?taste=1')).toBe(true);
    expect(tasteWanted('?g=dune-dash&taste=1')).toBe(true);
    expect(tasteWanted('?taste=0')).toBe(false);
    expect(tasteWanted('')).toBe(false);
  });

  it('gives the feed the picks as said, nothing for a skip', () => {
    expect(tasteOf(null)).toBeUndefined();
    expect(tasteOf({ moods: [], skipped: true })).toBeUndefined();
    expect(tasteOf({ moods: ['aim'] })).toEqual({ moods: ['aim'] });
    expect(tasteOf({ moods: [], time: 'couple' })).toEqual({ moods: [], time: 'couple' });
  });

  it('toggles a mood on and off, at most three: a fourth changes nothing', () => {
    expect(toggleMood([], 'aim')).toEqual(['aim']);
    expect(toggleMood(['aim'], 'chill')).toEqual(['aim', 'chill']);
    expect(toggleMood(['aim', 'chill'], 'aim')).toEqual(['chill']);
    expect(toggleMood(['aim', 'chill', 'silly'], 'rhythm')).toEqual(['aim', 'chill', 'silly']);
    expect(toggleMood(['aim', 'chill', 'silly'], 'chill')).toEqual(['aim', 'silly']);
    expect(toggleMood(['aim'], 'chill', 1)).toEqual(['aim']);
  });

  it('logs an answer as taste: the picks and the time, or the skip, app-level and small', () => {
    const events = testTracker();
    const picked = trackTaste(events, { moods: ['quick-reflex', 'brainy', 'silly'], time: 'longer' });
    expect(picked).toMatchObject({ who: TEST_WHO, name: 'taste', data: { moods: ['quick-reflex', 'brainy', 'silly'], time: 'longer' } });
    expect(picked && 'game' in picked).toBe(false);
    expect(validateEvent(picked).ok).toBe(true);
    expect(eventBytes(picked)).toBeLessThan(EVENT_MAX_BYTES);
    const skipped = trackTaste(events, { moods: [], skipped: true });
    expect(skipped?.data).toEqual({ moods: [], skipped: true });
    expect(trackTaste(events, { moods: ['aim'] })?.data, 'no time said: none logged').toEqual({ moods: ['aim'] });
  });
});

describe('the mood card’s answer (v1.1 step 5)', () => {
  it('one length at most: a tap picks it, a tap on the picked one takes it back', () => {
    expect(toggleTime(undefined, 'couple')).toBe('couple');
    expect(toggleTime('couple', 'ten')).toBe('ten');
    expect(toggleTime('ten', 'ten')).toBeUndefined();
  });

  it('the card is the 4th (three games first); a swipe past it keeps and logs a skip; every app open names the flow', () => {
    expect(MOOD_CARD_AFTER).toBe(3);
    expect(TASTE_CARD_FLOW).toBe('taste-card');
    const storage = memoryStorage();
    expect(saveTaste(SKIPPED_ANSWER, storage)).toBe(true);
    expect(readTaste(storage)).toEqual({ moods: [], skipped: true });
    expect(tasteOf(SKIPPED_ANSWER), 'a skip steers nothing').toBeUndefined();
    expect(trackTaste(testTracker(), SKIPPED_ANSWER)?.data).toEqual({ moods: [], skipped: true });
  });
});
