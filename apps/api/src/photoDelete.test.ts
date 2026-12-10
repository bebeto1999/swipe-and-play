import { describe, expect, it } from 'vitest';
import { handlePhotoDelete, handlePhotoDeleteOne } from './photoDelete';
import { OTHER, USER, envWith, fakeBucket, fakeSupabase } from './testing';

const request = (token: string | null = `token-${USER}`, method = 'DELETE') =>
  new Request('https://swipeandplay.pages.dev/api/photos', { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('DELETE /api/photos (step 37): the caller’s checked pictures leave the bucket', () => {
  it('deletes every object under photos/<caller>/ and nothing else, page by page, whatever the band', async () => {
    const bucket = fakeBucket();
    for (let i = 0; i < 1500; i += 1) bucket.objects.set(`photos/${USER}/${String(i).padStart(64, '0')}.webp`, { bytes: new Uint8Array(), options: {} });
    bucket.objects.set(`photos/${OTHER}/${'1'.repeat(64)}.png`, { bytes: new Uint8Array(), options: {} });
    bucket.objects.set('library/runner/runner/neon.12345678.svg', { bytes: new Uint8Array(), options: {} });
    const supabase = fakeSupabase([{ id: USER, band: null, deleted: true }]);
    const response = await handlePhotoDelete(request(), envWith({ MEDIA: bucket }), { fetch: supabase.fetch });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 1500 });
    expect([...bucket.objects.keys()].sort()).toEqual(['library/runner/runner/neon.12345678.svg', `photos/${OTHER}/${'1'.repeat(64)}.png`]);
  });

  it('v1.2 step 1: also deletes the posters and clips of the caller’s own creator games (my_games), never another creator’s', async () => {
    const bucket = fakeBucket();
    const put = (key: string) => bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
    put('creator/c-mine000001/poster.0123abcd.webp');
    put('creator/c-mine000001/preview.89abcdef.mp4');
    put('creator/c-theirs0001/poster.0123abcd.webp');
    const supabase = fakeSupabase([{ id: USER, band: 'adult' }], { published: { 'c-mine000001': { owner: USER }, 'c-theirs0001': { owner: OTHER } } });
    const response = await handlePhotoDelete(request(), envWith({ MEDIA: bucket }), { fetch: supabase.fetch });
    expect(await response.json()).toEqual({ deleted: 2 });
    expect([...bucket.objects.keys()]).toEqual(['creator/c-theirs0001/poster.0123abcd.webp']);
  });

  it('wants DELETE, a live session and its bindings', async () => {
    const supabase = fakeSupabase([{ id: USER }]);
    expect((await handlePhotoDelete(request(`token-${USER}`, 'POST'), envWith(), { fetch: supabase.fetch })).status).toBe(405);
    expect((await handlePhotoDelete(request(null), envWith(), { fetch: supabase.fetch })).status).toBe(401);
    expect((await handlePhotoDelete(request('token-nobody'), envWith(), { fetch: supabase.fetch })).status).toBe(401);
    expect((await handlePhotoDelete(request(), envWith({ MEDIA: undefined }), { fetch: supabase.fetch })).status).toBe(503);
    expect((await handlePhotoDelete(request(), envWith(), { fetch: fakeSupabase([], { down: true }).fetch })).status).toBe(503);
  });
});

