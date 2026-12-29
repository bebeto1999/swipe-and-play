import { t } from '@sap/shared/i18n';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Challenge, EventDataMap } from '@sap/shared';
import { AdCard } from '../ads/AdCard';
import { useAds, type Ads } from '../ads/ads';
import { AD_LABEL } from '../ads/placeholder';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { CatalogFailed } from '../catalog/CatalogFailed';
import { appEvents } from '../events/app';
import type { Tracker } from '../events/track';
import { createVisitSignals } from '../events/visits';
import { appReports, type ReportsStore } from '../moderation/reports';
import { useVisibleGames } from '../moderation/useReports';
import { exposePerf, perf as appPerf, type Perf } from '../perf/perf';
import { SKIPPED_ANSWER, trackTaste, type TasteAnswer } from '../taste/answer';
import { MoodCard, TASTE_TITLE } from '../taste/MoodCard';
import { GameCard, type CardStatus } from './GameCard';
import { gamePrefetcher, prefetchEntry, type Prefetcher } from './prefetch';
import { FEED_PAGE_AHEAD, appFeedNext, type FeedNext, type RankedCard } from './ranked';
import { inTrial, utcToday } from './trial';
import { playersPicks, type CardMark } from './picks';
import { GAME_PARAM, trackFeedOrder, type FeedPlan } from './session';
import { createSettleTracker, type SettleTracker } from './settle';
import { useArrangedGames } from './useRanked';

/**
 * Feed: the home screen, a vertical snap scroller of GameCards over the catalog (TikTok's one card
 * per screen; the order is the session's logged shuffle when the app hands over its plan, step 17:
 * `order.ts`, `session.ts`; without a plan, the games in the order given). The
 * scroll is the browser's own in every state: touch, wheel, trackpad and the scrollbar move the
 * stage with `scroll-snap-type: y mandatory`, and nothing here listens to touch or calls
 * `preventDefault`, so the input rule (a vertical swipe is the feed's, even over a game) holds by
 * construction. The feed adds what the browser cannot know:
 * - the active card: the item the scroller has settled on (`scrollend`, or a short settle timer
 *   where `scrollend` is missing), the only card whose game runs, so one game runs at a time;
 * - the next card warm (step 11): its GameHost mounted held (loaded and ready, never ticking) so the
 *   swipe lands on a game that starts at once; the game JSON and assets of the cards on either side
 *   prefetched into the HTTP cache (`prefetch.ts`); load times in `perf.ts` (`window.__sapPerf`). Its frame
 *   starts only once the active card's own game has come (2026-12-28: a Unity game is about 6 MB, and two
 *   shared a slow line while the player waited for the one they tapped); a frame that is there stays;
 * - a window of cards in the DOM around it (`FEED_WINDOW`, about ten), the rest as blank items of
 *   the same height so the scroll length stays honest;
 * - keyboard paging (ArrowDown / PageDown / j, ArrowUp / PageUp / k, Home, End), a polite live
 *   region naming the active card, `inert` on the other items so Tab stays on the card in view;
 * - the active game's id in the URL (`?g=<id>`, replaceState): a reload returns to it and a link
 *   opens a game; a closing card after the last game (the ranked, endless feed comes with step 25);
 * - a deliberate exit during play (step 13): while the active card's game is in play the snap is
 *   off (`data-play`), so a drag shows the next card as a peek and the game holds still (the card's
 *   `paused`); where the scroller comes to rest decides: short of `PLAY_EXIT_FRACTION` of a screen
 *   the feed glides back to the playing card and the game resumes, past it the feed glides on to
 *   the next card and commits there (the card that left keeps its game paused for its grace). In
 *   handle mode (`data-lock`, a game played with drags in any direction) the scroller is locked while
 *   the game plays: the card's Skip button (a tap pages on, as a swipe would), Escape and the keys are
 *   the way out. One swipe moves one
 *   card at most (the owner's report, 2026-12-09: with the snap off, a hard fling ran past several
 *   cards and the feed then glided back to the one after the game): during play the scroller ends at
 *   the next card (feed.css takes the items after it out of the flow, so a fling stops there), and a
 *   fling that runs past the previous card is put back on it, its momentum dropped (`fenceTop`). In
 *   preview the snap's `scroll-snap-stop: always` does the same.
 * - the landing rule (step 14): the swipe (or a key) lands on the next card, the skip; Escape and
 *   the handle stop the game in place (the card's Paused sticker: Resume, Play again, Next) and
 *   Next or a second Escape page on through `onNext`, as Next on the result does. The settle itself
 *   is decided by `settle.ts`: `scrollend` where the browser has it, else a quiet spell after the
 *   last scroll event that waits for every known finger to lift (the feed's own touches, and the
 *   touches each game frame reports over the bridge), capped by `FEED_REST_MAX_MS`.
 * - the card visits as events (step 16, `events/visits.ts`): `impression` when a card settles (with
 *   its position and whether it was warm), `skip` when it is left without Play (`under1s`), `return`
 *   when its game was seen in an earlier session; the cards' own signals come from their perf ring.
 * - the order (step 17): with the app's plan (`order`), the catalog in the session's order and one
 *   `feed-order` event per app open before the first impression; `impression.position` is then the
 *   card's place in that order. Step 25 (`ranked.ts`, `useRanked.ts`): with Supabase the order is the
 *   server's ranked deal, ten cards at a time (the next ten asked for `FEED_PAGE_AHEAD` cards before the
 *   end, appended below the card in view without moving it), each impression with its slot and score;
 *   offline or on any failure the device's own order, unchanged. While a page is on its way the closing
 *   card reads `MORE_TITLE` instead of `END_TITLE`.
 * - the interstitial (step 34, `ads/`): when a card's run reaches game over and the app's frequency
 *   policy says a break is due (never in the first games, at most one every few games and minutes), an
 *   ad card is put in the flow right after it, out of sight below; Next or a swipe on from the result
 *   lands on it (a natural break), Play again or a move elsewhere takes it away unseen. A card left
 *   without play, a swipe mid-run, the first games of a session: never a break. While the ad counts down
 *   the scroller is locked (`data-lock`); once it can be skipped a swipe on moves on exactly as the skip
 *   does, and the card that was next takes its place (warm). Positions and impressions count games only.
 * - the mood card (v1.1 step 5, `taste/MoodCard.tsx`): for a player who has not answered, the app asks
 *   for the mood question as an item of the scroller after `MOOD_CARD_AFTER` games (the 4th card; at the
 *   top for `?taste=1`). No game: no impression, no position. Deal me these hands the answer to the app,
 *   which re-deals the games after the card; the card goes and the first re-dealt game takes its place.
 *   A swipe past it (either way, unanswered) is the skip: `taste {skipped}` once, and the card goes.
 */
