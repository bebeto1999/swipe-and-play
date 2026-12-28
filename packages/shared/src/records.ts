import { language, num, t } from './i18n';
import { COUNTS_MIN, HOUSE_NAME, isAvatar, isHandle } from './creators';
import { isScreenedPhotoPath } from './photo';

/**
 * Global best scores, with sensible checks (`docs/global-best-scores.md`, the owner's decision of 2026-12-08). One codec and
 * one set of words for the web app (the card's tag, the result sticker) and the SQL
 * (`supabase/migrations/20261208040000_best_scores.sql`), hence here in `@sap/shared` (plain TS, no dependencies; the main
 * bundle carries it). The code still says "record" (v2.0 step 23's names); every word a player reads says "best score".
 *
 * The best score of a game is the highest score a signed-in account claimed after a run that beat it, kept by the
 * `claim_best` RPC (the player's own session, no web function) once it makes sense: an account (never a guest), the game past
 * the gate (published, not held, never a game by a creator under 16; since the owner's request of 2026-12-09 from its first
 * play, no longer from `COUNTS_MIN` plays), a `play-start` of the game from that account received within the run's window
 * (`bestRunWindowMinutes`), at least `BEST_MIN_SECONDS` played, above the shown best, and no wild jump: once at least
 * `BEST_JUMP_RANK` other players have a best above 0, a score over `BEST_JUMP_FACTOR` times the greater of the shown best and
 * the `BEST_JUMP_RANK`th-best other player's best is HELD for the owner and never shown. Before that nothing is held (since
 * 2026-12-28, the owner's rule: the first player sets the best, and whoever beats it is shown at once). A determined cheater can still fake one; reports (`report_best`, 3 accounts
 * hide it until the owner looks, 20 reports a day per account) and the owner's removal handle the rest. The display never
 * says "verified". The holder is named by the handle of any account that picked one (since 2026-12-09; before, only with a
 * public creator page), with its drawn avatar, else "a player".
 */
/** The claim's RPC (`public.claim_best(p_game, p_score, p_seconds)`). */
export const BEST_CLAIM_RPC = 'claim_best';
/** The report's RPC (`public.report_best(p_game)`). */
export const BEST_REPORT_RPC = 'report_best';
/**
 * Claims one account may send in 24 hours (refused and held ones count); the SQL holds the same number. 60 since weekly crowns
 * (2026-12-10; it was 20): a run that beats the player's own best of the week is a claim too.
 */
export const RECORD_CLAIMS_PER_DAY = 60;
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
/** A score above this many times the reference is held, once `BEST_JUMP_RANK` other players have a best (the greater of the shown best and theirs). */
export const BEST_JUMP_FACTOR = 3;
/** With no best yet, the reference is this rank among the other players' bests (the best one's when there are fewer; none above 0: shown, since 2026-12-09). */
export const BEST_JUMP_RANK = 10;
/** Reports from different accounts that hide a shown best until the owner looks. */
export const BEST_REPORTS_TO_HIDE = 3;
/** Reports one account may send in 24 hours (on top of one per account per best). */
export const BEST_REPORTS_PER_DAY = 20;

/**
 * Why a claim's score is not shown, in the RPC's answer (never more than the word):
 * `account`: not a signed-in account; `limit`: the day's claims are spent; `gate`: the game shows no best now (a teen's game,
 * not published, held, or its best hidden by reports); `no-run`: no `play-start` of the game from this
 * account within the run's window (`bestRunWindowMinutes`: 30 minutes, or the run's seconds plus 10 minutes, at most 3 hours);
 * `too-short`: under 3 seconds of play; `not-better`: it does not beat the shown best (or is not above 0 on a game with none,
 * or someone else got there first); `held`: a wild jump, kept for the owner to look at.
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
export const BEST_REPORT_LABEL = t('Report this score');
export const BEST_REPORT_ASK = t('Report this score as not a real run?');
export const BEST_REPORT_KEEP = t('Keep it');
export const BEST_REPORT_SEND = t('Report it');
/** The line after a report that did not go (offline, a server failure): nothing was counted. */
export const BEST_REPORT_FAILED_LINE = t('That didn’t send. Try again later.');
const BEST_REPORT_LINES: Record<BestReportAnswer, string> = {
  reported: t('Thanks, we’ll take a look.'),
  hidden: t('Thanks, we’ll take a look.'),
  already: t('You’ve reported this score already.'),
  own: t('This best score is yours.'),
  none: t('This score isn’t shown any more.'),
  account: t('Sign in on your profile to report a score.'),
  limit: t('That’s a lot of reports for one day. Try again tomorrow.'),
};
/** The calm line under the tag after `report_best` answered. */
export const bestReportLine = (answer: BestReportAnswer): string => BEST_REPORT_LINES[answer];

