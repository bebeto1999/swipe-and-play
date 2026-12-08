import { COUNTS_MIN, HOUSE_NAME, isHandle } from './creators';

/**
 * Global best scores, with sensible checks (`docs/global-best-scores.md`, the owner's decision of 2026-12-08). One codec and
 * one set of words for the web app (the card's tag, the result sticker) and the SQL
 * (`supabase/migrations/20261208040000_best_scores.sql`), hence here in `@sap/shared` (plain TS, no dependencies; the main
 * bundle carries it). The code still says "record" (v2.0 step 23's names); every word a player reads says "best score".
 *
 * The best score of a game is the highest score a signed-in account claimed after a run that beat it, kept by the
 * `claim_best` RPC (the player's own session, no web function) once it makes sense: an account (never a guest), the game past
 * the gate (from `COUNTS_MIN` plays, never a game by a creator under 16), a `play-start` of the game from that account
 * received within the run's window (`bestRunWindowMinutes`), at least `BEST_MIN_SECONDS` played, above the shown best, and no
 * wild jump (more than `BEST_JUMP_FACTOR` times the shown best, or with none yet the `BEST_JUMP_RANK`th-best other player's
 * best; with no other player's best above 0 to compare, any score: such a score is HELD for the owner and never shown). A
 * determined cheater can still fake one; reports (`report_best`, 3 accounts hide it until the owner looks, 20 reports a day
 * per account) and the owner's removal handle the rest. The display never says "verified". The holder is named only when they
 * have a public creator page (their handle), else "a player".
 */
/** The claim's RPC (`public.claim_best(p_game, p_score, p_seconds)`). */
export const BEST_CLAIM_RPC = 'claim_best';
/** The report's RPC (`public.report_best(p_game)`). */
export const BEST_REPORT_RPC = 'report_best';
/** Claims one account may send in 24 hours (refused and held ones count); the SQL holds the same number. */
export const RECORD_CLAIMS_PER_DAY = 20;
/** A claim needs a `play-start` of the game from the same account received at least this many minutes before it... */
export const BEST_RUN_WINDOW_MINUTES = 30;
/** ...or within the run's own seconds plus this many minutes, when that is longer (a long run)... */
export const BEST_RUN_SLACK_MINUTES = 10;
/** ...but never more than this many minutes. */
export const BEST_RUN_WINDOW_MAX_MINUTES = 180;
/** The window a claim of `seconds` played looks back over for its `play-start`, in minutes (the SQL's own arithmetic). */
export const bestRunWindowMinutes = (seconds: number): number =>
  Math.min(Math.max(BEST_RUN_WINDOW_MINUTES, (Number.isFinite(seconds) && seconds > 0 ? seconds : 0) / 60 + BEST_RUN_SLACK_MINUTES), BEST_RUN_WINDOW_MAX_MINUTES);
/** A claim's run lasted at least this many seconds of play. */
export const BEST_MIN_SECONDS = 3;
/** A score above this many times the reference (the shown best, else the `BEST_JUMP_RANK`th other player's best) is held. */
export const BEST_JUMP_FACTOR = 3;
/** With no best yet, the reference is this rank among the other players' bests (the best one's when there are fewer; none above 0: held). */
export const BEST_JUMP_RANK = 10;
/** Reports from different accounts that hide a shown best until the owner looks. */
export const BEST_REPORTS_TO_HIDE = 3;
/** Reports one account may send in 24 hours (on top of one per account per best). */
export const BEST_REPORTS_PER_DAY = 20;

/**
 * Why a claim's score is not shown, in the RPC's answer (never more than the word):
 * `account`: not a signed-in account; `limit`: the day's claims are spent; `gate`: the game shows no best now (under the
 * plays gate, a teen's game, not published, or its best hidden by reports); `no-run`: no `play-start` of the game from this
 * account within the run's window (`bestRunWindowMinutes`: 30 minutes, or the run's seconds plus 10 minutes, at most 3 hours);
 * `too-short`: under 3 seconds of play; `not-better`: it does not beat the shown best (or is not above 0 on a game with none,
 * or someone else got there first); `held`: a wild jump (or nothing to compare it with), kept for the owner to look at.
 */
export const RECORD_REASONS = ['account', 'limit', 'gate', 'no-run', 'too-short', 'not-better', 'held'] as const;
export type RecordReason = (typeof RECORD_REASONS)[number];
export const isRecordReason = (value: unknown): value is RecordReason => typeof value === 'string' && (RECORD_REASONS as readonly string[]).includes(value);

