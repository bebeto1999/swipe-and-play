import type { SupabaseClient } from '@supabase/supabase-js';
import type { KeyValueStore } from '../identity/guest';
import type { ReactionChange, ReactionKind, ReactionsStore, ReactionsSync, ReactionSnapshot } from '../social/reactions';
import { iso, writeTolerant } from './rows';
import { cloudError, type CloudUser } from './session';

/**
 * Likes and saves against Supabase (step 23): the `ReactionsSync` of `social/reactions.ts` on the
 * `likes` and `saves` tables (one row per user and game: the current state; the like and save
 * events stay the history).
 *
 * - `push(owner, changes)`: every change goes into a durable OUTBOX on the device first
 *   (`REACTIONS_OUTBOX_KEY`, the last change per kind and game), then the outbox is sent: an `on` is
 *   an insert that ignores a row already there, an off a delete. A change leaves the outbox only once
 *   the server took it, so a toggle made offline, or right before the page closed, still reaches the
 *   server on a later start.
 * - `pull()`: the user's rows, as a snapshot.
 * - `reconcile(store)` (the app's start): the two-way merge. Local wins on conflicts made offline:
 *   the outbox is sent first, so an un-like made offline deletes the server's row before anything is
 *   read back. Then the server fills a fresh device: games the server has and the device lacks are
 *   merged in (`store.merge`), and games the device has and the server lacks (liked before this
 *   step, or offline) are pushed. A change still pending on the device is never overwritten by what
 *   was read. Deletions travel only as offs from the outbox: an un-like made on ANOTHER device does
 *   not remove the like here (a two-way merge has no common base to tell it from a fresh like); the
 *   guest is one device until step 24's accounts.
 *
 * The owner the store passes (the guest id) is not sent: the rows belong to the session's user,
 * whose profile maps to that guest (`session.ts`).
 */
export const REACTIONS_OUTBOX_KEY = 'sap:outbox:reactions';
export const REACTIONS_OUTBOX_VERSION = 1;
export const REACTION_TABLES: Record<ReactionKind, 'likes' | 'saves'> = { like: 'likes', save: 'saves' };
const KINDS = ['like', 'save'] as const satisfies readonly ReactionKind[];

export interface ReconcileResult {
  /** Games the device had and the server lacked, pushed as on. */
  pushed: number;
  /** Games the server had and the device lacked, merged in. */
  pulled: number;
}

export interface SupabaseReactionsSync extends ReactionsSync {
  pull(owner?: string): Promise<ReactionSnapshot>;
  /** The two-way merge at start (see above). */
  reconcile(store: ReactionsStore): Promise<ReconcileResult>;
  /** The changes waiting in the outbox. */
  outbox(): ReactionChange[];
}

export interface SupabaseReactionsSyncOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  /** Where the outbox is kept: the page's `localStorage` by default, null for memory only. */
  storage?: KeyValueStore | null;
}

const keyOf = (change: Pick<ReactionChange, 'kind' | 'game'>) => `${change.kind}\n${change.game}`;

function isChange(value: unknown): value is ReactionChange {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (c.kind === 'like' || c.kind === 'save') && typeof c.game === 'string' && c.game.length > 0 && typeof c.on === 'boolean' && typeof c.at === 'number' && Number.isFinite(c.at);
}