/**
 * Who holds a best score, as every player may read it: since 2026-12-09 the handle of any account that picked one (not held
 * or removed by creator reports), with its library avatar, and whether a creator page goes with it.
 */
export interface RecordHolder {
  /** The holder's handle, or null: "a player". */
  handle: string | null;
  /** The holder's library avatar id (`AVATARS`), drawn beside the handle; absent without one. */
  avatar?: string;
  /**
   * Faces everywhere (part 4b): the holder's screened profile photo (`photos/<id>/<sha256>.<ext>`), sent by the server only
   * for a holder of 16 and over (`20261210080000_milestones.sql` `private.record_holder`); absent: the drawn avatar shows.
   */
  photo?: string;
  /** The owner's verified badge (part 4b): shown beside the handle. */
  verified?: boolean;
  /** The holder has a public creator page (a published game): the tag's menu opens it; absent: no page. */
  page?: boolean;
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
  /** Weekly crowns (2026-12-10): this week's top 3 and the viewer's own place; absent from a server before that migration. */
  week?: WeekBoard;
}

/**
 * Weekly crowns (the owner's request of 2026-12-09, `supabase/migrations/20261210030000_weekly_crowns.sql`): every game with a
 * best score also keeps a top 3 of the week, starting again every Monday at 00:00 UTC. A run counts for the week under the
 * best score's own checks (`claim_best`: an account, the run's window, `BEST_MIN_SECONDS`, the jump hold, reports); the app
 * sends a run that beats the player's own best of the week (`takesWeek`). First place is the week's crown. A place names its
 * holder as the best does (any account's handle, its library avatar; a teen's too, nothing more), else "a player".
 */
export interface WeekPlace {
  /** 1 to 3. */
  place: number;
  score: number;
  handle: string | null;
  /** The holder's library avatar id (`AVATARS`), only with a handle. */
  avatar?: string;
  /** Faces everywhere (part 4b): the holder's screened photo, only with a handle and only for 16 and over (the server's rule). */
  photo?: string;
  /** The owner's verified badge (part 4b). */
  verified?: boolean;
  /** The viewer holds this place. */
  mine: boolean;
}

export interface WeekBoard {
  /** The week's Monday (UTC), "2026-12-07". */
  week: string;
  /** Up to 3 places, first first (empty: nobody this week yet). */
  top: WeekPlace[];
  /** The viewer's own best of the week and its place (any place); null: none this week (or a guest). */
  mine: { place: number; score: number } | null;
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
export const recordScore = (score: number): string => num(Math.round(score));

/** The holder's name in the app's words: "you", the house account's name, "@handle", or "a player". */
export function holderName(record: Pick<GameRecord, 'holder' | 'mine'>): string {
  if (record.mine) return t('you');
  if (record.holder?.house) return HOUSE_NAME;
  if (record.holder?.handle) return `@${record.holder.handle}`;
  return t('a player');
}

/** The holder's name at the start of a sentence ("@sam’s 1,300", "A player’s 1,300"). */
const possessive = (record: Pick<GameRecord, 'holder' | 'mine'>): string => {
  if (record.mine) return 'Your';
  return record.holder?.house || record.holder?.handle ? `${holderName(record)}’s` : 'A player’s';
};

/** The card's and the result's tag: "Best · @sam · 1,300", "Best · you · 1,340"; null without a held best. */
export function recordTagText(record: GameRecord | null | undefined): string | null {
  if (!record || record.score === null) return null;
  return t`Best · ${holderName(record)} · ${recordScore(record.score)}`;
}

/** In a run: past the best, and a game with no best yet. */
export const RECORD_AHEAD = t('You’re ahead!');
export const RECORD_SET_FIRST = t('Set the best!');
/**
 * What stands beside the live score during every run (the owner, 2026-12-27: the best shows in any game, not only after Beat): the best to beat,
 * the player's own, or that there is none yet; and once the run is past it, that it is.
 */
export const recordGoalLabel = (record: GameRecord, score: number | null): string =>
  record.score === null ? RECORD_SET_FIRST : score !== null && takesRecord(record, score) ? RECORD_AHEAD : record.mine ? t`Your best · ${recordScore(record.score)}` : t`Best · ${recordScore(record.score)}`;

/** The result's heading when the best score falls (and only then), and its tag. */
export const RECORD_FELL_TITLE = t('You did it!');
export const NEW_RECORD = t('New best score');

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
  return rung.rung === 'top10' ? t`Next rung: top 10 at ${recordScore(rung.at)}.` : t`Next rung: top 3 at ${recordScore(rung.at)}.`;
}

