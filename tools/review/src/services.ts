/**
 * The review job's three services, as small fetch clients (the owner's server makes outbound calls only):
 *
 * - `supabaseJobs`: the queue, through two security-definer functions gated by the job's own secret
 *   (`REVIEW_JOB_SECRET`; Supabase keeps only its SHA-256): `claim_review` and `finish_review`
 *   (supabase/migrations/20261208030000_reviews.sql).
 * - `r2Bucket`: the media bucket through R2's S3 API (a token for this bucket only), signed by aws4fetch:
 *   the uploaded zip under `reviews/`, a published game's files under `games/<game id>/`.
 * - `workersAiScreen`: one picture to Cloudflare's `clef` through the Workers AI REST API, with the same
 *   questions and the same strict reading as the photo API (`apps/api/src/screen.ts`): only the picture goes.
 */
import { AwsClient } from 'aws4fetch';
import type { PhotoType, ReviewRefusal } from '@sap/shared';
import { PHOTO_MODEL, readVerdict, screeningInput } from '@sap/api/src/screen';
import type { PhotoScreen, ScreenPhoto } from './review';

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

export interface Jobs {
  claim(): Promise<Job | null>;
  /** Closes a claimed review; answers the status it ended in (a `published` whose account may no longer publish ends `refused`). */
  finish(id: string, verdict: 'published' | 'refused' | 'error', reasons: readonly ReviewRefusal[], game: GameFields | null): Promise<string>;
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
      const status = isRecord(body) ? body.status : undefined;
      if (typeof status !== 'string') throw new Error('finish_review answered without a status');
      return status;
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

export function r2Bucket(options: R2BucketOptions): Bucket {
  const client = new AwsClient({ accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey, service: 's3', region: 'auto' });
  const send = options.fetch ?? fetch;
  const url = (key: string) => `${options.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(options.bucket)}/${keyPath(key)}`;
  return {
    async get(key) {
      const request = await client.sign(url(key), { method: 'GET' });
      const response = await send(request);
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`R2 GET ${key} answered ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
    async put(key, bytes, contentType, cacheControl) {
      const request = await client.sign(url(key), { method: 'PUT', body: new Uint8Array(bytes), headers: { 'content-type': contentType, 'cache-control': cacheControl } });
      const response = await send(request);
      if (!response.ok) throw new Error(`R2 PUT ${key} answered ${response.status}`);
    },
    async delete(keys) {
      for (const key of keys) {
        const response = await send(await client.sign(url(key), { method: 'DELETE' }));
        if (!response.ok && response.status !== 404) throw new Error(`R2 DELETE ${key} answered ${response.status}`);
      }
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
    const response = await get(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(screeningInput(photo.bytes, photo.mime as PhotoType)),
    });
    if (!response.ok) throw new Error(`Workers AI answered ${response.status}`);
    const body = (await response.json()) as { success?: unknown; result?: unknown };
    if (body.success !== true) throw new Error('Workers AI did not succeed');
    return photoScreen(body.result);
  };
}
