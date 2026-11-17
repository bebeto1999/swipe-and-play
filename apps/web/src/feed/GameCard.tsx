import { memo, useEffect, useId, useRef, useState, type ComponentType } from 'react';
import type { Mode } from '@sap/engine/bridge';
import { absoluteGameUrl, type CatalogEntry } from '../catalog/catalog';
import { GameHost, type GameHostError, type GameHostHandle, type GameHostState, type GameOverResult, type HostMode } from '../game/GameHost';
import { perf as appPerf, type Perf } from '../perf/perf';
import { FlagIcon, HeartIcon, SaveIcon, ShareIcon } from './icons';

/**
 * GameCard: one game, one screen (the feed's unit, TikTok's one-item-per-screen). The game runs
 * full-bleed behind the card's chrome through GameHost: in preview on entry, in play after the one
 * Play action. The chrome is a tilted paper panel (title, byline, tags, length), one pink Play pill
 * at the bottom (thumb-reachable) and a rail of side-action stickers (placeholders until steps 29
 * and 32: focusable, labelled, `aria-disabled`). While playing the chrome fades out of the way and
 * is `inert`; when the game ends the result comes back as a paper sticker with Play again and Next.
 *
 * Only the active card runs a game: `active={false}` mounts no GameHost (the feed stacks cards and
 * keeps one active), unless the card is `warm` (step 11): the feed's next card mounts its host held
 * (`mode="hold"`: the frame loads and says ready, nothing runs) so that becoming active is one
 * `sap:mode preview` on the same frame, not a load. A card that leaves the screen forgets its run
 * and comes back in preview (step 13 will keep the host alive a few seconds after leaving so a quick
 * swipe back resumes); if it is the next card again it re-warms with a fresh held frame. The
 * loading and error covers belong to the card, not to GameHost.
 */
export type CardPhase = 'loading' | 'preview' | 'playing' | 'over' | 'error';

export interface GameCardProps {
  entry: CatalogEntry;
  /** The card on screen. Only the active card mounts GameHost (eager). Default true. */
  active?: boolean;
  /**
   * The next card (step 11): while not active, mount GameHost held (loaded, ready, not running) so
   * activation is instant. Ignored while active.
   */
  warm?: boolean;
  /** Where load times are recorded; the app's ring by default (tests pass their own). */
  perf?: Perf;
  /** Adds `debug=1` to the player page (`window.__sapInputs` for tests). */
  debug?: boolean;
  /** Passed through to GameHost (tests). */
  gamesOrigin?: string;
  /** The feed's next-card action (step 10). Without it, Next is a labelled placeholder. */
  onNext?: () => void;
  className?: string;
}

export const LENGTH_LABEL: Record<CatalogEntry['length'], string> = {
  short: 'Short game',
  medium: 'Medium game',
};

export interface SideAction {
  id: 'like' | 'save' | 'share' | 'report';
  label: string;
  Icon: ComponentType;
}

/** The rail, in order. Like and save come in step 29, share and report in step 32. */
export const SIDE_ACTIONS: readonly SideAction[] = [
  { id: 'like', label: 'Like', Icon: HeartIcon },
  { id: 'save', label: 'Save', Icon: SaveIcon },
  { id: 'share', label: 'Share', Icon: ShareIcon },
  { id: 'report', label: 'Report', Icon: FlagIcon },
];

function phaseOf(active: boolean, warm: boolean, mode: Mode, state: GameHostState): CardPhase {
  if (!active && !warm) return 'preview';
  if (state === 'error') return 'error';
  if (state === 'loading') return 'loading';
  if (!active) return 'preview'; // warm and ready: the chrome as it will be seen, the frame waiting behind it
  if (mode === 'play' && (state === 'playing' || state === 'paused')) return 'playing';
  if (mode === 'play' && state === 'over') return 'over';
  return 'preview';
}

/**
 * Memoised: when the feed's active index changes, only the cards whose `active` or `warm` changed
 * re-render (the feed hands every card stable callbacks), which keeps the synchronous commit on
 * `scrollend` short, so the warm card's `sap:mode` goes out sooner.
 */
