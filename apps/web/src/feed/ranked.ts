import type { SupabaseClient } from '@supabase/supabase-js';
import { FEED_SLOTS, tasteCode, tasteSteers, type EventDataMap, type FeedAlgo, type FeedSlot } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { isStudioGameId, type StudioCatalog } from '../catalog/studioGames';
import type { KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';
import { isAuthError } from '../supabase/rows';
import { cloudError } from '../supabase/session';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import { HAND_ALGO, NON_PERSONALIZED } from './order';
import { applyPlan, feedOrderData, planWithTaste, safeSessionStorage, tasteAtOf, type FeedPlan } from './session';

/**
 * The ranked feed (step 25, `rankpip`; the server side in `docs/supabase.md` "The feed ranking"): when
 * Supabase is configured, the feed and the grid take their order from `public.feed_next`, ten cards at
 * a time, and ask for the next ten before the player reaches the end of what was dealt. The server ranks
 * (quality x taste match x freshness, diversity, creator caps, the exploration slot, the new-player
 * opening, the safety filter); the device maps the dealt ids onto its catalog and logs each card's slot
 * and score on its `impression`, and the order as `feed-order {algo: 'ranked-v1'}`.
 *
 * Never a visible failure: without Supabase (tests, the e2e, the lint), under `?order=hand`, offline,
 * or when the first page does not come within `RANKED_WAIT_MS`, the feed deals the device's own v0.1
 * order (`shuffle-v1`, `order.ts`), exactly as before; when a LATER page fails, the cards already dealt
 * stay and the rest of the catalog follows in the device's order (the local tail). Both arms of the
 * swipe-versus-grid test read the same deal (one per plan, `dealFor`), and a reload in the tab continues
 * it (`RANKED_KEY` in `sessionStorage`, beside the plan's own `sap:feed`). The merge with mMiner
 * (2026-12-08): a dealt published Studio game is fetched by id within the page's wait, so one older than
 * the newest the device's list carries is dealt too (`DealOptions.studio`).
 */
export const RANKED_ALGO = 'ranked-v1' satisfies FeedAlgo;
/** The feed API: `public.feed_next(after_cursor, page_size, personalized, seed, first_game, taste)`. */
export const FEED_RPC = 'feed_next';
/** Cards per page. */
export const FEED_PAGE_SIZE = 10;
/** The next page is asked for when the card in view is this close to the last card dealt. */
export const FEED_PAGE_AHEAD = 4;
/** How long the feed waits for the first page before it deals the device's own order instead. */
export const RANKED_WAIT_MS = 2500;
/** How long a later page may take before the rest of the catalog follows in the device's order. */
export const RANKED_PAGE_MS = 8000;
/** The tab session's deal (`sessionStorage`): a reload continues it on the same cards. */
export const RANKED_KEY = 'sap:ranked';
export const RANKED_STORE_VERSION = 1;

/** A card the server dealt: the game, why it is there and its score (both logged on its impression). */
export interface RankedCard {
  game: string;
  slot: FeedSlot;
  score: number;
  /**
   * The merge with mMiner: a dealt Studio game as fetched by id when its page came (`DealOptions.studio`), so a game older
   * than the newest the device's list carries is dealt too. Never stored (a reload fetches it again).
   */
  entry?: CatalogEntry;
}

/** One page of `feed_next`. */
export interface RankedPage {
  cards: RankedCard[];
  /** Hand it back for the next page. */
  cursor: string;
  /** Nothing is left to deal. */
  done: boolean;
  /** The variety opening applied (a new player, or not personalized). */
  opening: boolean;
}

export interface FeedNextRequest {
  /** Null for the first page. */
  cursor: string | null;
  size: number;
  personalized: boolean;
  seed: number;
  /** A deep link's game: first when it may be shown. */
  first?: string;
  /** The mood-and-session picks (`tasteCode`), personalized only. */
  taste?: number;
}

/** Asks the server for a page; rejects on any failure. */
export type FeedNext = (request: FeedNextRequest) => Promise<RankedPage>;

const isSlot = (value: unknown): value is FeedSlot => typeof value === 'string' && (FEED_SLOTS as readonly string[]).includes(value);

/** The RPC's JSON as a page; throws when it is not one. Unknown slots read as `ranked`; a card twice is kept once. */
export function parseRankedPage(data: unknown): RankedPage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('feed_next: not an object');
  const raw = data as Record<string, unknown>;
  if (!Array.isArray(raw.cards) || typeof raw.cursor !== 'string' || typeof raw.done !== 'boolean') throw new Error('feed_next: missing cards, cursor or done');
  const seen = new Set<string>();
  const cards: RankedCard[] = [];
  for (const item of raw.cards as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const card = item as Record<string, unknown>;
    if (typeof card.game !== 'string' || !card.game || seen.has(card.game)) continue;
    seen.add(card.game);
    const score = typeof card.score === 'number' && Number.isFinite(card.score) ? Math.max(0, card.score) : 0;
    cards.push({ game: card.game, slot: isSlot(card.slot) ? card.slot : 'ranked', score });
  }
  return { cards, cursor: raw.cursor, done: raw.done, opening: raw.opening === true };
}

