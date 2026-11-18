import { validateEvent, type EventName, type SapEvent } from '@sap/shared';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';
import type { DevSink, EventSink } from './sink';

/**
 * A local copy of what a real sink sent (step 23). Before Supabase, production kept every event in
 * the device's queue and the swipe-versus-grid results page (`/?results=1`, `abtest/`) read it
 * there; with the Supabase sink the queue empties as batches are stored. So the app's sink is
 * wrapped (`archivingSink`): every batch the server took is ALSO kept on the device, but only the
 * names the results page reads (`ARCHIVED_NAMES`, no impressions), the newest `SENT_KEEP` of them,
 * under `SENT_KEY` (a `sap:` key: Settings' "Clear everything" removes it). The results page and the
 * dev page read it through the sink's `delivered()`, as they read the dev sink's.
 */
export const SENT_KEY = 'sap:sent';
export const SENT_VERSION = 1;
export const SENT_KEEP = 600;
/** What `abtest/results.ts` reads (`sessionResults`): the arm, the home showing, plays, holds and quick exits. */
export const ARCHIVED_NAMES = ['app-open', 'variant', 'welcome-play', 'feed-order', 'play-start', 'hold-20s', 'play-exit'] as const satisfies readonly EventName[];

export interface SentArchive {
  /** Keeps the archived names of a batch the sink took. */
  add(batch: readonly SapEvent[]): void;
  /** What it keeps, oldest first. */
  delivered(): SapEvent[];
  clear(): void;
}

export interface SentArchiveOptions {
  /** The page's `localStorage` when omitted, null for memory only. */
  storage?: KeyValueStore | null;
  keep?: number;
  names?: readonly EventName[];
}

export function createSentArchive(options: SentArchiveOptions = {}): SentArchive {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const keep = options.keep ?? SENT_KEEP;
  const names = new Set<string>(options.names ?? ARCHIVED_NAMES);
  let kept: SapEvent[] | null = null;

  const load = (): SapEvent[] => {
    if (kept) return kept;
    kept = [];
    try {
      const raw = storage?.getItem(SENT_KEY);
      const value = raw ? (JSON.parse(raw) as { events?: unknown }) : null;
      if (Array.isArray(value?.events)) {
        for (const candidate of value.events) {
          const check = validateEvent(candidate);
          if (check.ok) kept.push(check.event);
        }
      }
    } catch {
      // Unreadable: start empty.
    }
    return kept;
  };

  const save = (events: SapEvent[]) => {
    try {
      storage?.setItem(SENT_KEY, JSON.stringify({ v: SENT_VERSION, events }));
    } catch {
      // Quota or a private window: the copy lives in memory for the page.
    }
  };

  return {
    add(batch) {
      const fresh = batch.filter((event) => names.has(event.name));
      if (fresh.length === 0) return;
      const events = load();
      const ids = new Set(events.map((event) => event.id));
      for (const event of fresh) if (!ids.has(event.id)) events.push(event);
      if (events.length > keep) events.splice(0, events.length - keep);
      save(events);
    },
    delivered: () => load().slice(),
    clear() {
      kept = [];
      try {
        storage?.setItem(SENT_KEY, '');
      } catch {
        // Nothing to do.
      }
    },
  };
}

/** `inner` with every batch it took copied into `archive`; `delivered()` reads the archive (the `DevSink` shape the results and dev pages read). */
export function archivingSink(inner: EventSink, archive: SentArchive): DevSink {
  let batches = 0;
  return {
    async send(batch) {
      await inner.send(batch);
      batches += 1;
      archive.add(batch);
    },
    delivered: () => archive.delivered(),
    get batches() {
      return batches;
    },
  };
}
