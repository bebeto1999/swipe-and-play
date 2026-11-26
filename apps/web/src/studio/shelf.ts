import { PUBLISH_PATH, type PublishReason } from '@sap/shared';
import { deckNameProblems, validateBrick, validateBrickForPlay, validateCreatorBrick, type Brick } from '@sap/deck';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';
import { timeoutSignal } from '../supabase/photosApi';
import { PUBLISH_REASON_LINES, PUBLISH_TIMEOUT_MS, readPublishAnswer } from '../supabase/publishApi';
import type { SubmitAnswer } from '../create/creations';
import type { StudioSubmission } from './drafts';

/**
 * The brick shelf (v2.0 step 15, `e2brick`): the creator's bricks on this device, the shelf for everyone on the server, and
 * the way a brick gets there.
 *
 * - On this device: `sap:bricks:<owner>` `{v: 1, bricks: [{id, brick, createdAt, submission?}]}` (at most `SHELF_MAX`,
 *   newest first, memory where storage refuses; Clear everything forgets it with every `sap:` key). A brick made in Brick
 *   Maker lands here at once; it drops into any of the creator's Studio games without a server.
 * - Put on the shelf for everyone: an ACCOUNT's brick goes to the publish function's brick branch (`POST
 *   /api/games/publish` with `{brick}`: the brick's check `validateCreatorBrick`, the SQL of
 *   `20261126020000_brick_shelf.sql`, other games' names, the text filter, then stored published), with Lite's and Studio's
 *   states (`checking`, `live`, `refused` with its calm reason or the name, `waiting`, a guest's `local`). On the phone first,
 *   nothing sent on a refusal: the names (`deckNameProblems`) and the brick's own creator check.
 * - The shelf for everyone: `public.shelf_bricks()` read through the app's Supabase client (anyone, guests too), each one
 *   held to `validateBrickForPlay` before it is offered; a brick from it dropped into a deck is credited there.
 *
 * In a dev build the e2e's stand-ins: `window.__sapPublishToken` (an account's publish, the function routed) and
 * `window.__sapBrickShelf` (the server's shelf rows).
 */
export const SHELF_KEY_PREFIX = 'sap:bricks:';
export const SHELF_VERSION = 1;
export const SHELF_MAX = 50;
export const shelfKey = (owner: string): string => `${SHELF_KEY_PREFIX}${owner}`;

export interface ShelfEntry {
  /** The brick's id (`brick.brick`). */
  readonly id: string;
  readonly brick: Brick;
  readonly createdAt: number;
  /** Where its publish to the shelf stands (absent: on this device only, never sent). */
  readonly submission?: StudioSubmission;
}

/** A brick on the shelf for everyone (the server's row): the brick and its credit. */
export interface ShelfBrick {
  readonly brick: Brick;
  /** The account's name the server put on it. */
  readonly creator: string;
  readonly publishedAt: string;
}

export interface BrickShelf {
  list(): ShelfEntry[];
  get(id: string): ShelfEntry | undefined;
  add(brick: Brick): ShelfEntry;
  mark(id: string, change: (entry: ShelfEntry) => ShelfEntry): ShelfEntry | undefined;
  remove(id: string): void;
}

const SUBMISSION_STATES = ['checking', 'live', 'refused', 'waiting', 'local'] as const;

function readEntry(value: unknown): ShelfEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || typeof v.createdAt !== 'number') return null;
  const checked = validateBrickForPlay(v.brick);
  if (!checked.ok || checked.deck.brick !== v.id) return null;
  const s = v.submission as Record<string, unknown> | undefined;
  const submission =
    s && (SUBMISSION_STATES as readonly unknown[]).includes(s.state) && typeof s.at === 'number'
      ? ({ state: s.state, at: s.at, ...(typeof s.message === 'string' ? { message: s.message.slice(0, 300) } : {}), ...(typeof s.reason === 'string' ? { reason: s.reason } : {}), ...(typeof s.name === 'string' ? { name: s.name.slice(0, 80) } : {}) } as StudioSubmission)
      : undefined;
  return { id: v.id, brick: checked.deck, createdAt: v.createdAt, ...(submission ? { submission } : {}) };
}

/** A stored record's bricks, what is unreadable dropped. */
export function parseShelf(text: string | null): ShelfEntry[] {
  if (!text) return [];
  try {
    const json = JSON.parse(text) as { v?: unknown; bricks?: unknown };
    return json.v === SHELF_VERSION && Array.isArray(json.bricks) ? json.bricks.flatMap((b) => readEntry(b) ?? []) : [];
  } catch {
    return [];
  }
}

