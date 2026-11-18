import type { SupabaseClient } from '@supabase/supabase-js';
import type { KeyValueStore } from '../identity/guest';

/**
 * The guest's anonymous Supabase session (step 23).
 *
 * The device's guest id (`identity/guest.ts`, `sap:guest`) stays the stable local id: it is still
 * the `who` of every event and the owner of the device's likes, saves, history and reports. The
 * Supabase user is only how the server knows the requests are this guest's: `ready()` makes sure
 * there is a session (`signInAnonymously` once, then the stored one) and that the user's row in
 * `profiles` exists with `former_guest_id` = the guest id, the mapping step 24 merges by. The
 * guest store's `upgrade()` is NOT called for an anonymous session: an anonymous user is not an
 * account, and `who` must not change under the device's records; step 24 calls it when a real
 * sign-in (Google) is linked to this same user. Step 24: an account's session is kept as it is (its profile
 * may name another device's guest), and a device signed in to an account never gets an anonymous user
 * under it (`ACCOUNT_SIGNED_OUT`).
 *
 * The mapping is kept on the device too (`CLOUD_KEY`, `{v, user, guest}`), written only once the
 * profile row exists, so a normal start costs no request at all. A stored session made for ANOTHER
 * guest (the guest was rotated by Settings' "Clear everything", which also removes `sap:auth`, so
 * this is a belt-and-braces check) is signed out and a new anonymous user is made: nothing links the
 * old guest to the new one.
 */
export const CLOUD_KEY = 'sap:cloud';
export const CLOUD_VERSION = 1;

/** The session user and the guest it was made for. */
export interface CloudUser {
  id: string;
  guest: string;
  anonymous: boolean;
}

export interface CloudSession {
  /** The session, made or checked once and then reused; rejects (and the next call tries again) when it cannot be had. */
  ready(): Promise<CloudUser>;
  /** The user `ready()` settled on, or null. */
  user(): CloudUser | null;
  /** Forgets what `ready()` settled on (an auth failure later): the next `ready()` checks the session and the profile again. */
  reset(): void;
}

export interface CloudSessionOptions {
  /** The client (loaded on first use). */
  client: () => Promise<SupabaseClient>;
  /** The device's guest id. */
  guestId: () => string;
  /** Where the mapping is kept: the page's `localStorage` by default, null for memory only. */
  storage?: KeyValueStore | null;
  /**
   * Step 24: the device's account id while it is signed in (null: a guest). An account's session is
   * never replaced by an anonymous one: when it is gone (signed out elsewhere, revoked) `ready()`
   * rejects with `ACCOUNT_SIGNED_OUT` and the app signs the device out (`identity/account.ts`).
   */
  account?: () => string | null;
}

/** Step 24: `ready()` rejects with this code when the device's account has no session any more. */
export const ACCOUNT_SIGNED_OUT = 'account_signed_out';

/** An error from Supabase with its code (a Postgres SQLSTATE, a PostgREST `PGRST...` code) when it has one. */
export class CloudError extends Error {
  readonly code?: string;
  readonly status?: number;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'CloudError';
    if (code !== undefined) this.code = code;
    if (status !== undefined) this.status = status;
  }
}

/** A Supabase error object (or anything thrown) as a `CloudError`. */
export function cloudError(error: unknown, status?: number): CloudError {
  if (error instanceof CloudError) return error;
  if (error && typeof error === 'object') {
    const e = error as { message?: unknown; code?: unknown; status?: unknown };
    const code = typeof e.code === 'string' && e.code ? e.code : undefined;
    const known = typeof e.status === 'number' ? e.status : status;
    return new CloudError(typeof e.message === 'string' && e.message ? e.message : 'Supabase request failed', code, known);
  }
  return new CloudError(String(error), undefined, status);
}

function defaultStorage(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

interface Mapping {
  user: string;
  guest: string;
}

function readMapping(storage: KeyValueStore | null): Mapping | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CLOUD_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown>;
    return typeof value.user === 'string' && typeof value.guest === 'string' ? { user: value.user, guest: value.guest } : null;
  } catch {
    return null;
  }
}

