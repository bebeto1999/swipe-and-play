import { describe, expect, it } from 'vitest';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { challengeRow, createSupabaseChallengesSync, snapshotOfRows } from './challengesSync';
import { createSupabaseHistorySync, historyRow, recordOfRow } from './historySync';
import { ACCOUNT_SIGNED_OUT, createCloudSession } from './session';

const T = Date.UTC(2026, 10, 18, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

function signedIn(anonymous = false) {
  const fake = fakeSupabase({ session: { id: 'acct-1', anonymous }, tables: { profiles: [{ id: 'acct-1', former_guest_id: 'guest-1', kind: anonymous ? 'anon' : 'account' }] }, rpc: (_fn, args) => ({ data: (args.p_records as unknown[]).length, status: 200 }) });
  const session = createCloudSession({ client: async () => fake.client, guestId: () => 'guest-1', account: () => (anonymous ? null : 'acct-1'), storage: memoryKeyValue() });
  const options = { client: async () => fake.client, ready: () => session.ready(), account: () => (anonymous ? null : 'acct-1') };
  return { fake, history: createSupabaseHistorySync(options), challenges: createSupabaseChallengesSync(options) };
}

const record = { game: 'neon-metronome', first: T - 1000, last: T, plays: 3, seconds: 42.5, best: { score: 12, at: T - 500, held: true }, scored: true as const };

describe('an account’s history and challenges on the server (step 24)', () => {
  it('a guest’s records stay on the device: no request at all', async () => {
    const { fake, history, challenges } = signedIn(true);
    await history.push('guest-1', [record]);
    await challenges.push('guest-1', [{ kind: 'sent', id: 'c1', game: 'neon-metronome', target: 12, at: T }]);
    expect(await history.pull('guest-1')).toEqual({});
    await history.clear('guest-1');
    expect(fake.calls).toEqual([]);
  });

  it('the account’s records go through push_history / push_challenges, come back by pull, go by clear', async () => {
    const { fake, history, challenges } = signedIn();
    await history.push('acct-1', [record]);
    expect(fake.callsTo('push_history', 'rpc')[0]?.args).toEqual({ p_records: [historyRow(record)] });
    expect(historyRow(record)).toEqual({ game: 'neon-metronome', first_ms: T - 1000, last_ms: T, plays: 3, seconds: 42.5, best_score: 12, best_ms: T - 500, best_held: true, scored: true });
    await challenges.push('acct-1', [{ kind: 'received', id: 'r1', game: 'neon-metronome', target: 10, issuedAt: T - 9000, at: T - 5000, tries: 2, best: 11, last: T }]);
    expect(fake.callsTo('push_challenges', 'rpc')[0]?.args).toEqual({ p_records: [{ kind: 'received', id: 'r1', game: 'neon-metronome', target: 10, at_ms: T - 5000, issued_ms: T - 9000, tries: 2, best: 11, last_ms: T }] });

    fake.tables.set('play_history', [{ user_id: 'acct-1', game: 'neon-metronome', first_at: iso(T - 1000), last_at: iso(T), plays: 3, seconds: 42.5, best_score: 12, best_at: iso(T - 500), best_held: true, scored: true }]);
    expect(await history.pull('acct-1')).toEqual({ 'neon-metronome': record });
    fake.tables.set('challenges', [{ user_id: 'acct-1', kind: 'sent', id: 's1', game: 'neon-metronome', target: 12, at: iso(T), issued_at: null, tries: 0, best: null, last_at: null }]);
    expect(await challenges.pull('acct-1')).toEqual({ sent: { s1: { kind: 'sent', id: 's1', game: 'neon-metronome', target: 12, at: T } }, received: {} });

    await history.clear('acct-1');
    expect(fake.callsTo('play_history', 'delete')[0]?.filters).toEqual([{ kind: 'eq', column: 'user_id', value: 'acct-1' }]);
    expect(fake.tables.get('play_history')).toEqual([]);
  });

  it('rows that do not read are left out; a sent challenge row carries no tries', () => {
    expect(recordOfRow({ game: 'x', first_at: 'nope', last_at: iso(T), plays: 1, seconds: 1 })).toBeNull();
    expect(recordOfRow({ game: 'x', first_at: iso(T), last_at: iso(T), plays: 1, seconds: 1, best_score: null, best_at: null })).toEqual({ game: 'x', first: T, last: T, plays: 1, seconds: 1 });
    expect(snapshotOfRows([{ kind: 'sent', id: 7, game: 'x', target: 1, at: iso(T) }])).toEqual({ sent: {}, received: {} });
    expect(challengeRow({ kind: 'sent', id: 's', game: 'x', target: 1, at: T })).toEqual({ kind: 'sent', id: 's', game: 'x', target: 1, at_ms: T });
  });
});

describe('the session of a signed-in device (step 24)', () => {
  it('keeps an account’s session (a profile naming another device’s guest is fine) and never makes an anonymous user under it', async () => {
    const fake = fakeSupabase({ session: { id: 'acct-1', anonymous: false }, tables: { profiles: [{ id: 'acct-1', former_guest_id: 'guest-of-the-tablet', kind: 'account' }] } });
    const session = createCloudSession({ client: async () => fake.client, guestId: () => 'guest-1', account: () => 'acct-1', storage: memoryKeyValue() });
    expect(await session.ready()).toEqual({ id: 'acct-1', anonymous: false, guest: 'guest-1' });
    expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(fake.auth.signOut).not.toHaveBeenCalled();
  });

  it('rejects with ACCOUNT_SIGNED_OUT when the account’s session is gone or is someone else’s', async () => {
    const gone = fakeSupabase({ session: null });
    const lost = createCloudSession({ client: async () => gone.client, guestId: () => 'guest-1', account: () => 'acct-1', storage: memoryKeyValue() });
    await expect(lost.ready()).rejects.toMatchObject({ code: ACCOUNT_SIGNED_OUT });
    expect(gone.auth.signInAnonymously).not.toHaveBeenCalled();
    const anon = fakeSupabase({ session: { id: 'user-9', anonymous: true } });
    const other = createCloudSession({ client: async () => anon.client, guestId: () => 'guest-1', account: () => 'acct-1', storage: memoryKeyValue() });
    await expect(other.ready()).rejects.toMatchObject({ code: ACCOUNT_SIGNED_OUT });
  });
});

describe('a guest device and a stray account session (step 24)', () => {
  it('never takes it over (a refresh wrote it back after a sign out): it is signed out and the guest gets a new anonymous user', async () => {
    const fake = fakeSupabase({ session: { id: 'acct-1', anonymous: false }, tables: { profiles: [{ id: 'acct-1', former_guest_id: 'guest-1', kind: 'account' }] } });
    const session = createCloudSession({ client: async () => fake.client, guestId: () => 'guest-1', account: () => null, storage: memoryKeyValue() });
    expect(await session.ready()).toEqual({ id: 'user-1', anonymous: true, guest: 'guest-1' });
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
