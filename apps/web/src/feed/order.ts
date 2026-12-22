import { HOUSE_HANDLE, SHORT_TIME, TASTE_MOODS_MAX, THIRD_PARTY_TEMPLATE, isThirdPartySource, tasteSteers, variantKey, type FeedAlgo, type FeedModeName, type FeedOpeningName, type Taste } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { sampleScores, thompsonOrder, type GameStats } from './thompson';
import { daysBetween } from './trial';

/**
 * The feed's order, stage v0.1 of the recommendation feed (step 17, `vjnli5q`): no algorithm, the
 * hand-made catalog shuffled with a seed, everything logged (`feed-order`, see `session.ts`). Pure
 * and deterministic: the same games, seed and options give the same order on any device, so the
 * server can recompute what a session saw from the logged seed (step 25 compares its scored feed
 * against it).
 *
 * - The base is the catalog sorted by id (code units), never the order it arrived in: the order is a
 *   function of the set of games, and applying it twice changes nothing.
 * - New players get the variety opening: the first `OPENING_SIZE` cards round-robin over the
 *   templates (in the order the shuffle meets them), so the first cards cover every template before
 *   any repeats (all three of today's within the first three cards) and no two neighbours share
 *   one; within a template the pick prefers a game not seen before, then one without handle mode (a
 *   new player meets the swipe before its exception), then the fewest tags already shown.
 * - The rest (everything for a returning player): the shuffle, with the games seen in an earlier
 *   session moved after the unseen ones (never removed), each group spread so that no two
 *   neighbours share a template wherever the games allow it (`spreadTemplates`).
 * - A deep link's game goes first; the rest keep the order the seed gave them.
 * - The taste (step 20, `options.taste`: the moods and time the player picked on the mood-and-session
 *   screen) works inside the opening only, and only when it steers (`tasteSteers`: a mood picked, or
 *   only a couple of minutes): the templates still round-robin, but the round starts with the
 *   template whose best next card is best, and within a template the pick prefers (after unseen and
 *   no handle mode) more of the player's moods, then, with a couple of minutes, a `short` game. A
 *   returning player who picked something gets that opening too, over the games not seen before (the
 *   seen ones still come last). Without a taste nothing changes, for new and returning players alike.
 *
 * "Template" above means the order key (`orderKey`, step 21): an engine game's template, and one
 * shared key (`html5`) for every third-party build, so the rules hold whichever way a game entered.
 *
 * v1.2 step 3 (`crvarnt`): the spread counts template plus VARIANT (`variantKeyOf`: the order key, then
 * `:` and the game's variant, `@sap/shared` `variantKey`). Neighbours still differ by template wherever the
 * games allow; where they cannot (the games left are all one template), neighbours of that template differ
 * by variant wherever those allow (a runner that ducks between two plain ones). The opening still deals one
 * template per slot. A catalog without variants orders exactly as before.
 *
 * Nothing here is inferred about the player: the seen games move later on the device that saw them
 * (a freshness rule) and the taste is what the player said, used as said. Step 32 names that honestly:
 * the taste and the seen games are the player's, so an order shaped by them is `personalized` (the
 * default, `options.mode`), and the Settings screen's "Personalized feed" off asks for
 * `NON_PERSONALIZED`: the seed's shuffle for every player alike, as a first visit without picks gets it
 * (the variety opening, then the spread), with no taste and no seen games, whatever the options carry.
 * A deep link still puts its game first (the link is not the player's history). Step 25's ranked feed
 * is another `personalized` order and keeps this one a switch away (EU DSA, UK Children's Code).
 *
 * The merge with mMiner (2026-12-08): published Studio games (`studio`, `catalog/studioGames.ts`) are dealt apart from
 * the catalog, so they show without flooding it. The rules above order the catalog's games alone (for a seed the
 * catalog's order is the same with or without Studio games); then, after the opening (never in it: a first visit opens
 * on the curated catalog), every `STUDIO_EVERY`th card is a Studio game while there are any (`dealStudio`: positions 5,
 * 10, 15, ... counted from 0, one card in five, never two side by side), and when the catalog runs out the rest follow.
 * Among themselves the Studio games go unseen before seen (personalized only), each group in a shuffle of the seed on a
 * stream of its own (`STUDIO_SEED_SALT`), so every session meets other creators' games first, whatever their age. A deep
 * link's game still goes first, a Studio game too. The mood card's re-deal (`retasteOrder`) keeps the same rule.
 */