function defaultStorage(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function createSupabaseReactionsSync(options: SupabaseReactionsSyncOptions): SupabaseReactionsSync {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  let memory: Map<string, ReactionChange> | null = null;
  let sending: Promise<void> | null = null;
  let again = false;
  // While a reconcile reads the server: the games changed on the device meanwhile (they win).
  let touched: Set<string> | null = null;

  const load = (): Map<string, ReactionChange> => {
    if (memory) return memory;
    const map = new Map<string, ReactionChange>();
    try {
      const raw = storage?.getItem(REACTIONS_OUTBOX_KEY);
      const value = raw ? (JSON.parse(raw) as { changes?: unknown }) : null;
      if (Array.isArray(value?.changes)) for (const change of value.changes) if (isChange(change)) map.set(keyOf(change), change);
    } catch {
      // Unreadable: an empty outbox.
    }
    memory = map;
    return map;
  };

  const save = () => {
    const changes = [...load().values()];
    try {
      if (changes.length) storage?.setItem(REACTIONS_OUTBOX_KEY, JSON.stringify({ v: REACTIONS_OUTBOX_VERSION, changes }));
      else storage?.setItem(REACTIONS_OUTBOX_KEY, '');
    } catch {
      // Quota or a private window: the outbox lives in memory for the page.
    }
  };

  async function apply(client: SupabaseClient, user: CloudUser, changes: readonly ReactionChange[]): Promise<void> {
    for (const kind of KINDS) {
      const table = REACTION_TABLES[kind];
      const ons = changes.filter((c) => c.kind === kind && c.on);
      const offs = changes.filter((c) => c.kind === kind && !c.on).map((c) => c.game);
      await writeTolerant(
        ons.map((c) => ({ game: c.game, created_at: iso(c.at) })),
        async (rows) => {
          const { error, status } = await client.from(table).upsert(rows, { onConflict: 'user_id,game', ignoreDuplicates: true });
          return { error, status };
        },
      );
      if (offs.length) {
        const { error, status } = await client.from(table).delete().eq('user_id', user.id).in('game', offs);
        if (error) throw cloudError(error, status);
      }
    }
  }

  async function sendOnce(): Promise<void> {
    const outbox = load();
    if (outbox.size === 0) return;
    const batch = [...outbox.entries()];
    const user = await options.ready();
    const client = await options.client();
    await apply(client, user, batch.map(([, change]) => change));
    // Sent, unless a newer change of the same game came in meanwhile.
    for (const [key, change] of batch) if (outbox.get(key) === change) outbox.delete(key);
    save();
  }

  /** Sends the outbox; one send at a time, and a change made during a send goes in a send right after. */
  function send(): Promise<void> {
    if (sending) {
      again = true;
      return sending;
    }
    sending = (async () => {
      await sendOnce();
      while (again) {
        again = false;
        await sendOnce();
      }
    })().finally(() => {
      sending = null;
      again = false;
    });
    return sending;
  }

  async function pull(): Promise<ReactionSnapshot> {
    await options.ready();
    const client = await options.client();
    const snapshot: ReactionSnapshot = { like: {}, save: {} };
    for (const kind of KINDS) {
      const { data, error, status } = await client.from(REACTION_TABLES[kind]).select('game, created_at');
      if (error) throw cloudError(error, status);
      for (const row of (data ?? []) as { game?: unknown; created_at?: unknown }[]) {
        const at = typeof row.created_at === 'string' ? Date.parse(row.created_at) : NaN;
        if (typeof row.game === 'string' && row.game) snapshot[kind][row.game] = Number.isFinite(at) ? at : 0;
      }
    }
    return snapshot;
  }

  return {
    async push(_owner, changes) {
      const outbox = load();
      for (const change of changes) {
        touched?.add(keyOf(change));
        const had = outbox.get(keyOf(change));
        if (!had || change.at >= had.at) outbox.set(keyOf(change), { kind: change.kind, game: change.game, on: change.on, at: change.at });
      }
      save();
      await send();
    },
    pull,
    async reconcile(store) {
      await send();
      const seen = new Set<string>();
      touched = seen;
      let server: ReactionSnapshot;
      try {
        server = await pull();
      } finally {
        touched = null;
      }
      const local = store.snapshot();
      // What the device changed while the server was read, or is still sending, wins over what was read.
      const busy = new Set([...seen, ...[...store.pending(), ...load().values()].map(keyOf)]);
      const missing: ReactionChange[] = [];
      let pulled = 0;
      for (const kind of KINDS) {
        for (const [game, at] of Object.entries(local[kind])) if (server[kind][game] === undefined && !busy.has(keyOf({ kind, game }))) missing.push({ kind, game, on: true, at });
        for (const game of Object.keys(server[kind])) {
          if (busy.has(keyOf({ kind, game }))) delete server[kind][game];
          else if (local[kind][game] === undefined) pulled += 1;
        }
      }
      if (missing.length) {
        const user = await options.ready();
        await apply(await options.client(), user, missing);
      }
      store.merge(server);
      return { pushed: missing.length, pulled };
    },
    outbox: () => [...load().values()],
  };
}