export function createBrickShelf(options: { storage?: KeyValueStore | null; owner?: () => string; now?: () => number; max?: number } = {}): BrickShelf {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const max = options.max ?? SHELF_MAX;
  const memory = new Map<string, ShelfEntry[]>();
  const read = (): ShelfEntry[] => {
    const whom = owner();
    const kept = memory.get(whom);
    if (kept) return kept;
    try {
      return parseShelf(storage?.getItem(shelfKey(whom)) ?? null);
    } catch {
      return [];
    }
  };
  const write = (entries: ShelfEntry[]) => {
    const whom = owner();
    const kept = [...entries].sort((a, b) => b.createdAt - a.createdAt).slice(0, max);
    if (storage && !memory.has(whom)) {
      try {
        storage.setItem(shelfKey(whom), JSON.stringify({ v: SHELF_VERSION, bricks: kept }));
        return;
      } catch {
        // memory below
      }
    }
    memory.set(whom, kept);
  };
  return {
    list: () => [...read()].sort((a, b) => b.createdAt - a.createdAt),
    get: (id) => read().find((e) => e.id === id),
    add(brick) {
      const made: ShelfEntry = { id: brick.brick, brick, createdAt: now() };
      write([made, ...read().filter((e) => e.id !== brick.brick)]);
      return made;
    },
    mark(id, change) {
      const entries = read();
      const was = entries.find((e) => e.id === id);
      if (!was) return undefined;
      const next: ShelfEntry = { ...change(was), id: was.id, brick: was.brick, createdAt: was.createdAt };
      write(entries.map((e) => (e.id === id ? next : e)));
      return next;
    },
    remove(id) {
      write(read().filter((e) => e.id !== id));
    },
  };
}

let shared: BrickShelf | null = null;
/** The app's bricks on this device (the device's storage, the current owner). */
export function appBrickShelf(): BrickShelf {
  shared ??= createBrickShelf();
  return shared;
}

/** A new brick's id: `b-` and ten letters or digits (a deck id). */
export function newBrickId(random: () => number = Math.random): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'b-';
  for (let i = 0; i < 10; i += 1) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}

// ---------------------------------------------------------------------------------------------
// The server's seam: put a brick on the shelf, read the shelf
// ---------------------------------------------------------------------------------------------
export interface BrickSync {
  /** Puts a brick on the shelf for everyone (resolves with the answer; rejects when it could not ask). */
  submit(brick: Brick): Promise<SubmitAnswer>;
  /** The shelf for everyone, newest first (rejects when it could not ask). */
  shelf(): Promise<ShelfBrick[]>;
}

/** The server's shelf rows (`public.shelf_bricks()`: `[{id, title, creator, brick, published_at}]`) read; a row that does not check out is left out. */
export function readShelfRows(rows: unknown): ShelfBrick[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (typeof row !== 'object' || row === null) return [];
    const r = row as Record<string, unknown>;
    const checked = validateBrickForPlay(r.brick);
    if (!checked.ok || typeof r.creator !== 'string' || !r.creator) return [];
    return [{ brick: checked.deck, creator: r.creator.slice(0, 40), publishedAt: typeof r.published_at === 'string' ? r.published_at : '' }];
  });
}

export interface BrickSyncOptions {
  token: () => Promise<string | null>;
  account: () => Promise<boolean>;
  /** The shelf's rows (the Supabase client's `shelf_bricks`). */
  rows: () => Promise<unknown>;
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

/** The brick branch of the publish function (the body is `{brick}`), and the shelf. */
export function createBrickSync(options: BrickSyncOptions): BrickSync {
  const fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  return {
    async submit(brick) {
      if (!(await options.account())) return { ok: true, state: 'local', message: SHELF_COPY.guest };
      const token = await options.token();
      if (!token) throw new Error('no session to publish with');
      const response = await fetchImpl(options.endpoint ?? PUBLISH_PATH, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ brick }),
        ...timeoutSignal(options.timeoutMs ?? PUBLISH_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      const answer = readPublishAnswer(response.status, body);
      // The game's calm lines say "game": a brick's say "brick" (a name's own line is kept as it is).
      if (!answer.ok && answer.message === PUBLISH_REASON_LINES[answer.reason ?? 'game']) return { ...answer, message: SHELF_COPY.reasons[answer.reason ?? 'game'] };
      if (answer.ok && answer.state === 'local') return { ...answer, message: SHELF_COPY.guest };
      return answer;
    },
    async shelf() {
      return readShelfRows(await options.rows());
    },
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): the server's shelf rows, as `shelf_bricks()` answers them. */
    __sapBrickShelf?: unknown;
  }
}

/**
 * The app's shelf seam: with Supabase, the publish function with the session's token and `shelf_bricks` through the client;
 * in a dev build the e2e's stand-ins (`__sapPublishToken`, `__sapBrickShelf`); else null (the unit tests, the design lint, a
 * build without Supabase: bricks stay on this device).
 */
