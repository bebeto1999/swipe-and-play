/**
 * The merge (2026-12-08), step 7: the automated review of a game made in mMiner Studio. The owner: "Only user
 * signin can creat game, game get reviewd before publishing them. The review should not take long and will be
 * automatized." Where it runs, the owner (2026-12-08): their own Ubuntu server.
 *
 * 1. The studio uploads the build it made (`POST /api/reviews` on the web origin, always on): a signed-in
 *    account, 16 and over or 13 to 15, at most `REVIEWS_PER_DAY` a day; the zip goes to the media bucket at
 *    `reviews/<user>/<sha256>.zip` and the review is `queued`.
 * 2. The review job on the owner's server (`tools/review`) claims the oldest queued review, checks it (the
 *    build rebuilt byte for byte, the names and words, every own picture screened, the age rule) and either
 *    publishes it (its files under `games/<build id>/` in the bucket, served by the game origin at
 *    `/u/<build id>/`) or refuses it with calm reasons.
 * 3. Game updates (2026-12-14): a build may name the game it replaces (`replaces`, the form field `REVIEW_REPLACES_FIELD`).
 *    When it passes, that game's row is updated instead of a second game being added: the game keeps its id (and so its
 *    likes, comments and best scores), and its `build_url` points at the new build (`/u/<the update's build id>/`; a
 *    published file is cached for a year, so a new version never reuses an address).
 *
 * Plain TS with no imports: the studio, the function, the review job and the tests share it.
 */

/** The function's route on the web origin. */
export const REVIEWS_PATH = '/api/reviews';
/** The largest build the studio may send (the zip's bytes); the multipart body may add `REVIEW_FORM_OVERHEAD_BYTES`. */
export const REVIEW_MAX_BYTES = 15 * 1024 * 1024;
export const REVIEW_FORM_OVERHEAD_BYTES = 64 * 1024;
/** Builds one account may send for review in 24 hours (each may cost up to 12 picture screenings); the SQL knob `reviews_per_day`. */
export const REVIEWS_PER_DAY = 5;
/**
 * The polish plan, 2026-12-09: a new creator's limit (`reviews_per_day_new`) until a published game of theirs has been out
 * `NEW_CREATOR_DAYS` days (`new_creator_days`; 20261209040000_new_creators.sql).
 */
export const REVIEWS_PER_DAY_NEW = 2;
export const NEW_CREATOR_DAYS = 7;
/** A review left `reviewing` this long (the job stopped mid-way) goes back to the queue. */
export const REVIEW_STALE_MINUTES = 15;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Where an uploaded build waits in the media bucket (never on a public page). */
export const REVIEW_PREFIX = 'reviews/';
export const REVIEW_KEY_PATTERN = new RegExp(`^reviews/(${UUID})/([0-9a-f]{64})\\.zip$`);
export const reviewKey = (user: string, sha256: string): string => `${REVIEW_PREFIX}${user}/${sha256}.zip`;
export function reviewKeyParts(key: unknown): { user: string; sha256: string } | null {
  if (typeof key !== 'string') return null;
  const match = REVIEW_KEY_PATTERN.exec(key);
  return match ? { user: match[1] ?? '', sha256: match[2] ?? '' } : null;
}

/**
 * Where a review stands. `uploading` never leaves the server (the zip is being stored); `queued` waits for the
 * job; `reviewing` is being checked; `published` passed (its game is up); `refused` did not pass (with
 * reasons); `error` the job could not finish it (the creator may send it again; it does not count twice).
 */
export const REVIEW_STATUSES = ['uploading', 'queued', 'reviewing', 'published', 'refused', 'error'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const isReviewStatus = (value: unknown): value is ReviewStatus => typeof value === 'string' && (REVIEW_STATUSES as readonly string[]).includes(value);

/**
 * Why a build was refused, as calm categories the creator reads (never the filters' flags or scores):
 * `build` the build is not one the studio made as it is (changed, an engine the game origin does not host, a
 * limit, a script that does not load); `title` the title (words or another game's name); `words` words in the
 * game (texts and script strings); `name` another game's name in the game; `picture` an own picture the
 * screening did not pass; `face` a face picture from a publisher under 16; `person` a picture of a real person
 * from a publisher under 16; `account` the publisher may not publish (no account, deleted, paused).
 */
// 2026-12-16 (Remix): 'voice', a recorded sound refused (under 16, or its words); 'remix', a remix with nothing of the
// player, or one that could not be read.
export const REVIEW_REASONS = ['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account', 'voice', 'remix'] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];
export const isReviewReason = (value: unknown): value is ReviewReason => typeof value === 'string' && (REVIEW_REASONS as readonly string[]).includes(value);
/** At most this many reasons are kept on a review (each one a reason and, for `build`, a short text). */
export const REVIEW_REASONS_MAX = 20;
/** A reason's text (a `build` problem's words, a file name) is cut to this length. */
export const REVIEW_REASON_TEXT_MAX = 200;

export interface ReviewRefusal {
  reason: ReviewReason;
  /** For `build`: what the build check said; for a picture: the file. Never a filter's flag or score. */
  text?: string;
}

/** The upload's optional form field naming the game this build updates (a studio game's id; game updates, 2026-12-14). */
export const REVIEW_REPLACES_FIELD = 'replaces';

/** Where a published studio game's files live in the media bucket, and the game origin's path that serves them. */
export const STUDIO_GAME_PREFIX = 'games/';
export const STUDIO_GAME_PATH = '/u/';
/**
 * A published studio game's id, and a build's id: `u-` and the first 12 hex digits of a review's id. A new game's id is
 * its first build's; an update (2026-12-14) keeps the game's id and puts its files under its own review's build id.
 */
export const STUDIO_GAME_ID_PATTERN = /^u-[0-9a-f]{12}$/;
export function studioGameId(review: string): string {
  const hex = review.toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new Error(`studioGameId: ${review} is not a review id`);
  return `u-${hex.slice(0, 12)}`;
}
/** A file of a published studio game: `games/<game id>/<path>` (paths as the zip has them, no climbing). */
export function studioGameKey(game: string, path: string): string {
  if (!STUDIO_GAME_ID_PATTERN.test(game)) throw new Error(`studioGameKey: ${game} is not a studio game id`);
  if (!/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(path) || path.split('/').some((part) => part === '..' || part === '.' || part === '')) {
    throw new Error(`studioGameKey: ${path} is not a build path`);
  }
  return `${STUDIO_GAME_PREFIX}${game}/${path}`;
}
/** The `games.build_url` of a build: a new game's is its own id's; an updated game's is its latest update's build id's. */
export const studioGameBuildUrl = (game: string): string => `${STUDIO_GAME_PATH}${game}/`;
/**
 * The build id a studio game's `build_url` names (`/u/<build id>/`, exactly), or null: the row's text is never used as
 * an address, only this id read out of it.
 */
export function studioBuildOf(buildUrl: unknown): string | null {
  if (typeof buildUrl !== 'string' || !buildUrl.startsWith(STUDIO_GAME_PATH) || !buildUrl.endsWith('/')) return null;
  const build = buildUrl.slice(STUDIO_GAME_PATH.length, -1);
  return STUDIO_GAME_ID_PATTERN.test(build) ? build : null;
}