export const SHUFFLE_ALGO = 'shuffle-v1' satisfies FeedAlgo;
/** 2026-12-09, the feed's Stage 1: the same rules over a Thompson-sampled base instead of the plain shuffle (`thompson.ts`): the session had the games' records. */
export const THOMPSON_ALGO = 'thompson-v1' satisfies FeedAlgo;
/** The catalog's hand order, unchanged: the deterministic switch (`?order=hand`) for the e2e and the design lint. */
export const HAND_ALGO = 'hand' satisfies FeedAlgo;
/** Step 32: the Settings screen's "Personalized feed" off: nothing about the player shapes the order (the EU DSA and UK Children's Code want it kept). */
export const NON_PERSONALIZED = 'non-personalized' satisfies FeedModeName;
/** Step 32: the default: the player's picks and the games seen on this device shape the order. */
export const PERSONALIZED = 'personalized' satisfies FeedModeName;
/** How many cards the variety opening deals before the plain shuffle takes over. */
export const OPENING_SIZE = 5;
/** A player who has seen fewer catalog games than this (in earlier sessions) still gets the variety opening. */
export const NEW_PLAYER_SEEN = 5;
/** The merge with mMiner: after the opening, one card in this many is a published Studio game (while there are any). */
export const STUDIO_EVERY = 5;
/** The merge with mMiner: the Studio games' shuffle draws from the seed XOR this, a stream apart from the catalog's. */
export const STUDIO_SEED_SALT = 0x9e3779b9;

export type { FeedAlgo, FeedModeName, FeedOpeningName };

/** What the order reads of a game: the id and template, and when present its tags (moods), length, handle mode and whether it is a Studio game. */
export type OrderEntry = Pick<CatalogEntry, 'id' | 'template'> & Partial<Pick<CatalogEntry, 'tags' | 'handleMode' | 'length' | 'source' | 'variant' | 'studio' | 'remix' | 'creatorHandle' | 'added'>>;

/** The merge with mMiner: a published Studio game, dealt apart from the catalog (`dealStudio`). */
export const isStudioGame = (game: Pick<OrderEntry, 'studio'>): boolean => game.studio === true;

/** A new game by the house account leads everybody's feed and Home for this many days after it came in. */
export const HOUSE_NEW_DAYS = 14;
/** At most this many of them lead at once (the newest); an older one keeps its ordinary place. */
export const HOUSE_NEW_MAX = 3;

/**
 * The owner's rule of 2026-12-22 ("when a new game is published by Swipe And Play it gets shown to everyone"): the house
 * account's games that came in within `HOUSE_NEW_DAYS` days and that this player has not met in an earlier session, newest
 * first, at most `HOUSE_NEW_MAX`. A game made in Studio has its publish day (`added`); a catalog game has one when its
 * definition says so. They lead for every player alike: a first visit, a returning one, and with "Personalized feed" off
 * (which then counts no seen games, `seen` empty). A game dated a day ahead counts as today's (a clock a little behind).
 */
export function houseNews<T extends OrderEntry>(games: readonly T[], today: string, seen: Iterable<string> = []): T[] {
  const met = new Set(seen);
  const age = (game: T) => (game.added ? daysBetween(game.added, today) : null);
  return baseOf(games)
    .filter((game) => {
      if (game.creatorHandle !== HOUSE_HANDLE || game.remix || met.has(game.id)) return false;
      const days = age(game);
      return days !== null && days >= -1 && days < HOUSE_NEW_DAYS;
    })
    .sort((a, b) => (b.added ?? '').localeCompare(a.added ?? '') || byId(a, b))
    .slice(0, HOUSE_NEW_MAX);
}

/** Whether the card at `at` (counted from 0 over the whole order) is a Studio game's place: after the opening, every `STUDIO_EVERY`th. */
export const isStudioSlot = (at: number): boolean => at >= OPENING_SIZE && (at - OPENING_SIZE) % STUDIO_EVERY === 0;

