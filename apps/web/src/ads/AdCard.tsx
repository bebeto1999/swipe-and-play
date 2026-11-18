import type { Tracker } from '../events/track';
import { AdBreak } from './AdBreak';
import type { AdEventGame, Ads } from './ads';
import { AD_LABEL } from './placeholder';
import type { AdResult } from './provider';

/**
 * The interstitial between games (step 34): a full card of its own, in the feed's flow (an item of the
 * scroller after the card whose run just ended) and over the grid (after the player went back from a
 * game whose run ended). The break runs while the card is active; the feed keeps its swipe locked until
 * the provider says the ad can be skipped, then a swipe moves on exactly as the skip does. Styles:
 * `styles/ads.css`.
 */
export interface AdCardProps {
  ads: Ads;
  active: boolean;
  events: Pick<Tracker, 'track'>;
  /** The game the break follows: the events' game. */
  game?: AdEventGame & { title: string };
  onSkippable?: () => void;
  /** The player ended the break on the card (its skip, or Next game once it ran to its end). */
  onDone?: (result: AdResult) => void;
  testId?: string;
}

export function AdCard({ ads, active, events, game, onSkippable, onDone, testId = 'ad-card' }: AdCardProps) {
  return (
    <section className="card card--ad" data-testid={testId} data-active={active ? 'true' : 'false'} aria-label={AD_LABEL}>
      <AdBreak kind="interstitial" provider={ads.provider} running={active} events={events} game={game} onShown={() => ads.policy.interstitialShown()} onSkippable={onSkippable} onResult={onDone} className="card__ad" />
    </section>
  );
}
