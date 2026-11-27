import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { testTracker } from '../test/events';
import { ActionRail } from './ActionRail';
import { COMMENT_COPY, commentAge, commentLeft, commentsViewer, createCommentCountsCache, parseCommentCounts, parseCommentRows, postProblemLine, seedComments, type CommentCounts, type CommentsActions, type CommentsSource, type PostProblem } from './comments';
import { likeBuzz } from './HeartBurst';
import { createReactionsStore } from './reactions';

// v1.1 step 6: who sees comments (the visibility rule on the client), the parsers holding the 20-play rule,
// the composer's words, the rail's Comment and Share counts for a viewer of 16 and over only.

const ENTRY = { id: 'dune-dash', title: 'Dune Dash', template: 'runner', creatorHandle: 'swipeandplay' };

function source(counts: Partial<CommentCounts> | null = { open: true, comments: 24, shares: 31 }): CommentsSource & { counts: ReturnType<typeof vi.fn> } {
  return {
    counts: vi.fn(async (ids: readonly string[]) => new Map(counts ? ids.map((id) => [id, { open: true, comments: null, shares: null, ...counts }]) : [])),
    list: vi.fn(async () => []),
    post: vi.fn(async () => ({ ok: false as const, problem: 'refused' as const })),
    remove: vi.fn(async () => true),
    report: vi.fn(async () => true),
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
    expect(within(container).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Like', 'Save', 'Challenge a friend', 'More']);
    expect(from.counts).not.toHaveBeenCalled();
  });

  it('for a viewer of 16 and over: Comment after Like with the real count, and the real share count', async () => {
    const open = vi.fn();
    const from = source();
    rail(actions(from, open));
    const comment = await screen.findByTestId('rail-comment');
    expect(comment.textContent).toBe('24');
    expect(comment.getAttribute('aria-label')).toBe('Comment, 24 comments');
    expect(screen.getByRole('button', { name: 'Challenge a friend, 31 shares' }).textContent).toBe('31');
    const names = screen.getAllByRole('button').map((b) => b.dataset.action);
    expect(names, 'TikTok’s order (v2.0 step 24)').toEqual(['like', 'comment', 'save', 'challenge', 'more']);
    act(() => comment.click());
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'dune-dash', creatorHandle: 'swipeandplay' }));
    expect(from.counts).toHaveBeenCalledWith(['dune-dash']);
  });

  it('under 20 plays: the words, no numbers; comments off on the game (a creator under 16): no Comment at all', async () => {
    rail(actions(source({ open: true, comments: null, shares: null })));
    const comment = await screen.findByTestId('rail-comment');
    expect(comment.getAttribute('aria-label')).toBe(COMMENT_COPY.button);
    expect(comment.textContent, 'the icon alone').toBe('');
    expect(screen.getByRole('button', { name: 'Challenge a friend' }).textContent).toBe('');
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
  it('counts only from 20 plays; a closed game has no comment count', () => {
    const map = parseCommentCounts([
      { game: 'a', open: true, plays: 25, comments: 3, shares: 7 },
      { game: 'b', open: true, plays: 5, comments: 3, shares: 7 },
      { game: 'c', open: false, plays: 40, comments: 9, shares: 2 },
      { game: 7 },
    ]);
    expect(Object.fromEntries(map)).toEqual({ a: { open: true, comments: 3, shares: 7 }, b: { open: true, comments: null, shares: null }, c: { open: false, comments: null, shares: 2 } });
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
    expect(commentAge('2026-10-01T12:00:00Z', now)).toBe('1 Oct');
  });

  it('the design lint’s seed is a working thread in memory', async () => {
    const seeded = seedComments(Date.parse('2026-11-23T12:00:00Z'));
    expect((await seeded.list('x')).map((r) => r.handle)).toEqual(['mia_plays', 'tom_tom', 'lena_k']);
    expect((await seeded.counts(['x'])).get('x')).toEqual({ open: true, comments: 24, shares: 31 });
    expect(await seeded.report(3)).toBe(true);
    expect((await seeded.list('x')).map((r) => r.id)).toEqual([2, 1]);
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
