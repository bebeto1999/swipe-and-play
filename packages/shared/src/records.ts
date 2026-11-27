import { COUNTS_MIN, HOUSE_NAME, isHandle } from './creators';

/**
 * v2.0 step 23 (`srp0dt9`): the best score per game, a REPLAY-VERIFIED record with a holder. One codec and one set of words
 * for the web app (the card's lime tag, the result sticker), the server function that verifies a claim
 * (`apps/api/src/records.ts`) and the SQL (`supabase/migrations/20261127030000_records.sql`), hence here in `@sap/shared`
 * (plain TS, no dependencies; the main bundle carries it).
 *
 * The record of a game is the highest score of a run the SERVER replayed on the deterministic v2 runtime (`@sap/runtime/verify`):
 * the player's game origin sends the run (its seed, its tick count and its input log: `sap:event run`, before `sap:over`), the
 * app posts it to `POST /api/records` with the account's session, the function replays it on the game's own definition from the
 * games table and the record is kept only when the replay ends the same way with the same score. A faked score never reaches a
 * card. Gated like the other counts: a game's record is shown only from `COUNTS_MIN` plays, never on a game by a creator under
 * 16, and only for an engine game; the holder is named only when they have a public creator page (their handle), else "a player".
 */
export const RECORD_PATH = '/api/records';
/** The bridge's `sap:event` name that carries a finished run of play (the v2 runtime's replay), sent before `sap:over`. */
export const RECORD_RUN_EVENT = 'run';
/** The longest run a record is replayed for: 10 minutes of ticks at 60 Hz (a longer run plays on, it just is not sent). */
export const RECORD_MAX_TICKS = 36_000;
/** The most inputs a run may log (a held drag logs one a frame: this is ten minutes of one). */
export const RECORD_MAX_INPUTS = 40_000;
/** A run's JSON at most this long (the bridge sends a longer one never; the function refuses it). */
export const RECORD_RUN_MAX_BYTES = 512 * 1024;
/** The function's request: `{game, score, run}` with the run at its largest. */
export const RECORD_REQUEST_MAX_BYTES = RECORD_RUN_MAX_BYTES + 1024;
/** Claims one account may send in 24 hours (each costs a replay on the server); the SQL holds the same number. */
export const RECORD_CLAIMS_PER_DAY = 20;
/**
 * Why a claim was not kept, in the function's answer (never more than the word):
 * `account`: not a signed-in account; `game`: no record kept for this game (not published, not an engine game, no score, a
 * new game every day, or under the plays gate); `not-a-record`: the score does not beat the record (or is not above 0);
 * `limit`: the day's claims are spent; `run`: the run is not one (its shape, its seed, its length, a level it started past);
 * `replay`: the replay did not end the same way with the same score; `beaten`: a higher record came in first.
 */
export const RECORD_REASONS = ['account', 'game', 'not-a-record', 'limit', 'run', 'replay', 'beaten'] as const;
export type RecordReason = (typeof RECORD_REASONS)[number];
export const isRecordReason = (value: unknown): value is RecordReason => typeof value === 'string' && (RECORD_REASONS as readonly string[]).includes(value);

/** Who holds a record, as every player may read it: a handle only when the holder has a public creator page. */
export interface RecordHolder {
  /** The holder's handle (their creator page), or null: "a player". */
  handle: string | null;
  /** The house account (the team's own runs). */
  house: boolean;
}

/** A game's record as the app shows it. `score` null: the game keeps a record (past the gate) and nobody holds it yet. */
export interface GameRecord {
  game: string;
  score: number | null;
  holder: RecordHolder | null;
  /** The viewer holds it ("Best · you"). */
  mine: boolean;
}

/** The next rung on the leaderboard a score can reach (top 10, then top 3, then the record), with the score that reaches it. */
export interface RecordRung {
  rung: 'top10' | 'top3' | 'record';
  at: number;
}

