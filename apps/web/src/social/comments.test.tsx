import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { testTracker } from '../test/events';
import { ActionRail } from './ActionRail';
import {
  COMMENT_COPY,
  QUICK_EMOJI,
  commentAge,
  commentLeft,
  commentsViewer,
  createCommentCountsCache,
  likeLabel,
  mentionOf,
  parseCommentCounts,
  parseCommentRows,
  parseThreadRows,
  postProblemLine,
  replyingTo,
  seedComments,
  threadOf,
  viewReplies,
  type CommentCounts,
  type CommentsActions,
  type CommentsSource,
  type PostProblem,
} from './comments';
import { likeBuzz } from './HeartBurst';
import { createReactionsStore } from './reactions';

// v1.1 step 6: who sees comments (the visibility rule on the client), the parsers holding the 20-play rule,
// the composer's words, the rail's Comment and Share counts for a viewer of 16 and over only.

const ENTRY = { id: 'dune-dash', title: 'Dune Dash', template: 'runner', creatorHandle: 'swipeandplay' };

function source(counts: Partial<CommentCounts> | null = { open: true, comments: 24, shares: 31 }): CommentsSource & { counts: ReturnType<typeof vi.fn> } {
  return {
    counts: vi.fn(async (ids: readonly string[]) => new Map(counts ? ids.map((id) => [id, { open: true, comments: null, shares: null, ...counts }]) : [])),
    list: vi.fn(async () => ({ rows: [], social: true })),
    post: vi.fn(async () => ({ ok: false as const, problem: 'refused' as const })),
    remove: vi.fn(async () => true),
    report: vi.fn(async () => true),
    like: vi.fn(async () => null),
    pin: vi.fn(async () => false),
  };
}

function actions(from: CommentsSource, open = vi.fn()): CommentsActions {
  return { source: from, counts: createCommentCountsCache(from), me: { handle: 'sam_plays' }, open };
}

function rail(comments: CommentsActions | null) {
  return render(<ActionRail entry={ENTRY} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} shareEnv={{}} soonId="soon" comments={comments} reducedMotion />);
}

describe('who sees comments (v1.1 step 6)', () => {
  it('a signed-in account of 16 and over only: never a guest, a teen or an account whose band is unknown', () => {
    expect(commentsViewer({ kind: 'account', id: 'a', band: 'adult' })).toBe(true);
    expect(commentsViewer({ kind: 'account', id: 'a', band: 'teen' })).toBe(false);
    expect(commentsViewer({ kind: 'account', id: 'a' })).toBe(false);
    expect(commentsViewer({ kind: 'guest' })).toBe(false);
  });

  it('for a guest or a teen (no context) the rail is exactly as before: no Comment, no share count, nothing asked', async () => {
    const from = source();
    const { container } = rail(null);
    await act(async () => {});
    expect(screen.queryByTestId('rail-comment')).toBeNull();
    expect(within(container).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Like', 'Share', 'Save', 'More']);
    expect(from.counts).not.toHaveBeenCalled();
  });

  it('for a viewer of 16 and over: Comment after Like with the real count, and the share count (the comment counts’ while the game counts send none)', async () => {
    const open = vi.fn();
    const from = source();
    rail(actions(from, open));
    const comment = await screen.findByTestId('rail-comment');
    expect(comment.textContent).toBe('24');
    expect(comment.getAttribute('aria-label')).toBe('Comment, 24 comments');
    expect(screen.getByRole('button', { name: 'Share, 31 shares' }).textContent).toBe('31');
    const names = screen.getAllByRole('button').map((b) => b.dataset.action);
    expect(names, 'Instagram’s order (2026-12-09)').toEqual(['like', 'comment', 'share', 'save', 'more']);
    act(() => comment.click());
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'dune-dash', creatorHandle: 'swipeandplay' }));
    expect(from.counts).toHaveBeenCalledWith(['dune-dash']);
  });

  it('a count of 0 (or none): the words, no numbers (2026-12-09: a number from the first comment or share)', async () => {
    rail(actions(source({ open: true, comments: 0, shares: null })));
    const comment = await screen.findByTestId('rail-comment');
    expect(comment.getAttribute('aria-label')).toBe(COMMENT_COPY.button);
    expect(comment.textContent, 'the icon alone').toBe('');
    expect(screen.getByRole('button', { name: 'Share' }).textContent).toBe('');
  });

  it('comments off on the game: no Comment button for anyone', async () => {
    const from = source({ open: false });
    rail(actions(from));
    await waitFor(() => expect(from.counts).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('rail-comment')).toBeNull();
  });
});

