import { createHash, createHmac } from 'node:crypto';

/**
 * AWS Signature Version 4 for the few S3 calls the media upload makes on Cloudflare R2 (HEAD, PUT and
 * ListObjectsV2), with node:crypto only: the AWS SDK would add dozens of packages for three requests.
 * Header-signed requests (no presigned URLs, no chunked payloads): the payload's SHA-256 is computed
 * and signed. Checked against AWS's published examples (`sigv4.test.ts`) and by the bucket itself.
 */

export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface SignInput {
  method: string;
  url: URL;
  /** Headers to send and sign (any case; `host`, `x-amz-date` and `x-amz-content-sha256` are added). */
  headers?: Record<string, string>;
  /** Hex SHA-256 of the body (`EMPTY_SHA256` for none). */
  payloadHash: string;
  region: string;
  service: string;
  credentials: SigV4Credentials;
  now: Date;
}

export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const hmac = (key: string | Buffer, data: string): Buffer => createHmac('sha256', key).update(data, 'utf8').digest();
const hex = (data: string): string => createHash('sha256').update(data, 'utf8').digest('hex');

/** RFC 3986 encoding as S3 wants it: everything but unreserved characters, `/` kept in paths. */
export function uriEncode(text: string, keepSlash = false): string {
  const encoded = encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return keepSlash ? encoded.replace(/%2F/g, '/') : encoded;
}

/** `20130524T000000Z` */
export const amzDate = (now: Date): string => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function canonicalQuery(url: URL): string {
  const pairs: Array<[string, string]> = [];
  url.searchParams.forEach((value, key) => pairs.push([uriEncode(key), uriEncode(value)]));
  pairs.sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  return pairs.map(([key, value]) => `${key}=${value}`).join('&');
}

/** The path as S3 signs it: each segment decoded once and encoded once. */
function canonicalPath(url: URL): string {
  return url.pathname
    .split('/')
    .map((segment) => uriEncode(decodeURIComponent(segment)))
    .join('/');
}

export interface Signed {
  /** Every header to send, `authorization` included (lower-case names). */
  headers: Record<string, string>;
  /** The pieces, for tests. */
  canonicalRequest: string;
  stringToSign: string;
  signature: string;
}

export function signRequest({ method, url, headers = {}, payloadHash, region, service, credentials, now }: SignInput): Signed {
  const date = amzDate(now);
  const day = date.slice(0, 8);
  const all: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) all[name.toLowerCase()] = value.trim().replace(/\s+/g, ' ');
  all.host = url.host;
  all['x-amz-date'] = date;
  all['x-amz-content-sha256'] = payloadHash;
  const names = Object.keys(all).sort();
  const signedHeaders = names.join(';');
  const canonicalRequest = [method.toUpperCase(), canonicalPath(url), canonicalQuery(url), ...names.map((name) => `${name}:${all[name]}`), '', signedHeaders, payloadHash].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, hex(canonicalRequest)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, day), region), service), 'aws4_request');
  const signature = createHmac('sha256', key).update(stringToSign, 'utf8').digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  // fetch sets Host from the URL itself.
  const send = Object.fromEntries(Object.entries(all).filter(([name]) => name !== 'host'));
  return { headers: { ...send, authorization }, canonicalRequest, stringToSign, signature };
}
