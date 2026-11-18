import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHOTO_CHECK_PATH, PHOTOS_PATH, deleteServerPhotos } from '../supabase/photosApi';
import { appPhotoCheck, createPhotoCheck, dataUrlBytes } from './photoCheck';

// The client of POST /api/photos/check (step 37): what it sends, and how it reads every answer.

const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PICTURE = { type: 'image/png' as const, data: `data:image/png;base64,${btoa(String.fromCharCode(...BYTES))}` };
const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const hasSubtle = typeof crypto !== 'undefined' && Boolean(crypto.subtle);

async function shaOf(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

const respond = (status: number, body: unknown) => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

afterEach(() => {
  delete window.__sapPhotoCheckToken;
});

describe('the photo check, from the photo tool (step 37)', () => {
  it('sends the picture’s bytes, its type and the player’s token to the same origin, and reads an approval with its key', async () => {
    const key = `photos/${USER}/${hasSubtle ? await shaOf(BYTES) : 'a'.repeat(64)}.png`;
    const fetch = respond(200, { verdict: 'approved', key });
    const check = createPhotoCheck({ token: async () => 'access-token', fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await check(PICTURE)).toEqual({ verdict: 'approved', key });
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(PHOTO_CHECK_PATH);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ authorization: 'Bearer access-token', 'content-type': 'image/png' });
    expect(init.credentials).toBe('omit');
    expect(new Uint8Array(init.body as Uint8Array)).toEqual(BYTES);
  });

  it('reads a refusal (never a reason)', async () => {
    const check = createPhotoCheck({ token: async () => 't', fetch: respond(200, { verdict: 'refused' }) as unknown as typeof fetch });
    expect(await check(PICTURE)).toEqual({ verdict: 'refused' });
  });

  it('anything else is "unavailable": no session, offline, any HTTP error (the limit included), a malformed answer or key', async () => {
    const goodKey = `photos/${USER}/${'a'.repeat(64)}.png`;
    const cases: Array<[string, ReturnType<typeof createPhotoCheck>]> = [
      ['no session', createPhotoCheck({ token: async () => null, fetch: respond(200, { verdict: 'approved', key: goodKey }) as unknown as typeof fetch })],
      ['a token that throws', createPhotoCheck({ token: () => Promise.reject(new Error('signed out')), fetch: respond(200, {}) as unknown as typeof fetch })],
      ['offline', createPhotoCheck({ token: async () => 't', fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch })],
      ['429', createPhotoCheck({ token: async () => 't', fetch: respond(429, { error: 'limit' }) as unknown as typeof fetch })],
      ['503', createPhotoCheck({ token: async () => 't', fetch: respond(503, { error: 'unavailable' }) as unknown as typeof fetch })],
      ['404 (dev: no function)', createPhotoCheck({ token: async () => 't', fetch: respond(404, {}) as unknown as typeof fetch })],
      ['not JSON', createPhotoCheck({ token: async () => 't', fetch: (async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch })],
      ['a key of another type', createPhotoCheck({ token: async () => 't', fetch: respond(200, { verdict: 'approved', key: goodKey.replace('.png', '.webp') }) as unknown as typeof fetch })],
      ['a URL for a key', createPhotoCheck({ token: async () => 't', fetch: respond(200, { verdict: 'approved', key: `https://pub-x.r2.dev/${goodKey}` }) as unknown as typeof fetch })],
    ];
    for (const [what, check] of cases) expect((await check(PICTURE)).verdict, what).toBe('unavailable');
    expect((await createPhotoCheck({ token: async () => 't', fetch: respond(200, {}) as unknown as typeof fetch })({ type: 'image/png', data: 'not a data url' })).verdict).toBe('unavailable');
  });

  it.runIf(hasSubtle)('a key whose hash is not of these bytes is "unavailable"', async () => {
    const check = createPhotoCheck({ token: async () => 't', fetch: respond(200, { verdict: 'approved', key: `photos/${USER}/${'b'.repeat(64)}.png` }) as unknown as typeof fetch });
    expect((await check(PICTURE)).verdict).toBe('unavailable');
  });

  it('decodes a base64 data URL to its bytes', () => {
    expect(dataUrlBytes(PICTURE.data)).toEqual(BYTES);
    expect(dataUrlBytes('data:image/png,plain')).toBeNull();
    expect(dataUrlBytes('data:image/png;base64,***')).toBeNull();
  });

  it('the app’s check: none without Supabase; in a dev build the e2e’s stand-in token makes one', async () => {
    expect(appPhotoCheck()).toBeNull();
    window.__sapPhotoCheckToken = 'e2e-token';
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ verdict: 'refused' }), { status: 200 }));
    const check = appPhotoCheck();
    expect(check).not.toBeNull();
    expect(await check?.(PICTURE)).toEqual({ verdict: 'refused' });
    expect((fetch.mock.calls[0]?.[1]?.headers as Record<string, string>).authorization).toBe('Bearer e2e-token');
    fetch.mockRestore();
  });
});

describe('Delete my data’s call to DELETE /api/photos (step 37)', () => {
  it('sends the token and says whether it worked; never rejects', async () => {
    const ok = respond(200, { deleted: 2 });
    expect(await deleteServerPhotos('access-token', ok as unknown as typeof fetch)).toBe(true);
    const [url, init] = ok.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(PHOTOS_PATH);
    expect(init.method).toBe('DELETE');
    expect(init.headers).toEqual({ authorization: 'Bearer access-token' });
    expect(await deleteServerPhotos('t', respond(503, {}) as unknown as typeof fetch)).toBe(false);
    expect(await deleteServerPhotos('t', (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch)).toBe(false);
  });
});
