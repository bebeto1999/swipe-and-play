import { t } from '@sap/shared/i18n';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Tracker } from '../events/track';
import type { ReportsStore } from '../moderation/reports';
import type { HistoryStore } from '../profile/history';
import { historyKey } from '../profile/history';
import { waitingRunsKey, type WaitingRuns } from '../records/waitingRuns';
import type { ChallengesStore } from '../social/challenges';
import { challengesKey } from '../social/challenges';
import type { ReactionsStore } from '../social/reactions';
import { reactionsKey } from '../social/reactions';
import { REACTIONS_OUTBOX_KEY } from '../supabase/reactionsSync';
import { CLOUD_KEY, cloudError, type CloudSession } from '../supabase/session';
import { SUPABASE_AUTH_KEY } from '../supabase/client';
import { bandOf, isAgeBand, rememberUnderAge, underAgeOnDevice, youngerBand, type AgeBand, type AgeBracket } from './age';
import { authRedirectUrl, identityTaken, signInCancelled, type AuthReturn } from './authReturn';
import { cleanName, safeLocalStorage, type GuestStore, type KeyValueStore } from './guest';

/**
 * Accounts (step 24): a guest becomes an account without signing up. The guest already has an
 * ANONYMOUS Supabase user (step 23); "Continue with Google" LINKS a Google identity to that same user
 * (`auth.linkIdentity`, the project's "Allow manual linking"), so the user id, and with it every
 * event, like, save, report and profile row, stays. The flow:
 *
 * 1. `start(bracket)`: the age question's answer (`age.ts`): under 13 makes no account (this device
 *    remembers it; nothing is sent); otherwise the band goes on the anonymous user's profile, the
 *    pending sign-in is kept on the device (`LINK_KEY`: the band, the guest, the user, where the player
 *    was) and the browser leaves for Google (`linkIdentity` with `redirectTo` = this origin's root).
 * 2. Back from Google (`main.tsx` reads the return before the first render, `authReturn.ts`), `finish`:
 *    the one-time code becomes the session (the same user, no longer anonymous), the profile's kind
 *    becomes `account` (`former_guest_id` is untouched), the guest store's `upgrade(user)` makes the
 *    account the device's identity (`who` from now on; the guest id stays as `formerGuestId`), each
 *    store `adopt`s the guest's records (reactions, history, challenges, hidden games and queued
 *    reports) and the sync seams run (`cloud.ts` `syncAccount`): the account's history and challenges
 *    reach the server, a second device's come down. 2026-12-28: the runs that beat a best as a guest
 *    ("Sign in on your profile to hold the best score.") are the account's too, and are claimed now.
 * 3. The conflict: the Google identity already belongs to ANOTHER user (the player made an account on
 *    another device) and Supabase says `identity_already_exists`. Then the device signs in to that
 *    account with Google (`signInWithOAuth`, a second short trip) and `finish` merges this device's
 *    data into it through the same seams: the guest's records are adopted by the account (nothing is
 *    dropped: plays and time add up, the higher best wins), likes made here are pushed, the account's
 *    server likes, history and challenges come down; for likes only what the device changed offline
 *    wins over the server (the reactions' outbox). The anonymous user it leaves keeps its events, so
 *    the server knows no run of that account for the guest's bests: those are not claimed.
 *    The player is told so in one plain line.
 * 4. `signOut()`: everything waiting is sent first (the whole history and the challenges again: what an
 *    earlier visit could not send is nowhere else); the device then forgets the session, the account
 *    and the guest and starts again as a FRESH guest (a new random id and anonymous user); the
 *    account's server data stays. The account's copies on the device go when they were all saved,
 *    else they stay (keyed by the account) until it signs in here again, and the player is told.
 * 5. `deleteMyData()`: the account's files leave the bucket first (pictures, stories, moments, zips and
 *    its published games), then `public.delete_my_data()` deletes the account's rows in every user table
 *    and marks its profile deleted; the device then forgets the account's copies, signs out and starts
 *    again as a fresh guest. The auth user itself is the owner's to delete (an admin key).
 *
 * The phone seam (the owner's later choice: an SMS one-time code, staying on Supabase Auth): a second
 * entry in `SIGN_IN_PROVIDERS`, linked to the same anonymous user with `auth.updateUser({phone})` and
 * `auth.verifyOtp({phone, token, type: 'phone_change'})` (no redirect: `finish` is not needed), then
 * the same profile, upgrade and adopt steps (`completeAccount`). No phone option is shown yet.
 */
