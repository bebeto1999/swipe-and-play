import type { ChallengeRecord, ChallengesSnapshot, ChallengesSync } from '../social/challenges';
import { accountUser, type AccountSyncOptions } from './historySync';
import { writeTolerant } from './rows';
import { cloudError } from './session';

/**
 * Friend challenges against Supabase (step 24): the `ChallengesSync` of `social/challenges.ts` on
 * `public.challenges`, for ACCOUNTS only, exactly like the history (`historySync.ts`): a guest's stay
 * on its device; `push_challenges` keeps the earlier opening, the more tries, the higher best and the
 * later last run; `pull` fills a second device; `clear` is Clear my history.
 */
export const CHALLENGES_TABLE = 'challenges';
export const PUSH_CHALLENGES_RPC = 'push_challenges';

/** One challenge as `push_challenges` takes it (times in epoch ms). */
export interface ChallengeRow {
  kind: 'sent' | 'received';
  id: string;
  game: string;
  target: number;
  at_ms: number;
  issued_ms?: number;
  tries?: number;
  best?: number;
  last_ms?: number;
}

export function challengeRow(record: ChallengeRecord): ChallengeRow {
  if (record.kind === 'sent') return { kind: 'sent', id: record.id, game: record.game, target: record.target, at_ms: record.at };
  return {
    kind: 'received',
    id: record.id,
    game: record.game,
    target: record.target,
    at_ms: record.at,
    issued_ms: record.issuedAt,
    tries: record.tries,
    ...(record.best === undefined ? {} : { best: record.best }),
    ...(record.last === undefined ? {} : { last_ms: record.last }),
  };
}

const time = (value: unknown): number | null => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** The rows read back, as the store's snapshot (rows that do not read are left out; the store checks the rest). */
export function snapshotOfRows(rows: readonly Record<string, unknown>[]): ChallengesSnapshot {
  const out: ChallengesSnapshot = { sent: {}, received: {} };
  for (const row of rows) {
    const at = time(row.at);
    if (typeof row.id !== 'string' || typeof row.game !== 'string' || typeof row.target !== 'number' || at === null) continue;
    if (row.kind === 'sent') out.sent[row.id] = { kind: 'sent', id: row.id, game: row.game, target: row.target, at };
    else if (row.kind === 'received') {
      const issuedAt = time(row.issued_at) ?? at;
      const last = time(row.last_at);
      const tries = typeof row.tries === 'number' ? row.tries : 0;
      out.received[row.id] = { kind: 'received', id: row.id, game: row.game, target: row.target, issuedAt, at, tries, ...(typeof row.best === 'number' ? { best: row.best } : {}), ...(last === null ? {} : { last }) };
    }
  }
  return out;
}

export interface SupabaseChallengesSync extends ChallengesSync {
  pull(owner: string): Promise<ChallengesSnapshot>;
  clear(owner: string): Promise<void>;
}

export function createSupabaseChallengesSync(options: AccountSyncOptions): SupabaseChallengesSync {
  return {
    async push(owner, records) {
      if (records.length === 0 || !(await accountUser(options, owner))) return;
      const client = await options.client();
      await writeTolerant(records.map(challengeRow), async (rows) => {
        const { error, status } = await client.rpc(PUSH_CHALLENGES_RPC, { p_records: rows });
        return { error, status };
      });
    },
    async pull(owner) {
      if (!(await accountUser(options, owner))) return { sent: {}, received: {} };
      const client = await options.client();
      const { data, error, status } = await client.from(CHALLENGES_TABLE).select('kind, id, game, target, at, issued_at, tries, best, last_at');
      if (error) throw cloudError(error, status);
      return snapshotOfRows((data ?? []) as Record<string, unknown>[]);
    },
    async clear(owner) {
      const user = await accountUser(options, owner);
      if (!user) return;
      const client = await options.client();
      const { error, status } = await client.from(CHALLENGES_TABLE).delete().eq('user_id', user.id);
      if (error) throw cloudError(error, status);
    },
  };
}
