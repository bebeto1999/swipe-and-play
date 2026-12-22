import { t, tn } from '@sap/shared/i18n';
import { createContext } from 'react';
import { COMMENT_MAX, isAvatar, isHandle, isScreenedPhotoPath } from '@sap/shared';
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
 *
 * The owner's request of 2026-12-09 ("make the same comment panel as Instagram"): the thread comes from
 * `public.comment_thread` (pinned first, then the most liked, then the newest; replies one level deep under their
 * comment), with likes on a comment (`like_comment` / `unlike_comment`), the creator's like, and one comment per game
 * the creator pins (`pin_comment` / `unpin_comment`). A reply posts through the same function as a comment.
 */
export const COMMENTS_SEED_PARAM = 'comments';

/**
 * A visible comment as the thread shows it. Since 2026-12-09 (comments like Instagram, `public.comment_thread`) a row says
 * the comment it answers (a reply, one level deep), its likes and whether the viewer gave one, whether the game's creator
 * liked it (with the creator's avatar) and whether it is the game's pinned comment. A server without them leaves them out:
 * no hearts, replies or pin (`CommentThread.social`).
 */
export interface CommentRow {
  id: number;
  handle: string;
  avatar: string;
  body: string;
  /** When it was posted (ISO). */
  at: string;
  /** The comment it answers (a reply); null or absent: a comment. */
  parent?: number | null;
  likes?: number;
  liked?: boolean;
  /** The game's creator liked it (shown with the creator's avatar). */
  byCreator?: boolean;
  creatorAvatar?: string;
  /**
   * Faces everywhere (part 4b, `20261210080000_milestones.sql`'s `comment_thread`): the author's screened photo (the server
   * sends one for 16 and over only), the author's verified badge, and the creator's photo beside "by creator".
   */
  photo?: string;
  verified?: boolean;
  creatorPhoto?: string;
  /** The game's one pinned comment (shown first, "Pinned"). */
  pinned?: boolean;
}

/** A game's thread: its rows, and whether the server has likes, replies and pins (false: the older table read). */
export interface CommentThread {
  rows: CommentRow[];
  social: boolean;
}

/** A like's answer: the comment's likes and whether the viewer's is among them. */
export interface CommentLike {
  likes: number;
  liked: boolean;
}

/**
 * Per game: whether comments are on (off on a game by a creator under 16), and the real counts (null where the server sends
 * none: comments that are off, a teen creator's game). Since 2026-12-09 from the first event, no plays floor.
 */
export interface CommentCounts {
  open: boolean;
  comments: number | null;
  shares: number | null;
}

/** `parent` (2026-12-09): the comment a reply answers is not there any more. */
export type PostProblem = 'refused' | 'limit' | 'handle' | 'closed' | 'parent' | 'session' | 'fields' | 'unavailable';
/** A posted comment; `parent` is the comment a reply was attached to (a reply to a reply goes under its comment). */
export type PostResult = { ok: true; id: number; body: string; at: string; parent?: number | null } | { ok: false; problem: PostProblem };

export interface CommentsSource {
  counts(ids: readonly string[]): Promise<Map<string, CommentCounts>>;
  /** A game's thread (at most `COMMENTS_PAGE` comments, and at most as many replies under each). */
  list(game: string): Promise<CommentThread>;
  /** A comment, or with `parent` a reply to that comment (the same path, limit and filter). */
  post(game: string, body: string, parent?: number | null): Promise<PostResult>;
  /** The author's own comment, or any on the caller's own game: true when it went. */
  remove(id: number): Promise<boolean>;
  /** Hides it for everyone pending review: true when the report was taken. */
  report(id: number): Promise<boolean>;
  /** 2026-12-09: likes a comment (`on`) or takes the like back; null when that did not work. */
  like(id: number, on: boolean): Promise<CommentLike | null>;
  /** 2026-12-09: the game's creator pins a comment (one per game: it replaces the last) or unpins it; true when it worked. */
  pin(id: number, on: boolean): Promise<boolean>;
}

/** How many comments a thread shows (pinned first, then the most liked, then the newest). */
export const COMMENTS_PAGE = 50;

/** Who may see comments at all: a signed-in account whose band says 16 and over. A guest, a teen and an unknown band see nothing. */
export const commentsViewer = (view: AccountView): boolean => view.kind === 'account' && view.band === 'adult';

