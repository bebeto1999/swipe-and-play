import { RECORD_PATH, parseGameRecords, parseRecordClaimAnswer, type GameRecord, type RecordClaimAnswer } from '@sap/shared';
import { appCloud } from '../supabase/cloud';
import { timeoutSignal } from '../supabase/photosApi';

/**
 * v2.0 step 23 (`srp0dt9`): the seam every surface reads a game's record through (the feed card's lime tag and the result
 * sticker today; step 24's card and step 25's sticker after it). Main bundle, plain TS, no zod.
 *
 * - `records(ids)`: the records of up to 50 games past the gate (`public.records_for`: from 20 plays, never a teen's game, an
 *   engine game; a game under the gate is simply not in the answer, so it shows no tag); a game past the gate with nobody
 *   holding it yet reads a null score.
 * - `claim(game, score, run)`: a run that beat the record, to the web origin's function (`POST /api/records`, the session's
 *   token), which REPLAYS it on the game's own definition before it keeps it; answers the record as every player now reads it,
 *   or why not. A guest's session is never sent (`account()` false): a record is an account's.
 *
 * `appRecords()`: the cloud's when Supabase is configured; in dev builds the e2e's stand-ins (`window.__sapRecords` for the
 * reads and `window.__sapRecordToken` for a claim to the routed function), and the lint's seed (`?record=seed` with a record
 * by @sam of 1,300 on every game; dev and lint builds only); else null (tests, production without Supabase): no tag anywhere.
 */
export interface RecordSource {
  records(ids: readonly string[]): Promise<Map<string, GameRecord>>;
  /** Whether a claim would be sent (the device's session is an account's). */
  account(): Promise<boolean>;
  claim(game: string, score: number, run: unknown): Promise<RecordClaimAnswer>;
}

export const RECORD_CLAIM_TIMEOUT_MS = 30_000;
/** The reads' answer is kept this long per game (a card swiped back to does not ask again). */
export const RECORD_CACHE_MS = 60_000;

export interface RecordClaimOptions {
  token: () => Promise<string | null>;
  account: () => Promise<boolean>;
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

/** The claim through the records function; rejects when it should go again later (offline, a server failure). */
export async function postRecordClaim(options: RecordClaimOptions, game: string, score: number, run: unknown): Promise<RecordClaimAnswer> {
  if (!(await options.account())) return { ok: false, reason: 'account' };
  const token = await options.token();
  if (!token) return { ok: false, reason: 'account' };
  const fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const response = await fetchImpl(options.endpoint ?? RECORD_PATH, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ game, score, run }),
    ...timeoutSignal(options.timeoutMs ?? RECORD_CLAIM_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as unknown;
  const answer = response.status === 200 ? parseRecordClaimAnswer(body) : null;
  if (answer) return answer;
  if (response.status === 401) return { ok: false, reason: 'account' };
  if (response.status === 413 || response.status === 422) return { ok: false, reason: 'run' };
  throw new Error(`the records function answered ${response.status}`);
}

/** The reads on Supabase (`records_for`) and the claim through the function, with the cloud's session. */
export function createCloudRecords(cloud: NonNullable<ReturnType<typeof appCloud>>): RecordSource {
  const claims: RecordClaimOptions = {
    account: async () => !(await cloud.session.ready()).anonymous,
    token: async () => {
      await cloud.session.ready();
      const client = await cloud.client();
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
  };
  return {
    async records(ids) {
      if (!ids.length) return new Map();
      await cloud.session.ready();
      const client = await cloud.client();
      const { data, error } = await client.rpc('records_for', { p_games: [...ids].slice(0, 50) });
      if (error) throw new Error(error.message);
      return parseGameRecords(data);
    },
    account: claims.account,
    claim: (game, score, run) => postRecordClaim(claims, game, score, run),
  };
}

/** The lint's and dev's seed (`?record=seed`): every game's record is @sam's 1,300 (`?record=mine`: the viewer's own 1,340). */
export function seededRecords(kind: 'seed' | 'mine'): RecordSource {
  return {
    async records(ids) {
      return new Map(ids.map((game) => [game, kind === 'mine' ? { game, score: 1340, holder: { handle: null, house: false }, mine: true } : { game, score: 1300, holder: { handle: 'sam', house: false }, mine: false }]));
    },
    account: async () => false,
    claim: async () => ({ ok: false, reason: 'account' }),
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): the stand-in for the record reads (v2.0 step 23). */
    __sapRecords?: Pick<RecordSource, 'records'>;
    /** Dev builds only (the e2e): a stand-in access token, so a claim calls the (routed) records function as an account. */
    __sapRecordToken?: string;
  }
}

export const RECORD_SEED_PARAM = 'record';

let app: RecordSource | null | undefined;

/** The app's record source, made on first use (see the module's note); null: no record shown anywhere. */
export function appRecords(): RecordSource | null {
  if (app !== undefined) return app;
  const cloud = appCloud();
  if (cloud) return (app = createCloudRecords(cloud));
  if ((import.meta.env.DEV || import.meta.env.MODE === 'lint') && typeof window !== 'undefined') {
    const seed = new URLSearchParams(window.location.search).get(RECORD_SEED_PARAM);
    if (seed === 'seed' || seed === 'mine') return (app = seededRecords(seed));
    const stand = window.__sapRecords;
    if (import.meta.env.DEV && stand) {
      const token = window.__sapRecordToken;
      const claims: RecordClaimOptions = { account: async () => typeof token === 'string', token: async () => token ?? null };
      return (app = { records: (ids) => stand.records(ids), account: claims.account, claim: (game, score, run) => postRecordClaim(claims, game, score, run) });
    }
  }
  return (app = null);
}

/** Tests: forget the app's source (a new stand-in on the window is read again). */
export function resetAppRecords(): void {
  app = undefined;
  cache.clear();
}

// One read per game a minute, shared by every card (a swipe back asks nothing), and the record a claim just set.
const cache = new Map<string, { at: number; record: GameRecord | null }>();

/** The record of `game` (null: none to show: under the gate, or nothing known, or the read failed), from the cache or one read. */
export async function readRecord(source: RecordSource, game: string, now = Date.now()): Promise<GameRecord | null> {
  const hit = cache.get(game);
  if (hit && now - hit.at < RECORD_CACHE_MS) return hit.record;
  let record: GameRecord | null = null;
  try {
    record = (await source.records([game])).get(game) ?? null;
  } catch {
    // The server out of reach (or before the migration is applied): no tag, and no new ask for a minute.
  }
  cache.set(game, { at: now, record });
  return record;
}

/** A record the device knows better than the cache (a claim just kept it). */
export function rememberRecord(record: GameRecord, now = Date.now()): void {
  cache.set(record.game, { at: now, record });
}
