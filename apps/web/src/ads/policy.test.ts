import { describe, expect, it } from 'vitest';
import { AD_POLICY, INTERSTITIAL_EVERY_GAMES, INTERSTITIAL_EVERY_MS, INTERSTITIAL_FIRST_AFTER_GAMES, breakDue, createAdPolicy } from './policy';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

describe('the interstitial policy (step 34)', () => {
  it('names its caps: the first break after the 3rd completed game, then every 3 games and 2 minutes', () => {
    expect(INTERSTITIAL_FIRST_AFTER_GAMES).toBe(3);
    expect(INTERSTITIAL_EVERY_GAMES).toBe(3);
    expect(INTERSTITIAL_EVERY_MS).toBe(120_000);
    expect(AD_POLICY).toEqual({ firstAfterGames: 3, everyGames: 3, everyMs: 120_000 });
  });

  it('is never due in the first games of an app open, however long it has been', () => {
    const c = clock();
    const policy = createAdPolicy(AD_POLICY, c.now);
    expect(policy.interstitialDue()).toBe(false);
    c.advance(60 * 60_000);
    policy.gameCompleted();
    policy.gameCompleted();
    expect(policy.interstitialDue(), 'two completed games').toBe(false);
    policy.gameCompleted();
    expect(policy.interstitialDue(), 'the third').toBe(true);
    expect(policy.state()).toEqual({ completed: 3, sinceBreak: 3, lastAdAt: null });
  });

  it('caps by count: after a break, three more completed games', () => {
    const c = clock();
    const policy = createAdPolicy(AD_POLICY, c.now);
    for (let i = 0; i < 3; i += 1) policy.gameCompleted();
    policy.interstitialShown();
    c.advance(10 * 60_000);
    expect(policy.interstitialDue(), 'no game since').toBe(false);
    policy.gameCompleted();
    policy.gameCompleted();
    expect(policy.interstitialDue()).toBe(false);
    policy.gameCompleted();
    expect(policy.interstitialDue()).toBe(true);
  });

  it('caps by time: after a break, two minutes whatever the count', () => {
    const c = clock();
    const policy = createAdPolicy(AD_POLICY, c.now);
    for (let i = 0; i < 3; i += 1) policy.gameCompleted();
    policy.interstitialShown();
    for (let i = 0; i < 10; i += 1) policy.gameCompleted();
    c.advance(INTERSTITIAL_EVERY_MS - 1);
    expect(policy.interstitialDue(), 'ten games in under two minutes').toBe(false);
    c.advance(1);
    expect(policy.interstitialDue()).toBe(true);
  });

  it('counts a rewarded ad the player watched for the time cap, not the count', () => {
    const c = clock();
    const policy = createAdPolicy(AD_POLICY, c.now);
    for (let i = 0; i < 3; i += 1) policy.gameCompleted();
    policy.rewardedShown();
    expect(policy.interstitialDue(), 'right after a rewarded ad').toBe(false);
    c.advance(INTERSTITIAL_EVERY_MS);
    expect(policy.interstitialDue()).toBe(true);
    expect(policy.state().sinceBreak).toBe(3);
  });

  it('is configurable, and the pure check agrees with it', () => {
    const c = clock();
    const policy = createAdPolicy({ firstAfterGames: 1, everyGames: 1, everyMs: 0 }, c.now);
    policy.gameCompleted();
    expect(policy.interstitialDue()).toBe(true);
    expect(breakDue(AD_POLICY, { completed: 5, sinceBreak: 2, lastAdAt: null }, 0)).toBe(false);
    expect(breakDue(AD_POLICY, { completed: 5, sinceBreak: 3, lastAdAt: 0 }, INTERSTITIAL_EVERY_MS)).toBe(true);
  });
});