/** The RPC's named arguments for a request. */
export function feedNextArgs(request: FeedNextRequest): Record<string, string | number | boolean | null> {
  return {
    after_cursor: request.cursor,
    page_size: request.size,
    personalized: request.personalized,
    seed: request.seed,
    first_game: request.first ?? null,
    taste: request.taste ?? null,
  };
}

/** What `feed_next` is asked for a plan: personalized unless Settings turned it off; the picks only when personalized and they steer. */
export function rankedRequest(plan: FeedPlan): Omit<FeedNextRequest, 'cursor' | 'size'> {
  const personalized = plan.mode !== NON_PERSONALIZED;
  return {
    personalized,
    seed: plan.seed,
    ...(plan.first ? { first: plan.first } : {}),
    ...(personalized && tasteSteers(plan.taste) ? { taste: tasteCode(plan.taste) } : {}),
  };
}

/** Whether a plan is dealt by the server when it can be: every plan but the hand order. */
export const wantsRanking = (plan: FeedPlan): boolean => plan.algo !== HAND_ALGO;

/**
 * The deal's identity: a new seed, mode, deep link or set of picks is a new deal. v1.1 step 5: picks the
 * feed's mood card took after `tasteAt` cards make a deal of their own too (`@<tasteAt>`), which keeps
 * the first deal's cards before the card and asks the server for the rest with the picks.
 */
export function dealKey(plan: FeedPlan): string {
  const request = rankedRequest(plan);
  const at = tasteAtOf(plan);
  return `${request.seed}:${request.personalized ? 'p' : 'n'}:${request.first ?? ''}:${request.taste ?? 0}${at !== undefined && request.taste !== undefined ? `@${at}` : ''}`;
}

/** The server's cursor after these cards (`feed_next`'s format: "v1:" then the ids dealt so far, in order). */
export const cursorAfter = (cards: readonly RankedCard[]): string => `v1:${cards.map((card) => card.game).join(',')}`;

/** `feed_next` through the app's Supabase client and anonymous session. */
export function supabaseFeedNext(source: { client: () => Promise<SupabaseClient>; session: { ready(): Promise<unknown>; reset(): void } }): FeedNext {
  return async (request) => {
    await source.session.ready();
    const client = await source.client();
    const { data, error, status } = await client.rpc(FEED_RPC, feedNextArgs(request));
    if (error) {
      const problem = cloudError(error, status);
      if (isAuthError(problem)) source.session.reset();
      throw problem;
    }
    return parseRankedPage(data);
  };
}

let appNext: FeedNext | null | undefined;

/**
 * 2026-12-09, the owner: "the feed should be shuffled". The ranked feed is OFF. With today's few plays its scores put the
 * same handful of games first for everyone (and its first ten cards come only from the games already proven), so every
 * visit opened on nearly the same cards, and the grid listed only the ten dealt so far. The feed and the grid deal the
 * device's own order instead (`shuffle-v1`, `order.ts`): a new seeded shuffle each tab session, the games seen before
 * after the unseen ones, a Studio game one card in five. `feed_next` stays on the server and this module stays tested:
 * set this back to true once there are enough plays for its ranking to mean something.
 */
export const RANKED_FEED_ON: boolean = false;

