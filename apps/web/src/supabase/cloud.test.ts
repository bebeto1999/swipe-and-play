import { describe, expect, it } from 'vitest';
import { createReportsStore } from '../moderation/reports';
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
