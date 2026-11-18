import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { EventDataMap } from '@sap/shared';
import { loadCatalogIndex, previewUrl, type CatalogEntry } from '../catalog/catalog';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { createSeenGames } from '../events/visits';
import { GameCard } from '../feed/GameCard';
import { ChevronIcon } from '../feed/icons';
import { GAME_PARAM, applyPlan, feedOrderData, trackFeedOrder, type FeedPlan } from '../feed/session';
import { exposePerf, perf as appPerf, type Perf } from '../perf/perf';

/**
 * Grid (step 18): the control arm of the swipe-versus-grid test, a portal-style home (Poki,
 * CrazyGames) over the same catalog in the same session order as the feed (the app's plan, step 17),
 * so the two arms differ only in how a game is found. Tiles in a responsive grid (two columns on a
 * phone, more on wider screens), each the game's poster, title and creator; a tap opens the game
 * full screen in the same card the feed uses (`GameCard` standalone: the same preview, Play pill,
 * result and Paused stickers, the same GameHost), under a bar with Back to the grid. Escape and the
 * browser's Back (the open game is a history entry) go back too; the grid keeps its scroll position
 * behind the game. Only the open game has a frame: one game runs at a time, the tiles are pictures.
 *
 * Signals, as the feed's where they apply: `feed-order` once per app open before the first
 * impression (the order the positions refer to), `impression` once per tile per app open when half
 * of it is in view (with its `position` in the order), `return` for a tile whose game this device saw
 * in an earlier session; the card's own `preview-watch`, `play-start`, `replay`, `score`, `hold-20s`
 * and `play-exit` (reason `back` when the player leaves a run for the grid). No `skip`: nothing is
 * swiped past.
 */
export const GRID_TITLE = 'Pick a game';
export const BACK_TO_GRID = 'Back to the grid';
/** A tile counts as seen once this share of it is in view. */
export const IMPRESSION_RATIO = 0.5;
/** The history state key of an open game: the browser's Back closes it. */
export const GRID_GAME_STATE = 'sapGridGame';

export interface GridProps {
  /** Adds `debug=1` to the player page. */
  debug?: boolean;
  /** Passed through to the card (tests). */
  gamesOrigin?: string;
  /** The games (tests, or the catalog the app loaded behind the welcome), as published. Without it the grid loads `/catalog/index.json`. */
  games?: CatalogEntry[];
  /** The session's order plan (the feed's): the tiles in its order, logged once as `feed-order`. Without it the games keep the order given. */
  order?: FeedPlan;
  /** Where the open game's load times and play signals go; the app's ring by default (tests). */
  perf?: Perf;
  /** The app holds the open game still (the Sign in sheet is over it). */
  paused?: boolean;
  /** Where the grid's signals are tracked; the app's pipeline by default (tests). */
  events?: Tracker;
}

type Lookup = { status: 'loading' } | { status: 'empty' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

const found = (games: CatalogEntry[]): Lookup => (games.length ? { status: 'found', games } : { status: 'empty' });

export function Grid({ debug = false, gamesOrigin, games, order, perf, paused, events }: GridProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? found(games) : { status: 'loading' }));
  const listed = lookup.status === 'found' ? lookup.games : null;
  const arranged = useMemo(() => (listed ? (order ? { games: applyPlan(listed, order), feedOrder: feedOrderData(listed, order) } : { games: listed }) : null), [listed, order]);

  useEffect(() => {
    if (games) {
      setLookup(found(games));
      return;
    }
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => setLookup(found(index.games)))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, [games]);

  if (lookup.status === 'loading') return <p className="feed__note">Finding the games</p>;
  if (lookup.status === 'empty') {
    return (
      <p className="feed__note" role="alert">
        The catalog has no games yet.
      </p>
    );
  }
  if (lookup.status === 'failed') {
    return (
      <p className="feed__note" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }
  if (!arranged) return null;
  return <GridList games={arranged.games} feedOrder={arranged.feedOrder} debug={debug} gamesOrigin={gamesOrigin} perf={perf} paused={paused} events={events} />;
}

export interface GridListProps {
  /** The games in the session's order. */
  games: CatalogEntry[];
  /** The order's record: tracked once per app open as `feed-order`, before the first impression. */
  feedOrder?: EventDataMap['feed-order'];
  debug?: boolean;
  gamesOrigin?: string;
  perf?: Perf;
  paused?: boolean;
  events?: Tracker;
}

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** The link a tile stands for: this page with `?g=<id>` (a new tab opens the grid with that game first). */
function tileHref(id: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set(GAME_PARAM, id);
  return `${url.pathname}${url.search}`;
}

