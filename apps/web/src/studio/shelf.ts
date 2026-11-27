import { PUBLISH_PATH, isReportReason, type PublishReason, type ReportReason } from '@sap/shared';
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
 * - Report a brick (v2.0 step 16): a brick on the shelf for everyone that is not the creator's own has a Report button; the
 *   report goes to `public.report_brick(brick, reason)` (the migration `20261126030000_brick_reports.sql`: any signed-in
 *   player, a guest's anonymous session too, the report sheet's reasons, 10 a day; the FIRST report pulls the brick off the
 *   shelf for everyone pending the owner's review, the games' house rule). On this device the brick is hidden from the shelf
 *   at once and the report kept beside the bricks (`reported`), sent again when Studio's home opens if it could not go.
 *
 * In a dev build the e2e's stand-ins: `window.__sapPublishToken` (an account's publish, the function routed),
 * `window.__sapBrickShelf` (the server's shelf rows) and `window.__sapBrickReports` (an array the reports are pushed to).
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

/**
 * v2.0 step 16: a report this device made on a brick of the shelf for everyone: the brick stays hidden here from then on;
 * `waiting` until the server took it (`sent`; a report the server refuses for good, its daily limit or a brick gone, is
 * `sent` too: it is never retried).
 */
export interface ShelfReport {
  readonly id: string;
  readonly reason: ReportReason;
  readonly at: number;
  readonly state: 'sent' | 'waiting';
}
export const REPORTS_MAX = 200;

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
  /** v2.0 step 16: the reports this device made (newest first). */
  reports(): ShelfReport[];
  /** v2.0 step 16: keeps a report (replacing one on the same brick). */
  noteReport(report: ShelfReport): void;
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

function readReport(value: unknown): ShelfReport | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(v.id) || !isReportReason(v.reason) || typeof v.at !== 'number' || (v.state !== 'sent' && v.state !== 'waiting')) return null;
  return { id: v.id, reason: v.reason, at: v.at, state: v.state };
}

