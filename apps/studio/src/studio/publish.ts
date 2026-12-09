/**
 * Publish: the studio sends a game to Swipe & Play's review and follows where it stands. The contract is
 * Swipe & Play's (packages/shared/src/reviews.ts, apps/api/src/reviews.ts, docs/merge-mminer.md "Step 7,
 * the review runs on the owner's server"); the names below are copies of its own, kept in step by its tests.
 *
 * POST /api/reviews on the studio's own origin (the CSP's connect-src 'self'), with the account's session as
 * a bearer and a multipart body: `build` = the zip of buildSapPackage(project, {sharedRuntime: true}) and
 * `rules` = "yes". GET /api/reviews lists the account's reviews, newest first. The review itself runs on the
 * owner's server, which pulls from a queue: "queued" can last a while when it is off, and is never an error.
 *
 * Which review is this project's: the studio keeps the last review id per project on this device. Not in
 * the project, which ships inside game.js (a new id there would change the build).
 */

/** Swipe & Play's REVIEWS_PATH. */
export const REVIEWS_PATH = '/api/reviews';
/** Swipe & Play's REVIEW_MAX_BYTES: the largest zip the studio may send. */
export const REVIEW_MAX_BYTES = 15 * 1024 * 1024;
/** Swipe & Play's REVIEWS_PER_DAY. */
export const REVIEWS_PER_DAY = 5;
/** Swipe & Play's REVIEWS_PER_DAY_NEW and NEW_CREATOR_DAYS (2026-12-09): a new creator's limit, until a game of theirs is a week old. */
export const REVIEWS_PER_DAY_NEW = 2;
export const NEW_CREATOR_DAYS = 7;
/** How often the studio asks while a review is queued or under way. */
export const REVIEW_POLL_MS = 10_000;

/** Swipe & Play's REVIEW_STATUSES (`uploading` never leaves its server). */
export const REVIEW_STATUSES = ['uploading', 'queued', 'reviewing', 'published', 'refused', 'error'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
/** Swipe & Play's REVIEW_REASONS. */
export const REVIEW_REASONS = ['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account'] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];
export interface ReviewRefusal { reason: ReviewReason; text?: string }

/** Swipe & Play's NAME_POLICY (@sap/shared/names): the names part of the rules the creator ticks. */
export const NAME_POLICY = 'How a game plays is free to borrow. Its name, characters, art, sounds and level layouts are not: give your game your own. Your lines may talk about other games; the names you give may not be theirs.';

/** The rules the creator ticks before Publish (sent as rules=yes). */
export const PUBLISH_RULES: readonly string[] = [
  NAME_POLICY,
  'Pictures, models and sounds you add are yours to share. A face photo is only ever your own.',
  'No rude words, and no links, emails or asks to talk on another app, in the game or its scripts.',
  'Every game is checked before anyone plays it. A refused game tells you why; fix it and publish again.',
];
/** What a teen (13 to 15) reads before publishing; the camera is already shut for them. */
export const TEEN_PICTURE_RULE = 'You are under 16, so pictures of real people are refused: use drawn art, the library, or the AI maker\'s pictures.';

const isStatus = (v: unknown): v is ReviewStatus => typeof v === 'string' && (REVIEW_STATUSES as readonly string[]).includes(v);
const isReason = (v: unknown): v is ReviewReason => typeof v === 'string' && (REVIEW_REASONS as readonly string[]).includes(v);

export interface Review {
  id: string;
  title: string;
  status: ReviewStatus;
  reasons: ReviewRefusal[];
  /** The published game's id (u-<12 hex>), played from the game origin at /u/<game>/. */
  game: string | null;
  createdAt: string;
}

/** Why an upload did not go: the server's answers, a network failure, or anything else. */
export type SendProblem = 'session' | 'not-allowed' | 'too-big' | 'fields' | 'zip' | 'limit' | 'unavailable' | 'not-configured' | 'network' | 'other';
export type SendResult =
  | { ok: true; review: { id: string; status: ReviewStatus; reused: boolean } }
  | { ok: false; problem: SendProblem; detail?: string };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: Fetch = (input, init) => fetch(input, init);

