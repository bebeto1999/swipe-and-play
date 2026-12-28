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
 *
 * Game updates (the owner, 2026-12-14: "I publish the same game instead of updating it, it publish it again"):
 * the studio also keeps, per project on this device, the id of the game the project has in the feed
 * (`projectGame`), learnt when a review of it is published. A project with one sends `replaces=<game id>`:
 * the build that passes UPDATES that game (same card, likes, comments and best scores) instead of adding a
 * second one. The link outlives a refused or failed update. Swipe & Play refuses an update the game cannot
 * take (409 `update-gone`, `update-held`, `update-same`), and never makes a second game instead.
 *
 * What Publish needs (the owner, 2026-12-14: "you can only publish if all the conditions are filled"):
 * `publishConditions`, the four required conditions the Export screen ticks above its big button; and the
 * downloads wait for a published game inside Swipe & Play (`downloadsLocked`).
 */

import { t as tr } from '@sap/shared/i18n';
import { said } from '../i18n/say';

/** Swipe & Play's REVIEWS_PATH. */
export const REVIEWS_PATH = '/api/reviews';
/** Swipe & Play's REVIEW_REPLACES_FIELD: the form field naming the game an update replaces. */
export const REVIEW_REPLACES_FIELD = 'replaces';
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
export const REVIEW_REASONS = ['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account', 'voice', 'remix'] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];
export interface ReviewRefusal { reason: ReviewReason; text?: string }

/** Swipe & Play's NAME_POLICY (@sap/shared/names): the names part of the rules the creator ticks. */
export const NAME_POLICY = tr('How a game plays is free to borrow. Its name, characters, art, sounds and level layouts are not: give your game your own. Your lines may talk about other games; the names you give may not be theirs.');

/** The rules the creator ticks before Publish (sent as rules=yes). */
export const PUBLISH_RULES: readonly string[] = [
  NAME_POLICY,
  tr('Pictures, models and sounds you add are yours to share. A face photo is only ever your own.'),
  tr('No rude words, and no links, emails or asks to talk on another app, in the game or its scripts.'),
  tr('Every game is checked before anyone plays it. A refused game tells you why; fix it and send it again.'),
];
/** What a teen (13 to 15) reads before publishing; the camera is already shut for them. */
export const TEEN_PICTURE_RULE = tr('You are under 16, so pictures of real people are refused: use drawn art, the library, or the AI maker\'s pictures.');

const isStatus = (v: unknown): v is ReviewStatus => typeof v === 'string' && (REVIEW_STATUSES as readonly string[]).includes(v);
const isReason = (v: unknown): v is ReviewReason => typeof v === 'string' && (REVIEW_REASONS as readonly string[]).includes(v);

export interface Review {
  id: string;
  title: string;
  status: ReviewStatus;
  reasons: ReviewRefusal[];
  /** The published game's id (u-<12 hex>): a new game's own, or the game an update replaced. */
  game: string | null;
  /** The game this build was sent to update (u-<12 hex>), or null for a new game. */
  replaces: string | null;
  createdAt: string;
}

/**
 * Why an upload did not go: the server's answers, a network failure, or anything else. The update ones:
 * `update-gone` the game to update is no longer this account's on Swipe & Play, `update-held` it is not in
 * the feed right now, `update-same` this exact version was the game's before a newer one replaced it.
 */
export type SendProblem = 'session' | 'not-allowed' | 'too-big' | 'fields' | 'zip' | 'limit' | 'unavailable' | 'not-configured' | 'update-gone' | 'update-held' | 'update-same' | 'network' | 'other';
export type SendResult =
  | { ok: true; review: { id: string; status: ReviewStatus; reused: boolean } }
  | { ok: false; problem: SendProblem; detail?: string };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: Fetch = (input, init) => fetch(input, init);

/** How long a build may take to go, and one look at the reviews. A build of 15 MB on a weak phone line (about 0.25 Mbit/s) needs most of it: with 3 minutes
 * every try was cut (2026-12-28), and the server waits 10. */
export const SEND_LIMIT_MS = 570_000;
const READ_LIMIT_MS = 20_000;
/** Ends a request that never settles, so nothing stays on "Sending…" for good; nothing where the browser cannot. */
export const within = (ms: number): { signal?: AbortSignal } => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(ms) } : {});

const SEND_PROBLEMS: readonly SendProblem[] = ['session', 'not-allowed', 'too-big', 'fields', 'zip', 'limit', 'unavailable', 'not-configured', 'update-gone', 'update-held', 'update-same'];
const STATUS_PROBLEM: Record<number, SendProblem> = { 401: 'session', 403: 'not-allowed', 413: 'too-big', 422: 'fields', 429: 'limit', 503: 'unavailable' };

