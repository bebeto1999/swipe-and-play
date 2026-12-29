import { describe, expect, it, vi } from 'vitest';
import { createReportsStore } from '../moderation/reports';
import { createHistoryStore, historyKey } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore, reactionsKey } from '../social/reactions';
import { createCloudRecords } from '../records/source';
import { createWaitingRuns } from '../records/waitingRuns';
import { createCloud, syncAccount } from '../supabase/cloud';
import { fakeSupabase, type FakeSupabaseOptions } from '../test/supabase';
import { ACCOUNT_NOTES, ACCOUNT_NOTE_KEY, LINK_KEY, createAccounts, firstNameOf } from './account';
import { AGE_GATE_KEY } from './age';
import { ACCOUNT_KEY, GUEST_KEY, createGuestStore } from './guest';

const T = Date.UTC(2026, 10, 18, 12, 0, 0);
const ORIGIN = 'https://swipeandplay.pages.dev';
const TAKEN = { kind: 'error', error: 'server_error', code: 'identity_already_exists', description: 'Identity is already linked to another user' } as const;

/** A `Storage` in memory (key and length too: sign out walks the keys). */
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

/** One phone: its storage, guest, cloud, stores and accounts over a fake Supabase. */
function phone(options: FakeSupabaseOptions = {}, extra: { client?: null } = {}) {
  const fake = fakeSupabase({
    rpc: (fn, args) => {
      if (fn === 'push_history' || fn === 'push_challenges') return { data: (args.p_records as unknown[]).length, status: 200 };
      if (fn === 'delete_my_data') return { data: { events: 1, likes: 1, saves: 0, follows: 0, history: 1, challenges: 0, taste: 0, reports: 0 }, status: 200 };
      return undefined;
    },
    ...options,
  });
  const local = memoryStorage();
  const notes = memoryStorage();
  let n = 0;
  const guest = createGuestStore({ storage: local, now: () => T, randomId: () => `guest-${(n += 1)}` });
  const account = () => {
    const identity = guest.current();
    return identity.kind === 'account' ? identity.id : null;
  };
  const owner = () => guest.who();
  const cloud = createCloud({ client: async () => fake.client, guestId: () => guest.getGuest().id, account, storage: local, onDrop: () => {} });
  // 2026-12-28: the runs over a best that wait to be claimed, through the real claim (claim_best's answers are the test's).
  const records = createCloudRecords(cloud, async () => ({ ok: true }));
  const waiting = createWaitingRuns({ storage: local, owner, now: () => T });
  const stores = {
    runs: { adopt: waiting.adopt, drop: waiting.drop, flush: () => waiting.send(records) },
    reactions: createReactionsStore({ storage: local, owner, now: () => T, sync: cloud.reactions }),
    history: createHistoryStore({ storage: local, owner, now: () => T, sync: cloud.history }),
    challenges: createChallengesStore({ storage: local, owner, now: () => T, sync: cloud.challenges }),
    reports: createReportsStore({ storage: local, owner, now: () => T, sync: cloud.reports }),
  };
  const leave = vi.fn();
  const restart = vi.fn();
  const events = { flush: vi.fn(async () => ({ at: T, reason: 'manual' as const, ok: true, sent: 0, remaining: 0 })), clear: vi.fn(async () => 0) };
  // Step 37: Delete my data first takes the checked pictures out of the media bucket.
  const deletePhotos = vi.fn(async (_token: string) => true);
  const accounts = createAccounts({
    client: extra.client === null ? null : async () => fake.client,
    session: extra.client === null ? null : cloud.session,
    guest,
    stores: () => stores,
    sync: () => syncAccount(cloud, stores, account()),
    events: () => events,
    storage: local,
    notes,
    origin: () => ORIGIN,
    here: () => '/?profile=1',
    leave,
    restart,
    now: () => T,
    flushMs: 200,
    deletePhotos,
  });
  return { fake, local, notes, guest, cloud, stores, accounts, leave, restart, events, deletePhotos, waiting };
}

const pending = (local: ReturnType<typeof memoryStorage>) => JSON.parse(local.getItem(LINK_KEY) ?? 'null') as { step: string; band: string; back: string; user: string } | null;

