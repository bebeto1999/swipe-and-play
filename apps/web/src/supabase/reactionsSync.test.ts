import { describe, expect, it } from 'vitest';
import { createReactionsStore } from '../social/reactions';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { REACTIONS_OUTBOX_KEY, createSupabaseReactionsSync } from './reactionsSync';
import { createCloudSession } from './session';

const GUEST = 'guest-under-test';
const T = Date.UTC(2026, 10, 18, 12, 0, 0);

function setup(options: Parameters<typeof fakeSupabase>[0] = {}) {
  const fake = fakeSupabase(options);
  const storage = memoryKeyValue();
  const session = createCloudSession({ client: async () => fake.client, guestId: () => GUEST, storage });
  const makeSync = () => createSupabaseReactionsSync({ client: async () => fake.client, ready: () => session.ready(), storage });
  const sync = makeSync();
  let clock = T;
  const makeStore = (s = sync) => createReactionsStore({ storage, owner: () => GUEST, now: () => (clock += 1000), sync: s });
  return { fake, storage, session, sync, makeSync, makeStore };
}

const rowsOf = (fake: ReturnType<typeof fakeSupabase>, table: string) => (fake.tables.get(table) ?? []).map((r) => r.game).sort();

describe('createSupabaseReactionsSync', () => {
  it('inserts an on and deletes an off, as the session user', async () => {
    const { fake, makeStore } = setup();
    const store = makeStore();
    store.set('like', 'neon-metronome', true);
    store.set('save', 'dune-dash', true);
    await store.flush();
    expect(rowsOf(fake, 'likes')).toEqual(['neon-metronome']);
    expect(rowsOf(fake, 'saves')).toEqual(['dune-dash']);
    const insert = fake.callsTo('likes', 'upsert')[0];
    expect(insert?.options).toEqual({ onConflict: 'user_id,game', ignoreDuplicates: true });
    expect(insert?.rows?.[0]).toEqual({ game: 'neon-metronome', created_at: new Date(T + 1000).toISOString() });

    store.set('like', 'neon-metronome', false);
    await store.flush();
    expect(rowsOf(fake, 'likes')).toEqual([]);
    const del = fake.callsTo('likes', 'delete')[0];
    expect(del?.filters).toEqual([
      { kind: 'eq', column: 'user_id', value: 'user-1' },
      { kind: 'in', column: 'game', value: ['neon-metronome'] },
    ]);
    expect(store.pending()).toEqual([]);
  });

  it('keeps a change made offline in the outbox, on the device, until the server takes it', async () => {
    const { fake, storage, makeSync, makeStore } = setup();
    fake.setRespond(() => ({ error: { message: 'Failed to fetch' }, status: 0 }));
    const store = makeStore();
    store.set('like', 'neon-metronome', true);
    expect(await store.flush()).toBe(false);
    expect(JSON.parse(storage.getItem(REACTIONS_OUTBOX_KEY) ?? '{}').changes).toEqual([{ kind: 'like', game: 'neon-metronome', on: true, at: T + 1000 }]);

    // The page closed; the next start sends the outbox first.
    fake.setRespond(undefined);
    const next = makeSync();
    expect(next.outbox()).toHaveLength(1);
    await next.reconcile(makeStore(next));
    expect(rowsOf(fake, 'likes')).toEqual(['neon-metronome']);
    expect(next.outbox()).toEqual([]);
    expect(storage.getItem(REACTIONS_OUTBOX_KEY)).toBe('');
  });

  it('fills a fresh device from the server', async () => {
    const { fake, sync, makeStore } = setup({
      session: { id: 'user-7', anonymous: true },
      tables: {
        profiles: [{ id: 'user-7', former_guest_id: GUEST, kind: 'anon' }],
        likes: [{ user_id: 'user-7', game: 'neon-metronome', created_at: '2026-11-10T10:00:00.000Z' }],
        saves: [{ user_id: 'user-7', game: 'dune-dash', created_at: '2026-11-11T10:00:00.000Z' }, { user_id: 'someone-else', game: 'rope-drop', created_at: '2026-11-11T10:00:00.000Z' }],
      },
    });
    const store = makeStore();
    const result = await sync.reconcile(store);
    expect(result).toEqual({ pushed: 0, pulled: 2 });
    expect(store.has('like', 'neon-metronome')).toBe(true);
    expect(store.list('save')).toEqual([{ game: 'dune-dash', at: Date.parse('2026-11-11T10:00:00.000Z') }]);
    expect(store.has('save', 'rope-drop')).toBe(false);
    expect(fake.callsTo('likes', 'upsert')).toHaveLength(0);
  });

  it('lets an un-like made offline win over the server copy', async () => {
    const { fake, sync, storage, makeStore } = setup({
      session: { id: 'user-7', anonymous: true },
      tables: { profiles: [{ id: 'user-7', former_guest_id: GUEST, kind: 'anon' }], likes: [{ user_id: 'user-7', game: 'neon-metronome', created_at: '2026-11-10T10:00:00.000Z' }] },
    });
    // The device had the like, then took it back while offline (the outbox holds the off).
    storage.setItem(REACTIONS_OUTBOX_KEY, JSON.stringify({ v: 1, changes: [{ kind: 'like', game: 'neon-metronome', on: false, at: T }] }));
    const store = makeStore();
    await sync.reconcile(store);
    expect(rowsOf(fake, 'likes')).toEqual([]);
    expect(store.has('like', 'neon-metronome')).toBe(false);
  });

  it('pushes what only the device has (liked before the sync existed)', async () => {
    const { fake, storage, makeSync, makeStore } = setup();
    const local = createReactionsStore({ storage, owner: () => GUEST, now: () => T, sync: null });
    local.set('like', 'neon-metronome', true);
    local.set('save', 'neon-metronome', true);
    const sync = makeSync();
    const result = await sync.reconcile(makeStore(sync));
    expect(result).toEqual({ pushed: 2, pulled: 0 });
    expect(rowsOf(fake, 'likes')).toEqual(['neon-metronome']);
    expect(rowsOf(fake, 'saves')).toEqual(['neon-metronome']);
  });

  it('never lets what was read overwrite a change still pending on the device', async () => {
    const { fake, sync, makeStore } = setup({
      session: { id: 'user-7', anonymous: true },
      tables: { profiles: [{ id: 'user-7', former_guest_id: GUEST, kind: 'anon' }], likes: [{ user_id: 'user-7', game: 'neon-metronome', created_at: '2026-11-10T10:00:00.000Z' }] },
    });
    const store = makeStore();
    store.merge({ like: { 'neon-metronome': T }, save: {} });
    // The player un-likes the game while the start's merge is reading the server (which still has it).
    let tapped = false;
    fake.setRespond((call) => {
      if (call.table === 'likes' && call.op === 'select' && !tapped) {
        tapped = true;
        store.set('like', 'neon-metronome', false);
      }
      return undefined;
    });
    await sync.reconcile(store);
    await store.flush();
    expect(tapped).toBe(true);
    expect(store.has('like', 'neon-metronome')).toBe(false);
    expect(rowsOf(fake, 'likes')).toEqual([]);
  });
});
