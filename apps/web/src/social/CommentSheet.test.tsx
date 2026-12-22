import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommentSheet, DRAG_CLOSE_PX, LONG_PRESS_MS } from './CommentSheet';
import { COMMENT_COPY, QUICK_EMOJI, type CommentRow, type CommentsSource, type PostResult } from './comments';

// v1.1 step 6: the comment sheet on its own: the thread, posting, a calm refusal, report and delete where allowed, the
// handle line, and the modal's keys. 2026-12-09 (comments like Instagram): the order (pinned, most liked, newest), the
// heart and its count, replies folded under their comment, a reply to a reply, the creator's like and pin, the ⋯ and the
// long press, the quick emoji, the grabber and the drag, and a database without the migration.

const NOW = Date.parse('2026-11-23T12:00:00Z');
const ROWS: CommentRow[] = [
  { id: 3, handle: 'mia_plays', avatar: 'star-pink', body: 'So good.', at: '2026-11-23T11:56:00Z', likes: 0, liked: false },
  { id: 2, handle: 'sam_plays', avatar: 'bolt-lime', body: 'My own words.', at: '2026-11-23T10:00:00Z', likes: 0 },
];
const SOCIAL: CommentRow[] = [
  { id: 1, handle: 'lena_k', avatar: 'leaf-lime', body: 'Old but loved.', at: '2026-11-02T12:00:00Z', likes: 1200, liked: true, byCreator: true, creatorAvatar: 'moon-paper' },
  { id: 3, handle: 'mia_plays', avatar: 'star-pink', body: 'So good.', at: '2026-11-23T11:56:00Z', likes: 0 },
  { id: 4, handle: 'tom_tom', avatar: 'wave-pink', body: 'Pinned words.', at: '2026-11-23T09:00:00Z', likes: 0, pinned: true },
  { id: 5, handle: 'mia_plays', avatar: 'star-pink', body: 'Agreed.', at: '2026-11-23T11:00:00Z', parent: 1, likes: 2 },
  { id: 6, handle: 'tom_tom', avatar: 'wave-pink', body: '@mia_plays same', at: '2026-11-23T11:30:00Z', parent: 1, likes: 0 },
];

type Fake = CommentsSource & Record<'list' | 'post' | 'remove' | 'report' | 'like' | 'pin', ReturnType<typeof vi.fn>>;

function fake(post: PostResult = { ok: true, id: 9, body: 'Love it', at: '2026-11-23T12:00:00Z' }, rows: CommentRow[] = ROWS, social = true): Fake {
  return {
    counts: async () => new Map(),
    list: vi.fn(async () => ({ rows, social })),
    post: vi.fn(async () => post),
    remove: vi.fn(async () => true),
    report: vi.fn(async () => true),
    like: vi.fn(async (_id: number, on: boolean) => ({ likes: on ? 1 : 0, liked: on })),
    pin: vi.fn(async () => true),
  };
}

function open(source: CommentsSource, me: { handle?: string; avatar?: string } = { handle: 'sam_plays', avatar: 'bolt-lime' }, creatorHandle = 'swipeandplay') {
  const onClose = vi.fn();
  const onChanged = vi.fn();
  const utils = render(<CommentSheet game={{ id: 'dune-dash', title: 'Dune Dash', creatorHandle }} source={source} me={me} onClose={onClose} onChanged={onChanged} now={() => NOW} />);
  return { ...utils, onClose, onChanged, sheet: screen.getByTestId('comment-sheet') };
}