export const SIGN_IN_PROVIDERS = ['google'] as const;
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number];

/** The sign-in in progress, kept on the device across the trip to Google (`localStorage`). */
export const LINK_KEY = 'sap:link';
export const LINK_VERSION = 1;
/** A pending sign-in older than this is forgotten (the player never came back). */
export const LINK_MAX_AGE_MS = 30 * 60_000;
/** A line to say after the page starts again (sign out, delete): `sessionStorage`, read once. */
export const ACCOUNT_NOTE_KEY = 'sap:account-note';
/** How long sign out waits for the device's queues to reach the server. */
export const SIGN_OUT_FLUSH_MS = 6000;

/** The one plain lines the player is told (the app shows them under the top bar). */
export const ACCOUNT_NOTES = {
  linked: t('Signed in. Your games, bests and likes are saved to your account now.'),
  merged: t('You already had an account, so you’re signed in to it. This device’s games and likes were added to it.'),
  cancelled: t('Sign-in was cancelled. You’re still playing as a guest.'),
  failed: t('Sign-in didn’t work this time. You’re still playing as a guest, and nothing was lost.'),
  signedOut: t('Signed out. Your account keeps your games; sign in to see them again.'),
  signedOutKept: t('Signed out. Your newest games weren’t saved yet: they stay on this device until you sign in here again.'),
  deleted: t('Your data is deleted and this device is signed out.'),
  lost: t('This device was signed out of your account. Sign in to see your games again.'),
} as const;
export type AccountNote = (typeof ACCOUNT_NOTES)[keyof typeof ACCOUNT_NOTES];

/** The pending sign-in. */
export interface PendingLink {
  v: typeof LINK_VERSION;
  /** `link`: on the way to link Google to the guest's user; `signin`: on the way to the account that has it; `profile`: signed in, the profile's kind or band still to write. */
  step: 'link' | 'signin' | 'profile';
  provider: SignInProvider;
  band: AgeBand;
  /** The device's guest id when it started. */
  guest: string;
  /** The anonymous user that asked to link. */
  user: string;
  /** Where the player was (path and query): the page comes back there. */
  back: string;
  at: number;
  /** Step `profile`: the account signed in to, and whether it was another device's. */
  account?: string;
  merged?: boolean;
}

/** What the screens show. Step 36: an account's age band when the device knows it (the editor's photo rule). */
export type AccountView = { kind: 'guest' } | { kind: 'account'; id: string; name?: string; band?: AgeBand; handle?: string; avatar?: string };
export type AccountStatus = 'idle' | 'leaving' | 'finishing' | 'signing-out' | 'deleting';

export type StartResult =
  | { outcome: 'under-13' }
  | { outcome: 'leaving'; url: string }
  | { outcome: 'unavailable' }
  | { outcome: 'already' }
  | { outcome: 'failed'; message: string };

export type FinishResult = { outcome: 'linked' | 'merged' | 'cancelled' | 'failed' | 'ignored'; message?: string } | { outcome: 'leaving'; url: string };

export interface LeaveResult {
  ok: boolean;
  /** Sign out: whether everything on the device reached the server first. */
  saved?: boolean;
  message?: string;
}

/** The stores the account takes over (the app's by default). */
export interface AccountStores {
  reactions: Pick<ReactionsStore, 'adopt' | 'flush' | 'reload'>;
  history: Pick<HistoryStore, 'adopt' | 'flush' | 'reload' | 'resend'>;
  challenges: Pick<ChallengesStore, 'adopt' | 'flush' | 'reload' | 'resend'>;
  reports: Pick<ReportsStore, 'adopt' | 'flush' | 'reload'>;
  /** 2026-12-28: the runs over a best that wait to be claimed (`flush` claims them; true when none is left). */
  runs?: Pick<WaitingRuns, 'adopt' | 'drop'> & { flush(): Promise<boolean> };
}