/** The live region's words while the break is on screen. */
export const AD_ANNOUNCEMENT = t('Ad break');
/** Step 34, the design lint's seeds (dev and lint builds): a break before the first card, or a card on its result with a Continue offer. */
export interface FeedSeed {
  /** The feed opens on a placeholder break before the first card. */
  adBreak?: boolean;
  /** The card the feed opens on starts on its result sticker (`SEED_OVERS`: `seed` offers Continue). */
  over?: SeedOverKind | false;
}
/** The seeded result: a run that scored and ended. */
export const SEED_OVER = { score: 42, seconds: 18.5 } as const;
/**
 * The seeded results (`?continue=<kind>`, dev and lint builds): `seed` the design lint's (step 34, offering Continue); since the
 * canvas parity step the result sticker's drawn states (A2): `record`, the record stands (38 in 32 s, a new best over the
 * player's 30, the leaderboard's top 10 at 980: with `&record=seed`), and `beaten`, the record falls (1,340 in 58 s over
 * @sam's 1,300: with `&record=beaten`, an account whose claim is kept).
 */
export type SeedOverKind = 'seed' | 'record' | 'beaten';
export interface SeedOver {
  score: number;
  seconds: number;
  /** The player's best before this run (the result's "New best"). */
  prevBest?: number;
  /** The leaderboard's rungs under the record (the result's "Next rung"). */
  ladder?: { top10?: number; top3?: number; record?: number };
  /** The game offers Continue (the lint's seed). */
  offerContinue?: boolean;
}
export const SEED_OVERS: Record<SeedOverKind, SeedOver> = {
  seed: { ...SEED_OVER, offerContinue: true },
  record: { score: 38, seconds: 32, prevBest: 30, ladder: { top10: 980, top3: 1200, record: 1300 } },
  beaten: { score: 1340, seconds: 58 },
};
export const isSeedOverKind = (value: string | null): value is SeedOverKind => value === 'seed' || value === 'record' || value === 'beaten';

/** Step 34: the break in the scroller, an item of its own after the game `after` (null: before the first). */
export interface AdBreakItem {
  id: string;
  adBreak: true;
  after: string | null;
}
/** v1.1 step 5: the mood card in the scroller, an item of its own after `at` games (0: before the first). */
export interface MoodCardItem {
  id: string;
  moodCard: true;
  at: number;
}
/** The mood card item's id (one at most in the scroller). */
export const MOOD_CARD_ID = 'mood-card';
export type FeedItem = CatalogEntry | AdBreakItem | MoodCardItem;
export const isAdBreakItem = (item: FeedItem | undefined): item is AdBreakItem => item !== undefined && 'adBreak' in item;
export const isMoodCardItem = (item: FeedItem | undefined): item is MoodCardItem => item !== undefined && 'moodCard' in item;
/** v1.1 step 5: a game's card (not the ad break, not the mood card): the items positions and impressions count. */
export const isGameItem = (item: FeedItem | undefined): item is CatalogEntry => item !== undefined && !isAdBreakItem(item) && !isMoodCardItem(item);
const gameOf = (item: FeedItem | undefined): CatalogEntry | null => (isGameItem(item) ? item : null);

/** v1.1 step 5: the games with the mood card after `at` of them (at the end when there are fewer; the same list without it). */
export function withMoodCard(games: CatalogEntry[], at: number | null): FeedItem[] {
  if (at === null) return games;
  const place = Math.max(0, Math.min(at, games.length));
  return [...games.slice(0, place), { id: MOOD_CARD_ID, moodCard: true, at }, ...games.slice(place)];
}

/**
 * v1.1 step 5: what the app asks of the feed for the mood card: where it goes, the answer kept (the card
 * opened again), and what an answer or a swipe past it does. The feed reads it when it mounts.
 */
export interface MoodCardSlot {
  /** Games dealt before the card: `MOOD_CARD_AFTER` for a new player, 0 for `?taste=1` (the card first). */
  at: number;
  /** The answer kept from before (the profile's "Change your moods"): its picks start pressed, and a swipe past keeps it (no skip). */
  initial?: TasteAnswer | null;
  /** Deal me these (logged by the card): the app keeps the answer and re-deals the games after the card. */
  onAnswer: (answer: TasteAnswer, at: number) => void;
  /** Left without an answer (a new player's skip is logged here first). */
  onSkip?: (at: number) => void;
}

/** The scroller's items: the games, with the break after its game (the same list when there is none, or its game is gone). */
export function withAdBreak(games: FeedItem[], slot: { id: string; after: string | null } | null): FeedItem[] {
  if (!slot) return games;
  const at = slot.after === null ? 0 : games.findIndex((game) => game.id === slot.after) + 1;
  if (at <= 0 && slot.after !== null) return games;
  return [...games.slice(0, at), { id: slot.id, adBreak: true, after: slot.after }, ...games.slice(at)];
}

/** A game item's place among the games (the break and the mood card take no place: impressions and positions count games). */
export function positionOf(items: readonly FeedItem[], index: number): number {
  let breaks = 0;
  for (let i = 0; i < index && i < items.length; i += 1) if (!isGameItem(items[i])) breaks += 1;
  return index - breaks;
}

/** The warm card for `index`: the next game item after it (past a break or the mood card), or -1. */
export function warmIndexOf(items: readonly FeedItem[], index: number): number {
  for (let i = index + 1; i < items.length; i += 1) if (isGameItem(items[i])) return i;
  return -1;
}
export const FEED_WINDOW = { before: 1, after: 8 } as const;
/**
 * During play, the scroller must rest at least this fraction of a screen past the playing card for
 * the swipe to leave it; short of that the feed glides back. Half a screen: the next card pulled
 * to the middle, a thumb's full swipe, never a twitch (in preview a flick of a quarter screen pages).
 */
export const PLAY_EXIT_FRACTION = 0.5;
/** During play, a scroll offset beyond this many pixels is a peek: the game holds still until the scroller settles. */
export const PEEK_PAUSE_PX = 8;
/**
 * How long the fence holds the scroller still at least (`data-fence`, no user scroll) once a fling during play ran
 * past a neighbour: long enough for the browser to drop the fling's momentum (Chrome stops a fling whose scroll is
 * not taken, Safari ends it with the scroll), short enough that the next swipe is never kept waiting. A finger still
 * on the glass keeps it (checked again every `FEED_FENCE_MS`, `FEED_REST_MAX_MS` at most).
 */
