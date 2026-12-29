import { t } from '@sap/shared/i18n';
import { Fragment, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { CatalogFailed } from '../catalog/CatalogFailed';
import type { StudioCatalog } from '../catalog/studioGames';
import { appEvents, saveDataOn } from '../events/app';
import type { Tracker } from '../events/track';
import { NON_PERSONALIZED, houseNews } from '../feed/order';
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
import { circlesOf, leftoverPosts, localHomeOrder, newsPost, postKey, postsOf, type Circle, type PostItem } from './homeOrder';
import { HomePost } from './HomePost';
import { MomentPost } from './MomentPost';
import { HomeSearch } from './HomeSearch';
import { CrownsScreen, CrownsShelf, DayCard, HomeHead, OVER_START, SHELF_COPY, TrendingScreen, TrendingShelf, type HomeOver } from './HomeShelves';
import { HOME_PAGE_SIZE, appHome, type HomeShelves as ShelvesAnswer, type HomeSource, type RisingCreator, type WeekPlayer } from './homeSource';
import { circleSeen, markCircleSeen } from './homeStore';
import { useTeaserCircles } from '../teasers/TeaserCircles';
import { MediaWatchContext, useMediaWatch } from './PostMedia';
import { crownCards, localShelves, shelfGameIds, shelvesFrom, visibleShelves, type ShelvesView } from './shelves';

/**
 * Home (part 4a, 2026-12-09; the owner: "We remove the grid on the Discover panel and add a search bar and new games that the
 * people we follow make, that are viral ... the goal is to have the same home page as Instagram, and that page becomes the
 * landing page"). The tab bar's first tab and where every player lands. From the top:
 *
 * - Home B (2026-12-10, the owner's pick "B with Teasers"): the header's two round buttons at the right of the wordmark row,
 *   Search (`HomeSearch.tsx`, unchanged) and a crown (This week's crowns), each a screen of its own over Home (a history
 *   entry, the phone's back closes it; `HomeShelves.tsx`). The search bar went: search is the icon;
 * - the circles (Instagram's stories): followed creators with a game newer than 7 days, a coral-to-cyan ring until opened on
 *   this device; a tap opens their newest game in the Feed. Nobody followed, or nothing new: Rising creators in their place;
 * - Home B's shelves (`HomeShelves.tsx`, `shelves.ts`, the server's `home_shelves`; without it the device's own from the
 *   catalog): Crowns up for grabs (big cards side by side; every one behind the crown), the game of the day, Trending this
 *   week (and its See all), then the Player of the week (when somebody holds a crown this week);
 * - the posts, one per game, endless (`HomePost.tsx`), in the Home order: the server's (`home_feed`, a page of ten at a time
 *   as the end comes near), the catalog games it never named after its last page; without the server the device's own
 *   (`homeOrder.ts`); under "From people you follow" while they are followed creators' (`why` followed), then "More for
 *   you". After the 4th post the Rising creators card (when the circles are the followed ones).
 *
 * The page shows no game live: a post is a picture, a muted clip while it is the post most on screen, or a title tile; a
 * tap opens the game in the full-screen Feed at that card (`onPlay`). A tap on Home's tab while on Home starts it over
 * (the app gives it a new key: the top, fresh pages). Games reported on this device, and a reported creator's, leave the
 * page at once. Home logs no impressions (the feed's hold rates stay the feed's); its likes, saves and shares are logged as
 * the card's are.
 */
export const HOME_COPY = {
  title: t('Home'),
  search: SHELF_COPY.search,
  finding: t('Finding the games'),
  empty: t('No games yet.'),
  more: t('Show more'),
  end: t('You are all caught up.'),
  news: t('New from Swipe And Play'),
  following: t('From people you follow'),
  forYou: t('More for you'),
} as const;

/** How long the server's first page and the shelves may be waited for (2026-12-28), as the Feed does (`RANKED_WAIT_MS`). */
export const HOME_WAIT_MS = 2500;
/** What `asked` answers, or null when it does not in time: the device's own order and shelves show, as without a server. */
const inTime = <T,>(asked: Promise<T>): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([asked, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), HOME_WAIT_MS)))]).finally(() => clearTimeout(timer));
};

