import { bestCountsOf, keptCountOf, type Deck, type Unlock } from '@sap/deck';

/**
 * The player's progress in one game (v2.0 step 21, `e2progr`; the stickers are `@sap/deck` `progress.ts`). A run starts FROM a
 * `RunProgress` (the bests before it, the furthest level ever reached, the level it starts on) and the device keeps a
 * `StoredProgress` per game, updated when a run of play is over (never by a preview). The simulation reads only what it is
 * given, so a run is still its seed, its input log and, since this step, the progress it started from (`Replay.progress`).
 *
 * Where it is kept: the page that plays gives the player a `ProgressStore` (the game origin's storage under
 * `sap:progress:<deck id>`, an exported game's own page); a store that cannot be read or written (a sandboxed page with an
 * opaque origin, a private window) keeps it for the page's life only. The profile's bests stay the host's (`sap:over`).
 */
export interface RunProgress {
  /** The bests before this run, per count (a daily game's: of that day). */
  bests?: Readonly<Record<string, number>>;
  /** The best of the kept count over every run (a daily game's bests start again each day; its unlocks do not). */
  top?: number;
  /** The furthest card index any run has entered. */
  furthest?: number;
  /** The card index this run starts on (Levels). */
  level?: number;
}

/** What a device keeps of one game. */
export interface StoredProgress {
  v: 1;
  bests: Record<string, number>;
  top: number;
  furthest: number;
  level: number;
  /** The runs of play counted. */
  runs: number;
  /** A daily game's day the bests and the level are of. */
  day?: string;
}

/** A run's end as the simulation saw it: each kept count's highest value, the furthest card entered, the card it ended on, and whether it won. */
export interface RunEnd {
  peaks: Readonly<Record<string, number>>;
  furthest: number;
  card: number;
  won: boolean;
}

export interface ProgressStore {
  read(): unknown;
  write(value: StoredProgress): void;
}

export const PROGRESS_KEY_PREFIX = 'sap:progress:';
export const progressKey = (deckId: string) => `${PROGRESS_KEY_PREFIX}${deckId}`;

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const whole = (n: unknown, fallback = 0) => (isCount(n) ? Math.max(0, Math.floor(n)) : fallback);

/** A stored value read back, or null when it is not one (a hand-edited key never breaks a game). */
export function parseProgress(value: unknown): StoredProgress | null {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (typeof v !== 'object' || v === null || (v as { v?: unknown }).v !== 1) return null;
  const o = v as Record<string, unknown>;
  const bests: Record<string, number> = {};
  if (typeof o.bests === 'object' && o.bests !== null) for (const [k, n] of Object.entries(o.bests as Record<string, unknown>)) if (isCount(n)) bests[k] = n;
  return { v: 1, bests, top: isCount(o.top) ? o.top : 0, furthest: whole(o.furthest), level: whole(o.level), runs: whole(o.runs), ...(typeof o.day === 'string' ? { day: o.day } : {}) };
}

/** What a run of `deck` starts from, given what the device kept (`day`: a daily game's day; a new day starts its bests and level again). */
export function runProgressOf(deck: Deck, stored: StoredProgress | null, day = ''): RunProgress {
  if (!stored) return {};
  const fresh = Boolean(deck.daily) && stored.day !== day;
  const level = deck.progress?.levels && !fresh ? Math.min(stored.level, deck.cards.length - 1) : 0;
  return { bests: fresh ? {} : { ...stored.bests }, top: stored.top, furthest: Math.min(stored.furthest, deck.cards.length - 1), level };
}

/** The device's progress after a run of play that ended as `end` (from `before`, null the first time). */
export function progressAfter(deck: Deck, before: StoredProgress | null, end: RunEnd, day = ''): StoredProgress {
  const fresh = !before || (Boolean(deck.daily) && before.day !== day);
  const bests: Record<string, number> = fresh ? {} : { ...before.bests };
  for (const id of bestCountsOf(deck)) {
    const peak = end.peaks[id];
    if (peak !== undefined && (bests[id] === undefined || peak > (bests[id] as number))) bests[id] = peak;
  }
  const kept = keptCountOf(deck);
  const peak = kept ? end.peaks[kept.id] : undefined;
  const top = Math.max(before?.top ?? 0, peak ?? 0);
  // Levels: a run lost on a card goes on from that card next time; a game won begins again at level 1.
  const level = deck.progress?.levels ? (end.won ? 0 : Math.max(0, end.card)) : 0;
  return { v: 1, bests, top, furthest: Math.max(before?.furthest ?? 0, end.furthest), level, runs: (before?.runs ?? 0) + 1, ...(deck.daily ? { day } : {}) };
}

/** An unlock is met by this progress (its best by the all-time top of the kept count, its level by the furthest card entered). */
export function unlockMet(unlock: Unlock, p: Pick<RunProgress, 'top' | 'furthest'>): boolean {
  if (unlock.best !== undefined) return (p.top ?? 0) >= unlock.best;
  if (unlock.level !== undefined) return (p.furthest ?? 0) + 1 >= unlock.level;
  return true;
}

/** The things still waiting for their unlock in a run that starts from `p`. */
export function lockedThings(deck: Deck, p: RunProgress | undefined): Set<string> {
  const out = new Set<string>();
  for (const u of deck.progress?.unlocks ?? []) if (!unlockMet(u, p ?? {})) out.add(u.thing);
  return out;
}

/** A store in memory (tests, and a page whose storage throws). */
export function memoryProgress(start: unknown = null): ProgressStore & { value: unknown } {
  const store = {
    value: start,
    read: () => store.value,
    write: (next: StoredProgress) => void (store.value = next),
  };
  return store;
}

/**
 * The page's store for one game: `storage` (the page's `localStorage`) under `sap:progress:<deck id>`, read and written in a
 * try (an opaque origin throws on the very access); when it cannot be used the progress lives in memory for the page's life.
 */
export function storageProgress(deckId: string, storage: () => Storage | null): ProgressStore {
  const memory = memoryProgress();
  const key = progressKey(deckId);
  let usable = true;
  return {
    read() {
      if (usable) {
        try {
          const s = storage();
          if (s) return s.getItem(key) ?? memory.value;
        } catch {
          usable = false;
        }
      }
      return memory.value;
    },
    write(value) {
      memory.write(value);
      if (!usable) return;
      try {
        storage()?.setItem(key, JSON.stringify(value));
      } catch {
        usable = false;
      }
    },
  };
}

