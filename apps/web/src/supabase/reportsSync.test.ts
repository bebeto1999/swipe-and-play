import { describe, expect, it } from 'vitest';
import { createReportsStore } from '../moderation/reports';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { createSupabaseReportsSync, reportRow } from './reportsSync';
import { createCloudSession } from './session';

const GUEST = 'guest-under-test';
const T = Date.UTC(2026, 10, 18, 12, 0, 0);

function setup() {
  const fake = fakeSupabase();
  const storage = memoryKeyValue();
  const session = createCloudSession({ client: async () => fake.client, guestId: () => GUEST, storage });
  const sync = createSupabaseReportsSync({ client: async () => fake.client, ready: () => session.ready() });
  let n = 0;
  const store = createReportsStore({ storage, owner: () => GUEST, now: () => T, id: () => `report00000${(n += 1)}`, sync });
  return { fake, store };
}

describe('createSupabaseReportsSync', () => {
  it('maps a queued report to its row (no reporter: the server sets it)', () => {
    expect(reportRow({ id: 'report000001', game: 'dune-dash', reason: 'broken', note: 'it freezes', at: T })).toEqual({ id: 'report000001', game: 'dune-dash', reason: 'broken', note: 'it freezes', created_at: '2026-11-18T12:00:00.000Z' });
    expect(reportRow({ id: 'report000002', game: 'dune-dash', reason: 'other', at: T }).note).toBeNull();
  });

  it('stores the queue, keyed on the report id, and the device drops what was sent', async () => {
    const { fake, store } = setup();
    store.report('dune-dash', 'broken', 'it freezes');
    expect(await store.flush()).toBe(true);
    expect(store.queue()).toEqual([]);
    expect(store.isHidden('dune-dash')).toBe(true);
    const insert = fake.callsTo('reports', 'upsert')[0];
    expect(insert?.options).toEqual({ onConflict: 'id', ignoreDuplicates: true });
    expect(fake.tables.get('reports')).toEqual([{ id: 'report000001', game: 'dune-dash', reason: 'broken', note: 'it freezes', created_at: '2026-11-18T12:00:00.000Z', reporter: 'user-1' }]);
  });

  it('keeps the queue when the server cannot be reached, and a resend is stored once', async () => {
    const { fake, store } = setup();
    fake.setRespond((call) => (call.table === 'reports' ? { error: { message: 'Failed to fetch' }, status: 0 } : undefined));
    store.report('dune-dash', 'scary');
    expect(await store.flush()).toBe(false);
    expect(store.queue()).toHaveLength(1);
    fake.setRespond(undefined);
    expect(await store.flush()).toBe(true);
    expect(await store.flush()).toBe(true);
    expect(fake.tables.get('reports')).toHaveLength(1);
  });
});