/**
 * What a report did (`report_best`'s answer): `reported` (counted), `hidden` (this report hid the best, or it was hidden
 * already), `already` (this account reported this best before), `own` (the caller holds it), `none` (no best shown on that
 * game), `account` (a guest or no account), `limit` (the account's reports of the day are spent).
 */
export const BEST_REPORT_ANSWERS = ['reported', 'hidden', 'already', 'own', 'none', 'account', 'limit'] as const;
export type BestReportAnswer = (typeof BEST_REPORT_ANSWERS)[number];
export const parseBestReportAnswer = (value: unknown): BestReportAnswer | null => (typeof value === 'string' && (BEST_REPORT_ANSWERS as readonly string[]).includes(value) ? (value as BestReportAnswer) : null);

/**
 * The report's words, in the best's tap menu (the comments' pattern, design.md: ask in place first, "Keep it" focused, then
 * one calm muted line). Offered to a signed-in account on someone else's best only.
 */
export const BEST_REPORT_LABEL = 'Report this score';
export const BEST_REPORT_ASK = 'Report this score as not a real run?';
export const BEST_REPORT_KEEP = 'Keep it';
export const BEST_REPORT_SEND = 'Report it';
/** The line after a report that did not go (offline, a server failure): nothing was counted. */
export const BEST_REPORT_FAILED_LINE = 'That didn’t send. Try again later.';
const BEST_REPORT_LINES: Record<BestReportAnswer, string> = {
  reported: 'Thanks, we’ll take a look.',
  hidden: 'Thanks, we’ll take a look.',
  already: 'You’ve reported this score already.',
  own: 'This best score is yours.',
  none: 'This score isn’t shown any more.',
  account: 'Sign in on your profile to report a score.',
  limit: 'That’s a lot of reports for one day. Try again tomorrow.',
};
/** The calm line under the tag after `report_best` answered. */
export const bestReportLine = (answer: BestReportAnswer): string => BEST_REPORT_LINES[answer];

/** Who holds a best score, as every player may read it: a handle only when the holder has a public creator page. */
export interface RecordHolder {
  /** The holder's handle (their creator page), or null: "a player". */
  handle: string | null;
  /** The house account (the team's own runs). */
  house: boolean;
}

/** A game's best score as the app shows it. `score` null: the game keeps one (past the gate) and nobody holds it yet. */
export interface GameRecord {
  game: string;
  score: number | null;
  holder: RecordHolder | null;
  /** The viewer holds it ("Best · you"). */
  mine: boolean;
}

/** The next rung on the leaderboard a score can reach (top 10, then top 3, then the best score), with the score that reaches it. */
export interface RecordRung {
  rung: 'top10' | 'top3' | 'record';
  at: number;
}