export const FEED_FENCE_MS = 150;
/** A scroll position this many pixels past a neighbour is rounding, not a fling that ran on. */
const FENCE_SLACK_PX = 1;
/** The query parameter that names the active game: `/?g=<id>` (defined beside the session's order, which reads it too). */
export { GAME_PARAM };
/** Without `scrollend`, the scroller counts as settled this long after its last scroll event. */
export const FEED_SETTLE_MS = 150;
/** Without `scrollend`, a finger that rests on the glass defers the settle this long at most (a lift the page never saw cannot stall the feed). */
export const FEED_REST_MAX_MS = 2000;
/**
 * With `scrollend`, the scroller counts as settled this long after its last scroll event all the same, should the end never be said
 * (2026-12-29: Safari has the event since 26.2, and a feed that waits for one that does not come is dead). A finger holds it back
 * longer than on the timer path: the browser's own word, which waits for the lift, is due after it.
 */
export const FEED_END_LOST_MS = 700;
export const FEED_END_REST_MAX_MS = 10_000;
/** How the feed learns that a scroll is over: `auto` picks `scrollend` where the browser has it, else the timer. */
export type SettleMode = 'auto' | 'scrollend' | 'timer';
/** Whether this window fires `scrollend` (Chrome, Firefox; not Safari as of this step). */
export const supportsScrollEnd = (win: Window = window): boolean => 'onscrollend' in win;
/**
 * After a key move or Next (the index changes at once, the scroll follows), a settle elsewhere
 * within this window is the previous animation ending, not the user: it is ignored, or it would
 * flip the active card back and re-snap the scroller mid-move. A finger cannot settle a snap this
 * fast after a key press.
 */
export const FEED_MOVE_GRACE_MS = 200;
export const END_TITLE = t('You’ve played them all');
/** Step 25: the closing card while the ranked feed is still dealing (the next cards are on their way). */
export const MORE_TITLE = t('Finding more games');

export interface FeedProps {
  /** `/?debug=1` (for the e2e proofs): exposes the perf log (`window.__sapPerf`) outside dev builds too. */
  debug?: boolean;
  /** Passed through to every GameCard (tests). */
  gamesOrigin?: string;
  /** The games to page through (tests, or the catalog the app loaded behind the welcome), in the catalog's order. Without it the feed loads `/catalog/index.json`. */
  games?: CatalogEntry[];
  /** The session's order plan (step 17, `session.ts` `planFeed`, made by the app once per app open): the games in its order, logged once as `feed-order`. Without it the games keep the order given and nothing is logged (tests). */
  order?: FeedPlan;
  /** Prefetches the neighbouring cards' game JSON and assets; the app's one by default (tests). */
  prefetcher?: Prefetcher;
  /** Where load times go; the app's ring by default (tests). */
  perf?: Perf;
  /** The settle path; `auto` by default (tests force one). */
  settle?: SettleMode;
  /** The app holds the active card's game still (step 15: the Sign in sheet is over the feed), as the peek does. */
  paused?: boolean;
  /** Where the visits are tracked (step 16); the app's pipeline by default (tests). */
  events?: Tracker;
  /** Step 31: a friend's challenge the app opened on: the card of its game shows the target (the link put that game first). */
  challenge?: Challenge;
  /**
   * Step 32: the games reported on this device leave the feed, after the order is dealt (the rest keep
   * their places); a report from the card in view hides it and the card after it takes its place. The
   * app's store by default.
   */
  reports?: ReportsStore;
  /** Step 34: the app's ads (provider and frequency policy); the context's by default, `null`: none. */
  ads?: Ads | null;
  /** Step 34: the design lint's seeds (dev and lint builds only; the app decides). */
  seed?: FeedSeed;
  /**
   * Step 25: where the ranked order comes from (`feed_next`); the app's (Supabase, when configured) by
   * default, `null`: the device's own order (tests pass a fake).
   */
  ranking?: FeedNext | null;
  /** v1.1 step 5: the mood card (`MoodCardSlot`); none without it. */
  moodCard?: MoodCardSlot;
}

type Lookup = { status: 'loading' } | { status: 'empty' } | { status: 'failed'; message: string } | { status: 'found'; games: CatalogEntry[] };

function found(games: CatalogEntry[]): Lookup {
  return games.length ? { status: 'found', games } : { status: 'empty' };
}

export function Feed({ debug = false, gamesOrigin, games, order, prefetcher, perf, settle, paused, events, challenge, reports, ads, seed, ranking, moodCard }: FeedProps) {
  const [lookup, setLookup] = useState<Lookup>(() => (games ? found(games) : { status: 'loading' }));
  // 2026-12-28: how often the player (or the phone, back online) asked for the list again after it did not come.
  const [tries, setTries] = useState(0);
  // Keyed on the list itself (a repeat `found` of the same games keeps the same order object, so
  // the memoised cards and the feed's handlers keep their identity).
  const listed = lookup.status === 'found' ? lookup.games : null;
  // Step 25: the server's ranked deal when there is one for this plan, else the device's own order.
  const arranged = useArrangedGames(listed, order, ranking === undefined ? appFeedNext() : ranking);
  // 2026-12-09, the polish plan: a player's game wears "New" in its trial (point 1, `trial.ts`) and "Players' pick" once
  // players keep playing it (point 5, `picks.ts`).
  const marks = useMemo(() => {
    const out = new Map<string, CardMark>();
    if (arranged?.status !== 'ready') return out;
    const today = utcToday();
    const stats = order?.stats;
    for (const game of arranged.games) if (inTrial(game, stats, today)) out.set(game.id, 'new');
    for (const game of playersPicks(arranged.games, stats)) out.set(game.id, 'pick');
    return out;
  }, [arranged, order?.stats]);
  // Step 32: the games hidden on this device leave the dealt order (the same list while none is hidden). Branch
  // app-without-engine (2026-12-07): the creator's games published on this device (step 35) no longer join it: they were engine games.
  const visible = useVisibleGames(arranged?.status === 'ready' ? arranged.games : null, reports ?? appReports());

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
  }, [games, tries]);

  // Step 25: the ranked deal's first page is on its way: the finding note stays a moment longer.
  if (lookup.status === 'loading' || arranged?.status === 'waiting') return <p className="feed__note">{t('Finding a game')}</p>;
  if (lookup.status === 'empty') {
    return (
      <p className="feed__note" role="alert">
        {t('The catalog has no games yet.')}
      </p>
    );
  }
  if (lookup.status === 'failed') {
    return (
      <CatalogFailed
        message={lookup.message}
        onAgain={() => {
          setLookup({ status: 'loading' });
          setTries((n) => n + 1);
        }}
      />
    );
  }
  if (!arranged || arranged.status !== 'ready' || !visible) return null; // found, so always arranged
  return (
    <FeedList
      games={visible}
      marks={marks}
      feedOrder={arranged.feedOrder}
      slots={arranged.slots}
      more={arranged.more}
      onMore={arranged.onMore}
      debug={debug}
      gamesOrigin={gamesOrigin}
      prefetcher={prefetcher}
      perf={perf}
      settle={settle}
      paused={paused}
      events={events}
      challenge={challenge}
      ads={ads}
      seed={seed}
      moodCard={moodCard}
    />
  );
}

