import { describe, expect, it } from 'vitest';
import { MY_GAMES_STATS_RPC, MY_GAME_STATS_RPC } from '../create/gameStats';
import { statsRow } from '../test/stats';
import { fakeSupabase, memoryKeyValue, type FakeResponse } from '../test/supabase';
import { createCloudSession } from './session';
import { createSupabaseStatsSource } from './statsSource';

function signedIn(answer: (fn: string, args: Record<string, unknown>) => FakeResponse | undefined) {
  const fake = fakeSupabase({ session: { id: 'user-1', anonymous: true }, tables: { profiles: [{ id: 'user-1', former_guest_id: 'guest-1', kind: 'anon' }] }, rpc: (fn, args) => answer(fn, args) });
  const session = createCloudSession({ client: async () => fake.client, guestId: () => 'guest-1', storage: memoryKeyValue() });
  return { fake, source: createSupabaseStatsSource({ client: async () => fake.client, ready: () => session.ready() }) };
}

describe('creator stats from the server (step 39)', () => {
  it('asks my_game_stats for one game (p_id) once the session is ready, and reads its two windows', async () => {
    const { fake, source } = signedIn((fn, args) => (fn === MY_GAME_STATS_RPC && args.p_id === 'c-stats00001' ? { data: [statsRow({ days: 7 }), statsRow()], status: 200 } : { data: [], status: 200 }));
    const rows = await source.game('c-stats00001');
    expect(rows.map((row) => [row.game, row.days])).toEqual([['c-stats00001', 7], ['c-stats00001', 28]]);
    expect(fake.callsTo(MY_GAME_STATS_RPC, 'rpc')[0]?.args).toEqual({ p_id: 'c-stats00001' });
    // Another creator's game: the server answers no rows, and so does the source.
    expect(await source.game('c-someone00')).toEqual([]);
  });

  it('asks my_games_stats for every game of the caller', async () => {
    const { source } = signedIn((fn) => (fn === MY_GAMES_STATS_RPC ? { data: [statsRow(), statsRow({ game: 'c-second0001' })], status: 200 } : undefined));
    expect((await source.all()).map((row) => row.game)).toEqual(['c-stats00001', 'c-second0001']);
  });

  it('rejects when the server refuses or fails (the screen offers to try again)', async () => {
    const { source } = signedIn(() => ({ error: { code: '42501', message: 'my_game_stats needs a signed-in user' }, status: 401 }));
    await expect(source.game('c-stats00001')).rejects.toThrow(/signed-in/);
    const down = signedIn(() => undefined);
    await expect(down.source.all()).rejects.toThrow(/not found/);
  });
});
