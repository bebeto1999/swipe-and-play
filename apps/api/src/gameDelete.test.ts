import { describe, expect, it } from 'vitest';
import { filesToDelete, handleGameDelete } from './gameDelete';
import { OTHER, USER, envWith, fakeBucket, fakeSupabase } from './testing';

const GAME = 'u-0123456789ab';
const UPDATE = 'u-fedcba987654';
const MOMENT = '1b2c3d4e-5f60-4718-9a0b-1c2d3e4f5a6b';
const SHA = 'c'.repeat(64);

const request = (game = GAME, token: string | null = `token-${USER}`, method = 'DELETE') =>
  new Request(`https://play.sholagames.com/api/games/${game}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

/** The fake database, and delete_my_game: answers `answer` for the caller's own game, P0002 for anything else. */
function database(answer: (game: string) => Response = (game) => (game === GAME ? ok(GAME) : refused('P0002'))) {
  const supabase = fakeSupabase([{ id: USER, band: 'adult' }, { id: OTHER, band: 'adult' }]);
  const asked: Array<{ game: unknown; authorization: string | null }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.pathname === '/rest/v1/rpc/delete_my_game') {
      const game = (JSON.parse(String(init?.body)) as { p_game?: unknown }).p_game;
      asked.push({ game, authorization: new Headers(init?.headers).get('authorization') });
      return answer(String(game));
    }
    return supabase.fetch(input, init);
  }) as typeof fetch;
  return { fetch: fetchImpl, asked };
}

const ok = (game: string, media: string[] = []) =>
  new Response(JSON.stringify({ game, deleted: true, builds: [game, UPDATE], media }), { status: 200, headers: { 'content-type': 'application/json' } });
const refused = (code: string) => new Response(JSON.stringify({ code, message: 'no' }), { status: 400, headers: { 'content-type': 'application/json' } });

function stocked() {
  const bucket = fakeBucket();
  const put = (key: string) => bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
  for (const key of [
    `games/${GAME}/index.html`,
    `games/${GAME}/main.js`,
    `games/${UPDATE}/index.html`,
    `creator/${GAME}/preview.0123abcd.mp4`,
    `creator/${GAME}/poster.0123abcd.webp`,
    `moments/${OTHER}/${MOMENT}.0123abcd.mp4`,
    `moments/${OTHER}/${MOMENT}.0123abcd.webp`,
    `reviews/${USER}/${SHA}.zip`,
    // Not this game's: they stay.
    'games/u-aaaaaaaaaaaa/index.html',
    'creator/u-aaaaaaaaaaaa/poster.0123abcd.webp',
    `reviews/${OTHER}/${SHA}.zip`,
    `photos/${USER}/${'d'.repeat(64)}.webp`,
  ]) put(key);
  return bucket;
}

describe('DELETE /api/games/<id> (2026-12-16): a creator deletes one of their own games and its files', () => {
  it('runs delete_my_game with the caller’s own token, then deletes the game’s builds, its preview and the media it named', async () => {
    const bucket = stocked();
    const db = database((game) => ok(game, [`moments/${OTHER}/${MOMENT}.0123abcd.mp4`, `moments/${OTHER}/${MOMENT}.0123abcd.webp`, `reviews/${USER}/${SHA}.zip`]));
    const response = await handleGameDelete(request(), envWith({ MEDIA: bucket }), { fetch: db.fetch }, GAME);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, files: 8 });
    expect(db.asked).toEqual([{ game: GAME, authorization: `Bearer token-${USER}` }]);
    expect([...bucket.objects.keys()].sort()).toEqual(
      ['games/u-aaaaaaaaaaaa/index.html', 'creator/u-aaaaaaaaaaaa/poster.0123abcd.webp', `reviews/${OTHER}/${SHA}.zip`, `photos/${USER}/${'d'.repeat(64)}.webp`].sort(),
    );
  });

  it('never deletes a key the answer names outside a moment’s files or the caller’s own zips', () => {
    const answer = {
      builds: [UPDATE, '../etc', 'u-AAAAAAAAAAAA', 7],
      media: [
        `moments/${OTHER}/${MOMENT}.0123abcd.mp4`,
        `reviews/${OTHER}/${SHA}.zip`,
        `reviews/${USER}/${SHA}.zip`,
        `photos/${USER}/${'d'.repeat(64)}.webp`,
        'games/u-aaaaaaaaaaaa/index.html',
        `moments/${OTHER}/../x.mp4`,
        '',
        null,
      ],
    };
    expect(filesToDelete(answer, GAME, USER)).toEqual({
      builds: [GAME, UPDATE],
      keys: [`moments/${OTHER}/${MOMENT}.0123abcd.mp4`, `reviews/${USER}/${SHA}.zip`],
    });
    // An answer that does not read: the game's own build and preview only.
    expect(filesToDelete(null, GAME, USER)).toEqual({ builds: [GAME], keys: [] });
  });

  it('somebody else’s game, or one that is not there: 404, nothing deleted', async () => {
    const bucket = stocked();
    const before = [...bucket.objects.keys()].sort();
    const db = database();
    const response = await handleGameDelete(request('u-aaaaaaaaaaaa'), envWith({ MEDIA: bucket }), { fetch: db.fetch }, 'u-aaaaaaaaaaaa');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not-found' });
    expect([...bucket.objects.keys()].sort()).toEqual(before);
  });

  it('an id that is not a Studio game’s is 404 before anything is asked', async () => {
    const db = database();
    for (const id of ['', 'sqlhd-catalog', 'u-0123', '..%2Fphotos', 'U-0123456789AB']) {
      expect((await handleGameDelete(request(id), envWith(), { fetch: db.fetch }, id)).status).toBe(404);
    }
    expect(db.asked).toEqual([]);
  });

  it('wants DELETE, a live session and its bindings; Supabase out of reach deletes nothing', async () => {
    const db = database();
    expect((await handleGameDelete(request(GAME, `token-${USER}`, 'POST'), envWith(), { fetch: db.fetch }, GAME)).status).toBe(405);
    expect((await handleGameDelete(request(GAME, null), envWith(), { fetch: db.fetch }, GAME)).status).toBe(401);
    expect((await handleGameDelete(request(GAME, 'token-nobody'), envWith(), { fetch: db.fetch }, GAME)).status).toBe(401);
    expect((await handleGameDelete(request(), envWith({ MEDIA: undefined }), { fetch: db.fetch }, GAME)).status).toBe(503);
    const bucket = stocked();
    const before = [...bucket.objects.keys()].sort();
    const down = await handleGameDelete(request(), envWith({ MEDIA: bucket }), { fetch: fakeSupabase([], { down: true }).fetch }, GAME);
    expect(down.status).toBe(503);
    expect([...bucket.objects.keys()].sort()).toEqual(before);
    // The database refuses the session itself.
    expect((await handleGameDelete(request(), envWith(), { fetch: database(() => refused('42501')).fetch }, GAME)).status).toBe(401);
    expect(db.asked).toEqual([]);
  });

  it('a bucket that fails after the rows went still answers deleted, with files null', async () => {
    const bucket = stocked();
    bucket.list = async () => {
      throw new Error('R2 down');
    };
    const response = await handleGameDelete(request(), envWith({ MEDIA: bucket }), { fetch: database().fetch }, GAME);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, files: null });
  });
});
