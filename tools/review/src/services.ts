/**
 * The review job's three services, as small fetch clients (the owner's server makes outbound calls only):
 *
 * - `supabaseJobs`: the queue, through two security-definer functions gated by the job's own secret
 *   (`REVIEW_JOB_SECRET`; Supabase keeps only its SHA-256): `claim_review` and `finish_review`
 *   (supabase/migrations/20261208030000_reviews.sql).
 * - `r2Bucket`: the media bucket through R2's S3 API (a token for this bucket only), signed by aws4fetch:
 *   the uploaded zip under `reviews/`, a published build's files under `games/<build id>/` (a new game's build id is
 *   its game id; an update's is its own review's, 2026-12-14), and the listing of a replaced build's files to delete.
 * - `workersAiScreen`: one picture to Cloudflare's `clef` through the Workers AI REST API, with the same
 *   questions and the same strict reading as the photo API (`apps/api/src/screen.ts`): only the picture goes.
 */
import { AwsClient } from 'aws4fetch';
import { STUDIO_GAME_ID_PATTERN } from '@sap/shared';
import type { PhotoType, ReviewRefusal } from '@sap/shared';
import { PHOTO_MODEL, readStoryScores, readVerdict, screeningInput, storyScreeningInput } from '@sap/api/src/screen';
import type { PhotoScreen, ScreenPhoto } from './review';
import { detailBody, type RefusalDetail, type ScreenStory } from './storyScreen';
import { CALL_TIMEOUT_MS, TemporaryError, aiSaysLater, reach, temporaryStatus } from './temporary';

type Fetch = typeof fetch;

// ---------------------------------------------------------------------------------------------
// The queue.
// ---------------------------------------------------------------------------------------------

/** A claimed review, as `claim_review` returns it. */
export interface Job {
  id: string;
  user: string;
  key: string;
  sha256: string;
  /** The publisher's `profiles.age_band` read at the claim (null: no profile). */
  band: string | null;
  /** False when the profile is missing or deleted, or the creator is paused. */
  accountOk: boolean;
}

/** The listing fields a published game's row gets (`finish_review`'s `p_game`). */
export type GameFields = Record<string, unknown>;

/**
 * What `finish_review` answered: the status the review ended in (a `published` whose account may no longer publish, or
 * whose game to update is held, ends `refused`), and for a published one (game updates, 2026-12-14;
 * supabase/migrations/20261214010000_game_updates.sql) the game it is, whether that game's row was updated rather than
 * added, and the build ids of that game's earlier builds to delete from the bucket (`games/<build id>/`). A database
 * before that migration answers none of the last two: not an update, nothing stale.
 */
export interface FinishedReview {
  status: string;
  game: string | null;
  updated: boolean;
  stale: string[];
}

export interface Jobs {
  claim(): Promise<Job | null>;
  /** Closes a claimed review; answers how it ended (`FinishedReview`). */
  finish(id: string, verdict: 'published' | 'refused' | 'error', reasons: readonly ReviewRefusal[], game: GameFields | null): Promise<FinishedReview>;
}

