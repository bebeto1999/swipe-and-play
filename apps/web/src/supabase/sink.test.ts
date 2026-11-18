import { describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { createFlusher } from '../events/flusher';
import { createMemoryStore } from '../events/store';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { isAuthError, isPermanentError } from './rows';
import { createCloudSession } from './session';
import { createSupabaseSink, eventRow } from './sink';

const GUEST = 'guest-under-test';
const at = Date.UTC(2026, 10, 18, 12, 0, 0);

const play = (id: string, game = 'neon-metronome'): SapEvent => ({ v: 1, id, at, who: GUEST, session: 'sess0001', game, template: 'tap-timing', name: 'play-start', data: {} }) as SapEvent;
const open = (id: string): SapEvent => ({ v: 1, id, at, who: GUEST, session: 'sess0001', name: 'app-open', data: { visit: 'first' } }) as SapEvent;

function setup(options: Parameters<typeof fakeSupabase>[0] = {}) {
  const fake = fakeSupabase(options);
  const session = createCloudSession({ client: async () => fake.client, guestId: () => GUEST, storage: memoryKeyValue() });
  const onAuthError = vi.fn(() => session.reset());
  const onDrop = vi.fn();
  const sink = createSupabaseSink({ client: async () => fake.client, ready: () => session.ready(), onAuthError, onDrop });
  return { fake, session, sink, onAuthError, onDrop };
}

describe('eventRow', () => {
  it('is the envelope as columns: ISO time, null for an absent game and template', () => {
    expect(eventRow(play('abcdefghijkl'))).toEqual({ id: 'abcdefghijkl', v: 1, at: '2026-11-18T12:00:00.000Z', who: GUEST, session: 'sess0001', game: 'neon-metronome', template: 'tap-timing', name: 'play-start', data: {} });
    expect(eventRow(open('abcdefghijkm'))).toMatchObject({ game: null, template: null, name: 'app-open', data: { visit: 'first' } });
  });
});

describe('createSupabaseSink', () => {
  it('waits for the session, then inserts the batch in one request that ignores ids already stored', async () => {
    const { fake, sink } = setup();
    await sink.send([play('aaaaaaaaaaa1'), open('aaaaaaaaaaa2')]);
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    const inserts = fake.callsTo('events');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.op).toBe('upsert');
    expect(inserts[0]?.options).toEqual({ onConflict: 'id', ignoreDuplicates: true });
    expect(inserts[0]?.rows?.map((r) => r.id)).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2']);
    // The row's owner and received time are the server's: never sent.
    expect(Object.keys(inserts[0]?.rows?.[0] ?? {})).not.toContain('user_id');
    expect(fake.tables.get('events')?.map((r) => r.user_id)).toEqual(['user-1', 'user-1']);
  });

  it('stores a batch sent twice once (idempotent on the event id)', async () => {
    const { fake, sink } = setup();
    const batch = [play('aaaaaaaaaaa1'), play('aaaaaaaaaaa2')];
    await sink.send(batch);
    await sink.send(batch);
    expect(fake.tables.get('events')).toHaveLength(2);
    expect(fake.callsTo('events')).toHaveLength(2);
  });

  it('rejects on a failure so the flusher keeps the batch and retries it with backoff', async () => {
    const { fake, sink } = setup();
    let down = true;
    fake.setRespond((call) => (call.table === 'events' && down ? { error: { message: 'upstream down' }, status: 503 } : undefined));
    const store = createMemoryStore();
    await store.append([play('aaaaaaaaaaa1'), play('aaaaaaaaaaa2')]);
    const flusher = createFlusher({ store, sink, retryBaseMs: 20, retryMaxMs: 20 });
    try {
      const failed = await flusher.flush('manual');
      expect(failed).toMatchObject({ ok: false, sent: 0, remaining: 2, error: 'upstream down' });
      expect(flusher.status().failures).toBe(1);
      expect(flusher.status().retryAt).toBeTypeOf('number');
      expect(await store.count()).toBe(2);
      down = false;
      await vi.waitFor(() => expect(flusher.status().lastFlush).toMatchObject({ reason: 'retry', ok: true, sent: 2, remaining: 0 }));
      expect(fake.tables.get('events')).toHaveLength(2);
      expect(await store.count()).toBe(0);
    } finally {
      flusher.stop();
    }
  });

  it('rejects without a request when the session cannot be had (offline)', async () => {
    const { fake, sink } = setup();
    fake.auth.getSession.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(sink.send([play('aaaaaaaaaaa1')])).rejects.toThrow('Failed to fetch');
    expect(fake.callsTo('events')).toHaveLength(0);
  });

  it('drops only the rows the table refuses for good, and stores the rest', async () => {
    const { fake, sink, onDrop } = setup();
    fake.setRespond((call) => (call.table === 'events' && call.rows?.some((r) => r.name === 'made-up') ? { error: { message: 'violates check constraint', code: '23514' }, status: 400 } : undefined));
    const bad = { ...play('aaaaaaaaaaa2'), name: 'made-up' } as unknown as SapEvent;
    await sink.send([play('aaaaaaaaaaa1'), bad, play('aaaaaaaaaaa3')]);
    expect(fake.tables.get('events')?.map((r) => r.id)).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa3']);
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop.mock.calls[0]?.[0]).toMatchObject({ id: 'aaaaaaaaaaa2' });
  });

  it('resets the session on an auth failure and rejects', async () => {
    const { fake, sink, onAuthError, session } = setup();
    await session.ready();
    fake.setRespond((call) => (call.table === 'events' ? { error: { message: 'insert or update violates foreign key constraint', code: '23503' }, status: 409 } : undefined));
    await expect(sink.send([play('aaaaaaaaaaa1')])).rejects.toThrow('foreign key');
    expect(onAuthError).toHaveBeenCalledTimes(1);
    expect(session.user()).toBeNull();
  });

  it('sends nothing for an empty batch', async () => {
    const { fake, sink } = setup();
    await sink.send([]);
    expect(fake.calls).toHaveLength(0);
    expect(fake.auth.getSession).not.toHaveBeenCalled();
  });
});

describe('error kinds', () => {
  it('drops data and constraint errors except a missing profile', () => {
    expect(isPermanentError({ code: '23514' })).toBe(true);
    expect(isPermanentError({ code: '22P02' })).toBe(true);
    expect(isPermanentError({ code: '23503' })).toBe(false);
    expect(isPermanentError({ code: '42501' })).toBe(false);
    expect(isPermanentError({ code: 'PGRST205' })).toBe(false);
    expect(isPermanentError({})).toBe(false);
  });

  it('checks the session again on 401, a refused policy, a missing profile or a JWT error', () => {
    expect(isAuthError({ status: 401 })).toBe(true);
    expect(isAuthError({ code: '42501' })).toBe(true);
    expect(isAuthError({ code: '23503' })).toBe(true);
    expect(isAuthError({ code: 'PGRST301' })).toBe(true);
    expect(isAuthError({ code: '23514', status: 400 })).toBe(false);
    expect(isAuthError({ status: 503 })).toBe(false);
  });
});