/**
 * The merge with mMiner: `studio` dealt into `catalog`, both in their own order, the first card of the result being the
 * order's card `from`: a Studio game at every Studio place (`isStudioSlot`) while there are any, the catalog's games
 * everywhere else; when one list runs out the other's rest follows. Without Studio games, `catalog` as it is.
 */
export function dealStudio<T>(catalog: readonly T[], studio: readonly T[], from: number = 0): T[] {
  if (!studio.length) return catalog.slice();
  const out: T[] = [];
  let c = 0;
  let s = 0;
  while (c < catalog.length || s < studio.length) {
    if (s < studio.length && (c >= catalog.length || isStudioSlot(from + out.length))) {
      out.push(studio[s] as T);
      s += 1;
    } else {
      out.push(catalog[c] as T);
      c += 1;
    }
  }
  return out;
}

/**
 * Remix, rethought (the owner's rules, 2026-12-16): a remix reaches the main feed once somebody other than its maker liked it
 * (`remix.inFeed`, the server's; the face wall, its maker's page and their followers' see it from the start), and the deep
 * link's game always plays. Everything else passes as it is.
 */
export function feedRemixes<T extends OrderEntry>(games: readonly T[], first?: string): T[] {
  return games.filter((game) => !game.remix || game.remix.inFeed || game.id === first);
}

/** How many Studio places apart two remixes of one original stay at least (a Studio place is one card in `STUDIO_EVERY`). */
export const REMIX_SPREAD = 3;

/**
 * Remix, rethought: never two remixes of one original close together. The Studio order kept, a remix whose original one of
 * the last `REMIX_SPREAD - 1` placed remixes shares waits for the next place it fits; what never fits goes last, in order.
 */
export function spreadRemixes<T extends OrderEntry>(games: readonly T[]): T[] {
  const out: T[] = [];
  const waiting: T[] = [];
  const rootOf = (game: T | undefined): string | null => (game?.remix ? (game.remix.root ?? game.remix.of ?? game.id) : null);
  const fits = (game: T) => {
    const root = rootOf(game);
    if (root === null) return true;
    return !out.slice(-(REMIX_SPREAD - 1)).some((placed) => rootOf(placed) === root);
  };
  for (const game of games) {
    const ready = waiting.findIndex(fits);
    if (ready >= 0) out.push(...waiting.splice(ready, 1));
    if (fits(game)) out.push(game);
    else waiting.push(game);
  }
  while (waiting.length) {
    const ready = waiting.findIndex(fits);
    out.push(...waiting.splice(ready >= 0 ? ready : 0, 1));
  }
  return out;
}

/**
 * The merge with mMiner: the Studio games' own order for a seed: a shuffle on their own stream, unseen before seen.
 * 2026-12-09: with the games' records, Thompson-sampled on that stream instead (`thompson.ts`): a new creator game has a
 * wide draw, so it gets its trial; one players leave sinks.
 */
export function studioOrder<T extends OrderEntry>(games: readonly T[], seed: number, seen: ReadonlySet<string> = new Set(), stats?: GameStats | null): T[] {
  const random = mulberry32((seed ^ STUDIO_SEED_SALT) >>> 0);
  const shuffled = stats ? thompsonOrder(games, stats, random) : shuffle(games, random);
  return [...shuffled.filter((game) => !seen.has(game.id)), ...shuffled.filter((game) => seen.has(game.id))];
}

export type { Taste };

export interface OrderOptions {
  /** The session's seed (an unsigned 32-bit integer). */
  seed: number;
  /** Deals the variety opening first. */
  isNewPlayer: boolean;
  /** Games seen in earlier sessions: they come after the unseen ones. */
  seen?: Iterable<string>;
  /** A deep link's game: first, the rest in the seed's order. Ignored when it is not among the games. */
  first?: string;
  /** The player's picks (step 20): they shape the opening when they steer (`tasteSteers`). */
  taste?: Taste;
  /**
   * Step 32: `non-personalized` ignores `seen`, `taste` and `isNewPlayer` (every player gets a first
   * visit's order for the seed); `personalized` (the default) uses them.
   */
  mode?: FeedModeName;
  /**
   * 2026-12-09: the games' records (`thompson.ts`): the base the rules deal from is Thompson-sampled from them on the
   * seed's stream instead of shuffled. Not personal (every player's records alike), so kept when not personalized.
   */
  stats?: GameStats | null;
}

