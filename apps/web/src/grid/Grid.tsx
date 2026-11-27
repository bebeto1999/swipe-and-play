import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Challenge, EventDataMap } from '@sap/shared';
import { AdCard } from '../ads/AdCard';
import { useAds, type Ads } from '../ads/ads';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { CATALOG_V2_ALLOWED, catalogV2Page } from '../catalog/gate';
import type { CardPhase, CardStatus } from '../feed/GameCard';
import { appCreations, type CreationsStore } from '../create/creations';
import { useWithCreations } from '../create/useCreations';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { createSeenGames, impressionScore } from '../events/visits';
import { FEED_PAGE_AHEAD, appFeedNext, type FeedNext, type RankedCard } from '../feed/ranked';
import { trackFeedOrder, type FeedPlan } from '../feed/session';
import { useArrangedGames } from '../feed/useRanked';
import { exposePerf, perf as appPerf, type Perf } from '../perf/perf';
import type { ReactionsStore } from '../social/reactions';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { GamePlayer } from './GamePlayer';
import { GameTile, tileHref } from './GameTile';
import { useOpenGame } from './openGame';
import { DiscoverShelves } from './DiscoverShelves';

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
 *
 * The order (step 25): the same as the feed's for the same plan (one deal for both arms, `feed/ranked.ts`):
 * the server's ranked deal ten tiles at a time when Supabase is configured (the next ten asked for when
 * a tile `FEED_PAGE_AHEAD` from the end is in view), the device's own order otherwise; each impression
 * carries a ranked tile's slot and score.
 *
 * Ads (step 34): the same frequency policy as the feed's (one per app open, shared by both arms so the
 * swipe-versus-grid test stays fair) and the same natural break: when the player goes back to the grid
 * (Back, Escape, the browser's Back) from a game whose run reached game over and a break is due, the
 * interstitial card shows in the player's place first; its skip (or Next game) returns to the grid,
 * focus on the game's tile. Never after a game left without a finished run.
 */
export const GRID_TITLE = 'Pick a game';
/**
 * v2.0 step 26 (`jcj28me`): Discover as shelves. Above the grid, horizontal shelves of the same tiles (`DiscoverShelves.tsx`,
 * `shelves.ts`): New this week, By mood (with a Change link), Made in Studio, Remixes of games you liked, then step 20b's
 * Classic shelf (behind the catalog gate: the first three templates' games from the gated index's `classic` list; a game
 * retired by hold rate stays on it), folded in as the last shelf with the others' look (its own line went). An empty shelf
 * is not drawn, so with the gate off only the shelves with games show. The grid of every game stays under them ("All
 * games"): the swipe-versus-grid test's impressions are its tiles'.
 */
export const ALL_GAMES_TITLE = 'All games';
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
  /** Where the open game's likes and saves are kept (step 29); the app's store by default (tests). */
  reactions?: ReactionsStore;
  /** Step 31: a friend's challenge the app opened on (its game is first in the grid; opened, the card shows the target). */
  challenge?: Challenge;
  /** Step 32: the games reported on this device are left out (after the order, so the rest keep their places); the app's store by default. */
  reports?: ReportsStore;
  /** Step 34: the app's ads; the context's by default, `null`: none. */
  ads?: Ads | null;
  /** Step 25: where the ranked order comes from (`feed_next`); the app's by default, `null`: the device's own order. */
  ranking?: FeedNext | null;
  /** Step 35: the creator's games published on this device join the grid as they join the feed. The app's store by default. */
  creations?: CreationsStore;
}