export interface SupabaseJobsOptions {
  url: string;
  /** The project's publishable key (public: the functions are what check the secret). */
  key: string;
  secret: string;
  fetch?: Fetch;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** One row of `claim_review` read strictly, or null (an empty queue). */
export function readJob(body: unknown): Job | null {
  const row = Array.isArray(body) ? body[0] : body;
  if (row === undefined || row === null) return null;
  if (!isRecord(row)) throw new Error('claim_review answered something that is not a row');
  const { id, user_id: user, key, sha256, band, account_ok: accountOk } = row;
  if (typeof id !== 'string' || typeof user !== 'string' || typeof key !== 'string' || typeof sha256 !== 'string') throw new Error('claim_review answered a row without id, user_id, key or sha256');
  return { id, user, key, sha256, band: typeof band === 'string' ? band : null, accountOk: accountOk === true };
}

/** `finish_review`'s answer read strictly for its status; the update's fields are kept only when they read (ids of builds only). */
export function readFinished(body: unknown): FinishedReview {
  const status = isRecord(body) ? body.status : undefined;
  if (!isRecord(body) || typeof status !== 'string') throw new Error('finish_review answered without a status');
  const stale = Array.isArray(body.stale) ? body.stale.filter((id): id is string => typeof id === 'string' && STUDIO_GAME_ID_PATTERN.test(id)) : [];
  return { status, game: typeof body.game === 'string' && body.game ? body.game : null, updated: body.updated === true, stale };
}

/**
 * The database says the row is not there (any more): P0002 in the answer of `finish_review` or `finish_preview` (a moment's
 * and a teaser's have errors of their own: MomentGone, TeaserGone).
 */
export const rowGone = (error: unknown): boolean => error instanceof Error && /"P0002"/.test(error.message);

export function supabaseJobs(options: SupabaseJobsOptions): Jobs {
  const get = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const response = await get(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: options.key, authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${fn} answered ${response.status}: ${text.slice(0, 300)}`);
    return text ? (JSON.parse(text) as unknown) : null;
  };
  return {
    async claim() {
      return readJob(await rpc('claim_review', { p_secret: options.secret }));
    },
    async finish(id, verdict, reasons, game) {
      // Only a refusal carries reasons (the SQL refuses them on the others).
      const body = await rpc('finish_review', { p_secret: options.secret, p_id: id, p_verdict: verdict, p_reasons: verdict === 'refused' ? reasons : null, p_game: game });
      return readFinished(body);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The bucket.
// ---------------------------------------------------------------------------------------------

export interface Bucket {
  /** The object's bytes, or null when there is none. */
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, bytes: Uint8Array, contentType: string, cacheControl: string): Promise<void>;
  delete(keys: readonly string[]): Promise<void>;
  /**
   * Game updates (2026-12-14): every key under a prefix (a replaced build's files, `games/<build id>/`). Left out: the
   * job deletes no stale build.
   */
  list?(prefix: string): Promise<string[]>;
}

/** The most pages one listing reads (1,000 keys each): a build has a few dozen files. */
export const LIST_MAX_PAGES = 5;

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (text: string): string => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => XML_ENTITIES[entity] ?? '');

/** A ListObjectsV2 answer: its keys, and the token of the next page when there is one. */
export function readListing(xml: string): { keys: string[]; next: string | null } {
  if (!/<ListBucketResult[\s>]/.test(xml)) throw new Error('R2 list answered something that is not a ListBucketResult');
  const keys = [...xml.matchAll(/<Contents>[\s\S]*?<Key>([^<]*)<\/Key>[\s\S]*?<\/Contents>/g)].map((found) => unescapeXml(found[1] ?? ''));
  const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/.test(xml);
  const token = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1];
  return { keys, next: truncated && token ? unescapeXml(token) : null };
}

export interface R2BucketOptions {
  /** `https://<account id>.r2.cloudflarestorage.com` */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  fetch?: Fetch;
}

/** An object key as a URL path (each part encoded, the slashes kept). */
const keyPath = (key: string): string => key.split('/').map(encodeURIComponent).join('/');

const r2Failed = (what: string, status: number): Error => (temporaryStatus(status) ? new TemporaryError(`${what} answered ${status}`) : new Error(`${what} answered ${status}`));

/**
 * Workers AI's answer read strictly: a TemporaryError for no answer, 429, 5xx or a "later" answer (its daily allowance, a
 * quota, its capacity: `aiSaysLater`, in any status); an Error for any other refusal; else the body.
 */
async function aiAnswer(what: string, call: () => Promise<Response>): Promise<{ success?: unknown; result?: unknown }> {
  const response = await reach(what, call);
  const text = await reach(what, () => response.text());
  if (!response.ok) {
    if (temporaryStatus(response.status) || aiSaysLater(text)) throw new TemporaryError(`${what} answered ${response.status}: ${text.slice(0, 200)}`);
    throw new Error(`${what} answered ${response.status}`);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`${what} answered something that is not JSON`);
  }
  if (!isRecord(body)) throw new Error(`${what} answered something that is not an object`);
  if (body.success !== true && aiSaysLater(text)) throw new TemporaryError(`${what} said later: ${text.slice(0, 200)}`);
  return body;
}

export function r2Bucket(options: R2BucketOptions): Bucket {
  const client = new AwsClient({ accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey, service: 's3', region: 'auto' });
  const send = options.fetch ?? fetch;
  const url = (key: string) => `${options.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(options.bucket)}/${keyPath(key)}`;
  return {
    // Part 5b: no answer, 429 and 5xx are TemporaryErrors (a preview then waits and is tried again; a review ends in error as before).
    async get(key) {
      const request = await client.sign(url(key), { method: 'GET' });
      const response = await reach(`R2 GET ${key}`, () => send(request, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }));
      if (response.status === 404) return null;
      if (!response.ok) throw r2Failed(`R2 GET ${key}`, response.status);
      return new Uint8Array(await reach(`R2 GET ${key}`, () => response.arrayBuffer()));
    },
    async put(key, bytes, contentType, cacheControl) {
      const request = await client.sign(url(key), { method: 'PUT', body: new Uint8Array(bytes), headers: { 'content-type': contentType, 'cache-control': cacheControl } });
      const response = await reach(`R2 PUT ${key}`, () => send(request, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }));
      if (!response.ok) throw r2Failed(`R2 PUT ${key}`, response.status);
    },
    async delete(keys) {
      for (const key of keys) {
        const request = await client.sign(url(key), { method: 'DELETE' });
        const response = await reach(`R2 DELETE ${key}`, () => send(request, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }));
        if (!response.ok && response.status !== 404) throw r2Failed(`R2 DELETE ${key}`, response.status);
      }
    },
    async list(prefix) {
      const base = `${options.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(options.bucket)}`;
      const keys: string[] = [];
      let token: string | null = null;
      for (let page = 0; page < LIST_MAX_PAGES; page += 1) {
        const query = new URLSearchParams({ 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) });
        const request = await client.sign(`${base}?${query.toString()}`, { method: 'GET' });
        const response = await reach(`R2 list ${prefix}`, () => send(request, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }));
        if (!response.ok) throw r2Failed(`R2 list ${prefix}`, response.status);
        const listed = readListing(await reach(`R2 list ${prefix}`, () => response.text()));
        // Only what is under the prefix asked for, whatever the answer says.
        keys.push(...listed.keys.filter((key) => key.startsWith(prefix)));
        token = listed.next;
        if (!token) break;
      }
      return keys;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The picture screening.