type Removable = KeyValueStore & Partial<Pick<Storage, 'removeItem' | 'key' | 'length'>>;

export interface AccountsOptions {
  /** The Supabase client; null: accounts are not available in this build (tests, the e2e, the lint, no env). */
  client: (() => Promise<SupabaseClient>) | null;
  /** The cloud session (the anonymous user before, the account after). */
  session: CloudSession | null;
  guest: Pick<GuestStore, 'getGuest' | 'current' | 'upgrade' | 'forget'>;
  /** The stores, read when needed. */
  stores: () => AccountStores;
  /** Runs the sync seams once the account is the device's (`cloud.ts` `syncAccount`). */
  sync?: () => Promise<unknown>;
  /** The event pipeline: flushed before sign out, emptied by Delete my data. */
  events?: () => Pick<Tracker, 'flush' | 'clear'>;
  /** `localStorage` (the pending sign-in, the records). */
  storage?: Removable | null;
  /** `sessionStorage` (the line said after the page starts again). */
  notes?: Removable | null;
  /** This page's origin and where it is (path and query). */
  origin?: () => string;
  here?: () => string;
  /** Leaves for Google (`location.assign`). */
  leave?: (url: string) => void;
  /** Starts the app again after sign out or delete (`location.replace`). */
  restart?: (url: string) => void;
  now?: () => number;
  /** How long sign out waits for the queues. */
  flushMs?: number;
  /**
   * Step 37: Delete my data first deletes the account's files from the media bucket, with the session's
   * access token: its checked pictures, stories and moments, its zips and its published games
   * (`appAccounts.ts`). True only when all of them went: since 2026-12-28 anything else stops the
   * deletion, because the rows say whose the files are, and without them nobody can find the rest.
   */
  deletePhotos?: (accessToken: string) => Promise<boolean>;
}

export interface Accounts {
  /** Whether sign-in can work in this build (Supabase configured). */
  available(): boolean;
  view(): AccountView;
  status(): AccountStatus;
  /** The line to show now, if any (also the one kept across a restart). */
  note(): string | null;
  clearNote(): void;
  start(bracket: AgeBracket, provider?: SignInProvider): Promise<StartResult>;
  /** The page came back from Google with `ret` (read before the first render). */
  finish(ret: AuthReturn): Promise<FinishResult>;
  /** A start without a return: a profile write left over is done now, a stale pending sign-in forgotten. */
  resume(): Promise<void>;
  signOut(): Promise<LeaveResult>;
  deleteMyData(): Promise<LeaveResult>;
  /** The account has no session any more (signed out elsewhere): the device starts again as a guest. */
  lost(): void;
  /** Where the page should be right after a return (the pending sign-in's `back`), read before the first render. */
  backFor(): string | null;
  /** v1.1 step 3: the handle and avatar the server took (or already had) for this account, kept on the device. */
  setCreatorIdentity(handle: string, avatar: string): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

/** The first name Google gave the account (never the email): `given_name`, else the first word of the full name. */
export function firstNameOf(user: Pick<User, 'user_metadata' | 'identities'> | null | undefined): string | undefined {
  const sources: Record<string, unknown>[] = [user?.user_metadata ?? {}, ...(user?.identities ?? []).map((identity) => identity.identity_data ?? {})];
  for (const data of sources) {
    const given = cleanName(data.given_name);
    if (given) return given;
    const full = cleanName(data.full_name) ?? cleanName(data.name);
    const first = full?.split(/\s+/)[0];
    if (first && !first.includes('@')) return first;
  }
  return undefined;
}

function readPending(storage: Removable | null, now: number): PendingLink | null {
  try {
    const raw = storage?.getItem(LINK_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<PendingLink>;
    if (v.v !== LINK_VERSION || (v.step !== 'link' && v.step !== 'signin' && v.step !== 'profile') || v.provider !== 'google' || !isAgeBand(v.band)) return null;
    if (typeof v.guest !== 'string' || typeof v.user !== 'string' || typeof v.back !== 'string' || typeof v.at !== 'number') return null;
    if (now - v.at > LINK_MAX_AGE_MS && v.step !== 'profile') return null;
    return v as PendingLink;
  } catch {
    return null;
  }
}

function remove(storage: Removable | null | undefined, key: string): void {
  if (!storage) return;
  try {
    if (typeof storage.removeItem === 'function') storage.removeItem(key);
    else storage.setItem(key, '');
  } catch {
    // Storage refused: Clear everything removes every key it can.
  }
}

/** The keys of `storage` starting with `prefix`. */
function keysWith(storage: Removable | null | undefined, prefix: string): string[] {
  const keys: string[] = [];
  if (!storage || typeof storage.key !== 'function' || typeof storage.length !== 'number') return keys;
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(prefix)) keys.push(key);
    }
  } catch {
    // Unreadable storage: nothing to list.
  }
  return keys;
}

