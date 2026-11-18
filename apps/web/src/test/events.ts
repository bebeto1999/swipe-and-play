import type { SapEvent } from '@sap/shared';
import { createMemoryStore } from '../events/store';
import { createTracker, type Tracker, type TrackerOptions } from '../events/track';

/** The guest id the test trackers stamp. */
export const TEST_WHO = 'guest-under-test';

/** A tracker for tests: a memory queue, no sink, no automatic flush, a fixed `who`. */
export function testTracker(options: Partial<TrackerOptions> = {}): Tracker {
  return createTracker({ store: createMemoryStore(), sink: null, who: () => TEST_WHO, flusher: { auto: false }, ...options });
}

/** `name` or `name:game` for each event, in order: easy to compare. */
export const labels = (events: readonly SapEvent[]): string[] => events.map((e) => (e.game ? `${e.name}:${e.game}` : e.name));

/** The events of one name, in order. */
export const named = <N extends SapEvent['name']>(events: readonly SapEvent[], name: N): Extract<SapEvent, { name: N }>[] => events.filter((e): e is Extract<SapEvent, { name: N }> => e.name === name);
