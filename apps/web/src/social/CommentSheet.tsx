import { t } from '@sap/shared/i18n';
import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { COMMENT_MAX, commentBodyProblem, formatCount } from '@sap/shared';
import { CloseIcon, HeartIcon, MoreIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import { VerifiedBadge } from '../identity/VerifiedBadge';
import { useSheetViewport } from '../shell/keyboard';
import { StoryFace } from '../teasers/StoryRing';
import { storyViewerOpen } from '../teasers/teaserState';
import { creatorLabel } from './CreatorLine';
import {
  COMMENT_COPY,
  QUICK_EMOJI,
  commentAge,
  commentLeft,
  likeLabel,
  mentionOf,
  orderReplies,
  postProblemLine,
  replyingTo,
  threadOf,
  viewReplies,
  type CommentRow,
  type CommentTarget,
  type CommentsSource,
} from './comments';

/**
 * v1.1 step 6 (`soctap`): a game's comments, as a bottom sheet over its card, for a viewer of 16 and over
 * with an account (the app opens it from the rail's Comment; nobody else ever gets it). Modal like every sheet: the app
 * makes the rest inert, keys stop at it, Escape and the scrim close it, and focus goes back to Comment.
 *
 * The owner's request of 2026-12-09, "make the same comment panel as Instagram": the sheet slides up with a grabber (tap it
 * or drag the head down to close) and the title "Comments", one muted line on who sees them, then the thread: the pinned
 * comment first ("Pinned", one per game, the creator's choice), then the most liked, then the newest. Each comment has the
 * author's avatar, handle and age ("now", "5m", "2h", "3d", "2w"), the words, Reply, the creator's like ("by creator" with
 * the creator's avatar) and a heart on the right with its count (none at 0). Replies are one level deep, folded under
 * "View N replies"; a reply to a reply goes under the same comment and starts with "@handle ". A long press or the ⋯
 * opens the comment's options: Pin or Unpin (the creator, on a comment), Report (another player's), Delete (one's own, or
 * any on one's own game), Cancel; Report and Delete still ask first. The composer: "Replying to @x" with ✕ when
 * replying, a quick emoji row, the viewer's avatar, "Add a comment…" and Post (live only with words). A refusal is one
 * calm line, never the reason. On a phone the keyboard does not open by itself (the field or Reply opens it), and while it
 * is up the sheet sits on the visible part of the page (`useSheetViewport`), so the field stays above the keyboard.
 * A server without the 2026-12-09 migration (`social: false`) shows the thread as before: no hearts, replies or pin.
 */
export interface CommentSheetProps {
  game: CommentTarget;
  source: CommentsSource;
  /** The viewer's handle and avatar (no handle: it cannot post yet). */
  me: { handle?: string; avatar?: string };
  onClose: () => void;
  /** Told when the thread's count changed (a post, a delete, a report), so the rail can ask again. */
  onChanged?: () => void;
  now?: () => number;
}

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; rows: CommentRow[]; social: boolean };
type Asking = { id: number; what: 'report' | 'delete' } | null;
/** Whom the composer answers: the comment a reply goes under, and the handle it answers (`mention`: a reply to a reply). */
type ReplyTo = { parent: number; handle: string; mention: boolean } | null;

/** A drag of the head this far down (or a quick flick) closes the sheet. */
export const DRAG_CLOSE_PX = 96;
/** A finger held this long on a comment opens its options. */
export const LONG_PRESS_MS = 500;
/** The counter shows from this many characters left. */
const LEFT_FROM = 50;

/**
 * A person's picture in the thread and the composer (one place for the comment, the reply, the creator's like and the
 * composer). Part 4b ("faces everywhere"): the Face, the screened photo when the server sent one (it does for 16 and over
 * only: `comment_thread`'s `photo` and `creator_photo`), else the library avatar.
 */
function PersonAvatar({ avatar, photo, className }: { avatar: string; photo?: string | undefined; className?: string }) {
  return <Face id={avatar} photo={photo} adult={Boolean(photo)} size="sm" className={className} />;
}

