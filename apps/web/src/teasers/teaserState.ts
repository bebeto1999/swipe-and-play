import { createContext, useSyncExternalStore } from 'react';
import { TEASER_CHECK_HOURS, TEASER_MEDIA_RULES, type TeaserCreator, type TeaserRow } from '@sap/shared/teasers';
import type { TakenClip } from '../game/clip';
import type { TeasersSource } from './teaserSource';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": what the app holds about teasers on this device. The runs of the
 * creator's own games kept in this session (the maker's "My last run"), the teasers seen on this device (the circles'
 * ring), and the app's actions (the maker and the viewer are the app's sheets, opened from Home's circles and from a
 * result card's "Use for my teaser").
 */

// ---------- the creator's last runs, in this session only ----------

/** Runs kept at most (a clip is a few MB, held in memory only: never stored). */
export const LAST_RUNS_KEPT = 2;

const runs = new Map<string, TakenClip>();
const runListeners = new Set<() => void>();
let runsVersion = 0;

/** Whether a kept clip is one a teaser may be made of (the server's rules, `TEASER_MEDIA_RULES.clip`). */
export function teaserClipOk(clip: TakenClip | null | undefined): clip is TakenClip {
  if (!clip) return false;
  const rules = TEASER_MEDIA_RULES.clip;
  return clip.ms >= rules.minMs && clip.ms <= rules.maxMs && clip.blob.size > 0 && clip.blob.size <= rules.maxBytes;
}

/** A run of the creator's own game, as the result card took it: the newest per game, the last two games. */
export function keepRun(game: string, clip: TakenClip): void {
  if (!teaserClipOk(clip)) return;
  runs.delete(game);
  runs.set(game, clip);
  while (runs.size > LAST_RUNS_KEPT) {
    const oldest = runs.keys().next().value;
    if (oldest === undefined) break;
    runs.delete(oldest);
  }
  runsVersion += 1;
  for (const listener of [...runListeners]) listener();
}

export function lastRun(game: string | null | undefined): TakenClip | null {
  return game ? (runs.get(game) ?? null) : null;
}

function onRuns(listener: () => void): () => void {
  runListeners.add(listener);
  return () => runListeners.delete(listener);
}

/** The kept run of a game (re-renders when one is kept). */
export function useLastRun(game: string | null | undefined): TakenClip | null {
  useSyncExternalStore(onRuns, () => runsVersion, () => runsVersion);
  return lastRun(game);
}

/** Tests: a fresh session. */
export function forgetRunsForTests(): void {
  runs.clear();
  runsVersion += 1;
}

// ---------- seen on this device ----------

/** The device's seen teasers: id -> when (ms), kept 48 hours (a teaser shows 24). */
export const TEASERS_SEEN_KEY = 'sap:teasers-seen';
const SEEN_KEEP_MS = TEASER_CHECK_HOURS * 60 * 60 * 1000;

export interface TeaserSeenStore {
  has(id: string): boolean;
  mark(id: string): void;
  subscribe(listener: () => void): () => void;
  version(): number;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function teaserSeenStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(), now: () => number = Date.now): TeaserSeenStore {
  let seen: Record<string, number> | null = null;
  let version = 0;
  const listeners = new Set<() => void>();
  const load = (): Record<string, number> => {
    if (seen) return seen;
    seen = {};
    try {
      const parsed = JSON.parse(storage?.getItem(TEASERS_SEEN_KEY) ?? '{}') as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const floor = now() - SEEN_KEEP_MS;
        for (const [id, at] of Object.entries(parsed as Record<string, unknown>)) if (typeof at === 'number' && at > floor) seen[id] = at;
      }
    } catch {
      // A broken entry: nothing seen.
    }
    return seen;
  };
  return {
    has: (id) => id in load(),
    mark(id) {
      const all = load();
      if (id in all) return;
      all[id] = now();
      try {
        storage?.setItem(TEASERS_SEEN_KEY, JSON.stringify(all));
      } catch {
        // A private window: seen for this visit only.
      }
      version += 1;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}

/** Re-renders with the seen store. */
export function useSeen(store: TeaserSeenStore | null): TeaserSeenStore | null {
  const none = () => () => undefined;
  const zero = () => 0;
  useSyncExternalStore(store ? store.subscribe : none, store ? store.version : zero, store ? store.version : zero);
  return store;
}

/** A creator's ring goes quiet once every teaser of theirs was seen on this device. */
export const allSeen = (teasers: readonly TeaserRow[], seen: TeaserSeenStore | null): boolean => teasers.length > 0 && teasers.every((t) => seen?.has(t.id) === true);

/** Where the viewer starts in a creator's teasers: their first one not seen yet (all seen: the first). */
export function firstUnseen(creator: TeaserCreator, seen: TeaserSeenStore | null): number {
  const at = creator.teasers.findIndex((t) => seen?.has(t.id) !== true);
  return at < 0 ? 0 : at;
}

// ---------- the app's actions ----------

/** The signed-in account with a handle (the server reads the band from the database again). */
export interface TeaserAccount {
  handle: string;
  /** 16 and over by the device's word: only then a face and voice. */
  adult: boolean;
  /** The drawn avatar (the "Your teaser" circle). */
  avatar?: string;
  /**
   * The games this account may tease (`my_teaser_status().games`): its own, and the house games when the owner allowed it
   * (20261210130000_house_teasers.sql). A run of one of them is kept for "My last run" and offers "Use for my teaser".
   */
  games?: readonly string[];
}

/** The offer on the result of a run of the creator's own game (feed/GameCard.tsx, next to "Share my run"). */
export const USE_FOR_TEASER = 'Use for my teaser';

/** Opens the maker on a game (and with a run kept for it). */
export interface TeaserMakeRequest {
  game?: string;
  clip?: TakenClip;
}

/** Opens the viewer at a creator (the circles row's order), or on the caller's own teasers. */
export interface TeaserViewRequest {
  creators: TeaserCreator[];
  start: number;
}

export interface TeaserActions {
  source: TeasersSource;
  /** The signed-in account with a handle, or null (a guest, or no handle yet): no maker, no offer. */
  account(): TeaserAccount | null;
  make(request?: TeaserMakeRequest): void;
  view(request: TeaserViewRequest): void;
  seen: TeaserSeenStore;
  /** Bumped when a teaser was posted or deleted: the circles read again. */
  version: number;
}

/** The app's teasers (App.tsx); null: no teasers here (no server, tests). */
export const TeasersContext = createContext<TeaserActions | null>(null);