const SEND_PROBLEMS: readonly SendProblem[] = ['session', 'not-allowed', 'too-big', 'fields', 'zip', 'limit', 'unavailable', 'not-configured'];
const STATUS_PROBLEM: Record<number, SendProblem> = { 401: 'session', 403: 'not-allowed', 413: 'too-big', 422: 'fields', 429: 'limit', 503: 'unavailable' };

async function problemOf(res: Response): Promise<{ problem: SendProblem; detail?: string }> {
  let body: { error?: unknown; problem?: unknown; fields?: unknown } = {};
  try { body = await res.json() as typeof body; } catch { /* not JSON: judged by the status */ }
  const named = typeof body.error === 'string' && (SEND_PROBLEMS as readonly string[]).includes(body.error) ? body.error as SendProblem : null;
  const problem = named ?? STATUS_PROBLEM[res.status] ?? 'other';
  const detail = typeof body.problem === 'string' ? body.problem : Array.isArray(body.fields) ? body.fields.filter((f) => typeof f === 'string').join(', ') || undefined : undefined;
  return detail ? { problem, detail } : { problem };
}

/** Sends a build for review. The caller checked the listing and the build first; the server checks again. */
export async function sendForReview(zip: Uint8Array, token: string, opts: { fetch?: Fetch; filename?: string } = {}): Promise<SendResult> {
  if (zip.byteLength > REVIEW_MAX_BYTES) return { ok: false, problem: 'too-big' };
  const form = new FormData();
  form.append('build', new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), opts.filename ?? 'game-swipeandplay.zip');
  form.append('rules', 'yes');
  let res: Response;
  try {
    res = await (opts.fetch ?? defaultFetch)(REVIEWS_PATH, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  } catch {
    return { ok: false, problem: 'network' };
  }
  if (res.status !== 202 && res.status !== 200) return { ok: false, ...await problemOf(res) };
  try {
    const body = await res.json() as { review?: { id?: unknown; status?: unknown; reused?: unknown } };
    const r = body.review;
    if (!r || typeof r.id !== 'string' || !r.id || !isStatus(r.status)) return { ok: false, problem: 'other' };
    return { ok: true, review: { id: r.id, status: r.status, reused: r.reused === true } };
  } catch {
    return { ok: false, problem: 'other' };
  }
}

/** One review row from the server, or null when it is not one. Unknown reasons are dropped. */
export function readReview(raw: unknown): Review | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || !isStatus(r.status)) return null;
  const reasons = Array.isArray(r.reasons)
    ? r.reasons.flatMap((x): ReviewRefusal[] => {
      const o = typeof x === 'object' && x !== null ? x as Record<string, unknown> : {};
      if (!isReason(o.reason)) return [];
      return typeof o.text === 'string' && o.text.trim() ? [{ reason: o.reason, text: o.text.trim() }] : [{ reason: o.reason }];
    })
    : [];
  return {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : '',
    status: r.status,
    reasons,
    game: typeof r.game === 'string' && r.game ? r.game : null,
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
  };
}

export type ListResult = { ok: true; reviews: Review[] } | { ok: false; problem: SendProblem };