/** The history state key of the screen open over Home (`HomeOver`: the search, This week's crowns, Trending's See all). */
export const HOME_SEARCH_STATE = 'sapHomeSearch';
/** The Rising creators card goes after this many posts. */
export const RISING_AFTER = 4;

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
  /** Home B's shelves as the server answered them (null: no answer; the device's own then). */
  served: Served | null;
  scroll: number;
  /** How far the crowns' row was swiped. */
  crownsLeft: number;
}
/** The server's shelves, matched to the app's games: `view` null when it gave none (no call, a failure). */
type Served = { view: ShelvesView | null };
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
  const newsId = useId();
  const settingsStore = useContext(SettingsContext) ?? appSettings();
  const settings = useSettings(settingsStore);
  const reducedMotion = settings.reduceMotion || systemReducesMotion() || appReducesMotion();
  useReports(reports);
  // Part 2: the teasers' circles, first in the row.
  const teaserCircles = useTeaserCircles(reports);
  const hidden = reports.hiddenIds();

  // The catalog.
  const [tries, setTries] = useState(0);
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
  }, [games, restored, tries]);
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
          // Only the first page holds the screen back; a session that must be renewed on a bad line took half a minute.
          const asked = source.page(state.cursor, HOME_PAGE_SIZE);
          const page = await (state.cursor === null ? inTime(asked) : asked);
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

  // Home B's shelves, once: the server's (its games matched to the app's: a Studio game the catalog lacks is read), else
  // (no call, a failure, an answer that does not read) the device's own from the catalog. Nothing shows while it is asked.
  const [served, setServed] = useState<Served | null>(() => restored?.served ?? (source?.shelves ? null : { view: null }));
  const askedShelves = useRef(served !== null);
  useEffect(() => {
    if (askedShelves.current || !listed) return;
    askedShelves.current = true;
    const from = source;
    const known = listed;
    void (async () => {
      let answer: ShelvesAnswer | null = null;
      try {
        answer = from?.shelves ? await inTime(from.shelves()) : null;
      } catch {
        answer = null;
      }
      if (!answer) {
        setServed({ view: null });
        return;
      }
      const byId = new Map(known.map((entry) => [entry.id, entry] as const));
      const missing = shelfGameIds(answer).filter((id) => !byId.has(id));
      if (missing.length && studio) {
        try {
          for (const entry of await studio.byIds(missing)) byId.set(entry.id, entry);
        } catch {
          // The Studio games stay out; the rest of the shelves show.
        }
      }
      setServed({ view: shelvesFrom(answer, byId) });
    })();
  }, [listed, source, studio]);

  // Kept for the way back from the Feed (`keep`), and the place it was at put back.
  const scrollAt = useRef(restored?.scroll ?? 0);
  const crownsAt = useRef(restored?.crownsLeft ?? 0);
  const keptNow = useRef({ games: listed, items, more, rising, weekPlayer, served });
  keptNow.current = { games: listed, items, more, rising, weekPlayer, served };
  useEffect(() => {
    if (keep === undefined) return;
    return () => {
      // Only a Home that has its posts is kept (one that left before its first page starts over). The pages' state is
      // copied as it stands: a page still on its way is asked again on the way back (its answer lands on the old copy).
      const state = paging.current;
      kept =
        keptNow.current.items.length > 0
          ? { key: keep, ...keptNow.current, paging: { ...state, busy: false, named: new Set(state.named), known: new Map(state.known), queue: state.queue ? state.queue.slice() : null }, scroll: scrollAt.current, crownsLeft: crownsAt.current }
          : null;
    };
  }, [keep]);

  // The screen over Home (the search, This week's crowns, Trending's See all): a history entry (the phone's back closes
  // it; focus returns to the button that opened it).
  const over = useOpenGame(HOME_SEARCH_STATE, OVER_START);
  const overId: HomeOver | null = over.openId === null ? null : over.openId === 'crowns' || over.openId === 'trending' ? over.openId : 'search';
  const searching = overId !== null;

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
  // 2026-12-22 (the owner: a new game by Swipe And Play is shown to everyone): the house account's new games this player has
  // not met lead Home, over everything, for the session; their ordinary posts leave the list below. The feed's own rule and
  // the session's own memory (`feed/order.ts` `houseNews`), so both screens agree and Back from the game finds it in place.
  const news = useMemo(
    () => (visible && order ? houseNews(visible.filter((entry) => !hidden.has(entry.id)), order.day ?? today, order.mode === NON_PERSONALIZED ? [] : order.seen) : []),
    [visible, order, today, hidden],
  );
  const newsItems = useMemo<PostItem[]>(() => {
    const known = new Map(shownItems.filter((item) => !item.post.moment).map((item) => [item.entry.id, item] as const));
    return news.map((entry) => known.get(entry.id) ?? newsPost(entry));
  }, [news, shownItems]);
  const listItems = useMemo(() => {
    const ahead = new Set(news.map((entry) => entry.id));
    return ahead.size ? shownItems.filter((item) => item.post.moment || !ahead.has(item.entry.id)) : shownItems;
  }, [news, shownItems]);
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
  // The shelves on show: the server's, else the device's; a game (or creator) reported on this device out at once.
  const shelves = useMemo(() => {
    if (!served || !ordered) return null;
    const view = served.view ?? localShelves(ordered, today);
    return visibleShelves(view, (entry) => hidden.has(entry.id) || (entry.creatorHandle !== undefined && hidden.has(creatorReportTarget(entry.creatorHandle))));
  }, [served, ordered, today, hidden]);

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

  const trending = useMemo(() => gameItems.filter((item) => item.post.why === 'hot').map((item) => item.entry), [gameItems]);
  const toTry = useMemo(() => gameItems.slice(0, 8).map((item) => item.entry), [gameItems]);

  let body;
  if (lookup.status === 'failed') {
    body = (
      <CatalogFailed
        message={lookup.message}
        onAgain={() => {
          setLookup({ status: 'loading' });
          setTries((n) => n + 1);
        }}
      />
    );
  } else if (lookup.status === 'loading' || phase === 'waiting') {
    body = <p className="feed__note">{HOME_COPY.finding}</p>;
  } else if (shownItems.length === 0 && newsItems.length === 0 && !more) {
    body = <p className="feed__note">{HOME_COPY.empty}</p>;
  } else {
    const showRisingCard = circles.length > 0 && rising.length > 0;
    // The posts' headings: "From people you follow" over the first run of followed creators' posts, "More for you" where
    // the others start (at the top when none is followed).
    const followedRun = listItems.findIndex((item) => item.post.why !== 'followed');
    const forYouAt = followedRun < 0 ? -1 : followedRun;
    body = (
      <>
        {newsItems.length ? (
          <section className="home__posts home__news" aria-labelledby={newsId} data-testid="home-news">
            <h2 className="home__head home__head--posts" id={newsId}>
              {HOME_COPY.news}
            </h2>
            {newsItems.map((item) => (
              <HomePost key={postKey(item)} item={item} now={now} today={today} stats={order?.stats} reactions={reactions} events={events} onPlay={onPlay} reducedMotion={reducedMotion} actions={actions} />
            ))}
          </section>
        ) : null}
        {shelves ? <CrownsShelf cards={crownCards(shelves)} total={shelves.crowns.length} startAt={restored?.crownsLeft} onMove={(left) => (crownsAt.current = left)} onPlay={onPlay} onSeeAll={(button) => over.open('crowns', button)} /> : null}
        {shelves?.day ? <DayCard day={shelves.day} onPlay={onPlay} /> : null}
        {shelves ? <TrendingShelf trending={shelves.trending} onPlay={onPlay} onSeeAll={(button) => over.open('trending', button)} /> : null}
        {weekPlayer ? <WeekPlayerCard player={weekPlayer} actions={actions} /> : null}
        <div className="home__posts" data-testid="home-posts">
          {listItems.map((item, i) => (
            <Fragment key={postKey(item)}>
              {i === 0 && item.post.why === 'followed' ? (
                <h2 className="home__head home__head--posts" data-testid="posts-following">
                  {HOME_COPY.following}
                </h2>
              ) : null}
              {i === forYouAt ? (
                <h2 className="home__head home__head--posts" data-testid="posts-for-you">
                  {HOME_COPY.forYou}
                </h2>
              ) : null}
              {item.post.moment ? (
                <MomentPost moment={item.post.moment} entry={item.entry} now={now} onPlay={onPlay} actions={actions} />
              ) : (
                <HomePost item={item} now={now} today={today} stats={order?.stats} reactions={reactions} events={events} onPlay={onPlay} reducedMotion={reducedMotion} actions={actions} />
              )}
              {i === RISING_AFTER - 1 && showRisingCard ? <RisingCard rising={rising} actions={actions} /> : null}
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
          <HomeHead over={searching} onSearch={(button) => over.open('search', button)} onCrowns={(button) => over.open('crowns', button)} />
          {lookup.status === 'found' && phase === 'ready' ? <CirclesRow circles={circles} rising={rising} seen={seen} onOpen={openCircle} actions={actions} teasers={teaserCircles} /> : null}
          <MediaWatchContext.Provider value={watch}>{body}</MediaWatchContext.Provider>
        </div>
      </div>
      {overId ? (
        <div className="home__over">
          {overId === 'crowns' ? (
            <CrownsScreen crowns={shelves?.crowns ?? []} onPlay={onPlay} onBack={over.back} />
          ) : overId === 'trending' ? (
            <TrendingScreen trending={shelves?.trending ?? []} onPlay={onPlay} onBack={over.back} />
          ) : (
            <HomeSearch games={ordered ?? []} trending={trending} toTry={toTry} source={source} actions={actions} onPlay={onPlay} onBack={over.back} />
          )}
        </div>
      ) : null}
    </div>
  );
}
