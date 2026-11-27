/**
 * v2.0 step 20 (`e2catlg`): the rebuilt catalog's rules as plain data and pure functions, behind their OWN door
 * (`@sap/shared/catalog-v2`, never the index: the main bundle must not carry the gated catalog). The catalog form writes the
 * gated index with them (`tools/catalog-form` `deckCatalog.ts`) and the feed's lazy gated chunk reads it with them
 * (`apps/web/src/catalog/v2.ts`). Nothing here runs in the live feed until the owner turns the gate on.
 *
 * - The index (`CatalogV2Index`): the first-party decks, the v1 games that play converted under their own ids, the Classic
 *   shelf and the retirement list.
 * - The exploration slot on the device (`explorePositions`, `dealExplore`): new decks are trial games, dealt one a slot every
 *   5th to 8th card after the opening, as the server's `feed_next` deals trial games (`private.explore_positions`, the gaps
 *   of `private.rank_config` `explore_gap_min`/`explore_gap_max`); the server deals them itself once they are rows of
 *   `public.games` with no score yet.
 * - Retirement by hold rate with a sunset date (`nextSunsets`, `sunsetState`): a game that has had its plays and holds
 *   under the bar gets a sunset date some days ahead, keeps it while it stays under, loses it if it recovers, and leaves the
 *   feed's deal on that day (a link, Saved, the profile and the Classic shelf still open it). The mechanism only: no live
 *   data feeds it yet (the owner's query is in `docs/engine-v2/README.md` "What step 20 built").
 */

/** The first three templates (v1.0's): their games keep a Classic shelf in Discover. */
export const CLASSIC_TEMPLATES = ['runner', 'tap-timing', 'flick'] as const;

/** A deck's line in the gated index (the feed's `CatalogEntry` plus what the gate reads). */
export interface CatalogV2Deck {
  id: string;
  source: 'engine';
  /** `@sap/deck` `deckTemplateKey`: `deck-<first card's kind>` (the feed's grouping key). */
  template: string;
  category: string;
  /** Every card's kind, in order. */
  kinds: string[];
  /** Where it counts in the catalog: its first card's kind, or `mixed`. */
  shelf: string;
  title: string;
  creator: string;
  creatorHandle: string;
  tags: string[];
  length: 'short' | 'medium';
  /** The deck JSON, root-relative on the feed origin (`/catalog/v2/<id>.json`). */
  url: string;
  /** The pack it wears. */
  pack: string;
  /** The UTC day it entered the catalog. */
  entered: string;
  /** The Lite template's knobs: the dials Lite shows for it (the rest is Studio's). */
  lite: string[];
  /**
   * The deck media step: its media as a v1 game's index line names them (root-relative under the gated folder): the form's
   * drawn poster, the clips recorded from real play (MP4 first) and their still, the clip's seconds. The card and the tiles
   * read them through the media resolver (the gated `media.json` maps them to R2).
   */
  preview?: { poster?: string; clip?: string; clips?: string[]; still?: string; seconds?: number };
}

export interface Sunset {
  id: string;
  /** The UTC day the hold rate was first seen under the bar. */
  since: string;
  /** The UTC day it leaves the feed's deal. */
  sunset: string;
  /** The hold rate that set it (holds over plays, 3 decimals). */
  holdRate: number;
}

export interface RetireRules {
  /** Plays before a hold rate counts (fewer: no verdict). */
  minPlays: number;
  /** A hold rate under this sets a sunset. */
  holdRateBelow: number;
  /** Days from the first verdict to the sunset. */
  sunsetDays: number;
  /** Days after a game entered the catalog when it cannot get a sunset (its trial). */
  graceDays: number;
}

/**
 * PROVISIONAL (v2.0 step 20, the owner may change them): 200 plays, a hold rate under 25 % (the creator stats' own "under
 * 25 %" advice, `docs/metrics.md`), 14 days' notice, 28 days' grace for a new game.
 */
export const RETIRE_RULES: RetireRules = { minPlays: 200, holdRateBelow: 0.25, sunsetDays: 14, graceDays: 28 };

export interface CatalogV2Index {
  v: 2;
  /** The build flag that turns the gate on (a reminder in the file). */
  gate: string;
  games: CatalogV2Deck[];
  /** The v1 engine games of the catalog that convert (`@sap/deck/convert`): with the gate on they play on the v2 runtime under their own ids. */
  converted: string[];
  /** The Classic shelf: the catalog games of the first three templates, in hand order. */
  classic: string[];
  retire: { rules: RetireRules; sunsets: Sunset[] };
}

