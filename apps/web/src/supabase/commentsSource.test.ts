import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../test/supabase';
import { COMMENTS_PATH, createSupabaseComments, readPostAnswer } from './commentsSource';

// v1.1 step 6: comments on the fake client and a fake function (the real ones are SQL-tested, unit-tested
// in apps/api and live-checked by npm run check:comments).

const USER = { id: 'acct-1', anonymous: false };
const ready = async () => ({ id: USER.id, guest: 'guest-1', anonymous: false });
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('the comments source on Supabase and the web origin’s function', () => {
  it('reads counts through comment_counts and a thread from the table (public columns, newest first)', async () => {
    const fake = fakeSupabase({
      session: USER,
      tables: { comments: [{ id: 1, game_id: 'a', author_handle: 'mia_plays', author_avatar: 'star-pink', body: 'hi', created_at: '2026-11-23T10:00:00Z' }] },
      rpc: (fn) => (fn === 'comment_counts' ? { data: [{ game: 'a', open: true, plays: 30, comments: 1, shares: 2 }] } : undefined),
    });
    const comments = createSupabaseComments({ client: async () => fake.client, ready });
    expect((await comments.counts(['a'])).get('a')).toEqual({ open: true, comments: 1, shares: 2 });
    expect(await comments.list('a')).toEqual([{ id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'hi', at: '2026-11-23T10:00:00Z' }]);
    const read = fake.calls.find((c) => c.table === 'comments' && c.op === 'select');
    expect(read?.filters).toEqual([{ kind: 'eq', column: 'game_id', value: 'a' }]);
  });

  it('posts through POST /api/comments with the session’s token and the normalized words', async () => {
    const fake = fakeSupabase({ session: USER });
    const fetchImpl = vi.fn(async () => answer(200, { verdict: 'posted', comment: { id: 7, body: 'Nice game', at: '2026-11-23T10:00:00Z' } }));
    const comments = createSupabaseComments({ client: async () => fake.client, ready, fetch: fetchImpl as unknown as typeof fetch });
    expect(await comments.post('a', '  Nice\n game ')).toEqual({ ok: true, id: 7, body: 'Nice game', at: '2026-11-23T10:00:00Z' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(COMMENTS_PATH);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer token-acct-1');
    expect(JSON.parse(String(init.body))).toEqual({ game: 'a', body: 'Nice game' });
  });

  it('reads the function’s answers in the app’s words (a refusal never says why)', async () => {
    expect(await readPostAnswer(answer(200, { verdict: 'refused' }))).toEqual({ ok: false, problem: 'refused' });
    expect(await readPostAnswer(answer(429, { error: 'limit' }))).toEqual({ ok: false, problem: 'limit' });
    expect(await readPostAnswer(answer(403, { error: 'handle' }))).toEqual({ ok: false, problem: 'handle' });
    expect(await readPostAnswer(answer(404, { error: 'game' }))).toEqual({ ok: false, problem: 'closed' });
    expect(await readPostAnswer(answer(403, { error: 'not-allowed' }))).toEqual({ ok: false, problem: 'refused' });
    expect(await readPostAnswer(answer(503, { error: 'unavailable' }))).toEqual({ ok: false, problem: 'unavailable' });
    expect(await readPostAnswer(new Response('<html>', { status: 404 }))).toEqual({ ok: false, problem: 'unavailable' });
  });

  it('deletes through DELETE /api/comments/<id>, reports through report_comment, and says no without a session', async () => {
    const fake = fakeSupabase({ session: USER, rpc: (fn, args) => (fn === 'report_comment' && args.p_id === 3 ? { data: { reported: true, hidden: true } } : undefined) });
    const fetchImpl = vi.fn(async () => answer(200, { deleted: 5 }));
    const comments = createSupabaseComments({ client: async () => fake.client, ready, fetch: fetchImpl as unknown as typeof fetch });
    expect(await comments.remove(5)).toBe(true);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(`${COMMENTS_PATH}/5`);
    expect(await comments.report(3)).toBe(true);
    expect(await comments.report(4)).toBe(false);
    const signedOut = createSupabaseComments({ client: async () => fakeSupabase().client, ready, fetch: fetchImpl as unknown as typeof fetch });
    expect(await signedOut.post('a', 'hi')).toEqual({ ok: false, problem: 'session' });
    expect(await signedOut.remove(5)).toBe(false);
  });
});
