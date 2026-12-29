import { BEST_CLAIM_RPC, BEST_REPORT_RPC, parseBestReportAnswer, parseGameRecords, parseRecordClaimAnswer, type BestReportAnswer, type ClaimBestArgs, type GameRecord, type RecordClaimAnswer, type WeekBoard } from '@sap/shared';
import { appEvents } from '../events/app';
import { appCloud } from '../supabase/cloud';

/**
 * The seam every surface reads a game's best score through (the feed card's tag and the result sticker). Main bundle, plain
 * TS, no zod. Global best scores with sensible checks (`docs/global-best-scores.md`, 2026-12-08; v2.0 step 23's names):
 *
 * - `records(ids)`: the best scores of up to 50 games past the gate (`public.records_for`: since 2026-12-09 from the first
 *   play, never a teen's or an unknown band's game, never one hidden by reports; a game under the gate is simply not in the
 *   answer, so it shows no tag); a game past the gate with nobody holding it yet reads a null score. The holder is any
 *   account's handle with its avatar, and whether a creator page goes with it.
 * - `claim(game, score, seconds)`: a run that beat the best, straight to Supabase with the player's own session (the
 *   `claim_best` RPC: no web function, no service secret), after the device's queued events are sent (the run's `play-start`
 *   must be on the server); answers the best as every player now reads it, or why it is not shown (`held` included). A guest's
 *   session is never sent (`account()` false): a best score is an account's.
 * - `report(game)`: the best shown on a game reported by this account (`report_best`).
 *
 * `appRecords()`: the cloud's when Supabase is configured; in dev builds the e2e's stand-ins (`window.__sapRecords` for the
 * reads, `window.__sapRecordClaim` and `window.__sapRecordReport` for the two RPCs), and the lint's seed (`?record=seed` with @sam's 1,300 on every game; dev
 * and lint builds only); else null (tests, production without Supabase): no tag anywhere.
 */
export interface RecordSource {
  records(ids: readonly string[]): Promise<Map<string, GameRecord>>;
  /** Whether a claim would be sent (the device's session is an account's). */
  account(): Promise<boolean>;
  claim(game: string, score: number, seconds: number): Promise<RecordClaimAnswer>;
  /** Reports the best shown on `game`; absent where nothing can take a report (the seeds, a stand-in). */
  report?(game: string): Promise<BestReportAnswer>;
}

export const RECORD_CLAIM_TIMEOUT_MS = 30_000;
/** The reads' answer is kept this long per game (a card swiped back to does not ask again). */
export const RECORD_CACHE_MS = 60_000;

