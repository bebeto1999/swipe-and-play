import { describe, expect, it, vi } from 'vitest';
import { freeForSound } from './freeForSound';

const media = (paused: boolean) => {
  const calls: string[] = [];
  const element = { paused, play: vi.fn(() => { calls.push('play'); return Promise.reject(new Error('interrupted')); }), pause: vi.fn(() => { calls.push('pause'); }) };
  return { element: element as unknown as HTMLMediaElement, calls };
};

describe('freeForSound: a video started inside a tap may play with sound later (iPhone, 2026-12-29)', () => {
  it('starts a still video and stops it again at once; one that plays goes on', () => {
    const still = media(true);
    freeForSound(still.element);
    expect(still.calls).toEqual(['play', 'pause']);
    const playing = media(false);
    freeForSound(playing.element);
    expect(playing.calls).toEqual(['play']);
  });

  it('is quiet without a video, and when the browser throws', () => {
    expect(() => freeForSound(null)).not.toThrow();
    expect(() => freeForSound({ paused: true, play: () => { throw new Error('no'); } } as unknown as HTMLMediaElement)).not.toThrow();
  });
});
