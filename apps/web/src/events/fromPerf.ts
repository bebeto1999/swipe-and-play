import { flag, type EventDataMap, type EventName } from '@sap/shared';
import type { Perf, PerfSample } from '../perf/perf';
import type { Tracker } from './track';

/**
 * The perf ring feeds the event pipeline (step 16). GameCard keeps one instrument, the ring
 * (`perf/perf.ts`), which owns the play session's pause-aware clock, the one-exit-per-run rule and
 * the preview watch; every ranking sample it records is lifted here into an event through `track`.
 * The load-time samples (`warm-ready`, `preview-ready`, `time-to-play`) are dev diagnostics and stay
 * in the ring.
 */
export type LiftedEvent = { [N in EventName]: { name: N; data: EventDataMap[N] } }[EventName];

/** The event a ring sample becomes, or null for a diagnostic. Pure. */
export function eventOfSample(sample: PerfSample): LiftedEvent | null {
  switch (sample.metric) {
    case 'preview-watch':
      if (!sample.watch) return null;
      return { name: 'preview-watch', data: { kind: sample.watch.kind, seconds: Math.round(sample.ms / 100) / 10, ratio: sample.watch.ratio, ended: sample.watch.ended } };
    case 'play-start':
      return { name: 'play-start', data: {} };
    case 'hold-20s':
      return { name: 'hold-20s', data: {} };
    case 'replay':
      return { name: 'replay', data: {} };
    case 'play-exit': {
      const exit = sample.exit;
      if (!exit) return null;
      return {
        name: 'play-exit',
        data: { reason: exit.reason, secondsPlayed: exit.secondsPlayed, exitSecond: exit.exitSecond, score: exit.score, swipeOutUnder5s: flag(exit.swipeOutUnder5s), heldPast20s: flag(exit.heldPast20s) },
      };
    }
    default:
      return null;
  }
}

const lifted = new WeakMap<Perf, WeakSet<Pick<Tracker, 'track'>>>();

/** Sends every ranking sample of `ring` to `tracker` from now on. Once per pair; returns the way to stop. */
export function liftPerf(ring: Perf, tracker: Pick<Tracker, 'track'>): () => void {
  const seen = lifted.get(ring) ?? new WeakSet();
  lifted.set(ring, seen);
  if (seen.has(tracker)) return () => {};
  seen.add(tracker);
  const off = ring.subscribe((sample) => {
    const event = eventOfSample(sample);
    if (event) tracker.track(event.name, event.data as never, { game: sample.gameId });
  });
  return () => {
    off();
    seen.delete(tracker);
  };
}
