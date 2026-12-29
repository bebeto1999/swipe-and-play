import { challengeOutcome, isChallengeGame, isChallengeTarget, type Challenge, type ChallengeOutcome } from '@sap/shared';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * Friend challenges kept on the device (step 31), local-first like the likes and saves of step 29 and
 * the history of step 30: the challenges this player SENT (the link handed on: game, target, when) and
 * RECEIVED (a friend's link opened here: game, target, when it was made and opened, how many runs were
 * played against it, the best of them), per owner (the guest id today, the account id after step 24).
 * The profile's Challenges list reads it, newest first, with the outcome of a received one. A sent
 * challenge has no outcome here: the friend's runs are on the friend's device, and only the server
 * (after step 23) could tell.
 *
 * Nothing here talks to a server: `ChallengesSync` is the seam steps 23 and 24 implement (an upsert of
 * `(owner, kind, id)`, idempotent: the earlier `at`, the larger `tries`, the higher `best`), `adopt` the
 * hook step 24 calls after `upgrade()`. Storage: `challengesKey(owner)` (`sap:challenges:<owner>`), JSON
 * `{ v: 1, sent: { [id]: { game, target, at } }, received: { [id]: { game, target, issuedAt, at, tries,
 * best?, last? } } }`, the newest `CHALLENGES_MAX` of each by `at`; memory where storage refuses.
 * Nothing about the friend is kept (a challenge has no sender): a game, numbers, times, a random id.
 */
export const CHALLENGES_KEY_PREFIX = 'sap:challenges:';
export const CHALLENGES_VERSION = 1;
/** Each kind keeps the newest this many challenges. */
export const CHALLENGES_MAX = 50;
export const CHALLENGE_KINDS = ['sent', 'received'] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];

export const challengesKey = (owner: string): string => `${CHALLENGES_KEY_PREFIX}${owner}`;

/** A challenge this player handed on. */
export interface SentChallenge {
  kind: 'sent';
  id: string;
  game: string;
  target: number;
  /** When it was made (the token's issue time, epoch ms). */
  at: number;
}

/** A friend's challenge opened on this device. */
export interface ReceivedChallenge {
  kind: 'received';
  id: string;
  game: string;
  target: number;
  /** When the friend made it (the token's time). */
  issuedAt: number;
  /** When it was first opened here (epoch ms). */
  at: number;
  /** Runs finished against it (a game over with the challenge on the card). */
  tries: number;
  /** The best of those runs. */
  best?: number;
  /** When the last of them ended. */
  last?: number;
}

export type ChallengeRecord = SentChallenge | ReceivedChallenge;

export interface ChallengesSnapshot {
  sent: Record<string, SentChallenge>;
  received: Record<string, ReceivedChallenge>;
}

/**
 * The account seam (steps 23 and 24; nothing implements it yet, no request leaves the device).
 * `push(owner, changes)`: the records that changed, the latest per kind and id; reject to keep them
 * pending. `pull(owner)`: the server's, united with `merge()` at sign-in. `clear(owner)`: Clear my
 * history; retried before the next push.
 */
export interface ChallengesSync {
  push(owner: string, changes: readonly ChallengeRecord[]): Promise<void>;
  pull?(owner: string): Promise<ChallengesSnapshot>;
  clear?(owner: string): Promise<void>;
}

export interface ChallengesStoreOptions {
  storage?: (KeyValueStore & Partial<Pick<Storage, 'removeItem'>>) | null;
  owner?: () => string;
  now?: () => number;
  sync?: ChallengesSync | null;
  max?: number;
}