/** What the variety rules group a game by: its template, and its source when it has one (step 21). */
export type Keyed = { template: string; source?: string; variant?: string };

/**
 * The order key (step 21): the "template" the variety opening round-robins over and the spread keeps
 * apart. An engine game's is its template (step 17's rule, unchanged). Every third-party build
 * (`submitted` or `licensed`) shares one key, `THIRD_PARTY_TEMPLATE` (`html5`), whatever the entry's
 * own `template` field says: a build has no template of ours, the key is stable (it never depends on
 * the seed or the catalog's size) and it is the same value its events carry as `template`. So while
 * builds are few they act as a fourth template: a new player meets one among the first cards, and
 * two never sit side by side when the counts allow. Revisit (a key per category, say) once builds
 * outnumber a template's games; step 25's scored feed replaces this order anyway.
 */
export function orderKey(game: Keyed): string {
  return isThirdPartySource(game.source) ? THIRD_PARTY_TEMPLATE : game.template;
}

const keyOf = (game: Keyed | undefined): string | undefined => (game ? orderKey(game) : undefined);

/** v1.2 step 3: the order key plus the game's variant (`runner:duck`); the order key alone for a game without one. */
export function variantKeyOf(game: Keyed): string {
  return variantKey(orderKey(game), game.variant);
}

const variantOfGame = (game: Keyed | undefined): string | undefined => (game ? variantKeyOf(game) : undefined);

/** mulberry32: a tiny seeded PRNG (32-bit state), uniform in [0, 1). The same seed gives the same sequence everywhere. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A Fisher-Yates shuffle of a copy of `items`, drawing from `random`. */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const held = out[i] as T;
    out[i] = out[j] as T;
    out[j] = held;
  }
  return out;
}

/** After placing one of `template`, can the `rest` items still follow with no two neighbours alike? */
function canFollow(counts: ReadonlyMap<string, number>, template: string, rest: number): boolean {
  for (const [t, n] of counts) {
    // The rest must not start with `template` either: it gets one slot fewer.
    if (t === template ? n - 1 > Math.floor(rest / 2) : n > Math.ceil(rest / 2)) return false;
  }
  return true;
}

/**
 * Reorders `items` so that no two neighbours share a template (and the first differs from
 * `previous`) wherever the counts allow it, keeping the given order as the preference: each place
 * takes the first item that differs from the last one and still leaves an arrangement without
 * repeats. Where none exists (one template dominates), it places the most frequent other template,
 * which keeps the repeats to the minimum.
 *
 * v1.2 step 3: the template decided, WHICH of its games goes there counts the variant (`variantKeyOf`):
 * the variant with the most games of that template left (the earliest on a tie), and, when the card
 * before is of the same template (a repeat the counts force), another variant than its own
 * (`previousVariant` before the first) wherever one is left. Same-template neighbours then differ by
 * variant wherever the variants allow (the greedy "most frequent other" is optimal for one template).
 * Without variants every game of a template shares one variant key, so the pick is the game the rule
 * above picks: the order is exactly the one of before.
 */
export function spreadTemplates<T extends Keyed>(items: readonly T[], previous?: string, previousVariant?: string): T[] {
  const left = items.slice();
  const counts = new Map<string, number>();
  for (const item of left) counts.set(orderKey(item), (counts.get(orderKey(item)) ?? 0) + 1);
  const out: T[] = [];
  let last = previous;
  let lastVariant = previousVariant;
  while (left.length) {
    const rest = left.length - 1;
    let pick = left.findIndex((item) => orderKey(item) !== last && canFollow(counts, orderKey(item), rest));
    if (pick < 0) {
      let best = -1;
      for (let i = 0; i < left.length; i += 1) {
        const t = orderKey(left[i] as T);
        if (t === last) continue;
        if (best < 0 || (counts.get(t) ?? 0) > (counts.get(orderKey(left[best] as T)) ?? 0)) best = i;
      }
      pick = Math.max(0, best);
    }
    pick = variantPick(left, pick, last, lastVariant);
    const item = left.splice(pick, 1)[0] as T;
    counts.set(orderKey(item), (counts.get(orderKey(item)) ?? 1) - 1);
    out.push(item);
    last = orderKey(item);
    lastVariant = variantKeyOf(item);
  }
  return out;
}