/** The sheet's words (the locked voice: plain, short, sentence case). A refusal never says why. */
export const COMMENT_COPY = {
  button: t('Comment'),
  title: t('Comments'),
  lead: t('Only players of 16 and over see comments. Be kind: every comment is checked first.'),
  close: t('Close comments'),
  loading: t('Loading comments'),
  failed: t('The comments didn’t load.'),
  retry: t('Try again'),
  empty: t('No comments yet. Say something nice.'),
  field: t('Add a comment…'),
  replyField: t('Add a reply…'),
  post: t('Post'),
  posting: t('Posting'),
  refused: t('That comment can’t be posted.'),
  limit: t('That’s all the comments for today. Try again tomorrow.'),
  handle: t('Pick a handle on your profile to comment.'),
  closed: t('Comments are off on this game.'),
  parent: t('That comment isn’t there any more.'),
  unavailable: t('Comments can’t be posted right now. Try again in a moment.'),
  // 2026-12-09, comments like Instagram.
  reply: t('Reply'),
  stopReply: t('Stop replying'),
  hideReplies: t('Hide replies'),
  pinned: t('Pinned'),
  byCreator: 'by creator',
  more: t('More'),
  pin: t('Pin'),
  unpin: t('Unpin'),
  pinnedNote: t('Comment pinned.'),
  unpinnedNote: t('Comment unpinned.'),
  cancel: t('Cancel'),
  emoji: t('Quick emoji'),
  report: t('Report'),
  reportAsk: t('Report this comment? It’s hidden for everyone while we check it.'),
  reportYes: t('Report it'),
  reported: t('Thanks. That comment is hidden while we check it.'),
  delete: t('Delete'),
  deleteAsk: t('Delete this comment?'),
  deleteYes: t('Delete it'),
  deleted: t('Comment deleted.'),
  keep: t('Keep it'),
  failedAct: t('That didn’t work. Try again.'),
} as const;

/** What the composer says after a refusal or a problem (never the filter's reason). */
export function postProblemLine(problem: PostProblem): string {
  if (problem === 'limit') return COMMENT_COPY.limit;
  if (problem === 'handle') return COMMENT_COPY.handle;
  if (problem === 'closed') return COMMENT_COPY.closed;
  if (problem === 'parent') return COMMENT_COPY.parent;
  if (problem === 'unavailable' || problem === 'session') return COMMENT_COPY.unavailable;
  return COMMENT_COPY.refused;
}

/** The quick emoji row over the field (2026-12-09, as Instagram has it): one tap adds one. */
export const QUICK_EMOJI = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'] as const;

/** "Replying to @mia_plays". */
export const replyingTo = (handle: string): string => t`Replying to @${handle}`;

/** "View 1 reply", "View 12 replies". */
export const viewReplies = (n: number): string => tn(n, 'View 1 reply', 'View {n} replies');

/** A reply to a reply starts with the handle it answers: "@mia_plays ". */
export const mentionOf = (handle: string): string => `@${handle} `;

/**
 * What a comment's heart says to a screen reader: "Like @mia_plays’s comment" (the pressed state says whether it is
 * liked), with its count when there is one.
 */
export function likeLabel(handle: string, likes: number): string {
  const base = t`Like @${handle}’s comment`;
  return likes > 0 ? `${base}, ${tn(likes, '{n} like', '{n} likes')}` : base;
}

/**
 * The order of a thread's comments (2026-12-09): the pinned one first, then the most liked, then the newest. Replies read
 * oldest first under their comment.
 */
export function orderComments(rows: readonly CommentRow[]): CommentRow[] {
  return [...rows].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || (b.likes ?? 0) - (a.likes ?? 0) || Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
}

export const orderReplies = (rows: readonly CommentRow[]): CommentRow[] => [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id - b.id);

/** A thread in the sheet's shape: the comments in order, each with its replies (a reply whose comment is not there is dropped). */
export function threadOf(rows: readonly CommentRow[]): Array<{ comment: CommentRow; replies: CommentRow[] }> {
  const tops = orderComments(rows.filter((row) => row.parent == null));
  const ids = new Set(tops.map((row) => row.id));
  const under = new Map<number, CommentRow[]>();
  for (const row of rows) {
    if (row.parent == null || !ids.has(row.parent)) continue;
    under.set(row.parent, [...(under.get(row.parent) ?? []), row]);
  }
  return tops.map((comment) => ({ comment, replies: orderReplies(under.get(comment.id) ?? []) }));
}

/** "300 characters left", "1 character left". */
export function commentLeft(text: string): string {
  const left = Math.max(0, COMMENT_MAX - text.length);
  return tn(left, '1 character left', '{n} characters left');
}

/** A comment's age, short, as Instagram says it: "now", "5m", "3h", "2d", then weeks ("2w", since 2026-12-09). */
export function commentAge(at: string, now: number = Date.now()): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return t('now');
  if (minutes < 60) return t`${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t`${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return t`${days}d`;
  return t`${Math.floor(days / 7)}w`;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);