async function problemOf(res: Response): Promise<{ problem: SendProblem; detail?: string }> {
  let body: { error?: unknown; problem?: unknown; fields?: unknown } = {};
  try { body = await res.json() as typeof body; } catch { /* not JSON: judged by the status */ }
  const named = typeof body.error === 'string' && (SEND_PROBLEMS as readonly string[]).includes(body.error) ? body.error as SendProblem : null;
  const problem = named ?? STATUS_PROBLEM[res.status] ?? 'other';
  const detail = typeof body.problem === 'string' ? body.problem : Array.isArray(body.fields) ? body.fields.filter((f) => typeof f === 'string').join(', ') || undefined : undefined;
  return detail ? { problem, detail } : { problem };
}

/**
 * Sends a build for review. The caller checked the listing and the build first; the server checks again.
 * `replaces`: the game this project already has in the feed (a published game's id): the build updates it
 * instead of becoming a second game. Anything that is not a game id is left out.
 */
export async function sendForReview(zip: Uint8Array, token: string, opts: { fetch?: Fetch; filename?: string; replaces?: string | null; limitMs?: number } = {}): Promise<SendResult> {
  if (zip.byteLength > REVIEW_MAX_BYTES) return { ok: false, problem: 'too-big' };
  const form = new FormData();
  form.append('build', new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), opts.filename ?? 'game-swipeandplay.zip');
  form.append('rules', 'yes');
  if (opts.replaces && GAME_ID.test(opts.replaces)) form.append(REVIEW_REPLACES_FIELD, opts.replaces);
  let res: Response;
  try {
    res = await (opts.fetch ?? defaultFetch)(REVIEWS_PATH, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, ...within(opts.limitMs ?? SEND_LIMIT_MS) });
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
    replaces: typeof r.replaces === 'string' && GAME_ID.test(r.replaces) ? r.replaces : null,
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
  };
}

export type ListResult = { ok: true; reviews: Review[] } | { ok: false; problem: SendProblem };

