import { describe, expect, it, vi } from 'vitest';
import { createReportsStore } from '../moderation/reports';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { createCloud, startCloud } from './cloud';

const GUEST = 'guest-under-test';
const T = Date.UTC(2026, 10, 18, 12, 0, 0);

describe('startCloud', () => {
  it('does nothing without a cloud', async () => {
    expect(await startCloud(null)).toEqual({ ready: false });
  });

  it('makes the session, merges the reactions and sends the reports left queued', async () => {
    const fake = fakeSupabase({ tables: {} });
    const storage = memoryKeyValue();
    // A visit before Supabase: a like and a report wait on the device.
    createReactionsStore({ storage, owner: () => GUEST, now: () => T, sync: null }).set('like', 'neon-metronome', true);
    createReportsStore({ storage, owner: () => GUEST, now: () => T, id: () => 'report000001', sync: null }).report('dune-dash', 'broken');

    const cloud = createCloud({ client: async () => fake.client, guestId: () => GUEST, storage, onDrop: () => {} });
    const reactions = createReactionsStore({ storage, owner: () => GUEST, now: () => T, sync: cloud.reactions });
    const reports = createReportsStore({ storage, owner: () => GUEST, now: () => T, sync: cloud.reports });
    const result = await startCloud(cloud, { reactions, reports });
    expect(result).toEqual({ ready: true, reactions: { pushed: 1, pulled: 0 }, reportsSent: true });
    expect(fake.tables.get('profiles')).toEqual([{ id: 'user-1', former_guest_id: GUEST, kind: 'anon' }]);
    expect(fake.tables.get('likes')?.map((r) => r.game)).toEqual(['neon-metronome']);
    expect(fake.tables.get('reports')?.map((r) => r.id)).toEqual(['report000001']);
    expect(reports.queue()).toEqual([]);
  });

  it('step 24: an account’s start also brings its history and challenges down and sends what only the device had', async () => {
    const day = 86_400_000;
    const fake = fakeSupabase({
      session: { id: 'acct-1', anonymous: false },
      tables: {
        profiles: [{ id: 'acct-1', former_guest_id: 'guest-of-the-tablet', kind: 'account' }],
        play_history: [{ user_id: 'acct-1', game: 'ring-of-fire', first_at: new Date(T - day).toISOString(), last_at: new Date(T - day).toISOString(), plays: 2, seconds: 30, best_score: 7, best_at: new Date(T - day).toISOString(), best_held: false, scored: true }],
        challenges: [{ user_id: 'acct-1', kind: 'sent', id: 'tablet1', game: 'ring-of-fire', target: 7, at: new Date(T - day).toISOString() }],
      },
      rpc: (_fn, args) => ({ data: (args.p_records as unknown[]).length, status: 200 }),
    });
    const storage = memoryKeyValue();
    const cloud = createCloud({ client: async () => fake.client, guestId: () => GUEST, account: () => 'acct-1', storage, onDrop: () => {} });
    const history = createHistoryStore({ storage, owner: () => 'acct-1', now: () => T, sync: cloud.history });
    const challenges = createChallengesStore({ storage, owner: () => 'acct-1', now: () => T, sync: null });
    history.started('neon-metronome');
    const lost = vi.fn();
    const result = await startCloud(cloud, { history, challenges, account: () => 'acct-1', onAccountLost: lost });
    expect(result).toMatchObject({ ready: true, history: 1, challenges: 1 });
    expect(history.get('ring-of-fire')).toMatchObject({ plays: 2, best: { score: 7 } });
    expect(challenges.get('sent', 'tablet1')).toMatchObject({ target: 7 });
    expect(fake.callsTo('push_history', 'rpc').flatMap((call) => (call.args?.p_records as { game: string }[]).map((row) => row.game))).toContain('neon-metronome');
    expect(lost).not.toHaveBeenCalled();
  });

  it('step 24: a device whose account has no session any more is told so (the app signs it out), nothing else runs', async () => {
    const fake = fakeSupabase({ session: null });
    const storage = memoryKeyValue();
    const cloud = createCloud({ client: async () => fake.client, guestId: () => GUEST, account: () => 'acct-1', storage, onDrop: () => {} });
    const lost = vi.fn();
    expect(await startCloud(cloud, { account: () => 'acct-1', onAccountLost: lost })).toMatchObject({ ready: false, accountLost: true });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('resolves offline without throwing, and everything stays on the device', async () => {
    const fake = fakeSupabase();
    fake.auth.getSession.mockRejectedValue(new TypeError('Failed to fetch'));
    const storage = memoryKeyValue();
    const cloud = createCloud({ client: async () => fake.client, guestId: () => GUEST, storage, onDrop: () => {} });
    const reports = createReportsStore({ storage, owner: () => GUEST, now: () => T, id: () => 'report000001', sync: null });
    reports.report('dune-dash', 'broken');
    const result = await startCloud(cloud, { reports });
    expect(result).toMatchObject({ ready: false, error: 'Failed to fetch' });
    expect(reports.queue()).toHaveLength(1);
    expect(fake.calls).toHaveLength(0);
  });
});
