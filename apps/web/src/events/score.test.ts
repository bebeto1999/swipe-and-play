import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCORE_DEBOUNCE_MS, createScoreReporter } from './score';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the score signal (step 16)', () => {
  it('turns a burst of scores into one event once the score is still', () => {
    const emitted: number[] = [];
    const scores = createScoreReporter((s) => emitted.push(s));
    for (let s = 1; s <= 20; s += 1) {
      scores.report(s);
      vi.advanceTimersByTime(100);
    }
    expect(emitted).toEqual([]);
    vi.advanceTimersByTime(SCORE_DEBOUNCE_MS - 100);
    expect(emitted).toEqual([20]);
    scores.report(20);
    vi.advanceTimersByTime(SCORE_DEBOUNCE_MS);
    expect(emitted, 'the same score is not sent twice').toEqual([20]);
  });

  it('flushes a pending score at once (before the exit); nothing pending, nothing sent; a new run starts clean', () => {
    const emitted: number[] = [];
    const scores = createScoreReporter((s) => emitted.push(s));
    scores.flush();
    expect(emitted).toEqual([]);
    scores.report(7);
    scores.flush();
    expect(emitted).toEqual([7]);
    vi.advanceTimersByTime(SCORE_DEBOUNCE_MS * 2);
    expect(emitted).toEqual([7]);
    scores.report(Number.NaN);
    scores.flush();
    expect(emitted).toEqual([7]);
    scores.report(3);
    scores.reset();
    vi.advanceTimersByTime(SCORE_DEBOUNCE_MS);
    expect(emitted, 'reset drops the pending score').toEqual([7]);
    scores.report(7);
    scores.flush();
    expect(emitted, 'a new run may repeat the last run’s score').toEqual([7, 7]);
  });
});