describe('the age question before an account', () => {
  it('under 13 makes no account: nothing is sent, the device remembers, and a second try is refused too', async () => {
    const { accounts, fake, local, leave } = phone();
    expect(await accounts.start('under-13')).toEqual({ outcome: 'under-13' });
    expect(local.getItem(AGE_GATE_KEY)).not.toBeNull();
    expect(await accounts.start('16-plus'), 'the answer stands on this device').toEqual({ outcome: 'under-13' });
    expect(fake.calls).toEqual([]);
    expect(fake.auth.linkIdentity).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it('13 to 15 marks the profile teen, 16 and over adult, before the browser leaves for Google', async () => {
    const teen = phone();
    expect((await teen.accounts.start('13-15')).outcome).toBe('leaving');
    expect(teen.fake.tables.get('profiles')).toEqual([{ id: 'user-1', former_guest_id: 'guest-1', kind: 'anon', age_band: 'teen' }]);
    const adult = phone();
    await adult.accounts.start('16-plus');
    expect(adult.fake.tables.get('profiles')?.[0]?.age_band).toBe('adult');
  });

  it('without Supabase there is no sign-in, and nothing is written', async () => {
    const { accounts, local } = phone({}, { client: null });
    expect(accounts.available()).toBe(false);
    expect(await accounts.start('16-plus')).toEqual({ outcome: 'unavailable' });
    expect(local.getItem(LINK_KEY)).toBeNull();
  });
});

describe('Continue with Google: linking the guest’s own user', () => {
  it('keeps the pending sign-in and leaves for Google with this origin’s root as the way back', async () => {
    const { accounts, fake, local, leave } = phone();
    const result = await accounts.start('16-plus');
    expect(fake.auth.linkIdentity).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: `${ORIGIN}/`, skipBrowserRedirect: true } });
    expect(result).toEqual({ outcome: 'leaving', url: expect.stringContaining('redirect_to=https%3A%2F%2Fswipeandplay.pages.dev%2F') });
    expect(leave).toHaveBeenCalledWith(result.outcome === 'leaving' ? result.url : '');
    expect(pending(local)).toMatchObject({ step: 'link', band: 'adult', back: '/?profile=1', user: 'user-1' });
    expect(accounts.status()).toBe('leaving');
    expect(accounts.backFor()).toBe('/?profile=1');
  });

  it('the phone’s Back from Google can show this very page again: nobody is leaving any more', async () => {
    const { accounts } = phone();
    await accounts.start('16-plus');
    expect(accounts.status()).toBe('leaving');
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(accounts.status()).toBe('idle');
  });

  it('back with the code: the same user, now an account; the guest’s history, likes, challenges and reports move to it and reach the server; one line', async () => {
    const { accounts, fake, local, guest, stores } = phone({ exchange: (_code, current) => ({ id: current?.id ?? 'none', anonymous: false, name: 'Ana Lopez' }) });
    // What the guest did before signing in.
    stores.history.started('neon-metronome');
    stores.history.ended('neon-metronome', { seconds: 30, score: 12, held: true, scored: true });
    stores.reactions.set('like', 'dune-dash', true);
    stores.challenges.addSent({ game: 'neon-metronome', target: 12, id: 'chal01', issuedAt: T });
    await accounts.start('16-plus');
    const user = pending(local)?.user ?? '';

    expect(await accounts.finish({ kind: 'code', code: 'one-time' })).toEqual({ outcome: 'linked' });
    expect(fake.auth.exchangeCodeForSession).toHaveBeenCalledWith('one-time');
    // The same user id: every event, like and report under it stays.
    expect(guest.current()).toMatchObject({ kind: 'account', id: user, formerGuestId: 'guest-1', name: 'Ana' });
    expect(fake.tables.get('profiles')).toEqual([{ id: user, former_guest_id: 'guest-1', kind: 'account', age_band: 'adult', deleted_at: null }]);
    // The guest's records are the account's now, on the device and on the server.
    expect(stores.history.owner()).toBe(user);
    expect(stores.history.get('neon-metronome')).toMatchObject({ plays: 1, best: { score: 12 } });
    expect(local.getItem(historyKey('guest-1'))).toBeNull();
    const pushed = fake.callsTo('push_history', 'rpc').flatMap((call) => call.args?.p_records as { game: string }[]);
    expect(pushed.map((row) => row.game)).toContain('neon-metronome');
    expect(fake.callsTo('push_challenges', 'rpc')).not.toHaveLength(0);
    expect(fake.tables.get('likes')?.map((row) => [row.user_id, row.game])).toEqual([[user, 'dune-dash']]);
    expect(local.getItem(LINK_KEY)).toBeNull();
    // Step 36: the band the profile keeps is known on the device too (the editor's photo rule reads it).
    expect(accounts.view()).toEqual({ kind: 'account', id: user, name: 'Ana', band: 'adult' });
    expect(JSON.parse(local.getItem(ACCOUNT_KEY) ?? '{}')).toMatchObject({ id: user, name: 'Ana', band: 'adult' });
    expect(accounts.note()).toBe(ACCOUNT_NOTES.linked);
    expect(accounts.status()).toBe('idle');
  });

  it('cancelled at Google, or a failed return: still a guest, nothing lost, one line', async () => {
    const cancelled = phone();
    await cancelled.accounts.start('16-plus');
    expect(await cancelled.accounts.finish({ kind: 'error', error: 'access_denied', code: '', description: 'The user denied the request' })).toMatchObject({ outcome: 'cancelled' });
    expect(cancelled.guest.current().kind).toBe('guest');
    expect(cancelled.accounts.note()).toBe(ACCOUNT_NOTES.cancelled);
    expect(cancelled.local.getItem(LINK_KEY)).toBeNull();

    const failed = phone({ exchange: () => ({ error: { message: 'invalid flow state', code: 'flow_state_not_found' } }) });
    await failed.accounts.start('16-plus');
    expect(await failed.accounts.finish({ kind: 'code', code: 'stale' })).toMatchObject({ outcome: 'failed' });
    expect(failed.guest.current().kind).toBe('guest');
    expect(failed.accounts.note()).toBe(ACCOUNT_NOTES.failed);
  });

  it('a return nobody asked for (no pending sign-in) is ignored', async () => {
    const { accounts, fake } = phone();
    expect(await accounts.finish({ kind: 'code', code: 'stray' })).toEqual({ outcome: 'ignored' });
    expect(fake.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe('a guest’s run over the best (2026-12-28)', () => {
  const RUN = { game: 'dune-dash', score: 500, seconds: 60, at: T };
  /** @sam's 300 on Dune Dash, and a claim_best that keeps what beats it. */
  const boards: FakeSupabaseOptions['rpc'] = (fn, args) => {
    if (fn === 'records_for') return { data: [{ game: 'dune-dash', score: 300, handle: 'sam', page: false, house: false, mine: false }], status: 200 };
    if (fn === 'claim_best') return { data: { verdict: 'best', best: { game: args.p_game, score: args.p_score, handle: null, house: false, mine: true } }, status: 200 };
    return { data: 0, status: 200 };
  };

  it('is claimed once Google is linked: the result said "Sign in on your profile to hold the best score."', async () => {
    const { accounts, fake, waiting } = phone({ rpc: boards });
    waiting.keep(RUN);
    await accounts.start('16-plus');
    expect(fake.callsTo('claim_best', 'rpc'), 'a guest’s run is never claimed').toEqual([]);
    expect(await accounts.finish({ kind: 'code', code: 'one-time' })).toEqual({ outcome: 'linked' });
    await vi.waitFor(() => expect(waiting.list()).toEqual([]));
    const claims = fake.callsTo('claim_best', 'rpc');
    expect(claims.map((call) => call.args)).toEqual([{ p_game: 'dune-dash', p_score: 500, p_seconds: 60 }]);
    // The profile says "account" before the claim leaves: claim_best refuses anyone else.
    const profiled = fake.calls.findIndex((call) => call.table === 'profiles' && call.op === 'update' && call.rows?.[0]?.kind === 'account');
    expect(profiled).toBeGreaterThan(-1);
    expect(fake.calls.indexOf(claims[0]!)).toBeGreaterThan(profiled);
  });

  it('is not claimed for an account made on another device: the server knows no run of that account', async () => {
    const { accounts, fake, waiting, local } = phone({ rpc: boards, tables: { profiles: [{ id: 'acct-x', former_guest_id: 'guest-of-the-tablet', kind: 'account', age_band: 'adult' }] }, exchange: () => ({ id: 'acct-x', anonymous: false }) });
    waiting.keep(RUN);
    await accounts.start('16-plus');
    await accounts.finish(TAKEN);
    expect(await accounts.finish({ kind: 'code', code: 'second' })).toEqual({ outcome: 'merged' });
    expect(waiting.list()).toEqual([]);
    expect([...local.map.keys()].filter((key) => key.startsWith('sap:waiting-runs:'))).toEqual([]);
    expect(fake.callsTo('claim_best', 'rpc')).toEqual([]);
  });

  it('a run an account could not send goes at the next start', async () => {
    const { accounts, fake, waiting } = phone({ rpc: boards });
    await accounts.start('16-plus');
    await accounts.finish({ kind: 'code', code: 'one-time' });
    waiting.keep(RUN);
    await accounts.resume();
    await vi.waitFor(() => expect(fake.callsTo('claim_best', 'rpc')).toHaveLength(1));
  });
});

describe('the conflict: the Google identity is another device’s account', () => {
  const other = {
    profiles: [{ id: 'acct-x', former_guest_id: 'guest-of-the-tablet', kind: 'account', age_band: 'adult' }],
    likes: [{ user_id: 'acct-x', game: 'ring-of-fire', created_at: new Date(T - 86_400_000).toISOString() }],
    play_history: [{ user_id: 'acct-x', game: 'neon-metronome', first_at: new Date(T - 5 * 86_400_000).toISOString(), last_at: new Date(T - 86_400_000).toISOString(), plays: 5, seconds: 100, best_score: 40, best_at: new Date(T - 86_400_000).toISOString(), best_held: true, scored: true }],
    challenges: [{ user_id: 'acct-x', kind: 'sent', id: 'tablet1', game: 'ring-of-fire', target: 9, at: new Date(T - 86_400_000).toISOString(), issued_at: null, tries: 0, best: null, last_at: null }],
  };

  it('signs in to that account with Google and merges this phone’s data into it (nothing dropped), in one plain line', async () => {
    const { accounts, fake, local, guest, stores, leave } = phone({ tables: other, exchange: () => ({ id: 'acct-x', anonymous: false, name: 'Ana' }) });
    stores.history.started('neon-metronome');
    stores.history.ended('neon-metronome', { seconds: 20, score: 12, held: false, scored: true });
    stores.history.started('dune-dash');
    stores.reactions.set('like', 'dune-dash', true);
    await accounts.start('13-15');

    // Google says the identity is taken: the phone goes to sign in to that account instead.
    const second = await accounts.finish(TAKEN);
    expect(second).toEqual({ outcome: 'leaving', url: expect.stringContaining('https://auth.test/authorize?provider=google') });
    expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: `${ORIGIN}/`, skipBrowserRedirect: true } });
    expect(leave).toHaveBeenCalledTimes(2);
    expect(pending(local)?.step).toBe('signin');
    expect(guest.current().kind, 'still a guest until the account comes back').toBe('guest');

    expect(await accounts.finish({ kind: 'code', code: 'second' })).toEqual({ outcome: 'merged' });
    expect(guest.current()).toMatchObject({ kind: 'account', id: 'acct-x', formerGuestId: 'guest-1' });
    // The younger band wins (this phone said 13 to 15), and no deletion mark.
    expect(fake.tables.get('profiles')?.find((row) => row.id === 'acct-x')).toMatchObject({ age_band: 'teen', deleted_at: null, former_guest_id: 'guest-of-the-tablet' });
    // Step 36: and the device keeps that younger band (no pictures of its own in the editor).
    expect(accounts.view()).toMatchObject({ kind: 'account', id: 'acct-x', band: 'teen' });
    // History: the phone's games are the account's; the server's numbers win where larger (merge), the phone's only game stays.
    expect(stores.history.get('neon-metronome')).toMatchObject({ plays: 5, seconds: 100, best: { score: 40 } });
    expect(stores.history.get('dune-dash')).toMatchObject({ plays: 1 });
    expect(fake.callsTo('push_history', 'rpc').flatMap((call) => (call.args?.p_records as { game: string }[]).map((row) => row.game))).toContain('dune-dash');
    // Likes: the phone's reach the account, the account's come down.
    expect(stores.reactions.has('like', 'ring-of-fire')).toBe(true);
    expect(stores.reactions.has('like', 'dune-dash')).toBe(true);
    expect(fake.tables.get('likes')?.filter((row) => row.user_id === 'acct-x').map((row) => row.game).sort()).toEqual(['dune-dash', 'ring-of-fire']);
    expect(stores.challenges.get('sent', 'tablet1')).toMatchObject({ target: 9 });
    expect(accounts.note()).toBe(ACCOUNT_NOTES.merged);
    expect(local.getItem(LINK_KEY)).toBeNull();
  });

  it('a second refusal on the way to the account ends as a failed sign-in, the guest kept', async () => {
    const { accounts, guest } = phone();
    await accounts.start('16-plus');
    await accounts.finish(TAKEN);
    expect(await accounts.finish(TAKEN)).toMatchObject({ outcome: 'failed' });
    expect(guest.current().kind).toBe('guest');
  });
});

describe('signing out and deleting', () => {
  async function signedIn(options: FakeSupabaseOptions = {}) {
    const device = phone({ exchange: (_code, current) => ({ id: current?.id ?? 'none', anonymous: false, name: 'Ana' }), ...options });
    device.stores.history.started('neon-metronome');
    device.stores.reactions.set('like', 'dune-dash', true);
    await device.accounts.start('16-plus');
    await device.accounts.finish({ kind: 'code', code: 'one-time' });
    const id = device.guest.current().id;
    return { ...device, id };
  }

  it('sign out sends what waits, then the device starts again as a fresh guest; the account keeps its server data', async () => {
    const { accounts, fake, local, notes, restart, events, id } = await signedIn();
    local.setItem('sap:auth', '{"access_token":"x"}');
    local.setItem('sap:auth-code-verifier', 'v');
    expect(await accounts.signOut()).toEqual({ ok: true, saved: true });
    expect(events.flush).toHaveBeenCalled();
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    for (const key of [GUEST_KEY, ACCOUNT_KEY, 'sap:auth', 'sap:auth-code-verifier', 'sap:cloud', LINK_KEY, historyKey(id), reactionsKey(id), reactionsKey('guest-1')]) expect(local.getItem(key), key).toBeNull();
    expect(fake.tables.get('likes')?.map((row) => row.game), 'the account keeps its likes').toEqual(['dune-dash']);
    expect(restart).toHaveBeenCalledWith('/?profile=1');
    expect(notes.getItem(ACCOUNT_NOTE_KEY)).toBe(ACCOUNT_NOTES.signedOut);
    // The page that loads next says it once.
    const next = createAccounts({ client: null, session: null, guest: createGuestStore({ storage: memoryStorage() }), stores: () => phone().stores, notes });
    expect(next.note()).toBe(ACCOUNT_NOTES.signedOut);
    expect(notes.getItem(ACCOUNT_NOTE_KEY)).toBeNull();
  });

  it('what an earlier visit could not send goes before anything is removed, or stays (2026-12-28: it was deleted as saved)', async () => {
    // A page that opened after a failed push: the best is in the stored record, and no store holds it as pending.
    const reopened = (device: Awaited<ReturnType<typeof signedIn>>) => {
      const kept = JSON.parse(device.local.getItem(historyKey(device.id)) ?? '{}') as { games: Record<string, unknown> };
      kept.games['dune-dash'] = { first: T, last: T, plays: 1, seconds: 30, best: { score: 99, at: T } };
      device.local.setItem(historyKey(device.id), JSON.stringify(kept));
      device.stores.history.reload();
      expect(device.stores.history.pending()).toEqual([]);
      return device;
    };
    const pushed = (device: Awaited<ReturnType<typeof signedIn>>) => device.fake.callsTo('push_history', 'rpc').flatMap((call) => call.args?.p_records as { game: string; best_score?: number }[]);

    const saved = reopened(await signedIn());
    expect(await saved.accounts.signOut()).toEqual({ ok: true, saved: true });
    expect(pushed(saved).find((row) => row.game === 'dune-dash')?.best_score).toBe(99);
    expect(saved.local.getItem(historyKey(saved.id))).toBeNull();

    const unsaved = reopened(await signedIn());
    unsaved.fake.setRespond((call) => (call.table === 'push_history' ? { error: { message: 'Failed to fetch' }, status: 0 } : undefined));
    expect(await unsaved.accounts.signOut()).toEqual({ ok: true, saved: false });
    expect(unsaved.local.getItem(historyKey(unsaved.id))).toContain('"score":99');
    expect(unsaved.notes.getItem(ACCOUNT_NOTE_KEY)).toBe(ACCOUNT_NOTES.signedOutKept);
  });

  it('sign out offline keeps the unsaved games on the device (under the account) and says so', async () => {
    const { accounts, fake, local, notes, stores, id } = await signedIn();
    fake.setRespond((call) => (call.op === 'rpc' ? { error: { message: 'Failed to fetch' }, status: 0 } : undefined));
    stores.history.started('dune-dash');
    expect(await accounts.signOut()).toEqual({ ok: true, saved: false });
    expect(local.getItem(historyKey(id)), 'kept until the account signs in here again').not.toBeNull();
    expect(local.getItem(GUEST_KEY)).toBeNull();
    expect(notes.getItem(ACCOUNT_NOTE_KEY)).toBe(ACCOUNT_NOTES.signedOutKept);
  });

  it('delete my data: delete_my_data on the server, the device’s copies and its event queue go, then a fresh guest', async () => {
    const { accounts, fake, local, notes, restart, events, id, deletePhotos } = await signedIn();
    expect(await accounts.deleteMyData()).toEqual({ ok: true });
    // Step 37: the checked pictures went first, with the account's own session.
    expect(deletePhotos).toHaveBeenCalledWith(`token-${id}`);
    expect(fake.callsTo('delete_my_data', 'rpc')).toHaveLength(1);
    expect(fake.callsTo('delete_my_data', 'rpc')[0]?.user).toBe(id);
    expect(events.clear).toHaveBeenCalled();
    for (const key of [GUEST_KEY, ACCOUNT_KEY, historyKey(id), reactionsKey(id)]) expect(local.getItem(key), key).toBeNull();
    expect(restart).toHaveBeenCalledWith('/?profile=1');
    expect(notes.getItem(ACCOUNT_NOTE_KEY)).toBe(ACCOUNT_NOTES.deleted);
  });

  it('files that did not all go stop the deletion: the rows, which say whose they are, stay for the next try', async () => {
    const { accounts, fake, guest, restart, deletePhotos } = await signedIn();
    deletePhotos.mockResolvedValueOnce(false);
    expect((await accounts.deleteMyData()).ok).toBe(false);
    expect(fake.callsTo('delete_my_data', 'rpc')).toEqual([]);
    expect(guest.current().kind).toBe('account');
    expect(restart).not.toHaveBeenCalled();
    expect(accounts.status()).toBe('idle');
    expect(await accounts.deleteMyData(), 'and it can be tried again').toEqual({ ok: true });
  });

  it('a delete that fails changes nothing and says why', async () => {
    const { accounts, fake, guest, restart } = await signedIn();
    fake.setRespond((call) => (call.table === 'delete_my_data' ? { error: { message: 'Failed to fetch' }, status: 0 } : undefined));
    expect(await accounts.deleteMyData()).toEqual({ ok: false, message: 'Failed to fetch' });
    expect(guest.current().kind).toBe('account');
    expect(restart).not.toHaveBeenCalled();
    expect(accounts.status()).toBe('idle');
  });

  it('an account whose session is gone (signed out elsewhere) starts again as a guest, its copies kept', async () => {
    const { accounts, local, notes, restart, id } = await signedIn();
    accounts.lost();
    await vi.waitFor(() => expect(restart).toHaveBeenCalled());
    expect(local.getItem(ACCOUNT_KEY)).toBeNull();
    expect(local.getItem(historyKey(id))).not.toBeNull();
    expect(restart).toHaveBeenCalled();
    expect(notes.getItem(ACCOUNT_NOTE_KEY)).toBe(ACCOUNT_NOTES.lost);
  });
});

describe('firstNameOf', () => {
  it('greets with the given name, else the first word of the full name, never an email', () => {
    expect(firstNameOf({ user_metadata: { given_name: 'Ana', full_name: 'Ana Lopez' }, identities: [] })).toBe('Ana');
    expect(firstNameOf({ user_metadata: { full_name: 'Sam Lee' }, identities: [] })).toBe('Sam');
    expect(firstNameOf({ user_metadata: {}, identities: [{ identity_data: { name: 'Kai' } } as never] })).toBe('Kai');
    expect(firstNameOf({ user_metadata: { name: 'kai@example.com' }, identities: [] })).toBeUndefined();
    expect(firstNameOf(null)).toBeUndefined();
  });
});