/** The app's `feed_next`, or null when the ranked feed is off (`RANKED_FEED_ON`) or Supabase is not configured (tests, the e2e, the lint, `VITE_SUPABASE_OFF`). */
export function appFeedNext(): FeedNext | null {
  if (!RANKED_FEED_ON) return null;
  if (appNext === undefined) {
    const cloud = appCloud();
    appNext = cloud ? supabaseFeedNext(cloud) : null;
  }
  return appNext;
}

/** Where a deal stands. */
export type DealState =
  /** The first page is on its way (the feed shows its finding note). */
  | { status: 'waiting' }
  /** No ranked feed this time: the device's own order. */
  | { status: 'local' }
  | {
      status: 'ranked';
      cards: readonly RankedCard[];
      cursor: string;
      /** The server has nothing left. */
      done: boolean;
      opening: boolean;
      /** A next page is on its way. */
      loading: boolean;
      /** A later page failed: the rest of the catalog follows in the device's order. */
      failed: boolean;
    };

export type RankedState = Extract<DealState, { status: 'ranked' }>;

export interface Deal {
  readonly key: string;
  state(): DealState;
  subscribe(listener: () => void): () => void;
  /** Asks for the next page (nothing when one is on its way, the deal is done, failed or not ranked). */
  more(): void;
}

export interface Timers {
  set(callback: () => void, ms: number): unknown;
  clear(id: unknown): void;
}

export interface DealOptions {
  next: FeedNext;
  request: Omit<FeedNextRequest, 'cursor' | 'size'>;
  key: string;
  size?: number;
  waitMs?: number;
  pageMs?: number;
  /** Where the tab's deal is kept: the page's `sessionStorage` by default, null for none. */
  storage?: KeyValueStore | null;
  timers?: Timers;
  /**
   * v1.1 step 5: the mood card's re-deal. The cards dealt before the card (kept in place) and whether
   * the first deal applied the opening: the deal starts ranked on them and asks the server at once for
   * the cards after them (`cursorAfter`, with the picks). Null: the first deal was not ranked (the
   * device's own order then re-deals: the deal is `local`).
   */
  keep?: { cards: readonly RankedCard[]; opening: boolean } | null;
  /**
   * The merge with mMiner: where the dealt Studio games are fetched by id (`RankedCard.entry`), within the page's own wait
   * (`waitMs` for the first, `pageMs` after): a page that came is never lost to it, a game not found in time (or not
   * published any more) is skipped as before. The app's by default, null for none.
   */
  studio?: Pick<StudioCatalog, 'byIds'> | null;
}

