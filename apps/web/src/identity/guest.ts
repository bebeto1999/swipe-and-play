/**
 * Who is playing (step 15): a guest before there are accounts. On the first visit the app creates a
 * random guest id (`crypto.randomUUID()`), keeps it in `localStorage` under `GUEST_KEY` and stamps it
 * on every entry of the perf/event ring (`who`) so step 16 can attribute events. Nothing personal is
 * kept: no name, no email, no device fingerprint, just the random id and when it was made. Where
 * storage is unavailable (a private window that refuses it, blocked site data) the id lives in memory
 * for the page's life and a reload makes a new one.
 *
 * Step 24 (Supabase anonymous sessions upgraded to Google) calls `upgrade(accountId)` once the
 * account exists: the account becomes the current identity (`who` is then the account id) and keeps
 * the guest id as `formerGuestId`, so the server can merge the events the guest sent before signing
 * in. The guest record itself stays in storage (a later sign-out can fall back to it).
 */

export const GUEST_KEY = 'sap:guest';
export const ACCOUNT_KEY = 'sap:account';

export interface GuestIdentity {
  /** A random UUID, made on the first visit. */
  id: string;
  /** When the guest id was made, ISO 8601. */
  createdAt: string;
  kind: 'guest';
}

export interface AccountIdentity {
  /** The account's id (step 24: the Supabase user id). */
  id: string;
  /** When the guest this account grew from was made, ISO 8601. */
  createdAt: string;
  /** When the guest was upgraded, ISO 8601. */
  upgradedAt: string;
  /** The guest id the account replaced: the key to merge its earlier events. */
  formerGuestId: string;
  /** Step 24: the account's first name as Google gave it, kept on this device only (the profile's greeting); absent when there is none. */
  name?: string;
  /**
   * Step 36: the account's age band as its profile on the server says (`profiles.age_band`: `teen` 13 to
   * 15, `adult` 16 and over), kept here so the editor knows who may use their own pictures; absent until
   * the device has read it (a sign-in writes it, the editor reads it again).
   */
  band?: 'teen' | 'adult';
  /** v1.1 step 3: the account's creator handle and library avatar, as its profile on the server says (absent until picked). */
  handle?: string;
  avatar?: string;
  kind: 'account';
}

/** Step 24: what the device keeps about an account beside its id. */
export interface AccountDetails {
  /** The first name to greet the player with (never the email). */
  name?: string;
  /** Step 36: the age band the server keeps for the account. */
  band?: 'teen' | 'adult';
  /** v1.1 step 3: the handle and avatar the server keeps (undefined: keep the known ones; null: none). */
  handle?: string | null;
  avatar?: string | null;
}

const isBand = (value: unknown): value is 'teen' | 'adult' => value === 'teen' || value === 'adult';
const isHandleText = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9_]{3,20}$/.test(value);
const isAvatarText = (value: unknown): value is string => typeof value === 'string' && /^[a-z]+(-[a-z]+)?$/.test(value) && value.length <= 24;

export type Identity = GuestIdentity | AccountIdentity;

/** The part of `Storage` the store uses (tests pass a fake). */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

export interface GuestStoreOptions {
  /** Where the identity is kept: the page's `localStorage` when omitted, null for memory only. */
  storage?: KeyValueStore | null;
  now?: () => number;
  randomId?: () => string;
}

export interface GuestStore {
  /** The guest, made and stored on the first call; the same one afterwards. */
  getGuest(): GuestIdentity;
  /** The account after `upgrade`, else the guest. */
  current(): Identity;
  /** The id stamped on events: `current().id`. */
  who(): string;
  /** Step 24's hook: the account `accountId` becomes the current identity, keeping the guest id as `formerGuestId` (and the first name in `details`). */
  upgrade(accountId: string, details?: AccountDetails): AccountIdentity;
  /** Whether the identity is in storage (false: memory only, gone on reload). */
  persisted(): boolean;
  /** Step 16: whether this store made the guest (none was stored: a first visit on this device, as far as it can tell). */
  isNew(): boolean;
  /**
   * Step 32, Settings' "Clear everything on this device": the stored guest (and an account link) go,
   * and this store hands out a NEW random id kept in memory only, never stored, so the page that loads
   * next makes a fresh guest of its own (a first visit). The guest id is rotated: nothing links the
   * old id to the new one.
   */
  forget(): void;
}

/** The page's `localStorage`, or null where reading it throws (blocked site data) or it is missing. */
export function safeLocalStorage(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * A random RFC 4122 version 4 UUID. `crypto.randomUUID` only exists in secure contexts (https,
 * localhost); a phone on the LAN over http gets one built from `getRandomValues`.
 */
export function randomGuestId(cryptoImpl: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> | undefined = globalThis.crypto): string {
  if (typeof cryptoImpl?.randomUUID === 'function') return cryptoImpl.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof cryptoImpl?.getRandomValues === 'function') cryptoImpl.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const isText = (value: unknown, max = 128): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

function read<T>(storage: KeyValueStore | null, key: string, parse: (value: Record<string, unknown>) => T | null): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? parse(value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function write(storage: KeyValueStore | null, key: string, value: object): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // quota, a private window: the identity stays in memory
  }
}

const parseGuest = (v: Record<string, unknown>): GuestIdentity | null => (isText(v.id) && isText(v.createdAt, 40) ? { id: v.id, createdAt: v.createdAt, kind: 'guest' } : null);

/** A first name fit to show: control characters out, trimmed, at most 40 characters; undefined when nothing is left. */
export function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = [...value].filter((ch) => ch >= ' ' && ch !== '\u007f').join('').trim().slice(0, 40).trim();
  return name ? name : undefined;
}