export function appBrickSync(): BrickSync | null {
  const cloud = appCloud();
  if (cloud) {
    return createBrickSync({
      account: async () => !(await cloud.session.ready()).anonymous,
      token: async () => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data } = await client.auth.getSession();
        return data.session?.access_token ?? null;
      },
      rows: async () => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data, error } = await client.rpc('shelf_bricks', {});
        if (error) throw new Error(error.message);
        return data as unknown;
      },
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && (typeof window.__sapPublishToken === 'string' || window.__sapBrickShelf !== undefined)) {
    const stand = typeof window.__sapPublishToken === 'string' ? window.__sapPublishToken : null;
    return createBrickSync({ account: async () => stand !== null, token: async () => stand, rows: async () => window.__sapBrickShelf ?? [] });
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Putting a brick on the shelf
// ---------------------------------------------------------------------------------------------
export const SHELF_COPY = {
  guest: 'Kept on this device. Sign in on your profile to put it on the shelf for everyone.',
  device: 'On your shelf on this device. It drops into any of your Studio games.',
  checking: 'Checking the name, the words and the pictures. It takes a few seconds.',
  live: (title: string) => `${title} is on the shelf. Anyone building in Studio can drop it into a game, with your name on it.`,
  waiting: 'Not sent yet: it goes when you are online and open Studio again.',
  states: { checking: 'Checking', live: 'On the shelf', refused: 'Not on the shelf', waiting: 'Waiting', local: 'On this device' } as Record<StudioSubmission['state'], string>,
  reasons: {
    title: 'The brick’s name can’t be used. Change it and try again.',
    words: 'Some of its words can’t be used. Change them and try again.',
    picture: 'A brick takes pack and library pictures only for now.',
    game: 'Something in the brick needs a fix.',
    limit: 'You’ve put as many bricks on the shelf as a day allows. Try again tomorrow.',
    paused: 'A report on your games is being reviewed. Bricks wait until then.',
    removed: 'This brick was taken off the shelf after a review.',
    owner: 'This brick was put on the shelf from another account.',
    account: 'Sign in on your profile to put it on the shelf for everyone.',
  } as Record<PublishReason, string>,
} as const;

/** What the phone refuses before anything is sent (another game's name, a brick that would not pass), or null. */
export function brickProblem(brick: Brick): { reason: PublishReason; message: string; name?: string } | null {
  const named = deckNameProblems(brick)[0];
  if (named) return { reason: named.field, message: named.message, name: named.name };
  const whole = validateBrick(brick);
  if (!whole.ok) return { reason: 'game', message: SHELF_COPY.reasons.game };
  // The library's sizes are the server's to know: on the phone a library picture is taken on its path.
  const creator = validateCreatorBrick(brick, { libraryBytes: () => 1 });
  if (!creator.ok) return { reason: creator.issues.some((i) => i.message.startsWith('a picture')) ? 'picture' : 'game', message: creator.issues.some((i) => i.message.startsWith('a picture')) ? SHELF_COPY.reasons.picture : SHELF_COPY.reasons.game };
  return null;
}

/** The submission a server answer leaves on a shelf entry. */
function submissionOf(answer: SubmitAnswer, at: number): StudioSubmission {
  if (!answer.ok) return { state: 'refused', at, message: answer.message, reason: answer.reason ?? 'game' };
  if (answer.state === 'live') return { state: 'live', at };
  return { state: 'local', at, ...(answer.message ? { message: answer.message } : {}) };
}

/** Puts a brick of the device's shelf on the shelf for everyone (no sync: it stays on this device). Resolves with the entry as it ends. */
export async function publishBrick(shelf: BrickShelf, id: string, sync: BrickSync | null, now: () => number = Date.now): Promise<ShelfEntry | undefined> {
  const entry = shelf.get(id);
  if (!entry) return undefined;
  if (!sync) return shelf.mark(id, (e) => ({ ...e, submission: { state: 'local', at: now(), message: SHELF_COPY.device } }));
  shelf.mark(id, (e) => ({ ...e, submission: { state: 'checking', at: now() } }));
  try {
    const answer = await sync.submit(entry.brick);
    const named = !answer.ok ? deckNameProblems(entry.brick).find((p) => p.message === answer.message) : undefined;
    return shelf.mark(id, (e) => ({ ...e, submission: named ? { ...submissionOf(answer, now()), name: named.name } : submissionOf(answer, now()) }));
  } catch {
    return shelf.mark(id, (e) => ({ ...e, submission: { state: 'waiting', at: now() } }));
  }
}

/** The line under a shelf entry for where it stands. */
export function shelfLine(entry: ShelfEntry): string {
  const s = entry.submission;
  if (!s) return SHELF_COPY.device;
  if (s.state === 'live') return SHELF_COPY.live(entry.brick.title);
  if (s.state === 'checking') return SHELF_COPY.checking;
  if (s.state === 'waiting') return SHELF_COPY.waiting;
  return s.message ?? (s.state === 'refused' ? SHELF_COPY.reasons[s.reason ?? 'game'] : SHELF_COPY.device);
}

/** Sends the bricks still waiting (when Studio's home opens). */
export async function flushShelf(shelf: BrickShelf, sync: BrickSync | null): Promise<void> {
  if (!sync) return;
  const due = shelf.list().filter((e) => e.submission?.state === 'waiting');
  for (const e of due) await publishBrick(shelf, e.id, sync);
}
