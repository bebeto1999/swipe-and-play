import { existsSync, readFileSync } from 'node:fs';
import { EMPTY_SHA256, signRequest, uriEncode, type SigV4Credentials } from './sigv4';
import { putHeaders, sha256Hex, type MediaFile, type Presence } from './plan';

/**
 * The R2 bucket through its S3 API (step 28): HEAD, PUT and ListObjectsV2 (and, step 41, GET for the owner's review CLI), signed with the key in the
 * ROOT `.env.local` (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; Object
 * Read & Write on the one bucket). Nothing here prints, logs or returns a value of that file: errors
 * name the call, the key and the HTTP status or the S3 error code only. There is no delete.
 */

export const R2_ENV_NAMES = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'] as const;
/** R2's S3 API signs for the region `auto`. */
export const R2_REGION = 'auto';

export interface R2Env {
  accountId: string;
  bucket: string;
  credentials: SigV4Credentials;
}

/** KEY=VALUE lines (dotenv's basic form): `#` comments, an optional `export `, optional matching quotes. */
export function parseEnvFile(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, '');
    const at = line.indexOf('=');
    if (!line || line.startsWith('#') || at < 1) continue;
    let value = line.slice(at + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    env[line.slice(0, at).trim()] = value;
  }
  return env;
}

export type R2EnvResult = { ok: true; env: R2Env } | { ok: false; problem: string };

/**
 * The bucket settings from an env file's text, checked: every name present, the account id 32 hex
 * digits, and the bucket the one in `infra/deploy.json` (the upload writes to no other). Problems name
 * the variables, never their values.
 */
export function r2EnvFrom(values: Record<string, string>, expectedBucket: string): R2EnvResult {
  const missing = R2_ENV_NAMES.filter((name) => !values[name]?.trim());
  if (missing.length) return { ok: false, problem: `the root .env.local lacks ${missing.join(', ')}` };
  const accountId = values.R2_ACCOUNT_ID!.trim();
  const bucket = values.R2_BUCKET!.trim();
  if (!/^[0-9a-f]{32}$/i.test(accountId)) return { ok: false, problem: 'R2_ACCOUNT_ID in the root .env.local is not a 32-digit account id' };
  if (bucket !== expectedBucket) return { ok: false, problem: `R2_BUCKET in the root .env.local is not ${expectedBucket} (infra/deploy.json): the upload writes to that bucket only` };
  return { ok: true, env: { accountId, bucket, credentials: { accessKeyId: values.R2_ACCESS_KEY_ID!.trim(), secretAccessKey: values.R2_SECRET_ACCESS_KEY!.trim() } } };
}

export function readR2Env(file: string, expectedBucket: string): R2EnvResult {
  if (!existsSync(file)) return { ok: false, problem: 'the root .env.local is missing (copy .env.example and fill in the R2 values)' };
  return r2EnvFrom(parseEnvFile(readFileSync(file, 'utf8')), expectedBucket);
}

export const r2Endpoint = (accountId: string): string => `https://${accountId.toLowerCase()}.r2.cloudflarestorage.com`;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface R2Client {
  /** Whether `key` is stored, with the SHA-256 stored beside it (`x-amz-meta-sha256`) and its size. */
  head(key: string): Promise<Presence>;
  /** Stores a file under its key with its type, the immutable cache header and its SHA-256; the body's hash is signed. */
  put(file: MediaFile, body: Uint8Array): Promise<void>;
  /** Every object under `prefix` (the whole bucket by default): count and bytes. */
  list(prefix?: string): Promise<{ count: number; bytes: number }>;
  /** Step 41: an object's bytes (the owner's review CLI downloads a submitted zip), or null when there is none. */
  get(key: string): Promise<Uint8Array | null>;
}

export interface R2ClientOptions {
  fetchImpl?: FetchLike;
  now?: () => Date;
  /** Per request (ms). */
  timeoutMs?: number;
}

/** The S3 error code of an XML error body (`<Code>NoSuchKey</Code>`), if any. */
const errorCode = (body: string): string => /<Code>([^<]{1,64})<\/Code>/.exec(body)?.[1] ?? '';

export function createR2Client(env: R2Env, { fetchImpl = (input, init) => fetch(input, init), now = () => new Date(), timeoutMs = 60_000 }: R2ClientOptions = {}): R2Client {
  const endpoint = r2Endpoint(env.accountId);
  const objectUrl = (key: string) => new URL(`${endpoint}/${uriEncode(env.bucket)}/${uriEncode(key, true)}`);

  const send = async (method: string, url: URL, headers: Record<string, string>, payloadHash: string, body?: Uint8Array): Promise<Response> => {
    const signed = signRequest({ method, url, headers, payloadHash, region: R2_REGION, service: 's3', credentials: env.credentials, now: now() });
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetchImpl(url.href, { method, headers: signed.headers, body: body ? Buffer.from(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
        if (response.status < 500) return response;
        last = new Error(`HTTP ${response.status}`);
      } catch (error) {
        last = error;
      }
    }
    throw new Error(`R2 ${method} ${url.pathname} failed: ${last instanceof Error ? last.message : String(last)}`);
  };

  return {
    async head(key) {
      const response = await send('HEAD', objectUrl(key), {}, EMPTY_SHA256);
      if (response.status === 404) return { present: false };
      if (!response.ok) throw new Error(`R2 HEAD ${key}: HTTP ${response.status}`);
      const sha256 = response.headers.get('x-amz-meta-sha256') ?? undefined;
      const length = Number(response.headers.get('content-length'));
      return { present: true, ...(sha256 ? { sha256 } : {}), ...(Number.isFinite(length) && length > 0 ? { bytes: length } : {}) };
    },
    async put(file, body) {
      if (sha256Hex(body) !== file.sha256) throw new Error(`R2 PUT ${file.key}: the bytes read are not the file planned (it changed during the run)`);
      const response = await send('PUT', objectUrl(file.key), putHeaders(file), file.sha256, body);
      if (!response.ok) throw new Error(`R2 PUT ${file.key}: HTTP ${response.status} ${errorCode(await response.text())}`.trim());
      await response.arrayBuffer().catch(() => undefined);
    },
    async list(prefix = '') {
      let count = 0;
      let bytes = 0;
      let token: string | null = null;
      for (let page = 0; page < 1000; page += 1) {
        const url = new URL(`${endpoint}/${uriEncode(env.bucket)}`);
        url.searchParams.set('list-type', '2');
        if (prefix) url.searchParams.set('prefix', prefix);
        if (token) url.searchParams.set('continuation-token', token);
        const response = await send('GET', url, {}, EMPTY_SHA256);
        const xml = await response.text();
        if (!response.ok) throw new Error(`R2 list: HTTP ${response.status} ${errorCode(xml)}`.trim());
        for (const match of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          count += 1;
          bytes += Number(/<Size>(\d+)<\/Size>/.exec(match[1] ?? '')?.[1] ?? 0);
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null) : null;
        if (!token) break;
      }
      return { count, bytes };
    },
    async get(key) {
      const response = await send('GET', objectUrl(key), {}, EMPTY_SHA256);
      if (response.status === 404) {
        await response.arrayBuffer().catch(() => undefined);
        return null;
      }
      if (!response.ok) throw new Error(`R2 GET ${key}: HTTP ${response.status} ${errorCode(await response.text())}`.trim());
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

/** Runs `task` over `items` with at most `limit` at once, in order of start; the first failure rejects. */
export async function eachLimit<T>(items: ReadonlyArray<T>, limit: number, task: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await task(items[index] as T, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