/** v1.2 step 3: among the games of the template the spread chose (`left[pick]`'s), the one its variant rule wants (see `spreadTemplates`). */
function variantPick<T extends Keyed>(left: readonly T[], pick: number, last: string | undefined, lastVariant: string | undefined): number {
  const chosen = left[pick];
  if (!chosen) return pick;
  const template = orderKey(chosen);
  const same = left.filter((item) => orderKey(item) === template);
  const variants = new Map<string, number>();
  for (const item of same) variants.set(variantKeyOf(item), (variants.get(variantKeyOf(item)) ?? 0) + 1);
  if (variants.size < 2) return pick;
  const other = template === last ? same.filter((item) => variantKeyOf(item) !== lastVariant) : [];
  const pool = other.length ? other : same;
  let best = pool[0] as T;
  for (const item of pool) if ((variants.get(variantKeyOf(item)) ?? 0) > (variants.get(variantKeyOf(best)) ?? 0)) best = item;
  return left.indexOf(best);
}

/**
 * What a game costs under a taste (0 without one): the picked moods it lacks (100 each), then, with
 * only a couple of minutes, 10 when it is not `short`. Lower is better; `varietyOpening` weighs it
 * below unseen and handle mode and above the tags already shown (at most three).
 */
export function tasteCost(game: Pick<OrderEntry, 'tags' | 'length'>, taste: Taste | undefined): number {
  if (!tasteSteers(taste)) return 0;
  const picks = taste.moods.slice(0, TASTE_MOODS_MAX);
  const tags = game.tags ?? [];
  const missed = picks.filter((mood) => !tags.includes(mood)).length;
  return missed * 100 + (taste.time === SHORT_TIME && game.length !== 'short' ? 10 : 0);
}

/**
 * The variety opening: up to `size` games from `pool` (in preference order), one per template per
 * round, the templates in the order the pool first names them; no two neighbours share a template.
 * Within a template: unseen before seen, then no handle mode, then (step 20, a `taste` that steers)
 * more of the picked moods and, with a couple of minutes, a short game, then the fewest tags already
 * shown. With such a taste the templates go in the order of their best first card (ties: the pool's).
 * `previous` (v1.1 step 5): the order key of the card dealt just before the opening (the mood card's
 * re-deal continues an order): the opening's first card differs from it where the pool allows.
 */
export function varietyOpening<T extends OrderEntry>(pool: readonly T[], size: number = OPENING_SIZE, seen: ReadonlySet<string> = new Set(), taste?: Taste, previous?: string): T[] {
  const byTemplate = new Map<string, T[]>();
  for (const game of pool) {
    const list = byTemplate.get(orderKey(game));
    if (list) list.push(game);
    else byTemplate.set(orderKey(game), [game]);
  }
  const opening: T[] = [];
  const shown = new Set<string>();
  const base = (game: T) => (seen.has(game.id) ? 1_000_000 : 0) + (game.handleMode ? 100_000 : 0) + tasteCost(game, taste);
  const cost = (game: T) => base(game) + (game.tags ?? []).filter((tag) => shown.has(tag)).length;
  if (tasteSteers(taste)) {
    // The round starts with the template whose best card fits best; a stable sort keeps the pool's order for ties.
    const best = (games: T[]) => Math.min(...games.map(base));
    const ranked = [...byTemplate.entries()].sort(([, a], [, b]) => best(a) - best(b));
    byTemplate.clear();
    for (const [template, games] of ranked) byTemplate.set(template, games);
  }
  // The key before the opening holds back only while another key still has a game (it never empties the
  // opening). When it would have opened the round it goes second instead, as the server's `feed_next`
  // deals it (each slot takes the first key not dealt this round and unlike the card before).
  const before = previous !== undefined && [...byTemplate].some(([template, games]) => template !== previous && games.length > 0) ? previous : undefined;
  const keys = [...byTemplate.keys()];
  if (before !== undefined && keys[0] === before && keys.length > 1) {
    const order = [keys[1], keys[0], ...keys.slice(2)] as string[];
    const lists = new Map(byTemplate);
    byTemplate.clear();
    for (const key of order) byTemplate.set(key, lists.get(key) as T[]);
  }
  while (opening.length < size) {
    let added = false;
    for (const [template, games] of byTemplate) {
      if (opening.length >= size) break;
      const last = opening.length ? keyOf(opening[opening.length - 1]) : before;
      if (!games.length || last === template) continue;
      let best = 0;
      for (let i = 1; i < games.length; i += 1) if (cost(games[i] as T) < cost(games[best] as T)) best = i;
      const game = games.splice(best, 1)[0] as T;
      opening.push(game);
      for (const tag of game.tags ?? []) shown.add(tag);
      added = true;
    }
    if (!added) break;
  }
  return opening;
}

