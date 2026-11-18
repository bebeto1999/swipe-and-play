/**
 * The interstitial frequency policy (step 34, `docs/ads.md`): when a break between games is allowed. The
 * board's rule: monetization must not break the swipe flow, so a break comes only at a natural pause
 * (the feed and the grid ask this policy only after a run reached its game over and the player moves
 * on) and stays light: never in the first games of an app open, then at most one every few completed
 * games AND every couple of minutes. The numbers are named constants so the owner can tune them as the
 * `ad` events show what a session earns and what it costs in play (the unit economics check).
 *
 * "A completed game" is a run that reached its game over (`sap:over` in play mode; a run continued
 * through a rewarded ad counts once), on any screen. One policy per app open, shared by both arms of
 * the swipe-versus-grid test, so the test stays fair.
 */
export interface AdPolicyConfig {
  /** No break before this many completed games in the app open. */
  firstAfterGames: number;
  /** At least this many completed games since the last break. */
  everyGames: number;
  /** At least this long since the last ad (a break, or a rewarded ad the player watched). */
  everyMs: number;
}

/** The first break comes after the 3rd completed game, never sooner. */
export const INTERSTITIAL_FIRST_AFTER_GAMES = 3;
/** Then at most one break every 3 completed games... */
export const INTERSTITIAL_EVERY_GAMES = 3;
/** ...and at most one every 2 minutes. */
export const INTERSTITIAL_EVERY_MS = 120_000;

export const AD_POLICY: Readonly<AdPolicyConfig> = {
  firstAfterGames: INTERSTITIAL_FIRST_AFTER_GAMES,
  everyGames: INTERSTITIAL_EVERY_GAMES,
  everyMs: INTERSTITIAL_EVERY_MS,
};

export interface AdPolicyState {
  /** Completed games in this app open. */
  completed: number;
  /** Completed games since the last break. */
  sinceBreak: number;
  /** When the last ad ended its turn (a break shown, a rewarded ad watched), epoch ms; null before any. */
  lastAdAt: number | null;
}

export interface AdPolicy {
  readonly config: Readonly<AdPolicyConfig>;
  /** A run reached its game over. */
  gameCompleted(): void;
  /** Whether a break now would respect the caps (the caller checks it is a natural break). */
  interstitialDue(): boolean;
  /** A break was shown: the counts start again. */
  interstitialShown(): void;
  /** The player watched a rewarded ad: no break comes for the time gap after it either. */
  rewardedShown(): void;
  state(): AdPolicyState;
}

/** Pure: a break is due with this state at `now`. */
export function breakDue(config: Readonly<AdPolicyConfig>, state: AdPolicyState, now: number): boolean {
  if (state.completed < config.firstAfterGames) return false;
  if (state.sinceBreak < config.everyGames) return false;
  return state.lastAdAt === null || now - state.lastAdAt >= config.everyMs;
}

export function createAdPolicy(config: Readonly<AdPolicyConfig> = AD_POLICY, now: () => number = Date.now): AdPolicy {
  const state: AdPolicyState = { completed: 0, sinceBreak: 0, lastAdAt: null };
  return {
    config,
    gameCompleted() {
      state.completed += 1;
      state.sinceBreak += 1;
    },
    interstitialDue: () => breakDue(config, state, now()),
    interstitialShown() {
      state.sinceBreak = 0;
      state.lastAdAt = now();
    },
    rewardedShown() {
      state.lastAdAt = now();
    },
    state: () => ({ ...state }),
  };
}