describe('DELETE /api/photos/<name> (2026-12-09): one picture of the caller’s, when nothing uses it', () => {
  const name = `${'a'.repeat(64)}.webp`;
  const mine = `photos/${USER}/${name}`;
  const one = (file = name, token: string | null = `token-${USER}`, method = 'DELETE') =>
    new Request(`https://play.sholagames.com/api/photos/${file}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
  // The fake database, and photo_in_use: in use while `inUse` holds the key (the profile photo or a game's picture).
  const database = (inUse: Set<string>, answer?: (key: string) => Response) => {
    const supabase = fakeSupabase([{ id: USER, band: 'adult' }, { id: OTHER, band: 'adult' }]);
    const asked: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === '/rest/v1/rpc/photo_in_use') {
        const key = String((JSON.parse(String(init?.body)) as { p_key?: unknown }).p_key);
        asked.push(key);
        if (answer) return answer(key);
        return new Response(JSON.stringify(inUse.has(key)), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return supabase.fetch(input, init);
    }) as typeof fetch;
    return { fetch: fetchImpl, asked };
  };
  const stocked = () => {
    const bucket = fakeBucket();
    for (const key of [mine, `photos/${USER}/${'b'.repeat(64)}.png`, `photos/${OTHER}/${name}`]) bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
    return bucket;
  };

  it('deletes photos/<caller>/<name> alone once photo_in_use says no; another player’s same name stays', async () => {
    const bucket = stocked();
    const db = database(new Set());
    const response = await handlePhotoDeleteOne(one(), envWith({ MEDIA: bucket }), { fetch: db.fetch }, name);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 1 });
    expect(db.asked).toEqual([mine]);
    expect([...bucket.objects.keys()].sort()).toEqual([`photos/${OTHER}/${name}`, `photos/${USER}/${'b'.repeat(64)}.png`].sort());
    // Gone already: nothing to delete, still fine.
    expect(await (await handlePhotoDeleteOne(one(), envWith({ MEDIA: bucket }), { fetch: db.fetch }, name)).json()).toEqual({ deleted: 0 });
  });

  it('keeps a picture in use (the profile photo, a game’s picture): 409', async () => {
    const bucket = stocked();
    const response = await handlePhotoDeleteOne(one(), envWith({ MEDIA: bucket }), { fetch: database(new Set([mine])).fetch }, name);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'in-use' });
    expect(bucket.objects.has(mine)).toBe(true);
  });

  it('never a name that is not a picture’s (no path, no other folder): 400 before the database is asked', async () => {
    const bucket = stocked();
    const db = database(new Set());
    for (const bad of ['', 'x.webp', `${'a'.repeat(64)}.jpg`, `../${OTHER}/${name}`, `${OTHER}/${name}`, `${'A'.repeat(64)}.webp`]) {
      expect((await handlePhotoDeleteOne(one('x'), envWith({ MEDIA: bucket }), { fetch: db.fetch }, bad)).status, bad).toBe(400);
    }
    expect(db.asked).toEqual([]);
    expect(bucket.objects.size).toBe(3);
  });

  it('keeps the picture when the database cannot say (an older one without photo_in_use, or down): 503', async () => {
    const bucket = stocked();
    const missing = database(new Set(), () => new Response(JSON.stringify({ code: 'PGRST202', message: 'not found' }), { status: 404 }));
    expect((await handlePhotoDeleteOne(one(), envWith({ MEDIA: bucket }), { fetch: missing.fetch }, name)).status).toBe(503);
    const odd = database(new Set(), () => new Response('null', { status: 200 }));
    expect((await handlePhotoDeleteOne(one(), envWith({ MEDIA: bucket }), { fetch: odd.fetch }, name)).status).toBe(409);
    expect(bucket.objects.has(mine)).toBe(true);
  });

  it('wants DELETE, a live session and its bindings', async () => {
    const db = database(new Set());
    expect((await handlePhotoDeleteOne(one(name, `token-${USER}`, 'POST'), envWith(), { fetch: db.fetch }, name)).status).toBe(405);
    expect((await handlePhotoDeleteOne(one(name, null), envWith(), { fetch: db.fetch }, name)).status).toBe(401);
    expect((await handlePhotoDeleteOne(one(name, 'token-nobody'), envWith(), { fetch: db.fetch }, name)).status).toBe(401);
    expect((await handlePhotoDeleteOne(one(), envWith({ MEDIA: undefined }), { fetch: db.fetch }, name)).status).toBe(503);
    expect((await handlePhotoDeleteOne(one(), envWith(), { fetch: fakeSupabase([], { down: true }).fetch }, name)).status).toBe(503);
  });
});
