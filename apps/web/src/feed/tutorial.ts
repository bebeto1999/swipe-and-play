import { t } from '@sap/shared/i18n';
import { useSyncExternalStore } from 'react';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The first-games tutorial (v2.0 step 10+, the owner's note "tap to play"): the feed card has no Play
 * pill and its end state no Play again or Next, so a new player's first three games carry three small
 * tips, each shown until its moment has passed and never again:
 * - `play`, "Tap to play": on a card in preview, until the player's first game starts (by a tap, or the
 *   keyboard's control: either way they know how to start one);
 * - `again`, "Tap to play again, swipe up for the next" (an opened game, which has no feed to swipe:
 *   "Tap to play again"): on the first end state of a run (win or loss), until the player replays or
 *   leaves it;
 * - `like`, "Double tap to like": on an end state once three games were started from their preview
 *   (game 3 or later) and `again` is done, until the player replays or leaves it; a double tap that
 *   likes anywhere before that is the lesson learned (the tip never shows).
 * One tip at a time, outside play only (a preview or an end state): a tip never covers a run, so its
 * time is never play time and never a game's hold. Skip the tips ends all three at once.
 *
 * Kept on the device like the offline note's mark: one `sap:` key (`TUTORIAL_KEY`, so Clear everything
 * forgets it and the welcome's first games teach again), JSON `{v, games, done}`; without storage the
 * tips live in memory for the page load.
 */
export const TUTORIAL_KEY = 'sap:tutorial';
export const TUTORIAL_VERSION = 1;
export const TIP_IDS = ['play', 'again', 'like'] as const;
export type TipId = (typeof TIP_IDS)[number];
/** The game whose end state teaches the double tap: the third started from its preview. */
export const LIKE_TIP_GAME = 3;
/** The preview's tip waits this long on a card in view, so the game is seen before the words. */
export const TIP_DELAY_MS = 600;

/** The words on screen, the owner's own (decided in step 10+). */
export const TIP_WORDS: Record<TipId, string> = {
  play: t('Tap to play'),
  again: t('Tap to play again, swipe up for the next'),
  like: t('Double tap to like'),
};
/** `again` on an opened game (Discover, Saved, the profile, Activity, Create's test): no feed to swipe there. */
export const TIP_AGAIN_ALONE = t('Tap to play again');
/** The tip's way out, for good: its accessible name (the button is the pointer's; the keyboard never meets a tip). */
export const SKIP_TIPS = t('Skip the tips');

/** Where a card asks: its preview, or its end state. */
export type TipPlace = 'preview' | 'over';

export interface TutorialState {
  /** Games started from their preview (replays do not count). */
  games: number;
  /** The tips whose moment has passed. */
  done: TipId[];
}

export interface TutorialStore {
  /** The tip due at `place` now, or null. */
  due(place: TipPlace): TipId | null;
  /** A game started from its preview (not a replay): `play` is done, one more game counted. */
  played(): void;
  /** A tip's moment passed (it was seen and the player moved on, or its gesture was used): never again. */
  done(tip: TipId): void;
  /** Skip the tips: all three done. */
  skip(): void;
  /** Every tip is done. */
  finished(): boolean;
  /** The state as stored (tests and the seed). */
  state(): TutorialState;
  /** How long the preview's tip waits (`TIP_DELAY_MS`; the design lint's seed shows it at once). */
  readonly delayMs: number;
  /** Re-read the storage (Clear everything). */
  reload(): void;
  subscribe(listener: () => void): () => void;
  /** A number that changes with every change (for `useSyncExternalStore`). */
  version(): number;
}

export interface TutorialOptions {
  /** The page's `localStorage` when omitted; null keeps it in memory. */
  storage?: KeyValueStore | null;
  /** A starting state in place of the stored one (the design lint's seed), kept in memory. */
  initial?: TutorialState;
  delayMs?: number;
}

const EMPTY: TutorialState = { games: 0, done: [] };

/** Reads the stored state; anything unreadable is a fresh tutorial. */
export function parseTutorial(raw: string | null): TutorialState {
  if (!raw) return { ...EMPTY, done: [] };
  try {
    const data = JSON.parse(raw) as { v?: unknown; games?: unknown; done?: unknown };
    if (data.v !== TUTORIAL_VERSION) return { ...EMPTY, done: [] };
    const games = typeof data.games === 'number' && Number.isFinite(data.games) && data.games > 0 ? Math.floor(data.games) : 0;
    const done = Array.isArray(data.done) ? TIP_IDS.filter((tip) => (data.done as unknown[]).includes(tip)) : [];
    return { games, done };
  } catch {
    return { ...EMPTY, done: [] };
  }
}

/** The tip due at a place for a state (pure). */
export function tipDue(state: TutorialState, place: TipPlace): TipId | null {
  const left = (tip: TipId) => !state.done.includes(tip);
  if (place === 'preview') return left('play') ? 'play' : null;
  if (left('again')) return 'again';
  if (left('like') && state.games >= LIKE_TIP_GAME) return 'like';
  return null;
}

export function createTutorialStore(options: TutorialOptions = {}): TutorialStore {
  const seeded = options.initial !== undefined;
  const storage = seeded ? null : options.storage === undefined ? safeLocalStorage() : options.storage;
  const read = (): TutorialState => {
    try {
      return parseTutorial(storage?.getItem(TUTORIAL_KEY) ?? null);
    } catch {
      return { ...EMPTY, done: [] };
    }
  };
  let state: TutorialState = seeded ? { games: options.initial!.games, done: [...options.initial!.done] } : read();
  let version = 0;
  const listeners = new Set<() => void>();
  const write = (next: TutorialState) => {
    if (next.games === state.games && next.done.length === state.done.length && next.done.every((tip) => state.done.includes(tip))) return;
    state = next;
    version += 1;
    try {
      storage?.setItem(TUTORIAL_KEY, JSON.stringify({ v: TUTORIAL_VERSION, games: state.games, done: state.done }));
    } catch {
      // A full or refused store: the tips stay in memory for this page load.
    }
    for (const listener of [...listeners]) listener();
  };
  const withDone = (tips: readonly TipId[]): TipId[] => TIP_IDS.filter((tip) => state.done.includes(tip) || tips.includes(tip));

  return {
    due: (place) => tipDue(state, place),
    played() {
      write({ games: Math.min(state.games + 1, 1000), done: withDone(['play']) });
    },
    done(tip) {
      write({ games: state.games, done: withDone([tip]) });
    },
    skip() {
      write({ games: state.games, done: [...TIP_IDS] });
    },
    finished: () => TIP_IDS.every((tip) => state.done.includes(tip)),
    state: () => ({ games: state.games, done: [...state.done] }),
    delayMs: options.delayMs ?? TIP_DELAY_MS,
    reload() {
      if (seeded) return;
      const next = read();
      state = next;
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

let appStore: TutorialStore | null = null;

/** The app's tutorial (the page's storage). */
export function appTutorial(): TutorialStore {
  if (appStore) return appStore;
  const store = createTutorialStore();
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === TUTORIAL_KEY) store.reload();
    });
  }
  return store;
}

/** The states the design lint's seed (`?tip=<id>`, dev and lint builds) opens on: that tip due, at once. */
export const TIP_SEEDS: Record<TipId, TutorialState> = {
  play: { games: 0, done: [] },
  again: { games: 1, done: ['play'] },
  like: { games: LIKE_TIP_GAME, done: ['play', 'again'] },
};

/** Dev and lint builds: the app's tutorial becomes a memory one primed for `tip`, shown without the wait. */
export function seedAppTutorial(tip: TipId): TutorialStore {
  appStore = createTutorialStore({ initial: TIP_SEEDS[tip], delayMs: 0 });
  return appStore;
}

export const isTipId = (value: unknown): value is TipId => typeof value === 'string' && (TIP_IDS as readonly string[]).includes(value);

/** The store's current version, re-rendering the caller on every change (null: no tutorial, nothing to follow). */
export function useTutorial(store: TutorialStore | null): number {
  return useSyncExternalStore(
    (listener) => (store ? store.subscribe(listener) : () => undefined),
    () => (store ? store.version() : -1),
    () => -1,
  );
}
