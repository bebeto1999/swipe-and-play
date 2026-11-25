import { describe, expect, it, vi } from 'vitest';
import { LIKE_TIP_GAME, TIP_DELAY_MS, TIP_IDS, TIP_SEEDS, TIP_WORDS, TUTORIAL_KEY, TUTORIAL_VERSION, createTutorialStore, isTipId, parseTutorial, tipDue, type TutorialState } from './tutorial';

/** A storage of strings in memory (the page's localStorage stand-in). */
function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    data,
  };
}

describe('the first-games tips (v2.0 step 10+)', () => {
  it('words the three tips in the owner’s words, one gesture each', () => {
    expect(TIP_IDS).toEqual(['play', 'again', 'like']);
    expect(TIP_WORDS).toEqual({ play: 'Tap to play', again: 'Tap to play again, swipe up for the next', like: 'Double tap to like' });
    expect(LIKE_TIP_GAME).toBe(3);
    expect(TIP_DELAY_MS).toBeGreaterThan(0);
    expect(TIP_DELAY_MS).toBeLessThanOrEqual(1000);
  });

  it('is due in order: play on a preview first, then again on an end, then like on an end from game 3', () => {
    const at = (games: number, done: TutorialState['done']) => ({ preview: tipDue({ games, done }, 'preview'), over: tipDue({ games, done }, 'over') });
    expect(at(0, [])).toEqual({ preview: 'play', over: 'again' });
    expect(at(1, ['play'])).toEqual({ preview: null, over: 'again' });
    expect(at(2, ['play', 'again'])).toEqual({ preview: null, over: null });
    expect(at(3, ['play', 'again'])).toEqual({ preview: null, over: 'like' });
    expect(at(3, ['play', 'again', 'like'])).toEqual({ preview: null, over: null });
    // A like learned before game 3 (a double tap that liked) is never taught.
    expect(at(5, ['play', 'again', 'like'])).toEqual({ preview: null, over: null });
  });

  it('counts games started from a preview (play done at the first), and remembers on the device', () => {
    const storage = memoryStorage();
    const store = createTutorialStore({ storage });
    expect(store.due('preview')).toBe('play');
    store.played();
    expect(store.state()).toEqual({ games: 1, done: ['play'] });
    expect(JSON.parse(storage.data.get(TUTORIAL_KEY)!)).toEqual({ v: TUTORIAL_VERSION, games: 1, done: ['play'] });
    store.done('again');
    store.played();
    store.played();
    expect(store.due('over')).toBe('like');
    // Another page load reads it back.
    const again = createTutorialStore({ storage });
    expect(again.state()).toEqual({ games: 3, done: ['play', 'again'] });
    again.done('like');
    expect(again.finished()).toBe(true);
    expect(again.due('preview')).toBeNull();
    expect(again.due('over')).toBeNull();
  });

  it('Skip the tips ends all three at once; a change notifies once, a repeat not at all', () => {
    const store = createTutorialStore({ storage: null });
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    const v0 = store.version();
    store.skip();
    expect(store.finished()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.version()).toBe(v0 + 1);
    store.done('like');
    store.skip();
    expect(listener, 'nothing changed').toHaveBeenCalledTimes(1);
    stop();
    store.played();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reads anything unreadable as a fresh tutorial, and keeps known tips only', () => {
    expect(parseTutorial(null)).toEqual({ games: 0, done: [] });
    expect(parseTutorial('not json')).toEqual({ games: 0, done: [] });
    expect(parseTutorial(JSON.stringify({ v: 99, games: 4, done: ['play'] }))).toEqual({ games: 0, done: [] });
    expect(parseTutorial(JSON.stringify({ v: TUTORIAL_VERSION, games: -2, done: ['like', 'wave', 'play'] }))).toEqual({ games: 0, done: ['play', 'like'] });
    expect(parseTutorial(JSON.stringify({ v: TUTORIAL_VERSION, games: 2.7, done: 'play' }))).toEqual({ games: 2, done: [] });
  });

  it('lives in memory when the storage refuses, and Clear everything (a reload of an emptied store) starts it over', () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    const store = createTutorialStore({ storage: refusing });
    store.played();
    expect(store.state().games).toBe(1);
    const storage = memoryStorage({ [TUTORIAL_KEY]: JSON.stringify({ v: TUTORIAL_VERSION, games: 3, done: ['play', 'again', 'like'] }) });
    const kept = createTutorialStore({ storage });
    expect(kept.finished()).toBe(true);
    storage.data.clear();
    kept.reload();
    expect(kept.state()).toEqual({ games: 0, done: [] });
  });

  it('seeds the design lint’s pages: each tip due at once, in memory', () => {
    for (const tip of TIP_IDS) {
      const store = createTutorialStore({ initial: TIP_SEEDS[tip], delayMs: 0 });
      expect(store.due(tip === 'play' ? 'preview' : 'over')).toBe(tip);
      expect(store.delayMs).toBe(0);
    }
    expect(isTipId('again')).toBe(true);
    expect(isTipId('wave')).toBe(false);
    expect(isTipId(null)).toBe(false);
  });
});
