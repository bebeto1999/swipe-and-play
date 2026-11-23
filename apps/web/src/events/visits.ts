import { flag, type AppFlow, type ArrivalSource, type EventDataMap, type FeedSlot, type SapEvent, type VariantArm } from '@sap/shared';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';
import { SKIP_UNDER_MS } from '../perf/perf';
import type { Tracker } from './track';

/**
 * Visits (step 16): the signals about coming back and moving on.
 * - `app-open`, once per app open: a first visit on this device, or a return with the whole days
 *   since the last open (`VISIT_KEY` keeps the time of the last open, nothing else).
 * - The feed's card visits (`createVisitSignals`): `impression` when a card settles on screen, `skip`
 *   when it is left without Play (with `under1s`, the strong no), `return` when the card's game was
 *   seen in an earlier session (`SEEN_KEY` keeps when each game was last seen and whether it was
 *   played, for the newest `SEEN_MAX` games: nothing about the visitor).
 */
export const VISIT_KEY = 'sap:visit';
export const SEEN_KEY = 'sap:seen';
export const SEEN_MAX = 300;
export const DAY_MS = 86_400_000;

/** Whole days from `from` to `to` (0 on the same day or for a clock that went back). */
export const daysBetween = (from: number, to: number): number => Math.max(0, Math.floor((to - from) / DAY_MS));

function readJson(storage: KeyValueStore | null, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: KeyValueStore | null, key: string, value: unknown) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // A full or refused store: the next open counts as a first visit, no harm.
  }
}

const opened = new WeakSet<object>();

export interface AppOpenOptions {
  /** The guest was made on this page load (`isNewGuest()`): nothing says the device was here before. */
  newGuest: boolean;
  /** The guest's home in the swipe-versus-grid test (step 18), carried on the event when known. */
  arm?: VariantArm;
  /** How the visitor arrived, when the link said so (step 29: `share`, a link shared from a card's rail). */
  from?: ArrivalSource;
  /** v1.1 step 5: the build's onboarding flow (`taste-card`), carried on the event so time to first play compares across flows. */
  flow?: AppFlow;
  storage?: KeyValueStore | null;
  now?: () => number;
}

/** Tracks `app-open` once for this tracker (one tracker per app open; React's development double effects are ignored). */
export function trackAppOpen(tracker: Pick<Tracker, 'track'>, options: AppOpenOptions): SapEvent | null {
  if (opened.has(tracker)) return null;
  opened.add(tracker);
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const now = (options.now ?? Date.now)();
  const stored = readJson(storage, VISIT_KEY) as { last?: unknown } | null;
  const last = typeof stored?.last === 'number' && Number.isFinite(stored.last) ? stored.last : null;
  const data: EventDataMap['app-open'] = options.newGuest && last === null ? { visit: 'first' } : last === null ? { visit: 'return' } : { visit: 'return', daysSince: daysBetween(last, now) };
  writeJson(storage, VISIT_KEY, { last: now });
  return tracker.track('app-open', { ...data, ...(options.arm ? { arm: options.arm } : {}), ...(options.from ? { from: options.from } : {}), ...(options.flow ? { flow: options.flow } : {}) });
}

export interface SeenGames {
  /** The game is on screen: when it was seen in an earlier session (before `since`), how long ago and whether it was played; null otherwise. */
  visit(gameId: string): EventDataMap['return'] | null;
  /** The game was played. */
  played(gameId: string): void;
}

export interface SeenGamesOptions {
  storage?: KeyValueStore | null;
  now?: () => number;
  /** When this session began (epoch ms): a game last seen before it is a return. */
  since: number;
  max?: number;
}

/**
 * The ids of the games this device has seen (`SEEN_KEY`), least recently seen first; empty without
 * storage or a readable record. Step 17's feed order reads it once per session: those games move later.
 */
