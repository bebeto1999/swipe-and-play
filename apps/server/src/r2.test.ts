import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { R2_PUT_WAIT_MS, R2_WAIT_MS, deleteErrors, parseListObjects, r2Media } from './r2';

const ENDPOINT = 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com';
const KEY_ID = 'AKIDEXAMPLEKEYID';

/** A bucket over a fake fetch that records every signed request and answers from `answer`. */
function bucket(answer: (request: Request) => Response | Promise<Response> = () => new Response(null, { status: 200 })) {
  const calls: { request: Request; body: string }[] = [];
  const media = r2Media({
    endpoint: `${ENDPOINT}/`,
    bucket: 'swipeandplay-media',
    accessKeyId: KEY_ID,
    secretAccessKey: 'secret-access-key-for-tests',
    fetch: async (request) => {
      calls.push({ request, body: request.body ? await request.clone().text() : '' });
      return answer(request);
    },
  });
  return { media, calls };
}

/** The request is SigV4-signed by this key for R2 (region auto, service s3), with the headers it says it signed. */
function expectSigned(request: Request, mustSign: string[] = []) {
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/auto\/s3\/aws4_request, SignedHeaders=([a-z0-9;-]+), Signature=([0-9a-f]{64})$/.exec(authorization);
  expect(match, authorization).not.toBeNull();
  expect(match?.[1]).toBe(KEY_ID);
  expect(request.headers.get('x-amz-date')).toMatch(/^\d{8}T\d{6}Z$/);
  expect(request.headers.get('x-amz-content-sha256')).toMatch(/^([0-9a-f]{64}|UNSIGNED-PAYLOAD)$/);
  const signed = (match?.[3] ?? '').split(';');
  for (const name of ['host', 'x-amz-date', 'x-amz-content-sha256', ...mustSign]) expect(signed, name).toContain(name);
}