type Lookup = { status: 'loading' } | { status: 'empty' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

const found = (games: CatalogEntry[]): Lookup => (games.length ? { status: 'found', games } : { status: 'empty' });

export function Grid({ debug = false, gamesOrigin, games, order, perf, paused, events, reactions, challenge, reports, ads, ranking, creations }: GridProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? found(games) : { status: 'loading' }));
  const listed = lookup.status === 'found' ? lookup.games : null;
  // Step 25: the feed's order for the same plan (the server's ranked deal when there is one).
  const arranged = useArrangedGames(listed, order, ranking === undefined ? appFeedNext() : ranking);
  // Step 32: the games hidden on this device leave the dealt order (the rest keep theirs).
  // Step 35: the device's own published creations join it (a linked one first).
  const mixed = useWithCreations(arranged?.status === 'ready' ? arranged.games : null, creations ?? appCreations());
  const visible = useVisibleGames(mixed, reports ?? appReports());
  // v2.0 step 20b: the Classic shelf's games, in the catalog's hand order, only while the gate is on (folded away in production).
  const classicAll = useMemo(() => (CATALOG_V2_ALLOWED && catalogV2Page() && listed ? listed.filter((g) => g.classic) : null), [listed]);
  const classic = useVisibleGames(classicAll, reports ?? appReports());
  // v2.0 step 26: the shelves' source: every game the app loaded (and this device's own creations), the reported ones out.
  const shelfGames = useVisibleGames(useWithCreations(listed, creations ?? appCreations()), reports ?? appReports());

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

  if (lookup.status === 'loading' || arranged?.status === 'waiting') return <p className="feed__note">Finding the games</p>;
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
  if (!arranged || arranged.status !== 'ready' || !visible) return null;
  return <GridList games={visible} classic={classic ?? undefined} shelfGames={shelfGames ?? undefined} feedOrder={arranged.feedOrder} slots={arranged.slots} more={arranged.more} onMore={arranged.onMore} debug={debug} gamesOrigin={gamesOrigin} perf={perf} paused={paused} events={events} reactions={reactions} challenge={challenge} ads={ads} />;
}

export interface GridListProps {
  /** The games in the session's order. */
  games: CatalogEntry[];
  /** v2.0 step 20b, behind the catalog gate: the Classic shelf's games (none: no shelf). */
  classic?: CatalogEntry[];
  /** v2.0 step 26: the shelves' source (every game loaded); none: only the Classic shelf, when there is one. */
  shelfGames?: CatalogEntry[];
  /** The order's record: tracked once per app open as `feed-order`, before the first impression. */
  feedOrder?: EventDataMap['feed-order'];
  debug?: boolean;
  gamesOrigin?: string;
  perf?: Perf;
  paused?: boolean;
  events?: Tracker;
  reactions?: ReactionsStore;
  /** Step 31: see `GridProps.challenge`. */
  challenge?: Challenge;
  /** Step 34: see `GridProps.ads`. */
  ads?: Ads | null;
  /** Step 25: the ranked tiles' slots and scores (their impressions carry them). */
  slots?: ReadonlyMap<string, RankedCard>;
  /** Step 25: more tiles may come. */
  more?: boolean;
  /** Step 25: asks for the next tiles. */
  onMore?: () => void;
}