export interface RecordClaimOptions {
  account: () => Promise<boolean>;
  /** The `claim_best` RPC with the player's session: resolves to its answer, rejects when the call failed. */
  rpc: (args: ClaimBestArgs) => Promise<unknown>;
  /** Sends the device's queued events first, so the run's `play-start` is on the server before the claim. */
  flush?: () => Promise<unknown>;
  timeoutMs?: number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * The claim through `claim_best`; rejects when it should go again later (offline, a server failure, an answer that does not
 * read, nothing in time). The time covers all of it, the events sent first included (2026-12-28: when those never came to an
 * end, the claim was never sent and nothing was said). A server that knows no run while the events did not go is asked again
 * later too: the run's `play-start` still waits on this device.
 */
export async function sendRecordClaim(options: RecordClaimOptions, game: string, score: number, seconds: number): Promise<RecordClaimAnswer> {
  const args: ClaimBestArgs = { p_game: game, p_score: score, p_seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0 };
  const setTimer = options.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const clearTimer = options.clearTimer ?? ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let timer: unknown;
  let over = false;
  const late = new Promise<never>((_, reject) => {
    timer = setTimer(() => reject(new Error('claim_best did not answer in time')), options.timeoutMs ?? RECORD_CLAIM_TIMEOUT_MS);
  });
  const send = async (): Promise<RecordClaimAnswer> => {
    if (!(await options.account())) return { ok: false, reason: 'account' };
    const flushed = (await options.flush?.().catch(() => undefined)) as { ok?: unknown } | undefined;
    // Given up on meanwhile: the next try sends it, never both.
    if (over) throw new Error('claim_best was not asked in time');
    const answer = parseRecordClaimAnswer(await options.rpc(args));
    if (!answer) throw new Error('claim_best answered something else');
    if (!answer.ok && answer.reason === 'no-run' && flushed?.ok === false) throw new Error('The run’s events are not on the server yet');
    return answer;
  };
  try {
    return await Promise.race([send(), late]);
  } finally {
    over = true;
    clearTimer(timer);
  }
}

/** The reads, the claim and the report on Supabase, with the cloud's session. */
export function createCloudRecords(cloud: NonNullable<ReturnType<typeof appCloud>>, flush: () => Promise<unknown> = () => appEvents().flush('manual')): RecordSource {
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    await cloud.session.ready();
    const client = await cloud.client();
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as unknown;
  };
  const claims: RecordClaimOptions = {
    account: async () => !(await cloud.session.ready()).anonymous,
    rpc: (args) => rpc(BEST_CLAIM_RPC, args),
    flush,
  };
  return {
    async records(ids) {
      if (!ids.length) return new Map();
      return parseGameRecords(await rpc('records_for', { p_games: [...ids].slice(0, 50) }));
    },
    account: claims.account,
    claim: (game, score, seconds) => sendRecordClaim(claims, game, score, seconds),
    async report(game) {
      const answer = parseBestReportAnswer(await rpc(BEST_REPORT_RPC, { p_game: game }));
      if (!answer) throw new Error('report_best answered something else');
      return answer;
    },
  };
}

/** Weekly crowns' seed: this week's top 3 (@kim 1,250, @sam 1,100, a player's 900), with the viewer's run among them when given. */
const CROWN_SEED_TOP: ReadonlyArray<{ score: number; handle: string | null; avatar?: string }> = [
  { score: 1250, handle: 'kim', avatar: 'wave-pink' },
  { score: 1100, handle: 'sam', avatar: 'star-pink' },
  { score: 900, handle: null },
];
export function seededWeek(mine?: number): WeekBoard {
  // A tie goes to whoever got there first (the seeded runs): the viewer's comes after them.
  const rows = [...CROWN_SEED_TOP.map((row) => ({ ...row, mine: false })), ...(mine === undefined ? [] : [{ score: mine, handle: null, mine: true }])].sort((a, b) => b.score - a.score);
  const at = rows.findIndex((row) => row.mine);
  return {
    week: '2026-12-07',
    top: rows.slice(0, 3).map((row, i) => ({ place: i + 1, score: row.score, handle: row.handle, ...(row.avatar ? { avatar: row.avatar } : {}), mine: row.mine })),
    mine: mine === undefined || at < 0 ? null : { place: at + 1, score: mine },
  };
}

/**
 * The lint's and dev's seed (`?record=seed`): every game's best is @sam's 1,300 (`?record=mine`: the viewer's own 1,340;
 * since the canvas parity step `?record=beaten`: @sam's 1,300 for an account whose claim is kept, the result's beaten state;
 * weekly crowns, `?record=crown`: @sam's 1,300 with this week's top 3 under it, @kim's crown, for an account whose claims
 * are kept: a run under 1,300 goes on the week's board).
 */
