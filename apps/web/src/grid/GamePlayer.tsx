import { useCallback, useRef, useState } from 'react';
import type { Challenge } from '@sap/shared';
import type { Ads } from '../ads/ads';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { GameCard, type CardPhase, type CardStatus } from '../feed/GameCard';
import { ChevronIcon } from '../feed/icons';
import type { Perf } from '../perf/perf';
import type { HistoryStore } from '../profile/history';
import { useImmersive } from '../shell/immersive';
import type { ChallengesStore } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';

/**
 * A game opened from a list (step 18's grid, step 29's Saved screen, step 30's profile, step 35's Test
 * on this phone): the feed's own card standalone (the same preview, Play pill, rail, result and Paused
 * stickers, the same GameHost; Escape goes back, no Next). Since v1.1 step 1 it owns the whole screen
 * like a feed card: no bar (the app's top bar steps aside too, `useImmersive`), the way back a
 * translucent round chevron over the card's top left that fades with the card's chrome while the game
 * plays (it would cover the engine's lives). v1.1 step 2: the tab bar lies over the card's foot like the
 * feed's (its tab takes the player back to the list too), and mid-run the card's own pause corner, faint
 * at the top right, stops the run in place (the Paused sticker, with this Back and the tab bar again);
 * the phone's back (the list's history entry), Escape or the run's end still work. Styles:
 * `styles/grid.css` (`.grid-player`), `styles/shell.css` (`.player-corner`, `.corner-icon`).
 */
export interface GamePlayerProps {
  entry: CatalogEntry;
  /** The way back's name, "Back to the grid" or "Back to Saved". */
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
  useImmersive();
  // The card's phase: the Back fades with its chrome while the game plays.
  const [phase, setPhase] = useState<CardPhase>('loading');
  const statusTo = useRef(onStatus);
  statusTo.current = onStatus;
  const follow = useCallback((status: CardStatus) => {
    setPhase(status.phase);
    statusTo.current?.(status);
  }, []);
  // In play the Back fades and steps aside (inert): every touch near it is the game's.
  const faded = phase === 'playing';
  return (
    <section className="grid-player" data-testid={testId} aria-label={entry.title}>
      <div className="player-corner" data-testid="player-corner" data-hidden={faded ? 'true' : undefined} inert={faded}>
        <button type="button" className="corner-icon" aria-label={backLabel} data-testid="player-back" onClick={onBack}>
          <ChevronIcon width={22} height={22} />
        </button>
      </div>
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
        onStatus={follow}
        ads={ads}
        className="grid-player__card"
      />
    </section>
  );
}
