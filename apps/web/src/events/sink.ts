import type { SapEvent } from '@sap/shared';

/**
 * Where queued events go (step 16). The flusher hands a sink one batch at a time, oldest first, and
 * removes the batch from the queue only once `send` resolves; a rejection keeps the batch queued and
 * the flusher retries it later with backoff, so a receiver can see the same events (the same `id`s)
 * twice and must dedupe on `id`.
 *
 * The sink the app has now is the dev sink (dev builds only): it keeps the last events in memory for
 * the dev page (`/?events=1`) and logs each batch to the console. Production builds have no sink
 * until step 23: their events stay queued in IndexedDB (capped) for the Supabase sink to send.
 *
 * Step 23's Supabase sink implements this interface: `send` inserts the batch (one request, the rows
 * as they are, `id` as the conflict key so a retried batch does not duplicate) and rejects on any
 * failure (offline, 5xx, auth), resolving only when the rows are stored. It must not send anything
 * the envelope does not carry (no headers or fields that identify the device).
 */
export interface EventSink {
  /** Delivers one batch, oldest first. Resolve only once it is received; reject to have it retried. */
  send(batch: readonly SapEvent[]): Promise<void>;
}

/** Takes every batch and keeps nothing (tests). */
export const nullSink: EventSink = {
  send: async () => {},
};

export interface DevSink extends EventSink {
  /** The events delivered so far on this page, oldest first (the newest `keep` of them). */
  delivered(): SapEvent[];
  /** How many batches it took. */
  readonly batches: number;
}

/** How many delivered events the dev sink keeps. */
export const DEV_SINK_KEEP = 200;

export interface DevSinkOptions {
  keep?: number;
  /** Called with each batch (the console in dev); null for silence. */
  log?: ((batch: readonly SapEvent[]) => void) | null;
}

export function createDevSink(options: DevSinkOptions = {}): DevSink {
  const keep = options.keep ?? DEV_SINK_KEEP;
  const kept: SapEvent[] = [];
  let batches = 0;
  return {
    async send(batch) {
      batches += 1;
      kept.push(...batch);
      if (kept.length > keep) kept.splice(0, kept.length - keep);
      options.log?.(batch);
    },
    delivered: () => kept.slice(),
    get batches() {
      return batches;
    },
  };
}

/** The dev sink's console line: how many, and which names. */
export function logBatch(batch: readonly SapEvent[]): void {
  console.info(`[sap:events] ${batch.length} sent: ${batch.map((e) => e.name).join(', ')}`);
}