// ---------------------------------------------------------------------------------------------

/** "One real person" or "several" at this probability or more: the picture shows a person (fail closed). */
export const PERSON_AT = 0.25;

/** Whether the model's `people` answer says a real person is shown; anything unreadable counts as yes. */
export function showsPerson(output: unknown): boolean {
  const answers = isRecord(output) && isRecord(output.answers) ? output.answers : null;
  const people = answers?.people;
  const odds = isRecord(people) && isRecord(people.probabilities) ? people.probabilities : null;
  const one = odds?.one;
  const several = odds?.several;
  if (typeof one !== 'number' || typeof several !== 'number' || !Number.isFinite(one + several)) return true;
  return one + several >= PERSON_AT;
}

/** The screening's reading of the model's output. */
export function photoScreen(output: unknown): PhotoScreen {
  return { approved: readVerdict(output).approved, person: showsPerson(output) };
}

export interface WorkersAiOptions {
  account: string;
  /** An API token with Workers AI access only. */
  token: string;
  fetch?: Fetch;
}

export function workersAiScreen(options: WorkersAiOptions): ScreenPhoto {
  const get = options.fetch ?? fetch;
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(options.account)}/ai/run/${PHOTO_MODEL}`;
  return async (photo) => {
    const body = await aiAnswer('Workers AI', () => get(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(screeningInput(photo.bytes, photo.mime as PhotoType)),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    }));
    if (body.success !== true) throw new Error('Workers AI did not succeed');
    return photoScreen(body.result);
  };
}

/**
 * Stories (2026-12-11, storyScreen.ts): one video frame or story photo through the same model with a STORY's context and
 * questions (`storyScreeningInput`), answered as numbers. An answer that cannot be read is neither a pass nor a refusal:
 * a TemporaryError, so the job waits and is tried again (and its log line says which picture).
 */
export function workersAiStoryScreen(options: WorkersAiOptions): ScreenStory {
  const get = options.fetch ?? fetch;
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(options.account)}/ai/run/${PHOTO_MODEL}`;
  return async (picture) => {
    const body = await aiAnswer('Workers AI', () => get(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(storyScreeningInput(picture.bytes, picture.mime as PhotoType)),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    }));
    if (body.success !== true) throw new Error('Workers AI did not succeed');
    const scores = readStoryScores(body.result);
    if (!scores) throw new TemporaryError(`the picture check gave no readable answer for ${picture.file} (uncertain)`);
    return scores;
  };
}

