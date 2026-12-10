import { describe, expect, it, vi } from 'vitest';
import { PROFILE_BIO_MAX, PROFILE_NAME_MAX } from '@sap/shared';
import { COMMENT_MODEL } from './commentFilter';
import { NOTHING_MODEL, WORDS_MODEL, handleProfileText, profileScreeningInput } from './profileText';
import { OTHER, SECRET, SUPABASE, USER, cleanCommentAnswer, envWith, fakeAi } from './testing';

interface Player {
  id: string;
  band: 'adult' | 'teen' | null;
  anonymous?: boolean;
  deleted?: boolean;
}

/** Supabase as the profile function sees it: Auth, the caller's own profile row, and the two calls (the SQL's rules). */
function fakeProfiles(players: Player[], options: { limit?: number } = {}) {
  const saves: Array<{ id: number; user: string; verdict: string; flags: string[]; model: string | null }> = [];
  const written = new Map<string, { name: string | null; bio: string | null }>();
  const calls: Array<{ path: string; body?: Record<string, unknown>; authorization: string | null }> = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ path: url.pathname + url.search, ...(body ? { body } : {}), authorization: headers.get('authorization') });
    const player = players.find((p) => `Bearer token-${p.id}` === headers.get('authorization'));
    if (url.origin !== SUPABASE) return answer(404, {});
    if (url.pathname === '/auth/v1/user') return player ? answer(200, { id: player.id, is_anonymous: player.anonymous === true }) : answer(401, { message: 'invalid JWT' });
    if (!player) return answer(401, { message: 'invalid JWT' });
    if (url.pathname === '/rest/v1/profiles') return answer(200, [{ age_band: player.band, deleted_at: player.deleted ? '2026-12-09T00:00:00Z' : null }]);
    if (body?.p_secret !== SECRET) return answer(403, { code: '42501', message: 'only the profile function' });
    if (url.pathname === '/rest/v1/rpc/open_profile_text') {
      if (body.p_name && player.band !== 'adult') return answer(403, { code: '42501', message: 'a name is for accounts of 16 and over' });
      if (saves.filter((s) => s.user === player.id).length >= (options.limit ?? 20)) return answer(400, { code: '23514', message: 'profile text limit' });
      const id = saves.length + 1;
      saves.push({ id, user: player.id, verdict: 'pending', flags: [], model: null });
      return answer(200, { id });
    }
    if (url.pathname === '/rest/v1/rpc/close_profile_text') {
      const save = saves.find((s) => s.id === body.p_id && s.user === player.id && s.verdict === 'pending');
      if (!save) return answer(404, { code: 'P0002', message: 'no open save' });
      save.verdict = String(body.p_verdict);
      save.flags = body.p_flags as string[];
      save.model = body.p_model as string;
      if (save.verdict === 'passed') written.set(player.id, { name: (body.p_name as string | null) ?? null, bio: (body.p_bio as string | null) ?? null });
      return answer(200, { id: save.id, verdict: save.verdict });
    }
    return answer(404, { code: 'PGRST202', message: 'no such function' });
  });
  return { fetch, saves, written, calls };
}

const ADULT: Player = { id: USER, band: 'adult' };
const TEEN: Player = { id: OTHER, band: 'teen' };

function setup(players: Player[] = [ADULT, TEEN], aiAnswer: unknown = cleanCommentAnswer(), options: { limit?: number } = {}) {
  const supabase = fakeProfiles(players, options);
  const ai = fakeAi(aiAnswer);
  const lines: string[] = [];
  const env = envWith({ AI: ai });
  const save = (fields: unknown, init: { token?: string | null; raw?: string; method?: string } = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (init.token !== null) headers.authorization = `Bearer ${init.token ?? `token-${USER}`}`;
    const method = init.method ?? 'POST';
    const request = new Request('https://play.sholagames.com/api/profile', { method, headers, ...(method === 'GET' ? {} : { body: init.raw ?? JSON.stringify(fields) }) });
    return handleProfileText(request, env, { fetch: supabase.fetch, log: (line) => lines.push(line) });
  };
  return { supabase, ai, lines, save };
}

const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });

