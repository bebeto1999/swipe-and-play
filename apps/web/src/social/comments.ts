import { createContext } from 'react';
import { COMMENT_MAX, COUNTS_MIN, isAvatar, isHandle } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { AccountView } from '../identity/account';
import { appCloud } from '../supabase/cloud';
import { createBatchCache, type CountsCache } from './counts';

/**
 * v1.1 step 6 (`soctap`): real text comments, only between signed-in accounts of 16 and over (the owner's
 * rule: a child never sees a comment; docs/safety.md "Comments"). The server holds the rule (the comments'
 * row level security gives a guest or a teen zero rows, `comment_counts` no rows); the app holds it too, so
 * that for a guest, a teen or an account whose band the device does not know, NOTHING changes: no Comment
 * button, no count, no sheet, and nothing is asked (`commentsViewer`).
 *
 * What the app reads and writes goes through one seam (`CommentsSource`): the counts and whether comments
 * are on per game (`public.comment_counts`), a game's visible comments (the table, newest first), posting
 * and deleting (the web origin's `POST /api/comments` and `DELETE /api/comments/<id>`, which filter and
 * record them) and reporting (`public.report_comment`). `appComments()`: the cloud's when Supabase is
 * configured; in dev builds the stand-in `window.__sapComments` the e2e seeds by init script; else null.
 */
export const COMMENTS_SEED_PARAM = 'comments';

/** A visible comment as the thread shows it. */
export interface CommentRow {
  id: number;
  handle: string;
  avatar: string;
  body: string;
  /** When it was posted (ISO). */
  at: string;
}

/** Per game: whether comments are on (off on a game by a creator under 16), and the real counts (null under `COUNTS_MIN` plays). */
export interface CommentCounts {
  open: boolean;
  comments: number | null;
  shares: number | null;
}

export type PostProblem = 'refused' | 'limit' | 'handle' | 'closed' | 'session' | 'fields' | 'unavailable';
export type PostResult = { ok: true; id: number; body: string; at: string } | { ok: false; problem: PostProblem };

export interface CommentsSource {
  counts(ids: readonly string[]): Promise<Map<string, CommentCounts>>;
  /** A game's visible comments, newest first (at most `COMMENTS_PAGE`). */
  list(game: string): Promise<CommentRow[]>;
  post(game: string, body: string): Promise<PostResult>;
  /** The author's own comment, or any on the caller's own game: true when it went. */
  remove(id: number): Promise<boolean>;
  /** Hides it for everyone pending review: true when the report was taken. */
  report(id: number): Promise<boolean>;
}

/** How many comments a thread shows (newest first). */
export const COMMENTS_PAGE = 50;

/** Who may see comments at all: a signed-in account whose band says 16 and over. A guest, a teen and an unknown band see nothing. */
export const commentsViewer = (view: AccountView): boolean => view.kind === 'account' && view.band === 'adult';

/** The sheet's words (the locked voice: plain, short, sentence case). A refusal never says why. */
export const COMMENT_COPY = {
  button: 'Comment',
  title: 'Comments',
  lead: 'Only players of 16 and over see comments. Be kind: every comment is checked first.',
  close: 'Close comments',
  loading: 'Loading comments',
  failed: 'The comments didn’t load.',
  retry: 'Try again',
  empty: 'No comments yet. Say something nice.',
  field: 'Add a comment',
  post: 'Post',
  posting: 'Posting',
  refused: 'That comment can’t be posted.',
  limit: 'That’s all the comments for today. Try again tomorrow.',
  handle: 'Pick a handle on your profile to comment.',
  closed: 'Comments are off on this game.',
  unavailable: 'Comments can’t be posted right now. Try again in a moment.',
  report: 'Report',
  reportAsk: 'Report this comment? It’s hidden for everyone while we check it.',
  reportYes: 'Report it',
  reported: 'Thanks. That comment is hidden while we check it.',
  delete: 'Delete',
  deleteAsk: 'Delete this comment?',
  deleteYes: 'Delete it',
  deleted: 'Comment deleted.',
  keep: 'Keep it',
  failedAct: 'That didn’t work. Try again.',
} as const;

