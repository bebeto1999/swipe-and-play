import { photoPathsOf } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { currentIdentity, safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * The creator's games on this device (step 35, `engmakr`): every draft made in the editor and, once
 * published, the copy the device's feed and grid show. Local-first like the likes and the history: one
 * record per owner (the guest id, the account id after step 24's upgrade; `adopt` carries a guest's
 * games over at sign-in) under `creationsKey(owner)` (`sap:creations:<owner>`), JSON
 * `{v: 1, games: [Creation]}`, memory where storage refuses. The editor autosaves into it (`save`).
 *
 * A creation's game JSON is stored as the editor made it: library PATHS for its pictures and sounds
 * (`/library/runner/runner/neon.svg`), never an R2 URL (the media manifest resolves them at play time,
 * in the game frame). This module never validates a game (no zod in the feed's bundle): the editor
 * validates before it saves a published copy, and the game frame validates again (`resolveInlineGame`).
 *
 * Publishing does two things: the game joins THIS device's feed and grid at once (`creationEntries`,
 * `withCreations`: a deep link puts it first, else it takes every fifth place after the opening), with
 * the creator's name on the card (an account's first name, or "a guest"); and, through `CreationsSync`
 * (Supabase's `submit_game`, `supabase/gamesSync.ts`), it is sent to the server, where it waits in
 * review: published for everyone is the owner's manual step until image screening (step 37) and the
 * preview recorder for creator games exist (docs/safety.md). A submission that could not be sent waits
 * (`waiting`) and goes at the next start (`flush`).
 */
export const CREATIONS_KEY_PREFIX = 'sap:creations:';
export const CREATIONS_VERSION = 1;
/** The most games one owner keeps on a device (the oldest edited go first). */
export const CREATIONS_MAX = 100;
/** The creator name a guest's games carry. */
export const GUEST_CREATOR = 'a guest';
/** Where the device's own creations join its feed: after the opening, then every fifth card. */
export const CREATION_FIRST_AT = 5;
export const CREATION_EVERY = 5;

export const creationsKey = (owner: string): string => `${CREATIONS_KEY_PREFIX}${owner}`;

/**
 * Where the server stands on a published game: `local` (this build has no server: tests, the e2e, the
 * lint), `sending`, `waiting` (not sent: offline or the server failed; it goes again at the next start),
 * `review` (stored, waiting for the review), `published` (the owner published it for everyone),
 * `refused` (the server said no, for good: `message` says why). Step 36: `held`, a game with the creator's
 * own picture by its local `photo:` path: published on this device only and never sent. Step 37: a picture
 * that passed the check is named by its bucket key instead, and that game is sent like any other
 * (`submit_game` checks the approval again).
 */
export const SUBMISSION_STATES = ['local', 'sending', 'waiting', 'review', 'published', 'refused', 'held'] as const;
/** Step 36: why a game with the creator's own picture stays on the device (the row's line). */
export const PHOTO_HELD_MESSAGE = 'Has a picture that wasn’t checked, so it stays on this device.';
/** Step 36: whether a game names a picture from this device (a `photo:` path): it cannot be sent yet. */
export const hasDevicePhotos = (game: GameJson): boolean => photoPathsOf(game.assets).length > 0;
export type SubmissionState = (typeof SUBMISSION_STATES)[number];

export interface Submission {
  state: SubmissionState;
  at: number;
  message?: string;
}

export type GameJson = Record<string, unknown>;

export interface Creation {
  /** The game's id (`c-` and ten random letters and digits: `newCreationId`). */
  id: string;
  template: string;
  /** The template's category (the card's order key and chips), written by the editor. */
  category?: string;
  /** The draft as the editor last saved it. */
  draft: GameJson;
  createdAt: number;
  updatedAt: number;
  /** The game as published on this device (the copy the feed and the grid show), when it was. */
  published?: GameJson;
  publishedAt?: number;
  submission?: Submission;
}

/** What the server says about a submitted game. */
export type SubmitAnswer = { ok: true; state: 'review' | 'published' } | { ok: false; message: string };

/**
 * The server seam (Supabase's `submit_game`, `supabase/gamesSync.ts`): resolves with the server's answer
 * (`ok: false` is a refusal for good, said in plain words); rejects when it could not ask (offline, a
 * server failure), and the game then waits for the next start.
 */
export interface CreationsSync {
  submit(game: GameJson): Promise<SubmitAnswer>;
}

export interface CreationsStoreOptions {
  storage?: KeyValueStore | null;
  owner?: () => string;
  now?: () => number;
  sync?: CreationsSync | null;
  max?: number;
}

export interface CreationsStore {
  owner(): string;
  /** Every game of the owner, the last edited first. */
  list(): Creation[];
  get(id: string): Creation | undefined;
  /** A new draft (its id is the draft's `id`); the existing one when that id is already kept. */
  create(draft: GameJson, category?: string): Creation;
  /** The editor's autosave: the draft replaced; false when nothing changed or there is no such game. */
  save(id: string, draft: GameJson): boolean;
  remove(id: string): boolean;
  /**
   * Publishes `game` (already validated by the editor) on this device, then sends it to the server when
   * there is one. Resolves with the creation once the server answered (or could not be asked).
   */
  publish(id: string, game: GameJson): Promise<Creation | undefined>;
  /** The published games, the newest published first. */
  published(): Creation[];
  /** Sends the submissions still waiting (the app's start); true when none is left waiting. */
  flush(): Promise<boolean>;
  /** Step 24, after `upgrade()`: the guest's games move to the account. Returns how many were added. */
  adopt(formerOwner: string): number;
  /** Every game of the owner goes from this device (Clear everything). */
  clear(): number;
  persisted(): boolean;
  reload(): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readSubmission(value: unknown): Submission | undefined {
  if (!isRecord(value) || !(SUBMISSION_STATES as readonly unknown[]).includes(value.state) || !isTime(value.at)) return undefined;
  const message = typeof value.message === 'string' ? value.message.slice(0, 300) : undefined;
  return { state: value.state as SubmissionState, at: value.at, ...(message ? { message } : {}) };
}

function readCreation(value: unknown): Creation | null {
  if (!isRecord(value) || !isId(value.id) || !isId(value.template) || !isRecord(value.draft) || !isTime(value.createdAt) || !isTime(value.updatedAt)) return null;
  const creation: Creation = { id: value.id, template: value.template, draft: value.draft, createdAt: value.createdAt, updatedAt: value.updatedAt };
  if (typeof value.category === 'string') creation.category = value.category;
  if (isRecord(value.published) && isTime(value.publishedAt)) {
    creation.published = value.published;
    creation.publishedAt = value.publishedAt;
  }
  const submission = readSubmission(value.submission);
  if (submission) creation.submission = submission;
  return creation;
}

/** Parses a stored record (an owner's games), dropping what is unreadable; null when there is none. */
export function parseCreations(raw: string | null): Creation[] | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !Array.isArray(value.games)) return null;
    const seen = new Set<string>();
    const out: Creation[] = [];
    for (const item of value.games) {
      const creation = readCreation(item);
      if (!creation || seen.has(creation.id)) continue;
      seen.add(creation.id);
      out.push(creation);
    }
    return out;
  } catch {
    return null;
  }
}