const parseAccount = (v: Record<string, unknown>): AccountIdentity | null => {
  if (!(isText(v.id) && isText(v.createdAt, 40) && isText(v.upgradedAt, 40) && isText(v.formerGuestId))) return null;
  const name = cleanName(v.name);
  return {
    id: v.id,
    createdAt: v.createdAt,
    upgradedAt: v.upgradedAt,
    formerGuestId: v.formerGuestId,
    ...(name ? { name } : {}),
    ...(isBand(v.band) ? { band: v.band } : {}),
    ...(isHandleText(v.handle) ? { handle: v.handle } : {}),
    ...(isAvatarText(v.avatar) ? { avatar: v.avatar } : {}),
    kind: 'account',
  };
};

export function createGuestStore(options: GuestStoreOptions = {}): GuestStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const now = options.now ?? (() => Date.now());
  const randomId = options.randomId ?? (() => randomGuestId());
  let guest: GuestIdentity | null = null;
  let account: AccountIdentity | null | undefined;
  let stored = false;
  let made = false;
  // After `forget()`: new ids live in memory only (the next page load stores its own).
  let forgotten = false;

  const getGuest = (): GuestIdentity => {
    if (guest) return guest;
    if (forgotten) {
      made = true;
      stored = false;
      guest = { id: randomId(), createdAt: new Date(now()).toISOString(), kind: 'guest' };
      return guest;
    }
    const found = read(storage, GUEST_KEY, parseGuest);
    if (found) {
      guest = found;
      stored = true;
      return guest;
    }
    made = true;
    guest = { id: randomId(), createdAt: new Date(now()).toISOString(), kind: 'guest' };
    stored = write(storage, GUEST_KEY, { id: guest.id, createdAt: guest.createdAt });
    return guest;
  };

  const current = (): Identity => {
    if (account === undefined && !forgotten) {
      const found = read(storage, ACCOUNT_KEY, parseAccount);
      account = found;
    }
    return account ?? getGuest();
  };

  return {
    getGuest,
    current,
    who: () => current().id,
    upgrade(accountId, details = {}) {
      if (!isText(accountId)) throw new Error('upgrade() needs the account id');
      const from = getGuest();
      const existing = current();
      const same = existing.kind === 'account' && existing.id === accountId ? existing : null;
      const name = cleanName(details.name) ?? same?.name;
      // Step 36: the band the server keeps; an upgrade that does not say keeps the one known.
      const band = isBand(details.band) ? details.band : same?.band;
      // v1.1 step 3: the handle and avatar likewise (null clears them).
      const handle = details.handle === null ? undefined : isHandleText(details.handle) ? details.handle : same?.handle;
      const avatar = details.avatar === null ? undefined : isAvatarText(details.avatar) ? details.avatar : same?.avatar;
      if (same && same.name === name && same.band === band && same.handle === handle && same.avatar === avatar) return same;
      const next: AccountIdentity = {
        id: accountId,
        createdAt: from.createdAt,
        upgradedAt: same ? same.upgradedAt : new Date(now()).toISOString(),
        formerGuestId: existing.kind === 'account' ? existing.formerGuestId : from.id,
        ...(name ? { name } : {}),
        ...(band ? { band } : {}),
        ...(handle ? { handle } : {}),
        ...(avatar ? { avatar } : {}),
        kind: 'account',
      };
      account = next;
      write(storage, ACCOUNT_KEY, {
        id: next.id,
        createdAt: next.createdAt,
        upgradedAt: next.upgradedAt,
        formerGuestId: next.formerGuestId,
        ...(name ? { name } : {}),
        ...(band ? { band } : {}),
        ...(handle ? { handle } : {}),
        ...(avatar ? { avatar } : {}),
      });
      return next;
    },
    persisted() {
      getGuest();
      return stored;
    },
    isNew() {
      getGuest();
      return made;
    },
    forget() {
      const removable = storage as (KeyValueStore & Partial<Pick<Storage, 'removeItem'>>) | null;
      for (const key of [GUEST_KEY, ACCOUNT_KEY]) {
        try {
          if (removable?.removeItem) removable.removeItem(key);
          else removable?.setItem(key, ''); // an empty record reads as none
        } catch {
          // Storage refused: the record may stay; Clear everything removes every key it can.
        }
      }
      forgotten = true;
      guest = null;
      account = null;
      stored = false;
    },
  };
}

// The app's one store, made on first use (nothing touches storage at import time).
let appStore: GuestStore | null = null;
const store = (): GuestStore => (appStore ??= createGuestStore());

/** The visitor's guest identity: `{ id, createdAt, kind: 'guest' }`, made and stored on the first visit. */
export const getGuest = (): GuestIdentity => store().getGuest();
/** The guest id alone. */
export const getGuestId = (): string => store().getGuest().id;
/** The account after `upgrade`, else the guest. */
export const currentIdentity = (): Identity => store().current();
/** The id every event carries (`who`): the guest id until step 24's upgrade, the account id after it. */
export const who = (): string => store().who();
/** Whether this page load made the guest (step 16: `app-open` tells a first visit from a return). */
export const isNewGuest = (): boolean => store().isNew();
/**
 * Step 24's hook, called once the visitor's account exists (a Supabase anonymous session upgraded to
 * Google): the account becomes the current identity and keeps the guest id as `formerGuestId`.
 */
export const upgrade = (accountId: string, details?: AccountDetails): AccountIdentity => store().upgrade(accountId, details);
/** Step 24: the app's guest store itself (the account code upgrades and forgets through it). */
export const appGuestStore = (): GuestStore => store();
/** Step 32's "Clear everything": the app's guest is forgotten (see `GuestStore.forget`); reload the page next. */
export const forgetGuest = (): void => store().forget();