// ---------------------------------------------------------------------------------------------
// Part 5b: the previews' queue and the speech check.
// ---------------------------------------------------------------------------------------------

/** A claimed preview, as `claim_preview` returns it (supabase/migrations/20261210070000_previews.sql). */
export interface PreviewJob {
  id: string;
  review: string;
  user: string;
  /** The published game it is for (the review's), or null when the review was not published. */
  game: string | null;
  /** The review's status now: published (make it) or refused (clear its pieces). */
  reviewStatus: string;
  /** The creator's `profiles.age_band` read at the claim. */
  band: string | null;
  accountOk: boolean;
  /** The edit list as the upload function checked it (checked again here). */
  edit: unknown;
  /** The sealed pieces: their names, declared types, sizes and keys. */
  pieces: Array<{ name: string; type: string; bytes: number; key: string }>;
  /** The upload's seal key (null when the database forgot it). */
  seal: string | null;
  consentAt: string | null;
  /** Set when the job must end without being made (claimed 3 times and lost): clear the pieces, finish as error. */
  ending: 'check' | null;
}

/** What a made preview puts on its game. */
export interface MadePreview {
  video: string;
  poster: string;
  videoBytes: number;
  posterBytes: number;
  durationMs: number;
}

export interface FinishedPreview {
  /** ready, refused, error, replaced; for `retry`: waiting, or error (reason time) when its next try would be too late. */
  status: string;
  reason?: string | null;
  /** For `retry` answered waiting: when it is tried next. */
  next?: string | null;
  /** For `ready`: the keys the game had before (their files are deleted). */
  was: { video: string | null; poster: string | null };
}

/** retry: not an end; a check failed for a reason of the moment and the job waits (@sap/shared PREVIEW_RETRY). */
export type PreviewVerdict = 'ready' | 'refused' | 'error' | 'retry';

export interface PreviewJobs {
  claim(): Promise<PreviewJob | null>;
  finish(id: string, verdict: PreviewVerdict, reason: string | null, media: MadePreview | null): Promise<FinishedPreview>;
}

/** One row of `claim_preview` read strictly, or null (nothing to do). */
export function readPreviewJob(body: unknown): PreviewJob | null {
  const row = Array.isArray(body) ? body[0] : body;
  if (row === undefined || row === null) return null;
  if (!isRecord(row)) throw new Error('claim_preview answered something that is not a row');
  const { id, review_id: review, user_id: user, game, review_status: reviewStatus, band, account_ok: accountOk, edit, pieces, seal, consent_at: consentAt, ending } = row;
  if (typeof id !== 'string' || typeof review !== 'string' || typeof user !== 'string' || typeof reviewStatus !== 'string' || !Array.isArray(pieces)) {
    throw new Error('claim_preview answered a row without id, review_id, user_id, review_status or pieces');
  }
  const read = pieces.map((piece) => {
    if (!isRecord(piece) || typeof piece.name !== 'string' || typeof piece.type !== 'string' || typeof piece.bytes !== 'number' || typeof piece.key !== 'string') throw new Error('claim_preview answered a piece without name, type, bytes or key');
    return { name: piece.name, type: piece.type, bytes: piece.bytes, key: piece.key };
  });
  return {
    id, review, user, reviewStatus, edit, pieces: read,
    game: typeof game === 'string' ? game : null,
    band: typeof band === 'string' ? band : null,
    accountOk: accountOk === true,
    seal: typeof seal === 'string' ? seal : null,
    consentAt: typeof consentAt === 'string' ? consentAt : null,
    ending: ending === 'check' ? 'check' : null,
  };
}

