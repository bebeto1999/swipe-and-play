import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMMENT_MAX } from '@sap/shared';
import { COMMENT_CHECK_MS, handleComments, WORDS_MODEL } from './comments';
import { COMMENT_MODEL } from './commentFilter';
import { OTHER, SECRET, USER, cleanCommentAnswer, commentRequest, envWith, fakeAi, fakeSupabase, type FakeUser } from './testing';
import { SUPABASE_WAIT_MS } from './supabase';

const ADULT: FakeUser = { id: USER, band: 'adult', handle: 'sam_plays' };
const GAME = 'neon-metronome';

function setup(users: FakeUser[] = [ADULT], options: Parameters<typeof fakeSupabase>[1] = {}, answer: unknown = cleanCommentAnswer()) {
  const supabase = fakeSupabase(users, options);
  const ai = fakeAi(answer);
  const lines: string[] = [];
  const env = envWith({ AI: ai });
  const post = (fields: unknown, init: Parameters<typeof commentRequest>[1] = {}) => handleComments(commentRequest(fields, init), env, { fetch: supabase.fetch, log: (line) => lines.push(line) });
  const remove = (id: string, token = `token-${USER}`) =>
    handleComments(new Request(`https://swipeandplay.pages.dev/api/comments/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } }), env, { fetch: supabase.fetch, log: (line) => lines.push(line) }, id);
  return { supabase, ai, lines, env, post, remove };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });

describe('POST /api/comments (v1.1 step 6)', () => {
  it('posts a clean comment from an adult account: opened, filtered, stored and shown', async () => {
    const { supabase, ai, post, lines } = setup();
    const answer = await read(await post({ game: GAME, body: '  Love   this\ngame! ' }));
    expect(answer).toEqual({ status: 200, body: { verdict: 'posted', comment: { id: 1, body: 'Love this game!', at: '2026-11-23T10:00:00+00:00' } } });
    expect(supabase.comments[0]).toMatchObject({ user: USER, game: GAME, body: 'Love this game!', status: 'visible', verdict: 'passed', model: COMMENT_MODEL });
    // Only the comment reaches the model (no player, no handle, no game).
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(ai.run.mock.calls[0])).not.toMatch(new RegExp(`${USER}|sam_plays|${GAME}`));
    // Every Supabase call carries the player's own token; the secret goes to the RPCs only.
    for (const call of supabase.calls) expect(call.authorization).toBe(`Bearer token-${USER}`);
    expect(supabase.calls.filter((c) => (c.body as { p_secret?: string } | undefined)?.p_secret === SECRET).map((c) => c.path)).toEqual(['/rest/v1/rpc/open_comment', '/rest/v1/rpc/close_comment']);
    // The log line has numbers only.
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/Love|sam_plays|neon/);
  });

  it('refuses without a session, a forged one, an anonymous session, a teen, no band and a deleted account, before any filter', async () => {
    const users: FakeUser[] = [
      { id: USER, band: 'adult', handle: 'sam_plays', anonymous: true },
      { id: OTHER, band: 'teen', handle: 'tia_t' },
      { id: '11111111-2222-4333-8444-555555555555', band: null, handle: 'nob' },
      { id: '66666666-7777-4888-8999-000000000000', band: 'adult', handle: 'gone', deleted: true },
    ];
    const { post, ai, supabase } = setup(users);
    expect((await read(await post({ game: GAME, body: 'hi' }, { token: null }))).status).toBe(401);
    expect((await read(await post({ game: GAME, body: 'hi' }, { token: 'forged' }))).status).toBe(401);
    for (const user of users) {
      expect(await read(await post({ game: GAME, body: 'hi' }, { token: `token-${user.id}` }))).toEqual({ status: 403, body: { error: 'not-allowed' } });
    }
    expect(ai.run).not.toHaveBeenCalled();
    expect(supabase.comments).toHaveLength(0);
  });

  it('checks the fields: JSON, a game id, a body of 1 to 300 characters', async () => {
    const { post, supabase } = setup();
    for (const fields of [null, { game: GAME }, { body: 'hi' }, { game: 'no spaces allowed', body: 'hi' }, { game: GAME, body: '   ' }, { game: GAME, body: 'a'.repeat(COMMENT_MAX + 1) }, { game: GAME, body: 7 }]) {
      expect((await read(await post(fields))).status, JSON.stringify(fields)).toBe(422);
    }
    expect((await read(await post(null, { raw: '{not json' }))).status).toBe(422);
    expect((await read(await post(null, { raw: JSON.stringify({ game: GAME, body: 'x'.repeat(5000) }) }))).status).toBe(413);
    expect(supabase.comments).toHaveLength(0);
  });

  it('says handle when the account has none, game when comments are off there, limit at the daily limit', async () => {
    expect(await read(await setup([{ id: USER, band: 'adult', handle: null }]).post({ game: GAME, body: 'hi' }))).toEqual({ status: 403, body: { error: 'handle' } });
    expect(await read(await setup([ADULT], { games: { [GAME]: { open: false } } }).post({ game: GAME, body: 'hi' }))).toEqual({ status: 404, body: { error: 'game' } });
    const limited = setup([ADULT], { commentLimit: 1 });
    expect((await read(await limited.post({ game: GAME, body: 'one' }))).status).toBe(200);
    expect(await read(await limited.post({ game: GAME, body: 'two' }))).toEqual({ status: 429, body: { error: 'limit' } });
    expect(limited.ai.run).toHaveBeenCalledTimes(1);
  });

  it('refuses what the word list or the patterns catch without a model call, and never stores the body', async () => {
    const { post, ai, supabase } = setup();
    for (const body of ['what the fuck', 'add me on snapchat', 'see www.example.net', 'call 555 123 4567']) {
      expect(await read(await post({ game: GAME, body }))).toEqual({ status: 200, body: { verdict: 'refused' } });
    }
    expect(ai.run).not.toHaveBeenCalled();
    expect(supabase.comments.map((c) => [c.verdict, c.body, c.model])).toEqual(Array(4).fill(['refused', null, WORDS_MODEL]));
    expect(supabase.comments.map((c) => c.flags)).toEqual([['word'], ['handle'], ['link'], ['phone']]);
  });

  it('refuses what the model flags, with the categories kept for the owner and never said to the player', async () => {
    const { post, supabase } = setup([ADULT], {}, cleanCommentAnswer({ insult: { type: 'noul', noul: 0.91 } }));
    const answer = await read(await post({ game: GAME, body: 'you play like a potato' }));
    expect(answer).toEqual({ status: 200, body: { verdict: 'refused' } });
    expect(supabase.comments[0]).toMatchObject({ verdict: 'refused', body: null, flags: ['insult'], status: 'hidden' });
  });

  it('fails closed: a malformed answer is refused, a model that cannot answer posts nothing (503)', async () => {
    const malformed = setup([ADULT], {}, { answers: { insult: { type: 'noul', noul: 0.01 } } });
    expect(await read(await malformed.post({ game: GAME, body: 'Nice' }))).toEqual({ status: 200, body: { verdict: 'refused' } });
    expect(malformed.supabase.comments[0]).toMatchObject({ verdict: 'refused', flags: ['uncertain'], body: null });
    const down = setup([ADULT], {}, new Error('AI down'));
    expect(await read(await down.post({ game: GAME, body: 'Nice' }))).toEqual({ status: 503, body: { error: 'unavailable' } });
    expect(down.supabase.comments[0]).toMatchObject({ verdict: 'error', body: null, status: 'hidden' });
  });

  it('2026-12-09: a reply takes the same path, limit and filter; a reply to a reply answers its comment', async () => {
    const mia: FakeUser = { id: OTHER, band: 'adult', handle: 'mia_plays' };
    const { post, ai, supabase } = setup([ADULT, mia], { commentLimit: 3 });
    await post({ game: GAME, body: 'First!' }, { token: `token-${OTHER}` });
    const reply = await read(await post({ game: GAME, body: 'So true', parent: 1 }));
    expect(reply).toEqual({ status: 200, body: { verdict: 'posted', comment: { id: 2, body: 'So true', at: '2026-11-23T10:00:00+00:00', parent: 1 } } });
    // A reply to the reply: attached to the comment; Mia is in the thread, so her "@handle " is no @name to refuse.
    const again = await read(await post({ game: GAME, body: '@sam_plays thanks!', parent: 2 }, { token: `token-${OTHER}` }));
    expect(again).toEqual({ status: 200, body: { verdict: 'posted', comment: { id: 3, body: '@sam_plays thanks!', at: '2026-11-23T10:00:00+00:00', parent: 1 } } });
    expect(supabase.comments.map((c) => [c.id, c.parent])).toEqual([[1, null], [2, 1], [3, 1]]);
    // Only the words after the mention reach the model (no handle).
    expect(ai.run).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(ai.run.mock.calls[2])).not.toMatch(/sam_plays/);
    expect(JSON.stringify(ai.run.mock.calls[2])).toMatch(/thanks!/);
    // The open call carries p_parent only for a reply (a comment's call is the one a database without replies answers).
    const opens = supabase.calls.filter((c) => c.path === '/rest/v1/rpc/open_comment').map((c) => (c.body as { p_parent?: unknown }).p_parent);
    expect(opens).toEqual([undefined, 1, 2]);
    // The limit counts replies too.
    expect(await read(await post({ game: GAME, body: 'More', parent: 1 }, { token: `token-${OTHER}` }))).toEqual({ status: 200, body: { verdict: 'posted', comment: { id: 4, body: 'More', at: '2026-11-23T10:00:00+00:00', parent: 1 } } });
    expect(await read(await post({ game: GAME, body: 'Too many', parent: 1 }, { token: `token-${OTHER}` }))).toEqual({ status: 429, body: { error: 'limit' } });
  });

  it('2026-12-09: a handle outside the thread, or on a comment, is an @name the filter refuses; a reply to nothing says parent', async () => {
    const { post, ai, supabase } = setup();
    await post({ game: GAME, body: 'First!' });
    expect(await read(await post({ game: GAME, body: '@ghost_x find me', parent: 1 }))).toEqual({ status: 200, body: { verdict: 'refused' } });
    expect(await read(await post({ game: GAME, body: '@sam_plays hi' }))).toEqual({ status: 200, body: { verdict: 'refused' } });
    expect(supabase.comments.slice(1).map((c) => c.flags)).toEqual([['handle'], ['handle']]);
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(await read(await post({ game: GAME, body: 'Hello?', parent: 99 }))).toEqual({ status: 404, body: { error: 'parent' } });
    for (const parent of [0, -3, 1.5, '1', {}]) expect((await read(await post({ game: GAME, body: 'Hi', parent }))).status, JSON.stringify(parent)).toBe(422);
  });

  it('2026-12-28: a check that takes too long never posts the comment later, after the app has said it could not be posted', async () => {
    vi.useFakeTimers();
    const { post, ai, supabase } = setup();
    let clean: (answer: unknown) => void = () => undefined;
    ai.run.mockImplementation(() => new Promise((resolve) => (clean = resolve)));
    let answer: { status: number; body: unknown } | undefined;
    void post({ game: GAME, body: 'Nice one' }).then(read).then((said) => (answer = said));
    await vi.advanceTimersByTimeAsync(COMMENT_CHECK_MS - 100);
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(answer).toEqual({ status: 503, body: { error: 'unavailable' } });
    // The model's clean answer comes in the end: nothing is posted.
    clean(cleanCommentAnswer());
    await vi.advanceTimersByTimeAsync(1000);
    expect(supabase.calls.filter((c) => c.path === '/rest/v1/rpc/close_comment').map((c) => (c.body as { p_verdict: string }).p_verdict)).toEqual(['error']);
  });

  it('2026-12-28: gives up on a Supabase that does not answer (503)', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const waiting = handleComments(commentRequest({ game: GAME, body: 'Nice' }), envWith(), { fetch: (_input, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timed out')))) });
    await vi.waitFor(() => expect(timeout).toHaveBeenCalledWith(SUPABASE_WAIT_MS));
    limit.abort();
    expect(await read(await waiting)).toEqual({ status: 503, body: { error: 'unavailable' } });
  });

  it('answers 503 when Supabase is out of reach or the function is not configured, and 405 to another method', async () => {
    const { post } = setup([ADULT], { down: true });
    expect((await read(await post({ game: GAME, body: 'Nice' }))).status).toBe(503);
    const bare = await handleComments(commentRequest({ game: GAME, body: 'Nice' }), envWith({ PHOTO_CHECK_SECRET: undefined }), {});
    expect(await read(bare)).toEqual({ status: 503, body: { error: 'not-configured' } });
    const get = await handleComments(commentRequest(null, { method: 'GET' }), envWith(), {});
    expect(get.status).toBe(405);
  });
});

describe('DELETE /api/comments/:id (v1.1 step 6)', () => {
  it('the author and the game’s creator delete; anyone else gets 404', async () => {
    const creator = '77777777-8888-4999-8aaa-bbbbbbbbbbbb';
    const reader = '12121212-3434-4565-8787-909090909090';
    const users: FakeUser[] = [ADULT, { id: creator, band: 'adult', handle: 'cleo' }, { id: reader, band: 'adult', handle: 'ben' }];
    const { post, remove, supabase } = setup(users, { games: { [GAME]: { open: true, creator } } });
    await post({ game: GAME, body: 'one' });
    await post({ game: GAME, body: 'two' });
    expect(await read(await remove('1', `token-${reader}`))).toEqual({ status: 404, body: { error: 'not-found' } });
    expect(await read(await remove('1', `token-${creator}`))).toEqual({ status: 200, body: { deleted: 1 } });
    expect(await read(await remove('2'))).toEqual({ status: 200, body: { deleted: 2 } });
    expect(supabase.comments.map((c) => c.deletedBy)).toEqual(['creator', 'author']);
    expect(await read(await remove('2'))).toEqual({ status: 404, body: { error: 'not-found' } });
    expect((await read(await remove('abc'))).status).toBe(404);
    expect((await read(await remove('1', 'forged'))).status).toBe(401);
  });
});