export interface ChallengesStore {
  owner(): string;
  /** A challenge this player handed on. */
  addSent(challenge: Challenge): SentChallenge | null;
  /** A friend's challenge opened here; `fresh` when this device had not seen it before. */
  addReceived(challenge: Challenge): { record: ReceivedChallenge; fresh: boolean } | null;
  /** A run against a received challenge ended with `score` (the challenge is kept if it was not yet). */
  addTry(challenge: Challenge, score: number): { record: ReceivedChallenge; outcome: ChallengeOutcome } | null;
  get(kind: ChallengeKind, id: string): ChallengeRecord | undefined;
  /** Every challenge, sent and received, the newest first (by when it was made or opened here). */
  list(): ChallengeRecord[];
  snapshot(): ChallengesSnapshot;
  merge(snapshot: ChallengesSnapshot): void;
  /** Step 24: the former owner's challenges move into the current owner's (tries added); returns how many were new. */
  adopt(formerOwner: string): number;
  clear(): void;
  persisted(): boolean;
  pending(): ChallengeRecord[];
  flush(): Promise<boolean>;
  /** Makes every challenge of the owner pending again, for the next `flush()` (as `HistoryStore.resend`). */
  resend(): void;
  reload(): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

/** How a received challenge stands: the best run against its target, or null before any run. */
export function receivedOutcome(record: Pick<ReceivedChallenge, 'target' | 'best'>): ChallengeOutcome | null {
  return record.best === undefined ? null : challengeOutcome(record.target, record.best);
}

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isScore = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const empty = (): ChallengesSnapshot => ({ sent: {}, received: {} });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function readSent(id: string, value: unknown): SentChallenge | undefined {
  if (!ID.test(id) || !isObject(value)) return undefined;
  const { game, target, at } = value;
  if (!isChallengeGame(game) || !isChallengeTarget(target) || !isTime(at)) return undefined;
  return { kind: 'sent', id, game, target, at };
}

function readReceived(id: string, value: unknown): ReceivedChallenge | undefined {
  if (!ID.test(id) || !isObject(value)) return undefined;
  const { game, target, issuedAt, at, tries, best, last } = value;
  if (!isChallengeGame(game) || !isChallengeTarget(target) || !isTime(issuedAt) || !isTime(at) || !Number.isInteger(tries) || (tries as number) < 0) return undefined;
  return { kind: 'received', id, game, target, issuedAt, at, tries: tries as number, ...(isScore(best) ? { best } : {}), ...(isTime(last) ? { last } : {}) };
}

function readSnapshot(value: unknown): ChallengesSnapshot {
  const out = empty();
  if (!isObject(value)) return out;
  if (isObject(value.sent)) for (const [id, raw] of Object.entries(value.sent)) {
    const record = readSent(id, raw);
    if (record) out.sent[id] = record;
  }
  if (isObject(value.received)) for (const [id, raw] of Object.entries(value.received)) {
    const record = readReceived(id, raw);
    if (record) out.received[id] = record;
  }
  return out;
}

/** Parses a stored record; null when there is none or it is unreadable. */
export function parseChallenges(raw: string | null): ChallengesSnapshot | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isObject(value) ? readSnapshot(value) : null;
  } catch {
    return null;
  }
}

function serialise(state: ChallengesSnapshot): string {
  const strip = <R extends ChallengeRecord>({ kind: _kind, id: _id, ...rest }: R) => rest;
  const map = <R extends ChallengeRecord>(records: Record<string, R>) => Object.fromEntries(Object.values(records).map((r) => [r.id, strip(r)]));
  return JSON.stringify({ v: CHALLENGES_VERSION, sent: map(state.sent), received: map(state.received) });
}

const newestFirst = <R extends ChallengeRecord>(records: R[]): R[] => [...records].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

function prune(state: ChallengesSnapshot, max: number): ChallengesSnapshot {
  const keep = <R extends ChallengeRecord>(records: Record<string, R>): Record<string, R> => {
    const all = Object.values(records);
    return all.length <= max ? records : Object.fromEntries(newestFirst(all).slice(0, max).map((r) => [r.id, r]));
  };
  return { sent: keep(state.sent), received: keep(state.received) };
}

const maxOf = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined ? b : b === undefined ? a : Math.max(a, b));

