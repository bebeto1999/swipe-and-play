import { describe, expect, it } from 'vitest';
import { handlePhotoDelete } from './photoDelete';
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