export function seededRecords(kind: 'seed' | 'mine' | 'beaten' | 'crown'): RecordSource {
  return {
    async records(ids) {
      return new Map(
        ids.map((game) => [
          game,
          kind === 'mine'
            ? { game, score: 1340, holder: { handle: null, house: false }, mine: true }
            : { game, score: 1300, holder: { handle: 'sam', avatar: 'star-pink', page: true, house: false }, mine: false, ...(kind === 'crown' ? { week: seededWeek() } : {}) },
        ]),
      );
    },
    account: async () => kind === 'beaten' || kind === 'crown',
    async claim(game, score): Promise<RecordClaimAnswer> {
      if (kind === 'crown' && score <= 1300) return { ok: true, record: null, week: seededWeek(score) };
      if (kind === 'beaten' || kind === 'crown') return { ok: true, record: { game, score, holder: { handle: null, house: false }, mine: true, ...(kind === 'crown' ? { week: seededWeek(score) } : {}) } };
      return { ok: false, reason: 'account' };
    },
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): the stand-in for the best-score reads (`records_for`). */
    __sapRecords?: Pick<RecordSource, 'records'>;
    /**
     * Dev builds only (the e2e): the stand-in for the `claim_best` RPC: it gets the RPC's arguments and answers what the RPC
     * would (`{verdict: 'best', best}`, `{verdict: 'held'}`, `{verdict: 'refused', reason}`; a throw is a failed call). With it
     * the device counts as an account; without it, as a guest.
     */
    __sapRecordClaim?: (args: ClaimBestArgs) => unknown;
    /** Dev builds only (the e2e): the stand-in for the `report_best` RPC (answers one of `BEST_REPORT_ANSWERS`; a throw is a failed call). */
    __sapRecordReport?: (args: { p_game: string }) => unknown;
  }
}

export const RECORD_SEED_PARAM = 'record';

let app: RecordSource | null | undefined;

/** The app's record source, made on first use (see the module's note); null: no best score shown anywhere. */
export function appRecords(): RecordSource | null {
  if (app !== undefined) return app;
  const cloud = appCloud();
  if (cloud) return (app = createCloudRecords(cloud));
  if ((import.meta.env.DEV || import.meta.env.MODE === 'lint') && typeof window !== 'undefined') {
    const seed = new URLSearchParams(window.location.search).get(RECORD_SEED_PARAM);
    if (seed === 'seed' || seed === 'mine' || seed === 'beaten' || seed === 'crown') return (app = seededRecords(seed));
    const stand = window.__sapRecords;
    if (import.meta.env.DEV && stand) {
      const claims: RecordClaimOptions = {
        account: async () => typeof window.__sapRecordClaim === 'function',
        rpc: async (args) => {
          const standIn = window.__sapRecordClaim;
          if (typeof standIn !== 'function') throw new Error('no claim_best stand-in');
          return standIn(args);
        },
      };
      return (app = {
        records: (ids) => stand.records(ids),
        account: claims.account,
        claim: (game, score, seconds) => sendRecordClaim(claims, game, score, seconds),
        async report(game) {
          const standIn = window.__sapRecordReport;
          if (typeof standIn !== 'function') throw new Error('no report_best stand-in');
          const answer = parseBestReportAnswer(await standIn({ p_game: game }));
          if (!answer) throw new Error('report_best answered something else');
          return answer;
        },
      });
    }
  }
  return (app = null);
}

/** Tests: forget the app's source (a new stand-in on the window is read again). */
export function resetAppRecords(): void {
  app = undefined;
  cache.clear();
}

// One read per game a minute, shared by every card (a swipe back asks nothing), and the best a claim just set.
const cache = new Map<string, { at: number; record: GameRecord | null }>();

/**
 * The best of `game` (null: none to show, the game is under the gate), from the cache or one read. Rejects when the server
 * could not be asked, and keeps nothing then (2026-12-28: "none" was kept, and no run on that card was claimed): the next
 * ask, when a run starts or ends or the internet is back (`useCardRecord.ts`), goes to the server again.
 */
export async function readRecord(source: RecordSource, game: string, now = Date.now()): Promise<GameRecord | null> {
  const hit = cache.get(game);
  if (hit && now - hit.at < RECORD_CACHE_MS) return hit.record;
  const record = (await source.records([game])).get(game) ?? null;
  // What came in while this one was on its way (a claim just kept, a later read) is newer: a slow answer never replaces it.
  const newer = cache.get(game);
  if (newer && newer.at >= now) return newer.record;
  cache.set(game, { at: now, record });
  return record;
}

/** A best the device knows better than the cache (a claim just kept it). */
export function rememberRecord(record: GameRecord, now = Date.now()): void {
  cache.set(record.game, { at: now, record });
}