const withTimeout = <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });

/** The band on the anonymous user's profile before linking. A teen band already there stays (the table refuses to lift it). */
export async function writeAgeBand(client: SupabaseClient, user: string, band: AgeBand): Promise<void> {
  const { error, status } = await client.from('profiles').update({ age_band: band }).eq('id', user);
  if (error && error.code !== '23514') throw cloudError(error, status);
}

export function createAccounts(options: AccountsOptions): Accounts {
  const storage = options.storage === undefined ? (safeLocalStorage() as Removable | null) : options.storage;
  const notes = options.notes ?? null;
  const now = options.now ?? (() => Date.now());
  const origin = options.origin ?? (() => window.location.origin);
  const here = options.here ?? (() => `${window.location.pathname}${window.location.search}`);
  const leave = options.leave ?? ((url: string) => window.location.assign(url));
  const restart = options.restart ?? ((url: string) => window.location.replace(url));
  const flushMs = options.flushMs ?? SIGN_OUT_FLUSH_MS;
  const listeners = new Set<() => void>();
  let version = 0;
  let status: AccountStatus = 'idle';
  let note: string | null = null;

  // A line kept across a restart (sign out, delete) is said once, then forgotten.
  try {
    const kept = notes?.getItem(ACCOUNT_NOTE_KEY);
    if (kept) {
      note = kept;
      remove(notes, ACCOUNT_NOTE_KEY);
    }
  } catch {
    // No session storage: nothing was kept.
  }

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };
  const set = (next: AccountStatus, line?: string | null) => {
    status = next;
    if (line !== undefined) note = line;
    notify();
  };
  const savePending = (pending: PendingLink) => {
    try {
      storage?.setItem(LINK_KEY, JSON.stringify(pending));
    } catch {
      // Without storage the return cannot be matched: the sign-in then reads as failed, nothing is lost.
    }
  };

  // Back from Google's page with the phone's Back, some phones show this page again exactly as it was left: nobody is on the
  // way to Google any more.
  if (typeof window !== 'undefined') {
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && status === 'leaving') set('idle');
    });
  }

  // v1.1 step 3: a handle and avatar read from an account's profile while signing in, for the upgrade after it.
  const pickedIdentity = new Map<string, { handle: string; avatar: string }>();

  const view = (): AccountView => {
    const identity = options.guest.current();
    return identity.kind === 'account'
      ? {
          kind: 'account',
          id: identity.id,
          ...(identity.name ? { name: identity.name } : {}),
          ...(identity.band ? { band: identity.band } : {}),
          ...(identity.handle ? { handle: identity.handle } : {}),
          ...(identity.avatar ? { avatar: identity.avatar } : {}),
        }
      : { kind: 'guest' };
  };

  /**
   * The signed-in account's profile row: kind `account` (`former_guest_id` untouched), the younger of
   * its band and this answer (another device's account may have one), no deletion mark (an account
   * that deleted its data and signs in again starts afresh). A missing row is made. Step 36: returns
   * the band the profile now has (the device keeps it: the editor's photo rule reads it).
   */
  async function completeProfile(client: SupabaseClient, pending: PendingLink, account: string): Promise<AgeBand> {
    const read = await client.from('profiles').select('age_band, handle, avatar').eq('id', account).maybeSingle();
    // v1.1 step 3: the handle and avatar the account already has (another device picked them), kept on the device.
    const known = read.data as { handle?: unknown; avatar?: unknown } | null;
    if (typeof known?.handle === 'string' && typeof known.avatar === 'string') pickedIdentity.set(account, { handle: known.handle, avatar: known.avatar });
    if (read.error) throw cloudError(read.error, read.status);
    if (!read.data) {
      const made = await client.from('profiles').insert({ id: account, former_guest_id: pending.guest, kind: 'account' });
      if (made.error && made.error.code !== '23505') throw cloudError(made.error, made.status);
    }
    const had = (read.data as { age_band?: unknown } | null)?.age_band;
    const band = youngerBand(isAgeBand(had) ? had : null, pending.band) ?? pending.band;
    const { error, status: code } = await client.from('profiles').update({ kind: 'account', age_band: band, deleted_at: null }).eq('id', account);
    if (error) throw cloudError(error, code);
    return band;
  }

  /** Forgets the session in the client (no refresh may write it back), then on the server when it can. */
  async function forgetSession(): Promise<void> {
    if (!options.client) return;
    try {
      const client = await options.client();
      if (typeof client.auth.stopAutoRefresh === 'function') await client.auth.stopAutoRefresh();
      await withTimeout<unknown>(client.auth.signOut({ scope: 'local' }), flushMs, null);
    } catch {
      // Offline: the stored session is removed by `startOver` anyway.
    }
  }

  /** The account (the device's identity now) takes the guest's records; then the sync seams. */
  async function adoptGuest(guestId: string): Promise<void> {
    const stores = options.stores();
    stores.reactions.adopt(guestId);
    stores.history.adopt(guestId);
    stores.challenges.adopt(guestId);
    stores.reports.adopt(guestId);
    try {
      await options.sync?.();
    } catch {
      // The seams retry at the next start; the account is the device's already.
    }
  }

  /** Forgets the account on this device and starts again as a fresh guest. */
  function startOver(line: string, drop: { records: boolean }): void {
    const identity = options.guest.current();
    const account = identity.kind === 'account' ? identity : null;
    // The session and the device's links to the server.
    for (const key of keysWith(storage, SUPABASE_AUTH_KEY)) remove(storage, key);
    remove(storage, SUPABASE_AUTH_KEY);
    remove(storage, CLOUD_KEY);
    remove(storage, LINK_KEY);
    remove(storage, REACTIONS_OUTBOX_KEY);
    if (account) {
      // What the guest left behind when the account adopted it.
      remove(storage, reactionsKey(account.formerGuestId));
      remove(storage, historyKey(account.formerGuestId));
      remove(storage, challengesKey(account.formerGuestId));
      if (drop.records) {
        remove(storage, reactionsKey(account.id));
        remove(storage, historyKey(account.id));
        remove(storage, challengesKey(account.id));
        remove(storage, waitingRunsKey(account.id));
      }
    }
    options.guest.forget();
    try {
      notes?.setItem(ACCOUNT_NOTE_KEY, line);
    } catch {
      // The line is lost with the restart; the profile shows the guest state anyway.
    }
    const stores = options.stores();
    for (const store of [stores.reactions, stores.history, stores.challenges, stores.reports]) store.reload();
    restart(here());
  }

  return {
    available: () => options.client !== null,
    view,
    status: () => status,
    note: () => note,
    clearNote() {
      if (note === null) return;
      note = null;
      notify();
    },

    async start(bracket, provider = 'google') {
      const band = bandOf(bracket);
      // An under-13 answer given on this device stands (a neutral age screen does not invite a second try).
      if (band === null || underAgeOnDevice(storage)) {
        rememberUnderAge(storage, now());
        notify();
        return { outcome: 'under-13' };
      }
      if (!options.client || !options.session) return { outcome: 'unavailable' };
      if (view().kind === 'account') return { outcome: 'already' };
      set('leaving');
      try {
        const user = await options.session.ready();
        if (!user.anonymous) throw new Error('The session is not a guest’s');
        const client = await options.client();
        await writeAgeBand(client, user.id, band);
        savePending({ v: LINK_VERSION, step: 'link', provider, band, guest: options.guest.getGuest().id, user: user.id, back: here(), at: now() });
        const { data, error } = await client.auth.linkIdentity({ provider, options: { redirectTo: authRedirectUrl(origin()), skipBrowserRedirect: true } });
        if (error || !data?.url) throw error ?? new Error('No sign-in page came back');
        leave(data.url);
        return { outcome: 'leaving', url: data.url };
      } catch (problem) {
        remove(storage, LINK_KEY);
        set('idle');
        return { outcome: 'failed', message: cloudError(problem).message };
      }
    },

    async finish(ret) {
      const pending = readPending(storage, now());
      if (!pending || pending.step === 'profile' || !options.client) {
        if (pending?.step !== 'profile') remove(storage, LINK_KEY);
        return { outcome: 'ignored' };
      }
      const client = await options.client();
      set('finishing');
      const fail = (outcome: 'cancelled' | 'failed', message?: string): FinishResult => {
        remove(storage, LINK_KEY);
        set('idle', ACCOUNT_NOTES[outcome]);
        return { outcome, ...(message ? { message } : {}) };
      };

      if (ret.kind === 'error') {
        if (identityTaken(ret) && pending.step === 'link') {
          // The Google identity is another device's account: sign in to it, then merge into it.
          savePending({ ...pending, step: 'signin', at: now() });
          const { data, error } = await client.auth.signInWithOAuth({ provider: pending.provider, options: { redirectTo: authRedirectUrl(origin()), skipBrowserRedirect: true } });
          if (error || !data?.url) return fail('failed', error?.message);
          set('leaving');
          leave(data.url);
          return { outcome: 'leaving', url: data.url };
        }
        return fail(signInCancelled(ret) ? 'cancelled' : 'failed', ret.description || ret.error);
      }

      let user: User | null = null;
      try {
        if (ret.kind === 'code') {
          const { data, error } = await client.auth.exchangeCodeForSession(ret.code);
          if (error) throw error;
          user = data.user ?? data.session?.user ?? null;
        } else {
          const { data, error } = await client.auth.setSession({ access_token: ret.accessToken, refresh_token: ret.refreshToken });
          if (error) throw error;
          user = data.user ?? data.session?.user ?? null;
        }
      } catch (problem) {
        return fail('failed', cloudError(problem).message);
      }
      if (!user || user.is_anonymous === true) return fail('failed', 'The session is still a guest’s');

      const merged = user.id !== pending.user;
      savePending({ ...pending, step: 'profile', account: user.id, merged, at: now() });
      // The account is the device's identity at once (before anything asks the cloud session, which
      // then settles again on the account's session and never on a new anonymous user).
      const name = firstNameOf(user);
      options.guest.upgrade(user.id, name ? { name } : {});
      options.session?.reset();
      let profiled = true;
      try {
        const band = await completeProfile(client, pending, user.id);
        // Step 36: the band the account's profile keeps, on the device too (the editor's photo rule).
        options.guest.upgrade(user.id, { ...(name ? { name } : {}), band, ...pickedIdentity.get(user.id) });
      } catch {
        profiled = false; // written at the next start (`resume`)
      }
      // The guest's runs over a best: the same user on the server when Google was linked to it, so they are claimed now (after
      // the profile, an account's from then on; not waited for). Another account never played them, as far as the server knows.
      const { runs } = options.stores();
      if (merged) runs?.drop(pending.guest);
      else runs?.adopt(pending.guest);
      void runs?.flush();
      await adoptGuest(pending.guest);
      if (profiled) remove(storage, LINK_KEY);
      set('idle', merged ? ACCOUNT_NOTES.merged : ACCOUNT_NOTES.linked);
      return { outcome: merged ? 'merged' : 'linked' };
    },

    async resume() {
      const pending = readPending(storage, now());
      if (!pending) {
        remove(storage, LINK_KEY);
        // A run over a best that could not be sent in an earlier visit goes now (an account's only).
        if (view().kind === 'account') void options.stores().runs?.flush();
        return;
      }
      if (pending.step !== 'profile') {
        // The player came back without finishing (the browser's Back from Google): nothing to do.
        remove(storage, LINK_KEY);
        return;
      }
      const identity = options.guest.current();
      if (!options.client || !pending.account || identity.kind !== 'account' || identity.id !== pending.account) {
        remove(storage, LINK_KEY);
        return;
      }
      try {
        const band = await completeProfile(await options.client(), pending, pending.account);
        options.guest.upgrade(pending.account, { ...(identity.name ? { name: identity.name } : {}), band, ...pickedIdentity.get(pending.account) });
        remove(storage, LINK_KEY);
        notify();
        void options.stores().runs?.flush();
      } catch {
        // Offline: tried again at the next start.
      }
    },

    async signOut() {
      if (view().kind !== 'account') return { ok: false, message: 'Not signed in' };
      set('signing-out');
      const stores = options.stores();
      // Only what this visit could not send is still pending; an earlier visit's is in the records alone. All of them go
      // again (the server keeps the larger numbers), so "saved" is true and nothing unsent is removed below.
      stores.history.resend();
      stores.challenges.resend();
      const flushed = await withTimeout(
        Promise.all([stores.reactions.flush(), stores.history.flush(), stores.challenges.flush(), stores.runs?.flush() ?? true]).then((done) => done.every(Boolean)),
        flushMs,
        false,
      );
      await withTimeout(stores.reports.flush(), flushMs, false);
      if (options.events) await withTimeout<unknown>(options.events().flush('manual'), flushMs, null);
      await forgetSession();
      startOver(flushed ? ACCOUNT_NOTES.signedOut : ACCOUNT_NOTES.signedOutKept, { records: flushed });
      return { ok: true, saved: flushed };
    },

    async deleteMyData() {
      if (view().kind !== 'account') return { ok: false, message: 'Not signed in' };
      if (!options.client) return { ok: false, message: 'Not available' };
      set('deleting');
      try {
        await options.session?.ready();
        const client = await options.client();
        // Step 37: the files in the bucket first, all of them (the rows that name them go with delete_my_data).
        if (options.deletePhotos) {
          const token = (await client.auth.getSession().catch(() => null))?.data.session?.access_token;
          if (!token || !(await options.deletePhotos(token).catch(() => false))) throw new Error('The account’s files could not be deleted');
        }
        const { error, status: code } = await client.rpc('delete_my_data');
        if (error) throw cloudError(error, code);
      } catch (problem) {
        set('idle');
        return { ok: false, message: cloudError(problem).message };
      }
      await forgetSession();
      try {
        await options.events?.().clear();
      } catch {
        // What is left of the queue goes with the browser's own site data.
      }
      startOver(ACCOUNT_NOTES.deleted, { records: true });
      return { ok: true };
    },

    lost() {
      if (view().kind !== 'account') return;
      // The session is gone already; its client must not refresh or write anything back before the restart.
      void forgetSession().finally(() => startOver(ACCOUNT_NOTES.lost, { records: false }));
    },

    backFor() {
      const pending = readPending(storage, now());
      return pending && pending.step !== 'profile' ? pending.back : null;
    },

    setCreatorIdentity(handle, avatar) {
      const identity = options.guest.current();
      if (identity.kind !== 'account') return;
      options.guest.upgrade(identity.id, { handle, avatar });
      notify();
    },

    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