/** A fresh creation id: `c-` and ten random lower-case letters and digits (about 52 bits). */
export function newCreationId(random: () => number = defaultRandom): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'c-';
  for (let i = 0; i < 10; i += 1) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}

function defaultRandom(): number {
  const bytes = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return (bytes[0] ?? 0) / 2 ** 32;
  }
  return Math.random();
}

/** The name a new game carries: the account's handle (v1.1 step 3), else its first name, or "a guest" (never typed, never the email). */
export function creatorName(): string {
  const identity = currentIdentity();
  if (identity.kind !== 'account') return GUEST_CREATOR;
  return identity.handle ?? identity.name ?? GUEST_CREATOR;
}

const newestEdited = (a: Creation, b: Creation) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1);

export function createCreationsStore(options: CreationsStoreOptions = {}): CreationsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const sync = options.sync ?? null;
  const max = options.max ?? CREATIONS_MAX;
  const memory = new Map<string, Creation[]>();
  let loaded: { owner: string; games: Creation[] } | null = null;
  let stored = storage !== null;
  let version = 0;
  const listeners = new Set<() => void>();
  // The submissions in flight (by game id): one at a time per game.
  const sending = new Map<string, Promise<void>>();

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const read = (whom: string): Creation[] => {
    const kept = memory.get(whom);
    if (kept) return kept;
    if (!storage) return [];
    try {
      return parseCreations(storage.getItem(creationsKey(whom))) ?? [];
    } catch {
      stored = false;
      return [];
    }
  };

  const load = (): Creation[] => {
    const whom = owner();
    if (loaded?.owner !== whom) loaded = { owner: whom, games: read(whom) };
    return loaded.games;
  };

  const write = (whom: string, games: Creation[]) => {
    const kept = [...games].sort(newestEdited).slice(0, max);
    if (storage && !memory.has(whom)) {
      try {
        storage.setItem(creationsKey(whom), JSON.stringify({ v: CREATIONS_VERSION, games: kept }));
        loaded = { owner: whom, games: kept };
        return;
      } catch {
        stored = false; // quota, a private window: this owner's games stay in memory
      }
    }
    memory.set(whom, kept);
    loaded = { owner: whom, games: kept };
  };

  /** One game changed by `change` (null: nothing changed). */
  const update = (id: string, change: (creation: Creation) => Creation | null): Creation | undefined => {
    const games = load();
    const at = games.findIndex((c) => c.id === id);
    const current = games[at];
    if (!current) return undefined;
    const next = change(current);
    if (!next) return current;
    const list = [...games];
    list[at] = next;
    write(owner(), list);
    notify();
    return next;
  };

  const setSubmission = (whom: string, id: string, submission: Submission) => {
    if (owner() !== whom) {
      // The owner changed meanwhile (a sign-in): write into the record the game belongs to.
      const games = read(whom).map((c) => (c.id === id ? { ...c, submission } : c));
      write(whom, games);
      loaded = null;
      notify();
      return;
    }
    update(id, (c) => ({ ...c, submission }));
  };

  const submit = (id: string): Promise<void> => {
    const pending = sending.get(id);
    if (pending) return pending;
    const whom = owner();
    const creation = load().find((c) => c.id === id);
    // Step 36: a game with the creator's own picture is never sent (the server takes library paths only).
    if (!sync || !creation?.published || hasDevicePhotos(creation.published)) return Promise.resolve();
    const game = creation.published;
    setSubmission(whom, id, { state: 'sending', at: now() });
    const run = sync
      .submit(game)
      .then(
        (answer) => setSubmission(whom, id, answer.ok ? { state: answer.state, at: now() } : { state: 'refused', at: now(), message: answer.message }),
        () => setSubmission(whom, id, { state: 'waiting', at: now() }),
      )
      .finally(() => sending.delete(id));
    sending.set(id, run);
    return run;
  };

  return {
    owner,
    list: () => [...load()].sort(newestEdited),
    get: (id) => load().find((c) => c.id === id),
    create(draft, category) {
      const id = isId(draft.id) ? draft.id : newCreationId();
      const existing = load().find((c) => c.id === id);
      if (existing) return existing;
      const at = now();
      const template = typeof draft.template === 'string' && isId(draft.template) ? draft.template : 'game';
      const creation: Creation = { id, template, draft: { ...draft, id }, createdAt: at, updatedAt: at, ...(category ? { category } : {}) };
      write(owner(), [creation, ...load()]);
      notify();
      return creation;
    },
    save(id, draft) {
      let changed = false;
      update(id, (c) => {
        if (JSON.stringify(c.draft) === JSON.stringify(draft)) return null;
        changed = true;
        return { ...c, draft: { ...draft, id }, updatedAt: now() };
      });
      return changed;
    },
    remove(id) {
      const games = load();
      if (!games.some((c) => c.id === id)) return false;
      write(owner(), games.filter((c) => c.id !== id));
      notify();
      return true;
    },
    async publish(id, game) {
      const at = now();
      // Step 36: with the creator's own picture it is published here only (`held`), never sent.
      const submission: Submission = hasDevicePhotos(game) ? { state: 'held', at, message: PHOTO_HELD_MESSAGE } : { state: sync ? 'sending' : 'local', at };
      const published = update(id, (c) => ({ ...c, draft: { ...game, id }, published: { ...game, id }, publishedAt: at, updatedAt: at, submission }));
      if (!published) return undefined;
      await submit(id);
      return load().find((c) => c.id === id);
    },
    published: () =>
      load()
        .filter((c) => c.published)
        .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0) || (a.id < b.id ? -1 : 1)),
    async flush() {
      if (!sync) return true;
      const due = load().filter((c) => c.published && (c.submission?.state === 'waiting' || (c.submission?.state === 'sending' && !sending.has(c.id))));
      await Promise.all(due.map((c) => submit(c.id)));
      return !load().some((c) => c.submission?.state === 'waiting');
    },
    adopt(formerOwner) {
      const whom = owner();
      if (!formerOwner || formerOwner === whom) return 0;
      const former = read(formerOwner);
      if (!former.length) return 0;
      const games = load();
      const have = new Set(games.map((c) => c.id));
      const added = former.filter((c) => !have.has(c.id));
      if (!added.length) return 0;
      write(whom, [...games, ...added]);
      // Moved, not copied: the guest's record is emptied.
      memory.delete(formerOwner);
      try {
        storage?.setItem(creationsKey(formerOwner), JSON.stringify({ v: CREATIONS_VERSION, games: [] }));
      } catch {
        // kept: harmless, the account has them now
      }
      notify();
      return added.length;
    },
    clear() {
      const games = load();
      if (!games.length) return 0;
      memory.delete(owner());
      write(owner(), []);
      notify();
      return games.length;
    },
    persisted: () => {
      load();
      return stored && !memory.has(owner());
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

/** The feed's entry for a published creation (the device's copy; no URL: GameHost hands it over as JSON). */
export function creationEntry(creation: Creation): CatalogEntry | null {
  const game = creation.published;
  if (!game) return null;
  const text = (value: unknown, fallback: string) => (typeof value === 'string' && value ? value : fallback);
  const tags = Array.isArray(game.tags) ? game.tags.filter((tag): tag is string => typeof tag === 'string') : [];
  // v1.1 step 3: the account's handle and avatar on its own games (the creator line links to its page).
  const identity = currentIdentity();
  const mine = identity.kind === 'account' && identity.handle ? { creatorHandle: identity.handle, ...(identity.avatar ? { creatorAvatar: identity.avatar } : {}) } : {};
  return {
    id: creation.id,
    source: 'engine',
    template: creation.template,
    ...(creation.category ? { category: creation.category } : {}),
    title: text(game.title, 'Untitled game'),
    creator: identity.kind === 'account' && identity.handle ? identity.handle : text(game.creator, GUEST_CREATOR),
    ...mine,
    tags,
    length: game.length === 'medium' ? 'medium' : 'short',
    url: '',
    game,
  };
}

/** The device's published creations as feed entries, the newest published first. */
export function creationEntries(store: Pick<CreationsStore, 'published'>): CatalogEntry[] {
  return store.published().flatMap((creation) => {
    const entry = creationEntry(creation);
    return entry ? [entry] : [];
  });
}

/**
 * The feed (or grid) with the device's own creations in it: a linked one (`?g=<its id>`) first, the
 * others from `CREATION_FIRST_AT`, one every `CREATION_EVERY` cards (the device's stand-in for the
 * exploration slot the server gives a published game). The same array when there are none.
 */
export function withCreations<T extends { id: string }>(games: readonly T[], creations: readonly T[], linked?: string | null): T[] {
  if (!creations.length) return games as T[];
  const ids = new Set(creations.map((c) => c.id));
  const out = games.filter((game) => !ids.has(game.id));
  const first = linked ? creations.find((c) => c.id === linked) : undefined;
  creations
    .filter((c) => c !== first)
    .forEach((creation, i) => {
      out.splice(Math.min(out.length, CREATION_FIRST_AT + i * (CREATION_EVERY + 1)), 0, creation);
    });
  if (first) out.unshift(first);
  return out;
}

// The app's one store, made on first use; another tab's write (the storage event) re-reads it.
let appStore: CreationsStore | null = null;

/**
 * The app's creations: the current identity's, in `localStorage` (memory where it refuses), sent to
 * Supabase's `submit_game` when Supabase is configured (`supabase/gamesSync.ts`), kept `local` otherwise.
 */
export function appCreations(): CreationsStore {
  if (appStore) return appStore;
  const store = createCreationsStore({ sync: appCloud()?.games ?? null });
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(CREATIONS_KEY_PREFIX)) store.reload();
    });
  }
  return store;
}

/** Tests only: forget the app's store. */
export function resetAppCreations(): void {
  appStore = null;
}
