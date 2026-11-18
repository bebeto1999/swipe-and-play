import { describe, expect, it } from 'vitest';
import { labels, named, testTracker } from '../test/events';
import { ADS_PARAM, adsMode, buildAdsModeOptions, createAds, providerFor, trackAd } from './ads';
import { placeholderProvider } from './placeholder';
import { noAdsProvider } from './provider';

describe('ads: the switch (step 34)', () => {
  const dev = { switchAllowed: true, fallback: 'placeholder' } as const;
  const lint = { switchAllowed: true, fallback: 'off' } as const;
  const production = { switchAllowed: false, fallback: 'placeholder' } as const;

  it('dev shows the placeholder unless `?ads=off` or the hook says otherwise; the URL wins', () => {
    expect(ADS_PARAM).toBe('ads');
    expect(adsMode('', dev)).toBe('placeholder');
    expect(adsMode('?ads=off', dev)).toBe('off');
    expect(adsMode('?g=x&ads=off', dev)).toBe('off');
    expect(adsMode('', { ...dev, hook: 'off' }), 'the e2e helpers').toBe('off');
    expect(adsMode('?ads=placeholder', { ...dev, hook: 'off' }), 'the ads spec').toBe('placeholder');
    expect(adsMode('?ads=banana', dev), 'an unknown value is ignored').toBe('placeholder');
  });

  it('lint and unit-test builds are quiet by default; a seed page asks for the placeholder', () => {
    expect(adsMode('', lint)).toBe('off');
    expect(adsMode('?ads=placeholder', lint)).toBe('placeholder');
  });

  it('production has no switch: a player cannot turn ads off by URL', () => {
    expect(adsMode('?ads=off', production)).toBe('placeholder');
    expect(adsMode('', { ...production, hook: 'off' })).toBe('placeholder');
  });

  it('this build (Vitest) defaults to off with the switch allowed', () => {
    expect(buildAdsModeOptions()).toMatchObject({ switchAllowed: true, fallback: 'off' });
  });

  it('maps a mode to its provider; a fresh policy per runtime', () => {
    expect(providerFor('off')).toBe(noAdsProvider);
    expect(providerFor('placeholder')).toBe(placeholderProvider);
    const a = createAds();
    const b = createAds();
    expect(a.provider).toBe(placeholderProvider);
    expect(a.policy).not.toBe(b.policy);
  });
});

describe('ads: the events (step 34)', () => {
  it('tracks `ad {kind, act, provider}` about the game, nothing for the no-ads provider', () => {
    const events = testTracker();
    trackAd(events, placeholderProvider, 'interstitial', 'shown', { id: 'moon-hop', template: 'runner' });
    trackAd(events, placeholderProvider, 'rewarded', 'declined', { id: 'moon-hop', template: 'runner' });
    trackAd(events, placeholderProvider, 'interstitial', 'skipped');
    trackAd(events, noAdsProvider, 'interstitial', 'shown', { id: 'moon-hop', template: 'runner' });
    expect(labels(events.recent())).toEqual(['ad:moon-hop', 'ad:moon-hop', 'ad']);
    expect(named(events.recent(), 'ad').map((e) => e.data)).toEqual([
      { kind: 'interstitial', act: 'shown', provider: 'placeholder' },
      { kind: 'rewarded', act: 'declined', provider: 'placeholder' },
      { kind: 'interstitial', act: 'skipped', provider: 'placeholder' },
    ]);
    expect(events.recent()[0]?.template).toBe('runner');
  });
});