/** `public.comment_counts` rows: whether comments are on, and the real counts (since 2026-12-09 from the first event). */
export function parseCommentCounts(rows: unknown): Map<string, CommentCounts> {
  const out = new Map<string, CommentCounts>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!isRecord(row) || typeof row.game !== 'string') continue;
    const open = row.open === true;
    out.set(row.game, { open, comments: open ? count(row.comments) : null, shares: count(row.shares) });
  }
  return out;
}

/**
 * `public.comment_thread` rows (2026-12-09): the ones that read, with their likes, the creator's like and the pin, in the
 * thread's order (`orderComments`, then the replies oldest first).
 */
export function parseThreadRows(rows: unknown): CommentRow[] {
  if (!Array.isArray(rows)) return [];
  const read = rows.flatMap((row): CommentRow[] => {
    if (!isRecord(row) || typeof row.id !== 'number' || !isHandle(row.handle) || typeof row.body !== 'string' || !row.body || typeof row.created_at !== 'string') return [];
    const parent = typeof row.parent === 'number' ? row.parent : null;
    return [
      {
        id: row.id,
        handle: row.handle,
        avatar: isAvatar(row.avatar) ? row.avatar : '',
        body: row.body,
        at: row.created_at,
        parent,
        likes: count(row.likes) ?? 0,
        liked: row.liked === true,
        byCreator: row.by_creator === true,
        creatorAvatar: row.by_creator === true && isAvatar(row.creator_avatar) ? row.creator_avatar : '',
        pinned: parent === null && row.pinned === true,
        ...(isScreenedPhotoPath(row.photo) ? { photo: row.photo } : {}),
        ...(row.verified === true ? { verified: true } : {}),
        ...(row.by_creator === true && isScreenedPhotoPath(row.creator_photo) ? { creatorPhoto: row.creator_photo } : {}),
      },
    ];
  });
  return [...orderComments(read.filter((row) => row.parent === null)), ...orderReplies(read.filter((row) => row.parent !== null))];
}

/** The comments' rows (the public columns, the older table read), the ones that read, newest first. */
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
 * The design lint's and dev's seed (`?comments=seed` with `account=seed`): three comments in memory (one with two replies,
 * one liked by the creator), real looking counts, posting that always passes, likes and pins that work. Never in production
 * (the app asks for it only where seeds are allowed).
 */
export function seedComments(now: number = Date.now()): CommentsSource {
  const minutes = (n: number) => new Date(now - n * 60_000).toISOString();
  let rows: CommentRow[] = [
    { id: 3, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good. Took me ages to time the jumps.', at: minutes(4), likes: 12, liked: false, byCreator: true, creatorAvatar: 'moon-paper', verified: true },
    { id: 2, handle: 'tom_tom', avatar: 'wave-pink', body: 'Beat 1,240 on my second try!', at: minutes(95), likes: 3, liked: true },
    { id: 1, handle: 'lena_k', avatar: 'leaf-lime', body: 'Love the music.', at: minutes(60 * 26), likes: 0 },
    { id: 4, handle: 'tom_tom', avatar: 'wave-pink', body: 'Same, the jumps are tight.', at: minutes(3), parent: 3, likes: 1 },
    { id: 5, handle: 'lena_k', avatar: 'leaf-lime', body: '@tom_tom try holding the jump longer', at: minutes(2), parent: 3, likes: 0 },
  ];
  let next = 6;
  const drop = (id: number) => {
    rows = rows.filter((row) => row.id !== id && row.parent !== id);
  };
  return {
    counts: async (ids) => new Map(ids.map((id) => [id, { open: true, comments: rows.length + 21, shares: 31 }])),
    list: async () => ({ rows, social: true }),
    post: async (_game, body, parent) => {
      const id = next++;
      const top = parent == null ? null : (rows.find((row) => row.id === parent)?.parent ?? parent);
      return { ok: true, id, body, at: new Date().toISOString(), parent: top };
    },
    remove: async (id) => (drop(id), true),
    report: async (id) => (drop(id), true),
    like: async (id, on) => {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      const likes = Math.max(0, (row.likes ?? 0) + (on === Boolean(row.liked) ? 0 : on ? 1 : -1));
      rows = rows.map((r) => (r.id === id ? { ...r, likes, liked: on } : r));
      return { likes, liked: on };
    },
    pin: async (id, on) => {
      rows = rows.map((r) => ({ ...r, pinned: on ? r.id === id : r.id === id ? false : r.pinned }));
      return true;
    },
  };
}
