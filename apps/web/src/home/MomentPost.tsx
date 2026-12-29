import { t, tn } from '@sap/shared/i18n';
import { useContext, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { formatCount } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { BinIcon, FlagIcon, HeartIcon, MoreIcon, PlaneIcon } from '../feed/icons';
import { gameHref } from '../grid/GameTile';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { mediaKeyUrl } from '../media/media';
import { PreviewMedia } from '../media/PreviewMedia';
import { MomentsContext, type MomentActions } from '../moments/offer';
import type { MomentView } from '../moments/momentSource';
import { VerifiedBadge } from '../profile/ProfileBits';
import { MenuBack } from '../shell/sheetBack';
import { CreatorContext, creatorHref, type CreatorActions } from '../social/CreatorLine';
import { SHARE_NOTE_MS, browserShareEnv, offersShareMenu, shareLink, shareNoteFor, shareUrl, type ShareEnv } from '../social/share';
import { SHARE_COPY, ShareContext, ShareSheet, type ShareRequest } from '../social/ShareSheet';
import { useShareNote } from '../social/useShareNote';
import { timeAgo } from './homeOrder';
import { MediaWatchContext } from './PostMedia';

/**
 * Part 6 (the owner's design of 2026-12-09): a player's moment on Home, beside the creators' game posts, like a TikTok of a
 * game they did not make. The head (the player's Face, handle and badge; ⋯ with Report, and Delete on the player's own),
 * the video (the worker's 9:16 render through `PreviewMedia`: with sound when the Sound setting is on, one at a time, the post most on screen;
 * Save data or less motion: the poster until tapped), Like with its count (none at 0, none for a player under 16) and
 * Share, the caption (the handle, then the server's words with the game's title as a link to play it), "Play <game>",
 * and how long ago it went live.
 */
export const MOMENT_POST_COPY = {
  play: (title: string) => t`Play ${title}`,
  moreFor: (handle: string) => t`More for ${handle}’s moment`,
  report: t('Report'),
  remove: t('Delete'),
  removeAsk: t('Delete this moment? It can’t be undone.'),
  removeYes: t('Delete'),
  removing: t('Deleting…'),
  removeNo: t('Keep it'),
  removed: t('Your moment was deleted.'),
  removeFailed: t('It could not be deleted right now. Try again.'),
  like: t('Like'),
  likes: (n: number) => tn(n, '{n} like', '{n} likes'),
  video: (handle: string, title: string) => t`${handle}’s run on ${title}`,
  shareTitle: (handle: string, title: string) => t`${handle} on ${title}`,
} as const;

/** The watch's id for a moment (a game post's is its game id). */
export const momentWatchId = (id: string): string => `m:${id}`;

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** The caption's words with the game's title (its last mention) as a link that plays it. */
export function captionWithTitle(caption: string, title: string, link: (title: string) => ReactNode): ReactNode[] {
  const at = caption.lastIndexOf(title);
  if (!title || at < 0) return [caption];
  return [caption.slice(0, at), link(title), caption.slice(at + title.length)];
}

export interface MomentPostProps {
  moment: MomentView;
  /** The moment's game as the app has it (absent: the profile's grid on a game the app cannot open: no Play). */
  entry?: CatalogEntry;
  now: number;
  /** Opens the game in the full-screen Feed. */
  onPlay: (entry: CatalogEntry) => void;
  /** Tests pass theirs; the app's contexts by default. */
  moments?: MomentActions | null;
  actions?: CreatorActions | null;
  shareEnv?: ShareEnv;
}

export function MomentPost({ moment, entry, now, onPlay, moments: momentsProp, actions: actionsProp, shareEnv }: MomentPostProps) {
  const fromApp = useContext(MomentsContext);
  const moments = momentsProp === undefined ? fromApp : momentsProp;
  const creatorsFromApp = useContext(CreatorContext);
  const actions = actionsProp === undefined ? creatorsFromApp : actionsProp;
  const openShare = useContext(ShareContext);
  const watch = useContext(MediaWatchContext);
  const headingId = useId();
  const moreId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);
  const [liked, setLiked] = useState(moment.liked);
  const [likes, setLikes] = useState<number | null>(moment.likes);
  const [shares, setShares] = useState<number | null>(moment.shares);
  const [ownSheet, setOwnSheet] = useState<ShareRequest | null>(null);
  const [note, setNote] = useShareNote();
  const liking = useRef(false);
  // A delete under way: a second tap would ask again for what is gone, and be told it failed.
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const person = moment.player;
  const watchId = momentWatchId(moment.id);
  // Counts only for a player of 16 and over (the server sends none for a younger one, and none at 0 is drawn).
  const counted = person.adult;

  useEffect(() => {
    const node = frame.current;
    if (!node || !watch) return;
    return watch.observe(node, watchId);
    // The watch's observe is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchId, watch?.observe]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMoreOpen(false);
      setAsking(false);
      moreButton.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [moreOpen]);

  if (gone) {
    return (
      <p className="post__note post__note--gone" role="status" data-testid="moment-gone">
        {MOMENT_POST_COPY.removed}
      </p>
    );
  }

  const like = () => {
    if (liking.current || !moments) return;
    liking.current = true;
    const next = !liked;
    // At once on screen; the server's count when it answers, the old state when it refuses (a guest: sign in).
    setLiked(next);
    setLikes((was) => (was === null ? null : Math.max(0, was + (next ? 1 : -1))));
    void moments.source
      .like(moment.id, next)
      .then((answer) => {
        if (answer) {
          setLiked(answer.liked);
          setLikes(counted ? answer.likes : null);
          return;
        }
        setLiked(!next);
        setLikes(moment.likes);
        if (!moments.account()) actions?.signIn();
      })
      .finally(() => {
        liking.current = false;
      });
  };

  const share = () => {
    const env = shareEnv ?? browserShareEnv();
    const data = { title: MOMENT_POST_COPY.shareTitle(`@${person.handle}`, moment.title), text: `@${person.handle} ${moment.caption}`, url: shareUrl(moment.game) };
    void shareLink(data, env).then(({ outcome, url }) => {
      if (outcome === 'shared' || outcome === 'copied') {
        void moments?.source.share(moment.id).then((answer) => {
          if (answer && counted) setShares(answer.shares);
        });
      }
      const next = shareNoteFor(outcome, url);
      if (next) setNote(next);
    });
  };
  const openSheet = () => {
    setMoreOpen(false);
    const env = shareEnv ?? browserShareEnv();
    const request: ShareRequest = { title: MOMENT_POST_COPY.shareTitle(`@${person.handle}`, moment.title), native: offersShareMenu(env, { title: moment.title, text: moment.caption, url: shareUrl(moment.game) }), share };
    if (openShare) openShare(request);
    else setOwnSheet(request);
  };

  const remove = () => {
    if (!moments || deleting.current) return;
    deleting.current = true;
    setRemoving(true);
    void moments.source.remove(moment.id).then((done) => {
      deleting.current = false;
      setRemoving(false);
      setMoreOpen(false);
      setAsking(false);
      if (done) setGone(true);
      else setNote({ text: MOMENT_POST_COPY.removeFailed, ms: SHARE_NOTE_MS });
    });
  };

  const openPlayer = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!actions || !isPlainClick(event)) return;
    event.preventDefault();
    actions.open(person.handle);
  };
  const playFromLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!entry || !isPlainClick(event)) return;
    event.preventDefault();
    onPlay(entry);
  };

  const active = !!watch && watch.motion && watch.active === watchId;
  const shownLikes = counted && typeof likes === 'number' && likes > 0 ? likes : null;
  const shownShares = counted && typeof shares === 'number' && shares > 0 ? shares : null;
  const when = timeAgo(moment.at, now);

  return (
    <article className="post post--moment" aria-labelledby={headingId} data-testid="moment-post" data-moment={moment.id} data-game={moment.game}>
      <div className="post__head">
        <a className="post__who" href={creatorHref(person.handle)} onClick={openPlayer} data-testid="moment-player">
          <StoryFace handle={person.handle} inside>
            <Face id={person.avatar} photo={person.photo} adult={person.adult} size="sm" />
          </StoryFace>
          <span className="post__handle">{person.handle}</span>
          {person.verified ? <VerifiedBadge /> : null}
        </a>
        <span className="post__head-end">
          <span className="post__more">
            <button
              ref={moreButton}
              type="button"
              className="post__icon"
              aria-label={MOMENT_POST_COPY.moreFor(person.handle)}
              aria-expanded={moreOpen}
              aria-controls={moreOpen ? moreId : undefined}
              data-testid="moment-more"
              onClick={() => {
                setMoreOpen((was) => !was);
                setAsking(false);
              }}
            >
              <MoreIcon />
            </button>
            {moreOpen ? (
              <span className="post__menu" id={moreId} role="group" aria-label={MOMENT_POST_COPY.moreFor(person.handle)} data-testid="moment-menu">
                <MenuBack
                  close={() => {
                    setMoreOpen(false);
                    setAsking(false);
                  }}
                />
                {asking ? (
                  <span className="post__menu-ask" role="alert">
                    <span className="post__menu-line">{MOMENT_POST_COPY.removeAsk}</span>
                    <button type="button" className="post__menu-item post__menu-item--danger" disabled={removing} onClick={remove} data-testid="moment-delete-yes">
                      <BinIcon width={20} height={20} />
                      <span>{removing ? MOMENT_POST_COPY.removing : MOMENT_POST_COPY.removeYes}</span>
                    </button>
                    <button type="button" className="post__menu-item" onClick={() => setAsking(false)}>
                      <span>{MOMENT_POST_COPY.removeNo}</span>
                    </button>
                  </span>
                ) : (
                  <>
                    <button type="button" className="post__menu-item" aria-haspopup="dialog" onClick={openSheet}>
                      <PlaneIcon width={20} height={20} />
                      <span>{SHARE_COPY.button}</span>
                    </button>
                    {moment.mine && moments ? (
                      <button type="button" className="post__menu-item" onClick={() => setAsking(true)} data-testid="moment-delete">
                        <BinIcon width={20} height={20} />
                        <span>{MOMENT_POST_COPY.remove}</span>
                      </button>
                    ) : moments?.report ? (
                      <button
                        type="button"
                        className="post__menu-item"
                        aria-haspopup="dialog"
                        data-testid="moment-report"
                        onClick={() => {
                          setMoreOpen(false);
                          moments.report?.(moment);
                        }}
                      >
                        <FlagIcon width={20} height={20} />
                        <span>{MOMENT_POST_COPY.report}</span>
                      </button>
                    ) : null}
                  </>
                )}
              </span>
            ) : null}
          </span>
        </span>
      </div>
      {moreOpen ? (
        <span
          className="post__scrim"
          aria-hidden="true"
          onClick={() => {
            setMoreOpen(false);
            setAsking(false);
          }}
        />
      ) : null}

      <div className="post__frame post__frame--moment" ref={frame} data-testid="moment-media" data-playing={active ? 'true' : undefined}>
        <PreviewMedia video={mediaKeyUrl(moment.video)} poster={mediaKeyUrl(moment.poster)} active={active} title={MOMENT_POST_COPY.video(person.handle, moment.title)} />
      </div>

      <div className="post__actions">
        <button
          type="button"
          className="post__icon"
          aria-pressed={liked}
          aria-label={shownLikes === null ? MOMENT_POST_COPY.like : `${MOMENT_POST_COPY.like}, ${MOMENT_POST_COPY.likes(shownLikes)}`}
          data-action="like"
          disabled={!moments}
          onClick={like}
        >
          <HeartIcon />
          {shownLikes === null ? null : (
            <span className="post__count" aria-hidden="true">
              {formatCount(shownLikes)}
            </span>
          )}
        </button>
        <button type="button" className="post__icon" aria-haspopup="dialog" aria-label={shownShares === null ? SHARE_COPY.button : `${SHARE_COPY.button}, ${tn(shownShares, '{n} share', '{n} shares')}`} data-action="share" onClick={openSheet}>
          <PlaneIcon />
          {shownShares === null ? null : (
            <span className="post__count" aria-hidden="true">
              {formatCount(shownShares)}
            </span>
          )}
        </button>
        {entry ? (
          <button type="button" className="btn btn--ghost post__play" onClick={() => onPlay(entry)} data-testid="moment-play">
            {MOMENT_POST_COPY.play(moment.title)}
          </button>
        ) : null}
      </div>

      <div className="post__caption">
        <p className="post__caption-text" id={headingId} data-testid="moment-caption">
          <strong className="post__caption-handle">{person.handle}</strong>{' '}
          {entry
            ? captionWithTitle(moment.caption, moment.title, (title) => (
                <a key="title" className="post__caption-game" href={gameHref(moment.game)} onClick={playFromLink}>
                  {title}
                </a>
              ))
            : moment.caption}
        </p>
      </div>
      <p className="post__time">
        <time dateTime={new Date(moment.at).toISOString()} title={when.long}>
          <span aria-hidden="true">{when.short}</span>
          <span className="visually-hidden">{when.long}</span>
        </time>
      </p>
      <p className="post__note" aria-live="polite">
        {note ? <span>{note.text}</span> : null}
      </p>
      {ownSheet ? <ShareSheet request={ownSheet} onClose={() => setOwnSheet(null)} /> : null}
    </article>
  );
}
