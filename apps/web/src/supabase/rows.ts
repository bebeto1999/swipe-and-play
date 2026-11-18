import { cloudError, type CloudError } from './session';

/**
 * Writing rows that may be refused one by one (step 23). A batch is one request; when the database
 * refuses it for a reason that will never go away for one of its rows (a value its checks refuse:
 * an event name newer than the table, a malformed game id), resending the batch would refuse it
 * forever and block everything queued behind it. So such a batch is retried row by row and the rows
 * refused for good are DROPPED (reported through `onDrop`); any other failure (offline, 5xx, auth,
 * a missing table) rejects so the caller keeps the batch and retries it later.
 */

/** A Supabase/PostgREST error as the client returns it. */
export interface RowError {
  message: string;
  code?: string;
}

/** The result of one write: its error (null when the rows are stored) and the HTTP status. */
export interface WriteResult {
  error: RowError | null;
  status?: number;
}

/**
 * Refused for good: a Postgres data exception (SQLSTATE class 22) or integrity violation (class 23:
 * a check, not null or unique constraint), except a foreign key violation (23503), which means the
 * user's profile row is missing, a session problem that a new session fixes.
 */
export function isPermanentError(error: Pick<RowError, 'code'>): boolean {
  const code = error.code ?? '';
  return /^2[23][0-9A-Z]{3}$/.test(code) && code !== '23503';
}

/** The session is wrong (expired or unknown JWT, a profile row missing, a refused row level security check): check it again. */
export function isAuthError(error: Pick<CloudError, 'code' | 'status'>): boolean {
  const code = error.code ?? '';
  return error.status === 401 || code === '23503' || code === '42501' || code.startsWith('PGRST3');
}

/**
 * Writes `rows` with `write` (one request), falling back to one request per row when the batch is
 * refused for good; resolves once every row is stored or dropped. Rejects with a `CloudError` on any
 * other failure.
 */
export async function writeTolerant<T>(rows: readonly T[], write: (rows: T[]) => Promise<WriteResult>, onDrop?: (row: T, error: RowError) => void): Promise<void> {
  if (rows.length === 0) return;
  const first = await write([...rows]);
  if (!first.error) return;
  if (!isPermanentError(first.error)) throw cloudError(first.error, first.status);
  if (rows.length === 1) {
    onDrop?.(rows[0] as T, first.error);
    return;
  }
  for (const row of rows) {
    const one = await write([row]);
    if (!one.error) continue;
    if (!isPermanentError(one.error)) throw cloudError(one.error, one.status);
    onDrop?.(row, one.error);
  }
}

/** Epoch milliseconds as an ISO 8601 timestamp (a `timestamptz` column). */
export const iso = (ms: number): string => new Date(ms).toISOString();