/** The account's reviews, newest first. */
export async function listReviews(token: string, opts: { fetch?: Fetch } = {}): Promise<ListResult> {
  let res: Response;
  try {
    res = await (opts.fetch ?? defaultFetch)(REVIEWS_PATH, { method: 'GET', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  } catch {
    return { ok: false, problem: 'network' };
  }
  if (!res.ok) return { ok: false, problem: (await problemOf(res)).problem };
  try {
    const body = await res.json() as { reviews?: unknown };
    const rows = Array.isArray(body.reviews) ? body.reviews : [];
    return { ok: true, reviews: rows.map(readReview).filter((r): r is Review => r !== null) };
  } catch {
    return { ok: false, problem: 'other' };
  }
}

/** A published game's id: u- and 12 hex. */
export const GAME_ID = /^u-[0-9a-f]{12}$/;

/**
 * Where a published game is played in the app: its card in the Feed tab (feed=1 opens the feed for every
 * player, whatever arm of the swipe-or-grid test they are in; the app fetches the game by id when it is
 * not among the newest). Relative, because the studio is served at /studio/ on the app's own site. Null
 * for anything that is not a published game's id.
 */
export function feedLink(game: string | null): string | null {
  return game && GAME_ID.test(game) ? `/?feed=1&g=${game}` : null;
}

/** Whether the studio keeps asking about this review. */
export const pending = (status: ReviewStatus): boolean => status === 'uploading' || status === 'queued' || status === 'reviewing';

/** What the creator reads when an upload does not go. */
export function sendWords(problem: SendProblem): string {
  switch (problem) {
    case 'session': return 'Your sign-in has run out. Sign in again on Swipe & Play, then publish.';
    case 'not-allowed': return 'This account cannot publish games. Publishing is for accounts of 13 and over: check your age on your Swipe & Play profile.';
    case 'too-big': return 'The build is over 15 MB. Remove some files in Assets, then publish.';
    case 'fields': case 'zip': return 'The build did not arrive whole. Publish again.';
    case 'limit': return `That's all the games you can send for review today. New creators can send ${REVIEWS_PER_DAY_NEW} a day; ${NEW_CREATOR_DAYS} days after your first game goes live, you can send ${REVIEWS_PER_DAY}. Publish this one tomorrow.`;
    case 'unavailable': return 'Publishing is not answering right now. Try again in a few minutes.';
    case 'not-configured': return 'Publishing is not switched on here yet.';
    case 'network': return 'Your game did not send. Check your connection and try again.';
    default: return 'Your game did not send. Try again in a moment.';
  }
}

/** A review's state in a few words. */
export function statusWords(status: ReviewStatus): string {
  switch (status) {
    case 'uploading': case 'queued': return 'Waiting for review';
    case 'reviewing': return 'Being reviewed';
    case 'published': return 'Published';
    case 'refused': return 'Not published';
    case 'error': return 'The review could not finish';
  }
}

/** The line under a review's state. */
export function statusLine(status: ReviewStatus): string {
  switch (status) {
    case 'uploading': case 'queued': return 'Your game is in line. A review takes seconds, a bit longer with your own pictures. You can leave this page.';
    case 'reviewing': return 'The words, names and pictures are being checked.';
    case 'published': return 'It is in the feed now. Your games and where they stand are also under Create on Swipe & Play.';
    case 'refused': return 'Here is why. Fix these, then publish again.';
    case 'error': return 'Nothing is wrong with your game. Send it again: it does not count as another review.';
  }
}

/** Calm words for one refusal (never the filters' flags). */
export function reasonWords(r: ReviewRefusal): string {
  const t = r.text;
  switch (r.reason) {
    case 'build': return t ? `The build: ${t}` : 'The build is not one the studio made as it is. Publish it again from here.';
    case 'title': return 'The title: change it. It may not use rude words or another game\'s name, and it is 1 to 60 characters.';
    case 'words': return t ? `Words the feed does not allow, in ${t}. Change them.` : 'Words the feed does not allow. Change them.';
    case 'name': return t ? `Another game's name, in ${t}. Give yours its own names.` : 'Another game\'s name. Give yours its own names.';
    case 'picture': return t ? `A picture did not pass the check: ${t}. Replace it in Assets.` : 'A picture did not pass the check. Replace it in Assets.';
    case 'face': return 'Face photos are for players 16 and over. Remove the face picture in Assets.';
    case 'person': return t ? `A picture of a real person (${t}). Under 16, use drawn or library art instead.` : 'A picture of a real person. Under 16, use drawn or library art instead.';
    case 'account': return 'This account may not publish right now.';
  }
}

const STORE_KEY = 'mminer:sap-reviews';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function readStore(s: Store | null): Record<string, string> {
  try {
    const raw = JSON.parse(s?.getItem(STORE_KEY) ?? '{}') as unknown;
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {};
  } catch { return {}; }
}

/** The last review this project was sent to, on this device. */
export function projectReview(projectId: string, s: Store | null = storage()): string | null {
  return readStore(s)[projectId] ?? null;
}

/** Remembers the project's latest review. */
export function rememberReview(projectId: string, reviewId: string, s: Store | null = storage()): void {
  if (!s) return;
  const all = readStore(s);
  all[projectId] = reviewId;
  try { s.setItem(STORE_KEY, JSON.stringify(all)); } catch { /* storage full or blocked: the review still runs */ }
}
