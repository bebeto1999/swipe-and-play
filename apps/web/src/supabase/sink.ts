import type { SupabaseClient } from '@supabase/supabase-js';
import type { SapEvent } from '@sap/shared';
import type { EventSink } from '../events/sink';
import { isAuthError, iso, writeTolerant, type RowError } from './rows';
import { cloudError, type CloudUser } from './session';

/**
 * The Supabase event sink (step 23): the `EventSink` the app's tracker uses when Supabase is
 * configured (`events/app.ts`; the dev sink otherwise). `send(batch)` waits for the guest's session
 * (`session.ts`), then inserts the batch into `public.events` in ONE request, one row per event, the
 * envelope as columns and `data` as jsonb, with `ON CONFLICT (id) DO NOTHING`: a batch the flusher
 * sends again after a failure is stored once. It resolves only when the rows are stored; any failure
 * (offline, 5xx, a session problem) rejects and the flusher keeps the batch and retries with its
 * backoff. A row the table refuses for good (an event name newer than the table) is dropped, never
 * retried forever (`rows.ts`). Nothing is sent that the envelope does not carry: the row's owner and
 * its received time are the server's (`user_id`, `received_at` defaults).
 */
export const EVENTS_TABLE = 'events';

/** One row of `public.events`. */
export interface EventRow {
  id: string;
  v: number;
  at: string;
  who: string;
  session: string;
  game: string | null;
  template: string | null;
  name: string;
  data: Record<string, unknown>;
}

/** An event as its row: the time as ISO 8601, absent game and template as null. */
export function eventRow(event: SapEvent): EventRow {
  return {
    id: event.id,
    v: event.v,
    at: iso(event.at),
    who: event.who,
    session: event.session,
    game: event.game ?? null,
    template: event.template ?? null,
    name: event.name,
    data: event.data as Record<string, unknown>,
  };
}

export interface SupabaseSinkOptions {
  client: () => Promise<SupabaseClient>;
  /** The guest's session (`CloudSession.ready`). */
  ready: () => Promise<CloudUser>;
  /** Told when the session looks wrong (expired, the profile missing): `CloudSession.reset`. */
  onAuthError?: () => void;
  /** Told about an event the table refused for good (it is dropped). */
  onDrop?: (row: EventRow, error: RowError) => void;
}

export function createSupabaseSink(options: SupabaseSinkOptions): EventSink {
  return {
    async send(batch) {
      if (batch.length === 0) return;
      await options.ready();
      const client = await options.client();
      try {
        await writeTolerant(
          batch.map(eventRow),
          async (rows) => {
            const { error, status } = await client.from(EVENTS_TABLE).upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
            return { error, status };
          },
          options.onDrop,
        );
      } catch (problem) {
        const error = cloudError(problem);
        if (isAuthError(error)) options.onAuthError?.();
        throw error;
      }
    },
  };
}