/** A commenter's face: in its story ring when they have a live story (a tap opens it over the thread). */
function CommenterFace({ handle, avatar, photo }: { handle: string; avatar: string; photo?: string | undefined }) {
  return (
    <StoryFace handle={handle} className="comment__face">
      <PersonAvatar avatar={avatar} photo={photo} />
    </StoryFace>
  );
}

/** On a touch screen focus does not go to the field by itself (that would open the keyboard over the thread). */
const touchScreen = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** The rows in the order the sheet shows them: each comment, then its replies (oldest first). */
const ordered = (rows: readonly CommentRow[]): CommentRow[] => threadOf(rows).flatMap((group) => [group.comment, ...group.replies]);

export function CommentSheet({ game, source, me, onClose, onChanged, now = () => Date.now() }: CommentSheetProps) {
  const titleId = useId();
  const leadId = useId();
  const fieldId = useId();
  const leftId = useId();
  const lineId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const grabber = useRef<HTMLButtonElement>(null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [line, setLine] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [tries, setTries] = useState(0);
  const [replyTo, setReplyTo] = useState<ReplyTo>(null);
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set());
  const [dragY, setDragY] = useState(0);
  const viewport = useSheetViewport();
  const close = useRef(onClose);
  close.current = onClose;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const canPost = Boolean(me.handle);
  const isCreator = Boolean(me.handle && game.creatorHandle && me.handle === game.creatorHandle);
  const social = load.state === 'ready' && load.social;

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    source
      .list(game.id)
      .then((thread) => live && setLoad({ state: 'ready', rows: ordered(thread.rows), social: thread.social }))
      .catch(() => live && setLoad({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [source, game.id, tries]);

  useEffect(() => {
    const first = touchScreen() ? dialog.current : (field.current ?? grabber.current);
    first?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet (the feed does not page under it); Escape closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A commenter's stories open over the thread: their viewer has the keys (Escape closes it, not the comments).
      if (storyViewerOpen()) return;
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // The head's drag and a comment's long press: their listeners and timer go with the sheet.
  const stopDrag = useRef<(() => void) | null>(null);
  const swallowTap = useRef(false);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(
    () => () => {
      stopDrag.current?.();
      endPress();
    },
    [],
  );

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || stopDrag.current) return;
    const from = { y: event.clientY, at: event.timeStamp };
    let dy = 0;
    let moved = false;
    const move = (e: PointerEvent) => {
      dy = Math.max(0, e.clientY - from.y);
      if (dy > 6) moved = true;
      if (moved) setDragY(dy);
    };
    const end = (e: PointerEvent) => {
      stopDrag.current?.();
      if (!moved) return;
      swallowTap.current = true;
      window.setTimeout(() => (swallowTap.current = false), 0);
      const speed = dy / Math.max(1, e.timeStamp - from.at);
      // Far enough, or half as far in a flick.
      if (e.type === 'pointerup' && (dy > DRAG_CLOSE_PX || (dy > DRAG_CLOSE_PX / 2 && speed > 0.6))) close.current();
      else setDragY(0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stopDrag.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stopDrag.current = null;
    };
  };

  const openMenu = (id: number) => {
    setAsking(null);
    setMenu(id);
  };

  const startPress = (event: ReactPointerEvent<HTMLElement>, id: number) => {
    if (event.pointerType === 'mouse' || (event.target as HTMLElement).closest('button, a, textarea, input')) return;
    endPress();
    press.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => (endPress(), openMenu(id)), LONG_PRESS_MS) };
  };
  const movePress = (event: ReactPointerEvent<HTMLElement>) => {
    if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) endPress();
  };

  const rows = load.state === 'ready' ? load.rows : [];
  const setRows = (change: (rows: CommentRow[]) => CommentRow[]) => setLoad((was) => (was.state === 'ready' ? { ...was, rows: change(was.rows) } : was));

  // The words after a reply's "@handle " (Post is live only with some).
  const prefix = replyTo?.mention ? mentionOf(replyTo.handle) : '';
  const words = prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text;
  const sendable = commentBodyProblem(text) === null && words.trim() !== '';

  const reply = (row: CommentRow) => {
    const parent = row.parent ?? row.id;
    const mention = row.parent != null && row.handle !== me.handle;
    setReplyTo({ parent, handle: row.handle, mention });
    setLine('');
    setText((was) => {
      const kept = prefix && was.startsWith(prefix) ? was.slice(prefix.length) : was;
      return mention ? `${mentionOf(row.handle)}${kept.trimStart()}` : kept;
    });
    // Focus in the tap itself, so a phone opens its keyboard.
    field.current?.focus({ preventScroll: true });
  };

  const stopReplying = () => {
    if (prefix && text.startsWith(prefix)) setText(text.slice(prefix.length));
    setReplyTo(null);
    field.current?.focus({ preventScroll: true });
  };

  const addEmoji = (emoji: string) => {
    const box = field.current;
    const start = box?.selectionStart ?? text.length;
    const end = box?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    if (next.length > COMMENT_MAX) return;
    setText(next);
    if (line) setLine('');
    const caret = start + emoji.length;
    box?.focus({ preventScroll: true });
    window.requestAnimationFrame(() => field.current?.setSelectionRange(caret, caret));
  };

  const post = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (posting || !canPost) return;
    if (!sendable) {
      field.current?.focus({ preventScroll: true });
      return;
    }
    const answering = replyTo;
    setPosting(true);
    setLine('');
    setNote('');
    void source
      .post(game.id, text, answering?.parent ?? null)
      .then((result) => {
        if (!result.ok) {
          setLine(postProblemLine(result.problem));
          return;
        }
        const parent = answering ? (result.parent ?? answering.parent) : null;
        const mine: CommentRow = { id: result.id, handle: me.handle ?? '', avatar: me.avatar ?? '', body: result.body, at: result.at, parent, likes: 0, liked: false };
        setRows((was) => {
          const rest = was.filter((row) => row.id !== mine.id);
          if (parent !== null) {
            // A reply: last under its comment (the newest reply).
            const last = rest.filter((row) => row.id === parent || row.parent === parent).pop();
            if (!last) return [...rest, mine];
            const at = rest.indexOf(last) + 1;
            return [...rest.slice(0, at), mine, ...rest.slice(at)];
          }
          // A comment: on top, under the pinned one.
          const pinned = rest[0]?.pinned ? rest.filter((row) => row.id === rest[0]!.id || row.parent === rest[0]!.id).length : 0;
          return [...rest.slice(0, pinned), mine, ...rest.slice(pinned)];
        });
        if (parent !== null) setShown((was) => new Set(was).add(parent));
        setText('');
        setReplyTo(null);
        onChanged?.();
      })
      .catch(() => setLine(COMMENT_COPY.unavailable))
      .finally(() => setPosting(false));
  };

  const act = (row: CommentRow, what: 'report' | 'delete') => {
    setAsking(null);
    const done = what === 'report' ? source.report(row.id) : source.remove(row.id);
    void done
      .then((ok) => {
        if (!ok) {
          setNote(COMMENT_COPY.failedAct);
          return;
        }
        // A comment that goes takes its replies with it.
        setRows((was) => was.filter((r) => r.id !== row.id && r.parent !== row.id));
        if (replyTo?.parent === row.id) setReplyTo(null);
        setNote(what === 'report' ? COMMENT_COPY.reported : COMMENT_COPY.deleted);
        onChanged?.();
      })
      .catch(() => setNote(COMMENT_COPY.failedAct));
  };

  const like = (row: CommentRow) => {
    const on = !row.liked;
    const was = { likes: row.likes ?? 0, liked: Boolean(row.liked) };
    const set = (likes: number, liked: boolean) => setRows((all) => all.map((r) => (r.id === row.id ? { ...r, likes, liked } : r)));
    set(Math.max(0, was.likes + (on ? 1 : -1)), on);
    void source
      .like(row.id, on)
      .then((answer) => {
        if (answer) set(answer.likes, answer.liked);
        else {
          set(was.likes, was.liked);
          setNote(COMMENT_COPY.failedAct);
        }
      })
      .catch(() => {
        set(was.likes, was.liked);
        setNote(COMMENT_COPY.failedAct);
      });
  };

  const pin = (row: CommentRow, on: boolean) => {
    setMenu(null);
    void source
      .pin(row.id, on)
      .then((ok) => {
        if (!ok) {
          setNote(COMMENT_COPY.failedAct);
          return;
        }
        setRows((was) => {
          const flagged = was.map((r) => (r.parent == null ? { ...r, pinned: on && r.id === row.id } : r));
          if (!on) return flagged;
          // The pinned comment (with its replies) goes first.
          const group = flagged.filter((r) => r.id === row.id || r.parent === row.id);
          return [...group, ...flagged.filter((r) => r.id !== row.id && r.parent !== row.id)];
        });
        setNote(on ? COMMENT_COPY.pinnedNote : COMMENT_COPY.unpinnedNote);
      })
      .catch(() => setNote(COMMENT_COPY.failedAct));
  };

  const renderRow = (row: CommentRow, replies: CommentRow[] = []) => {
    const mine = Boolean(me.handle) && row.handle === me.handle;
    const deletable = mine || isCreator;
    const pinnable = social && isCreator && row.parent == null;
    const ask = asking?.id === row.id ? asking.what : null;
    const open = shown.has(row.id);
    const likes = row.likes ?? 0;
    return (
      <li
        key={row.id}
        className={`comment${row.parent != null ? ' comment--reply' : ''}`}
        data-testid={row.parent != null ? 'comment-reply' : 'comment'}
        data-comment={row.id}
        data-mine={mine ? 'true' : undefined}
        data-pinned={row.pinned ? 'true' : undefined}
      >
        <div
          className="comment__main"
          onPointerDown={(event) => startPress(event, row.id)}
          onPointerMove={movePress}
          onPointerUp={endPress}
          onPointerCancel={endPress}
          onPointerLeave={endPress}
          onContextMenu={(event) => {
            event.preventDefault();
            endPress();
            openMenu(row.id);
          }}
        >
          <CommenterFace handle={row.handle} avatar={row.avatar} photo={row.photo} />
          <div className="comment__body">
            <p className="comment__by">
              <span className="comment__handle">{creatorLabel(row.handle)}</span>
              {row.verified ? <VerifiedBadge className="comment__verified" /> : null}
              <span className="comment__age">
                <time dateTime={row.at}>{commentAge(row.at, now())}</time>
              </span>
              {row.pinned ? (
                <span className="comment__pinned" data-testid="comment-pinned">
                  {COMMENT_COPY.pinned}
                </span>
              ) : null}
            </p>
            <p className="comment__text">{row.body}</p>
            {ask ? (
              <div className="comment__ask" role="group" aria-label={ask === 'report' ? COMMENT_COPY.reportAsk : COMMENT_COPY.deleteAsk}>
                <p className="comment__question">{ask === 'report' ? COMMENT_COPY.reportAsk : COMMENT_COPY.deleteAsk}</p>
                <div className="comment__answers">
                  <button type="button" className="btn btn--ghost comment__answer" data-testid="comment-keep" onClick={() => setAsking(null)} autoFocus>
                    {COMMENT_COPY.keep}
                  </button>
                  <button type="button" className="btn btn--ghost comment__answer" data-testid={ask === 'report' ? 'comment-report-yes' : 'comment-delete-yes'} onClick={() => act(row, ask)}>
                    {ask === 'report' ? COMMENT_COPY.reportYes : COMMENT_COPY.deleteYes}
                  </button>
                </div>
              </div>
            ) : menu === row.id ? (
              <div className="comment__menu" role="group" aria-label={t`${COMMENT_COPY.more}: ${creatorLabel(row.handle)}`} data-testid="comment-menu">
                {pinnable ? (
                  <button type="button" className="comment__act" data-testid={row.pinned ? 'comment-unpin' : 'comment-pin'} onClick={() => pin(row, !row.pinned)} autoFocus>
                    {row.pinned ? COMMENT_COPY.unpin : COMMENT_COPY.pin}
                  </button>
                ) : null}
                {mine ? null : (
                  <button type="button" className="comment__act" data-testid="comment-report" aria-label={t`${COMMENT_COPY.report} ${creatorLabel(row.handle)}’s comment`} onClick={() => (setMenu(null), setAsking({ id: row.id, what: 'report' }))} autoFocus={!pinnable}>
                    {COMMENT_COPY.report}
                  </button>
                )}
                {deletable ? (
                  <button type="button" className="comment__act" data-testid="comment-delete" aria-label={mine ? t`${COMMENT_COPY.delete} your comment` : t`${COMMENT_COPY.delete} ${creatorLabel(row.handle)}’s comment`} onClick={() => (setMenu(null), setAsking({ id: row.id, what: 'delete' }))} autoFocus={!pinnable && mine}>
                    {COMMENT_COPY.delete}
                  </button>
                ) : null}
                <button type="button" className="comment__act" data-testid="comment-menu-cancel" onClick={() => setMenu(null)}>
                  {COMMENT_COPY.cancel}
                </button>
              </div>
            ) : (
              <div className="comment__acts">
                {social && canPost ? (
                  <button type="button" className="comment__act" data-testid="comment-reply-to" aria-label={t`${COMMENT_COPY.reply} to ${creatorLabel(row.handle)}`} onClick={() => reply(row)}>
                    {COMMENT_COPY.reply}
                  </button>
                ) : null}
                {row.byCreator ? (
                  <span className="comment__creator" data-testid="comment-by-creator">
                    <span className="comment__creator-pic">
                      <PersonAvatar avatar={row.creatorAvatar ?? ''} photo={row.creatorPhoto} />
                      <HeartIcon className="comment__creator-heart" />
                    </span>
                    {COMMENT_COPY.byCreator}
                  </span>
                ) : null}
                <button type="button" className="comment__act comment__more" data-testid="comment-more" aria-label={t`${COMMENT_COPY.more}: ${creatorLabel(row.handle)}’s comment`} onClick={() => openMenu(row.id)}>
                  <MoreIcon />
                </button>
              </div>
            )}
          </div>
          {social ? (
            <button type="button" className="comment__like" aria-pressed={Boolean(row.liked)} aria-label={likeLabel(row.handle, likes)} data-testid="comment-like" onClick={() => like(row)}>
              <HeartIcon />
              {likes > 0 ? (
                <span className="comment__likes" aria-hidden="true" data-testid="comment-likes">
                  {formatCount(likes)}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
        {replies.length ? (
          <div className="comment__replies">
            {open ? (
              <ol className="comments__list comments__list--replies" aria-label={t`Replies to ${creatorLabel(row.handle)}`}>
                {replies.map((answer) => renderRow(answer))}
              </ol>
            ) : null}
            <button
              type="button"
              className="comment__fold"
              aria-expanded={open}
              data-testid="comment-replies"
              onClick={() =>
                setShown((was) => {
                  const next = new Set(was);
                  if (open) next.delete(row.id);
                  else next.add(row.id);
                  return next;
                })
              }
            >
              {open ? COMMENT_COPY.hideReplies : viewReplies(replies.length)}
            </button>
          </div>
        ) : null}
      </li>
    );
  };

  const tops = rows.filter((row) => row.parent == null);
  const left = COMMENT_MAX - text.length;
  return (
    <div
      className="sheet"
      data-testid="comment-sheet"
      data-keyboard={viewport.keyboard ? 'open' : undefined}
      style={viewport.style}
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section
        ref={dialog}
        className="sheet__panel comments"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={leadId}
        tabIndex={-1}
        data-dragging={dragY ? 'true' : undefined}
        style={dragY ? { translate: `0 ${dragY}px` } : undefined}
      >
        <div className="comments__head" onPointerDown={startDrag}>
          <button
            ref={grabber}
            type="button"
            className="comments__grabber"
            aria-label={COMMENT_COPY.close}
            data-testid="comments-close"
            onClick={() => {
              if (!swallowTap.current) close.current();
            }}
          />
          <h2 className="sheet__title comments__title" id={titleId}>
            {COMMENT_COPY.title}
          </h2>
        </div>
        <p className="comments__lead" id={leadId}>
          {COMMENT_COPY.lead}
        </p>
        <p className="comments__note" aria-live="polite" data-testid="comments-note">
          {note}
        </p>
        <div className="comments__thread" data-testid="comments-thread" data-state={load.state}>
          {load.state === 'loading' ? (
            <p className="comments__quiet" role="status">
              {COMMENT_COPY.loading}
            </p>
          ) : load.state === 'failed' ? (
            <div className="comments__failed">
              <p className="comments__error">{COMMENT_COPY.failed}</p>
              <button type="button" className="btn btn--ghost comments__retry" onClick={() => setTries((n) => n + 1)}>
                {COMMENT_COPY.retry}
              </button>
            </div>
          ) : tops.length === 0 ? (
            <p className="comments__quiet" data-testid="comments-empty">
              {COMMENT_COPY.empty}
            </p>
          ) : (
            <ol className="comments__list" aria-label={COMMENT_COPY.title}>
              {tops.map((row) => renderRow(row, orderReplies(rows.filter((answer) => answer.parent === row.id))))}
            </ol>
          )}
        </div>
        {canPost ? (
          <form className="comments__composer" onSubmit={post} noValidate>
            {replyTo ? (
              <div className="comments__replying" data-testid="comment-replying">
                <p>{replyingTo(replyTo.handle)}</p>
                <button type="button" className="comments__unreply" aria-label={COMMENT_COPY.stopReply} data-testid="comment-reply-cancel" onClick={stopReplying}>
                  <CloseIcon />
                </button>
              </div>
            ) : null}
            <div className="comments__emoji" role="group" aria-label={COMMENT_COPY.emoji}>
              {QUICK_EMOJI.map((emoji) => (
                <button key={emoji} type="button" className="comments__emoji-btn" data-testid="comment-emoji" onClick={() => addEmoji(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
            <label className="visually-hidden" htmlFor={fieldId}>
              {replyTo ? replyingTo(replyTo.handle) : COMMENT_COPY.field}
            </label>
            <div className="comments__row">
              <PersonAvatar avatar={me.avatar ?? ''} className="comments__me" />
              <textarea
                ref={field}
                id={fieldId}
                className="comments__field"
                rows={1}
                maxLength={COMMENT_MAX}
                placeholder={replyTo ? COMMENT_COPY.replyField : COMMENT_COPY.field}
                value={text}
                aria-describedby={[left <= LEFT_FROM ? leftId : '', line ? lineId : ''].filter(Boolean).join(' ') || undefined}
                data-testid="comment-field"
                onChange={(event) => {
                  setText(event.target.value);
                  if (line) setLine('');
                }}
              />
              <button type="submit" className="comments__post" aria-disabled={posting || !sendable ? 'true' : undefined} data-testid="comment-post">
                {posting ? COMMENT_COPY.posting : COMMENT_COPY.post}
              </button>
            </div>
            <div className="comments__under">
              <p className="comments__line" id={lineId} role="status" data-testid="comment-line">
                {line}
              </p>
              {left <= LEFT_FROM ? (
                <p className="comments__left" id={leftId} data-testid="comment-left">
                  {commentLeft(text)}
                </p>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="comments__quiet comments__nohandle" data-testid="comment-handle">
            {COMMENT_COPY.handle}
          </p>
        )}
      </section>
    </div>
  );
}