/** The leaderboard around a score, from the same bests "3 of 25 players beat this score" reads (`score_rank`, from `COUNTS_MIN` players). */
export interface RecordLadder {
  /** The 10th and the 3rd best of the other players at or under the shown best (absent: fewer players than that). */
  top10?: number;
  top3?: number;
  /** The shown best (absent: none yet, or hidden). */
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

/** The card's and the result's tag: "Best · @sam · 1,300", "Best · you · 1,340"; null without a held best. */
export function recordTagText(record: GameRecord | null | undefined): string | null {
  if (!record || record.score === null) return null;
  return `Best · ${holderName(record)} · ${recordScore(record.score)}`;
}

/** The target a best score arms ("Beat the best · 1,300"), on the card's shoulder and under the live score. */
export const recordTargetLabel = (score: number): string => `Beat the best · ${recordScore(score)}`;

/** The result's heading when the best score falls (and only then), and its tag. */
export const RECORD_FELL_TITLE = 'You did it!';
export const NEW_RECORD = 'New best score';

/** Whether a run's score takes the best: above it, or above 0 on a game whose best nobody holds yet. */
export function takesRecord(record: Pick<GameRecord, 'score'> | null | undefined, score: number): boolean {
  if (!record || !isScore(score)) return false;
  if (record.score === null) return score > 0;
  return score > record.score;
}

/** The next rung a score can reach: top 10, then top 3, then the best score; null when the score has it (or nothing is known). */
export function nextRung(score: number, ladder: RecordLadder | null | undefined, record: Pick<GameRecord, 'score'> | null | undefined): RecordRung | null {
  const top = record?.score ?? ladder?.record ?? null;
  if (ladder?.top10 !== undefined && score < ladder.top10 && (top === null || ladder.top10 <= top)) return { rung: 'top10', at: ladder.top10 };
  if (ladder?.top3 !== undefined && score < ladder.top3 && (top === null || ladder.top3 <= top)) return { rung: 'top3', at: ladder.top3 };
  if (top !== null && score <= top) return { rung: 'record', at: top };
  return null;
}

/**
 * "Next rung: top 10 at 980." (v2.0 step 25: the best's own rung reads "Next rung: the best score.", since the line after it,
 * `standsLine`, names its figure: there is always a reachable target, never the figure twice.)
 */
export function rungLine(rung: RecordRung): string {
  if (rung.rung === 'record') return RECORD_RUNG_LINE;
  const what = rung.rung === 'top10' ? 'top 10' : 'top 3';
  return `Next rung: ${what} at ${recordScore(rung.at)}.`;
}

/** v2.0 step 25: the rung line when the next rung is the best score itself. */
export const RECORD_RUNG_LINE = 'Next rung: the best score.';

/** The line under a run that did not take the best: "@sam’s 1,300 still stands." ("Your 1,340 is still the best score."). */
export function standsLine(record: GameRecord): string | null {
  if (record.score === null) return null;
  if (record.mine) return `Your ${recordScore(record.score)} is still the best score.`;
  return `${possessive(record)} ${recordScore(record.score)} still stands.`;
}

/** The line under a run that took it: "You beat @sam’s 1,300." ("You beat your own 1,300."; the first best on a game says so). */
export function beatLine(record: GameRecord): string {
  if (record.score === null) return 'You set the first best score on this game.';
  if (record.mine) return `You beat your own ${recordScore(record.score)}.`;
  const name = holderName(record);
  return `You beat ${name}’s ${recordScore(record.score)}.`;
}

/** A guest's run that would take the best: the best score is an account's, so it says how. */
export const RECORD_SIGN_IN_LINE = 'Sign in on your profile to hold the best score.';

/** One row of `public.records_for` (the server sends only games past the gate), or null when it does not read. */
export function parseGameRecord(row: unknown): GameRecord | null {
  if (!isRecord(row) || typeof row.game !== 'string' || !row.game) return null;
  const score = row.score === null || row.score === undefined ? null : isScore(row.score) ? row.score : undefined;
  if (score === undefined) return null;
  const house = row.house === true;
  const handle = isHandle(row.handle) ? row.handle : null;
  return { game: row.game, score, holder: score === null ? null : { handle, house }, mine: score !== null && row.mine === true };
}

/** Rows of `public.records_for`, by game. */
export function parseGameRecords(rows: unknown): Map<string, GameRecord> {
  const out = new Map<string, GameRecord>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    const record = parseGameRecord(row);
    if (record) out.set(record.game, record);
  }
  return out;
}

/** The rungs of `score_rank`'s answer (`top10`, `top3`, `record`: the shown best), kept only from `COUNTS_MIN` players. */
export function parseRecordLadder(json: unknown): RecordLadder | null {
  if (!isRecord(json) || !(typeof json.players === 'number' && json.players >= COUNTS_MIN)) return null;
  const out: RecordLadder = {};
  if (isScore(json.top10)) out.top10 = json.top10;
  if (isScore(json.top3)) out.top3 = json.top3;
  if (isScore(json.record)) out.record = json.record;
  return out;
}

/** The claim's arguments, as `claim_best` names them. */
export type ClaimBestArgs = { p_game: string; p_score: number; p_seconds: number };

/** The claim's answer: the best kept (as every player now reads it, the holder `mine`), or why it is not shown (`held` included). */
export type RecordClaimAnswer = { ok: true; record: GameRecord } | { ok: false; reason: RecordReason };

/**
 * Reads `claim_best`'s answer: `{verdict: 'best', best}`, `{verdict: 'held'}` or `{verdict: 'refused', reason}`; null when it
 * does not read.
 */
export function parseRecordClaimAnswer(json: unknown): RecordClaimAnswer | null {
  if (!isRecord(json)) return null;
  if (json.verdict === 'best') {
    const record = parseGameRecord(json.best);
    return record && record.score !== null ? { ok: true, record: { ...record, mine: true } } : null;
  }
  if (json.verdict === 'held') return { ok: false, reason: 'held' };
  if (json.verdict === 'refused' && isRecordReason(json.reason) && json.reason !== 'held') return { ok: false, reason: json.reason };
  return null;
}
