import { flag, tasteCode, tasteSteers, type EventDataMap, type FeedAlgo, type FeedModeName, type SapEvent, type Taste } from '@sap/shared';
import { dealExplore } from '@sap/shared/catalog-v2';
import { CATALOG_V2_ALLOWED } from '../catalog/gate';
import type { Tracker } from '../events/track';
import { readSeenGames } from '../events/visits';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';
import { HAND_ALGO, NON_PERSONALIZED, PERSONALIZED, SHUFFLE_ALGO, catalogHash, openingFor, orderFeed, retasteOrder, seenAmong, type OrderEntry } from './order';

/**
 * The feed's order for a session (step 17): the plan that `order.ts` turns into an order, made once
 * per app open by the app (`planFeed`), applied by the feed (`applyPlan`) and logged once per app
 * open as `feed-order` (`trackFeedOrder`) before the first impression.
 *
 * The session here is the tab's: the plan is kept in `sessionStorage` (`FEED_SESSION_KEY`), so a
 * reload (or Back into the app) deals the same order and lands on the same card, while a new tab or
 * a reopened browser draws a new seed and reshuffles. The plan freezes what the order depends on:
 * the seed, the games seen in earlier sessions (read once from the visit memory, `sap:seen`, so the
 * games seen during this session do not reshuffle it on a reload) and a deep link's game.
 *
 * A deep link (`/?g=<id>` opened as a new navigation, not a reload) puts that game first and keeps
 * the rest in the session's order. The URL carries `?g=<the card in view>` all the time (the feed
 * writes it), so a reload is told apart by the navigation type and keeps the session's first game.
 *
 * The deterministic switch: `?order=hand` (any build; harmless, it is the catalog's own curated
 * order) or, in dev builds, `window.__sapFeedOrder = 'hand'` set before the app loads (the e2e's
 * `handOrder(page)`) keeps the hand order; `window.__sapFeedSeed` (dev builds) fixes the seed.
 */
export const ORDER_PARAM = 'order';
export const HAND_ORDER = 'hand';
/** The query parameter that names the active game: `/?g=<id>` (`Feed` exports it too). */
export const GAME_PARAM = 'g';
/** The tab session's plan: `{seed, seen, first?}` JSON in `sessionStorage`. */
export const FEED_SESSION_KEY = 'sap:feed';

declare global {
  interface Window {
    /** Dev builds only, set before the app loads (an e2e init script): `'hand'` keeps the hand order, as `?order=hand` does. */
    __sapFeedOrder?: string;
    /** Dev builds only, set before the app loads: the seed of a new session instead of a random one. */
    __sapFeedSeed?: number;
  }
}

/** What a session's order depends on besides the catalog. */
export interface FeedSession {
  /** An unsigned 32-bit seed, drawn when the tab session began. */
  seed: number;
  /** The games seen in earlier sessions, as they were when the tab session began. */
  seen: string[];
  /** A deep link's game: first in the order. */
  first?: string;
  /**
   * v1.1 step 5: the player answered the feed's mood card after this many cards in this tab session:
   * those keep their places and the taste re-deals the rest (`retasteOrder`), so a reload deals the same.
   */
  tasteAt?: number;
}

/** The session plus the rule and the mode: what the feed applies and logs. */
export interface FeedPlan extends FeedSession {
  algo: FeedAlgo;
  mode: FeedModeName;
  /**
   * The player's picks on the mood-and-session screen (step 20), from the device (`taste/answer.ts`,
   * `sap:taste`), not from the tab session: the app adds them (`planWithTaste`) once it knows them.
   */
  taste?: Taste;
}

/**
 * The plan with the player's taste (none: without one). The seed, the seen games and the link stay.
 * v1.1 step 5: `at`, the number of cards dealt before the feed's mood card took the answer (the plan's
 * own by default): kept only with a taste that steers and after at least one card (0: from the start).
 */
export function planWithTaste(plan: FeedPlan, taste: Taste | null | undefined, at: number | undefined = plan.tasteAt): FeedPlan {
  const { taste: _old, tasteAt: _at, ...rest } = plan;
  if (!taste) return rest;
  return at !== undefined && at > 0 && tasteSteers(taste) ? { ...rest, taste, tasteAt: at } : { ...rest, taste };
}

/** The mode a plan gets (step 32): the hand order is never personalized; the shuffle follows the player's setting. */
export const modeFor = (algo: FeedAlgo, personalized: boolean): FeedModeName => (algo === HAND_ALGO || !personalized ? NON_PERSONALIZED : PERSONALIZED);

/**
 * The plan under the Settings screen's "Personalized feed" (step 32): off, the order ignores the
 * taste and the seen games (`orderFeed` with `mode: 'non-personalized'`); the plan keeps them, so
 * turning it back on in the same app open deals the personalized order again. The same plan object
 * when nothing changes.
 */
export function planWithMode(plan: FeedPlan, personalized: boolean): FeedPlan {
  const mode = modeFor(plan.algo, personalized);
  return plan.mode === mode ? plan : { ...plan, mode };
}

