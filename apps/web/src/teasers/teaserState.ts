import { t as tr } from '@sap/shared/i18n';
import { createContext, useEffect, useSyncExternalStore } from 'react';
import { TEASER_CHECK_HOURS, TEASER_MEDIA_RULES, type StoryCreator, type StoryRow } from '@sap/shared/teasers';
import type { TakenClip } from '../game/clip';
import type { TeasersSource } from './teaserSource';
import type { StoryRingStore } from './storyRings';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": what the app holds about teasers on this device. The player's last run
 * kept in this session (the maker's "My last run"), the teasers seen on this device (the circles' ring), and the app's
 * actions (the maker and the viewer are the app's sheets, opened from Home's circles and from a result card's "Share to my
 * story").
 *
 * Stories (docs/stories.md, 2026-12-11): players read "story" everywhere; the names here stay "teaser". A run can be of
 * ANY game (it was the creator's own games only), so the last run of whatever the player played is kept, with its game's
 * title for the maker's words.
 */

// ---------- the player's last run, in this session only ----------

/**
 * Runs kept at most (a clip is a few MB, held in memory only: never stored). One: the maker offers "My last run", the
 * newest (it was two, one per own game, while a teaser was about a picked game).
 */
export const LAST_RUNS_KEPT = 1;

/** A kept run: the game it is of, that game's title as the card showed it, and the clip. */
export interface KeptRun {
  game: string;
  title: string;
  clip: TakenClip;
}

const runs = new Map<string, KeptRun>();
const runListeners = new Set<() => void>();
let runsVersion = 0;

/** Whether a kept clip is one a teaser may be made of (the server's rules, `TEASER_MEDIA_RULES.clip`). */
export function teaserClipOk(clip: TakenClip | null | undefined): clip is TakenClip {
  if (!clip) return false;
  const rules = TEASER_MEDIA_RULES.clip;
  return clip.ms >= rules.minMs && clip.ms <= rules.maxMs && clip.blob.size > 0 && clip.blob.size <= rules.maxBytes;
}

/** A run of any game, as the result card took it: the newest one is kept (`title`: the game's, for the maker's words). */
export function keepRun(game: string, clip: TakenClip, title: string = game): void {
  if (!teaserClipOk(clip)) return;
  runs.delete(game);
  runs.set(game, { game, title, clip });
  while (runs.size > LAST_RUNS_KEPT) {
    const oldest = runs.keys().next().value;
    if (oldest === undefined) break;
    runs.delete(oldest);
  }
  runsVersion += 1;
  for (const listener of [...runListeners]) listener();
}

export function lastRun(game: string | null | undefined): TakenClip | null {
  return game ? (runs.get(game)?.clip ?? null) : null;
}

/** The newest kept run, whatever its game (the maker's "My last run"), or null. */
export function newestRun(): KeptRun | null {
  let newest: KeptRun | null = null;
  for (const run of runs.values()) newest = run;
  return newest;
}

function onRuns(listener: () => void): () => void {
  runListeners.add(listener);
  return () => runListeners.delete(listener);
}

/** The newest kept run (re-renders when one is kept). */
export function useNewestRun(): KeptRun | null {
  useSyncExternalStore(onRuns, () => runsVersion, () => runsVersion);
  return newestRun();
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

/** A person's ring goes quiet once every story of theirs was seen on this device. */
export const allSeen = (stories: readonly Pick<StoryRow, 'id'>[], seen: TeaserSeenStore | null): boolean => stories.length > 0 && stories.every((t) => seen?.has(t.id) === true);

/** Where the viewer starts in a person's stories: their first one not seen yet (all seen: the first). */
export function firstUnseen(creator: Pick<StoryCreator, 'stories'>, seen: TeaserSeenStore | null): number {
  const at = creator.stories.findIndex((t) => seen?.has(t.id) !== true);
  return at < 0 ? 0 : at;
}

// ---------- the app's actions ----------

/** The signed-in account with a handle (the server reads the band from the database again). */
export interface TeaserAccount {
  handle: string;
  /** 16 and over by the device's word: only then a face and voice. */
  adult: boolean;
  /** The drawn avatar (the "Your story" circle). */
  avatar?: string;
  /** The screened photo, given only when the server says the account is 16 or over: it wins over the drawing. */
  photo?: string | null;
  /**
   * Stories: the server's word on whether this account may post at all (`my_teaser_status().can`: a handle, 13 and over,
   * not held; no game needed). Absent until it was read: the result's offer shows unless the server said no.
   */
  can?: boolean;
}

/** The offer on the result of a run of any game (feed/GameCard.tsx, next to "Share my run" when that shows). */
export const SHARE_TO_STORY = tr('Share to my story');

/** Opens the maker: on the camera, or straight on a run (a result card's: its game, that game's title, the clip). */
export interface TeaserMakeRequest {
  game?: string;
  title?: string;
  clip?: TakenClip;
}

/** Opens the viewer at a person (the circles row's order), or on the caller's own stories. */
export interface TeaserViewRequest {
  creators: StoryCreator[];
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
  /**
   * Stories everywhere (2026-12-16): who has a live story, for a face anywhere in the app (`StoryRing.tsx`). Absent: no
   * face wears a ring.
   */
  rings?: StoryRingStore;
}

/** The app's teasers (App.tsx); null: no teasers here (no server, tests). */
export const TeasersContext = createContext<TeaserActions | null>(null);

// ---------- the viewer over a sheet ----------

let viewersOpen = 0;

/**
 * Stories everywhere (2026-12-16): a story viewer is open. A sheet under it (the comments: a commenter's face opens their
 * stories over the thread) leaves the keys to the viewer, so Escape closes the viewer and not the sheet too.
 */
export const storyViewerOpen = (): boolean => viewersOpen > 0;

/** The viewer counts itself open while it is on screen. */
export function useStoryViewerOpen(): void {
  useEffect(() => {
    viewersOpen += 1;
    return () => {
      viewersOpen -= 1;
    };
  }, []);
}
