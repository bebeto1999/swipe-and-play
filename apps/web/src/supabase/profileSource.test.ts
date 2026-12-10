import { describe, expect, it, vi } from 'vitest';
import { PROFILE_TEXT_PATH } from '@sap/shared';
import { parseMyProfile } from '../profile/profileData';
import { fakeSupabase } from '../test/supabase';
import { PHOTO_CHECK_PATH, photoDeletePath } from './photosApi';
import { createSupabaseProfile, readPhotoAnswer, readTextAnswer } from './profileSource';

// The Instagram-style profile (2026-12-09): the profile's calls on the fake client and fake functions (the SQL is tested in
// supabase/tests/profiles_social.sql, the profile function in apps/api). No picture leaves this test.

const USER = { id: 'acct-1', anonymous: false };
const ready = async () => ({ id: USER.id, guest: 'guest-1', anonymous: false });
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const KEY = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'d'.repeat(64)}.webp`;
const ROW = {
  handle: 'mia_plays',
  avatar: 'star-pink',
  adult: true,
  photo: KEY,
  display_name: 'Mia',
  bio: 'I make tiny games.',
  verified: true,
  games: [{ id: 'u-0000000000aa', title: 'Mia Run' }, { id: 3 }],
  games_count: 1,
  follower_count: 12,
  following_count: 0,
  page: true,
  trophies: { handle: 'mia_plays', crowns: 1, bests: 2, podiums: 0, streak: 3 },
};

describe('my_profile as the app reads it', () => {
  it('an adult’s page reads whole; a game that does not read is left out', () => {
    expect(parseMyProfile(ROW)).toEqual({
      handle: 'mia_plays',
      avatar: 'star-pink',
      adult: true,
      photo: KEY,
      displayName: 'Mia',
      bio: 'I make tiny games.',
      verified: true,
      games: [{ id: 'u-0000000000aa', title: 'Mia Run' }],
      gamesCount: 1,
      followerCount: 12,
      followingCount: 0,
      page: true,
      trophies: expect.objectContaining({ crowns: 1, bests: 2, podiums: 0, streak: 3 }),
    });
  });

  it('under 16 a photo, a name and the counts are never read, whatever is sent; a bad bio or key reads as none', () => {
    const teen = parseMyProfile({ ...ROW, adult: false });
    expect(teen).toMatchObject({ adult: false, photo: null, displayName: null, followerCount: null, followingCount: null, bio: 'I make tiny games.' });
    expect(parseMyProfile({ ...ROW, photo: 'photos/elsewhere.webp', bio: 'see www.example.com', display_name: '  Mia ' })).toMatchObject({ photo: null, bio: null, displayName: null });
    expect(parseMyProfile(null)).toBeNull();
    expect(parseMyProfile([])).toBeNull();
  });
});

describe('the profile source on Supabase and the web origin’s functions', () => {
  it('mine through my_profile; an older server (no such function) reads as none', async () => {
    const fake = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'my_profile' ? { data: ROW } : undefined) });
    expect(await createSupabaseProfile({ client: async () => fake.client, ready }).mine()).toMatchObject({ handle: 'mia_plays', displayName: 'Mia' });
    const old = fakeSupabase({ session: USER, rpc: () => ({ error: { message: 'Could not find the function public.my_profile', code: 'PGRST202' }, status: 404 }) });
    expect(await createSupabaseProfile({ client: async () => old.client, ready }).mine()).toBeNull();
  });

  it('saveText posts the name and bio with the session’s token; the answers read in the app’s words', async () => {
    const fake = fakeSupabase({ session: USER });
    const fetch = vi.fn(async () => answer(200, { verdict: 'saved', name: 'Mia', bio: 'Hi' }));
    const profile = createSupabaseProfile({ client: async () => fake.client, ready, fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await profile.saveText('Mia', 'Hi')).toEqual({ ok: true, name: 'Mia', bio: 'Hi' });
    const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(PROFILE_TEXT_PATH);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer token-acct-1');
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Mia', bio: 'Hi' });
    expect(await readTextAnswer(answer(200, { verdict: 'refused', field: 'name', message: 'That name belongs to a game.' }))).toEqual({ ok: false, problem: 'refused', field: 'name', message: 'That name belongs to a game.' });
    expect(await readTextAnswer(answer(429, { error: 'limit' }))).toEqual({ ok: false, problem: 'limit' });
    expect(await readTextAnswer(answer(503, { error: 'unavailable' }))).toEqual({ ok: false, problem: 'unavailable' });
    const offline = createSupabaseProfile({ client: async () => fake.client, ready, fetch: (async () => Promise.reject(new TypeError('offline'))) as unknown as typeof globalThis.fetch });
    expect(await offline.saveText(null, 'Hi')).toEqual({ ok: false, problem: 'offline' });
  });

  it('setPhoto: the picture to the check, then set_profile_photo with the key; a refusal stops before the RPC', async () => {
    const fake = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'set_profile_photo' ? { data: { photo: KEY } } : undefined) });
    const fetch = vi.fn(async () => answer(200, { verdict: 'approved', key: KEY, drawing: false }));
    const profile = createSupabaseProfile({ client: async () => fake.client, ready, fetch: fetch as unknown as typeof globalThis.fetch });
    const picture = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' });
    expect(await profile.setPhoto(picture)).toEqual({ ok: true, key: KEY });
    const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(PHOTO_CHECK_PATH);
    expect((init.headers as Record<string, string>)['content-type']).toBe('image/webp');
    expect(fake.calls.filter((c) => c.op === 'rpc').map((c) => [c.table, c.args])).toEqual([['set_profile_photo', { p_key: KEY }]]);
    const refused = fakeSupabase({ session: USER });
    const no = createSupabaseProfile({ client: async () => refused.client, ready, fetch: (async () => answer(200, { verdict: 'refused' })) as unknown as typeof globalThis.fetch });
    expect(await no.setPhoto(picture)).toEqual({ ok: false, problem: 'refused' });
    expect(refused.calls.some((c) => c.op === 'rpc')).toBe(false);
    expect(await readPhotoAnswer(answer(429, { error: 'limit' }))).toEqual({ ok: false, problem: 'limit' });
    expect(await readPhotoAnswer(answer(200, { verdict: 'approved', key: 'photos/../../x.webp' }))).toEqual({ ok: false, problem: 'unavailable' });
  });

  it('clearPhoto through clear_profile_photo; a refusal is false', async () => {
    const fake = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'clear_profile_photo' ? { data: null } : undefined) });
    const fetch = vi.fn(async () => answer(200, { deleted: 1 }));
    expect(await createSupabaseProfile({ client: async () => fake.client, ready, fetch: fetch as unknown as typeof globalThis.fetch }).clearPhoto()).toBe(true);
    // No photo was there (an older server's answer): nothing to delete.
    expect(fetch).not.toHaveBeenCalled();
    const refused = fakeSupabase({ session: USER, rpc: () => ({ error: { message: 'not allowed', code: '42501' }, status: 403 }) });
    expect(await createSupabaseProfile({ client: async () => refused.client, ready, fetch: fetch as unknown as typeof globalThis.fetch }).clearPhoto()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a removed or replaced photo leaves the bucket: DELETE /api/photos/<name> with the key the RPC answered as was, never the new one', async () => {
    const OLD = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'e'.repeat(64)}.png`;
    expect(photoDeletePath(OLD)).toBe(`/api/photos/${'e'.repeat(64)}.png`);
    expect(photoDeletePath('photos/../x.webp')).toBeNull();
    // Removed: the old key goes.
    const cleared = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'clear_profile_photo' ? { data: { photo: null, was: OLD } } : undefined) });
    const fetch = vi.fn(async (_path: string, _init?: RequestInit) => answer(200, { deleted: 1 }));
    expect(await createSupabaseProfile({ client: async () => cleared.client, ready, fetch: fetch as unknown as typeof globalThis.fetch }).clearPhoto()).toBe(true);
    expect(fetch.mock.calls.map(([path, init]) => [path, init?.method, (init?.headers as Record<string, string>).authorization])).toEqual([[`/api/photos/${'e'.repeat(64)}.png`, 'DELETE', `Bearer token-${USER.id}`]]);
    // Replaced: the check, then the old key's delete; a picture set again over itself is kept.
    for (const [was, deletes] of [[OLD, [`/api/photos/${'e'.repeat(64)}.png`]], [KEY, []], [null, []]] as const) {
      const fake = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'set_profile_photo' ? { data: { photo: KEY, was } } : undefined) });
      const calls = vi.fn(async (path: string, _init?: RequestInit) => (path === PHOTO_CHECK_PATH ? answer(200, { verdict: 'approved', key: KEY, drawing: false }) : answer(200, { deleted: 1 })));
      const profile = createSupabaseProfile({ client: async () => fake.client, ready, fetch: calls as unknown as typeof globalThis.fetch });
      expect(await profile.setPhoto(new Blob([new Uint8Array([1])], { type: 'image/webp' }))).toEqual({ ok: true, key: KEY });
      expect(calls.mock.calls.map(([path]) => path).slice(1)).toEqual(deletes);
    }
    // A delete that fails changes nothing for the player.
    const failing = fakeSupabase({ session: USER, rpc: (fn) => (fn === 'clear_profile_photo' ? { data: { photo: null, was: OLD } } : undefined) });
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await createSupabaseProfile({ client: async () => failing.client, ready, fetch: down as unknown as typeof globalThis.fetch }).clearPhoto()).toBe(true);
  });
});
