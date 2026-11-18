import { memo, useEffect, useId, useRef, useState, type ComponentType } from 'react';
import type { Mode } from '@sap/engine/bridge';
import { absoluteGameUrl, previewUrl, type CatalogEntry, type CatalogPreview } from '../catalog/catalog';
import { GameHost, type GameHostError, type GameHostHandle, type GameHostState, type GameOverResult, type HostMode } from '../game/GameHost';
import { perf as appPerf, type Perf, type PreviewKind } from '../perf/perf';
import { FlagIcon, HeartIcon, SaveIcon, ShareIcon } from './icons';

/**
 * GameCard: one game, one screen (the feed's unit, TikTok's one-item-per-screen). The game runs
 * full-bleed behind the card's chrome through GameHost: in preview on entry, in play after the one
 * Play action. The chrome is a tilted paper panel (title, byline, tags, length), one pink Play pill
 * at the bottom (thumb-reachable) and a rail of side-action stickers (placeholders until steps 29
 * and 32: focusable, labelled, `aria-disabled`). While playing the chrome fades out of the way and
 * is `inert`; when the game ends the result comes back as a paper sticker with Play again and Next.
 *
 * The preview (step 12) is the card's background before the game runs. The poster (`preview.poster`)
 * is the picture from the first paint, under everything. When the game has a clip (`preview.clip`),
 * a muted looping video plays over the poster while the card is active and the host stays HELD
 * until Play: no game loop runs for a clip game in preview, the clip is what the user judges. Without
 * a clip the live engine preview runs as before, revealed over the poster when its first frame
 * arrives (`sap:event first-frame`), so a loading or held frame never flashes its plain ink.
 * `prefers-reduced-motion` and the data-saver hint (`navigator.connection.saveData`) keep a clip
 * game still: the poster and the Play pill, no moving video. A clip that fails to load or to play
 * falls back to the poster the same way; the card never looks broken for a missing clip. How much
 * of the preview was watched goes to the perf ring as `preview-watch` (step 16 lifts it to events).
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

/** The two page hints that keep a clip from moving. */
export interface PreviewEnv {
  reducedMotion: boolean;
  saveData: boolean;
}

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Reads the page's motion and data hints. Safe where `matchMedia` or `navigator.connection` is missing. */
export function detectPreviewEnv(win: Window = window): PreviewEnv {
  let reducedMotion = false;
  try {
    reducedMotion = typeof win.matchMedia === 'function' && win.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    reducedMotion = false;
  }
  const connection = (win.navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return { reducedMotion, saveData: connection?.saveData === true };
}

/**
 * What the card shows before the game runs: the clip when the game has one and nothing asks for
 * stillness or thrift, the live engine preview when it has none, the poster alone when a clip game
 * must keep still (reduced motion, data saver, or a clip that failed).
 */
export function previewKind(preview: CatalogPreview | undefined, env: PreviewEnv): PreviewKind {
  if (!preview?.clip) return 'live';
  return env.reducedMotion || env.saveData ? 'poster' : 'clip';
}

/** A game that never sends `first-frame` (a third-party game may not) is revealed this long after it starts. */
export const REVEAL_FALLBACK_MS = 1000;

export interface GameCardProps {
  entry: CatalogEntry;
  /** The card on screen. Only the active card mounts GameHost (eager). Default true. */
  active?: boolean;
  /**
   * The next card (step 11): while not active, mount GameHost held (loaded, ready, not running) so
   * activation is instant. Ignored while active.
   */
  warm?: boolean;
  /** Where load times and watch samples are recorded; the app's ring by default (tests pass their own). */
  perf?: Perf;
  /** The motion and data hints; read from the page by default (tests pass their own). */
  previewEnv?: PreviewEnv;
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

/** The page's hints, read once and followed when the reduced-motion setting changes. */
function usePreviewEnv(given: PreviewEnv | undefined): PreviewEnv {
  const [detected, setDetected] = useState<PreviewEnv>(() => given ?? detectPreviewEnv());
  useEffect(() => {
    if (given || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setDetected(detectPreviewEnv());
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, [given]);
  return given ?? detected;
}

/**
 * Memoised: when the feed's active index changes, only the cards whose `active` or `warm` changed
 * re-render (the feed hands every card stable callbacks), which keeps the synchronous commit on
 * `scrollend` short, so the warm card's `sap:mode` goes out sooner.
 */
export const GameCard = memo(function GameCard({ entry, active = true, warm = false, perf = appPerf, previewEnv, debug = false, gamesOrigin, onNext, className }: GameCardProps) {
  const titleId = useId();
  const soonId = useId();
  const host = useRef<GameHostHandle>(null);
  const clip = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>('preview');
  const [hostState, setHostState] = useState<GameHostState>('loading');
  const [score, setScore] = useState<number | null>(null);
  const [result, setResult] = useState<GameOverResult | null>(null);
  const [error, setError] = useState<GameHostError | null>(null);
  // The game frame has drawn (first-frame, or the fallback): it may show over the poster.
  const [revealed, setRevealed] = useState(false);
  const [clipFailed, setClipFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  // Bumped when the card leaves the screen: the host that ran there is replaced by a fresh one
  // (held, if the card is the next one again), never kept mid-run.
  const [generation, setGeneration] = useState(0);
  const wasActive = useRef(active);

  const env = usePreviewEnv(previewEnv);
  const wanted = previewKind(entry.preview, env);
  const kind: PreviewKind = wanted === 'clip' && clipFailed ? 'poster' : wanted;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const posterUrl = posterFailed ? undefined : previewUrl(entry, entry.preview?.poster);
  const clipUrl = previewUrl(entry, entry.preview?.clip);

  const held = !active && warm;
  const phase = phaseOf(active, held, mode, hostState);
  const hidden = phase === 'playing';
  // A clip (or a still) game keeps its host held until Play: the clip is the preview, the game loop is not running.
  const hostMode: HostMode = !active ? 'hold' : kind === 'live' || mode === 'play' ? mode : 'hold';
  // The clip plays while the card is active and the game has not taken over (its first play frame hides it).
  const clipOn = kind === 'clip' && active && phase !== 'error' && !(mode === 'play' && revealed);
  const clipMounted = kind === 'clip' && (active || warm) && clipUrl !== undefined;

  /** The clip's length for the watch ratio: the file's own when known, else what the catalog says. */
  const clipSeconds = () => {
    const duration = clip.current?.duration;
    return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : entry.preview?.seconds;
  };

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
    setRevealed(false);
    setGeneration((g) => g + 1);
  }, [active]);

  // The held frame's load time (mount to ready), the cost the warm card hides.
  useEffect(() => {
    if (held) perf.warmMounted(entry.id);
  }, [held, generation, entry.id, perf]);

  // The preview's watch time: from the card becoming active until it leaves (here) or Play (below).
  useEffect(() => {
    if (!active) return;
    perf.previewShown(entry.id, kindRef.current);
    return () => perf.previewEnded(entry.id, 'left', clipSeconds());
    // One visit per activation; the kind is read when the visit opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, entry.id, perf]);

  // The clip runs only on the active card, and stops the moment the card leaves or the game draws.
  useEffect(() => {
    const el = clip.current;
    if (!el) return;
    if (clipOn) {
      const attempt = el.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch((reason: unknown) => {
          // A pause that interrupted the play is not a failure; a refusal or an unplayable file is.
          if ((reason as { name?: unknown } | null)?.name === 'AbortError') return;
          setClipFailed(true);
        });
      }
      return;
    }
    el.pause();
    if (!active) {
      try {
        el.currentTime = 0;
      } catch {
        // Nothing loaded yet: nothing to rewind.
      }
    }
  }, [clipOn, active, clipMounted]);

  // A game that starts but never says first-frame still gets shown.
  useEffect(() => {
    if (revealed || !active || (hostState !== 'playing' && hostState !== 'paused' && hostState !== 'over')) return;
    const timer = setTimeout(() => setRevealed(true), REVEAL_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [revealed, active, hostState]);

  // Play and Play again: the first tap switches the preview to a real run (`sap:mode play` goes out
  // through GameHost); later taps restart the run (`sap:restart`). A tap while the game still loads
  // is kept as a wish: GameHost sends `play` on ready.
  const play = () => {
    setResult(null);
    setScore(0);
    perf.playTapped(entry.id);
    if (mode === 'preview') perf.previewEnded(entry.id, 'play', clipSeconds());
    if (mode === 'play' && active) host.current?.restart();
    else setMode('play');
  };

  const classes = ['card', `card--${phase}`];
  // Covered: the poster stands in for a frame that has not drawn yet (the frame is transparent).
  if (posterUrl && !revealed) classes.push('card--covered');
  if (className) classes.push(className);

  return (
    <article
      className={classes.join(' ')}
      data-testid="game-card"
      data-phase={phase}
      data-active={active ? 'true' : 'false'}
      data-warm={held ? 'true' : undefined}
      data-preview={kind}
      data-poster={posterUrl ? 'true' : undefined}
      data-revealed={revealed ? 'true' : undefined}
      data-clip={kind === 'clip' ? (clipOn ? 'playing' : 'paused') : undefined}
      aria-labelledby={titleId}
      aria-busy={phase === 'loading'}
    >
      <div className="card__screen">
        {posterUrl ? <img className="card__poster" src={posterUrl} alt="" aria-hidden="true" decoding="async" loading={active || warm ? 'eager' : 'lazy'} draggable={false} onError={() => setPosterFailed(true)} /> : null}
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
              if (name === 'first-frame') {
                perf.firstFrame(entry.id, (data as { mode?: unknown } | undefined)?.mode);
                setRevealed(true);
              }
            }}
            onError={setError}
          />
        ) : null}
        {clipMounted ? (
          // Muted, looping, inline and metadata-only until it plays: the card's moving background, never a player.
          <video ref={clip} className="card__clip" src={clipUrl} poster={posterUrl} muted loop playsInline preload="metadata" disablePictureInPicture disableRemotePlayback aria-hidden="true" tabIndex={-1} hidden={!clipOn} data-testid="clip" onError={() => setClipFailed(true)} />
        ) : null}
        {phase === 'loading' && !posterUrl && kind !== 'clip' ? (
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
