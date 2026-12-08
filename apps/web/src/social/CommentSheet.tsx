import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { COMMENT_MAX, commentBodyProblem } from '@sap/shared';
import { CloseIcon } from '../feed/icons';
import { Avatar } from '../identity/Avatar';
import { creatorLabel } from './CreatorLine';
import { COMMENT_COPY, commentAge, commentLeft, postProblemLine, type CommentRow, type CommentTarget, type CommentsSource } from './comments';

/**
 * v1.1 step 6 (`soctap`): a game's comments, as a bottom sheet over its card, for a viewer of 16 and over
 * with an account (the app opens it from the rail's Comment; nobody else ever gets it). The Sign in
 * sheet's paper sticker, LEVEL (it holds a text field and a list that scrolls, like the photo tool): the
 * head "Comments" with a round Close, one line on who sees them, the thread newest first (each comment the
 * author's avatar and handle, its age, the words, and Report, or Delete where the viewer may: its author,
 * or the game's creator), then the composer: a two-line field (300 characters, a counter), the pink Post
 * (the sheet's one action) and one calm line when a comment can't go up ("That comment can't be posted.",
 * never the reason). Modal like every sheet: the app makes the rest inert, keys stop at it, Escape, the
 * scrim and Close close it; focus starts on the field (or Close without one) and goes back to Comment.
 * Afterglow (2026-12-07, AfterglowComments): the primitives' sheet: the head with a round glass Close, the muted lead,
 * the thread on hairlines (a 34px avatar, the @handle and its muted age, the words, quiet Report and Delete), and the
 * composer in one row: a pill glass field and the coral Post, the count and any line under it.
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

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; rows: CommentRow[] };
type Asking = { id: number; what: 'report' | 'delete' } | null;

export function CommentSheet({ game, source, me, onClose, onChanged, now = () => Date.now() }: CommentSheetProps) {
  const titleId = useId();
  const leadId = useId();
  const fieldId = useId();
  const leftId = useId();
  const lineId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [line, setLine] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const [note, setNote] = useState('');
  const [tries, setTries] = useState(0);
  const close = useRef(onClose);
  close.current = onClose;
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const canPost = Boolean(me.handle);
  const isCreator = Boolean(me.handle && game.creatorHandle && me.handle === game.creatorHandle);

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    source
      .list(game.id)
      .then((rows) => live && setLoad({ state: 'ready', rows }))
      .catch(() => live && setLoad({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [source, game.id, tries]);

  useEffect(() => {
    (field.current ?? closeButton.current)?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Keys stop at the sheet (the feed does not page under it); Escape closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const post = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (posting || !canPost) return;
    if (commentBodyProblem(text)) {
      field.current?.focus({ preventScroll: true });
      return;
    }
    setPosting(true);
    setLine('');
    setNote('');
    void source
      .post(game.id, text)
      .then((result) => {
        if (!result.ok) {
          setLine(postProblemLine(result.problem));
          return;
        }
        const mine: CommentRow = { id: result.id, handle: me.handle ?? '', avatar: me.avatar ?? '', body: result.body, at: result.at };
        setLoad((was) => ({ state: 'ready', rows: [mine, ...(was.state === 'ready' ? was.rows.filter((row) => row.id !== mine.id) : [])] }));
        setText('');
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
        setLoad((was) => (was.state === 'ready' ? { state: 'ready', rows: was.rows.filter((r) => r.id !== row.id) } : was));
        setNote(what === 'report' ? COMMENT_COPY.reported : COMMENT_COPY.deleted);
        onChanged?.();
      })
      .catch(() => setNote(COMMENT_COPY.failedAct));
  };

  const rows = load.state === 'ready' ? load.rows : [];
  return (
    <div
      className="sheet"
      data-testid="comment-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <section className="sheet__panel comments" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={leadId}>
        <div className="comments__head">
          <h2 className="sheet__title comments__title" id={titleId}>
            {COMMENT_COPY.title}
          </h2>
          <button ref={closeButton} type="button" className="comments__close" aria-label={COMMENT_COPY.close} data-testid="comments-close" onClick={() => close.current()}>
            <CloseIcon />
          </button>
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
          ) : rows.length === 0 ? (
            <p className="comments__quiet" data-testid="comments-empty">
              {COMMENT_COPY.empty}
            </p>
          ) : (
            <ol className="comments__list" aria-label={COMMENT_COPY.title}>
              {rows.map((row) => {
                const mine = Boolean(me.handle) && row.handle === me.handle;
                const deletable = mine || isCreator;
                const ask = asking?.id === row.id ? asking.what : null;
                return (
                  <li key={row.id} className="comment" data-testid="comment" data-comment={row.id} data-mine={mine ? 'true' : undefined}>
                    <Avatar id={row.avatar} size="sm" />
                    <div className="comment__body">
                      <p className="comment__by">
                        <span className="comment__handle">{creatorLabel(row.handle)}</span>
                        <span className="comment__age">
                          <time dateTime={row.at}>{commentAge(row.at, now())}</time>
                        </span>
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
                      ) : (
                        <div className="comment__acts">
                          {mine ? null : (
                            <button type="button" className="comment__act" data-testid="comment-report" aria-label={`${COMMENT_COPY.report} ${creatorLabel(row.handle)}’s comment`} onClick={() => setAsking({ id: row.id, what: 'report' })}>
                              {COMMENT_COPY.report}
                            </button>
                          )}
                          {deletable ? (
                            <button type="button" className="comment__act" data-testid="comment-delete" aria-label={`${COMMENT_COPY.delete} ${mine ? 'your' : `${creatorLabel(row.handle)}’s`} comment`} onClick={() => setAsking({ id: row.id, what: 'delete' })}>
                              {COMMENT_COPY.delete}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {canPost ? (
          <form className="comments__composer" onSubmit={post} noValidate>
            <label className="visually-hidden" htmlFor={fieldId}>
              {COMMENT_COPY.field}
            </label>
            <div className="comments__row">
              <textarea
                ref={field}
                id={fieldId}
                className="comments__field"
                rows={1}
                maxLength={COMMENT_MAX}
                placeholder={COMMENT_COPY.field}
                value={text}
                aria-describedby={`${leftId}${line ? ` ${lineId}` : ''}`}
                data-testid="comment-field"
                onChange={(event) => {
                  setText(event.target.value);
                  if (line) setLine('');
                }}
              />
              <button type="submit" className="btn btn--primary comments__post" aria-disabled={posting || commentBodyProblem(text) !== null ? 'true' : undefined} data-testid="comment-post">
                {posting ? COMMENT_COPY.posting : COMMENT_COPY.post}
              </button>
            </div>
            <div className="comments__under">
              <p className="comments__line" id={lineId} role="status" data-testid="comment-line">
                {line}
              </p>
              <p className="comments__left" id={leftId} data-testid="comment-left">
                {commentLeft(text)}
              </p>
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