/** A game's plays and holds (`hold-20s` over `play-start`), from the owner's query of `public.game_scores`. */
export interface GameHold {
  id: string;
  plays: number;
  holds: number;
}

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` plus `days`. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Holds over plays, or null below the rules' plays. */
export function holdRate(stat: GameHold, rules: RetireRules = RETIRE_RULES): number | null {
  if (stat.plays < rules.minPlays || stat.plays <= 0) return null;
  return Math.max(0, Math.min(1, stat.holds / stat.plays));
}

/**
 * The sunsets after today's figures: a game under the bar keeps the sunset it has, or gets one `sunsetDays` from today;
 * a game at or over the bar loses its sunset (it recovered); a game without enough plays, or still in its grace after
 * it entered (`entered`, by id), keeps what it had. A retired game (its sunset passed) stays retired. Sorted by id.
 */
export function nextSunsets(previous: readonly Sunset[], stats: readonly GameHold[], today: string, entered: Readonly<Record<string, string>> = {}, rules: RetireRules = RETIRE_RULES): Sunset[] {
  const out = new Map(previous.map((s) => [s.id, s]));
  for (const stat of stats) {
    const had = out.get(stat.id);
    if (had && had.sunset <= today) continue;
    const rate = holdRate(stat, rules);
    if (rate === null) continue;
    const since = entered[stat.id];
    if (since !== undefined && daysBetween(since, today) < rules.graceDays) continue;
    if (rate < rules.holdRateBelow) {
      if (!had) out.set(stat.id, { id: stat.id, since: today, sunset: addDays(today, rules.sunsetDays), holdRate: Math.round(rate * 1000) / 1000 });
    } else if (had) out.delete(stat.id);
  }
  return [...out.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type SunsetState = 'live' | 'sunsetting' | 'retired';

/** Where a game stands on `today`: no sunset (live), a sunset ahead, or its sunset reached (retired). */
export function sunsetState(id: string, sunsets: readonly Sunset[], today: string): SunsetState {
  const s = sunsets.find((x) => x.id === id);
  if (!s) return 'live';
  return s.sunset <= today ? 'retired' : 'sunsetting';
}

/** The ids retired on `today`. */
export function retiredIds(sunsets: readonly Sunset[], today: string): Set<string> {
  return new Set(sunsets.filter((s) => s.sunset <= today).map((s) => s.id));
}

/** The exploration slot's gaps, as `private.rank_config` sets them on the server (every 5th to 8th card). */
export const EXPLORE_GAP = { min: 5, max: 8 } as const;
/** The device's opening, as the feed's (`OPENING_SIZE`): no exploration slot inside it. */
export const EXPLORE_AFTER = 5;

/** FNV-1a over a string, 32 bits. */
function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * The exploration slots up to `upto` (inclusive) for a session's seed: the first `EXPLORE_GAP.min` to `max` cards after
 * the opening's start, so never inside the opening, then one every 5 to 8 cards (the server's rule with a hash of its own).
 */
export function explorePositions(seed: number, upto: number): number[] {
  const span = EXPLORE_GAP.max - EXPLORE_GAP.min + 1;
  const out: number[] = [];
  let at = EXPLORE_AFTER - EXPLORE_GAP.min;
  for (let k = 1; ; k += 1) {
    at += EXPLORE_GAP.min + (fnv(`${seed}:explore:${k}`) % span);
    if (at > upto) return out;
    out.push(at);
  }
}

/**
 * The feed with the trial games dealt into the exploration slots: `ordered` keeps its order, the trial games (in a seeded
 * order) take a slot each; once the ordered games run out, the trial games left follow one after another.
 */
export function dealExplore<T>(ordered: readonly T[], trial: readonly T[], seed: number): T[] {
  if (!trial.length) return [...ordered];
  const queue = [...trial].map((t, i) => ({ t, k: fnv(`${seed}:trial:${i}`) })).sort((a, b) => a.k - b.k).map((x) => x.t);
  const slots = new Set(explorePositions(seed, ordered.length + trial.length));
  const out: T[] = [];
  let i = 0;
  while (i < ordered.length || queue.length) {
    if ((slots.has(out.length) || i >= ordered.length) && queue.length) out.push(queue.shift() as T);
    else out.push(ordered[i++] as T);
  }
  return out;
}