export function readSeenGames(storage: KeyValueStore | null = safeLocalStorage()): string[] {
  const stored = readJson(storage, SEEN_KEY);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return [];
  const games: [string, number][] = [];
  for (const [id, value] of Object.entries(stored as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === 'number') games.push([id, value[0]]);
  }
  return games.sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

/** The games this device has seen: `{ [gameId]: [lastSeenAt, played 0 | 1] }` in `SEEN_KEY`, the newest `max`. */
export function createSeenGames(options: SeenGamesOptions): SeenGames {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const now = options.now ?? Date.now;
  const max = options.max ?? SEEN_MAX;
  let games: Map<string, [number, 0 | 1]> | null = null;
  const load = () => {
    if (games) return games;
    games = new Map();
    const stored = readJson(storage, SEEN_KEY);
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [id, value] of Object.entries(stored as Record<string, unknown>)) {
        if (Array.isArray(value) && typeof value[0] === 'number') games.set(id, [value[0], value[1] === 1 ? 1 : 0]);
      }
    }
    return games;
  };
  const save = () => {
    const all = load();
    if (all.size > max) {
      const oldest = [...all.entries()].sort((a, b) => a[1][0] - b[1][0]).slice(0, all.size - max);
      for (const [id] of oldest) all.delete(id);
    }
    writeJson(storage, SEEN_KEY, Object.fromEntries(all));
  };
  return {
    visit(gameId) {
      const all = load();
      const before = all.get(gameId);
      const at = now();
      all.set(gameId, [at, before?.[1] ?? 0]);
      save();
      if (!before || before[0] >= options.since) return null;
      return { daysSince: daysBetween(before[0], at), played: flag(before[1] === 1) };
    },
    played(gameId) {
      const all = load();
      const before = all.get(gameId);
      if (before?.[1] === 1) return;
      all.set(gameId, [before?.[0] ?? now(), 1]);
      save();
    },
  };
}

/** A card the feed can visit. */
export interface VisitEntry {
  id: string;
  template: string;
}

/** Step 25: why the ranked feed dealt a card (its `impression` carries both). */
export interface VisitRank {
  slot: FeedSlot;
  score?: number;
}

/** A score as an impression carries it: four decimals, never negative. */
export const impressionScore = (score: number): number => Math.max(0, Math.round(score * 10_000) / 10_000);

export interface VisitSignals {
  /**
   * The card at `position` settled on screen (null: the closing card): the previous visit ends, this one
   * begins. A repeat for the open visit is ignored. `rank` (step 25): the ranked feed's slot and score.
   */
  settle(entry: VisitEntry | null, position: number, warm: boolean, rank?: VisitRank): void;
  /** Listens for `play-start` on the tracker (a played visit is no skip); returns the way to stop. */
  listen(): () => void;
  /** The feed goes: the open visit ends as a leave. */
  close(): void;
}

export interface VisitSignalsOptions {
  seen?: SeenGames;
  /** The visit clock, ms; `Date.now` by default. */
  now?: () => number;
}

export function createVisitSignals(tracker: Pick<Tracker, 'track' | 'subscribe' | 'startedAt'>, options: VisitSignalsOptions = {}): VisitSignals {
  const now = options.now ?? Date.now;
  const seen = options.seen ?? createSeenGames({ since: tracker.startedAt });
  let visit: { entry: VisitEntry; position: number; at: number; played: boolean } | null = null;

  const end = () => {
    const left = visit;
    visit = null;
    if (!left || left.played) return;
    const ms = Math.max(0, now() - left.at);
    tracker.track('skip', { seconds: Math.round(ms / 100) / 10, under1s: flag(ms < SKIP_UNDER_MS) }, { game: left.entry.id, template: left.entry.template });
  };

  return {
    settle(entry, position, warm, rank) {
      if (entry && visit && visit.entry.id === entry.id && visit.position === position) return;
      end();
      if (!entry) return;
      visit = { entry, position, at: now(), played: false };
      const context = { game: entry.id, template: entry.template };
      const ranked = rank ? { slot: rank.slot, ...(rank.score !== undefined && Number.isFinite(rank.score) ? { score: impressionScore(rank.score) } : {}) } : {};
      tracker.track('impression', { position, warm: flag(warm), ...ranked }, context);
      const back = seen.visit(entry.id);
      if (back) tracker.track('return', back, context);
    },
    listen() {
      return tracker.subscribe((event) => {
        if (event.name !== 'play-start' || !event.game) return;
        if (visit?.entry.id === event.game) visit.played = true;
        seen.played(event.game);
      });
    },
    close: end,
  };
}