export const GameCard = memo(function GameCard({ entry, active = true, warm = false, perf = appPerf, debug = false, gamesOrigin, onNext, className }: GameCardProps) {
  const titleId = useId();
  const soonId = useId();
  const host = useRef<GameHostHandle>(null);
  const [mode, setMode] = useState<Mode>('preview');
  const [hostState, setHostState] = useState<GameHostState>('loading');
  const [score, setScore] = useState<number | null>(null);
  const [result, setResult] = useState<GameOverResult | null>(null);
  const [error, setError] = useState<GameHostError | null>(null);
  // Bumped when the card leaves the screen: the host that ran there is replaced by a fresh one
  // (held, if the card is the next one again), never kept mid-run.
  const [generation, setGeneration] = useState(0);
  const wasActive = useRef(active);

  const held = !active && warm;
  const phase = phaseOf(active, held, mode, hostState);
  const hidden = phase === 'playing';
  const hostMode: HostMode = active ? mode : 'hold';

  // Leaving the screen kills the game (GameHost unmounts, or remounts held); the card starts over
  // in preview when it is back, with the Play pill and no stale result. A card that has never been
  // active (warming up from the start) has nothing to forget.
  useEffect(() => {
    if (active) {
      wasActive.current = true;
      return;
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    setMode('preview');
    setHostState('loading');
    setScore(null);
    setResult(null);
    setError(null);
    setGeneration((g) => g + 1);
  }, [active]);

  // The held frame's load time (mount to ready), the cost the warm card hides.
  useEffect(() => {
    if (held) perf.warmMounted(entry.id);
  }, [held, generation, entry.id, perf]);

  // Play and Play again: the first tap switches the preview to a real run (`sap:mode play` goes out
  // through GameHost); later taps restart the run (`sap:restart`). A tap while the game still loads
  // is kept as a wish: GameHost sends `play` on ready.
  const play = () => {
    setResult(null);
    setScore(0);
    perf.playTapped(entry.id);
    if (mode === 'play' && active) host.current?.restart();
    else setMode('play');
  };

  const classes = ['card', `card--${phase}`];
  if (className) classes.push(className);

  return (
    <article className={classes.join(' ')} data-testid="game-card" data-phase={phase} data-active={active ? 'true' : 'false'} data-warm={held ? 'true' : undefined} aria-labelledby={titleId} aria-busy={phase === 'loading'}>
      <div className="card__screen">
        {active || warm ? (
          <GameHost
            key={`${entry.id}:${generation}`}
            ref={host}
            gameUrl={absoluteGameUrl(entry)}
            mode={hostMode}
            loading="eager"
            title={entry.title}
            debug={debug}
            gamesOrigin={gamesOrigin}
            onStateChange={(next) => {
              setHostState(next);
              if (next !== 'error') setError(null);
              if (next === 'ready' && held) perf.warmReady(entry.id);
            }}
            onScore={setScore}
            onOver={(over) => {
              setResult(over);
              setScore(over.score);
            }}
            onEvent={(name, data) => {
              if (name === 'first-frame') perf.firstFrame(entry.id, (data as { mode?: unknown } | undefined)?.mode);
            }}
            onError={setError}
          />
        ) : null}
        {phase === 'loading' ? (
          <div className="card__cover" aria-hidden="true">
            <p className="card__note">Loading the game</p>
          </div>
        ) : null}
        {phase === 'error' ? (
          <div className="card__cover" role="alert">
            <p className="card__note card__note--error">{error?.kind === 'ready-timeout' ? 'The game did not answer.' : 'The game could not load.'}</p>
          </div>
        ) : null}
      </div>

      {hidden && score !== null ? (
        <p className="tag card__score" data-testid="score" aria-label="Score">
          {score}
        </p>
      ) : null}

      <div className="card__chrome" inert={hidden}>
        <div className="card__panel diecut">
          <h2 className="card__title" id={titleId}>
            {entry.title}
          </h2>
          <p className="card__by">by {entry.creator}</p>
          <ul className="card__chips" aria-label="Tags">
            {entry.tags.map((tag) => (
              <li key={tag} className="tag">
                {tag}
              </li>
            ))}
            <li className="chip">{LENGTH_LABEL[entry.length]}</li>
          </ul>
        </div>

        <div className="card__actions">
          {phase === 'over' && result ? (
            <div className="card__result diecut" role="status" data-testid="over">
              <h3 className="card__result-title">Game over</h3>
              <p className="card__result-line">
                <strong className="card__figure">{result.score}</strong> points in {result.seconds} s
              </p>
              <div className="card__result-actions">
                <button type="button" className="btn btn--primary" onClick={play}>
                  Play again
                </button>
                <button type="button" className="btn btn--ghost" onClick={onNext} aria-disabled={onNext ? undefined : true} aria-describedby={onNext ? undefined : soonId}>
                  Next
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn--primary card__play" onClick={play} disabled={phase === 'error'}>
              Play
            </button>
          )}
        </div>

        <ul className="card__rail" aria-label="Actions">
          {SIDE_ACTIONS.map(({ id, label, Icon }) => (
            <li key={id}>
              <button type="button" className="rail__btn" aria-disabled="true" aria-describedby={soonId} data-action={id}>
                <Icon />
                <span>{label}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="visually-hidden" id={soonId}>
          Coming soon
        </p>
      </div>
    </article>
  );
});