/** The grid over a loaded, ordered list, and the player over it when a tile is open. */
export function GridList({ games, classic, shelfGames, feedOrder, debug = false, gamesOrigin, perf = appPerf, paused = false, events: eventsProp, reactions, challenge, ads: adsProp, slots, more = false, onMore }: GridListProps) {
  const events = eventsProp ?? appEvents();
  const ads = useAds(adsProp);
  const titleId = useId();
  const scroller = useRef<HTMLElement>(null);
  // The open game: a history entry, focus to its Play and back to its tile (openGame.ts, shared with the Saved screen).
  const { openId, open: openTile, back } = useOpenGame(GRID_GAME_STATE, '[data-testid="grid-player"] .card__play');
  const allId = useId();
  const open = openId === null ? null : (games.find((game) => game.id === openId) ?? classic?.find((game) => game.id === openId) ?? shelfGames?.find((game) => game.id === openId) ?? null);
  const shelved = useMemo(() => shelfGames ?? [], [shelfGames]);
  // Step 34: the open card's last phase, and the break shown on the way back from a run that reached game over.
  const lastPhase = useRef<CardPhase | null>(null);
  const shownGame = useRef<CatalogEntry | null>(null);
  const [adBreak, setAdBreak] = useState<CatalogEntry | null>(null);
  const followPhase = useCallback((status: CardStatus) => {
    lastPhase.current = status.phase;
  }, []);
  useEffect(() => {
    if (open) {
      shownGame.current = open;
      return;
    }
    const left = shownGame.current;
    const ended = lastPhase.current === 'over';
    shownGame.current = null;
    lastPhase.current = null;
    // The player went back (not a game hidden by a report, which closes the player itself).
    if (openId === null && left && ended && ads?.provider.ready() && ads.policy.interstitialDue()) setAdBreak(left);
  }, [open, openId, ads]);
  /** The break is over: the grid again, focus on the game's tile. */
  const endBreak = () => {
    const game = adBreak;
    setAdBreak(null);
    if (game) requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`li[data-game="${game.id}"] .tile`)?.focus({ preventScroll: true }));
  };
  const seen = useMemo(() => createSeenGames({ since: events.startedAt }), [events]);
  const impressed = useRef(new Set<string>());
  // Step 25: read by the impressions' observer without re-creating it.
  const ranking = useRef({ slots, more, onMore });
  ranking.current = { slots, more, onMore };

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // Step 32: the open game was reported from its card: it is hidden now, so the player closes.
  useEffect(() => {
    if (openId !== null && open === null) back();
  }, [openId, open, back]);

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
      const rank = ranking.current.slots?.get(entry.id);
      events.track('impression', { position, ...(rank ? { slot: rank.slot, score: impressionScore(rank.score) } : {}) }, context);
      // Step 25: a tile near the end of what was dealt is in view: the next tiles.
      if (ranking.current.more && position >= games.length - FEED_PAGE_AHEAD) ranking.current.onMore?.();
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

  return (
    <div className="grid-home" data-testid="grid-home" data-open={open || adBreak ? 'true' : undefined}>
      <section ref={scroller} className={open || adBreak ? 'grid grid--behind' : 'grid'} aria-labelledby={titleId} data-testid="grid" inert={open !== null || adBreak !== null}>
        <div className="grid__head">
          <h2 className="grid__title" id={titleId}>
            {GRID_TITLE}
          </h2>
          <p className="grid__line">{games.length === 1 ? 'One game.' : `${games.length} games.`} Tap one to play it.</p>
        </div>
        <DiscoverShelves games={shelved} classic={classic ?? null} reactions={reactions} onOpen={openTile} />
        {shelved.length || classic?.length ? (
          <h3 className="shelf__title grid__all" id={allId}>
            {ALL_GAMES_TITLE}
          </h3>
        ) : null}
        <ol className="grid__list" role="list" aria-label="Games">
          {games.map((entry, i) => (
            <li key={entry.id} className="grid__item" data-index={i} data-game={entry.id}>
              <GameTile entry={entry} href={tileHref(entry.id)} eager={i < 6} studio={entry.studio === true} onOpen={(game, tile) => openTile(game.id, tile)} />
            </li>
          ))}
        </ol>
      </section>
      {open ? (
        <GamePlayer
          entry={open}
          backLabel={BACK_TO_GRID}
          onBack={back}
          perf={perf}
          events={events}
          reactions={reactions}
          debug={debug}
          gamesOrigin={gamesOrigin}
          paused={paused}
          challenge={challenge?.game === open.id ? challenge : undefined}
          ads={ads}
          onStatus={followPhase}
        />
      ) : null}
      {adBreak && ads ? (
        // Step 34: the break on the way back to the grid, in the player's place.
        <section className="grid-player grid-ad" data-testid="grid-ad" aria-label={adBreak.title}>
          <AdCard ads={ads} active events={events} game={adBreak} onDone={endBreak} />
        </section>
      ) : null}
    </div>
  );
}