/** The index the scroller has settled on: items are one scroller height each. */
export function indexAt(scrollTop: number, height: number, count: number, fallback: number): number {
  if (!(height > 0) || count <= 0) return fallback;
  return Math.max(0, Math.min(count - 1, Math.round(scrollTop / height)));
}

/**
 * Where a swipe during play ends up, from where the scroller came to rest relative to the playing
 * card's top (`offset`, positive downwards): 1 on to the next card, -1 back to the previous, 0 back
 * to the playing card. The rest position includes the fling, so a hard flick carries while a
 * twitch does not.
 */
export function exitTarget(offset: number, height: number, fraction: number = PLAY_EXIT_FRACTION): -1 | 0 | 1 {
  if (!(height > 0)) return 0;
  if (offset >= fraction * height) return 1;
  if (offset <= -fraction * height) return -1;
  return 0;
}

/**
 * During play, the farthest a swipe may carry the scroller: one card either way from the playing card at `index`
 * (of `count` items, the closing card included). Returns where to put the scroller back when `top` ran past a
 * neighbour (a fling with the snap off), or null when it is within reach. One swipe, one card, at any speed.
 */
export function fenceTop(top: number, index: number, height: number, count: number): number | null {
  if (!(height > 0) || count <= 0) return null;
  const min = Math.max(0, index - 1) * height;
  const max = Math.max(0, Math.min(count - 1, index + 1)) * height;
  if (top < min - FENCE_SLACK_PX) return min;
  if (top > max + FENCE_SLACK_PX) return max;
  return null;
}

/** The cards kept in the DOM around the active index: `[index - before, index + after]`, clamped. */
export function windowAround(index: number, total: number, window: { before: number; after: number } = FEED_WINDOW): { first: number; last: number } {
  return { first: Math.max(0, index - window.before), last: Math.min(total - 1, index + window.after) };
}

/** The card a page opens on: `?g=<id>` when it names a catalog game, else the first (any list of items with ids). */
export function initialIndex(games: readonly { id: string }[], search: string): number {
  const id = new URLSearchParams(search).get(GAME_PARAM);
  if (!id) return 0;
  const at = games.findIndex((game) => game.id === id);
  return at < 0 ? 0 : at;
}

/** Where a key takes the feed from `index` (`endIndex` is the closing card); null for other keys. */
export function keyTarget(key: string, index: number, endIndex: number): number | null {
  switch (key) {
    case 'ArrowDown':
    case 'PageDown':
    case 'j':
      return index + 1;
    case 'ArrowUp':
    case 'PageUp':
    case 'k':
      return index - 1;
    case 'Home':
      return 0;
    case 'End':
      return endIndex;
    default:
      return null;
  }
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable === true || /^(input|textarea|select)$/i.test(target.tagName);
}

/** Scrolls the feed to an item's top. The CSS `scroll-behavior` decides smooth or not (reduced motion: at once). */
function scrollFeedTo(el: HTMLElement, top: number, behavior?: ScrollBehavior) {
  if (typeof el.scrollTo === 'function') el.scrollTo(behavior ? { top, behavior } : { top });
  else el.scrollTop = top; // jsdom has no Element.scrollTo
}

const NO_MARKS: ReadonlyMap<string, CardMark> = new Map();

export interface FeedListProps {
  /** 2026-12-09, the polish plan: the chip each player's game wears ("New" or "Players' pick"; `trial.ts`, `picks.ts`). */
  marks?: ReadonlyMap<string, CardMark>;
  games: CatalogEntry[];
  debug?: boolean;
  gamesOrigin?: string;
  prefetcher?: Prefetcher;
  perf?: Perf;
  settle?: SettleMode;
  /** Holds the active card's game still (see `FeedProps.paused`). */
  paused?: boolean;
  /** Where the visits are tracked (see `FeedProps.events`). */
  events?: Tracker;
  /** The order's record (step 17): tracked once per app open as `feed-order`, before the first impression. */
  feedOrder?: EventDataMap['feed-order'];
  /** Step 31: a friend's challenge (see `FeedProps.challenge`). */
  challenge?: Challenge;
  /** Step 34: see `FeedProps.ads`. */
  ads?: Ads | null;
  /** Step 34: see `FeedProps.seed`. */
  seed?: FeedSeed;
  /** Step 25: the ranked cards' slots and scores (their impressions carry them). */
  slots?: ReadonlyMap<string, RankedCard>;
  /** Step 25: more cards may come (the ranked feed is still dealing): the closing card says so. */
  more?: boolean;
  /** Step 25: asks for the next cards; called when the card in view is `FEED_PAGE_AHEAD` from the end. */
  onMore?: () => void;
  /** v1.1 step 5: see `FeedProps.moodCard` (read when the list mounts). */
  moodCard?: MoodCardSlot;
}

/** Step 25: whether `next` is `previous` with items added at the end (a page of the ranked feed arrived). */
export function isAppended(previous: readonly { id: string }[], next: readonly { id: string }[]): boolean {
  return next.length > previous.length && previous.every((item, i) => next[i]?.id === item.id);
}

/** The break's state: armed (out of sight after its game), entered (on screen), and whether it can be skipped yet. */
interface AdSlotState {
  id: string;
  after: string | null;
  entered: boolean;
  skippable: boolean;
}

/** The cards whose game JSON and assets are prefetched around `index`: the next and the previous. */
export function prefetchTargets(index: number, total: number): number[] {
  return [index + 1, index - 1].filter((i) => i >= 0 && i < total);
}

// A card that has said nothing yet: its game is still to come.
const IDLE_STATUS: CardStatus = { phase: 'preview', handleMode: false, loading: true };
const sameStatus = (a: CardStatus, b: CardStatus) => a.phase === b.phase && a.handleMode === b.handleMode && a.rewarding === b.rewarding && a.loading === b.loading;

