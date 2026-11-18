import { createContext, useContext } from 'react';
import type { AdAct, AdKind } from '@sap/shared';
import type { Tracker } from '../events/track';
import { placeholderProvider } from './placeholder';
import { createAdPolicy, type AdPolicy } from './policy';
import { noAdsProvider, type AdProvider } from './provider';

/**
 * The app's ads (step 34, `docs/ads.md`): one provider and one frequency policy per app open, handed to
 * the feed, the grid and every card through `AdsContext` (null: no ads at all, the default of every
 * component rendered without the app, so the unit tests of earlier steps meet none).
 *
 * The switch for tests and the design lint: `?ads=off` (or `?ads=placeholder`) in dev and lint builds,
 * and the dev hook `window.__sapAds` (the e2e helpers set `'off'` for every older spec). Lint and unit-test
 * builds default to off, so neither is interrupted by a break; dev and production show the placeholder.
 * Production ignores the switch: there is no way for a player to turn ads off (an ad-free premium
 * subscription comes after launch, not in this build).
 */
export interface Ads {
  provider: AdProvider;
  policy: AdPolicy;
}

export const AdsContext = createContext<Ads | null>(null);

/** The ads a component works with: the ones it was given (`null`: none), else the app's from the context. */
export function useAds(given?: Ads | null): Ads | null {
  const provided = useContext(AdsContext);
  return given === undefined ? provided : given;
}

export const ADS_PARAM = 'ads';
export const ADS_MODES = ['placeholder', 'off'] as const;
export type AdsMode = (typeof ADS_MODES)[number];
const isAdsMode = (value: unknown): value is AdsMode => typeof value === 'string' && (ADS_MODES as readonly string[]).includes(value);

declare global {
  interface Window {
    /** Dev hook (step 34, dev builds only): `'off'` or `'placeholder'`; `?ads=` still wins. */
    __sapAds?: string;
  }
}

export interface AdsModeOptions {
  /** Whether `?ads=` and the hook count (dev, lint and test builds; never production). */
  switchAllowed: boolean;
  /** The build's default. */
  fallback: AdsMode;
  /** The dev hook's value. */
  hook?: string;
}

/** Which ads an app open shows: `?ads=` first, then the dev hook (both only where the switch is allowed), else the build's default. Pure. */
export function adsMode(search: string, options: AdsModeOptions): AdsMode {
  if (options.switchAllowed) {
    const asked = new URLSearchParams(search).get(ADS_PARAM);
    if (isAdsMode(asked)) return asked;
    if (isAdsMode(options.hook)) return options.hook;
  }
  return options.fallback;
}

/** The build's own mode options: lint and unit-test builds default to off; production has no switch. */
export function buildAdsModeOptions(win: Window | undefined = typeof window === 'undefined' ? undefined : window): AdsModeOptions {
  const mode = import.meta.env.MODE;
  const quiet = mode === 'lint' || mode === 'test';
  return { switchAllowed: import.meta.env.DEV || quiet, fallback: quiet ? 'off' : 'placeholder', hook: import.meta.env.DEV ? win?.__sapAds : undefined };
}

export function providerFor(mode: AdsMode): AdProvider {
  return mode === 'off' ? noAdsProvider : placeholderProvider;
}

/** A provider and a fresh policy (tests pass their own of either). */
export function createAds({ provider = placeholderProvider, policy = createAdPolicy() }: Partial<Ads> = {}): Ads {
  return { provider, policy };
}

let app: Ads | null = null;

/** The app's ads, made on first use from the URL the app opened on. */
export function appAds(search: string = typeof window === 'undefined' ? '' : window.location.search): Ads {
  app ??= createAds({ provider: providerFor(adsMode(search, buildAdsModeOptions())) });
  return app;
}

/** The game an ad event is about. */
export interface AdEventGame {
  id: string;
  template: string;
}

/** Tracks `ad {kind, act, provider}` about `game` (nothing for the no-ads provider: it shows nothing). */
export function trackAd(events: Pick<Tracker, 'track'>, provider: AdProvider, kind: AdKind, act: AdAct, game?: AdEventGame): void {
  if (provider.name === 'none') return;
  events.track('ad', { kind, act, provider: provider.name }, game ? { game: game.id, template: game.template } : undefined);
}