/** The grid over a loaded, ordered list, and the player over it when a tile is open. */
export function GridList({ games, feedOrder, debug = false, gamesOrigin, perf = appPerf, paused = false, events: eventsProp }: GridListProps) {
  const events = eventsProp ?? appEvents();
  const titleId = useId();
  const scroller = useRef<HTMLElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId === null ? null : (games.find((game) => game.id === openId) ?? null);
  const openRef = useRef(false);
  openRef.current = open !== null;
  // The open game is a history entry of ours: Back pops it; the popstate that follows is ours to ignore.
  const pushed = useRef(false);
  const ignorePop = useRef(false);
  // The tile that opened the game gets focus back when the grid returns.
  const opener = useRef<HTMLElement | null>(null);
  const focusWanted = useRef<'play' | 'tile' | null>(null);
  const seen = useMemo(() => createSeenGames({ since: events.startedAt }), [events]);
  const impressed = useRef(new Set<string>());
  const [posterFailed, setPosterFailed] = useState<ReadonlySet<string>>(() => new Set());

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // A played game is remembered as played (the freshness rule of step 17 reads it next session).
  useEffect(() => events.subscribe((event) => (event.name === 'play-start' && event.game ? seen.played(event.game) : undefined)), [events, seen]);

  // The order first (once per app open), so every impression follows the order it belongs to.
  useEffect(() => {
    if (feedOrder) trackFeedOrder(events, feedOrder);
    if (debug || import.meta.env.DEV) exposePerf();
    // Once per grid (a repeat, React's development re-run, logs nothing).
  }, []);

  // A tile half in view is an impression, once per tile per app open, at its place in the order.
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const impress = (position: number) => {
      const entry = games[position];
      if (!entry || impressed.current.has(entry.id)) return;
      impressed.current.add(entry.id);
      const context = { game: entry.id, template: entry.template };
      events.track('impression', { position }, context);
      const back = seen.visit(entry.id);
      if (back) events.track('return', back, context);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries
          .filter((entry) => entry.isIntersecting && entry.intersectionRatio >= IMPRESSION_RATIO)
          .map((entry) => Number((entry.target as HTMLElement).dataset.index))
          .filter((position) => Number.isInteger(position))
          .sort((a, b) => a - b);
        for (const position of shown) impress(position);
      },
      { root, threshold: [IMPRESSION_RATIO] },
    );
    for (const item of root.querySelectorAll('li[data-index]')) observer.observe(item);
    return () => observer.disconnect();
  }, [games, events, seen]);

  const openTile = (entry: CatalogEntry, tile: HTMLElement) => {
    opener.current = tile;
    focusWanted.current = 'play';
    setOpenId(entry.id);
    try {
      const state: unknown = window.history.state;
      window.history.pushState({ ...(state && typeof state === 'object' ? state : {}), [GRID_GAME_STATE]: entry.id }, '');
      pushed.current = true;
    } catch {
      pushed.current = false;
    }
  };

  /** Back to the grid: the player closes (its card closes an open run as `back`) and our history entry goes. */
  const back = useCallback(() => {
    if (!openRef.current) return;
    focusWanted.current = 'tile';
    setOpenId(null);
    if (pushed.current) {
      pushed.current = false;
      ignorePop.current = true;
      window.history.back();
    }
  }, []);

  // The browser's Back (or a phone's back gesture) while a game is open closes it.
  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      if (!openRef.current) return;
      pushed.current = false;
      focusWanted.current = 'tile';
      setOpenId(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Focus follows: the card's Play when a game opens, the tile it came from when the grid returns.
  useEffect(() => {
    const wanted = focusWanted.current;
    focusWanted.current = null;
    if (wanted === 'play') document.querySelector<HTMLElement>('[data-testid="grid-player"] .card__play')?.focus({ preventScroll: true });
    else if (wanted === 'tile') opener.current?.focus({ preventScroll: true });
  }, [openId]);

  return (
    <div className="grid-home" data-testid="grid-home" data-open={open ? 'true' : undefined}>
      <section ref={scroller} className={open ? 'grid grid--behind' : 'grid'} aria-labelledby={titleId} data-testid="grid" inert={open !== null}>
        <div className="grid__head">
          <h2 className="grid__title" id={titleId}>
            {GRID_TITLE}
          </h2>
          <p className="grid__line">{games.length === 1 ? 'One game.' : `${games.length} games.`} Tap one to play it.</p>
        </div>
        <ol className="grid__list" role="list" aria-label="Games">
          {games.map((entry, i) => {
            const poster = posterFailed.has(entry.id) ? undefined : previewUrl(entry, entry.preview?.poster);
            return (
              <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
                <a
                  className="tile"
                  href={tileHref(entry.id)}
                  data-testid="tile"
                  onClick={(event) => {
                    if (!isPlainClick(event)) return; // a new tab or window opens the link itself
                    event.preventDefault();
                    openTile(entry, event.currentTarget);
                  }}
                >
                  {poster ? (
                    <img className="tile__poster" src={poster} alt="" decoding="async" loading={i < 6 ? 'eager' : 'lazy'} draggable={false} onError={() => setPosterFailed((failed) => new Set(failed).add(entry.id))} />
                  ) : (
                    <span className="tile__poster tile__poster--none" aria-hidden="true" />
                  )}
                  <span className="tile__title">{entry.title}</span>
                  <span className="tile__by">by {entry.creator}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </section>
      {open ? (
        <section className="grid-player" data-testid="grid-player" aria-label={open.title}>
          <nav className="grid-player__bar" aria-label="Game">
            <button type="button" className="btn btn--ghost grid-player__back" onClick={back}>
              <ChevronIcon width={20} height={20} />
              {BACK_TO_GRID}
            </button>
          </nav>
          <GameCard key={open.id} entry={open} active perf={perf} events={events} debug={debug} gamesOrigin={gamesOrigin} paused={paused} onBack={back} className="grid-player__card" />
        </section>
      ) : null}
    </div>
  );
}