/** v2.0 step 16: a stored record's reports, what is unreadable dropped. */
export function parseShelfReports(text: string | null): ShelfReport[] {
  if (!text) return [];
  try {
    const json = JSON.parse(text) as { v?: unknown; reported?: unknown };
    return json.v === SHELF_VERSION && Array.isArray(json.reported) ? json.reported.flatMap((r) => readReport(r) ?? []) : [];
  } catch {
    return [];
  }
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
  const memory = new Map<string, { bricks: ShelfEntry[]; reported: ShelfReport[] }>();
  const readAll = (): { bricks: ShelfEntry[]; reported: ShelfReport[] } => {
    const whom = owner();
    const kept = memory.get(whom);
    if (kept) return kept;
    try {
      const text = storage?.getItem(shelfKey(whom)) ?? null;
      return { bricks: parseShelf(text), reported: parseShelfReports(text) };
    } catch {
      return { bricks: [], reported: [] };
    }
  };
  const read = (): ShelfEntry[] => readAll().bricks;
  const writeAll = (entries: ShelfEntry[], reports: ShelfReport[]) => {
    const whom = owner();
    const kept = [...entries].sort((a, b) => b.createdAt - a.createdAt).slice(0, max);
    const reported = [...reports].sort((a, b) => b.at - a.at).slice(0, REPORTS_MAX);
    if (storage && !memory.has(whom)) {
      try {
        storage.setItem(shelfKey(whom), JSON.stringify(reported.length ? { v: SHELF_VERSION, bricks: kept, reported } : { v: SHELF_VERSION, bricks: kept }));
        return;
      } catch {
        // memory below
      }
    }
    memory.set(whom, { bricks: kept, reported });
  };
  const write = (entries: ShelfEntry[]) => writeAll(entries, readAll().reported);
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
    reports: () => [...readAll().reported].sort((a, b) => b.at - a.at),
    noteReport(report) {
      const all = readAll();
      writeAll(all.bricks, [report, ...all.reported.filter((r) => r.id !== report.id)]);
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
  /**
   * v2.0 step 16: reports a brick of the shelf for everyone (`public.report_brick`): `sent`, or `refused` for good (the daily
   * limit, a brick gone, one's own); rejects when it could not ask (it is sent again later). Absent: no report path.
   */
  report?(brick: string, reason: ReportReason): Promise<'sent' | 'refused'>;
}

/** v2.0 step 16: the SQLSTATEs `report_brick` refuses with for good (never retried): the limit, no such brick, not allowed, a bad reason. */
export const REPORT_REFUSED_CODES: readonly string[] = ['23514', 'P0002', '42501', '22023'];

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
  /** v2.0 step 16: sends a report (the Supabase client's `report_brick`); rejects with `{code}` when the server refused it. */
  reportRow?: (brick: string, reason: ReportReason) => Promise<void>;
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
    ...(options.reportRow
      ? {
          async report(brick: string, reason: ReportReason) {
            try {
              await options.reportRow?.(brick, reason);
              return 'sent' as const;
            } catch (error) {
              const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
              if (typeof code === 'string' && REPORT_REFUSED_CODES.includes(code)) return 'refused' as const;
              throw error;
            }
          },
        }
      : {}),
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): the server's shelf rows, as `shelf_bricks()` answers them. */
    __sapBrickShelf?: unknown;
    /** Dev builds only (the e2e, v2.0 step 16): the reports `report_brick` would get, pushed here. */
    __sapBrickReports?: Array<{ brick: string; reason: string }>;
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
      // v2.0 step 16: any session may report (a guest's anonymous one too, as for a game's report).
      reportRow: async (brick, reason) => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { error } = await client.rpc('report_brick', { p_brick: brick, p_reason: reason });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
      },
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && (typeof window.__sapPublishToken === 'string' || window.__sapBrickShelf !== undefined)) {
    const stand = typeof window.__sapPublishToken === 'string' ? window.__sapPublishToken : null;
    const reports = window.__sapBrickReports;
    return createBrickSync({
      account: async () => stand !== null,
      token: async () => stand,
      rows: async () => window.__sapBrickShelf ?? [],
      ...(Array.isArray(reports) ? { reportRow: async (brick: string, reason: ReportReason) => void reports.push({ brick, reason }) } : {}),
    });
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
    // v2.0 step 22: a remixed brick the server would not take.
    remix: 'The brick you remixed changed or is off the shelf, so this remix can’t go on it. Open it again from the shelf.',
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

/** Sends the bricks still waiting (when Studio's home opens), and since v2.0 step 16 the reports still waiting. */
export async function flushShelf(shelf: BrickShelf, sync: BrickSync | null): Promise<void> {
  if (!sync) return;
  const due = shelf.list().filter((e) => e.submission?.state === 'waiting');
  for (const e of due) await publishBrick(shelf, e.id, sync);
  for (const r of shelf.reports().filter((x) => x.state === 'waiting')) await reportBrick(shelf, r.id, r.reason, sync);
}

// ---------------------------------------------------------------------------------------------
// v2.0 step 16: reporting a brick of the shelf for everyone
// ---------------------------------------------------------------------------------------------
/** The ids this device reported: hidden from its shelf for everyone from then on. */
export const reportedIds = (shelf: BrickShelf): Set<string> => new Set(shelf.reports().map((r) => r.id));

/**
 * Reports a brick of the shelf for everyone: kept on this device at once (hidden from its shelf), then sent; `waiting` when it
 * could not ask (sent again when Studio's home opens). Resolves with the report as it ends.
 */
export async function reportBrick(shelf: BrickShelf, id: string, reason: ReportReason, sync: BrickSync | null, now: () => number = Date.now): Promise<ShelfReport> {
  const at = shelf.reports().find((r) => r.id === id)?.at ?? now();
  const waiting: ShelfReport = { id, reason, at, state: 'waiting' };
  shelf.noteReport(waiting);
  if (!sync?.report) return waiting;
  try {
    await sync.report(id, reason);
    const sent: ShelfReport = { ...waiting, state: 'sent' };
    shelf.noteReport(sent);
    return sent;
  } catch {
    return waiting;
  }
}