/** What the composer says after a refusal or a problem (never the filter's reason). */
export function postProblemLine(problem: PostProblem): string {
  if (problem === 'limit') return COMMENT_COPY.limit;
  if (problem === 'handle') return COMMENT_COPY.handle;
  if (problem === 'closed') return COMMENT_COPY.closed;
  if (problem === 'unavailable' || problem === 'session') return COMMENT_COPY.unavailable;
  return COMMENT_COPY.refused;
}

/** "300 characters left", "1 character left". */
export function commentLeft(text: string): string {
  const left = Math.max(0, COMMENT_MAX - text.length);
  return left === 1 ? '1 character left' : `${left} characters left`;
}

/** A comment's age, short: "now", "5m", "3h", "2d", else the date. */
export function commentAge(at: string, now: number = Date.now()): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(then).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);

/** `public.comment_counts` rows: whether comments are on, and counts only from the threshold (the server's rule, held here too). */
export function parseCommentCounts(rows: unknown): Map<string, CommentCounts> {
  const out = new Map<string, CommentCounts>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!isRecord(row) || typeof row.game !== 'string') continue;
    const plays = count(row.plays);
    const real = plays !== null && plays >= COUNTS_MIN;
    const open = row.open === true;
    out.set(row.game, { open, comments: open && real ? count(row.comments) : null, shares: real ? count(row.shares) : null });
  }
  return out;
}

/** The comments' rows (the public columns), the ones that read, newest first. */
export function parseCommentRows(rows: unknown): CommentRow[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .flatMap((row): CommentRow[] =>
      isRecord(row) && typeof row.id === 'number' && isHandle(row.author_handle) && typeof row.body === 'string' && row.body && typeof row.created_at === 'string'
        ? [{ id: row.id, handle: row.author_handle, avatar: isAvatar(row.author_avatar) ? row.author_avatar : '', body: row.body, at: row.created_at }]
        : [],
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
}

/** The game a thread is about: its id and title, and its creator's handle (the creator may delete any comment on it). */
export type CommentTarget = Pick<CatalogEntry, 'id' | 'title'> & { creatorHandle?: string | undefined };

/** What the app hands every card and the sheet, only for a viewer who may see comments (else null: nothing changes). */
export interface CommentsActions {
  source: CommentsSource;
  counts: CountsCache<CommentCounts>;
  /** The viewer's own handle and avatar (its own comments, its own games), if it picked one. */
  me: { handle?: string; avatar?: string };
  /** Opens the thread of a game. */
  open(entry: CommentTarget): void;
}

export const CommentsContext = createContext<CommentsActions | null>(null);

/** The comment counts cache on a source (one batch per tick, like the rail's other counts). */
export const createCommentCountsCache = (source: CommentsSource): CountsCache<CommentCounts> => createBatchCache<CommentCounts>({ fetch: (ids) => source.counts(ids) });

declare global {
  interface Window {
    /** Dev builds only: the e2e's stand-in for the server's comment calls (v1.1 step 6). */
    __sapComments?: CommentsSource;
  }
}

/** The app's comments source: the cloud's, else the dev stand-in (dev builds), else null. */
export function appComments(): CommentsSource | null {
  const cloud = appCloud();
  if (cloud) return cloud.comments;
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__sapComments) return window.__sapComments;
  return null;
}

/**
 * The design lint's and dev's seed (`?comments=seed` with `account=seed`): three comments in memory, real
 * looking counts, posting that always passes. Never in production (the app asks for it only where seeds are allowed).
 */
export function seedComments(now: number = Date.now()): CommentsSource {
  const minutes = (n: number) => new Date(now - n * 60_000).toISOString();
  let rows: CommentRow[] = [
    { id: 3, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good. Took me ages to time the jumps.', at: minutes(4) },
    { id: 2, handle: 'tom_tom', avatar: 'wave-pink', body: 'Beat 1,240 on my second try!', at: minutes(95) },
    { id: 1, handle: 'lena_k', avatar: 'leaf-lime', body: 'Love the music.', at: minutes(60 * 26) },
  ];
  let next = 4;
  return {
    counts: async (ids) => new Map(ids.map((id) => [id, { open: true, comments: rows.length + 21, shares: 31 }])),
    list: async () => rows,
    post: async (_game, body) => {
      const id = next++;
      return { ok: true, id, body, at: new Date().toISOString() };
    },
    remove: async (id) => {
      rows = rows.filter((row) => row.id !== id);
      return true;
    },
    report: async (id) => {
      rows = rows.filter((row) => row.id !== id);
      return true;
    },
  };
}
