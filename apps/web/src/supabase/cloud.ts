import type { SupabaseClient } from '@supabase/supabase-js';
import type { EventSink } from '../events/sink';
import { currentIdentity, getGuestId, type KeyValueStore } from '../identity/guest';
import type { ReportsStore, ReportsSync } from '../moderation/reports';
import type { HistoryStore } from '../profile/history';
import type { CreationsStore } from '../create/creations';
import type { ChallengesStore } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';
import type { SocialSource } from '../social/creators';
import type { FollowsStore, FollowsSync } from '../social/follows';
import { createSupabaseFollowsSync } from './followsSync';
import { createSupabaseSocial } from './socialSource';
import { createSupabaseComments } from './commentsSource';
import type { CommentsSource } from '../social/comments';
import { createSupabaseChallengesSync, type SupabaseChallengesSync } from './challengesSync';
import { appSupabase } from './client';
import { createSupabaseGamesSync, type SupabaseGamesSync } from './gamesSync';
import { createSupabaseHistorySync, type SupabaseHistorySync } from './historySync';
import { createSupabaseReactionsSync, type ReconcileResult, type SupabaseReactionsSync } from './reactionsSync';
import { createSupabaseReportsSync } from './reportsSync';
import { ACCOUNT_SIGNED_OUT, cloudError, createCloudSession, type CloudSession } from './session';
import { createSupabaseSink } from './sink';

/**
 * Everything the app sends to Supabase (step 23), made once when Supabase is configured
 * (`client.ts`): the guest's anonymous session, the event sink, the likes and saves sync and the
 * reports sync; step 24 adds the play history and challenges syncs, which send an ACCOUNT's records
 * only (a guest's stay on its device). `appCloud()` is null without the env (and in tests, the lint
 * and the e2e): the app is then exactly as local-first as before.
 *
 * Wiring: `events/app.ts` picks `sink` (the dev sink otherwise), `social/reactions.ts`
 * (`appReactions`), `moderation/reports.ts` (`appReports`), `profile/history.ts` (`appHistory`) and
 * `social/challenges.ts` (`appChallenges`) take their syncs, and `main.tsx` calls `startCloud` once
 * after the first render (after finishing a sign-in that just came back, step 24): the session, then
 * the reactions' two-way merge and the reports left queued by an earlier visit, and for an account
 * its history and challenges (`syncAccount`).
 */
export interface Cloud {
  client(): Promise<SupabaseClient>;
  session: CloudSession;
  sink: EventSink;
  reactions: SupabaseReactionsSync;
  reports: ReportsSync;
  /** Step 24: an account's play history and bests (a guest's stay on the device). */
  history: SupabaseHistorySync;
  /** Step 24: an account's challenges (a guest's stay on the device). */
  challenges: SupabaseChallengesSync;
  /** Step 35: creator games sent for review (`submit_game`), any signed-in user. */
  games: SupabaseGamesSync;
  /** v1.1 step 3: an account's follows. */
  follows: Required<FollowsSync>;
  /** v1.1 step 3: creator pages, real counts, published creator games, handles. */
  social: SocialSource;
  /** v1.1 step 6: comments between accounts of 16 and over (reads here, writes through the web origin's function). */
  comments: CommentsSource;
}

export interface CloudOptions {
  client: () => Promise<SupabaseClient>;
  guestId?: () => string;
  /** Step 24: the device's account id while signed in, else null; the app's identity by default. */
  account?: () => string | null;
  storage?: KeyValueStore | null;
  /** Told about rows the server refused for good (dropped); the console in dev. */
  onDrop?: (what: string, error: { message: string; code?: string }) => void;
}

const devDrop = (what: string, error: { message: string; code?: string }) => {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') console.warn(`[sap:cloud] dropped ${what}: ${error.code ?? ''} ${error.message}`);
};

/** The app's account id while signed in (step 24), else null. */
export const appAccountId = (): string | null => {
  const identity = currentIdentity();
  return identity.kind === 'account' ? identity.id : null;
};

