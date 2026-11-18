import { describe, expect, it } from 'vitest';
import { AD_ACTS, AD_KINDS, AD_PROVIDERS, REWARD_KINDS, REWARDED_ONLY_ACTS, isAdAct, isAdKind, isAdProviderName, isRewardKind, rewardKinds } from './ads';

describe('ads: the vocabulary (step 34)', () => {
  it('names closed lists without repeats', () => {
    for (const list of [AD_KINDS, AD_ACTS, AD_PROVIDERS, REWARD_KINDS]) expect(new Set(list).size).toBe(list.length);
    expect(AD_KINDS).toEqual(['interstitial', 'rewarded']);
    expect(AD_ACTS).toEqual(['shown', 'skipped', 'completed', 'declined', 'granted']);
    expect(AD_PROVIDERS).toEqual(['placeholder']);
    expect(REWARD_KINDS).toEqual(['continue']);
    for (const act of REWARDED_ONLY_ACTS) expect(AD_ACTS).toContain(act);
  });

  it('checks values', () => {
    expect(isAdKind('rewarded')).toBe(true);
    expect(isAdKind('banner')).toBe(false);
    expect(isAdAct('granted')).toBe(true);
    expect(isAdAct('clicked')).toBe(false);
    expect(isAdProviderName('placeholder')).toBe(true);
    expect(isAdProviderName('none')).toBe(false);
    expect(isRewardKind('continue')).toBe(true);
    expect(isRewardKind('coins')).toBe(false);
  });

  it('reads the known rewards out of whatever a game sent', () => {
    expect(rewardKinds(['continue'])).toEqual(['continue']);
    expect(rewardKinds(['continue', 'coins', 7, 'continue'])).toEqual(['continue']);
    expect(rewardKinds('continue')).toEqual([]);
    expect(rewardKinds(undefined)).toEqual([]);
  });
});
