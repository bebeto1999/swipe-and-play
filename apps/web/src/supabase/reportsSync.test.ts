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

  it('part 6: a moment report goes in reports.moment, with no game and no creator', () => {
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    expect(reportRow({ id: 'report000003', game: `moment:${id}`, reason: 'scary', at: T })).toEqual({ id: 'report000003', game: null, moment: id, reason: 'scary', note: null, created_at: '2026-11-18T12:00:00.000Z' });
    // Not a moment id: a game id as before.
    expect(reportRow({ id: 'report000004', game: 'moment:nope', reason: 'other', at: T }).game).toBe('moment:nope');
  });

  it('part 2: a teaser report goes in reports.teaser, with no game, creator or moment', () => {
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff';
    expect(reportRow({ id: 'report000005', game: `teaser:${id}`, reason: 'hateful', at: T })).toEqual({ id: 'report000005', game: null, teaser: id, reason: 'hateful', note: null, created_at: '2026-11-18T12:00:00.000Z' });
    expect(reportRow({ id: 'report000006', game: 'teaser:nope', reason: 'other', at: T }).game).toBe('teaser:nope');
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

describe('createSupabaseReportsSync and the server’s daily limit (step 33)', () => {
  it('drops a report the server refuses for the day (23514), stores the others, and keeps every game hidden here', async () => {
    const { fake, store } = setup();
    // Offline while the three are reported, so the next flush sends them as one batch.
    fake.setRespond((call) => (call.table === 'reports' ? { error: { message: 'Failed to fetch' }, status: 0 } : undefined));
    store.report('dune-dash', 'broken');
    store.report('rope-drop', 'other');
    store.report('moon-hop', 'scary');
    expect(await store.flush()).toBe(false);
    expect(store.queue()).toHaveLength(3);
    const refused: string[] = [];
    fake.setRespond((call) => {
      if (call.table !== 'reports' || !call.rows?.some((row) => row.game === 'rope-drop')) return undefined;
      refused.push(call.rows.map((row) => String(row.game)).join(','));
      return { error: { message: 'report limit: at most 10 reports a day per player', code: '23514' }, status: 400 };
    });
    expect(await store.flush()).toBe(true);
    expect(store.queue()).toEqual([]);
    expect(refused).toEqual(['dune-dash,rope-drop,moon-hop', 'rope-drop']);
    expect((fake.tables.get('reports') ?? []).map((row) => row.game)).toEqual(['dune-dash', 'moon-hop']);
    for (const game of ['dune-dash', 'rope-drop', 'moon-hop']) expect(store.isHidden(game)).toBe(true);
  });
});