export type NavigationKind = 'navigate' | 'reload' | 'back_forward' | 'prerender';

/** How this page was reached (Navigation Timing); `navigate` where the browser cannot say (jsdom). */
export function navigationKind(perf: Pick<Performance, 'getEntriesByType'> | undefined = globalThis.performance): NavigationKind {
  try {
    const type = (perf?.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
    return type === 'reload' || type === 'back_forward' || type === 'prerender' ? type : 'navigate';
  } catch {
    return 'navigate';
  }
}

const UINT32_MAX = 0xffff_ffff;
const isSeed = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= UINT32_MAX;

/** A random unsigned 32-bit seed (`crypto.getRandomValues`, else `Math.random`). */
export function randomSeed(cryptoImpl: Pick<Crypto, 'getRandomValues'> | undefined = globalThis.crypto): number {
  if (typeof cryptoImpl?.getRandomValues === 'function') {
    const word = new Uint32Array(1);
    cryptoImpl.getRandomValues(word);
    return word[0] ?? 0;
  }
  return Math.floor(Math.random() * (UINT32_MAX + 1)) >>> 0;
}

/** The page's `sessionStorage`, or null where it is missing or reading it throws. */
export function safeSessionStorage(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** The tab session's plan, or null when there is none or it cannot be read. */
export function readFeedSession(storage: KeyValueStore | null): FeedSession | null {
  try {
    const raw = storage?.getItem(FEED_SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<FeedSession> | null;
    if (!value || !isSeed(value.seed) || !Array.isArray(value.seen) || !value.seen.every((id) => typeof id === 'string')) return null;
    const at = value.tasteAt;
    return { seed: value.seed, seen: value.seen, ...(typeof value.first === 'string' && value.first ? { first: value.first } : {}), ...(typeof at === 'number' && Number.isInteger(at) && at > 0 ? { tasteAt: at } : {}) };
  } catch {
    return null;
  }
}

/**
 * v1.1 step 5: remembers in the tab session after how many cards the mood card was answered (undefined:
 * from the start), so a reload deals the same cards in the same places. False when nothing was stored.
 */
export function saveFeedTasteAt(at: number | undefined, storage: KeyValueStore | null = safeSessionStorage()): boolean {
  const session = readFeedSession(storage);
  if (!session || !storage) return false;
  const { tasteAt: _old, ...rest } = session;
  writeFeedSession(storage, at !== undefined && at > 0 ? { ...rest, tasteAt: at } : rest);
  return true;
}

function writeFeedSession(storage: KeyValueStore | null, session: FeedSession) {
  try {
    storage?.setItem(FEED_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Refused storage: the plan lives for this page only (a reload reshuffles).
  }
}

/** The dev hooks, read in dev builds only. */
function devHooks(): { order?: string; seed?: number } | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  return { order: window.__sapFeedOrder, seed: window.__sapFeedSeed };
}

export interface PlanOptions {
  /** The page's query string at load (`?g=`, `?order=`). */
  search: string;
  /** Where the tab session's plan is kept: the page's `sessionStorage` by default, null for none. */
  session?: KeyValueStore | null;
  /** Where the visit memory is read (`sap:seen`): the page's `localStorage` by default. */
  local?: KeyValueStore | null;
  /** How the page was reached; read from the browser by default. */
  navigation?: NavigationKind;
  /** Draws the seed of a new session; `randomSeed` by default. */
  seed?: () => number;
  /** The dev hooks (`window.__sapFeedOrder`, `window.__sapFeedSeed`); read from the window in dev builds by default. */
  hooks?: { order?: string; seed?: number } | null;
  /** Step 32: the player's "Personalized feed" setting; on by default (`planWithMode` changes it later). */
  personalized?: boolean;
}

/**
 * The plan for this app open: the tab session's (a reload, Back) or a new one (a new tab: a fresh
 * seed and the visit memory as it stands). Writes the session back. Call it once per page load.
 */
export function planFeed(options: PlanOptions): FeedPlan {
  const query = new URLSearchParams(options.search);
  const hooks = options.hooks === undefined ? devHooks() : options.hooks;
  const hand = query.get(ORDER_PARAM) === HAND_ORDER || hooks?.order === HAND_ORDER;
  const storage = options.session === undefined ? safeSessionStorage() : options.session;
  const stored = readFeedSession(storage);
  const navigation = options.navigation ?? navigationKind();
  const link = query.get(GAME_PARAM) || undefined;
  const hookSeed = hooks?.seed;
  const forced = isSeed(hookSeed) ? hookSeed : undefined;
  let session: FeedSession;
  if (stored) {
    // The same tab session: a reload or Back keeps its first game; a new navigation names its own.
    const first = navigation === 'reload' || navigation === 'back_forward' ? stored.first : link;
    session = { seed: forced ?? stored.seed, seen: stored.seen, ...(first ? { first } : {}), ...(stored.tasteAt ? { tasteAt: stored.tasteAt } : {}) };
  } else {
    const local = options.local === undefined ? safeLocalStorage() : options.local;
    session = { seed: forced ?? (options.seed ?? randomSeed)() >>> 0, seen: readSeenGames(local), ...(link ? { first: link } : {}) };
  }
  writeFeedSession(storage, session);
  const algo = hand ? HAND_ALGO : SHUFFLE_ALGO;
  return { algo, mode: modeFor(algo, options.personalized ?? true), ...session };
}

/** Whether the plan may use the player's taste and seen games (step 32). */
const personal = (plan: FeedPlan): boolean => plan.algo !== HAND_ALGO && plan.mode !== NON_PERSONALIZED;

/** v1.1 step 5: the cards dealt before the mood card's answer, when it re-deals the rest (personalized, a taste that steers, after one card or more). */
export function tasteAtOf(plan: FeedPlan): number | undefined {
  return personal(plan) && plan.tasteAt !== undefined && plan.tasteAt > 0 && tasteSteers(plan.taste) ? plan.tasteAt : undefined;
}

/**
 * The games in the plan's order (`hand`: as given). The taste shapes the shuffle's opening only; not
 * personalized, neither it nor the seen games count. v1.1 step 5: a taste the mood card took after
 * `tasteAt` cards re-deals only the cards after them (`retasteOrder` over the order without it).
 */
export function applyPlan<T extends OrderEntry>(games: readonly T[], plan: FeedPlan): T[] {
  // v2.0 step 20, only while the catalog gate is on (folded away in production, `catalog/gate.ts`): the new decks are
  // trial games dealt into the exploration slots and a retired game leaves the deal (a deep link to either still opens it first).
  if (CATALOG_V2_ALLOWED && games.some((g) => gatedMark(g, 'trial') || gatedMark(g, 'retired'))) {
    const linked = (g: T) => g.id === plan.first;
    const trial = games.filter((g) => gatedMark(g, 'trial') && !gatedMark(g, 'retired') && !linked(g));
    const rest = games.filter((g) => (!gatedMark(g, 'trial') && !gatedMark(g, 'retired')) || linked(g));
    return dealExplore(applyPlanAs(rest, plan), trial, plan.seed);
  }
  return applyPlanAs(games, plan);
}

/** v2.0 step 20: a gated catalog's mark on an entry (`CatalogEntry.trial`, `.retired`). */
const gatedMark = (game: OrderEntry, mark: 'trial' | 'retired'): boolean => (game as { trial?: boolean; retired?: boolean })[mark] === true;

function applyPlanAs<T extends OrderEntry>(games: readonly T[], plan: FeedPlan): T[] {
  if (plan.algo === HAND_ALGO) return games.slice();
  const isNewPlayer = openingFor(games, plan.seen) === 'variety';
  const options = { seed: plan.seed, isNewPlayer, seen: plan.seen, first: plan.first, mode: plan.mode };
  const at = tasteAtOf(plan);
  if (at !== undefined) return retasteOrder(orderFeed(games, options), at, plan.taste, { seen: plan.seen, isNewPlayer });
  return orderFeed(games, { ...options, ...(plan.taste ? { taste: plan.taste } : {}) });
}

/**
 * The `feed-order` data for a plan over the catalog as published (`games` in index order): the
 * rule, the mode, the seed, the catalog's hash and the opening; for the shuffle also how many games
 * moved later as seen (absent when none), whether a deep link put its game first, and (step 20) the
 * taste that shaped the opening as its compact code (`tasteCode`; absent when no taste steered).
 * Under `hand` the opening records the player's state (new or returning) only.
 */
export function feedOrderData(games: readonly OrderEntry[], plan: FeedPlan): EventDataMap['feed-order'] {
  const shuffled = plan.algo !== HAND_ALGO;
  // Step 32: not personalized, the order is a first visit's: no seen games, no taste, the variety opening.
  const own = personal(plan);
  const seen = own ? seenAmong(games, plan.seen) : 0;
  const linked = shuffled && plan.first !== undefined && games.some((game) => game.id === plan.first);
  const taste = own && tasteSteers(plan.taste) ? tasteCode(plan.taste) : 0;
  const opening = shuffled && !own ? 'variety' : openingFor(games, plan.seen);
  // v1.1 step 5: where the mood card's answer began to steer (absent: from the first card).
  const tasteAt = shuffled && taste > 0 ? tasteAtOf(plan) : undefined;
  return { algo: plan.algo, mode: plan.mode, seed: plan.seed, catalog: catalogHash(games), opening, seen: seen > 0 ? seen : undefined, linked: flag(linked), taste: taste > 0 ? taste : undefined, tasteAt };
}

const logged = new WeakMap<object, string>();

/**
 * Tracks `feed-order` for this tracker (one tracker per app open) when the order is new to it: a feed
 * mounted again on the same order, or React's development re-run, logs nothing; a taste changed on
 * the mood-and-session screen during the app open (step 20) changes the order and logs it again.
 */
export function trackFeedOrder(tracker: Pick<Tracker, 'track'>, data: EventDataMap['feed-order']): SapEvent | null {
  const key = JSON.stringify(data);
  if (logged.get(tracker) === key) return null;
  logged.set(tracker, key);
  return tracker.track('feed-order', data);
}
