import { Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import type { StudioCatalog } from '../catalog/studioGames';
import { appEvents, saveDataOn } from '../events/app';
import type { Tracker } from '../events/track';
import { SearchIcon } from '../feed/icons';
import { applyPlan, type FeedPlan } from '../feed/session';
import { utcToday } from '../feed/trial';
import { momentReportTarget } from '@sap/shared/moments';
import { appReports, creatorReportTarget, type ReportsStore } from '../moderation/reports';
import { useReports, useVisibleGames } from '../moderation/useReports';
import { useOpenGame } from '../grid/openGame';
import { appReducesMotion, systemReducesMotion } from '../settings/motion';
import { appSettings } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';
import { CreatorContext, useFollows, type CreatorActions } from '../social/CreatorLine';
import { appReactions, type ReactionsStore } from '../social/reactions';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import { CirclesRow, RisingCard, WeekPlayerCard } from './HomeCards';
import { circlesOf, leftoverPosts, localHomeOrder, postKey, postsOf, type Circle, type PostItem } from './homeOrder';
import { HomePost } from './HomePost';
import { MomentPost } from './MomentPost';
import { HomeSearch, SEARCH_COPY } from './HomeSearch';
import { HOME_PAGE_SIZE, appHome, type HomeSource, type RisingCreator, type WeekPlayer } from './homeSource';
import { circleSeen, markCircleSeen } from './homeStore';
import { MediaWatchContext, useMediaWatch } from './PostMedia';

/**
 * Home (part 4a, 2026-12-09; the owner: "We remove the grid on the Discover panel and add a search bar and new games that the
 * people we follow make, that are viral ... the goal is to have the same home page as Instagram, and that page becomes the
 * landing page"). The tab bar's first tab and where every player lands. From the top:
 *
 * - the search bar (`HomeSearch.tsx`, a screen of its own over Home: a history entry, the phone's back closes it);
 * - the circles (Instagram's stories): followed creators with a game newer than 7 days, a coral-to-cyan ring until opened on
 *   this device; a tap opens their newest game in the Feed. Nobody followed, or nothing new: Rising creators in their place;
 * - the posts, one per game, endless (`HomePost.tsx`), in the Home order: the server's (`home_feed`, a page of ten at a time
 *   as the end comes near), the catalog games it never named after its last page; without the server the device's own
 *   (`homeOrder.ts`). After the 4th post the Rising creators card (when the circles are the followed ones), after the 9th the
 *   Player of the week (when somebody holds a crown this week).
 *
 * The page shows no game live: a post is a picture, a muted clip while it is the post most on screen, or a title tile; a
 * tap opens the game in the full-screen Feed at that card (`onPlay`). A tap on Home's tab while on Home starts it over
 * (the app gives it a new key: the top, fresh pages). Games reported on this device, and a reported creator's, leave the
 * page at once. Home logs no impressions (the feed's hold rates stay the feed's); its likes, saves and shares are logged as
 * the card's are.
 */
export const HOME_COPY = {
  title: 'Home',
  search: SEARCH_COPY.field,
  finding: 'Finding the games',
  empty: 'No games yet.',
  failed: (message: string) => `The games could not be read: ${message}`,
  more: 'Show more',
  end: 'You are all caught up.',
} as const;

/** The history state key of the open search screen. */
export const HOME_SEARCH_STATE = 'sapHomeSearch';
/** The Rising creators card goes after this many posts, the Player of the week after this many. */
export const RISING_AFTER = 4;
export const WEEK_AFTER = 9;

export interface HomeProps {
  /** The games (the catalog the app loaded behind the welcome, or tests'); without them Home loads the catalog itself. */
  games?: CatalogEntry[];
  /** The session's order plan (the feed's): the device's own order and the leftovers follow it; its records the "New" rule. */
  order?: FeedPlan;
  /** A sheet is over the app: no clip plays. */
  paused?: boolean;
  events?: Tracker;
  reactions?: ReactionsStore;
  reports?: ReportsStore;
  /** The server's calls; the app's by default (`null`: none, the device's own order). */
  source?: HomeSource | null;
  /** Where a Studio game the server names but the catalog lacks is read; the app's by default. */
  studio?: StudioCatalog | null;
  /** Follow, the creator pages; the app's by default. */
  actions?: CreatorActions | null;
  /** Opens a game in the full-screen Feed. */
  onPlay: (entry: CatalogEntry) => void;
  /** The clock (tests). */
  now?: () => number;
  /**
   * The app's Home key: Home comes back as it was (the same posts, the same place) after a game in the Feed while the key
   * stays; a new key (Home's tab tapped on Home) starts over. Without it, Home always starts over.
   */
  keep?: string;
}

type Lookup = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

interface Paging {
  mode: 'server' | 'local';
  cursor: string | null;
  serverDone: boolean;
  busy: boolean;
  queue: PostItem[] | null;
  named: Set<string>;
  known: Map<string, CatalogEntry>;
}

/** What Home keeps while a post's game plays in the Feed (`keep`): the posts, where the pages stand, the people, the scroll. */
interface Kept {
  key: string;
  /** The games Home read (the app hands none to a returning player: each screen reads the catalog itself). */
  games: CatalogEntry[] | null;
  items: PostItem[];
  paging: Paging;
  more: boolean;
  rising: RisingCreator[];
  weekPlayer: WeekPlayer | null;
  scroll: number;
}
let kept: Kept | null = null;

/** Tests only: forget what Home kept. */
export function forgetKeptHome(): void {
  kept = null;
}

export function Home({ games, order, paused = false, events: eventsProp, reactions: reactionsProp, reports: reportsProp, source: sourceProp, studio: studioProp, actions: actionsProp, onPlay, now: clock = Date.now, keep }: HomeProps) {
  const [restored] = useState<Kept | null>(() => (keep !== undefined && kept?.key === keep && kept.items.length > 0 ? kept : null));
  const events = eventsProp ?? appEvents();
  const reactions = reactionsProp ?? appReactions();
  const reports = reportsProp ?? appReports();
  const fromApp = useContext(CreatorContext);
  const actions = actionsProp === undefined ? fromApp : actionsProp;
  const follows = useFollows(actions?.follows);
  const [source] = useState<HomeSource | null>(() => (sourceProp === undefined ? appHome() : sourceProp));
  const [studio] = useState<StudioCatalog | null>(() => (studioProp === undefined ? appStudioCatalog() : studioProp));
  const [now] = useState(clock);
  const today = utcToday(now);
  const settingsStore = useContext(SettingsContext) ?? appSettings();
  const settings = useSettings(settingsStore);
  const reducedMotion = settings.reduceMotion || systemReducesMotion() || appReducesMotion();
  useReports(reports);
  const hidden = reports.hiddenIds();

  // The catalog.
  const [lookup, setLookup] = useState<Lookup>(() => (games ? { status: 'found', games } : restored?.games ? { status: 'found', games: restored.games } : { status: 'loading' }));
  useEffect(() => {
    if (games) {
      setLookup({ status: 'found', games });
      return;
    }
    if (restored?.games) return;
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => setLookup({ status: 'found', games: index.games }))
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, [games, restored]);
  const listed = lookup.status === 'found' ? lookup.games : null;
  const visible = useVisibleGames(listed, reports);
  // The session's order (the feed's plan), for the device's own order and the leftovers.
  const ordered = useMemo(() => (visible ? (order ? applyPlan(visible, order) : visible.slice()) : null), [visible, order]);

  // The posts, a page at a time.
  const [items, setItems] = useState<PostItem[]>(() => restored?.items ?? []);
  const [phase, setPhase] = useState<'waiting' | 'ready'>(() => (restored ? 'ready' : 'waiting'));
  const [more, setMore] = useState(() => restored?.more ?? true);
  const paging = useRef<Paging>(
    restored ? { ...restored.paging, busy: false } : { mode: source ? 'server' : 'local', cursor: null, serverDone: false, busy: false, queue: null, named: new Set(), known: new Map() },
  );
  const orderedRef = useRef(ordered);
  orderedRef.current = ordered;
  const followedAtStart = useRef<ReadonlySet<string> | null>(null);
  const started = useRef(restored !== null);

  const loadMore = useCallback(async () => {
    const all = orderedRef.current;
    const state = paging.current;
    if (!all || state.busy) return;
    state.busy = true;
    try {
      if (state.known.size === 0) for (const entry of listed ?? all) state.known.set(entry.id, entry);
      let next: PostItem[] = [];
      // A page whose games the app cannot show brings nothing: the next one is asked at once (a few at most).
      for (let tries = 0; next.length === 0 && tries < 5; tries += 1) {
        if (state.mode === 'server' && !state.serverDone && source) {
          const page = await source.page(state.cursor, HOME_PAGE_SIZE);
          if (!page) {
            // No server answer: the device's own order from here (the posts already shown stay).
            state.mode = 'local';
          } else {
            const missing = page.posts.map((post) => post.game).filter((id) => !state.known.has(id));
            if (missing.length && studio) for (const entry of await studio.byIds(missing)) state.known.set(entry.id, entry);
            // Part 6: a moment names no game (its game still gets its own post, or the leftovers' turn).
            for (const post of page.posts) if (!post.moment) state.named.add(post.game);
            next = postsOf(page.posts, state.known);
            state.cursor = page.cursor;
            state.serverDone = page.done;
            continue;
          }
        }
        if (!state.queue) {
          // After the server's last page: the catalog games it never named (the house games' merge rule); without the
          // server from the start: the device's own order.
          if (state.named.size === 0) {
            const followed = followedAtStart.current ?? new Set(actions?.follows.list() ?? []);
            state.queue = localHomeOrder(all, { followed, stats: order?.stats, today });
          } else state.queue = leftoverPosts(all, state.named);
        }
        next = state.queue.splice(0, HOME_PAGE_SIZE);
        for (const item of next) state.named.add(item.entry.id);
        if (state.queue.length === 0) break;
      }
      const done = state.queue !== null && state.queue.length === 0;
      setItems((now) => {
        const have = new Set(now.map(postKey));
        return [...now, ...next.filter((item) => !have.has(postKey(item)))];
      });
      setMore(!done);
      setPhase('ready');
    } finally {
      state.busy = false;
    }
  }, [listed, source, studio, actions, order?.stats, today]);

  // The first page, once the games are in.
  useEffect(() => {
    if (!ordered || started.current) return;
    started.current = true;
    followedAtStart.current = new Set(actions?.follows.list() ?? []);
    void loadMore();
  }, [ordered, loadMore, actions]);

  // A page asked for while the last one is on its way (or one that brought nothing new) asks again.
  const [moreTick, setMoreTick] = useState(0);
  const askMore = useCallback(() => setMoreTick((n) => n + 1), []);
  useEffect(() => {
    if (moreTick > 0 && more && phase === 'ready') void loadMore();
  }, [moreTick, more, phase, loadMore]);

  // Rising creators and the Player of the week, once.
  const [rising, setRising] = useState<RisingCreator[]>(() => restored?.rising ?? []);
  const [weekPlayer, setWeekPlayer] = useState<WeekPlayer | null>(() => restored?.weekPlayer ?? null);
  useEffect(() => {
    if (!source || restored) return;
    let live = true;
    void source.rising().then((list) => live && setRising(list ?? []));
    void source.playerOfWeek().then((player) => live && setWeekPlayer(player));
    return () => {
      live = false;
    };
  }, [source, restored]);

  // Kept for the way back from the Feed (`keep`), and the place it was at put back.
  const scrollAt = useRef(restored?.scroll ?? 0);
  const keptNow = useRef({ games: listed, items, more, rising, weekPlayer });
  keptNow.current = { games: listed, items, more, rising, weekPlayer };
  useEffect(() => {
    if (keep === undefined) return;
    return () => {
      // Only a Home that has its posts is kept (one that left before its first page starts over). The pages' state is
      // copied as it stands: a page still on its way is asked again on the way back (its answer lands on the old copy).
      const state = paging.current;
      kept =
        keptNow.current.items.length > 0
          ? { key: keep, ...keptNow.current, paging: { ...state, busy: false, named: new Set(state.named), known: new Map(state.known), queue: state.queue ? state.queue.slice() : null }, scroll: scrollAt.current }
          : null;
    };
  }, [keep]);

  // The search screen: a history entry over Home (the phone's back closes it; focus returns to the bar).
  const search = useOpenGame(HOME_SEARCH_STATE, '[data-testid="home-search-field"]');
  const searching = search.openId !== null;

  // What is shown: the reported games (and a reported creator's) out at once.
  const shownItems = useMemo(
    () =>
      items.filter(
        ({ entry, post }) =>
          !hidden.has(entry.id) &&
          !hidden.has(creatorReportTarget(entry.creatorHandle ?? post.creator?.handle ?? '')) &&
          !(post.creator && hidden.has(creatorReportTarget(post.creator.handle))) &&
          // Part 6: a reported moment, and a reported player's moments, out at once too.
          !(post.moment && (hidden.has(momentReportTarget(post.moment.id)) || hidden.has(creatorReportTarget(post.moment.player.handle)))),
      ),
    [items, hidden],
  );
  // The games' posts alone (the circles, Trending and the search's picks are about games).
  const gameItems = useMemo(() => shownItems.filter((item) => !item.post.moment), [shownItems]);

  // The circles.
  const [seenTick, setSeenTick] = useState(0);
  const seen = useCallback((circle: Circle) => circleSeen(circle.person.handle, circle.entry.id), []);
  const circles = useMemo(
    () => circlesOf(gameItems, ordered ?? [], { followed: new Set(follows?.list() ?? []), today, now, seen: (handle, game) => circleSeen(handle, game) }),
    // The follows' version and the seen marks change what the row shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameItems, ordered, follows?.version(), today, now, seenTick],
  );
  const openCircle = (circle: Circle) => {
    markCircleSeen(circle.person.handle, circle.entry.id);
    setSeenTick((n) => n + 1);
    onPlay(circle.entry);
  };

  // Clips: one at a time, the post most on screen, never under reduced motion, a data saver, a sheet or the search.
  const motion = !paused && !searching && !reducedMotion && !settings.saveData && !saveDataOn();
  const watch = useMediaWatch(motion);

  // Endless: the next page when the end comes near.
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const hasObserver = typeof IntersectionObserver === 'function';
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasObserver || !more || phase !== 'ready') return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && askMore(), { root: scroller.current, rootMargin: '0px 0px 900px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasObserver, more, phase, askMore, shownItems.length]);

  useLayoutEffect(() => {
    if (restored && scroller.current) scroller.current.scrollTop = restored.scroll;
  }, [restored]);

  const searchButton = useRef<HTMLButtonElement>(null);
  const trending = useMemo(() => gameItems.filter((item) => item.post.why === 'hot').map((item) => item.entry), [gameItems]);
  const toTry = useMemo(() => gameItems.slice(0, 8).map((item) => item.entry), [gameItems]);

  let body;
  if (lookup.status === 'failed') {
    body = (
      <p className="feed__note" role="alert">
        {HOME_COPY.failed(lookup.message)}
      </p>
    );
  } else if (lookup.status === 'loading' || phase === 'waiting') {
    body = <p className="feed__note">{HOME_COPY.finding}</p>;
  } else if (shownItems.length === 0 && !more) {
    body = <p className="feed__note">{HOME_COPY.empty}</p>;
  } else {
    const showRisingCard = circles.length > 0 && rising.length > 0;
    body = (
      <>
        <div className="home__posts" data-testid="home-posts">
          {shownItems.map((item, i) => (
            <Fragment key={postKey(item)}>
              {item.post.moment ? (
                <MomentPost moment={item.post.moment} entry={item.entry} now={now} onPlay={onPlay} actions={actions} />
              ) : (
                <HomePost item={item} now={now} today={today} stats={order?.stats} reactions={reactions} events={events} onPlay={onPlay} reducedMotion={reducedMotion} actions={actions} />
              )}
              {i === RISING_AFTER - 1 && showRisingCard ? <RisingCard rising={rising} actions={actions} /> : null}
              {i === WEEK_AFTER - 1 && weekPlayer ? <WeekPlayerCard player={weekPlayer} actions={actions} /> : null}
            </Fragment>
          ))}
        </div>
        <div ref={sentinel} className="home__sentinel" aria-hidden="true" />
        {more && !hasObserver ? (
          <button type="button" className="btn btn--ghost home__more" onClick={askMore} data-testid="home-more">
            {HOME_COPY.more}
          </button>
        ) : null}
        {!more && shownItems.length > 0 ? <p className="home__end">{HOME_COPY.end}</p> : null}
      </>
    );
  }

  return (
    <div className="home" data-testid="home">
      <div ref={scroller} className={searching ? 'home__scroll home__scroll--behind' : 'home__scroll'} inert={searching} data-testid="home-scroll" onScroll={(event) => (scrollAt.current = event.currentTarget.scrollTop)}>
        <div className="home__column">
          <h2 className="visually-hidden">{HOME_COPY.title}</h2>
          <button ref={searchButton} type="button" className="home__search" onClick={() => search.open('search', searchButton.current)} data-testid="home-search-open">
            <SearchIcon width={18} height={18} />
            <span>{HOME_COPY.search}</span>
          </button>
          {lookup.status === 'found' && phase === 'ready' ? <CirclesRow circles={circles} rising={rising} seen={seen} onOpen={openCircle} actions={actions} /> : null}
          <MediaWatchContext.Provider value={watch}>{body}</MediaWatchContext.Provider>
        </div>
      </div>
      {searching ? (
        <div className="home__over">
          <HomeSearch games={ordered ?? []} trending={trending} toTry={toTry} source={source} actions={actions} onPlay={onPlay} onBack={search.back} />
        </div>
      ) : null}
    </div>
  );
}