const WAITING: DealState = { status: 'waiting' };
const LOCAL: DealState = { status: 'local' };
const defaultTimers: Timers = { set: (callback, ms) => setTimeout(callback, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

interface StoredDeal {
  v: number;
  key: string;
  cards: RankedCard[];
  cursor: string;
  done: boolean;
  opening: boolean;
}

/** The tab's deal for `key`, or null. */
export function readStoredDeal(storage: KeyValueStore | null, key: string): StoredDeal | null {
  try {
    const raw = storage?.getItem(RANKED_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredDeal> | null;
    if (!value || value.v !== RANKED_STORE_VERSION || value.key !== key) return null;
    const page = parseRankedPage({ cards: value.cards, cursor: value.cursor, done: value.done, opening: value.opening });
    return { v: RANKED_STORE_VERSION, key, ...page };
  } catch {
    return null;
  }
}

type StudioById = Pick<StudioCatalog, 'byIds'>;

/**
 * The merge with mMiner: the page with its Studio cards' games (`RankedCard.entry`), fetched by id; the page as it came
 * when it deals none, without a source, or when the fetch fails (those cards are skipped, as before).
 */
export function withStudioCards(page: RankedPage, studio: StudioById | null): Promise<RankedPage> {
  const ids = page.cards.filter((card) => !card.entry && isStudioGameId(card.game)).map((card) => card.game);
  if (!studio || !ids.length) return Promise.resolve(page);
  return Promise.resolve()
    .then(() => studio.byIds(ids))
    .then(
      (games) => {
        const found = new Map(games.map((game) => [game.id, game] as const));
        if (!found.size) return page;
        return { ...page, cards: page.cards.map((card) => (card.entry || !found.has(card.game) ? card : { ...card, entry: found.get(card.game) })) };
      },
      () => page,
    );
}

/**
 * Waits for a page at most `ms`, its Studio games included (`withStudioCards`): a page that does not come in time rejects
 * with a timeout; one that came but whose Studio games are still on their way at `ms` resolves without them.
 */
function pageWithin(promise: Promise<RankedPage>, studio: StudioById | null, ms: number, timers: Timers): Promise<RankedPage> {
  return new Promise<RankedPage>((resolve, reject) => {
    let came: RankedPage | null = null;
    let open = true;
    let id: unknown;
    const settle = (finish: () => void) => {
      if (!open) return;
      open = false;
      timers.clear(id);
      finish();
    };
    id = timers.set(() => settle(() => (came ? resolve(came) : reject(new Error(`feed_next: no answer within ${ms} ms`)))), ms);
    promise.then(
      (page) => {
        if (!open) return;
        came = page;
        void withStudioCards(page, studio).then((full) => settle(() => resolve(full)));
      },
      (error: unknown) => settle(() => reject(error instanceof Error ? error : new Error(String(error)))),
    );
  });
}

/** The cards as kept in the tab (`RANKED_KEY`): the game, slot and score only. */
const storedCards = (cards: readonly RankedCard[]): RankedCard[] => cards.map(({ game, slot, score }) => ({ game, slot, score }));

/**
 * A session's deal: the first page at once (or the tab's stored deal after a reload), then a page per
 * `more()`. The first page that does not come within `waitMs` (or fails) turns the deal `local` for good
 * (a late answer is ignored: the feed is already showing the device's order); a later page that fails
 * or takes longer than `pageMs` marks it `failed` (the feed appends the device's order of the rest).
 */
export function createDeal(options: DealOptions): Deal {
  const size = options.size ?? FEED_PAGE_SIZE;
  const timers = options.timers ?? defaultTimers;
  const storage = options.storage === undefined ? safeSessionStorage() : options.storage;
  const studio = options.studio === undefined ? appStudioCatalog() : options.studio;
  const waitMs = options.waitMs ?? RANKED_WAIT_MS;
  const listeners = new Set<() => void>();
  let state: DealState = WAITING;

  const set = (next: DealState) => {
    state = next;
    if (next.status === 'ranked') {
      try {
        const stored: StoredDeal = { v: RANKED_STORE_VERSION, key: options.key, cards: storedCards(next.cards), cursor: next.cursor, done: next.done, opening: next.opening };
        storage?.setItem(RANKED_KEY, JSON.stringify(stored));
      } catch {
        // Refused storage: a reload deals afresh.
      }
    }
    for (const listener of listeners) listener();
  };
  const ask = (cursor: string | null, ms: number) => pageWithin(options.next({ ...options.request, cursor, size }), studio, ms, timers);

  const stored = readStoredDeal(storage, options.key);
  if (stored) {
    const restored: RankedState = { status: 'ranked', cards: stored.cards, cursor: stored.cursor, done: stored.done, opening: stored.opening, loading: false, failed: false };
    if (!studio || !stored.cards.some((card) => isStudioGameId(card.game))) state = restored;
    else {
      // The merge with mMiner: the stored cards' Studio games come again by id first, within the first page's wait (the
      // order never changes under the player); one not found in time is skipped.
      pageWithin(Promise.resolve(stored), studio, waitMs, timers).then(
        (page) => {
          if (state.status === 'waiting') set({ ...restored, cards: page.cards });
        },
        () => {
          if (state.status === 'waiting') set(restored);
        },
      );
    }
  } else if (options.keep === null) state = LOCAL;
  else if (options.keep) {
    // v1.1 step 5: the cards before the mood card stay; the rest is asked for now, with the picks.
    const cards = [...options.keep.cards];
    const from: RankedState = { status: 'ranked', cards, cursor: cursorAfter(cards), done: false, opening: options.keep.opening, loading: true, failed: false };
    state = from;
    ask(from.cursor, options.pageMs ?? RANKED_PAGE_MS).then(
      (page) => {
        const now = state;
        if (now.status !== 'ranked') return;
        const have = new Set(now.cards.map((card) => card.game));
        const fresh = page.cards.filter((card) => !have.has(card.game));
        set({ ...now, cards: [...now.cards, ...fresh], cursor: page.cursor, done: page.done || fresh.length === 0, loading: false });
      },
      () => {
        const now = state;
        if (now.status === 'ranked') set({ ...now, loading: false, failed: true });
      },
    );
  } else {
    ask(null, waitMs).then(
      (page) => {
        if (state.status !== 'waiting') return;
        set({ status: 'ranked', cards: page.cards, cursor: page.cursor, done: page.done || page.cards.length === 0, opening: page.opening, loading: false, failed: false });
      },
      () => {
        if (state.status === 'waiting') set(LOCAL);
      },
    );
  }

  return {
    key: options.key,
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    more() {
      const from = state;
      if (from.status !== 'ranked' || from.done || from.loading || from.failed) return;
      set({ ...from, loading: true });
      ask(from.cursor, options.pageMs ?? RANKED_PAGE_MS).then(
        (page) => {
          const now = state;
          if (now.status !== 'ranked') return;
          const have = new Set(now.cards.map((card) => card.game));
          const fresh = page.cards.filter((card) => !have.has(card.game));
          // A page with nothing new ends the deal (never ask for the same page forever).
          set({ ...now, cards: fresh.length ? [...now.cards, ...fresh] : now.cards, cursor: page.cursor, done: page.done || fresh.length === 0, loading: false });
        },
        () => {
          const now = state;
          if (now.status === 'ranked') set({ ...now, loading: false, failed: true });
        },
      );
    },
  };
}

const deals = new WeakMap<FeedNext, Map<string, Deal>>();

/**
 * The one deal of a plan for this source (the feed and the grid, and a feed mounted again, share it).
 * v1.1 step 5: a plan whose picks came from the mood card after `tasteAt` cards continues the deal of
 * the same plan without them: its first `tasteAt` cards are kept (`keep`), the rest asked for anew.
 */
export function dealFor(next: FeedNext, plan: FeedPlan, options: Partial<Omit<DealOptions, 'next' | 'request' | 'key'>> = {}): Deal {
  let byKey = deals.get(next);
  if (!byKey) deals.set(next, (byKey = new Map()));
  const key = dealKey(plan);
  let deal = byKey.get(key);
  if (!deal) {
    const at = tasteAtOf(plan);
    let keep: DealOptions['keep'];
    if (at !== undefined && rankedRequest(plan).taste !== undefined) {
      const before = byKey.get(dealKey(planWithTaste(plan, undefined)))?.state();
      keep = before?.status === 'ranked' ? { cards: before.cards.slice(0, at), opening: before.opening } : null;
    }
    deal = createDeal({ ...options, next, request: rankedRequest(plan), key, ...(keep !== undefined ? { keep } : {}) });
    byKey.set(key, deal);
  }
  return deal;
}

/** The ranked feed over the catalog: the dealt cards the catalog has, in order, and their slots. */
export interface RankedArrangement {
  games: CatalogEntry[];
  slots: ReadonlyMap<string, RankedCard>;
  feedOrder: EventDataMap['feed-order'];
}

/**
 * The dealt cards as catalog entries (a game the catalog does not have is skipped, unless the card carries
 * its Studio game: `RankedCard.entry`), then, when a later page failed, the rest of the catalog in the
 * device's order. The record is the plan's, named `ranked-v1`, with the opening the server applied; `seen`
 * is left out (the server's own rule decides).
 */
export function rankedOrder(catalog: readonly CatalogEntry[], plan: FeedPlan, cards: readonly RankedCard[], failed: boolean, opening: boolean): RankedArrangement {
  const byId = new Map(catalog.map((entry) => [entry.id, entry] as const));
  const games: CatalogEntry[] = [];
  const slots = new Map<string, RankedCard>();
  for (const card of cards) {
    const entry = byId.get(card.game) ?? card.entry;
    if (!entry || slots.has(card.game)) continue;
    games.push(entry);
    slots.set(card.game, card);
  }
  if (failed) for (const entry of applyPlan(catalog, plan)) if (!slots.has(entry.id)) games.push(entry);
  const { seen: _seen, ...record } = feedOrderData(catalog, plan);
  return { games, slots, feedOrder: { ...record, algo: RANKED_ALGO, opening: opening ? 'variety' : 'returning' } };
}
