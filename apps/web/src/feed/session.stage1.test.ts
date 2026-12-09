import { describe, expect, it } from 'vitest';
import { NON_PERSONALIZED, OPENING_SIZE, SHUFFLE_ALGO, THOMPSON_ALGO, type OrderEntry } from './order';
import { applyPlan, feedOrderData, planFeed, planWithMode, planWithStats, planWithSteer, readFeedSession, saveFeedStats, saveFeedSteer, steerable } from './session';
import { writeStatsCache, type GameStats } from './stats';
import type { SteerStep } from './steer';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const TEMPLATES = ['runner', 'stacker', 'catcher', 'merge'];
const GAMES: OrderEntry[] = Array.from({ length: 24 }, (_, i) => ({ id: `g${String(i).padStart(2, '0')}`, template: TEMPLATES[i % 4] as string, tags: [i % 2 ? 'brainy' : 'fast'] }));
const RECORDS: GameStats = { at: '2026-12-09T08:00:00Z', games: Object.fromEntries(GAMES.map((game, i) => [game.id, [300, 30 + i * 5] as const])) };
const base = { search: '', navigation: 'navigate' as const, seed: () => 99, hooks: null };

describe('the plan with the games’ records and the visit’s signals (2026-12-09)', () => {
  it('a new session deals from the device’s copy at once: the Thompson order, kept for a reload', () => {
    const tab = memory();
    const local = memory();
    writeStatsCache(local, RECORDS);
    const plan = planFeed({ ...base, session: tab, local, fetchesStats: true });
    expect(plan.algo).toBe(THOMPSON_ALGO);
    expect(plan.stats).toEqual(RECORDS);
    expect(plan.statsPending).toBeUndefined();
    expect(feedOrderData(GAMES, plan).algo).toBe('thompson-v1');
    const reload = planFeed({ ...base, session: tab, local: memory(), navigation: 'reload', fetchesStats: true });
    expect(reload.stats).toEqual(RECORDS);
    expect(applyPlan(GAMES, reload)).toEqual(applyPlan(GAMES, plan));
  });

  it('a first visit waits for the fetch; the decision is kept in the tab session', () => {
    const tab = memory();
    const pending = planFeed({ ...base, session: tab, local: memory(), fetchesStats: true });
    expect(pending.statsPending).toBe(true);
    expect(pending.algo).toBe(SHUFFLE_ALGO);
    expect(planWithStats(pending, undefined), 'still undecided').toBe(pending);
    const decided = planWithStats(pending, RECORDS);
    expect(decided.algo).toBe(THOMPSON_ALGO);
    expect(decided.statsPending).toBeUndefined();
    expect(planWithStats(pending, null).algo).toBe(SHUFFLE_ALGO);
    saveFeedStats(RECORDS, tab);
    expect(readFeedSession(tab)?.stats).toEqual(RECORDS);
    expect(planFeed({ ...base, session: tab, local: memory(), navigation: 'reload', fetchesStats: true }).algo).toBe(THOMPSON_ALGO);
  });

  it('the hand order never takes records', () => {
    const local = memory();
    writeStatsCache(local, RECORDS);
    const plan = planFeed({ ...base, search: '?order=hand', session: memory(), local, fetchesStats: true });
    expect(plan.algo).toBe('hand');
    expect(plan.stats).toBeNull();
    expect(planWithStats(plan, RECORDS).algo).toBe('hand');
  });

  it('the signals re-rank only after their lock, the same on every replay; the Settings switch off ignores them', () => {
    const plan = planWithStats(planFeed({ ...base, session: memory(), local: memory(), fetchesStats: true }), RECORDS);
    expect(steerable(plan)).toBe(true);
    const before = applyPlan(GAMES, plan);
    const steps: SteerStep[] = [
      { at: OPENING_SIZE, game: before[1]?.id as string, s: -1 },
      { at: 8, game: before[6]?.id as string, s: 2 },
    ];
    const steered = planWithSteer(plan, steps);
    expect(planWithSteer(steered, steered.steer ?? []), 'the same steps: the same plan').toBe(steered);
    const after = applyPlan(GAMES, steered);
    expect(after.slice(0, OPENING_SIZE)).toEqual(before.slice(0, OPENING_SIZE));
    expect(after).not.toEqual(before);
    expect(new Set(after.map((game) => game.id)).size).toBe(GAMES.length);
    expect(applyPlan(GAMES, steered)).toEqual(after);
    const off = planWithMode(steered, false);
    expect(off.mode).toBe(NON_PERSONALIZED);
    expect(steerable(off)).toBe(false);
    expect(applyPlan(GAMES, off)).toEqual(applyPlan(GAMES, planWithMode(plan, false)));
    const shuffled = planWithSteer(planWithStats(plan, null), steps);
    expect(applyPlan(GAMES, shuffled), 'the plain shuffle is never steered').toEqual(applyPlan(GAMES, planWithStats(plan, null)));
  });

  it('keeps the signals in the tab session for a reload', () => {
    const tab = memory();
    planFeed({ ...base, session: tab, local: memory(), fetchesStats: false });
    const steps: SteerStep[] = [{ at: 5, game: 'g01', s: 1, t: 1 }];
    expect(saveFeedSteer(steps, tab)).toBe(true);
    expect(readFeedSession(tab)?.steer).toEqual(steps);
    expect(planFeed({ ...base, session: tab, local: memory(), navigation: 'reload', fetchesStats: false }).steer).toEqual(steps);
  });
});
