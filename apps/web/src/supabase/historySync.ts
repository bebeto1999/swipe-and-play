import type { SupabaseClient } from '@supabase/supabase-js';
import type { HistorySnapshot, HistorySync, PlayRecord } from '../profile/history';
import { writeTolerant } from './rows';
import { CloudError, cloudError, type CloudUser } from './session';

/**
 * Play history and personal bests against Supabase (step 24): the `HistorySync` of
 * `profile/history.ts` on `public.play_history`, for ACCOUNTS only. A guest's history stays on its
 * device (step 30's promise, "kept on this device until you sign in", and the table refuses an
 * anonymous session): `push`, `pull` and `clear` for an owner that is not the signed-in account do
 * nothing and resolve, so the store drops the change from its queue; the account's `adopt` sends
 * every record again after the upgrade.
 *
 * - `push(owner, records)`: `public.push_history(records)`, an upsert that keeps the earlier first
 *   play, the later last, the larger counts and the higher best (idempotent; two devices of one
 *   account never undo each other). A record the table refuses for good is dropped (`rows.ts`).
 * - `pull(owner)`: the account's records, merged into the device's with `merge()` (sign-in and every
 *   start), which pushes back what only the device had.
 * - `clear(owner)`: Clear my history, on every device of the account.
 */
export const HISTORY_TABLE = 'play_history';
export const PUSH_HISTORY_RPC = 'push_history';

/** One record as `push_history` takes it (times in epoch ms). */
export interface HistoryRow {
  game: string;
  first_ms: number;
  last_ms: number;
  plays: number;
  seconds: number;
  best_score?: number;
  best_ms?: number;
  best_held?: boolean;
  scored?: boolean;
}

export const historyRow = (record: PlayRecord): HistoryRow => ({
  game: record.game,
  first_ms: record.first,
  last_ms: record.last,
  plays: record.plays,
  seconds: record.seconds,
  ...(record.best ? { best_score: record.best.score, best_ms: record.best.at, best_held: record.best.held } : {}),
  ...(record.scored ? { scored: true } : {}),
});

const time = (value: unknown): number | null => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** A row of `play_history` read back, as the store's record (null when it does not read). */
export function recordOfRow(row: Record<string, unknown>): PlayRecord | null {
  const first = time(row.first_at);
  const last = time(row.last_at);
  if (typeof row.game !== 'string' || !row.game || first === null || last === null || typeof row.plays !== 'number' || typeof row.seconds !== 'number') return null;
  const bestAt = time(row.best_at);
  const best = typeof row.best_score === 'number' && bestAt !== null ? { score: row.best_score, at: bestAt, held: row.best_held === true } : undefined;
  return { game: row.game, first, last, plays: row.plays, seconds: row.seconds, ...(best ? { best } : {}), ...(row.scored === true ? { scored: true as const } : {}) };
}

export interface SupabaseHistorySync extends HistorySync {
  pull(owner: string): Promise<HistorySnapshot>;
  clear(owner: string): Promise<void>;
}

export interface AccountSyncOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  /** The device's account id while signed in, else null (a guest: nothing is sent). */
  account: () => string | null;
}

/** The signed-in account's user when `owner` is that account; null for a guest's records. Rejects when the session is not the account's. */
export async function accountUser(options: AccountSyncOptions, owner: string): Promise<CloudUser | null> {
  if (options.account() !== owner) return null;
  const user = await options.ready();
  if (user.anonymous || user.id !== owner) throw new CloudError('The session is not this account', '42501');
  return user;
}

export function createSupabaseHistorySync(options: AccountSyncOptions): SupabaseHistorySync {
  return {
    async push(owner, records) {
      if (records.length === 0 || !(await accountUser(options, owner))) return;
      const client = await options.client();
      await writeTolerant(records.map(historyRow), async (rows) => {
        const { error, status } = await client.rpc(PUSH_HISTORY_RPC, { p_records: rows });
        return { error, status };
      });
    },
    async pull(owner) {
      if (!(await accountUser(options, owner))) return {};
      const client = await options.client();
      const { data, error, status } = await client.from(HISTORY_TABLE).select('game, first_at, last_at, plays, seconds, best_score, best_at, best_held, scored');
      if (error) throw cloudError(error, status);
      const snapshot: HistorySnapshot = {};
      for (const row of (data ?? []) as Record<string, unknown>[]) {
        const record = recordOfRow(row);
        if (record) snapshot[record.game] = record;
      }
      return snapshot;
    },
    async clear(owner) {
      const user = await accountUser(options, owner);
      if (!user) return;
      const client = await options.client();
      const { error, status } = await client.from(HISTORY_TABLE).delete().eq('user_id', user.id);
      if (error) throw cloudError(error, status);
    },
  };
}