/** The account's reviews, newest first. */
export async function listReviews(token: string, opts: { fetch?: Fetch } = {}): Promise<ListResult> {
  let res: Response;
  try {
    res = await (opts.fetch ?? defaultFetch)(REVIEWS_PATH, { method: 'GET', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', ...within(READ_LIMIT_MS) });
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
    case 'session': return tr('Your sign-in has run out. Sign in again on Swipe & Play, then publish.');
    case 'not-allowed': return tr('This account cannot publish games. Publishing is for accounts of 13 and over: check your age on your Swipe & Play profile.');
    case 'too-big': return tr('The build is over 15 MB. Remove some files in Assets, then publish.');
    case 'fields': case 'zip': return tr('The build did not arrive whole. Send it again.');
    case 'limit': return tr`That's all the games you can send for review today. New creators can send ${REVIEWS_PER_DAY_NEW} a day; ${NEW_CREATOR_DAYS} days after your first game goes live, you can send ${REVIEWS_PER_DAY}. Publish this one tomorrow.`;
    case 'unavailable': return tr('Publishing is not answering right now. Try again in a few minutes.');
    case 'not-configured': return tr('Publishing is not switched on here yet.');
    case 'update-gone': return tr('The game this would update is no longer on Swipe And Play. Press the button again to publish it as a new game.');
    case 'update-held': return tr('Your game is not in the feed right now, so it cannot be updated yet. Try again when it is back.');
    case 'update-same': return tr('This is a version your game had before. Change something in the game, then update it.');
    case 'network': return tr('Your game did not send. Check your connection and try again.');
    default: return tr('Your game did not send. Try again in a moment.');
  }
}

/** The last version is still in line, and whether it becomes a game is not known yet: another one sent now could be a second game. */
export const LAST_VERSION_WAITS = tr('Your last version is still being checked. Try again in a moment.');

/** A review's state in a few words (`update`: the build was sent to update a game already in the feed). */
export function statusWords(status: ReviewStatus, update = false): string {
  switch (status) {
    case 'uploading': case 'queued': return tr('Waiting for review');
    case 'reviewing': return tr('Being reviewed');
    case 'published': return update ? tr('Updated') : tr('Published');
    case 'refused': return update ? tr('Not updated') : tr('Not published');
    case 'error': return tr('The review could not finish');
  }
}

/** The line under a review's state. */
export function statusLine(status: ReviewStatus, update = false): string {
  switch (status) {
    case 'uploading': case 'queued': return update
      ? tr('Your update is in line. A review takes seconds, a bit longer with your own pictures. Until it passes, the feed keeps the version it has. You can leave this page.')
      : tr('Your game is in line. A review takes seconds, a bit longer with your own pictures. You can leave this page.');
    case 'reviewing': return tr('The words, names and pictures are being checked.');
    case 'published': return update
      ? tr('The feed plays this version now. Your game kept its likes, comments and best scores.')
      : tr('It is in the feed now. Your games and where they stand are also under Create on Swipe & Play.');
    case 'refused': return update
      ? tr('Here is why. The feed keeps the version it has. Fix these, then update again.')
      : tr('Here is why. Fix these, then send it again.');
    case 'error': return tr('Nothing is wrong with your game. Send it again: it does not count as another review.');
  }
}

/** The big button's words: a project with a game in the feed updates it. */
export const publishButtonWords = (hasGame: boolean): string => (hasGame ? tr('Update my game') : tr('Publish to Swipe And Play'));
/** What the creator reads above the button when the project already has a game in the feed. */
export const UPDATE_LINE = tr('This replaces your game in the feed with this version. It keeps its likes, comments and best scores.');

/** The four things Publish needs, in the order the Export screen lists them. */
export type PublishConditionId = 'account' | 'end' | 'listing' | 'rules';
export interface PublishCondition {
  id: PublishConditionId;
  ok: boolean;
  /** One plain line: what holds, or what is missing. */
  text: string;
}

/**
 * The required conditions of Publish, each ticked or not (the owner, 2026-12-14: "you can only publish if
 * all the conditions are filled"): signed in to an account; the game has an end (the engine's endsRuns);
 * the listing is complete (the first problem of sapListingChecks, else nothing blocks the build); the
 * rules are ticked. Everything else on "Ready to publish?" stays advice.
 */
export function publishConditions(input: { account: 'checking' | 'guest' | 'account'; ends: boolean; problems: readonly string[]; blocked: boolean; rulesOk: boolean }): PublishCondition[] {
  const listed = input.problems.length === 0 && !input.blocked;
  return [
    { id: 'account', ok: input.account === 'account', text: input.account === 'account' ? tr('Signed in to Swipe And Play') : input.account === 'checking' ? tr('Checking your account…') : tr('Sign in to your Swipe And Play account') },
    { id: 'end', ok: input.ends, text: input.ends ? tr('The game has an end') : tr('Give the game an end: a way to win or lose that finishes the run') },
    { id: 'listing', ok: listed, text: listed ? tr('Title and kind of game are set') : input.problems[0] ?? tr('Fix the check marked "Blocks the build" above') },
    { id: 'rules', ok: input.rulesOk, text: input.rulesOk ? tr('You agreed to the rules') : tr('Tick the rules') },
  ];
}

/** Whether every required condition holds. */
export const conditionsMet = (conditions: readonly PublishCondition[]): boolean => conditions.every((c) => c.ok);

/**
 * The owner, 2026-12-14: "games made in the engine should always be published in swipe and play before any
 * export". Inside Swipe & Play (accounts on) every download of the Export screen waits until this project
 * has a published game; the studio on its own (no accounts) downloads as before.
 */
export const downloadsLocked = (accounts: boolean, published: boolean): boolean => accounts && !published;
export const DOWNLOAD_LOCKED_LINE = tr('Publish it on Swipe And Play first, then you can download it.');

/** Where the review found it, as it names the places of a game (the engine's export/sap-review.ts), in the creator's words; the names they gave stay theirs. */
const PLACES: ReadonlyArray<[RegExp, (a: string, b: string) => string]> = [
  [/^title$/, () => tr('the title')],
  [/^the description$/, () => tr('the description')],
  [/^remix line$/, () => tr('your words for the end of a run')],
  [/^screen ([\s\S]+) · button$/, (screen) => tr`a button of the screen ${screen}`],
  [/^screen ([\s\S]+) · \w+$/, (screen) => tr`the screen ${screen}`],
  [/^scene ([\s\S]+?) · rule ([\s\S]+)$/, (scene, rule) => tr`the rule ${rule} (scene ${scene})`],
  [/^scene ([\s\S]+?) · ([\s\S]+?)(?: \(text\))?$/, (scene, object) => tr`the text of ${object} (scene ${scene})`],
  [/^variable ([\s\S]+)$/, (name) => tr`the variable ${name}`],
  [/^script ([\s\S]+)$/, (name) => tr`the script ${name}`],
  [/^([\s\S]+) \(picture (\d+)\)$/, (file, n) => tr`${file} (picture ${n})`],
];
function placeWords(where: string): string {
  for (const [place, words] of PLACES) {
    const found = place.exec(where);
    if (found) return words(found[1] ?? '', found[2] ?? '');
  }
  return said(where);
}

/** Calm words for one refusal (never the filters' flags). The review writes its details in English: they are said again in the creator's language. */
export function reasonWords(r: ReviewRefusal): string {
  const t = r.text && (r.reason === 'build' || r.reason === 'remix' ? said(r.text) : placeWords(r.text));
  switch (r.reason) {
    case 'build': return t ? tr`The build: ${t}` : tr('The build is not one the studio made as it is. Publish it again from here.');
    case 'title': return tr('The title: change it. It may not use rude words or another game\'s name, and it is 1 to 60 characters.');
    case 'words': return t ? tr`Words the feed does not allow, in ${t}. Change them.` : tr('Words the feed does not allow. Change them.');
    case 'name': return t ? tr`Another game's name, in ${t}. Give yours its own names.` : tr('Another game\'s name. Give yours its own names.');
    case 'picture': return t ? tr`A picture did not pass the check: ${t}. Replace it in Assets.` : tr('A picture did not pass the check. Replace it in Assets.');
    case 'face': return tr('Face photos are for players 16 and over. Remove the face picture in Assets.');
    case 'person': return t ? tr`A picture of a real person (${t}). Under 16, use drawn or library art instead.` : tr('A picture of a real person. Under 16, use drawn or library art instead.');
    case 'account': return tr('This account may not publish right now.');
    // Remix (2026-12-16).
    case 'voice': return t ? tr`A recorded sound did not pass the check: ${t}. Record it again in your own words, or take it off.` : tr('A recorded sound did not pass the check. Record it again, or take it off.');
    case 'remix': return t || tr('A remix needs something of you: your face, your voice or your words.');
  }
}

const STORE_KEY = 'mminer:sap-reviews';
/** Per project, the game it has in the feed (game updates, 2026-12-14). */
const GAMES_KEY = 'mminer:sap-games';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function readStore(s: Store | null, key: string = STORE_KEY): Record<string, string> {
  try {
    const raw = JSON.parse(s?.getItem(key) ?? '{}') as unknown;
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {};
  } catch { return {}; }
}

function writeStore(s: Store, key: string, all: Record<string, string>): void {
  try { s.setItem(key, JSON.stringify(all)); } catch { /* storage full or blocked: the review still runs */ }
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
  writeStore(s, STORE_KEY, all);
}

/**
 * The game this project has in the feed, on this device (a published game's id), or null: the next
 * Publish updates it. Kept apart from the last review, so a refused or failed update does not lose it.
 */
export function projectGame(projectId: string, s: Store | null = storage()): string | null {
  const game = readStore(s, GAMES_KEY)[projectId];
  return game && GAME_ID.test(game) ? game : null;
}

/** Remembers the project's game in the feed (only a published game's id is kept). */
export function rememberGame(projectId: string, game: string, s: Store | null = storage()): void {
  if (!s || !GAME_ID.test(game)) return;
  const all = readStore(s, GAMES_KEY);
  if (all[projectId] === game) return;
  all[projectId] = game;
  writeStore(s, GAMES_KEY, all);
}

/**
 * Forgets the project's game (Swipe & Play said it is gone): the next Publish makes a new game. Its last review goes too:
 * it names the same game, so the next Publish would learn it again from there.
 */
export function forgetGame(projectId: string, s: Store | null = storage()): void {
  if (!s) return;
  for (const key of [GAMES_KEY, STORE_KEY]) {
    const all = readStore(s, key);
    if (!(projectId in all)) continue;
    delete all[projectId];
    writeStore(s, key, all);
  }
}

/**
 * The game a project has in the feed, as its reviews say (newest first, as the list answers): the game of
 * the project's last review when that one is published, else the game it was sent to update. Null when the
 * reviews do not say (the device's own memory, `projectGame`, then stands).
 */
export function gameOfReviews(reviews: readonly Review[], lastReview: string | null): string | null {
  const mine = lastReview ? reviews.find((r) => r.id === lastReview) : undefined;
  if (!mine) return null;
  if (mine.status === 'published' && mine.game && GAME_ID.test(mine.game)) return mine.game;
  return mine.replaces;
}
