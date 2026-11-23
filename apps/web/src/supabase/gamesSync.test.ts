import { describe, expect, it } from 'vitest';
import { fakeSupabase, memoryKeyValue, type FakeResponse } from '../test/supabase';
import { SUBMIT_GAME_RPC, SUBMIT_REFUSALS, createSupabaseGamesSync, serverStates, submitRefusal } from './gamesSync';
import { createCloudSession } from './session';

const game = { id: 'c-abcdef1234', template: 'runner', title: 'Mine' };

function signedIn(answer: (fn: string, args: Record<string, unknown>) => FakeResponse | undefined) {
  const fake = fakeSupabase({ session: { id: 'user-1', anonymous: true }, tables: { profiles: [{ id: 'user-1', former_guest_id: 'guest-1', kind: 'anon' }] }, rpc: (fn, args) => answer(fn, args) });
  const session = createCloudSession({ client: async () => fake.client, guestId: () => 'guest-1', storage: memoryKeyValue() });
  return { fake, sync: createSupabaseGamesSync({ client: async () => fake.client, ready: () => session.ready() }) };
}

describe('creator games to the server (step 35): submit_game', () => {
  it('sends the game as p_game and reads the status the server gave (review)', async () => {
    const { fake, sync } = signedIn(() => ({ data: { id: game.id, status: 'review' }, status: 200 }));
    expect(await sync.submit(game)).toEqual({ ok: true, state: 'review' });
    expect(fake.callsTo(SUBMIT_GAME_RPC, 'rpc')[0]?.args).toEqual({ p_game: game });
  });

  it('turns a refusal for good into plain words, and rejects (to try again later) on anything else', async () => {
    const limit = signedIn(() => ({ error: { code: '23514', message: 'submit limit: at most 10 games a day per player' }, status: 400 }));
    expect(await limit.sync.submit(game)).toEqual({ ok: false, message: SUBMIT_REFUSALS.limit });
    const shape = signedIn(() => ({ error: { code: '22023', message: 'assets.runner is not a library picture of this slot' }, status: 400 }));
    expect(await shape.sync.submit(game)).toEqual({ ok: false, message: `${SUBMIT_REFUSALS.shape}: assets.runner is not a library picture of this slot.` });
    const down = signedIn(() => ({ error: { code: '57014', message: 'canceling statement due to statement timeout' }, status: 500 }));
    await expect(down.sync.submit(game)).rejects.toThrow(/timeout/);
  });

  it('step 36: never sends a game with the creator’s own picture (a photo: path): refused before any request', async () => {
    const { fake, sync } = signedIn(() => ({ data: { id: game.id, status: 'review' }, status: 200 }));
    const withPhoto = { ...game, assets: { runner: 'photo:p-abcdefghij', obstacle: '/library/runner/obstacle/neon.svg' } };
    expect(await sync.submit(withPhoto)).toEqual({ ok: false, message: SUBMIT_REFUSALS.photo });
    expect(fake.callsTo(SUBMIT_GAME_RPC, 'rpc')).toEqual([]);
  });

  it('step 37: sends a game whose picture was checked (its bucket key): the server checks the approval', async () => {
    const { fake, sync } = signedIn(() => ({ data: { id: game.id, status: 'review' }, status: 200 }));
    const key = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'a'.repeat(64)}.webp`;
    const checked = { ...game, assets: { runner: key, obstacle: '/library/runner/obstacle/neon.svg' } };
    expect(await sync.submit(checked)).toEqual({ ok: true, state: 'review' });
    expect(fake.callsTo(SUBMIT_GAME_RPC, 'rpc')[0]?.args).toEqual({ p_game: checked });
    // A picture without an approved check (another player's, or none): refused for good, in plain words.
    const unchecked = signedIn(() => ({ error: { code: '22023', message: 'submit_game: assets.runner: a picture without an approved check' }, status: 400 }));
    expect(await unchecked.sync.submit(checked)).toEqual({ ok: false, message: `${SUBMIT_REFUSALS.shape}: submit_game: assets.runner: a picture without an approved check.` });
  });

  it('maps the server’s codes', () => {
    expect(submitRefusal({ code: '42501', message: 'the game belongs to another player' })).toBe(SUBMIT_REFUSALS.owner);
    expect(submitRefusal({ code: '42501', message: 'the game was removed by the review' })).toBe(SUBMIT_REFUSALS.removed);
    expect(submitRefusal({ code: '42501', message: 'JWT expired' })).toBeNull();
    expect(submitRefusal({ code: 'PGRST301', message: 'JWT expired' })).toBeNull();
    expect(submitRefusal({ code: '08006', message: 'connection failure' })).toBeNull();
  });

  it('lists the caller’s games and withdraws one in review', async () => {
    const { sync } = signedIn((fn, args) => (fn === 'my_games' ? { data: [{ id: game.id, status: 'review', title: 'Mine', updated_at: '2026-11-18T10:00:00Z' }, { id: 'x', status: 'odd' }], status: 200 } : fn === 'withdraw_game' ? { data: args.p_id === game.id, status: 200 } : undefined));
    expect(await sync.mine()).toEqual([{ id: game.id, status: 'review', title: 'Mine', updatedAt: '2026-11-18T10:00:00Z' }]);
    expect(await sync.withdraw(game.id)).toBe(true);
    expect(await sync.withdraw('other')).toBe(false);
  });

  it('v1.2 step 1: reads when the checks published a game, whether its clip is ready, and its media (this game’s keys only)', async () => {
    const preview = { poster: `creator/${game.id}/poster.0123abcd.webp`, clips: [`creator/${game.id}/preview.11111111.mp4`, `creator/${game.id}/preview.22222222.webm`], clip: `creator/${game.id}/preview.22222222.webm`, still: `creator/${game.id}/still.33333333.webp`, seconds: 7 };
    const { sync } = signedIn((fn) => (fn === 'my_games' ? { data: [{ id: game.id, status: 'published', title: 'Mine', updated_at: '2026-11-23T10:00:00Z', published_at: '2026-11-23T10:00:00Z', clip_ready: true, preview }, { id: 'c-other', status: 'published', title: 'Other', updated_at: '', clip_ready: true, preview }], status: 200 } : undefined));
    const [mine, other] = await sync.mine();
    expect(mine).toEqual({ id: game.id, status: 'published', title: 'Mine', updatedAt: '2026-11-23T10:00:00Z', publishedAt: '2026-11-23T10:00:00Z', clipReady: true, media: preview });
    expect(other).toEqual({ id: 'c-other', status: 'published', title: 'Other', updatedAt: '' });
    expect(serverStates([mine!, other!])).toEqual([{ id: game.id, status: 'published', clipReady: true, media: preview }, { id: 'c-other', status: 'published', clipReady: false, media: null }]);
  });
});
