import { teaserReportTarget, type StoryCreator } from '@sap/shared/teasers';
import { creatorReportTarget } from '../moderation/reports';
import { STORIES_OF_MAX } from './teaserSource';

/**
 * Stories everywhere (the owner, 2026-12-16: "the same thing as Instagram where clicking a profile will lead you to the
 * profile story no matter where it is (comment or the profile page)"). Every face of a person with a live story wears a
 * ring, and a tap on it opens their stories. The faces ask this store about their person; it reads the server in batches
 * (`stories_of`, up to `STORIES_OF_MAX` people a call, a short wait to gather a screen's faces) and keeps each answer
 * `RING_KEEP_MS`. `reset()` (a story posted or deleted) reads every person it knows again.
 *
 * What a face is told is filtered here as time goes and as this device reports: a story past its 24 hours, a story
 * reported here, and every story of a person reported here are left out (as on Home's circles).
 */
export interface StoryRingStore {
  /** The person's live stories as this device shows them: null for none, undefined until the server answered. */
  get(handle: string): StoryCreator | null | undefined;
  /** A face of this person is on screen: read their stories unless a fresh answer is kept. */
  want(handle: string): void;
  /** A story was posted or deleted: read everybody again. */
  reset(): void;
  subscribe(listener: () => void): () => void;
  version(): number;
}

/** How long one answer is kept before a face shown again reads it again. */
export const RING_KEEP_MS = 2 * 60 * 1000;
/** The wait that gathers one screen's faces into one call. */
export const RING_GATHER_MS = 30;

/** The device's reports, as far as the rings need them. */
export interface RingReports {
  hiddenIds(): ReadonlySet<string>;
  subscribe(listener: () => void): () => void;
  version(): number;
}

export interface StoryRingOptions {
  now?: () => number;
  reports?: RingReports | null;
  gatherMs?: number;
  keepMs?: number;
}

const handleKey = (handle: string): string => handle.trim().toLowerCase();

export function storyRingStore(read: (handles: readonly string[]) => Promise<StoryCreator[] | null>, options: StoryRingOptions = {}): StoryRingStore {
  const now = options.now ?? Date.now;
  const reports = options.reports ?? null;
  const gatherMs = options.gatherMs ?? RING_GATHER_MS;
  const keepMs = options.keepMs ?? RING_KEEP_MS;
  const kept = new Map<string, { creator: StoryCreator | null; at: number }>();
  const asking = new Set<string>();
  const queue = new Set<string>();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;
  let version = 0;

  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };

  const flush = () => {
    timer = null;
    const handles = [...queue];
    queue.clear();
    const mine = generation;
    for (let at = 0; at < handles.length; at += STORIES_OF_MAX) {
      const batch = handles.slice(at, at + STORIES_OF_MAX);
      for (const handle of batch) asking.add(handle);
      void read(batch)
        .catch(() => null)
        .then((creators) => {
          if (mine !== generation) return;
          const found = new Map<string, StoryCreator>();
          for (const creator of creators ?? []) found.set(handleKey(creator.person.handle), creator);
          const at = now();
          for (const handle of batch) {
            asking.delete(handle);
            kept.set(handle, { creator: found.get(handle) ?? null, at });
          }
          changed();
        });
    }
  };

  const ask = (handle: string) => {
    queue.add(handle);
    if (timer === null) timer = setTimeout(flush, gatherMs);
  };

  return {
    get(handle) {
      const entry = kept.get(handleKey(handle));
      if (!entry) return undefined;
      const creator = entry.creator;
      if (!creator) return null;
      const hidden = reports?.hiddenIds() ?? new Set<string>();
      if (hidden.has(creatorReportTarget(creator.person.handle))) return null;
      const at = now();
      const stories = creator.stories.filter((row) => Date.parse(row.until) > at && !hidden.has(teaserReportTarget(row.id)));
      if (stories.length === 0) return null;
      return stories.length === creator.stories.length ? creator : { ...creator, stories };
    },
    want(handle) {
      const key = handleKey(handle);
      if (!key || asking.has(key) || queue.has(key)) return;
      const entry = kept.get(key);
      if (entry && now() - entry.at < keepMs) return;
      ask(key);
    },
    reset() {
      generation += 1;
      const known = new Set([...kept.keys(), ...asking]);
      asking.clear();
      kept.clear();
      for (const handle of known) ask(handle);
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      const off = reports?.subscribe(listener);
      return () => {
        listeners.delete(listener);
        off?.();
      };
    },
    // Both counters only grow: their sum changes whenever either does.
    version: () => version + (reports?.version() ?? 0),
  };
}