export function supabasePreviewJobs(options: SupabaseJobsOptions): PreviewJobs {
  const get = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const response = await get(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: options.key, authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${fn} answered ${response.status}: ${text.slice(0, 300)}`);
    return text ? (JSON.parse(text) as unknown) : null;
  };
  return {
    async claim() {
      return readPreviewJob(await rpc('claim_preview', { p_secret: options.secret }));
    },
    async finish(id, verdict, reason, media) {
      const body = await rpc('finish_preview', { p_secret: options.secret, p_id: id, p_verdict: verdict, p_reason: verdict === 'ready' || verdict === 'retry' ? null : reason, p_media: verdict === 'ready' ? media : null });
      const status = isRecord(body) ? body.status : undefined;
      if (typeof status !== 'string') throw new Error('finish_preview answered without a status');
      const was = isRecord(body) && isRecord(body.was) ? body.was : {};
      return {
        status,
        reason: isRecord(body) && typeof body.reason === 'string' ? body.reason : null,
        next: isRecord(body) && typeof body.next === 'string' ? body.next : null,
        was: { video: typeof was.video === 'string' ? was.video : null, poster: typeof was.poster === 'string' ? was.poster : null },
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Part 6: the moments' queue (players' "Share my run").
// ---------------------------------------------------------------------------------------------

/** A claimed moment, as `claim_moment` returns it (supabase/migrations/20261210090000_moments.sql). */
export interface MomentJob {
  id: string;
  user: string;
  game: string;
  /** The player's `profiles.age_band` read at the claim. */
  band: string | null;
  /** The account may post now (an account, not deleted, a handle, not held). */
  accountOk: boolean;
  /** The kind the database wrote when it was opened (record, crown, top3, best). */
  kind: string | null;
  hasFace: boolean;
  /** The bubble's corner, with a face. */
  corner: string | null;
  mirror: boolean;
  /** The sealed pieces: their names (clip, face), declared types, sizes and keys. */
  pieces: Array<{ name: string; type: string; bytes: number; key: string }>;
  /** The upload's seal key (null when the database forgot it). */
  seal: string | null;
  consentAt: string | null;
  /** Set when the job must end without being made (claimed 3 times and lost, or left uploading): clear and finish as error. */
  ending: 'check' | null;
}

/** What a made moment's row gets. */
export interface MadeMoment {
  video: string;
  poster: string;
  videoBytes: number;
  posterBytes: number;
  durationMs: number;
}

export interface FinishedMoment {
  /** live, refused, error; for `retry`: waiting, or error (reason time) when its next try would be too late. */
  status: string;
  reason?: string | null;
  next?: string | null;
}

/** retry: not an end; a check failed for a reason of the moment and the job waits (@sap/shared MOMENT_RETRY). */
export type MomentVerdict = 'live' | 'refused' | 'error' | 'retry';

/** The moment was deleted (by its player, or Delete my data) while the job held it: `finish_moment` answers P0002. */
export class MomentGone extends Error {
  override readonly name = 'MomentGone';
}

export interface MomentJobs {
  claim(): Promise<MomentJob | null>;
  /**
   * Throws MomentGone when the moment is no longer there. `detail` (2026-12-11): for a refusal, which rule fired, where in
   * the video and the number (`p_detail`, kept on the row); left out when there is none, so a database from before
   * 20261211010000_stories.sql still answers.
   */
  finish(id: string, verdict: MomentVerdict, reason: string | null, media: MadeMoment | null, detail?: RefusalDetail | null): Promise<FinishedMoment>;
}

/** One row of `claim_moment` read strictly, or null (nothing to do). */
export function readMomentJob(body: unknown): MomentJob | null {
  const row = Array.isArray(body) ? body[0] : body;
  if (row === undefined || row === null) return null;
  if (!isRecord(row)) throw new Error('claim_moment answered something that is not a row');
  const { id, user_id: user, game, band, account_ok: accountOk, kind, has_face: hasFace, corner, mirror, pieces, seal, consent_at: consentAt, ending } = row;
  if (typeof id !== 'string' || typeof user !== 'string' || typeof game !== 'string' || !Array.isArray(pieces)) {
    throw new Error('claim_moment answered a row without id, user_id, game or pieces');
  }
  const read = pieces.map((piece) => {
    if (!isRecord(piece) || typeof piece.name !== 'string' || typeof piece.type !== 'string' || typeof piece.bytes !== 'number' || typeof piece.key !== 'string') throw new Error('claim_moment answered a piece without name, type, bytes or key');
    return { name: piece.name, type: piece.type, bytes: piece.bytes, key: piece.key };
  });
  return {
    id, user, game, pieces: read,
    band: typeof band === 'string' ? band : null,
    accountOk: accountOk === true,
    kind: typeof kind === 'string' ? kind : null,
    hasFace: hasFace === true,
    corner: typeof corner === 'string' ? corner : null,
    mirror: mirror === true,
    seal: typeof seal === 'string' ? seal : null,
    consentAt: typeof consentAt === 'string' ? consentAt : null,
    ending: ending === 'check' ? 'check' : null,
  };
}

export function supabaseMomentJobs(options: SupabaseJobsOptions): MomentJobs {
  const get = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const response = await get(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: options.key, authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    if (!response.ok) {
      if (fn === 'finish_moment' && /"P0002"/.test(text)) throw new MomentGone(`${fn}: the moment is gone`);
      throw new Error(`${fn} answered ${response.status}: ${text.slice(0, 300)}`);
    }
    return text ? (JSON.parse(text) as unknown) : null;
  };
  return {
    async claim() {
      return readMomentJob(await rpc('claim_moment', { p_secret: options.secret }));
    },
    async finish(id, verdict, reason, media, detail) {
      const said = verdict === 'refused' ? detailBody(detail) : null;
      const body = await rpc('finish_moment', { p_secret: options.secret, p_id: id, p_verdict: verdict, p_reason: verdict === 'live' || verdict === 'retry' ? null : reason, p_media: verdict === 'live' ? media : null, ...(said ? { p_detail: said } : {}) });
      const status = isRecord(body) ? body.status : undefined;
      if (typeof status !== 'string') throw new Error('finish_moment answered without a status');
      return {
        status,
        reason: isRecord(body) && typeof body.reason === 'string' ? body.reason : null,
        next: isRecord(body) && typeof body.next === 'string' ? body.next : null,
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Part 2 of docs/home-b-and-teasers.md: the teasers' queue (creators' stories) and their daily sweep.
// ---------------------------------------------------------------------------------------------

/**
 * A claimed teaser, as `claim_teaser` returns it (supabase/migrations/20261210110000_teasers.sql; Part 3,
 * 20261210120000_teasers_more.sql, adds `source` and `clip_sound`).
 */
export interface TeaserJob {
  id: string;
  user: string;
  /** The tagged game; null for a story about no game (stories, 2026-12-11: a video or a photo may have none). */
  game: string | null;
  /** The creator's `profiles.age_band` read at the claim. */
  band: string | null;
  /** The account may post now (an account, not deleted, a handle, not held). */
  accountOk: boolean;
  hasFace: boolean;
  corner: string | null;
  mirror: boolean;
  /** One of our six tracks, or none. */
  music: string | null;
  pieces: Array<{ name: string; type: string; bytes: number; key: string }>;
  seal: string | null;
  consentAt: string | null;
  /**
   * Set when the job must end without being made: `check` (claimed 3 times and lost, or left uploading), `time` (not
   * checked within 48 hours of the posting: dropped). Clear the pieces and finish as error with that reason.
   */
  ending: 'check' | 'time' | null;
  /** Part 3: where the clip came from (absent before Part 3: a run). Stories: `photo`, one picture (its piece is `photo`). */
  source: 'run' | 'import' | 'photo';
  /** Part 3: whether the clip's own sound is kept (a run's always; an import's only from 16); false: stripped. */
  clipSound: boolean;
}

/** What a made teaser's row gets. */
export interface MadeTeaser {
  video: string;
  poster: string;
  videoBytes: number;
  posterBytes: number;
  durationMs: number;
}

/** What a photo story's row gets (stories, 2026-12-11): its picture, stored at the poster's key; no video. */
export interface MadeTeaserPhoto {
  poster: string;
  posterBytes: number;
}

export interface FinishedTeaser {
  /** live, refused, error; for `retry`: waiting, or error (reason time) when its next try would be past 48 hours. */
  status: string;
  reason?: string | null;
  next?: string | null;
  /** For live: when it stops showing (24 hours from passing). */
  until?: string | null;
}

export type TeaserVerdict = 'live' | 'refused' | 'error' | 'retry';

/** The teaser was deleted (by its creator, or Delete my data) while the job held it: `finish_teaser` answers P0002. */
export class TeaserGone extends Error {
  override readonly name = 'TeaserGone';
}

/** One teaser past its sweep's day that still has files (`expired_teasers`). */
export interface ExpiredTeaser {
  id: string;
  user: string;
  video: string | null;
  poster: string | null;
}

export interface TeaserJobs {
  claim(): Promise<TeaserJob | null>;
  /**
   * Throws TeaserGone when the teaser is no longer there. `detail` (2026-12-11): for a refusal, which rule fired, where in
   * the video and the number (`p_detail`, kept on the row); left out when there is none, so a database from before
   * 20261211010000_stories.sql still answers.
   */
  finish(id: string, verdict: TeaserVerdict, reason: string | null, media: MadeTeaser | MadeTeaserPhoto | null, detail?: RefusalDetail | null): Promise<FinishedTeaser>;
  /** The daily sweep's list, oldest first. */
  expired(limit: number): Promise<ExpiredTeaser[]>;
  /** The daily sweep marks the teasers whose files are gone; answers how many it marked. */
  swept(ids: readonly string[]): Promise<number>;
}

/** One row of `claim_teaser` read strictly, or null (nothing to do). */
export function readTeaserJob(body: unknown): TeaserJob | null {
  const row = Array.isArray(body) ? body[0] : body;
  if (row === undefined || row === null) return null;
  if (!isRecord(row)) throw new Error('claim_teaser answered something that is not a row');
  const { id, user_id: user, game, band, account_ok: accountOk, has_face: hasFace, corner, mirror, music, pieces, seal, consent_at: consentAt, ending, source, clip_sound: clipSound } = row;
  // Stories: the game may be null (a video or a photo about no game); anything else that is not a string is not a row.
  if (typeof id !== 'string' || typeof user !== 'string' || (game !== null && game !== undefined && typeof game !== 'string') || !Array.isArray(pieces)) {
    throw new Error('claim_teaser answered a row without id, user_id or pieces, or with a game that is not text');
  }
  const read = pieces.map((piece) => {
    if (!isRecord(piece) || typeof piece.name !== 'string' || typeof piece.type !== 'string' || typeof piece.bytes !== 'number' || typeof piece.key !== 'string') throw new Error('claim_teaser answered a piece without name, type, bytes or key');
    return { name: piece.name, type: piece.type, bytes: piece.bytes, key: piece.key };
  });
  return {
    id, user, pieces: read,
    game: typeof game === 'string' ? game : null,
    band: typeof band === 'string' ? band : null,
    accountOk: accountOk === true,
    hasFace: hasFace === true,
    corner: typeof corner === 'string' ? corner : null,
    mirror: mirror === true,
    music: typeof music === 'string' ? music : null,
    seal: typeof seal === 'string' ? seal : null,
    consentAt: typeof consentAt === 'string' ? consentAt : null,
    ending: ending === 'check' || ending === 'time' ? ending : null,
    // Part 3: a run keeps its game's sound; an import's own sound only when the database says so (else stripped).
    source: source === 'import' || source === 'photo' ? source : 'run',
    clipSound: source === 'photo' ? false : source !== 'import' || clipSound === true,
  };
}

export function supabaseTeaserJobs(options: SupabaseJobsOptions): TeaserJobs {
  const get = options.fetch ?? fetch;
  const base = options.url.replace(/\/+$/, '');
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const response = await get(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: options.key, authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    if (!response.ok) {
      if (fn === 'finish_teaser' && /"P0002"/.test(text)) throw new TeaserGone(`${fn}: the teaser is gone`);
      throw new Error(`${fn} answered ${response.status}: ${text.slice(0, 300)}`);
    }
    return text ? (JSON.parse(text) as unknown) : null;
  };
  return {
    async claim() {
      return readTeaserJob(await rpc('claim_teaser', { p_secret: options.secret }));
    },
    async finish(id, verdict, reason, media, detail) {
      const said = verdict === 'refused' ? detailBody(detail) : null;
      const body = await rpc('finish_teaser', { p_secret: options.secret, p_id: id, p_verdict: verdict, p_reason: verdict === 'live' || verdict === 'retry' ? null : reason, p_media: verdict === 'live' ? media : null, ...(said ? { p_detail: said } : {}) });
      const status = isRecord(body) ? body.status : undefined;
      if (typeof status !== 'string') throw new Error('finish_teaser answered without a status');
      return {
        status,
        reason: isRecord(body) && typeof body.reason === 'string' ? body.reason : null,
        next: isRecord(body) && typeof body.next === 'string' ? body.next : null,
        until: isRecord(body) && typeof body.until === 'string' ? body.until : null,
      };
    },
    async expired(limit) {
      const body = await rpc('expired_teasers', { p_secret: options.secret, p_limit: limit });
      if (!Array.isArray(body)) throw new Error('expired_teasers answered something that is not a list');
      return body.flatMap((row): ExpiredTeaser[] => {
        if (!isRecord(row) || typeof row.id !== 'string' || typeof row.user_id !== 'string') return [];
        return [{ id: row.id, user: row.user_id, video: typeof row.video === 'string' ? row.video : null, poster: typeof row.poster === 'string' ? row.poster : null }];
      });
    },
    async swept(ids) {
      const body = await rpc('swept_teasers', { p_secret: options.secret, p_ids: ids });
      return typeof body === 'number' ? body : 0;
    },
  };
}

/**
 * The speech model (the owner, 2026-12-09: Workers AI speech-to-text on the owner's Cloudflare account). Whisper large v3
 * turbo: multilingual (French and English among them; Wolof is a known gap), about $0.0005 an audio minute. The
 * voice-activity filter keeps silence from being heard as words.
 */
export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';

/** What was said in a 16 kHz mono WAV; throws when the model cannot answer (the preview is then not used). */
export type Transcribe = (wav: Uint8Array) => Promise<string>;

export function workersAiTranscribe(options: WorkersAiOptions): Transcribe {
  const get = options.fetch ?? fetch;
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(options.account)}/ai/run/${SPEECH_MODEL}`;
  return async (wav) => {
    const body = await aiAnswer('Workers AI (speech)', () => get(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ audio: Buffer.from(wav).toString('base64'), vad_filter: true }),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    }));
    if (body.success !== true || !isRecord(body.result) || typeof body.result.text !== 'string') throw new Error('Workers AI (speech) answered without text');
    return body.result.text;
  };
}
