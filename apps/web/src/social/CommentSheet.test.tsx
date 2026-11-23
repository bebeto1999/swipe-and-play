import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CommentSheet } from './CommentSheet';
import { COMMENT_COPY, type CommentRow, type CommentsSource, type PostResult } from './comments';

// v1.1 step 6: the comment sheet on its own: the thread newest first, posting, a calm refusal, report and
// delete where allowed, the handle line, and the modal's keys.

const NOW = Date.parse('2026-11-23T12:00:00Z');
const ROWS: CommentRow[] = [
  { id: 3, handle: 'mia_plays', avatar: 'star-pink', body: 'So good.', at: '2026-11-23T11:56:00Z' },
  { id: 2, handle: 'sam_plays', avatar: 'bolt-lime', body: 'My own words.', at: '2026-11-23T10:00:00Z' },
];

function fake(post: PostResult = { ok: true, id: 9, body: 'Love it', at: '2026-11-23T12:00:00Z' }, rows: CommentRow[] = ROWS): CommentsSource & Record<'list' | 'post' | 'remove' | 'report', ReturnType<typeof vi.fn>> {
  return {
    counts: async () => new Map(),
    list: vi.fn(async () => rows),
    post: vi.fn(async () => post),
    remove: vi.fn(async () => true),
    report: vi.fn(async () => true),
  };
}

function open(source: CommentsSource, me: { handle?: string; avatar?: string } = { handle: 'sam_plays', avatar: 'bolt-lime' }, creatorHandle = 'swipeandplay') {
  const onClose = vi.fn();
  const onChanged = vi.fn();
  const utils = render(<CommentSheet game={{ id: 'dune-dash', title: 'Dune Dash', creatorHandle }} source={source} me={me} onClose={onClose} onChanged={onChanged} now={() => NOW} />);
  return { ...utils, onClose, onChanged, sheet: screen.getByTestId('comment-sheet') };
}

describe('CommentSheet (v1.1 step 6)', () => {
  it('is a modal dialog listing the thread newest first, each with its avatar, handle and age; focus on the field', async () => {
    const source = fake();
    const { sheet } = open(source);
    const dialog = within(sheet).getByRole('dialog', { name: COMMENT_COPY.title });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(sheet).getByText(COMMENT_COPY.loading).getAttribute('role')).toBe('status');
    const rows = await within(sheet).findAllByTestId('comment');
    expect(rows.map((row) => row.querySelector('.comment__text')?.textContent)).toEqual(['So good.', 'My own words.']);
    expect(rows[0]?.querySelector('.comment__handle')?.textContent).toBe('@mia_plays');
    expect(rows[0]?.querySelector('time')?.textContent).toBe('4m');
    expect(rows[0]?.querySelector('.avatar')).not.toBeNull();
    expect(document.activeElement).toBe(within(sheet).getByTestId('comment-field'));
    expect(source.list).toHaveBeenCalledWith('dune-dash');
  });

  it('posts: the counter, the pink Post, the new comment on top, the field emptied, the rail told', async () => {
    const source = fake();
    const { sheet, onChanged } = open(source);
    await within(sheet).findAllByTestId('comment');
    const field = within(sheet).getByTestId('comment-field');
    expect(field.getAttribute('maxlength')).toBe('300');
    fireEvent.change(field, { target: { value: 'Love it' } });
    expect(within(sheet).getByTestId('comment-left').textContent).toBe('293 characters left');
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(source.post).toHaveBeenCalledWith('dune-dash', 'Love it');
    const first = within(sheet).getAllByTestId('comment')[0]!;
    expect(first.querySelector('.comment__text')?.textContent).toBe('Love it');
    expect(first.dataset.mine).toBe('true');
    expect((field as HTMLTextAreaElement).value).toBe('');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a refused comment gets one calm line, never the reason; nothing is added and the words stay to edit', async () => {
    const source = fake({ ok: false, problem: 'refused' });
    const { sheet } = open(source);
    await within(sheet).findAllByTestId('comment');
    const field = within(sheet).getByTestId('comment-field');
    fireEvent.change(field, { target: { value: 'something rude' } });
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(within(sheet).getByTestId('comment-line').textContent).toBe('That comment can’t be posted.');
    expect(within(sheet).getAllByTestId('comment')).toHaveLength(2);
    expect((field as HTMLTextAreaElement).value).toBe('something rude');
    // An empty field sends nothing.
    fireEvent.change(field, { target: { value: '   ' } });
    expect(within(sheet).getByTestId('comment-post').getAttribute('aria-disabled')).toBe('true');
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(source.post).toHaveBeenCalledTimes(1);
  });

  it('Report on another player’s comment asks first, then hides it here; Delete only on one’s own', async () => {
    const source = fake();
    const { sheet, onChanged } = open(source);
    const [theirs, mine] = await within(sheet).findAllByTestId('comment');
    expect(within(theirs!).queryByTestId('comment-delete')).toBeNull();
    expect(within(mine!).queryByTestId('comment-report')).toBeNull();
    act(() => within(theirs!).getByTestId('comment-report').click());
    expect(within(theirs!).getByText(COMMENT_COPY.reportAsk)).toBeTruthy();
    expect(document.activeElement).toBe(within(theirs!).getByTestId('comment-keep'));
    await act(async () => within(theirs!).getByTestId('comment-report-yes').click());
    expect(source.report).toHaveBeenCalledWith(3);
    expect(within(sheet).getAllByTestId('comment')).toHaveLength(1);
    expect(within(sheet).getByTestId('comments-note').textContent).toBe(COMMENT_COPY.reported);
    act(() => within(sheet).getByTestId('comment-delete').click());
    await act(async () => within(sheet).getByTestId('comment-delete-yes').click());
    expect(source.remove).toHaveBeenCalledWith(2);
    expect(within(sheet).getByTestId('comments-empty').textContent).toBe(COMMENT_COPY.empty);
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('the game’s creator may delete any comment on it', async () => {
    const { sheet } = open(fake(), { handle: 'cleo' }, 'cleo');
    const rows = await within(sheet).findAllByTestId('comment');
    for (const row of rows) expect(within(row).getByTestId('comment-delete')).toBeTruthy();
  });

  it('without a handle: the thread, and one line instead of the composer', async () => {
    const { sheet } = open(fake(), {});
    await within(sheet).findAllByTestId('comment');
    expect(within(sheet).queryByTestId('comment-field')).toBeNull();
    expect(within(sheet).getByTestId('comment-handle').textContent).toBe(COMMENT_COPY.handle);
    expect(document.activeElement).toBe(within(sheet).getByTestId('comments-close'));
  });

  it('a thread that did not load says so with Try again', async () => {
    const source = fake();
    source.list.mockRejectedValueOnce(new Error('offline'));
    const { sheet } = open(source);
    await within(sheet).findByText(COMMENT_COPY.failed);
    act(() => within(sheet).getByRole('button', { name: COMMENT_COPY.retry }).click());
    await waitFor(() => expect(within(sheet).getAllByTestId('comment')).toHaveLength(2));
  });

  it('Escape, Close and the scrim close it; keys stop at it', async () => {
    const { sheet, onClose } = open(fake());
    await within(sheet).findAllByTestId('comment');
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(outside).not.toHaveBeenCalled();
    window.removeEventListener('keydown', outside);
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => within(sheet).getByTestId('comments-close').click());
    fireEvent.click(sheet);
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
