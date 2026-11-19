import { describe, expect, it, vi } from 'vitest';
import { mediaKey, sha256Hex, type MediaFile } from './plan';
import { createR2Client, eachLimit, parseEnvFile, r2EnvFrom, type R2Env } from './r2';

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const SECRET = 'a-secret-that-must-never-show';
const values = { R2_ACCOUNT_ID: ACCOUNT, R2_ACCESS_KEY_ID: 'key-id', R2_SECRET_ACCESS_KEY: SECRET, R2_BUCKET: 'swipeandplay-media' };
const env: R2Env = { accountId: ACCOUNT, bucket: 'swipeandplay-media', credentials: { accessKeyId: 'key-id', secretAccessKey: SECRET } };

describe('the R2 settings (step 28)', () => {
  it('reads the four names from the root .env.local text', () => {
    expect(parseEnvFile(`# c\nR2_BUCKET="swipeandplay-media"\nexport R2_ACCOUNT_ID=${ACCOUNT}\n\nBAD\n`)).toEqual({ R2_BUCKET: 'swipeandplay-media', R2_ACCOUNT_ID: ACCOUNT });
    expect(r2EnvFrom(values, 'swipeandplay-media')).toEqual({ ok: true, env });
  });

  it('refuses another bucket, a missing name or a malformed account, naming the variable and never its value', () => {
    const results = [r2EnvFrom({ ...values, R2_BUCKET: 'other' }, 'swipeandplay-media'), r2EnvFrom({ ...values, R2_SECRET_ACCESS_KEY: '' }, 'swipeandplay-media'), r2EnvFrom({ ...values, R2_ACCOUNT_ID: 'x' }, 'swipeandplay-media')];
    expect(results.map((r) => r.ok)).toEqual([false, false, false]);
    const text = JSON.stringify(results);
    expect(text).toContain('R2_BUCKET');
    expect(text).toContain('R2_SECRET_ACCESS_KEY');
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('key-id');
  });
});

describe('the R2 client', () => {
  const body = Buffer.from('clip bytes');
  const file: MediaFile = { path: '/catalog/assets/a/preview.mp4', role: 'clip', file: 'x', bytes: body.length, sha256: sha256Hex(body), type: 'video/mp4', key: mediaKey('clip', '/catalog/assets/a/preview.mp4', sha256Hex(body)) };

  it('HEADs a key on the bucket’s S3 endpoint, signed, and reads the stored SHA-256', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 200, headers: { 'x-amz-meta-sha256': file.sha256, 'content-length': '10' } }));
    const client = createR2Client(env, { fetchImpl, now: () => new Date('2026-11-18T12:00:00Z') });
    expect(await client.head(file.key)).toEqual({ present: true, sha256: file.sha256, bytes: 10 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`https://${ACCOUNT}.r2.cloudflarestorage.com/swipeandplay-media/${file.key}`);
    expect(init?.method).toBe('HEAD');
    expect((init?.headers as Record<string, string>).authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=key-id\/20261118\/auto\/s3\/aws4_request/);
    expect(JSON.stringify(init?.headers)).not.toContain(SECRET);
  });

  it('answers absent on 404 and fails on anything else', async () => {
    expect(await createR2Client(env, { fetchImpl: async () => new Response(null, { status: 404 }) }).head('clips/a.12345678.mp4')).toEqual({ present: false });
    await expect(createR2Client(env, { fetchImpl: async () => new Response(null, { status: 403 }) }).head('clips/a.12345678.mp4')).rejects.toThrow(/HTTP 403/);
  });

  it('step 41: GETs an object’s bytes, signed, null on 404, and fails on anything else', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Uint8Array([80, 75, 5, 6]), { status: 200 }));
    const key = `submissions/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'a'.repeat(64)}.zip`;
    expect(await createR2Client(env, { fetchImpl }).get(key)).toEqual(new Uint8Array([80, 75, 5, 6]));
    expect(fetchImpl.mock.calls[0]![0]).toContain(`/${key}`);
    expect(fetchImpl.mock.calls[0]![1]?.method).toBe('GET');
    expect((fetchImpl.mock.calls[0]![1]?.headers as Record<string, string>).authorization).toMatch(/^AWS4-HMAC-SHA256 /);
    expect(await createR2Client(env, { fetchImpl: async () => new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 }) }).get(key)).toBeNull();
    await expect(createR2Client(env, { fetchImpl: async () => new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 }) }).get(key)).rejects.toThrow(/HTTP 403 AccessDenied/);
  });

  it('PUTs the body with its type, the immutable cache header and its signed SHA-256, and refuses bytes that changed', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 200 }));
    const client = createR2Client(env, { fetchImpl });
    await client.put(file, body);
    const headers = fetchImpl.mock.calls[0]![1]?.headers as Record<string, string>;
    expect(fetchImpl.mock.calls[0]![1]?.method).toBe('PUT');
    expect(headers).toMatchObject({ 'content-type': 'video/mp4', 'cache-control': 'public, max-age=31536000, immutable', 'x-amz-meta-sha256': file.sha256, 'x-amz-content-sha256': file.sha256 });
    await expect(client.put(file, Buffer.from('other bytes'))).rejects.toThrow(/changed during the run/);
    await expect(createR2Client(env, { fetchImpl: async () => new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 }) }).put(file, body)).rejects.toThrow(/HTTP 403 AccessDenied/);
  });

  it('lists the bucket page by page', async () => {
    const pages = [
      '<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>t2</NextContinuationToken><Contents><Key>a</Key><Size>10</Size></Contents><Contents><Key>b</Key><Size>5</Size></Contents></ListBucketResult>',
      '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>c</Key><Size>1</Size></Contents></ListBucketResult>',
    ];
    const fetchImpl = vi.fn(async (_url: string) => new Response(pages.shift() ?? ''));
    expect(await createR2Client(env, { fetchImpl }).list()).toEqual({ count: 3, bytes: 16 });
    expect(new URL(fetchImpl.mock.calls[1]![0]).searchParams.get('continuation-token')).toBe('t2');
  });

  it('runs at most n tasks at once', async () => {
    let running = 0;
    let most = 0;
    await eachLimit([1, 2, 3, 4, 5], 2, async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    });
    expect(most).toBe(2);
  });
});
