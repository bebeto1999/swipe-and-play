import { describe, expect, it } from 'vitest';
import { EXPLORE_AFTER, EXPLORE_GAP, RETIRE_RULES, addDays, daysBetween, dealExplore, explorePositions, holdRate, nextSunsets, retiredIds, sunsetState, type Sunset } from './catalog-v2';

/** v2.0 step 20 (`e2catlg`): the gated catalog's rules: retirement by hold rate with a sunset date, the exploration slot. */
describe('retirement by hold rate with a sunset date (step 20)', () => {
  const day = '2026-12-01';

  it('reads a hold rate only past the plays the rules ask for', () => {
    expect(holdRate({ id: 'a', plays: RETIRE_RULES.minPlays - 1, holds: 0 })).toBeNull();
    expect(holdRate({ id: 'a', plays: 400, holds: 100 })).toBe(0.25);
    expect(addDays('2026-12-25', 14)).toBe('2027-01-08');
    expect(daysBetween('2026-11-27', '2026-12-25')).toBe(28);
  });

  it('a game under the bar gets a sunset 14 days ahead and keeps it while it stays under; one that recovers loses it', () => {
    const first = nextSunsets([], [{ id: 'slow', plays: 500, holds: 60 }, { id: 'fine', plays: 500, holds: 300 }, { id: 'new', plays: 50, holds: 0 }], day);
    expect(first).toEqual([{ id: 'slow', since: day, sunset: '2026-12-15', holdRate: 0.12 }]);
    // A week later, still under: the same sunset (not pushed back).
    const later = nextSunsets(first, [{ id: 'slow', plays: 900, holds: 100 }], '2026-12-08');
    expect(later).toEqual(first);
    // It recovers before its day: the sunset is cancelled.
    expect(nextSunsets(first, [{ id: 'slow', plays: 900, holds: 400 }], '2026-12-08')).toEqual([]);
    // No figures for it: it keeps what it had.
    expect(nextSunsets(first, [], '2026-12-08')).toEqual(first);
  });

  it('on its day it is retired and stays retired; a game in its first 28 days cannot get a sunset', () => {
    const sunsets: Sunset[] = [{ id: 'slow', since: day, sunset: '2026-12-15', holdRate: 0.12 }];
    expect(sunsetState('slow', sunsets, '2026-12-14')).toBe('sunsetting');
    expect(sunsetState('slow', sunsets, '2026-12-15')).toBe('retired');
    expect(sunsetState('other', sunsets, '2026-12-15')).toBe('live');
    expect([...retiredIds(sunsets, '2026-12-20')]).toEqual(['slow']);
    // Recovering after the sunset does not bring it back by itself (the owner takes it off the list by hand).
    expect(nextSunsets(sunsets, [{ id: 'slow', plays: 900, holds: 800 }], '2026-12-20')).toEqual(sunsets);
    const entered = { fresh: '2026-11-20' };
    expect(nextSunsets([], [{ id: 'fresh', plays: 500, holds: 10 }], day, entered)).toEqual([]);
    expect(nextSunsets([], [{ id: 'fresh', plays: 500, holds: 10 }], '2026-12-18', entered).map((s) => s.id)).toEqual(['fresh']);
  });
});

describe('the exploration slot on the device (step 20)', () => {
  it('a slot every 5th to 8th card, never inside the opening, the same for a seed', () => {
    for (const seed of [1, 42, 99_999, 123_456_789]) {
      const slots = explorePositions(seed, 200);
      expect(slots[0]).toBeGreaterThanOrEqual(EXPLORE_AFTER);
      expect(slots[0]).toBeLessThanOrEqual(EXPLORE_AFTER + EXPLORE_GAP.max - EXPLORE_GAP.min);
      for (let i = 1; i < slots.length; i += 1) {
        const gap = (slots[i] as number) - (slots[i - 1] as number);
        expect(gap).toBeGreaterThanOrEqual(EXPLORE_GAP.min);
        expect(gap).toBeLessThanOrEqual(EXPLORE_GAP.max);
      }
      expect(explorePositions(seed, 200)).toEqual(slots);
    }
  });

  it('deals the trial games into the slots and keeps the rest in order; the trial games left follow at the end', () => {
    const ordered = Array.from({ length: 20 }, (_, i) => `old-${i}`);
    const trial = ['new-a', 'new-b', 'new-c', 'new-d', 'new-e'];
    const dealt = dealExplore(ordered, trial, 7);
    expect(dealt).toHaveLength(25);
    expect(dealt.filter((id) => id.startsWith('old-'))).toEqual(ordered);
    expect(new Set(dealt.filter((id) => id.startsWith('new-')))).toEqual(new Set(trial));
    const slots = explorePositions(7, 25);
    const firstNew = dealt.findIndex((id) => id.startsWith('new-'));
    expect(firstNew).toBe(slots[0]);
    expect(dealt.slice(0, EXPLORE_AFTER).every((id) => id.startsWith('old-'))).toBe(true);
    expect(dealExplore(ordered, [], 7)).toEqual(ordered);
    expect(dealExplore([], trial, 7)).toHaveLength(5);
  });
});
