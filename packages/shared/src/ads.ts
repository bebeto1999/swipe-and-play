/**
 * Ads between games (step 34, `docs/ads.md`). The closed vocabulary the web app's ad slots, the `ad`
 * event and the bridge's reward hook share. No ad network is wired in this build: the slots show the
 * app's own placeholder ("house") cards through a provider seam, and switch to a real network once one
 * approves the app. Plain TS (the web bundle imports it).
 */

/**
 * The two ad formats: `interstitial`, a break between games (a full card in the feed after a run
 * ended and the player moved on); `rewarded`, an ad the player chose to watch for a reward (Continue
 * on the result sticker). Append only.
 */
export const AD_KINDS = ['interstitial', 'rewarded'] as const;
export type AdKind = (typeof AD_KINDS)[number];

/**
 * What happened to an ad: `shown` (it is on screen), `skipped` (left before its end: the skip control,
 * a swipe on after the skip appeared, a rewarded ad closed early), `completed` (it ran to its end),
 * `declined` (rewarded only: the offer was up and the player went on without taking it), `granted`
 * (rewarded only: the reward reached the game). Append only.
 */
export const AD_ACTS = ['shown', 'skipped', 'completed', 'declined', 'granted'] as const;
export type AdAct = (typeof AD_ACTS)[number];
/** The acts that only a rewarded ad has. */
export const REWARDED_ONLY_ACTS = ['declined', 'granted'] as const satisfies readonly AdAct[];

/**
 * Who served the ad. `placeholder`: the app's own house cards (this build). A real network appends its
 * name here when it is wired in (and its provider, `apps/web/src/ads/`). Append only.
 */
export const AD_PROVIDERS = ['placeholder'] as const;
export type AdProviderName = (typeof AD_PROVIDERS)[number];

export const isAdKind = (value: unknown): value is AdKind => typeof value === 'string' && (AD_KINDS as readonly string[]).includes(value);
export const isAdAct = (value: unknown): value is AdAct => typeof value === 'string' && (AD_ACTS as readonly string[]).includes(value);
export const isAdProviderName = (value: unknown): value is AdProviderName => typeof value === 'string' && (AD_PROVIDERS as readonly string[]).includes(value);

/**
 * What a game may grant for a rewarded ad (the bridge: `sap:ready.rewards`, `sap:over.rewards`, the
 * host's `sap:reward {reward}`). `continue`: the run that just ended goes on (the engine's runner: an
 * extra life). Append only.
 */
export const REWARD_KINDS = ['continue'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export const isRewardKind = (value: unknown): value is RewardKind => typeof value === 'string' && (REWARD_KINDS as readonly string[]).includes(value);

/** The known rewards in a list a game sent (unknown names and repeats dropped; anything that is not a list gives none). */
export function rewardKinds(value: unknown): RewardKind[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isRewardKind))];
}