/** Two copies of one received challenge: the earlier opening, the higher best, the later last run; `tries` as given. */
function uniteReceived(a: ReceivedChallenge, b: ReceivedChallenge, tries: number): ReceivedChallenge {
  const best = maxOf(a.best, b.best);
  const last = maxOf(a.last, b.last);
  return { ...a, at: Math.min(a.at, b.at), tries, ...(best === undefined ? {} : { best }), ...(last === undefined ? {} : { last }) };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (record: ChallengeRecord) => `${record.kind}\n${record.id}`;

export function createChallengesStore(options: ChallengesStoreOptions = {}): ChallengesStore {
  const storage: ChallengesStoreOptions['storage'] = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const sync = options.sync ?? null;
  const max = options.max ?? CHALLENGES_MAX;
  const memory = new Map<string, ChallengesSnapshot>();
  let loaded: { owner: string; state: ChallengesSnapshot } | null = null;
  let stored = storage !== null;
  let version = 0;
  const listeners = new Set<() => void>();
  const queue = new Map<string, { owner: string; record: ChallengeRecord }>();
  const clears = new Set<string>();
  let pushing: Promise<boolean> | null = null;
  let again = false;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const read = (who: string): ChallengesSnapshot => {
    const kept = memory.get(who);
    if (kept) return kept;
    if (!storage) return empty();
    try {
      return parseChallenges(storage.getItem(challengesKey(who))) ?? empty();
    } catch {
      stored = false;
      return empty();
    }
  };

  const load = (): ChallengesSnapshot => {
    const who = owner();
    if (loaded?.owner !== who) loaded = { owner: who, state: read(who) };
    return loaded.state;
  };

  const write = (who: string, next: ChallengesSnapshot): ChallengesSnapshot => {
    const state = prune(next, max);
    if (storage && !memory.has(who)) {
      try {
        storage.setItem(challengesKey(who), serialise(state));
        return state;
      } catch {
        stored = false;
      }
    }
    memory.set(who, state);
    return state;
  };

  const remove = (who: string) => {
    memory.delete(who);
    if (!storage) return;
    try {
      if (typeof storage.removeItem === 'function') storage.removeItem(challengesKey(who));
      else storage.setItem(challengesKey(who), serialise(empty()));
    } catch {
      stored = false;
    }
  };

  const commit = (who: string, next: ChallengesSnapshot, changed: readonly ChallengeRecord[]): ChallengesSnapshot => {
    const state = write(who, next);
    loaded = { owner: who, state };
    if (sync) {
      for (const record of changed) {
        const kept = record.kind === 'sent' ? state.sent[record.id] : state.received[record.id];
        if (kept) queue.set(`${who}\n${keyOf(kept)}`, { owner: who, record: kept });
      }
      if (changed.length) void flush();
    }
    notify();
    return state;
  };

  async function pushOnce(): Promise<boolean> {
    if (!sync) return true;
    for (const who of [...clears]) {
      try {
        await sync.clear?.(who);
        clears.delete(who);
      } catch {
        // kept: tried again before the next push
      }
    }
    const batch = [...queue.entries()];
    const byOwner = new Map<string, ChallengeRecord[]>();
    for (const [, item] of batch) byOwner.set(item.owner, [...(byOwner.get(item.owner) ?? []), item.record]);
    for (const [who, changes] of byOwner) {
      if (clears.has(who)) continue;
      try {
        await sync.push(who, changes);
      } catch {
        continue;
      }
      for (const [key, item] of batch) if (item.owner === who && queue.get(key) === item) queue.delete(key);
    }
    return queue.size === 0 && clears.size === 0;
  }

  function flush(): Promise<boolean> {
    if (pushing) {
      again = true;
      return pushing;
    }
    pushing = (async () => {
      let done = await pushOnce();
      while (again) {
        again = false;
        done = await pushOnce();
      }
      return done;
    })().finally(() => {
      pushing = null;
    });
    return pushing;
  }

  const usable = (challenge: Challenge) => ID.test(challenge.id) && isChallengeGame(challenge.game) && isChallengeTarget(challenge.target) && isTime(challenge.issuedAt);

  /** The received record of `challenge`, opened now when this device had none. */
  const receivedOf = (state: ChallengesSnapshot, challenge: Challenge): { record: ReceivedChallenge; fresh: boolean } => {
    const had = state.received[challenge.id];
    if (had) return { record: had, fresh: false };
    return { record: { kind: 'received', id: challenge.id, game: challenge.game, target: challenge.target, issuedAt: challenge.issuedAt, at: now(), tries: 0 }, fresh: true };
  };

  return {
    owner,
    addSent(challenge) {
      if (!usable(challenge)) return null;
      const state = load();
      const had = state.sent[challenge.id];
      if (had) return had;
      const record: SentChallenge = { kind: 'sent', id: challenge.id, game: challenge.game, target: challenge.target, at: challenge.issuedAt };
      const saved = commit(owner(), { ...state, sent: { ...state.sent, [record.id]: record } }, [record]);
      return saved.sent[record.id] ?? record;
    },
    addReceived(challenge) {
      if (!usable(challenge)) return null;
      const state = load();
      const { record, fresh } = receivedOf(state, challenge);
      if (!fresh) return { record, fresh };
      const saved = commit(owner(), { ...state, received: { ...state.received, [record.id]: record } }, [record]);
      return { record: saved.received[record.id] ?? record, fresh };
    },
    addTry(challenge, score) {
      if (!usable(challenge) || !isScore(score)) return null;
      const state = load();
      const { record: had } = receivedOf(state, challenge);
      const at = now();
      const best = maxOf(had.best, score) as number;
      const record: ReceivedChallenge = { ...had, tries: had.tries + 1, best, last: at };
      const saved = commit(owner(), { ...state, received: { ...state.received, [record.id]: record } }, [record]);
      return { record: saved.received[record.id] ?? record, outcome: challengeOutcome(record.target, score) };
    },
    get: (kind, id) => (kind === 'sent' ? load().sent[id] : load().received[id]),
    list: () => {
      const state = load();
      return newestFirst<ChallengeRecord>([...Object.values(state.sent), ...Object.values(state.received)]);
    },
    snapshot: () => {
      const state = load();
      return { sent: { ...state.sent }, received: { ...state.received } };
    },
    merge(snapshot) {
      const theirs = readSnapshot(snapshot);
      const state = load();
      const next: ChallengesSnapshot = { sent: { ...state.sent }, received: { ...state.received } };
      const changed: ChallengeRecord[] = [];
      let differs = false;
      for (const record of Object.values(theirs.sent)) {
        const ours = state.sent[record.id];
        const united: SentChallenge = ours ? { ...ours, at: Math.min(ours.at, record.at) } : record;
        if (!same(united, ours)) {
          next.sent[record.id] = united;
          differs = true;
        }
        if (!same(united, record)) changed.push(united);
      }
      for (const record of Object.values(theirs.received)) {
        const ours = state.received[record.id];
        const united = ours ? uniteReceived(ours, record, Math.max(ours.tries, record.tries)) : record;
        if (!same(united, ours)) {
          next.received[record.id] = united;
          differs = true;
        }
        if (!same(united, record)) changed.push(united);
      }
      if (!differs && changed.length === 0) return;
      commit(owner(), next, changed);
    },
    adopt(formerOwner) {
      const who = owner();
      if (!formerOwner || formerOwner === who) return 0;
      const former = read(formerOwner);
      const records = [...Object.values(former.sent), ...Object.values(former.received)];
      if (records.length === 0) return 0;
      const state = load();
      const next: ChallengesSnapshot = { sent: { ...state.sent }, received: { ...state.received } };
      let added = 0;
      for (const record of Object.values(former.sent)) {
        const ours = state.sent[record.id];
        if (!ours) added += 1;
        next.sent[record.id] = ours ? { ...ours, at: Math.min(ours.at, record.at) } : record;
      }
      for (const record of Object.values(former.received)) {
        const ours = state.received[record.id];
        if (!ours) added += 1;
        next.received[record.id] = ours ? uniteReceived(ours, record, ours.tries + record.tries) : record;
      }
      remove(formerOwner);
      commit(who, next, records);
      return added;
    },
    clear() {
      const who = owner();
      for (const [key, item] of queue) if (item.owner === who) queue.delete(key);
      if (sync?.clear) clears.add(who);
      remove(who);
      loaded = { owner: who, state: empty() };
      if (sync?.clear) void flush();
      notify();
    },
    persisted: () => {
      load();
      return stored && !memory.has(owner());
    },
    pending: () => [...queue.values()].map((item) => item.record),
    flush,
    resend() {
      if (!sync) return;
      const who = owner();
      const state = load();
      for (const record of [...Object.values(state.sent), ...Object.values(state.received)]) queue.set(`${who}\n${keyOf(record)}`, { owner: who, record });
    },
    reload() {
      loaded = null;
      notify();
    },
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let appStore: ChallengesStore | null = null;

/** The app's challenges: the current identity's, in `localStorage` (memory where it refuses); step 24: an account's are synced with Supabase (`supabase/challengesSync.ts`), a guest's stay on the device. */
export function appChallenges(): ChallengesStore {
  if (appStore) return appStore;
  const store = createChallengesStore({ sync: appCloud()?.challenges ?? null });
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(CHALLENGES_KEY_PREFIX)) store.reload();
    });
  }
  return store;
}