export function createCloud(options: CloudOptions): Cloud {
  const onDrop = options.onDrop ?? devDrop;
  const account = options.account ?? appAccountId;
  const session = createCloudSession({ client: options.client, guestId: options.guestId ?? getGuestId, account, ...(options.storage !== undefined ? { storage: options.storage } : {}) });
  const ready = () => session.ready();
  return {
    client: options.client,
    session,
    sink: createSupabaseSink({ client: options.client, ready, onAuthError: () => session.reset(), onDrop: (row, error) => onDrop(`event ${row.name} ${row.id}`, error) }),
    reactions: createSupabaseReactionsSync({ client: options.client, ready, ...(options.storage !== undefined ? { storage: options.storage } : {}) }),
    reports: createSupabaseReportsSync({ client: options.client, ready, onDrop: (row, error) => onDrop(`report ${row.id}`, error) }),
    history: createSupabaseHistorySync({ client: options.client, ready, account }),
    challenges: createSupabaseChallengesSync({ client: options.client, ready, account }),
    games: createSupabaseGamesSync({ client: options.client, ready }),
    follows: createSupabaseFollowsSync({ client: options.client, ready, account }),
    social: createSupabaseSocial({ client: options.client, ready }),
    comments: createSupabaseComments({ client: options.client, ready }),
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

/** The app's stores the cloud keeps in step with the server. */
export interface CloudStores {
  reactions?: ReactionsStore;
  reports?: ReportsStore;
  /** Step 24: synced for an account only. */
  history?: HistoryStore;
  /** Step 24: synced for an account only. */
  challenges?: ChallengesStore;
  /** Step 35: the creator games still waiting to be sent for review (a guest's too). */
  creations?: Pick<CreationsStore, 'flush'>;
  /** v1.1 step 3: an account's follows (pulled and merged, then the device's pushed). */
  follows?: Pick<FollowsStore, 'merge' | 'flush'>;
}

export interface AccountSyncResult {
  reactions?: ReconcileResult;
  /** Games of the account's server history this device did not have. */
  history?: number;
  /** Challenges of the account this device did not have. */
  challenges?: number;
  reportsSent?: boolean;
  /** Step 35: whether no creator game is left waiting to be sent. */
  gamesSent?: boolean;
  error?: string;
}

const failure = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

/**
 * The sync seams, run at every start and right after a sign-in (step 24): the reactions' two-way
 * merge (what the device changed offline wins; the server fills the device), the reports left queued,
 * and for an account its history and challenges: the server's records merged into the device's (the
 * larger numbers win, `merge`), then the device's pushed. Never throws; what fails waits for the next
 * start (each store keeps its queue).
 */
export async function syncAccount(cloud: Cloud, stores: CloudStores, account: string | null = appAccountId()): Promise<AccountSyncResult> {
  const result: AccountSyncResult = {};
  const steps = await Promise.allSettled([
    stores.reactions ? cloud.reactions.reconcile(stores.reactions) : Promise.resolve(undefined),
    stores.reports ? stores.reports.flush() : Promise.resolve(undefined),
    account && stores.history
      ? cloud.history.pull(account).then(async (server) => {
          const before = new Set(stores.history?.list().map((r) => r.game));
          stores.history?.merge(server);
          await stores.history?.flush();
          return Object.keys(server).filter((game) => !before.has(game)).length;
        })
      : Promise.resolve(undefined),
    account && stores.challenges
      ? cloud.challenges.pull(account).then(async (server) => {
          const before = new Set(stores.challenges?.list().map((r) => `${r.kind}:${r.id}`));
          stores.challenges?.merge(server);
          await stores.challenges?.flush();
          return [...Object.values(server.sent), ...Object.values(server.received)].filter((r) => !before.has(`${r.kind}:${r.id}`)).length;
        })
      : Promise.resolve(undefined),
    stores.creations ? stores.creations.flush() : Promise.resolve(undefined),
    account && stores.follows
      ? cloud.follows.pull(account).then(async (handles) => {
          stores.follows?.merge(handles);
          await stores.follows?.flush();
        })
      : Promise.resolve(undefined),
  ]);
  const [reactions, reports, history, challenges, games] = steps;
  if (reactions?.status === 'fulfilled' && reactions.value) result.reactions = reactions.value;
  if (reports?.status === 'fulfilled' && typeof reports.value === 'boolean') result.reportsSent = reports.value;
  if (history?.status === 'fulfilled' && typeof history.value === 'number') result.history = history.value;
  if (challenges?.status === 'fulfilled' && typeof challenges.value === 'number') result.challenges = challenges.value;
  if (games?.status === 'fulfilled' && typeof games.value === 'boolean') result.gamesSent = games.value;
  const failed = steps.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) result.error = failure(failed.reason);
  return result;
}

export interface CloudStart extends AccountSyncResult {
  /** Whether the session is there. */
  ready: boolean;
  /** Step 24: the device's account had no session any more (`onAccountLost` was told). */
  accountLost?: boolean;
}

export interface CloudStartOptions extends CloudStores {
  /** Step 24: the device's account id while signed in; the app's identity by default. */
  account?: () => string | null;
  /** Step 24: the device's account has no session any more (signed out elsewhere): the app signs the device out. */
  onAccountLost?: () => void;
}

/**
 * The app's start (`main.tsx`): the guest's anonymous session (and its profile row), or the account's
 * own (step 24), then the sync seams (`syncAccount`). Never throws: offline, it resolves
 * `{ready: false}` and everything stays queued on the device (the event flusher, the reactions'
 * outbox, the report queue, the history and challenge queues try again on their own).
 */
export async function startCloud(cloud: Cloud | null, stores: CloudStartOptions = {}): Promise<CloudStart> {
  if (!cloud) return { ready: false };
  try {
    await cloud.session.ready();
  } catch (error) {
    if (cloudError(error).code === ACCOUNT_SIGNED_OUT) {
      stores.onAccountLost?.();
      return { ready: false, accountLost: true, error: failure(error) };
    }
    return { ready: false, error: failure(error) };
  }
  const account = (stores.account ?? appAccountId)();
  return { ready: true, ...(await syncAccount(cloud, stores, account)) };
}
