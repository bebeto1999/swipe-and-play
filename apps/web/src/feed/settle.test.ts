import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSettleTracker } from './settle';

// The settle decision for both paths (step 14): `scrollend` settles at once; without it a quiet
// spell after the last scroll event settles, unless a finger is known to be down, in which case the
// settle waits for the lift (plus a fresh quiet spell) or for the rest cap.

const SETTLE = 150;
const REST_MAX = 2000;

describe('settle tracker', () => {
  let t: number;
  beforeEach(() => {
    vi.useFakeTimers();
    t = 10_000;
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Time passes in small steps, so a timer that re-arms itself sees the clock move. */
  const tick = (ms: number) => {
    for (let left = ms; left > 0; left -= 10) {
      const step = Math.min(10, left);
      t += step;
      vi.advanceTimersByTime(step);
    }
  };
  const make = () => {
    const commit = vi.fn();
    const tracker = createSettleTracker(commit, { settleMs: SETTLE, restMaxMs: REST_MAX, now: () => t });
    return { commit, tracker };
  };

  it('scrollend settles at once and drops a pending timer', () => {
    const { commit, tracker } = make();
    tracker.scrolled();
    tracker.ended();
    expect(commit).toHaveBeenCalledTimes(1);
    tick(SETTLE * 2);
    expect(commit, 'the timer armed by the scroll did not fire again').toHaveBeenCalledTimes(1);
    tracker.ended();
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it('without scrollend, settles a quiet spell after the last scroll event, once per scroll', () => {
    const { commit, tracker } = make();
    tracker.scrolled();
    tick(SETTLE - 1);
    tracker.scrolled(); // still moving: the quiet spell starts over
    tick(SETTLE - 1);
    expect(commit).not.toHaveBeenCalled();
    tick(1);
    expect(commit).toHaveBeenCalledTimes(1);
    tick(SETTLE * 3);
    expect(commit, 'nothing more without a new scroll').toHaveBeenCalledTimes(1);
  });

  it('defers the settle while a finger is down and settles a quiet spell after the lift', () => {
    const { commit, tracker } = make();
    tracker.finger('feed', true);
    tracker.scrolled();
    tick(SETTLE * 4); // the finger rests mid-drag
    expect(commit, 'no settle under a resting finger').not.toHaveBeenCalled();
    tracker.scrolled(); // the finger moves on
    tick(SETTLE * 2);
    expect(commit).not.toHaveBeenCalled();
    tracker.finger('feed', false); // lifted: a fling may follow
    tick(SETTLE - 1);
    expect(commit).not.toHaveBeenCalled();
    tick(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(tracker.fingers).toBe(0);
  });

  it('waits for every finger, from the feed and from the game frames alike', () => {
    const { commit, tracker } = make();
    tracker.scrolled();
    tracker.finger('card:0', true);
    tracker.finger('feed', true);
    tracker.finger('card:0', true); // the same finger reported twice is one finger
    expect(tracker.fingers).toBe(2);
    tick(SETTLE * 2);
    tracker.finger('card:0', false);
    tick(SETTLE * 2);
    expect(commit, 'one finger still down').not.toHaveBeenCalled();
    tracker.finger('feed', false);
    tick(SETTLE);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('a lift with nothing pending arms no settle, and a finger that never lifts is capped by the rest time', () => {
    const { commit, tracker } = make();
    tracker.finger('feed', true);
    tracker.finger('feed', false); // a tap: no scroll happened
    tick(SETTLE * 2);
    expect(commit).not.toHaveBeenCalled();

    tracker.finger('card:1', true);
    tracker.scrolled();
    tick(REST_MAX - SETTLE);
    expect(commit, 'deferred under the finger').not.toHaveBeenCalled();
    tick(SETTLE * 4); // the cap counts from the first deferral (one settle in), plus the timer's own tick
    expect(commit, 'the rest cap: a lift the page never saw cannot stall the feed').toHaveBeenCalledTimes(1);
    tracker.scrolled(); // the next scroll under the same stuck finger starts a fresh cap
    tick(SETTLE * 2);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('dispose drops the timer', () => {
    const { commit, tracker } = make();
    tracker.scrolled();
    tracker.dispose();
    tick(SETTLE * 2);
    expect(commit).not.toHaveBeenCalled();
  });
});