/** The scroller over a loaded catalog. `Feed` wraps it with the loading and failure notes. */
export function FeedList({ games, marks = NO_MARKS, debug = false, gamesOrigin, prefetcher = gamePrefetcher, perf = appPerf, settle: settleMode = 'auto', paused: held = false, events: eventsProp, feedOrder, challenge, ads: adsProp, seed, slots, more = false, onMore, moodCard }: FeedListProps) {
  const events = eventsProp ?? appEvents();
  // Step 34: the app's ads (none without them: no break is ever armed).
  const ads = useAds(adsProp);
  // The card visits (impression, skip, return), one set per pipeline.
  const visits = useMemo(() => createVisitSignals(events), [events]);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endId = useId();
  const scroller = useRef<HTMLOListElement>(null);
  // The settle decision of the moment (settle.ts); the cards' finger reports go to it.
  const tracker = useRef<SettleTracker | null>(null);
  // Step 34: the interstitial break, an item of the scroller's own (none most of the time: the items are then the games themselves).
  const [adSlot, setAdSlot] = useState<AdSlotState | null>(() => (seed?.adBreak && ads?.provider.ready() ? { id: 'ad-break-seed', after: null, entered: false, skippable: false } : null));
  const adCount = useRef(0);
  const adId = adSlot?.id ?? null;
  const adAfter = adSlot?.after ?? null;
  // v1.1 step 5: the mood card, read when the list mounts (where it goes; entered once on screen); null once answered or left.
  const moodRef = useRef(moodCard);
  moodRef.current = moodCard;
  const [mood, setMood] = useState<{ at: number; entered: boolean } | null>(() => (moodCard ? { at: Math.max(0, moodCard.at), entered: false } : null));
  const moodAt = mood?.at ?? null;
  const items = useMemo(() => withAdBreak(withMoodCard(games, moodAt), adId === null ? null : { id: adId, after: adAfter }), [games, moodAt, adId, adAfter]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Step 25: a ranked card's slot and score, for its impression.
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const rankOf = (entry: CatalogEntry | null): RankedCard | undefined => (entry ? slotsRef.current?.get(entry.id) : undefined);
  const total = items.length;
  const endIndex = total; // the closing card
  const count = total + 1;
  const countRef = useRef(count);
  countRef.current = count;
  const [index, setIndex] = useState(() => (adSlot?.after === null || mood?.at === 0 ? 0 : Math.min(initialIndex(items, window.location.search), endIndex)));
  // Step 34, the design lint's seed: the card the feed opens on starts on its result.
  const [seededOver] = useState(() => (seed?.over ? (items[index]?.id ?? null) : null));
  const indexRef = useRef(index);
  indexRef.current = index;
  // The game whose frame the feed let start as the warm one (null while it waits for the active card's game).
  const warmFrame = useRef<string | null>(null);
  // What each card last reported (phase, handle mode); the active card's copy drives the scroller's regime.
  const statuses = useRef<Map<number, CardStatus>>(new Map());
  const [activeStatus, setActiveStatus] = useState<CardStatus>(IDLE_STATUS);
  const playing = activeStatus.phase === 'playing';
  const locked = playing && activeStatus.handleMode;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  // The scroller is off the playing card mid-drag: its game holds still until the settle.
  const [peeking, setPeeking] = useState(false);
  const peekingRef = useRef(false);
  const endPeek = () => {
    if (!peekingRef.current) return;
    peekingRef.current = false;
    setPeeking(false);
  };
  /** The active card changes to `next`: the index, the status that drives the scroller, no peek. */
  const moveIndex = (next: number) => {
    setIndex(next);
    setActiveStatus(statuses.current.get(next) ?? IDLE_STATUS);
    peekingRef.current = false;
    setPeeking(false);
    setArrived(null);
  };
  // Step 32: the list changed under the feed (a game reported on this device left it). Decided in the
  // render that sees the new list (React's previous-props pattern), so no card is active by mistake for
  // a frame: the card in view keeps its place when it is still listed (its index follows it); when it
  // was the one that left, the card after it takes its place (it was warm: no load) and arrives with a
  // short slide (`data-arrived`, transform only, none under reduced motion).
  // Step 34: the break comes and goes through the same path (an item below the card in view: nothing
  // moves; the break in view skipped: the card after it takes its place; a break passed: the card in view
  // keeps its place, one item up).
  const [shown, setShown] = useState<readonly FeedItem[]>(items);
  const [arrived, setArrived] = useState<{ id: string | null; warm?: boolean } | null>(null);
  if (shown !== items) {
    setShown(items);
    if (isAppended(shown, items)) {
      // Step 25: the ranked feed's next cards arrived below: the card in view keeps its place. A player
      // already on the closing card now stands on the first new card (the scroller did not move).
      if (index >= shown.length) {
        setActiveStatus(IDLE_STATUS);
        setArrived({ id: items[index]?.id ?? null, warm: false });
      }
    } else {
      const was = shown[index]?.id;
      const at = was === undefined ? items.length : items.findIndex((item) => item.id === was);
      if (at >= 0) {
        if (at !== index) setIndex(at);
      } else {
        const next = Math.min(index, items.length);
        if (next !== index) setIndex(next);
        setActiveStatus(IDLE_STATUS);
        // Warm when it was the warm card a moment ago (the mood card's re-deal brings games nobody warmed).
        setArrived({ id: items[next]?.id ?? null, warm: items[next] !== undefined && warmFrame.current === items[next].id });
      }
    }
  }
  // A keyboard move or Next wants focus on the new card's control once it has rendered.
  const focusWanted = useRef<number | null>(null);
  // The last programmatic move: a stale settle right after it is not the user (FEED_MOVE_GRACE_MS).
  const lastMove = useRef<{ target: number; at: number } | null>(null);
  // The moment a card becomes the active one, for the load-time measurements: here, before the
  // index changes, so the host's `sap:mode` (an effect of that change) comes after the mark.
  // A break is no game: it settles as the closing card does (nothing to measure, no impression), and
  // the games after it keep their places in the order.
  const settle = useCallback(
    (next: number) => {
      if (next === indexRef.current) return;
      const entry = gameOf(items[next]);
      const warm = entry !== null && warmFrame.current === entry.id;
      perf.settle(entry?.id ?? null, warm);
      visits.settle(entry, positionOf(items, next), warm, rankOf(entry));
    },
    // rankOf reads a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, perf, visits],
  );

  // An event about a catalog game gets its template from here.
  useEffect(() => {
    events.knowGames(games);
  }, [events, games]);

  // The visits learn of Play (a played card is no skip) from the pipeline's `play-start`.
  useEffect(() => visits.listen(), [visits]);

  // The order is logged first (once per app open), so every impression follows the order it belongs to;
  // v1.1 step 5: and again when it changes under the feed (the mood card's answer re-deals the rest).
  useEffect(() => {
    if (feedOrder) trackFeedOrder(events, feedOrder);
  }, [events, feedOrder]);

  // The start card counts as settled when the feed first renders (its game is a cold load).
  useEffect(() => {
    const first = gameOf(itemsRef.current[indexRef.current]);
    perf.settle(first?.id ?? null, false);
    visits.settle(first, positionOf(itemsRef.current, indexRef.current), false, rankOf(first));
    if (debug || import.meta.env.DEV) exposePerf();
    // Once per feed: the first card's settle mark (a repeat, React's development re-run, is ignored).
  }, []);

  // The feed goes (the About entry): the open visit ends as a leave, a tick later so React's
  // development re-run of the effects (an unmount and a mount at once) does not end it.
  useEffect(() => {
    if (closing.current !== null) clearTimeout(closing.current);
    closing.current = null;
    return () => {
      closing.current = setTimeout(() => {
        closing.current = null;
        visits.close();
      }, 0);
    };
  }, [visits]);

  // The cards on either side: their JSON and assets into the HTTP cache (once per URL), so the warm
  // next frame loads from it and a swipe back finds the previous game's files already there.
  useEffect(() => {
    for (const i of prefetchTargets(index, total)) {
      const entry = gameOf(items[i]);
      // A third-party build has no engine JSON to warm: its held frame is its prefetch (step 21).
      if (entry) void prefetchEntry(prefetcher, entry);
    }
  }, [index, total, items, prefetcher]);

  // The start card from the URL, in place before the first paint (no smooth scroll on load).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || indexRef.current === 0) return;
    scrollFeedTo(el, indexRef.current * el.clientHeight, 'instant');
  }, []);

  // Turning the phone (2026-12-28) changes the height of every card under a scroll position that stays: the scroller is put
  // back on the active card, before the settle can take the card it now stands on for a swipe.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    let height = el.clientHeight;
    const observer = new ResizeObserver(() => {
      if (el.clientHeight === height) return;
      height = el.clientHeight;
      scrollFeedTo(el, indexRef.current * height, 'instant');
      endPeek();
    });
    observer.observe(el);
    return () => observer.disconnect();
    // endPeek only touches a state setter and a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step 32: after a change of list, the scroller stands on the card's place at once (no glide), and
  // the cards' statuses (kept by index) are read afresh: each card reports again to its new handler.
  const placed = useRef(items);
  useLayoutEffect(() => {
    if (placed.current === items) return;
    const previous = placed.current;
    placed.current = items;
    // Step 25: cards added below (the next page) move nothing: the statuses and the scroll stand. v1.1
    // step 5: except for a player on the closing card (the mood card's re-deal leaves them there while its
    // page loads): the browser re-snaps to the element it was snapped to, the closing card, which the new
    // cards push down, so the scroller is put back on the place, now the first new card's.
    if (isAppended(previous, items)) {
      const el = scroller.current;
      if (el && indexRef.current >= previous.length) scrollFeedTo(el, indexRef.current * el.clientHeight, 'instant');
      return;
    }
    statuses.current.clear();
    const el = scroller.current;
    if (el) scrollFeedTo(el, indexRef.current * el.clientHeight, 'instant');
  }, [items]);

  // Step 32: the card that took a reported card's place counts as settled there (it was the warm one).
  // Step 34: the same for the card after a skipped break.
  useEffect(() => {
    if (!arrived) return;
    const entry = gameOf(items[indexRef.current]);
    const warm = arrived.warm ?? true;
    perf.settle(entry?.id ?? null, warm);
    visits.settle(entry, positionOf(items, indexRef.current), warm, rankOf(entry));
    // Once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived]);

  // Step 25: the next page of the ranked feed, asked for before the player reaches the last card dealt
  // (and again from the closing card while more may come).
  useEffect(() => {
    if (!more || !onMore) return;
    if (positionOf(items, index) >= games.length - FEED_PAGE_AHEAD) onMore();
  }, [more, onMore, index, items, games.length]);

  // Step 34: a break is armed when the card in view reached game over and the policy says one is due:
  // out of sight right after it, so Next or a swipe on lands on it. Never mid-swipe (the scroller rests
  // on the card), never on a card left without play (its phase never reached over).
  useEffect(() => {
    if (!ads || adSlot || activeStatus.phase !== 'over' || activeStatus.rewarding) return;
    const item = items[index];
    if (!isGameItem(item)) return;
    if (!ads.provider.ready() || !ads.policy.interstitialDue()) return;
    const el = scroller.current;
    if (el && Math.abs(el.scrollTop - index * el.clientHeight) > 1) return;
    adCount.current += 1;
    setAdSlot({ id: `ad-break-${adCount.current}`, after: item.id, entered: false, skippable: false });
  }, [ads, adSlot, activeStatus.phase, activeStatus.rewarding, index, items]);

  // Step 34: the break's life. On screen: entered. Left (a swipe on once it could be skipped, or back):
  // gone, the card in view keeps its place. Armed but the natural break passed (Play again, a move
  // elsewhere): gone unseen.
  useEffect(() => {
    if (!adSlot) return;
    const at = items.findIndex((item) => item.id === adSlot.id);
    if (at < 0) {
      setAdSlot(null);
      return;
    }
    if (index === at) {
      if (!adSlot.entered) setAdSlot({ ...adSlot, entered: true });
      return;
    }
    if (adSlot.entered || items[index]?.id !== adSlot.after || activeStatus.phase !== 'over' || activeStatus.rewarding) setAdSlot(null);
  }, [adSlot, items, index, activeStatus.phase, activeStatus.rewarding]);

  // v1.1 step 5: the mood card's life. On screen: entered. Left without an answer (a swipe either way): the
  // skip, once (logged for a new player; a card opened again keeps the answer it had), and the card goes
  // (the card in view keeps its place, one item up).
  useEffect(() => {
    if (!mood) return;
    const at = items.findIndex(isMoodCardItem);
    if (at < 0) return;
    if (index === at) {
      if (!mood.entered) setMood({ ...mood, entered: true });
      return;
    }
    if (!mood.entered) return;
    const slot = moodRef.current;
    if (!slot?.initial) trackTaste(events, SKIPPED_ANSWER);
    slot?.onSkip?.(mood.at);
    setMood(null);
  }, [mood, items, index, events]);

  /** Deal me these (the card logged it): the card goes, the first game dealt after it takes its place (focus on its Play). */
  const moodDone = useCallback(
    (answer: TasteAnswer) => {
      const at = items.findIndex(isMoodCardItem);
      const item = items[at];
      if (!isMoodCardItem(item)) return;
      focusWanted.current = at;
      setMood(null);
      moodRef.current?.onAnswer(answer, item.at);
    },
    [items],
  );

  /** The break can be skipped now: the swipe is the feed's again. */
  const adSkippable = useCallback(() => setAdSlot((slot) => (slot && !slot.skippable ? { ...slot, skippable: true } : slot)), []);
  /** The player ended the break on the card: it goes, the card after it takes its place (focus on its Play). */
  const adDone = useCallback(() => {
    focusWanted.current = indexRef.current;
    setAdSlot(null);
  }, []);

  // The active card is the item the scroller settled on. Chrome and Firefox say so with
  // `scrollend` (after the snap, after a fling); elsewhere a short quiet spell after the last scroll
  // event stands in. Nothing here touches the scroll itself.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Synchronous: `scrollend` is not a React event, so its update would otherwise wait for the
    // scheduler and its effects for the next paint; flushed here, the new card's host sends
    // `sap:mode` inside this handler (the warm card starts about a frame sooner).
    const commit = () => {
      const height = el.clientHeight;
      const top = el.scrollTop;
      if (playingRef.current) {
        // The active game is in play, the snap is off: the rest position decides. Short of the
        // exit fraction the feed glides back to the playing card, past it on to the neighbour; the
        // scrollend at the end of that glide is the one that commits (or finds nothing to commit).
        const from = indexRef.current;
        const dest = Math.max(0, Math.min(count - 1, from + exitTarget(top - from * height, height)));
        const destTop = dest * height;
        if (Math.abs(top - destTop) > 1) {
          scrollFeedTo(el, destTop);
          return;
        }
      }
      const next = indexAt(top, height, count, indexRef.current);
      if (next === indexRef.current) {
        endPeek(); // settled back on the card: a game held still for the peek goes on
        return;
      }
      const move = lastMove.current;
      if (move && next !== move.target && performance.now() - move.at < FEED_MOVE_GRACE_MS) return;
      settle(next);
      flushSync(() => moveIndex(next));
    };
    const useScrollEnd = settleMode === 'scrollend' || (settleMode === 'auto' && supportsScrollEnd());
    const settler = createSettleTracker(
      commit,
      useScrollEnd ? { settleMs: FEED_END_LOST_MS, restMaxMs: FEED_END_REST_MAX_MS } : { settleMs: FEED_SETTLE_MS, restMaxMs: FEED_REST_MAX_MS },
    );
    tracker.current = settler;
    const onEnd = () => settler.ended();
    if (useScrollEnd) el.addEventListener('scrollend', onEnd);
    // No `scrollend`, or one that never came: a quiet spell after the last scroll event, held while a finger is known to be
    // down. The feed's own touches are read here (passive, never prevented); a touch that starts
    // over a game frame is that frame's, which reports it through its card (`onFinger`).
    const onScroll = () => settler.scrolled();
    const onTouch = (event: TouchEvent) => settler.finger('feed', event.type === 'touchstart' || (event.touches?.length ?? 0) > 0);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('touchstart', onTouch, { passive: true });
    el.addEventListener('touchend', onTouch, { passive: true });
    el.addEventListener('touchcancel', onTouch, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('touchstart', onTouch);
      el.removeEventListener('touchend', onTouch);
      el.removeEventListener('touchcancel', onTouch);
      el.removeEventListener('scrollend', onEnd);
      settler.dispose();
      tracker.current = null;
    };
  }, [count, settle, settleMode]);

  // The peek (step 13): during play, a scroll offset past PEEK_PAUSE_PX holds the game still until
  // the scroller settles (back on the card: it resumes; on the next card: its grace keeps it paused).
  // Passive, never prevented: the scroll itself stays the browser's.
  // The fence (the owner's report, 2026-12-09): with the snap off during play, a hard fling would run on
  // past several cards before the settle glided it back to the neighbour. Down, feed.css ends the scroller
  // at the next card; up there is no such end, so a scroll that ran past the previous card is put back on
  // it at once, and the scroller takes no user scroll (`data-fence`) for `FEED_FENCE_MS` and for as long
  // as a finger stays on the glass (the feed's own, or a game frame's as its card reports it), capped by
  // `FEED_REST_MAX_MS`: that drops the fling's momentum, and a scroll that would only run on past the
  // card waits for the lift. The settle then commits there as for any long swipe: one card, never more.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let release: ReturnType<typeof setTimeout> | null = null;
    let fencedAt = 0;
    let feedFinger = false;
    const fingersDown = () => feedFinger || (tracker.current?.fingers ?? 0) > 0;
    const unfence = () => {
      if (release !== null) clearTimeout(release);
      release = null;
      el.removeAttribute('data-fence');
    };
    const hold = () => {
      release = null;
      if (fingersDown() && performance.now() - fencedAt < FEED_REST_MAX_MS) {
        release = setTimeout(hold, FEED_FENCE_MS);
        return;
      }
      unfence();
    };
    const onScroll = () => {
      if (!playingRef.current) return;
      const height = el.clientHeight;
      const fence = fenceTop(el.scrollTop, indexRef.current, height, countRef.current);
      if (fence !== null) {
        if (!el.hasAttribute('data-fence')) fencedAt = performance.now();
        el.setAttribute('data-fence', 'true');
        scrollFeedTo(el, fence, 'instant');
        if (release !== null) clearTimeout(release);
        release = setTimeout(hold, FEED_FENCE_MS);
      }
      const offset = Math.abs(el.scrollTop - indexRef.current * height);
      const peek = offset > PEEK_PAUSE_PX;
      if (peek === peekingRef.current) return;
      peekingRef.current = peek;
      setPeeking(peek);
    };
    // The feed's own touches (passive, never prevented); a touch over a game frame is reported by its card.
    const onTouch = (event: TouchEvent) => {
      feedFinger = event.type === 'touchstart' || (event.touches?.length ?? 0) > 0;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('touchstart', onTouch, { passive: true });
    el.addEventListener('touchend', onTouch, { passive: true });
    el.addEventListener('touchcancel', onTouch, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('touchstart', onTouch);
      el.removeEventListener('touchend', onTouch);
      el.removeEventListener('touchcancel', onTouch);
      unfence();
    };
  }, []);

  const goTo = useCallback(
    (next: number, focus = false) => {
      const target = Math.max(0, Math.min(count - 1, next));
      if (focus) focusWanted.current = target;
      lastMove.current = { target, at: performance.now() };
      settle(target);
      moveIndex(target);
      const el = scroller.current;
      if (el) scrollFeedTo(el, target * el.clientHeight);
    },
    // moveIndex only touches state setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [count, settle],
  );

  // One stable Next handler per card, so a memoised GameCard whose `active`/`warm` did not change
  // skips its render when the index moves.
  const nextHandlers = useMemo(() => items.map((_, i) => () => goTo(i + 1, true)), [items, goTo]);
  // The way back for the Skip tab's drag down (2026-12-22); the first card has none.
  // One stable status handler per card: the active card's report drives the scroller's regime.
  const statusHandlers = useMemo(
    () =>
      items.map((_, i) => (status: CardStatus) => {
        statuses.current.set(i, status);
        if (i === indexRef.current) setActiveStatus((current) => (sameStatus(current, status) ? current : status));
      }),
    [items],
  );
  // One stable finger handler per card: a touch on its game frame holds the settle until the lift.
  const fingerHandlers = useMemo(() => items.map((_, i) => (down: boolean) => tracker.current?.finger(`card:${i}`, down)), [items]);

  // The URL names the active game so a reload returns to it and a link can open one (a break or the mood card leaves it on the game before it).
  useEffect(() => {
    const item = items[index];
    if (item && !isGameItem(item)) return;
    const id = item?.id ?? null;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set(GAME_PARAM, id);
    else url.searchParams.delete(GAME_PARAM);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [index, items]);

  // Step 34: while a break counts down, the feed holds still (the scroller locked, the keys ignored);
  // once it can be skipped, the swipe and the keys move on as before.
  const adLocked = isAdBreakItem(items[index]) && adSlot?.skippable !== true;
  const adLockedRef = useRef(adLocked);
  adLockedRef.current = adLocked;

  // Keyboard paging from anywhere on the page that is not a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      const target = keyTarget(event.key, indexRef.current, endIndex);
      if (target === null || adLockedRef.current) return;
      event.preventDefault();
      goTo(target, true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, endIndex]);

  useEffect(() => {
    if (focusWanted.current !== index) return;
    focusWanted.current = null;
    const control = scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"] .card__play, [data-index="${index}"] .btn`);
    control?.focus({ preventScroll: true });
  }, [index, arrived]);

  const { first, last } = windowAround(index, total);
  const active = items[index];
  const warmIndex = warmIndexOf(items, index);
  // 2026-12-28: no new warm frame while the active card's game is still coming; the one that is there stays.
  const warmId = items[warmIndex]?.id ?? null;
  const frameWaits = isGameItem(active) && activeStatus.loading === true && warmFrame.current !== warmId;
  warmFrame.current = frameWaits ? null : warmId;
  const announcement = isAdBreakItem(active) ? AD_ANNOUNCEMENT : isMoodCardItem(active) ? TASTE_TITLE : active ? t`${active.title}, ${positionOf(items, index) + 1} of ${games.length}` : more ? MORE_TITLE : END_TITLE;
  const atEnd = index === endIndex;
  // The game a break follows: the `ad` events' game.
  const adGame = adSlot?.after ? (games.find((game) => game.id === adSlot.after) ?? undefined) : undefined;

  return (
    <>
      <ol className="feed" ref={scroller} role="list" aria-label={t('Games')} data-testid="feed" data-active-index={index} data-play={playing ? 'true' : undefined} data-lock={locked || adLocked ? 'true' : undefined}>
        {items.map((entry, i) => {
          const isActive = i === index;
          if (isAdBreakItem(entry)) {
            return (
              <li key={entry.id} className={isActive ? 'feed__item feed__item--active' : 'feed__item'} data-index={i} data-ad="true" data-active={isActive ? 'true' : 'false'} aria-label={AD_LABEL} aria-current={isActive ? 'true' : undefined} inert={!isActive}>
                {ads ? <AdCard ads={ads} active={isActive} events={events} game={adGame} onSkippable={adSkippable} onDone={adDone} /> : <div className="card card--blank" aria-hidden="true" />}
              </li>
            );
          }
          if (isMoodCardItem(entry)) {
            // v1.1 step 5: the mood question, a card of its own (no game frame, no Play, no rail).
            return (
              <li key={entry.id} className={isActive ? 'feed__item feed__item--active' : 'feed__item'} data-index={i} data-mood="true" data-active={isActive ? 'true' : 'false'} aria-label={TASTE_TITLE} aria-current={isActive ? 'true' : undefined} inert={!isActive}>
                <MoodCard active={isActive} initial={moodRef.current?.initial} onDone={moodDone} events={events} />
              </li>
            );
          }
          // Only the next card is warm: one held frame beside the running one (a swipe back gets a
          // cold host on a hot cache; the grace period covers the quick return to a game mid-run). A
          // break in between does not count: the game after it is the one warmed.
          const isWarm = i === warmIndex;
          return (
            <li key={entry.id} className={isActive ? 'feed__item feed__item--active' : 'feed__item'} data-index={i} data-game={entry.id} data-active={isActive ? 'true' : 'false'} data-arrived={isActive && arrived?.id === entry.id ? 'true' : undefined} aria-label={entry.title} aria-current={isActive ? 'true' : undefined} inert={!isActive}>
              {i >= first && i <= last ? (
                <GameCard entry={entry} mark={marks.get(entry.id)} active={isActive} warm={isWarm} frameWaits={isWarm && frameWaits} paused={isActive && (peeking || held)} perf={perf} events={events} gamesOrigin={gamesOrigin} onNext={nextHandlers[i]} onStatus={statusHandlers[i]} onFinger={fingerHandlers[i]} challenge={challenge?.game === entry.id ? challenge : undefined} ads={ads} seedOver={seededOver === entry.id && seed?.over ? SEED_OVERS[seed.over] : undefined} />
              ) : (
                <div className="card card--blank" aria-hidden="true" />
              )}
            </li>
          );
        })}
        <li className={atEnd ? 'feed__item feed__item--active' : 'feed__item'} data-index={endIndex} data-active={atEnd ? 'true' : 'false'} aria-label={more ? MORE_TITLE : END_TITLE} aria-current={atEnd ? 'true' : undefined} inert={!atEnd}>
          {more ? (
            // Step 25: the ranked feed is still dealing; its next cards land here.
            <p className="feed__note" data-testid="feed-more">
              {MORE_TITLE}
            </p>
          ) : (
          <section className="card card--end" aria-labelledby={endId} data-testid="feed-end">
            <div className="feed__end diecut">
              <h2 className="feed__end-title" id={endId}>
                {END_TITLE}
              </h2>
              <p className="feed__end-line">{t('That is every game in the catalog for now. New ones land here as creators publish them.')}</p>
              <button type="button" className="btn btn--ghost" onClick={() => goTo(0, true)}>
                {t('Back to the first game')}
              </button>
            </div>
          </section>
          )}
        </li>
      </ol>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true" data-testid="feed-live">
        {announcement}
      </p>
    </>
  );
}
