import { RECORD_REQUEST_MAX_BYTES, parseGameRecord, type RecordReason } from '@sap/shared';
import { isDeckJson, validateDeckForPlay, type Deck } from '@sap/deck';
import { convertGame, isConvertible } from '@sap/deck/convert';
import { verifyRun, type RunProblem } from '@sap/runtime/verify';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { Unavailable, rpcAs, verifyCaller, type RpcRefusal, type SupabaseTarget } from './supabase';

/**
 * `POST /api/records` (v2.0 step 23, `srp0dt9`): a run that beat a game's record, checked by REPLAYING it before it is kept.
 * Every call carries the player's Supabase session as `Authorization: Bearer <access token>`; the function calls Supabase with
 * that token and the web functions' service secret (step 37's `PHOTO_CHECK_SECRET`), so `auth.uid()` is the holder and no
 * client can write a record by itself. JSON `{game, score, run}`: the game's id, the score the run ended with, and the run as
 * the game origin's v2 player sent it (`sap:event run`: its seed, its ticks, its input log, the progress it started from).
 *
 * The checks, in order (each refusal names one word, `RECORD_REASONS`; nothing about the player):
 * 1. the session (Supabase Auth): a signed-in ACCOUNT (an anonymous guest holds no record: `account`);
 * 2. `open_record_claim` in SQL: the account, the gate (published, an engine game, from 20 plays, never a teen's game: `game`),
 *    a score above the record (above 0 on an open one: `not-a-record`), the daily limit (`limit`); it opens the claim and
 *    answers the game's OWN definition (the games table's: never the device's);
 * 3. the deck: a JSON v2 deck through the player's own check (`validateDeckForPlay`), a v1 engine game converted exactly as
 *    the game origin converts it (`@sap/deck/convert` with `play`); anything else keeps no record (`game`);
 * 4. the replay (`@sap/runtime/verify` `verifyRun`): the run's shape and its caps, the deck's own seed, from the first card,
 *    a game over on its last tick with the claimed score (`run` or `replay`; a deck with no score or a new game every day:
 *    `game`);
 * 5. `close_record_claim`: the record kept with its run when the score still beats it (`beaten` when a higher one came in
 *    during the replay), or the refusal recorded.
 *
 * Answers 200 `{verdict: 'record', record: {game, score, handle, house, mine}}` (the record as every player now reads it) or
 * `{verdict: 'refused', reason}`; `{error}` 401 `session`, 405 `method`, 413 `too-big`, 422 `fields`, 503 `unavailable` or
 * `not-configured`. The replay costs CPU: about 2 to 300 µs a tick on a laptop (a ten-minute run at most, `RECORD_MAX_TICKS`),
 * so the Pages Functions plan must allow tens of milliseconds to seconds of CPU a call (the owner's item, as for the upload
 * check); one log line a claim (the game, the verdict, the ticks and the replay's milliseconds; never the player).
 */
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

const isRefusal = (answer: { body: unknown } | RpcRefusal): answer is RpcRefusal => 'refused' in answer;

const refused = (reason: RecordReason) => json(200, { verdict: 'refused', reason });

/** `open_record_claim`'s refusal in the function's words. */
export function claimRefusal(refusal: RpcRefusal): RecordReason {
  if (refusal.code === '23514') return 'limit';
  const said = /record: ([a-z-]+)/.exec(refusal.message)?.[1];
  if (said === 'game' || said === 'not-a-record' || said === 'account') return said;
  return refusal.code === '22023' ? 'game' : 'account';
}

/** The deck a run of `definition` plays on: a deck as the player checks it, a v1 engine game converted as the game origin converts it. */
export function recordDeck(definition: unknown): Deck | null {
  if (isDeckJson(definition)) {
    const checked = validateDeckForPlay(definition);
    return checked.ok ? checked.deck : null;
  }
  if (!isConvertible(definition)) return null;
  const converted = convertGame(definition, { play: true });
  if (!converted.ok) return null;
  const checked = validateDeckForPlay(converted.deck);
  return checked.ok ? checked.deck : null;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export async function handleRecordClaim(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  const supabase = target(env, deps);
  if (!supabase || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const secret = env.PHOTO_CHECK_SECRET;
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > RECORD_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > RECORD_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  let fields: { game?: unknown; score?: unknown; run?: unknown };
  try {
    fields = JSON.parse(text) as typeof fields;
  } catch {
    return problem(422, 'fields');
  }
  if (typeof fields !== 'object' || fields === null || typeof fields.game !== 'string' || !GAME_ID.test(fields.game)) return problem(422, 'fields');
  if (typeof fields.score !== 'number' || !Number.isFinite(fields.score) || typeof fields.run !== 'object' || fields.run === null) return problem(422, 'fields');
  const { game, score, run } = fields as { game: string; score: number; run: unknown };
  const log = deps.log ?? ((line: string) => console.log(line));

  try {
    // 1. Who: a signed-in account (a guest's best stays its own).
    const caller = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    if (caller.anonymous) return refused('account');

    // 2. The claim opens in SQL: the gate, above the record, the daily limit; the game's own definition comes back.
    const opened = await rpcAs(supabase, caller, 'open_record_claim', { p_secret: secret, p_game: game, p_score: score });
    if (isRefusal(opened)) return refused(claimRefusal(opened));
    const body = opened.body as { id?: unknown; definition?: unknown } | null;
    const claim = body?.id;
    if (typeof claim !== 'number') throw new Unavailable('open_record_claim answered no id');
    const close = (verdict: 'verified' | 'refused' | 'error', extra: { reason?: RunProblem; run?: unknown; seconds?: number } = {}) =>
      rpcAs(supabase, caller, 'close_record_claim', { p_secret: secret, p_id: claim, p_verdict: verdict, p_reason: extra.reason ?? null, p_run: extra.run ?? null, p_seconds: extra.seconds ?? null });

    // 3. The deck the run plays on (the server's copy of the game).
    const deck = recordDeck(body?.definition);
    if (!deck) {
      await close('refused', { reason: 'game' });
      log(`record ${game}: refused game (no deck)`);
      return refused('game');
    }

    // 4. The replay.
    const started = now();
    const check = verifyRun(deck, run, score);
    const ms = Math.round(now() - started);
    if (!check.ok) {
      await close('refused', { reason: check.problem });
      log(`record ${game}: refused ${check.problem} (${check.detail}) in ${ms} ms`);
      return refused(check.problem);
    }

    // 5. Kept, unless a higher record came in meanwhile.
    const closed = await close('verified', { run, seconds: check.seconds });
    if (isRefusal(closed)) throw new Unavailable(`close_record_claim ${closed.code}`);
    const answer = closed.body as { verdict?: unknown; record?: unknown } | null;
    log(`record ${game}: ${String(answer?.verdict)} ${check.score} after ${check.ticks} ticks, replayed in ${ms} ms`);
    if (answer?.verdict === 'record') {
      const record = parseGameRecord(answer.record);
      if (record) return json(200, { verdict: 'record', record: { game: record.game, score: record.score, handle: record.holder?.handle ?? null, house: record.holder?.house ?? false, mine: true } });
    }
    return refused('beaten');
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
