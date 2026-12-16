import { describe, expect, it, vi } from 'vitest';
import { GAMES_PATH, HIDE_MY_GAME_RPC, SHOW_MY_GAME_RPC, createGameActions, deleteGameOnServer, gameDeletePath, seedGameActions } from './gameActions';
import { parseReactions, seedReactionsAnswer } from './reactions';

const GAME = 'u-0123456789ab';
const fail = (code: string) => Object.assign(new Error('refused'), { code });

describe('gameActions (2026-12-16): a creator hides, shows again or deletes one of their games', () => {
  it('hide and show again call the two functions with the game, and answer the status the server gave', async () => {
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => ({ game: args.p_game, status: fn === HIDE_MY_GAME_RPC ? 'private' : 'review' }));
    const actions = createGameActions(rpc, async () => 200);
    expect(await actions.hide(GAME)).toEqual({ ok: true, status: 'private' });
    // Shown again with reports from while it was hidden: the server says review.
    expect(await actions.show(GAME)).toEqual({ ok: true, status: 'review' });
    expect(rpc.mock.calls).toEqual([
      [HIDE_MY_GAME_RPC, { p_game: GAME }],
      [SHOW_MY_GAME_RPC, { p_game: GAME }],
    ]);
  });

  it('says why one did not happen: held (55000), gone (P0002), else failed; an answer that does not read is failed', async () => {
    const refused = (code: string) => createGameActions(async () => Promise.reject(fail(code)), async () => 200);
    expect(await refused('55000').hide(GAME)).toEqual({ ok: false, problem: 'held' });
    expect(await refused('P0002').show(GAME)).toEqual({ ok: false, problem: 'gone' });
    expect(await refused('PGRST202').hide(GAME)).toEqual({ ok: false, problem: 'failed' });
    expect(await refused('42501').hide(GAME)).toEqual({ ok: false, problem: 'failed' });
    const odd = createGameActions(async () => ({ game: 'u-ffffffffffff', status: 'private' }), async () => 200);
    expect(await odd.hide(GAME)).toEqual({ ok: false, problem: 'failed' });
    const unknown = createGameActions(async () => ({ game: GAME, status: 'gone' }), async () => 200);
    expect(await unknown.hide(GAME)).toEqual({ ok: false, problem: 'failed' });
  });

  it('delete goes to DELETE /api/games/<id>: 200 deleted, 404 gone, anything else (no answer too) failed', async () => {
    const answering = (status: number) => createGameActions(async () => null, async () => status);
    expect(await answering(200).remove(GAME)).toEqual({ ok: true, status: 'deleted' });
    expect(await answering(404).remove(GAME)).toEqual({ ok: false, problem: 'gone' });
    for (const status of [0, 401, 503]) expect(await answering(status).remove(GAME)).toEqual({ ok: false, problem: 'failed' });
    const throwing = createGameActions(async () => null, async () => Promise.reject(new Error('offline')));
    expect(await throwing.remove(GAME)).toEqual({ ok: false, problem: 'failed' });
    // Never asked for anything but a Studio game's id.
    const asked = vi.fn(async () => 200);
    expect(await createGameActions(async () => null, asked).remove('../photos')).toEqual({ ok: false, problem: 'gone' });
    expect(asked).not.toHaveBeenCalled();
  });

  it('the web origin’s delete: the path, the method and the session’s token; never rejects', async () => {
    expect(gameDeletePath(GAME)).toBe(`${GAMES_PATH}/${GAME}`);
    expect(gameDeletePath('U-0123456789AB')).toBeNull();
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    expect(await deleteGameOnServer(GAME, 'tok', fetchImpl as unknown as typeof fetch)).toBe(200);
    const [path, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(`/api/games/${GAME}`);
    expect(init.method).toBe('DELETE');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok');
    expect(await deleteGameOnServer(GAME, 'tok', (async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch)).toBe(0);
    expect(await deleteGameOnServer('nope', 'tok', fetchImpl as unknown as typeof fetch)).toBe(404);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('the seed (dev builds without a server) does each at once', async () => {
    const seed = seedGameActions();
    expect(await seed.hide(GAME)).toEqual({ ok: true, status: 'private' });
    expect(await seed.show(GAME)).toEqual({ ok: true, status: 'published' });
    expect(await seed.remove(GAME)).toEqual({ ok: true, status: 'deleted' });
  });

  it('Your games reads a hidden game (status private) instead of leaving it out', () => {
    const answer = seedReactionsAnswer();
    const [first] = answer.games as Record<string, unknown>[];
    const read = parseReactions({ ...answer, games: [{ ...first, status: 'private' }, { ...first, game: 'u-x', status: 'gone' }] });
    expect(read.games.map((g) => [g.game, g.status])).toEqual([[first?.game, 'private']]);
  });
});