const texts = (rows: HTMLElement[]) => rows.map((row) => row.querySelector('.comment__text')?.textContent);
/** Opens a comment's options by its ⋯. */
const more = (row: HTMLElement) => act(() => within(row).getAllByTestId('comment-more')[0]!.click());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CommentSheet (v1.1 step 6)', () => {
  it('is a modal dialog listing the thread, each with its avatar, handle and age; focus on the field', async () => {
    const source = fake();
    const { sheet } = open(source);
    const dialog = within(sheet).getByRole('dialog', { name: COMMENT_COPY.title });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(sheet).getByText(COMMENT_COPY.loading).getAttribute('role')).toBe('status');
    const rows = await within(sheet).findAllByTestId('comment');
    expect(texts(rows)).toEqual(['So good.', 'My own words.']);
    expect(rows[0]?.querySelector('.comment__handle')?.textContent).toBe('@mia_plays');
    expect(rows[0]?.querySelector('time')?.textContent).toBe('4m');
    expect(rows[0]?.querySelector('.avatar')).not.toBeNull();
    expect(document.activeElement).toBe(within(sheet).getByTestId('comment-field'));
    expect(within(sheet).getByTestId('comment-field').getAttribute('placeholder')).toBe('Add a comment…');
    expect(source.list).toHaveBeenCalledWith('dune-dash');
  });

  it('part 4b: each comment shows the author’s Face (the photo the server sent, else the drawn avatar) and the badge', async () => {
    const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'e'.repeat(64)}.webp`;
    const rows: CommentRow[] = [
      { id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'So good.', at: '2026-11-23T11:56:00Z', likes: 0, photo: PHOTO, verified: true, byCreator: true, creatorAvatar: 'leaf-lime', creatorPhoto: PHOTO },
      { id: 2, handle: 'tom_tom', avatar: 'wave-pink', body: 'Nice.', at: '2026-11-23T11:50:00Z', likes: 0 },
    ];
    const { sheet } = open(fake(undefined, rows));
    const [first, second] = await within(sheet).findAllByTestId('comment');
    expect(first?.querySelector('.comment__body')?.previousElementSibling?.getAttribute('data-face')).toBe('photo');
    expect(within(first!).getByTestId('verified')).toBeTruthy();
    expect(within(first!).getByTestId('comment-by-creator').querySelector('[data-face="photo"]')).not.toBeNull();
    expect(second?.querySelector('[data-face="photo"]')).toBeNull();
    expect(second?.querySelector('[data-avatar="wave-pink"]')).not.toBeNull();
    expect(within(second!).queryByTestId('verified')).toBeNull();
  });

  it('on a touch screen focus stays off the field (no keyboard until the player asks for it)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', media: query, addEventListener() {}, removeEventListener() {} }));
    const { sheet } = open(fake());
    await within(sheet).findAllByTestId('comment');
    expect(document.activeElement).toBe(within(sheet).getByRole('dialog'));
  });

  it('posts: Post live only with words, the new comment on top, the field emptied, the rail told; the counter near the end', async () => {
    const source = fake();
    const { sheet, onChanged } = open(source);
    await within(sheet).findAllByTestId('comment');
    const field = within(sheet).getByTestId('comment-field');
    expect(field.getAttribute('maxlength')).toBe('300');
    expect(within(sheet).getByTestId('comment-post').getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(field, { target: { value: 'Love it' } });
    expect(within(sheet).getByTestId('comment-post').getAttribute('aria-disabled')).toBeNull();
    expect(within(sheet).queryByTestId('comment-left'), 'no counter far from the end').toBeNull();
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(source.post).toHaveBeenCalledWith('dune-dash', 'Love it', null);
    const first = within(sheet).getAllByTestId('comment')[0]!;
    expect(first.querySelector('.comment__text')?.textContent).toBe('Love it');
    expect(first.dataset.mine).toBe('true');
    expect((field as HTMLTextAreaElement).value).toBe('');
    expect(onChanged).toHaveBeenCalledTimes(1);
    fireEvent.change(field, { target: { value: 'a'.repeat(260) } });
    expect(within(sheet).getByTestId('comment-left').textContent).toBe('40 characters left');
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

  it('Report on another player’s comment (from the ⋯) asks first, then hides it here; Delete only on one’s own', async () => {
    const source = fake();
    const { sheet, onChanged } = open(source);
    const [theirs, mine] = await within(sheet).findAllByTestId('comment');
    more(theirs!);
    expect(within(theirs!).queryByTestId('comment-delete')).toBeNull();
    expect(within(theirs!).queryByTestId('comment-pin'), 'the pin is the creator’s').toBeNull();
    expect(document.activeElement).toBe(within(theirs!).getByTestId('comment-report'));
    more(mine!);
    expect(within(mine!).queryByTestId('comment-report')).toBeNull();
    more(theirs!);
    act(() => within(theirs!).getByTestId('comment-report').click());
    expect(within(theirs!).getByText(COMMENT_COPY.reportAsk)).toBeTruthy();
    expect(document.activeElement).toBe(within(theirs!).getByTestId('comment-keep'));
    await act(async () => within(theirs!).getByTestId('comment-report-yes').click());
    expect(source.report).toHaveBeenCalledWith(3);
    expect(within(sheet).getAllByTestId('comment')).toHaveLength(1);
    expect(within(sheet).getByTestId('comments-note').textContent).toBe(COMMENT_COPY.reported);
    more(within(sheet).getByTestId('comment'));
    act(() => within(sheet).getByTestId('comment-delete').click());
    await act(async () => within(sheet).getByTestId('comment-delete-yes').click());
    expect(source.remove).toHaveBeenCalledWith(2);
    expect(within(sheet).getByTestId('comments-empty').textContent).toBe(COMMENT_COPY.empty);
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('a long press opens a comment’s options too; Cancel closes them', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { sheet } = open(fake());
    const [theirs] = await within(sheet).findAllByTestId('comment');
    const words = theirs!.querySelector<HTMLElement>('.comment__text')!;
    fireEvent.pointerDown(words, { pointerType: 'touch', clientX: 10, clientY: 10 });
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS - 100));
    expect(within(theirs!).queryByTestId('comment-menu')).toBeNull();
    act(() => void vi.advanceTimersByTime(200));
    expect(within(theirs!).getByTestId('comment-menu')).toBeTruthy();
    act(() => within(theirs!).getByTestId('comment-menu-cancel').click());
    expect(within(theirs!).queryByTestId('comment-menu')).toBeNull();
    // A finger that moves (a scroll) opens nothing.
    fireEvent.pointerDown(words, { pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerMove(words, { pointerType: 'touch', clientX: 10, clientY: 40 });
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS + 100));
    expect(within(theirs!).queryByTestId('comment-menu')).toBeNull();
  });

  it('the game’s creator may delete any comment on it', async () => {
    const { sheet } = open(fake(), { handle: 'cleo' }, 'cleo');
    const rows = await within(sheet).findAllByTestId('comment');
    for (const row of rows) {
      more(row);
      expect(within(row).getByTestId('comment-delete')).toBeTruthy();
    }
  });

  it('without a handle: the thread and its hearts, no Reply, and one line instead of the composer', async () => {
    const { sheet } = open(fake(), {});
    await within(sheet).findAllByTestId('comment');
    expect(within(sheet).queryByTestId('comment-field')).toBeNull();
    expect(within(sheet).queryByTestId('comment-reply-to')).toBeNull();
    expect(within(sheet).getAllByTestId('comment-like')).toHaveLength(2);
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

  it('Escape, the grabber and the scrim close it; keys stop at it', async () => {
    const { sheet, onClose } = open(fake());
    await within(sheet).findAllByTestId('comment');
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(outside).not.toHaveBeenCalled();
    window.removeEventListener('keydown', outside);
    fireEvent.keyDown(window, { key: 'Escape' });
    const grabber = within(sheet).getByTestId('comments-close');
    expect(grabber.getAttribute('aria-label')).toBe(COMMENT_COPY.close);
    act(() => grabber.click());
    fireEvent.click(sheet);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('dragging the head down far closes it; a short drag springs back and its tap does not close', async () => {
    const { sheet, onClose } = open(fake());
    await within(sheet).findAllByTestId('comment');
    const head = sheet.querySelector<HTMLElement>('.comments__head')!;
    const panel = within(sheet).getByRole('dialog');
    fireEvent.pointerDown(head, { button: 0, clientY: 100 });
    fireEvent.pointerMove(window, { clientY: 130 });
    expect(panel.style.translate).toContain('30px');
    fireEvent.pointerUp(window, { clientY: 130 });
    act(() => within(sheet).getByTestId('comments-close').click());
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.translate).toBe('');
    await act(async () => new Promise((done) => setTimeout(done, 0)));
    fireEvent.pointerDown(head, { button: 0, clientY: 100 });
    fireEvent.pointerMove(window, { clientY: 100 + DRAG_CLOSE_PX + 20 });
    fireEvent.pointerUp(window, { clientY: 100 + DRAG_CLOSE_PX + 20 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('CommentSheet like Instagram (2026-12-09)', () => {
  it('orders the pinned comment first, then the most liked, then the newest; ages in weeks; the creator’s like', async () => {
    const { sheet } = open(fake(undefined, SOCIAL));
    const rows = await within(sheet).findAllByTestId('comment');
    expect(texts(rows)).toEqual(['Pinned words.', 'Old but loved.', 'So good.']);
    expect(within(rows[0]!).getByTestId('comment-pinned').textContent).toBe('Pinned');
    expect(rows[1]!.querySelector('time')?.textContent).toBe('3w');
    expect(within(rows[1]!).getByTestId('comment-by-creator').textContent).toContain('by creator');
    expect(within(rows[0]!).queryByTestId('comment-by-creator')).toBeNull();
  });

  it('the heart: pressed state, the count Instagram’s way (none at 0), a like and its undo, a failure put back', async () => {
    const source = fake(undefined, SOCIAL);
    const { sheet } = open(source);
    const rows = await within(sheet).findAllByTestId('comment');
    const loved = within(rows[1]!).getAllByTestId('comment-like')[0]!;
    expect(loved.getAttribute('aria-pressed')).toBe('true');
    expect(within(loved).getByTestId('comment-likes').textContent).toBe('1.2K');
    expect(loved.getAttribute('aria-label')).toBe('Like @lena_k’s comment, 1,200 likes');
    const quiet = within(rows[2]!).getByTestId('comment-like');
    expect(within(quiet).queryByTestId('comment-likes')).toBeNull();
    await act(async () => quiet.click());
    expect(source.like).toHaveBeenLastCalledWith(3, true);
    expect(quiet.getAttribute('aria-pressed')).toBe('true');
    expect(within(quiet).getByTestId('comment-likes').textContent).toBe('1');
    await act(async () => quiet.click());
    expect(source.like).toHaveBeenLastCalledWith(3, false);
    expect(within(quiet).queryByTestId('comment-likes')).toBeNull();
    source.like.mockResolvedValueOnce(null);
    await act(async () => quiet.click());
    expect(quiet.getAttribute('aria-pressed')).toBe('false');
    expect(within(sheet).getByTestId('comments-note').textContent).toBe(COMMENT_COPY.failedAct);
  });

  it('replies fold under "View N replies", oldest first; Reply answers the comment, a reply to a reply starts with @handle', async () => {
    const source = fake({ ok: true, id: 9, body: '@tom_tom me too', at: '2026-11-23T12:00:00Z', parent: 1 }, SOCIAL);
    const { sheet, onChanged } = open(source);
    const rows = await within(sheet).findAllByTestId('comment');
    const loved = rows[1]!;
    expect(within(loved).queryAllByTestId('comment-reply')).toHaveLength(0);
    const fold = within(loved).getByTestId('comment-replies');
    expect(fold.textContent).toBe('View 2 replies');
    act(() => fold.click());
    expect(texts(within(loved).getAllByTestId('comment-reply'))).toEqual(['Agreed.', '@mia_plays same']);
    expect(fold.textContent).toBe('Hide replies');
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    // Reply to the comment: no mention, the line says whom.
    act(() => within(loved).getAllByTestId('comment-reply-to')[0]!.click());
    const field = within(sheet).getByTestId('comment-field') as HTMLTextAreaElement;
    expect(within(sheet).getByTestId('comment-replying').textContent).toBe('Replying to @lena_k');
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    // Reply to a reply: the same comment, the field starts with the handle; Post waits for words after it.
    act(() => within(within(loved).getAllByTestId('comment-reply')[1]!).getByTestId('comment-reply-to').click());
    expect(within(sheet).getByTestId('comment-replying').textContent).toBe('Replying to @tom_tom');
    expect(field.value).toBe('@tom_tom ');
    expect(within(sheet).getByTestId('comment-post').getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(field, { target: { value: '@tom_tom me too' } });
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(source.post).toHaveBeenCalledWith('dune-dash', '@tom_tom me too', 1);
    expect(texts(within(loved).getAllByTestId('comment-reply'))).toEqual(['Agreed.', '@mia_plays same', '@tom_tom me too']);
    expect(within(sheet).queryByTestId('comment-replying')).toBeNull();
    expect(field.value).toBe('');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('✕ stops replying and takes the @handle away; a comment that went takes its replies with it', async () => {
    const source = fake(undefined, SOCIAL);
    const { sheet } = open(source, { handle: 'lena_k' }, 'tom_tom');
    const rows = await within(sheet).findAllByTestId('comment');
    act(() => within(rows[1]!).getByTestId('comment-replies').click());
    act(() => within(within(rows[1]!).getAllByTestId('comment-reply')[0]!).getByTestId('comment-reply-to').click());
    const field = within(sheet).getByTestId('comment-field') as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: '@mia_plays thanks' } });
    act(() => within(sheet).getByTestId('comment-reply-cancel').click());
    expect(field.value).toBe('thanks');
    expect(within(sheet).queryByTestId('comment-replying')).toBeNull();
    // Lena deletes her own comment: its two replies go too.
    more(rows[1]!);
    act(() => within(rows[1]!).getByTestId('comment-delete').click());
    await act(async () => within(sheet).getByTestId('comment-delete-yes').click());
    expect(source.remove).toHaveBeenCalledWith(1);
    expect(within(sheet).queryAllByTestId('comment-reply')).toHaveLength(0);
    expect(texts(within(sheet).getAllByTestId('comment'))).toEqual(['Pinned words.', 'So good.']);
  });

  it('a reply the server put under another comment still shows there (a reply to a reply)', async () => {
    const source = fake({ ok: true, id: 9, body: 'Yes', at: '2026-11-23T12:00:00Z', parent: 1 }, SOCIAL);
    const { sheet } = open(source);
    const rows = await within(sheet).findAllByTestId('comment');
    act(() => within(rows[1]!).getAllByTestId('comment-reply-to')[0]!.click());
    fireEvent.change(within(sheet).getByTestId('comment-field'), { target: { value: 'Yes' } });
    await act(async () => void fireEvent.click(within(sheet).getByTestId('comment-post')));
    expect(within(rows[1]!).getByTestId('comment-replies').textContent).toBe('Hide replies');
    expect(within(rows[1]!).getAllByTestId('comment-reply')).toHaveLength(3);
  });

  it('the creator pins one comment (it goes first, "Pinned"), a new pin replaces it, and unpins; nobody else sees Pin', async () => {
    const source = fake(undefined, SOCIAL);
    const { sheet } = open(source, { handle: 'cleo' }, 'cleo');
    let rows = await within(sheet).findAllByTestId('comment');
    more(rows[2]!);
    await act(async () => within(rows[2]!).getByTestId('comment-pin').click());
    expect(source.pin).toHaveBeenLastCalledWith(3, true);
    rows = within(sheet).getAllByTestId('comment');
    expect(texts(rows)).toEqual(['So good.', 'Pinned words.', 'Old but loved.']);
    expect(within(sheet).getAllByTestId('comment-pinned')).toHaveLength(1);
    expect(within(sheet).getByTestId('comments-note').textContent).toBe(COMMENT_COPY.pinnedNote);
    more(rows[0]!);
    await act(async () => within(rows[0]!).getByTestId('comment-unpin').click());
    expect(source.pin).toHaveBeenLastCalledWith(3, false);
    expect(within(sheet).queryAllByTestId('comment-pinned')).toHaveLength(0);
    // A reply is never pinned.
    act(() => within(rows[2]!).getByTestId('comment-replies').click());
    const answer = within(rows[2]!).getAllByTestId('comment-reply')[0]!;
    more(answer);
    expect(within(answer).queryByTestId('comment-pin')).toBeNull();
  });

  it('the quick emoji row adds at the caret, keeping the colour form of the heart', async () => {
    const { sheet } = open(fake());
    await within(sheet).findAllByTestId('comment');
    const field = within(sheet).getByTestId('comment-field') as HTMLTextAreaElement;
    const emoji = within(sheet).getAllByTestId('comment-emoji');
    expect(emoji.map((b) => b.textContent)).toEqual([...QUICK_EMOJI]);
    fireEvent.change(field, { target: { value: 'So fun' } });
    field.setSelectionRange(2, 2);
    act(() => emoji[0]!.click());
    expect(field.value).toBe(`So${QUICK_EMOJI[0]} fun`);
    expect(within(sheet).getByTestId('comment-post').getAttribute('aria-disabled')).toBeNull();
  });

  it('a database without the migration: the thread as before (no hearts, Reply or pin), Report and Delete still there', async () => {
    const { sheet } = open(fake(undefined, ROWS, false), { handle: 'sam_plays' }, 'sam_plays');
    const rows = await within(sheet).findAllByTestId('comment');
    expect(within(sheet).queryAllByTestId('comment-like')).toHaveLength(0);
    expect(within(sheet).queryAllByTestId('comment-reply-to')).toHaveLength(0);
    more(rows[0]!);
    expect(within(rows[0]!).queryByTestId('comment-pin')).toBeNull();
    expect(within(rows[0]!).getByTestId('comment-report')).toBeTruthy();
    expect(within(rows[0]!).getByTestId('comment-delete')).toBeTruthy();
  });
});