describe('MEDIA over R2\'s S3 API', () => {
  it('2026-12-28: gives up on a bucket that does not answer, later for the bytes going up', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const media = r2Media({
      endpoint: ENDPOINT,
      bucket: 'swipeandplay-media',
      accessKeyId: KEY_ID,
      secretAccessKey: 'secret-access-key-for-tests',
      fetch: (_request, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timed out')))),
    });
    const waiting = Promise.all([media.put('a.png', new Uint8Array([1])), media.head('a.png'), media.list({ prefix: 'a' }), media.delete('a.png')].map((call) => call.then(() => 'answered', (e: Error) => e.message)));
    await vi.waitFor(() => expect(timeout).toHaveBeenCalledTimes(4));
    limit.abort();
    expect(await waiting).toEqual(['timed out', 'timed out', 'timed out', 'timed out']);
    expect(timeout.mock.calls.map(([ms]) => ms).sort((a, b) => b - a)).toEqual([R2_PUT_WAIT_MS, R2_WAIT_MS, R2_WAIT_MS, R2_WAIT_MS]);
    timeout.mockRestore();
  });

  it('puts an object with its type, caching, disposition and metadata, its SHA-256 signed', async () => {
    const { media, calls } = bucket();
    const bytes = new TextEncoder().encode('PK zip bytes');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const stored = await media.put('reviews/user 1/abc.zip', bytes, { httpMetadata: { contentType: 'application/zip', cacheControl: 'private, no-store', contentDisposition: 'attachment' }, customMetadata: { sha256 }, sha256 });
    expect(stored).toEqual({ key: 'reviews/user 1/abc.zip', size: bytes.length });
    const [{ request, body } = { request: new Request('https://x.test'), body: '' }] = calls;
    expect(request.method).toBe('PUT');
    expect(request.url).toBe(`${ENDPOINT}/swipeandplay-media/reviews/user%201/abc.zip`);
    expect(body).toBe('PK zip bytes');
    expect(request.headers.get('content-type')).toBe('application/zip');
    expect(request.headers.get('cache-control')).toBe('private, no-store');
    expect(request.headers.get('content-disposition')).toBe('attachment');
    expect(request.headers.get('x-amz-meta-sha256')).toBe(sha256);
    expect(request.headers.get('x-amz-content-sha256')).toBe(sha256);
    // aws4fetch never signs content-type (one of its unsignable headers); the rest are signed.
    expectSigned(request, ['cache-control', 'content-disposition', 'x-amz-meta-sha256']);
  });

  it('refuses bytes that do not match the sha256 given, before sending, and reports R2\'s refusal', async () => {
    const { media, calls } = bucket();
    await expect(media.put('photos/u/a.png', new Uint8Array([1, 2, 3]), { sha256: '0'.repeat(64) })).rejects.toThrow(/do not match/);
    expect(calls).toHaveLength(0);
    const refusing = bucket(() => new Response('<?xml version="1.0"?><Error><Code>AccessDenied</Code><Message>no</Message></Error>', { status: 403 }));
    await expect(refusing.media.put('photos/u/a.png', new ArrayBuffer(3))).rejects.toThrow('R2 PUT photos/u/a.png answered 403 (AccessDenied)');
  });

  it('heads an object: its size, or null', async () => {
    const { media, calls } = bucket((request) => (request.url.endsWith('/missing.png') ? new Response(null, { status: 404 }) : new Response(null, { status: 200, headers: { 'content-length': '2048' } })));
    expect(await media.head('photos/u/a.png')).toEqual({ key: 'photos/u/a.png', size: 2048 });
    expect(await media.head('photos/u/missing.png')).toBeNull();
    expect(calls[0]?.request.method).toBe('HEAD');
    expect(calls[0]?.request.url).toBe(`${ENDPOINT}/swipeandplay-media/photos/u/a.png`);
    expectSigned(calls[0]!.request);
  });

  it('lists with ListObjectsV2: prefix, limit and cursor in, keys, sizes and the next cursor out', async () => {
    const page = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>swipeandplay-media</Name><Prefix>photos/u/</Prefix><KeyCount>2</KeyCount><MaxKeys>2</MaxKeys><IsTruncated>true</IsTruncated>
<Contents><Key>photos/u/a&amp;b.png</Key><LastModified>2026-12-08T10:00:00.000Z</LastModified><ETag>"x"</ETag><Size>10</Size><StorageClass>STANDARD</StorageClass></Contents>
<Contents><Key>photos/u/c.webp</Key><Size>20</Size></Contents>
<NextContinuationToken>token+/=next</NextContinuationToken></ListBucketResult>`;
    const { media, calls } = bucket(() => new Response(page, { status: 200, headers: { 'content-type': 'application/xml' } }));
    const listed = await media.list({ prefix: 'photos/u/', limit: 2, cursor: 'token+/=prev' });
    expect(listed).toEqual({ objects: [{ key: 'photos/u/a&b.png', size: 10 }, { key: 'photos/u/c.webp', size: 20 }], truncated: true, cursor: 'token+/=next' });
    const url = new URL(calls[0]!.request.url);
    expect(calls[0]!.request.method).toBe('GET');
    expect(url.pathname).toBe('/swipeandplay-media');
    expect(url.search).toBe('?list-type=2&prefix=photos%2Fu%2F&max-keys=2&continuation-token=token%2B%2F%3Dprev');
    expect(Object.fromEntries(url.searchParams)).toEqual({ 'list-type': '2', prefix: 'photos/u/', 'max-keys': '2', 'continuation-token': 'token+/=prev' });
    expectSigned(calls[0]!.request);
    await media.list({ prefix: 'x/', limit: 5000 });
    expect(new URL(calls[1]!.request.url).searchParams.get('max-keys')).toBe('1000');
  });

  it('reads the last page of a list and refuses what is not one', () => {
    expect(parseListObjects('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>')).toEqual({ objects: [], truncated: false });
    expect(() => parseListObjects('<Error><Code>NoSuchBucket</Code></Error>')).toThrow(/not a ListBucketResult/);
  });

  it('deletes one key with DeleteObject and a list with DeleteObjects, 1,000 at a time', async () => {
    const { media, calls } = bucket((request) => new Response(request.method === 'POST' ? '<DeleteResult></DeleteResult>' : null, { status: request.method === 'POST' ? 200 : 204 }));
    await media.delete('photos/u/a.png');
    expect(calls[0]?.request.method).toBe('DELETE');
    expect(calls[0]?.request.url).toBe(`${ENDPOINT}/swipeandplay-media/photos/u/a.png`);
    expectSigned(calls[0]!.request);

    const keys = Array.from({ length: 1001 }, (_, i) => `photos/u/${i}<&>.png`);
    await media.delete(keys);
    const posts = calls.slice(1);
    expect(posts).toHaveLength(2);
    const first = posts[0]!;
    expect(first.request.method).toBe('POST');
    expect(first.request.url).toBe(`${ENDPOINT}/swipeandplay-media?delete`);
    expect(first.body.startsWith('<?xml version="1.0" encoding="UTF-8"?><Delete xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Quiet>true</Quiet><Object><Key>photos/u/0&lt;&amp;&gt;.png</Key></Object>')).toBe(true);
    expect(first.body.match(/<Object>/g)).toHaveLength(1000);
    expect(posts[1]!.body.match(/<Object>/g)).toHaveLength(1);
    expect(first.request.headers.get('content-md5')).toBe(createHash('md5').update(first.body).digest('base64'));
    expect(first.request.headers.get('x-amz-content-sha256')).toBe(createHash('sha256').update(first.body).digest('hex'));
    expectSigned(first.request, ['content-md5']);
    await media.delete([]);
    expect(calls).toHaveLength(3);
  });

  it('fails a delete that R2 refused for a key, but not for a key that was already gone', async () => {
    const answer = (code: string) => new Response(`<DeleteResult><Error><Key>a</Key><Code>${code}</Code><Message>m</Message></Error></DeleteResult>`, { status: 200 });
    await expect(bucket(() => answer('AccessDenied')).media.delete(['a', 'b'])).rejects.toThrow('R2 DELETE: 1 of 2 keys failed (AccessDenied)');
    await expect(bucket(() => answer('NoSuchKey')).media.delete(['a', 'b'])).resolves.toBeUndefined();
    expect(deleteErrors('<DeleteResult><Deleted><Key>x</Key></Deleted></DeleteResult>')).toEqual([]);
    await expect(bucket(() => new Response(null, { status: 404 })).media.delete('gone')).resolves.toBeUndefined();
  });
});
