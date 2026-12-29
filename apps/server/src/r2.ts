import { createHash } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import type { MediaBucket, MediaObject } from '@sap/api/src/env';

/**
 * apps/api's `MEDIA` (the R2 binding of apps/api/wrangler.toml) over R2's S3 API, for the owner's server: the same
 * approach as the review job's `r2Bucket` (tools/review/src/services.ts): path-style URLs on
 * `https://<account id>.r2.cloudflarestorage.com/<bucket>/<key>`, signed with SigV4 by aws4fetch, with an R2 API token
 * for this bucket only (Object Read & Write).
 *
 * - `put`: PutObject with `Content-Type`, `Cache-Control`, `Content-Disposition` and `x-amz-meta-<name>` for each custom
 *   metadata; the body's SHA-256 is signed (`x-amz-content-sha256`), so R2 refuses bytes that changed on the way, and
 *   a `sha256` option that does not match the bytes fails before anything is sent (the binding has R2 refuse it).
 * - `head`: HeadObject, `{key, size}` or null.
 * - `list`: ListObjectsV2 (`prefix`, `max-keys` up to 1,000, the cursor is the continuation token).
 * - `delete`: one key with DeleteObject, a list with DeleteObjects (1,000 a request, `Content-MD5`); a key that is not
 *   there is not an error, as with the binding.
 * - Every call has its time limit (2026-12-28): `R2_PUT_WAIT_MS` for the bytes going up, `R2_WAIT_MS` for the rest. Past it
 *   the call throws, as on any other failure.
 */

export interface R2MediaOptions {
  /** `https://<account id>.r2.cloudflarestorage.com` */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  fetch?: (request: Request, init?: RequestInit) => Promise<Response>;
}

/** The largest piece is a studio build or a preview's clip (about 15 MB). */
export const R2_PUT_WAIT_MS = 120_000;
export const R2_WAIT_MS = 30_000;

export const DELETE_BATCH = 1000;
export const LIST_MAX = 1000;

/** An object key as a URL path (each part encoded, the slashes kept). */
export const keyPath = (key: string): string => key.split('/').map(encodeURIComponent).join('/');

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXml = (text: string): string =>
  text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) =>
    entity.startsWith('#x') ? String.fromCodePoint(parseInt(entity.slice(2), 16)) : entity.startsWith('#') ? String.fromCodePoint(Number(entity.slice(1))) : (XML_ENTITIES[entity] ?? ''),
  );
export const escapeXml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' }[c]};`);

const tag = (xml: string, name: string): string | null => {
  const found = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return found ? (found[1] ?? '') : null;
};

/** A ListObjectsV2 answer as the binding's `list` answers. */
export function parseListObjects(xml: string): { objects: MediaObject[]; truncated: boolean; cursor?: string } {
  if (!/<ListBucketResult[\s>]/.test(xml)) throw new Error('R2 list answered something that is not a ListBucketResult');
  const objects: MediaObject[] = [];
  for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = tag(block[1] ?? '', 'Key');
    if (key === null) continue;
    const size = Number(tag(block[1] ?? '', 'Size'));
    objects.push({ key: unescapeXml(key), ...(Number.isFinite(size) ? { size } : {}) });
  }
  const truncated = tag(xml, 'IsTruncated') === 'true';
  const next = tag(xml, 'NextContinuationToken');
  return { objects, truncated, ...(truncated && next ? { cursor: unescapeXml(next) } : {}) };
}

/** The `<Error>` entries of a DeleteObjects answer (key and code). */
export function deleteErrors(xml: string): { key: string; code: string }[] {
  return [...xml.matchAll(/<Error>([\s\S]*?)<\/Error>/g)].map((block) => ({ key: unescapeXml(tag(block[1] ?? '', 'Key') ?? ''), code: tag(block[1] ?? '', 'Code') ?? 'unknown' }));
}

const sha256Hex = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

/** RFC 3986 query encoding (what SigV4 signs), never `+` for a space. */
const query = (params: Record<string, string>): string =>
  Object.entries(params)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
    .join('&');