describe('the comment parsers and words (v1.1 step 6)', () => {
  it('counts from the first event (2026-12-09: no plays floor); a closed game has no comment count, a teen creator’s no share count', () => {
    const map = parseCommentCounts([
      { game: 'a', open: true, plays: 25, comments: 3, shares: 7 },
      { game: 'b', open: true, plays: 1, comments: 3, shares: 0 },
      { game: 'c', open: false, plays: 40, comments: 9, shares: 2 },
      { game: 'd', open: false, plays: 40, comments: null, shares: null },
      { game: 7 },
    ]);
    expect(Object.fromEntries(map)).toEqual({
      a: { open: true, comments: 3, shares: 7 },
      b: { open: true, comments: 3, shares: 0 },
      c: { open: false, comments: null, shares: 2 },
      d: { open: false, comments: null, shares: null },
    });
  });

  it('keeps the rows that read, newest first', () => {
    const rows = parseCommentRows([
      { id: 1, author_handle: 'mia_plays', author_avatar: 'star-pink', body: 'old', created_at: '2026-11-20T10:00:00Z' },
      { id: 2, author_handle: 'tom_tom', author_avatar: 'not-an-avatar', body: 'new', created_at: '2026-11-22T10:00:00Z' },
      { id: 3, author_handle: 'Bad Handle', body: 'x', created_at: '2026-11-22T10:00:00Z' },
      { id: 4, author_handle: 'lena_k', body: '', created_at: '2026-11-22T10:00:00Z' },
    ]);
    expect(rows.map((r) => [r.id, r.avatar])).toEqual([
      [2, ''],
      [1, 'star-pink'],
    ]);
  });

  it('a refusal never says why; the other problems say what to do', () => {
    for (const problem of ['refused', 'fields'] as PostProblem[]) expect(postProblemLine(problem)).toBe('That comment can’t be posted.');
    expect(postProblemLine('limit')).toBe(COMMENT_COPY.limit);
    expect(postProblemLine('handle')).toBe(COMMENT_COPY.handle);
    expect(postProblemLine('unavailable')).toBe(COMMENT_COPY.unavailable);
    expect(Object.values(COMMENT_COPY).join(' ')).not.toMatch(/insult|slur|sexual|link|phone|email|profan/i);
  });

  it('counts the characters left and says a comment’s age shortly', () => {
    expect(commentLeft('')).toBe('300 characters left');
    expect(commentLeft('a'.repeat(299))).toBe('1 character left');
    const now = Date.parse('2026-11-23T12:00:00Z');
    expect(commentAge('2026-11-23T11:59:40Z', now)).toBe('now');
    expect(commentAge('2026-11-23T11:55:00Z', now)).toBe('5m');
    expect(commentAge('2026-11-23T09:00:00Z', now)).toBe('3h');
    expect(commentAge('2026-11-21T12:00:00Z', now)).toBe('2d');
    // 2026-12-09: weeks from the seventh day, as Instagram says it.
    expect(commentAge('2026-11-16T12:00:00Z', now)).toBe('1w');
    expect(commentAge('2026-11-09T11:00:00Z', now)).toBe('2w');
    expect(commentAge('2026-10-01T12:00:00Z', now)).toBe('7w');
  });

  it('the design lint’s seed is a working thread in memory (replies, likes, a pin)', async () => {
    const seeded = seedComments(Date.parse('2026-11-23T12:00:00Z'));
    expect((await seeded.list('x')).rows.filter((r) => r.parent == null).map((r) => r.handle)).toEqual(['mia_plays', 'tom_tom', 'lena_k']);
    expect((await seeded.counts(['x'])).get('x')).toEqual({ open: true, comments: 26, shares: 31 });
    expect(await seeded.like(1, true)).toEqual({ likes: 1, liked: true });
    expect(await seeded.pin(1, true)).toBe(true);
    expect((await seeded.post('x', '@tom_tom yes', 4)) as { parent?: number | null }).toMatchObject({ ok: true, parent: 3 });
    expect(await seeded.report(3)).toBe(true);
    expect((await seeded.list('x')).rows.map((r) => [r.id, r.pinned ?? false])).toEqual([[2, false], [1, true]]);
  });

  it('2026-12-09: the thread rows from comment_thread, in order: pinned, most liked, newest; replies oldest first', () => {
    const at = (h: number) => `2026-11-23T${String(h).padStart(2, '0')}:00:00Z`;
    const rows = parseThreadRows([
      { id: 1, parent: null, handle: 'mia_plays', avatar: 'star-pink', body: 'a', created_at: at(9), likes: 4, liked: false, by_creator: false, creator_avatar: null, pinned: false },
      { id: 2, parent: null, handle: 'tom_tom', avatar: 'nope', body: 'b', created_at: at(10), likes: 0, liked: true, by_creator: true, creator_avatar: 'leaf-lime', pinned: true },
      { id: 3, parent: null, handle: 'lena_k', avatar: 'leaf-lime', body: 'c', created_at: at(11), likes: 4, pinned: false },
      { id: 4, parent: 1, handle: 'lena_k', avatar: 'leaf-lime', body: 'd', created_at: at(12), likes: -2, pinned: true },
      { id: 5, parent: 1, handle: 'tom_tom', avatar: 'wave-pink', body: 'e', created_at: at(11), likes: 1 },
      { id: 6, parent: null, handle: 'Bad', body: 'x', created_at: at(9) },
    ]);
    expect(rows.map((r) => r.id)).toEqual([2, 3, 1, 5, 4]);
    expect(rows[0]).toMatchObject({ avatar: '', liked: true, byCreator: true, creatorAvatar: 'leaf-lime', pinned: true });
    expect(rows[4]).toMatchObject({ parent: 1, likes: 0, pinned: false });
    expect(threadOf(rows).map((g) => [g.comment.id, g.replies.map((r) => r.id)])).toEqual([[2, []], [3, []], [1, [5, 4]]]);
  });

  it('part 4b: a thread row carries the author’s photo (a screened key only), the badge and the creator’s photo beside its like', () => {
    const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'d'.repeat(64)}.webp`;
    const [row] = parseThreadRows([
      { id: 1, parent: null, handle: 'mia_plays', avatar: 'star-pink', body: 'a', created_at: '2026-11-23T09:00:00Z', likes: 0, by_creator: true, creator_avatar: 'leaf-lime', photo: PHOTO, verified: true, creator_photo: PHOTO },
    ]);
    expect(row).toMatchObject({ photo: PHOTO, verified: true, creatorPhoto: PHOTO });
    const [plain] = parseThreadRows([{ id: 2, parent: null, handle: 'tom_tom', avatar: 'wave-pink', body: 'b', created_at: '2026-11-23T09:00:00Z', photo: 'http://x/y.png', verified: 'yes', by_creator: false, creator_photo: PHOTO }]);
    expect(plain?.photo).toBeUndefined();
    expect(plain?.verified).toBeUndefined();
    expect(plain?.creatorPhoto).toBeUndefined();
  });

  it('2026-12-09: the words of the panel like Instagram', () => {
    expect(viewReplies(1)).toBe('View 1 reply');
    expect(viewReplies(12)).toBe('View 12 replies');
    expect(replyingTo('mia_plays')).toBe('Replying to @mia_plays');
    expect(mentionOf('mia_plays')).toBe('@mia_plays ');
    expect(likeLabel('mia_plays', 0)).toBe('Like @mia_plays’s comment');
    expect(likeLabel('mia_plays', 1)).toBe('Like @mia_plays’s comment, 1 like');
    expect(likeLabel('mia_plays', 1200)).toBe('Like @mia_plays’s comment, 1,200 likes');
    // The owner's row (heart, raised hands, fire, clapping, crying, heart eyes, open mouth, tears of joy), by code point; the
    // heart keeps its emoji style so it shows red.
    expect(QUICK_EMOJI.map((e) => [...e].map((c) => c.codePointAt(0)!.toString(16)).join(' '))).toEqual([
      '2764 fe0f', '1f64c', '1f525', '1f44f', '1f622', '1f60d', '1f62e', '1f602',
    ]);
    expect(postProblemLine('parent')).toBe(COMMENT_COPY.parent);
  });
});

describe('the like’s vibration (v1.1 step 6)', () => {
  it('buzzes briefly where the browser allows it, never under reduced motion or without the API', () => {
    const vibrate = vi.fn(() => true);
    expect(likeBuzz(false, { vibrate })).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(12);
    expect(likeBuzz(true, { vibrate })).toBe(false);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(likeBuzz(false, {})).toBe(false);
    expect(likeBuzz(false, { vibrate: () => { throw new Error('blocked'); } })).toBe(false);
  });
});