describe('POST /api/profile (the Instagram-style profile, 2026-12-09)', () => {
  it('saves a clean name and bio for an adult: tidied, opened, each screened by the model, written', async () => {
    const { supabase, ai, save, lines } = setup();
    expect(await read(await save({ name: '  Ana   Silva ', bio: ' Speedrunner. \n\n Tap games all day ' }))).toEqual({ status: 200, body: { verdict: 'saved', name: 'Ana Silva', bio: 'Speedrunner.\nTap games all day' } });
    expect(supabase.written.get(USER)).toEqual({ name: 'Ana Silva', bio: 'Speedrunner.\nTap games all day' });
    expect(supabase.saves[0]).toMatchObject({ verdict: 'passed', model: COMMENT_MODEL, flags: [] });
    // One model call per text; only the text goes to it (no player).
    expect(ai.run).toHaveBeenCalledTimes(2);
    expect(ai.run.mock.calls[0]).toEqual([COMMENT_MODEL, profileScreeningInput('Ana Silva')]);
    expect(JSON.stringify(ai.run.mock.calls)).not.toContain(USER);
    // Every call carries the player's own token; the secret goes to the two calls only.
    for (const call of supabase.calls) expect(call.authorization).toBe(`Bearer token-${USER}`);
    expect(supabase.calls.filter((c) => c.body?.p_secret === SECRET).map((c) => c.path)).toEqual(['/rest/v1/rpc/open_profile_text', '/rest/v1/rpc/close_profile_text']);
    // The log: numbers and flags, never the text.
    expect(lines.join('\n')).not.toMatch(/Ana|Speedrunner/);
  });

  it('lets 13 to 15 save a bio, never a name; clears with empty fields and no model call', async () => {
    const teen = setup();
    expect(await read(await teen.save({ name: 'Tia', bio: 'hi' }, { token: `token-${OTHER}` }))).toEqual({ status: 403, body: { error: 'not-allowed' } });
    expect(await read(await teen.save({ name: null, bio: 'I make hop games' }, { token: `token-${OTHER}` }))).toEqual({ status: 200, body: { verdict: 'saved', name: null, bio: 'I make hop games' } });
    expect(teen.supabase.written.get(OTHER)).toEqual({ name: null, bio: 'I make hop games' });
    const clear = setup();
    expect(await read(await clear.save({ name: '', bio: null }))).toEqual({ status: 200, body: { verdict: 'saved', name: null, bio: null } });
    expect(clear.ai.run).not.toHaveBeenCalled();
    expect(clear.supabase.saves[0]).toMatchObject({ verdict: 'passed', model: NOTHING_MODEL });
  });

  it('refuses without a session, a forged one, an anonymous session or a deleted account, before anything opens', async () => {
    const players: Player[] = [{ id: USER, band: 'adult', anonymous: true }, { id: OTHER, band: 'adult', deleted: true }];
    const { save, supabase, ai } = setup(players);
    expect((await save({ bio: 'hi' }, { token: null })).status).toBe(401);
    expect((await save({ bio: 'hi' }, { token: 'forged' })).status).toBe(401);
    for (const player of players) expect(await read(await save({ bio: 'hi' }, { token: `token-${player.id}` }))).toEqual({ status: 403, body: { error: 'not-allowed' } });
    expect(supabase.saves).toHaveLength(0);
    expect(ai.run).not.toHaveBeenCalled();
    expect((await save({ bio: 'hi' }, { method: 'GET' })).status).toBe(405);
  });

  it('checks the fields: JSON, strings or null, the shapes', async () => {
    const { save, supabase } = setup();
    for (const fields of [null, [], { name: 7 }, { bio: { x: 1 } }, { name: 'n'.repeat(PROFILE_NAME_MAX + 1) }, { bio: 'b'.repeat(PROFILE_BIO_MAX + 1) }, { bio: 'one\ntwo\nthree\nfour\nfive' }, { bio: 'see www.example.com' }, { name: 'follow @me' }]) {
      expect((await save(fields)).status, JSON.stringify(fields)).toBe(422);
    }
    expect((await save(null, { raw: '{nope' })).status).toBe(422);
    expect((await save(null, { raw: JSON.stringify({ bio: 'x'.repeat(5000) }) })).status).toBe(413);
    expect(supabase.saves).toHaveLength(0);
  });

  it('refuses what the word list and the other apps catch without a model call, saying which field; nothing is written', async () => {
    const { save, ai, supabase } = setup();
    expect(await read(await save({ name: 'Ana', bio: 'add me on snapchat' }))).toEqual({ status: 200, body: { verdict: 'refused', field: 'bio' } });
    expect(await read(await save({ name: 'what the fuck', bio: 'hi' }))).toEqual({ status: 200, body: { verdict: 'refused', field: 'name' } });
    expect(ai.run).not.toHaveBeenCalled();
    expect(supabase.written.size).toBe(0);
    expect(supabase.saves.map((s) => [s.verdict, s.model, s.flags])).toEqual([
      ['refused', WORDS_MODEL, ['handle']],
      ['refused', WORDS_MODEL, ['word']],
    ]);
  });

  it('a person’s name passes, even one a game shares (the names check never runs on a name or a bio; the owner, 2026-12-09)', async () => {
    for (const name of ['Mario Rossi', 'Moussa Diop', 'Awa Ndiaye', 'Zelda Fitzgerald']) {
      const { save, supabase } = setup();
      expect(await read(await save({ name, bio: 'I play Tetris every day.' })), name).toEqual({ status: 200, body: { verdict: 'saved', name, bio: 'I play Tetris every day.' } });
      expect(supabase.written.get(USER)).toEqual({ name, bio: 'I play Tetris every day.' });
    }
  });

  it('refuses what the model flags, and answers 503 when it cannot answer (the save closed as error)', async () => {
    const flagged = setup([ADULT], cleanCommentAnswer({ sexual: { type: 'noul', noul: 0.9 } }));
    expect(await read(await flagged.save({ name: 'Ana', bio: 'hi' }))).toEqual({ status: 200, body: { verdict: 'refused', field: 'name' } });
    expect(flagged.supabase.saves[0]).toMatchObject({ verdict: 'refused', flags: ['sexual'], model: COMMENT_MODEL });
    const down = setup([ADULT], new Error('model down'));
    expect(await read(await down.save({ bio: 'hi' }))).toEqual({ status: 503, body: { error: 'unavailable' } });
    expect(down.supabase.saves[0]).toMatchObject({ verdict: 'error' });
    expect(down.supabase.written.size).toBe(0);
  });

  it('says limit at the daily limit, before any filter', async () => {
    const { save, ai } = setup([ADULT], cleanCommentAnswer(), { limit: 1 });
    expect((await save({ bio: 'one' })).status).toBe(200);
    expect(await read(await save({ bio: 'two' }))).toEqual({ status: 429, body: { error: 'limit' } });
    expect(ai.run).toHaveBeenCalledTimes(1);
  });

  it('answers not-configured without its parts', async () => {
    const request = new Request('https://play.sholagames.com/api/profile', { method: 'POST', headers: { authorization: `Bearer token-${USER}` }, body: '{}' });
    expect((await handleProfileText(request, envWith({ PHOTO_CHECK_SECRET: undefined }))).status).toBe(503);
  });
});