/** The S3 error code of an answer, when it says one (never the body otherwise). */
async function codeOf(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  const code = tag(text, 'Code');
  return code ? ` (${code})` : '';
}

export function r2Media(options: R2MediaOptions): MediaBucket {
  const client = new AwsClient({ accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey, service: 's3', region: 'auto' });
  const send = options.fetch ?? ((request: Request, init?: RequestInit) => fetch(request, init));
  const base = `${options.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(options.bucket)}`;
  const objectUrl = (key: string) => `${base}/${keyPath(key)}`;
  const call = async (url: string, init: RequestInit): Promise<Response> =>
    send(await client.sign(url, init), { signal: AbortSignal.timeout(init.method === 'PUT' ? R2_PUT_WAIT_MS : R2_WAIT_MS) });

  async function deleteMany(keys: readonly string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += DELETE_BATCH) {
      const batch = keys.slice(i, i + DELETE_BATCH);
      const body = `<?xml version="1.0" encoding="UTF-8"?><Delete xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Quiet>true</Quiet>${batch.map((key) => `<Object><Key>${escapeXml(key)}</Key></Object>`).join('')}</Delete>`;
      const response = await call(`${base}?delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/xml', 'content-md5': createHash('md5').update(body).digest('base64'), 'x-amz-content-sha256': sha256Hex(body) },
        body,
      });
      if (!response.ok) throw new Error(`R2 DELETE ${batch.length} keys answered ${response.status}${await codeOf(response)}`);
      const failed = deleteErrors(await response.text()).filter((error) => error.code !== 'NoSuchKey');
      if (failed.length) throw new Error(`R2 DELETE: ${failed.length} of ${batch.length} keys failed (${failed[0]?.code})`);
    }
  }

  return {
    async put(key, value, putOptions = {}) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      const digest = sha256Hex(bytes);
      if (putOptions.sha256 !== undefined && putOptions.sha256.toLowerCase() !== digest) throw new Error(`R2 PUT ${key}: the bytes do not match the sha256 given`);
      const headers: Record<string, string> = { 'x-amz-content-sha256': digest };
      const http = putOptions.httpMetadata ?? {};
      if (http.contentType) headers['content-type'] = http.contentType;
      if (http.cacheControl) headers['cache-control'] = http.cacheControl;
      if (http.contentDisposition) headers['content-disposition'] = http.contentDisposition;
      for (const [name, metaValue] of Object.entries(putOptions.customMetadata ?? {})) headers[`x-amz-meta-${name.toLowerCase()}`] = metaValue;
      const response = await call(objectUrl(key), { method: 'PUT', headers, body: bytes as Uint8Array<ArrayBuffer> });
      if (!response.ok) throw new Error(`R2 PUT ${key} answered ${response.status}${await codeOf(response)}`);
      await response.body?.cancel();
      return { key, size: bytes.byteLength };
    },
    async head(key) {
      const response = await call(objectUrl(key), { method: 'HEAD' });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`R2 HEAD ${key} answered ${response.status}`);
      const size = Number(response.headers.get('content-length'));
      return { key, ...(Number.isFinite(size) ? { size } : {}) };
    },
    async list({ prefix, cursor, limit }) {
      const params: Record<string, string> = { 'list-type': '2', prefix };
      if (limit !== undefined) params['max-keys'] = String(Math.max(1, Math.min(LIST_MAX, Math.floor(limit))));
      if (cursor) params['continuation-token'] = cursor;
      const response = await call(`${base}?${query(params)}`, { method: 'GET' });
      if (!response.ok) throw new Error(`R2 list ${prefix} answered ${response.status}${await codeOf(response)}`);
      return parseListObjects(await response.text());
    },
    async delete(keys) {
      if (typeof keys === 'string') {
        const response = await call(objectUrl(keys), { method: 'DELETE' });
        if (!response.ok && response.status !== 404) throw new Error(`R2 DELETE ${keys} answered ${response.status}${await codeOf(response)}`);
        await response.body?.cancel();
        return;
      }
      if (keys.length) await deleteMany(keys);
    },
  };
}