/** v2.0 step 25: the rung line when the next rung is the best score itself. */
export const RECORD_RUNG_LINE = t('Next rung: the best score.');

/** The line under a run that did not take the best: "@sam’s 1,300 still stands." ("Your 1,340 is still the best score."). */
export function standsLine(record: GameRecord): string | null {
  if (record.score === null) return null;
  if (record.mine) return t`Your ${recordScore(record.score)} is still the best score.`;
  return language() === 'en' ? `${possessive(record)} ${recordScore(record.score)} still stands.` : t`The ${recordScore(record.score)} of ${holderName(record)} still stands.`;
}

/** The line under a run that took it: "You beat @sam’s 1,300." ("You beat your own 1,300."; the first best on a game says so). */
export function beatLine(record: GameRecord): string {
  if (record.score === null) return t('You set the first best score on this game.');
  if (record.mine) return t`You beat your own ${recordScore(record.score)}.`;
  const name = holderName(record);
  return t`You beat ${name}’s ${recordScore(record.score)}.`;
}

/** A guest's run that would take the best: the best score is an account's, so it says how. */
export const RECORD_SIGN_IN_LINE = t('Sign in on your profile to hold the best score.');

/** 2026-12-09: a guest's run on a game nobody holds yet (now every new game): theirs would be the first, once signed in. */
export const RECORD_GUEST_FIRST_LINE = t('Yours would be the first best score here.');

/** The line over a guest's run that would take the best: "You beat @sam’s 1,300.", or on an open game, `RECORD_GUEST_FIRST_LINE`. */
export function guestBeatLine(record: GameRecord): string {
  return record.score === null ? RECORD_GUEST_FIRST_LINE : beatLine(record);
}

/** The week's crown on the card's shoulder: "@kim · this week" ("you · this week", "a player · this week"); null with nobody yet. */
export const CROWN_WORDS = t('this week');
export function crownName(place: Pick<WeekPlace, 'handle' | 'mine'>): string {
  if (place.mine) return t('you');
  return place.handle ? `@${place.handle}` : t('a player');
}
export function crownTagText(week: WeekBoard | null | undefined): string | null {
  const first = week?.top[0];
  return first ? `${crownName(first)} · ${CROWN_WORDS}` : null;
}

/** The result panel's weekly board. */
export const WEEK_BOARD_TITLE = t('Top 3 this week');

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  if (language() === 'fr') return n === 1 ? '1er' : `${n}e`;
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
}

/** The viewer's place this week: "You hold this week’s crown." / "You’re 2nd this week."; null without a run this week. */
export function weekPlaceLine(week: WeekBoard | null | undefined): string | null {
  const mine = week?.mine;
  if (!mine) return null;
  return mine.place === 1 ? t('You hold this week’s crown.') : t`You’re ${ordinal(mine.place)} this week.`;
}

/** A guest's run that would have counted for the week. */
export const WEEK_SIGN_IN_LINE = t('Sign in on your profile to get on this week’s board.');

/** Whether a run counts for the week: above 0 and above the viewer's own best of the week (false before the server keeps weeks). */
export function takesWeek(week: WeekBoard | null | undefined, score: number): boolean {
  if (!week || !isScore(score) || score <= 0) return false;
  return week.mine === null || score > week.mine.score;
}

/** The place a run would take in the week's top 3 (a tie goes to whoever got there first); null outside it. */
export function weekTopPlace(week: WeekBoard | null | undefined, score: number): number | null {
  if (!week || !isScore(score) || score <= 0) return null;
  const others = week.top.filter((place) => !place.mine);
  const place = others.filter((other) => other.score >= score).length + 1;
  return place <= 3 ? place : null;
}

/** The Activity row when someone took a crown the player held: "@kim took your crown on Hop — take it back". */
export function crownAlertLine(byHandle: string | null, title: string): string {
  return t`${byHandle ? `@${byHandle}` : t('A player')} took your crown on ${title} — take it back`;
}

/** `week` of `records_for` and `claim_best` (`private.crown_week_json`), or null when it does not read. */
export function parseWeekBoard(json: unknown): WeekBoard | null {
  if (!isRecord(json) || typeof json.week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(json.week) || !Array.isArray(json.top)) return null;
  const top: WeekPlace[] = [];
  for (const row of json.top) {
    if (!isRecord(row) || !isPlace(row.place) || row.place > 3 || !isScore(row.score)) continue;
    const handle = isHandle(row.handle) ? row.handle : null;
    const avatar = handle && isAvatar(row.avatar) ? row.avatar : undefined;
    top.push({ place: row.place, score: row.score, handle, ...(avatar ? { avatar } : {}), ...faceOf(handle, row), mine: row.mine === true });
  }
  top.sort((a, b) => a.place - b.place);
  const mine = isRecord(json.mine) && isPlace(json.mine.place) && isScore(json.mine.score) ? { place: json.mine.place, score: json.mine.score } : null;
  return { week: json.week, top: top.slice(0, 3), mine };
}

