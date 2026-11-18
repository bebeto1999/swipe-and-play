import type { SupabaseClient } from '@supabase/supabase-js';
import type { EventSink } from '../events/sink';
import { getGuestId, type KeyValueStore } from '../identity/guest';
import type { ReportsStore, ReportsSync } from '../moderation/reports';
import type { ReactionsStore } from '../social/reactions';
import { appSupabase } from './client';
import { createSupabaseReactionsSync, type ReconcileResult, type SupabaseReactionsSync } from './reactionsSync';
import { createSupabaseReportsSync } from './reportsSync';
import { createCloudSession, type CloudSession } from './session';
import { createSupabaseSink } from './sink';

/**
 * Everything the app sends to Supabase (step 23), made once when Supabase is configured
 * (`client.ts`): the guest's anonymous session, the event sink, the likes and saves sync and the
 * reports sync. `appCloud()` is null without the env (and in tests, the lint and the e2e): the app
 * is then exactly as local-first as before.
 *
 * Wiring: `events/app.ts` picks `sink` (the dev sink otherwise), `social/reactions.ts`
 * (`appReactions`) and `moderation/reports.ts` (`appReports`) take `reactions` and `reports`, and
 * `main.tsx` calls `startCloud` once after the first render: the session, then the reactions'
 * two-way merge and the reports left queued by an earlier visit. Play history and challenges stay on
 * the device (no tables yet; `HistorySync` and `ChallengesSync` wait for step 24's accounts).
 */
export interface Cloud {
  client(): Promise<SupabaseClient>;
  session: CloudSession;
  sink: EventSink;
  reactions: SupabaseReactionsSync;
  reports: ReportsSync;
}

export interface CloudOptions {
  client: () => Promise<SupabaseClient>;
  guestId?: () => string;
  storage?: KeyValueStore | null;
  /** Told about rows the server refused for good (dropped); the console in dev. */
  onDrop?: (what: string, error: { message: string; code?: string }) => void;
}

const devDrop = (what: string, error: { message: string; code?: string }) => {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') console.warn(`[sap:cloud] dropped ${what}: ${error.code ?? ''} ${error.message}`);
};

export function createCloud(options: CloudOptions): Cloud {
  const onDrop = options.onDrop ?? devDrop;
  const session = createCloudSession({ client: options.client, guestId: options.guestId ?? getGuestId, ...(options.storage !== undefined ? { storage: options.storage } : {}) });
  const ready = () => session.ready();
  return {
    client: options.client,
    session,
    sink: createSupabaseSink({ client: options.client, ready, onAuthError: () => session.reset(), onDrop: (row, error) => onDrop(`event ${row.name} ${row.id}`, error) }),
    reactions: createSupabaseReactionsSync({ client: options.client, ready, ...(options.storage !== undefined ? { storage: options.storage } : {}) }),
    reports: createSupabaseReportsSync({ client: options.client, ready, onDrop: (row, error) => onDrop(`report ${row.id}`, error) }),
  };
}

let app: Cloud | null | undefined;

/** The app's cloud, made on first use; null when Supabase is not configured (or off). */
export function appCloud(): Cloud | null {
  if (app === undefined) {
    const client = appSupabase();
    app = client ? createCloud({ client: () => client }) : null;
  }
  return app;
}

export interface CloudStart {
  /** Whether the session is there. */
  ready: boolean;
  reactions?: ReconcileResult;
  /** Whether the reports queue is empty after the flush. */
  reportsSent?: boolean;
  error?: string;
}

/**
 * The app's start (`main.tsx`): the guest's anonymous session (and its profile row), then the
 * reactions' two-way merge and the reports an earlier visit left queued. Never throws: offline, it
 * resolves `{ready: false}` and everything stays queued on the device (the event flusher, the
 * reactions' outbox and the report queue try again on their own).
 */
export async function startCloud(cloud: Cloud | null, stores: { reactions?: ReactionsStore; reports?: ReportsStore } = {}): Promise<CloudStart> {
  if (!cloud) return { ready: false };
  try {
    await cloud.session.ready();
  } catch (error) {
    return { ready: false, error: error instanceof Error ? error.message : String(error) };
  }
  const result: CloudStart = { ready: true };
  const [reactions, reports] = await Promise.allSettled([
    stores.reactions ? cloud.reactions.reconcile(stores.reactions) : Promise.resolve(undefined),
    stores.reports ? stores.reports.flush() : Promise.resolve(undefined),
  ]);
  if (reactions.status === 'fulfilled' && reactions.value) result.reactions = reactions.value;
  if (reports.status === 'fulfilled' && reports.value !== undefined) result.reportsSent = reports.value;
  const failed = [reactions, reports].find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) result.error = failed.reason instanceof Error ? failed.reason.message : String(failed.reason);
  return result;
}