/** The leaderboard around a score, from the same bests "3 of 25 players beat this score" reads (`score_rank`, from `COUNTS_MIN` players). */
export interface RecordLadder {
  /** The 10th and the 3rd best of the other players at or under the record (absent: fewer players than that). */
  top10?: number;
  top3?: number;
  /** The record (absent: none yet). */
  record?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isScore = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1_000_000_000;

/** A score as the app writes it: whole, en-US grouping ("1,300"). */
export const recordScore = (score: number): string => Math.round(score).toLocaleString('en-US');

/** The holder's name in the app's words: "you", the house account's name, "@handle", or "a player". */
export function holderName(record: Pick<GameRecord, 'holder' | 'mine'>): string {
  if (record.mine) return 'you';
  if (record.holder?.house) return HOUSE_NAME;
  if (record.holder?.handle) return `@${record.holder.handle}`;
  return 'a player';
}

/** The holder's name at the start of a sentence ("@sam’s 1,300", "A player’s 1,300"). */
const possessive = (record: Pick<GameRecord, 'holder' | 'mine'>): string => {
  const name = holderName(record);
  if (name === 'you') return 'Your';
  return `${name === 'a player' ? 'A player' : name}’s`;
};

/** The card's and the result's lime tag: "Best · @sam · 1,300", "Best · you · 1,340"; null without a held record. */
export function recordTagText(record: GameRecord | null | undefined): string | null {
  if (!record || record.score === null) return null;
  return `Best · ${holderName(record)} · ${recordScore(record.score)}`;
}

/** The target a record arms ("Beat the best · 1,300"), on the card's shoulder and under the live score. */
export const recordTargetLabel = (score: number): string => `Beat the best · ${recordScore(score)}`;

/** The result's heading when the record falls (and only then), and its tag. */
export const RECORD_FELL_TITLE = 'You did it!';
export const NEW_RECORD = 'New record';

/** Whether a run's score takes the record: above it, or above 0 on a game whose record nobody holds yet. */
export function takesRecord(record: Pick<GameRecord, 'score'> | null | undefined, score: number): boolean {
  if (!record || !isScore(score)) return false;
  if (record.score === null) return score > 0;
  return score > record.score;
}

/** The next rung a score can reach: top 10, then top 3, then the record; null when the score has the record (or nothing is known). */
export function nextRung(score: number, ladder: RecordLadder | null | undefined, record: Pick<GameRecord, 'score'> | null | undefined): RecordRung | null {
  const top = record?.score ?? ladder?.record ?? null;
  if (ladder?.top10 !== undefined && score < ladder.top10 && (top === null || ladder.top10 <= top)) return { rung: 'top10', at: ladder.top10 };
  if (ladder?.top3 !== undefined && score < ladder.top3 && (top === null || ladder.top3 <= top)) return { rung: 'top3', at: ladder.top3 };
  if (top !== null && score <= top) return { rung: 'record', at: top };
  return null;
}

/**
 * "Next rung: top 10 at 980." (v2.0 step 25: the record's own rung reads "Next rung: the record.", since the line after it,
 * `standsLine`, names the record's score: there is always a reachable target, never the figure twice.)
 */
export function rungLine(rung: RecordRung): string {
  if (rung.rung === 'record') return RECORD_RUNG_LINE;
  const what = rung.rung === 'top10' ? 'top 10' : 'top 3';
  return `Next rung: ${what} at ${recordScore(rung.at)}.`;
}

/** v2.0 step 25: the rung line when the next rung is the record itself. */
export const RECORD_RUNG_LINE = 'Next rung: the record.';

/** The line under a run that did not take the record: "@sam’s 1,300 still stands." ("Your 1,340 is still the record."). */
export function standsLine(record: GameRecord): string | null {
  if (record.score === null) return null;
  if (record.mine) return `Your ${recordScore(record.score)} is still the record.`;
  return `${possessive(record)} ${recordScore(record.score)} still stands.`;
}

/** The line under a run that took it: "You beat @sam’s 1,300." ("You beat your own 1,300."; "Nobody had set one yet." on an open record). */
export function beatLine(record: GameRecord): string {
  if (record.score === null) return 'The first record on this game.';
  if (record.mine) return `You beat your own ${recordScore(record.score)}.`;
  const name = holderName(record);
  return `You beat ${name}’s ${recordScore(record.score)}.`;
}

/** A guest's run that would take the record: the record is an account's, so it says how. */
export const RECORD_SIGN_IN_LINE = 'Sign in on your profile to hold the record.';

/** One row of `public.game_records` (the server sends only games past the gate), or null when it does not read. */
export function parseGameRecord(row: unknown): GameRecord | null {
  if (!isRecord(row) || typeof row.game !== 'string' || !row.game) return null;
  const score = row.score === null || row.score === undefined ? null : isScore(row.score) ? row.score : undefined;
  if (score === undefined) return null;
  const house = row.house === true;
  const handle = isHandle(row.handle) ? row.handle : null;
  return { game: row.game, score, holder: score === null ? null : { handle, house }, mine: score !== null && row.mine === true };
}

/** Rows of `public.game_records`, by game. */
export function parseGameRecords(rows: unknown): Map<string, GameRecord> {
  const out = new Map<string, GameRecord>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    const record = parseGameRecord(row);
    if (record) out.set(record.game, record);
  }
  return out;
}

/** The rungs of `score_rank`'s answer (since step 23: `top10`, `top3`, `record`), kept only from `COUNTS_MIN` players. */
export function parseRecordLadder(json: unknown): RecordLadder | null {
  if (!isRecord(json) || !(typeof json.players === 'number' && json.players >= COUNTS_MIN)) return null;
  const out: RecordLadder = {};
  if (isScore(json.top10)) out.top10 = json.top10;
  if (isScore(json.top3)) out.top3 = json.top3;
  if (isScore(json.record)) out.record = json.record;
  return out;
}

/** The function's answer to a claim: the record kept (as every player now reads it, the holder `mine`), or why not. */
export type RecordClaimAnswer = { ok: true; record: GameRecord } | { ok: false; reason: RecordReason };

/** Reads the function's 200 answer (`{verdict: 'record', record}` or `{verdict: 'refused', reason}`); null when it does not read. */
export function parseRecordClaimAnswer(json: unknown): RecordClaimAnswer | null {
  if (!isRecord(json)) return null;
  if (json.verdict === 'record') {
    const record = parseGameRecord(json.record);
    return record && record.score !== null ? { ok: true, record: { ...record, mine: true } } : null;
  }
  if (json.verdict === 'refused' && isRecordReason(json.reason)) return { ok: false, reason: json.reason };
  return null;
}
