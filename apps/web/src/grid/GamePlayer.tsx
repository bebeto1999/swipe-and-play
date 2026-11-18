import type { Challenge } from '@sap/shared';
import type { Ads } from '../ads/ads';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { GameCard, type CardStatus } from '../feed/GameCard';
import { ChevronIcon } from '../feed/icons';
import type { Perf } from '../perf/perf';
import type { HistoryStore } from '../profile/history';
import type { ChallengesStore } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';

/**
 * A game opened from a list (step 18's grid, step 29's Saved screen, step 30's profile): a 56px bar with the ghost way
 * back and a chevron, then the feed's own card standalone (the same preview, Play pill, rail, result
 * and Paused stickers, the same GameHost; Escape goes back, no Next). Styles: `styles/grid.css`
 * (`.grid-player`).
 */
export interface GamePlayerProps {
  entry: CatalogEntry;
  /** The bar's control, "Back to the grid" or "Back to Saved". */
  backLabel: string;
  onBack: () => void;
  /** The section's test id (`grid-player` on the grid). */
  testId?: string;
  perf?: Perf;
  events?: Tracker;
  reactions?: ReactionsStore;
  /** Where the card records its runs (step 30); the app's history by default. */
  history?: HistoryStore;
  debug?: boolean;
  gamesOrigin?: string;
  /** The app holds the game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** Step 31: a friend's challenge on this game (a challenge link on the grid arm, a row of the profile's Challenges). */
  challenge?: Challenge;
  /** Where the card keeps its challenges (step 31); the app's store by default. */
  challenges?: ChallengesStore;
  /** Step 34: the card's phase as it changes (the grid's interstitial follows a run that reached game over). */
  onStatus?: (status: CardStatus) => void;
  /** Step 34: the app's ads; the context's by default. */
  ads?: Ads | null;
}

export function GamePlayer({
  entry,
  backLabel,
  onBack,
  testId = 'grid-player',
  perf,
  events,
  reactions,
  history,
  debug,
  gamesOrigin,
  paused,
  challenge,
  challenges,
  onStatus,
  ads,
}: GamePlayerProps) {
  return (
    <section className="grid-player" data-testid={testId} aria-label={entry.title}>
      <nav className="grid-player__bar" aria-label="Game">
        <button type="button" className="btn btn--ghost grid-player__back" onClick={onBack}>
          <ChevronIcon width={20} height={20} />
          {backLabel}
        </button>
      </nav>
      <GameCard
        key={entry.id}
        entry={entry}
        active
        perf={perf}
        events={events}
        reactions={reactions}
        history={history}
        debug={debug}
        gamesOrigin={gamesOrigin}
        paused={paused}
        onBack={onBack}
        challenge={challenge}
        challenges={challenges}
        onStatus={onStatus}
        ads={ads}
        className="grid-player__card"
      />
    </section>
  );
}