const isPlace = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1;

/**
 * Faces everywhere (part 4b): a holder's photo and badge as a row names them, only with a handle (a photo only when it is a
 * screened picture's key: the server sends one for 16 and over alone). Spread into a holder or a place.
 */
function faceOf(handle: string | null, row: Record<string, unknown>): { photo?: string; verified?: boolean } {
  if (!handle) return {};
  return { ...(isScreenedPhotoPath(row.photo) ? { photo: row.photo } : {}), ...(row.verified === true ? { verified: true } : {}) };
}

/** One row of `public.records_for` (the server sends only games past the gate), or null when it does not read. */
export function parseGameRecord(row: unknown): GameRecord | null {
  if (!isRecord(row) || typeof row.game !== 'string' || !row.game) return null;
  const score = row.score === null || row.score === undefined ? null : isScore(row.score) ? row.score : undefined;
  if (score === undefined) return null;
  const house = row.house === true;
  const handle = isHandle(row.handle) ? row.handle : null;
  // 2026-12-09: the avatar and the creator page go with a handle only. A server before that migration sends no `page`, and
  // its handle came only with a creator page (a published game): a handle alone then means a page.
  const avatar = handle && isAvatar(row.avatar) ? row.avatar : undefined;
  const page = handle !== null && (row.page === true || row.page === undefined);
  const holder: RecordHolder = { handle, ...(avatar ? { avatar } : {}), ...faceOf(handle, row), ...(page ? { page } : {}), house };
  const week = parseWeekBoard(row.week);
  return { game: row.game, score, holder: score === null ? null : holder, mine: score !== null && row.mine === true, ...(week ? { week } : {}) };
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

/**
 * The claim's answer: the best kept (as every player now reads it, the holder `mine`, with the week's board since weekly
 * crowns), the run kept for the week's board only (`record` null: the best stands), or why it is not shown (`held` included).
 */
export type RecordClaimAnswer = { ok: true; record: GameRecord } | { ok: true; record: null; week: WeekBoard } | { ok: false; reason: RecordReason };

/**
 * Reads `claim_best`'s answer: `{verdict: 'best', best, week?}`, `{verdict: 'week', week}`, `{verdict: 'held'}` or
 * `{verdict: 'refused', reason}`; null when it does not read.
 */
export function parseRecordClaimAnswer(json: unknown): RecordClaimAnswer | null {
  if (!isRecord(json)) return null;
  if (json.verdict === 'best') {
    const record = parseGameRecord(json.best);
    const week = parseWeekBoard(json.week);
    return record && record.score !== null ? { ok: true, record: { ...record, mine: true, ...(week ? { week } : {}) } } : null;
  }
  if (json.verdict === 'week') {
    const week = parseWeekBoard(json.week);
    return week ? { ok: true, record: null, week } : null;
  }
  if (json.verdict === 'held') return { ok: false, reason: 'held' };
  if (json.verdict === 'refused' && isRecordReason(json.reason) && json.reason !== 'held') return { ok: false, reason: json.reason };
  return null;
}

/**
 * Weekly crowns (2026-12-10): a player's trophies (`public.player_trophies(p_handle)`, any caller), for the profile part that
 * comes later: crowns (this week's first places held now), bests (all-time bests held now), podiums (weeks that ended in the
 * top 3) and streak (days in a row with a play, up to today or yesterday). The creator pages' rule for teens: a teen's (or an
 * unknown band's) carries the handle, the library avatar and the trophies, never the streak (null).
 */
export const PLAYER_TROPHIES_RPC = 'player_trophies';

export interface PlayerTrophies {
  handle: string;
  /** The library avatar id (`AVATARS`); absent without one. */
  avatar?: string;
  crowns: number;
  bests: number;
  podiums: number;
  /** Null: not shown (a teen or an unknown band). */
  streak: number | null;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** `player_trophies`' answer; null when nobody visible holds the handle, or it does not read. */
export function parsePlayerTrophies(json: unknown): PlayerTrophies | null {
  if (!isRecord(json) || !isHandle(json.handle) || !isCount(json.crowns) || !isCount(json.bests) || !isCount(json.podiums)) return null;
  const streak = isCount(json.streak) ? json.streak : null;
  const avatar = isAvatar(json.avatar) ? json.avatar : undefined;
  return { handle: json.handle, ...(avatar ? { avatar } : {}), crowns: json.crowns, bests: json.bests, podiums: json.podiums, streak };
}
