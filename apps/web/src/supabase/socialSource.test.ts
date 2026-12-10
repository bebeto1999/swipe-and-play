import { describe, expect, it } from 'vitest';
import { reportRow } from './reportsSync';
import { createSupabaseFollowsSync } from './followsSync';
import { createSupabaseSocial, identityRefusal } from './socialSource';
import { fakeSupabase } from '../test/supabase';

// v1.1 step 3: the social calls on the fake client (the real ones are SQL-tested and live-checked).

const USER = { id: 'acct-1', anonymous: false };
const ready = async () => ({ id: USER.id, guest: 'guest-1', anonymous: false });

describe('the social source on Supabase', () => {
  it('reads a creator page, counts and a score rank through the RPCs (the page’s and the rank’s thresholds held on the device too; the counts from the first event since 2026-12-09)', async () => {
    const fake = fakeSupabase({
      session: USER,
      rpc: (fn, args) => {
        if (fn === 'creator_page') return { data: { handle: args.p_handle, name: args.p_handle, avatar: 'star-pink', house: false, games: [], plays: 12, followers: 40, following: false } };
        if (fn === 'game_counts') return { data: [{ game: 'a', plays: 25, likes: 4, saves: 1, shares: 2 }, { game: 'b', plays: 3, likes: 1, saves: 0, shares: 0 }] };
        if (fn === 'score_rank') return { data: { players: 22, beaten: 5 } };
        return undefined;
      },
    });
    const social = createSupabaseSocial({ client: async () => fake.client, ready });
    expect(await social.creatorPage('mia_plays')).toMatchObject({ handle: 'mia_plays', plays: null, followers: 40 });
    expect([...(await social.counts(['a', 'b'])).entries()]).toEqual([
      ['a', { plays: 25, likes: 4, saves: 1, shares: 2 }],
      ['b', { plays: 3, likes: 1, saves: 0, shares: 0 }],
    ]);
    expect(await social.scoreRank('a', 10)).toEqual({ players: 22, beaten: 5 });
    expect(fake.calls.filter((c) => c.op === 'rpc').map((c) => [c.table, c.args])).toEqual([
      ['creator_page', { p_handle: 'mia_plays' }],
      ['game_counts', { p_games: ['a', 'b'] }],
      ['score_rank', { p_game: 'a', p_score: 10 }],
    ]);
  });

  it('says a refused handle in the app’s words', async () => {
    expect(identityRefusal({ code: '23505', message: 'handle: taken' })).toEqual({ ok: false, problem: 'taken' });
    expect(identityRefusal({ code: '22023', message: 'handle: house' })).toEqual({ ok: false, problem: 'house' });
    expect(identityRefusal({ code: '42501', message: 'a handle is for an account' })).toEqual({ ok: false, problem: 'account' });
    expect(identityRefusal({ code: '08000', message: 'offline' })).toEqual({ ok: false, problem: 'failed' });
    const fake = fakeSupabase({ session: USER, rpc: (fn, args) => (fn === 'set_creator_identity' ? { data: { handle: args.p_handle, avatar: args.p_avatar } } : undefined) });
    const social = createSupabaseSocial({ client: async () => fake.client, ready });
    expect(await social.setIdentity('mia_plays', 'star-pink')).toEqual({ ok: true, handle: 'mia_plays', avatar: 'star-pink' });
  });

  it('pushes an account’s follows (insert ignoring one stored, delete), never another owner’s', async () => {
    const fake = fakeSupabase({ session: USER });
    const sync = createSupabaseFollowsSync({ client: async () => fake.client, ready, account: () => 'acct-1' });
    await sync.push('acct-1', [{ creator: 'mia_plays', on: true, at: 1 }, { creator: 'ben_b', on: false, at: 2 }]);
    expect(fake.callsTo('follows', 'upsert')[0]).toMatchObject({ rows: [{ creator: 'mia_plays' }], options: { onConflict: 'user_id,creator', ignoreDuplicates: true } });
    expect(fake.callsTo('follows', 'delete')[0]?.filters).toEqual([{ kind: 'in', column: 'creator', value: ['ben_b'] }]);
    await sync.push('acct-2', [{ creator: 'x_y_z', on: true, at: 3 }]);
    expect(fake.callsTo('follows', 'upsert')).toHaveLength(1);
  });

  it('sends a creator report to reports.creator with no game', () => {
    expect(reportRow({ id: 'r1', game: '@mia_plays', reason: 'hateful', at: 0 })).toMatchObject({ id: 'r1', game: null, creator: 'mia_plays', reason: 'hateful' });
    expect(reportRow({ id: 'r2', game: 'dune-dash', reason: 'broken', at: 0 })).toMatchObject({ game: 'dune-dash' });
    expect(reportRow({ id: 'r2', game: 'dune-dash', reason: 'broken', at: 0 })).not.toHaveProperty('creator');
  });
});