export function createCloudSession(options: CloudSessionOptions): CloudSession {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  let memory: Mapping | null = null;
  let settled: CloudUser | null = null;
  let pending: Promise<CloudUser> | null = null;

  const mapping = (): Mapping | null => memory ?? readMapping(storage);
  const remember = (map: Mapping | null) => {
    memory = map;
    if (!storage) return;
    try {
      if (map) storage.setItem(CLOUD_KEY, JSON.stringify({ v: CLOUD_VERSION, ...map }));
      else storage.setItem(CLOUD_KEY, '');
    } catch {
      // Quota or a private window: the mapping lives in memory, and the next start checks the profile once.
    }
  };

  async function createProfile(client: SupabaseClient, user: { id: string; anonymous: boolean }, guest: string): Promise<void> {
    const { error, status } = await client.from('profiles').insert({ id: user.id, former_guest_id: guest, kind: user.anonymous ? 'anon' : 'account' });
    // A duplicate means the row is there already (another tab made it): checked by the caller.
    if (error && error.code !== '23505') throw cloudError(error, status);
  }

  async function signIn(client: SupabaseClient, guest: string): Promise<CloudUser> {
    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user) throw cloudError(error ?? new Error('No user came back from the anonymous sign-in'));
    const user = { id: data.user.id, anonymous: data.user.is_anonymous === true };
    await createProfile(client, user, guest);
    remember({ user: user.id, guest });
    return { ...user, guest };
  }

  async function establish(): Promise<CloudUser> {
    const client = await options.client();
    const guest = options.guestId();
    const account = options.account?.() ?? null;
    const { data, error } = await client.auth.getSession();
    if (error) throw cloudError(error);
    const sessionUser = data.session?.user;
    // Step 24: a signed-in device keeps its account's session or none (never a new anonymous user under it).
    if (account && (!sessionUser || sessionUser.is_anonymous === true || sessionUser.id !== account)) {
      throw new CloudError('This device is no longer signed in to its account', ACCOUNT_SIGNED_OUT);
    }
    if (!sessionUser) return signIn(client, guest);

    const user = { id: sessionUser.id, anonymous: sessionUser.is_anonymous === true };
    // Step 24: an account's session on a device that is not signed in to it (a refresh wrote it back
    // after a sign out) is never a guest's: it is signed out here and the guest gets its own user.
    if (!user.anonymous && account !== user.id) {
      await client.auth.signOut({ scope: 'local' });
      remember(null);
      return signIn(client, guest);
    }
    const known = mapping();
    if (known && known.user === user.id && known.guest === guest) return { ...user, guest };

    // A session whose mapping is not on the device: ask the server which guest the user was made for.
    const read = await client.from('profiles').select('former_guest_id').eq('id', user.id).maybeSingle();
    if (read.error) throw cloudError(read.error, read.status);
    const row = read.data as { former_guest_id: string | null } | null;
    // Step 24: the device's own account is the player's whoever's guest it grew from (an account signed
    // in on a second device names the FIRST device's guest).
    if (row && (row.former_guest_id === guest || !user.anonymous)) {
      remember({ user: user.id, guest });
      return { ...user, guest };
    }
    if (!row) {
      try {
        await createProfile(client, user, guest);
        remember({ user: user.id, guest });
        return { ...user, guest };
      } catch (problem) {
        // The user is gone on the server (a foreign key violation): start over below.
        if (cloudError(problem).code !== '23503') throw problem;
      }
    }
    // Another guest's session (or a user the server no longer has): a new anonymous user for this guest.
    await client.auth.signOut({ scope: 'local' });
    remember(null);
    return signIn(client, guest);
  }

  return {
    ready() {
      if (settled) return Promise.resolve(settled);
      pending ??= establish().then(
        (user) => {
          settled = user;
          pending = null;
          return user;
        },
        (error: unknown) => {
          pending = null;
          throw cloudError(error);
        },
      );
      return pending;
    },
    user: () => settled,
    reset() {
      settled = null;
      pending = null;
      remember(null);
    },
  };
}
