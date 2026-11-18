import { describe, expect, it } from 'vitest';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import { CLOUD_KEY, createCloudSession } from './session';

const GUEST = '2f1c7a52-8f3e-4c55-9d7e-1a2b3c4d5e6f';

function setup(options: Parameters<typeof fakeSupabase>[0] = {}, guest = GUEST) {
  const fake = fakeSupabase(options);
  const storage = memoryKeyValue();
  const make = () => createCloudSession({ client: async () => fake.client, guestId: () => guest, storage });
  return { fake, storage, make, session: make() };
}

describe('createCloudSession', () => {
  it('signs in anonymously once and makes the profile row with the guest id', async () => {
    const { fake, session, storage } = setup();
    const user = await session.ready();
    expect(user).toEqual({ id: 'user-1', guest: GUEST, anonymous: true });
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(fake.callsTo('profiles', 'insert')[0]?.rows).toEqual([{ id: 'user-1', former_guest_id: GUEST, kind: 'anon' }]);
    expect(JSON.parse(storage.getItem(CLOUD_KEY) ?? '{}')).toMatchObject({ user: 'user-1', guest: GUEST });
    expect(session.user()).toEqual(user);
  });

  it('shares one sign-in between concurrent callers and reuses it after', async () => {
    const { fake, session } = setup();
    const [a, b] = await Promise.all([session.ready(), session.ready()]);
    expect(a).toEqual(b);
    await session.ready();
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(fake.auth.getSession).toHaveBeenCalledTimes(1);
    expect(fake.callsTo('profiles')).toHaveLength(1);
  });

  it('reuses the stored session on the next start without a request', async () => {
    const { fake, make } = setup();
    await make().ready();
    const before = fake.calls.length;
    const again = await make().ready();
    expect(again).toEqual({ id: 'user-1', guest: GUEST, anonymous: true });
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(fake.calls.length).toBe(before);
  });

  it('checks the profile once when the mapping is not on the device, and keeps the user', async () => {
    const { fake, session, storage } = setup({ session: { id: 'user-9', anonymous: true }, tables: { profiles: [{ id: 'user-9', former_guest_id: GUEST, kind: 'anon' }] } });
    const user = await session.ready();
    expect(user.id).toBe('user-9');
    expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(fake.callsTo('profiles', 'select')).toHaveLength(1);
    expect(JSON.parse(storage.getItem(CLOUD_KEY) ?? '{}')).toMatchObject({ user: 'user-9', guest: GUEST });
  });

  it('makes the missing profile row for a stored session', async () => {
    const { fake, session } = setup({ session: { id: 'user-9', anonymous: true } });
    expect((await session.ready()).id).toBe('user-9');
    expect(fake.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(fake.callsTo('profiles', 'insert')[0]?.rows).toEqual([{ id: 'user-9', former_guest_id: GUEST, kind: 'anon' }]);
  });

  it('signs out a session made for another guest and makes a new user for this one', async () => {
    const { fake, session } = setup({ session: { id: 'user-9', anonymous: true }, tables: { profiles: [{ id: 'user-9', former_guest_id: 'old-guest', kind: 'anon' }] } });
    const user = await session.ready();
    expect(fake.auth.signOut).toHaveBeenCalledTimes(1);
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(user).toEqual({ id: 'user-1', guest: GUEST, anonymous: true });
  });

  it('rejects when the sign-in fails, and tries again on the next call', async () => {
    const { fake, session } = setup();
    fake.auth.signInAnonymously.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: 'offline', status: 0 } });
    await expect(session.ready()).rejects.toThrow('offline');
    expect(session.user()).toBeNull();
    expect((await session.ready()).id).toBe('user-1');
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it('keeps the new user when only the profile row failed, and makes the row next time', async () => {
    const { fake, session } = setup();
    let fail = true;
    fake.setRespond((call) => (call.table === 'profiles' && call.op === 'insert' && fail ? { error: { message: 'relation "profiles" does not exist', code: '42P01' }, status: 404 } : undefined));
    await expect(session.ready()).rejects.toThrow('does not exist');
    fail = false;
    const user = await session.ready();
    expect(user.id).toBe('user-1');
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('checks again after reset', async () => {
    const { fake, session } = setup();
    await session.ready();
    session.reset();
    expect(session.user()).toBeNull();
    await session.ready();
    expect(fake.auth.getSession).toHaveBeenCalledTimes(2);
    expect(fake.callsTo('profiles', 'select')).toHaveLength(1);
    expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
});
