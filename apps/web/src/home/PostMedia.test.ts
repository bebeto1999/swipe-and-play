import { describe, expect, it } from 'vitest';
import { frontMedia } from './PostMedia';

describe('the one preview that may play', () => {
  const seen = (id: string, ratio: number, grew: number) => ({ id, ratio, grew });

  it('the most in view, at least 60% of it on screen', () => {
    expect(frontMedia([])).toBeNull();
    expect(frontMedia([seen('a', 0.59, 1)])).toBeNull();
    expect(frontMedia([seen('a', 0.7, 9), seen('b', 0.9, 1)])).toBe('b');
  });

  it('several wholly on screen: the last one to come in, so a crown just swiped to plays, not the game of the day beside it', () => {
    expect(frontMedia([seen('day', 1, 1), seen('crown:a', 0, 1), seen('crown:b', 1, 4)])).toBe('crown:b');
    // Half a pixel short of whole is whole.
    expect(frontMedia([seen('day', 1, 1), seen('crown:b', 0.98, 4)])).toBe('crown:b');
    // Scrolled back up, the game of the day came in last.
    expect(frontMedia([seen('day', 1, 6), seen('crown:b', 1, 4)])).toBe('day');
    // Both there from the start: the first on the page.
    expect(frontMedia([seen('day', 1, 1), seen('crown:a', 1, 1)])).toBe('day');
  });
});