const byId = (a: OrderEntry, b: OrderEntry) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The games once each, sorted by id: the shuffle's base, whatever order they came in. */
function baseOf<T extends OrderEntry>(games: readonly T[]): T[] {
  const ids = new Set<string>();
  return games.filter((game) => (ids.has(game.id) ? false : (ids.add(game.id), true))).sort(byId);
}

/** `order` with the game `id` moved to the front (unchanged when it is not there). */
export function linkFirst<T extends OrderEntry>(order: readonly T[], id: string): T[] {
  const at = order.findIndex((game) => game.id === id);
  if (at <= 0) return order.slice();
  return [order[at] as T, ...order.slice(0, at), ...order.slice(at + 1)];
}

/** The feed order for a session: see the module comment. Every game exactly once. */
export function orderFeed<T extends OrderEntry>(games: readonly T[], given: OrderOptions): T[] {
  // Step 32: not personalized: nothing about the player, the same order for everyone with this seed.
  const options: OrderOptions =
    given.mode === NON_PERSONALIZED
      ? { seed: given.seed, isNewPlayer: true, ...(given.first !== undefined ? { first: given.first } : {}), ...(given.stats ? { stats: given.stats } : {}) }
      : given;
  // The merge with mMiner: the catalog's games alone go through the rules below; the Studio games are dealt in after.
  const base = baseOf(games);
  const catalog = base.filter((game) => !isStudioGame(game));
  const random = mulberry32(options.seed);
  const shuffled = options.stats ? thompsonOrder(catalog, options.stats, random) : shuffle(catalog, random);
  const seen = new Set(options.seen ?? []);
  // A returning player's taste opening draws on the games not seen before only (the seen ones stay last).
  const opening = options.isNewPlayer
    ? varietyOpening(shuffled, OPENING_SIZE, seen, options.taste)
    : tasteSteers(options.taste)
      ? varietyOpening(
          shuffled.filter((game) => !seen.has(game.id)),
          OPENING_SIZE,
          seen,
          options.taste,
        )
      : [];
  const taken = new Set(opening.map((game) => game.id));
  const fresh = spreadTemplates(
    shuffled.filter((game) => !taken.has(game.id) && !seen.has(game.id)),
    keyOf(opening[opening.length - 1]),
    variantOfGame(opening[opening.length - 1]),
  );
  const before = fresh.length ? fresh : opening;
  const old = spreadTemplates(
    shuffled.filter((game) => !taken.has(game.id) && seen.has(game.id)),
    keyOf(before[before.length - 1]),
    variantOfGame(before[before.length - 1]),
  );
  const order = dealStudio(
    [...opening, ...fresh, ...old],
    spreadRemixes(studioOrder(feedRemixes(base.filter(isStudioGame), options.first), options.seed, seen, options.stats)),
  );
  return options.first ? linkFirst(order, options.first) : order;
}

/**
 * 2026-12-09: each game's Thompson draw for a seed, exactly the draws `orderFeed` dealt from (the catalog's games on the
 * seed's stream, the Studio games on theirs, each in id order). The steering during the visit (`steer.ts`) re-ranks by
 * them. Empty without records.
 */
