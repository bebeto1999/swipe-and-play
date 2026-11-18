import type { AdKind, AdProviderName } from '@sap/shared';

/**
 * The ad provider seam (step 34, `docs/ads.md`). Every ad slot in the app (the interstitial card between
 * games, the rewarded break behind "Watch an ad to continue") asks a provider to fill it and waits for the
 * result. This build ships two: `placeholderProvider` (`placeholder.ts`, the app's own clearly labelled
 * house cards, no network at all) and `noAdsProvider` (nothing: no break is ever armed, no reward is ever
 * offered). A real network replaces the placeholder once it approves the app; nothing else changes.
 *
 * What a real provider must do (the HTML5 game ad SDKs the portals use, Poki, CrazyGames, GameDistribution,
 * Google's H5 Games Ads, all fit this shape: a midgame or "commercial break" call and a rewarded call that
 * resolve when the player is back):
 * - `ready()`: true only once its SDK is loaded and can show an ad now; it never makes the app wait (an
 *   ad that is not ready is simply not shown: no break, no offer). Load in the background.
 * - `showInterstitial(ctx)` / `showRewarded(ctx)`: draw into `ctx.slot` (or the SDK's own overlay inside
 *   the ad frame, below), call `ctx.onShown()` when the ad is on screen and, for an interstitial,
 *   `ctx.onSkippable()` when the player may leave (the feed lets the swipe through from then on); resolve
 *   `completed` (watched to its end: for a rewarded ad, the reward is earned), `skipped` (left before its
 *   end), `unavailable` (no fill: nothing was shown) or `failed`. Never reject. On `ctx.signal`'s abort
 *   (the player left the card, the app went) tear everything down at once and resolve.
 * - Contextual, non-personalized ads only, for every player: the audience includes teens and a guest's age
 *   is unknown (EU DSA art. 28, the UK Children's Code, COPPA). Configure the SDK for non-personalized and
 *   child-directed or under-age-of-consent treatment, no third-party cookies, no device identifiers, no
 *   cross-site tracking; pass nothing about the player (`ctx.game` is the most it may use, as context).
 * - Where its script runs: never in the feed's own document (it would reach the guest id, the event queue,
 *   the history) and never in a game frame. It loads in a sandboxed iframe on an ads origin of its own
 *   (for example `ads.<domain>`), which this provider frames inside `ctx.slot` and talks to over
 *   postMessage, as GameHost does with games. The feed origin's CSP then adds `frame-src <ads origin>`; the
 *   ads origin's CSP allows the network's script, connect, image and frame hosts and nothing else
 *   (`docs/ads.md` lists both).
 */
export type AdOutcome = 'completed' | 'skipped' | 'unavailable' | 'failed';

export interface AdResult {
  outcome: AdOutcome;
}

/** The game a break follows (interstitial) or rewards (rewarded): context, never the player. */
export interface AdGame {
  id: string;
  title: string;
}

export interface AdContext {
  /** The element the ad may fill: a full card in the feed, the card's screen for a rewarded break. The provider empties it when done. */
  slot: HTMLElement;
  /** Aborted when the player leaves the card or the app goes: tear down at once and resolve. */
  signal: AbortSignal;
  game?: AdGame;
  /** Called once, when the ad is on screen. */
  onShown?(): void;
  /** Called once, when the player may skip an interstitial (the feed unlocks its swipe). */
  onSkippable?(): void;
}

export interface AdProvider {
  /** Who serves the ads (`AD_PROVIDERS` in `@sap/shared`, logged on every `ad` event); `none` serves nothing. */
  readonly name: AdProviderName | 'none';
  /** Whether an ad can be shown now. Synchronous: the app never waits on a provider. */
  ready(): boolean;
  showInterstitial(ctx: AdContext): Promise<AdResult>;
  showRewarded(ctx: AdContext): Promise<AdResult>;
}

/** Shows a break of `kind` through `provider`. */
export function showAd(provider: AdProvider, kind: AdKind, ctx: AdContext): Promise<AdResult> {
  return kind === 'rewarded' ? provider.showRewarded(ctx) : provider.showInterstitial(ctx);
}

/** No ads at all (`?ads=off` in dev and lint builds, the unit tests' default): never ready, never shows anything. */
export const noAdsProvider: AdProvider = {
  name: 'none',
  ready: () => false,
  showInterstitial: () => Promise.resolve({ outcome: 'unavailable' }),
  showRewarded: () => Promise.resolve({ outcome: 'unavailable' }),
};