export function orderScores(games: readonly OrderEntry[], seed: number, stats: GameStats | null | undefined): Map<string, number> {
  if (!stats) return new Map();
  const base = baseOf(games);
  const ids = (list: readonly OrderEntry[]) => list.map((game) => game.id);
  return new Map([
    ...sampleScores(ids(base.filter((game) => !isStudioGame(game))), stats, mulberry32(seed)),
    ...sampleScores(ids(base.filter(isStudioGame)), stats, mulberry32((seed ^ STUDIO_SEED_SALT) >>> 0)),
  ]);
}

/** What `retasteOrder` needs of the player besides the order: the games seen before and whether the opening is a new player's. */
export interface RetasteOptions {
  seen?: Iterable<string>;
  /** A new player's re-deal draws on every game not dealt yet; a returning player's on the unseen ones (as `orderFeed`). Default true. */
  isNewPlayer?: boolean;
}

/**
 * v1.1 step 5 (`socmood`): an order dealt without a taste, re-dealt once the feed's mood card is
 * answered after `at` cards. The cards before it keep their places; the opening's remaining slots
 * (`OPENING_SIZE - at`) take the variety opening under the taste over the games not dealt yet (a new
 * player's: all of them; a returning player's: the unseen ones), its first card of another key than
 * the card before where the pool allows; the rest keep their order, spread again after it (unseen
 * before seen). The same rule as the server's `feed_next`, whose picks steer the positions below its
 * `opening_size` (5) only: the device and the ranked feed agree on which cards the answer can move.
 * Without a taste that steers, or with the card at or past the opening's end, the order is unchanged.
 * The merge with mMiner: the Studio games after the card keep their own order and are dealt back in at the Studio
 * places (`dealStudio`), so the re-dealt opening stays the catalog's and no Studio game comes earlier than before.
 */
export function retasteOrder<T extends OrderEntry>(order: readonly T[], at: number, taste: Taste | undefined, options: RetasteOptions = {}): T[] {
  const slots = OPENING_SIZE - at;
  if (!tasteSteers(taste) || at < 0 || slots <= 0 || at >= order.length) return order.slice();
  const seen = new Set(options.seen ?? []);
  const head = order.slice(0, at);
  const after = order.slice(at);
  const studio = after.filter(isStudioGame);
  const rest = after.filter((game) => !isStudioGame(game));
  const pool = options.isNewPlayer === false ? rest.filter((game) => !seen.has(game.id)) : rest;
  const opening = varietyOpening(pool, slots, seen, taste, keyOf(head[head.length - 1]));
  const taken = new Set(opening.map((game) => game.id));
  const left = rest.filter((game) => !taken.has(game.id));
  const last = (list: readonly T[]) => list[list.length - 1];
  const fresh = spreadTemplates(
    left.filter((game) => !seen.has(game.id)),
    keyOf(last(opening) ?? last(head)),
    variantOfGame(last(opening) ?? last(head)),
  );
  const old = spreadTemplates(
    left.filter((game) => seen.has(game.id)),
    keyOf(last(fresh) ?? last(opening) ?? last(head)),
    variantOfGame(last(fresh) ?? last(opening) ?? last(head)),
  );
  return [...head, ...dealStudio([...opening, ...fresh, ...old], studio, at)];
}

/** Which opening a player gets: `variety` while fewer than `NEW_PLAYER_SEEN` of these games were seen in earlier sessions. */
export function openingFor(games: readonly OrderEntry[], seen: Iterable<string>): FeedOpeningName {
  return seenAmong(games, seen) < NEW_PLAYER_SEEN ? 'variety' : 'returning';
}

/** How many of `games` are among the `seen` ids. */
export function seenAmong(games: readonly OrderEntry[], seen: Iterable<string>): number {
  const ids = new Set(seen);
  return new Set(games.filter((game) => ids.has(game.id)).map((game) => game.id)).size;
}

/**
 * A short fingerprint of the catalog as published (its ids in index order): FNV-1a 32-bit, 8 hex
 * characters. It names the catalog version an order was drawn from in `feed-order`.
 */
export function catalogHash(games: readonly Pick<OrderEntry, 'id'>[]): string {
  const text = games.map((game) => game.id).join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
