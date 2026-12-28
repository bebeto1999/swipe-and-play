import { t, tn } from '@sap/shared/i18n';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { descriptionOf, flag, formatCount, HOUSE_NAME } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { Tracker } from '../events/track';
import { CommentIcon, FlagIcon, HeartIcon, MoreIcon, PlaneIcon, SaveIcon } from '../feed/icons';
import { useTapIntent, type TapPoint } from '../feed/tapIntent';
import type { GameStats } from '../feed/thompson';
import { NEW_TAG, NEW_TAG_LABEL, inTrial } from '../feed/trial';
import { Face } from '../identity/Face';
import { StoryFace } from '../teasers/StoryRing';
import { ReportContext } from '../moderation/useReports';
import { VerifiedBadge } from '../profile/ProfileBits';
import { MenuBack } from '../shell/sheetBack';
import { COMMENT_COPY, CommentsContext, type CommentCounts, type CommentsActions } from '../social/comments';
import { appCounts, createBatchCache, useGameCounts, type CountsCache } from '../social/counts';
import { CreatorContext, FollowPill, creatorHref, type CreatorActions } from '../social/CreatorLine';
import { HeartBurst, likeBuzz } from '../social/HeartBurst';
import type { ReactionKind, ReactionsStore } from '../social/reactions';
import { browserShareEnv, gameShareData, offersShareMenu, shareEventData, shareGame, shareNoteFor, type ShareEnv } from '../social/share';
import { SHARE_COPY, ShareContext, ShareSheet, type ShareRequest } from '../social/ShareSheet';
import { useReactions } from '../social/useReactions';
import { useShareNote } from '../social/useShareNote';
import { timeAgo, type PostItem } from './homeOrder';
import type { HomePerson } from './homeSource';
import { PostMedia } from './PostMedia';

/**
 * One post on Home (part 4a), Instagram's: a head (the creator's face, handle and badge, "New" while the game is in its
 * trial, Follow when the player does not follow them yet, and ⋯ with Share and Report), the media (`PostMedia.tsx`: a tap
 * opens the game in the full-screen Feed, a double tap likes it as the feed card's does), the actions (Like, Comment for 16
 * and over, Share, Save, each with its count, from the first event, none at 0, none on a game by a player under 16), the
 * likes in words, the caption (the handle and the game's description, two lines with "… more"), "View all N comments" (16
 * and over), and how long ago the game came out (a house game has no date: none).
 */
export const POST_COPY = {
  play: (title: string) => t`Play ${title}`,
  more: t('More'),
  moreFor: (title: string) => t`More for ${title}`,
  report: t('Report'),
  like: t('Like'),
  save: t('Save'),
  likes: (n: number) => tn(n, '{n} like', '{n} likes'),
  comments: (n: number) => tn(n, 'View 1 comment', 'View all {n} comments'),
  captionMore: t('… more'),
  captionLess: t('Less'),
} as const;

/** The name a post's head shows: the house's name, else the bare handle (Instagram's way). */
export const personLabel = (person: Pick<HomePerson, 'handle' | 'house'>): string => (person.house ? HOUSE_NAME : person.handle);

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
const shown = (value: number | null | undefined): number | null => (typeof value === 'number' && value > 0 ? value : null);

export interface HomePostProps {
  item: PostItem;
  /** The clock (ms) and today (UTC) the page reads, so every post agrees. */
  now: number;
  today: string;
  /** The session's records: the "New" chip's trial (`feed/trial.ts`). */
  stats?: GameStats | null;
  reactions: ReactionsStore;
  events: Tracker;
  /** Opens the game in the full-screen Feed. */
  onPlay: (entry: CatalogEntry) => void;
  /** No heart burst and no buzz. */
  reducedMotion: boolean;
  /** Tests pass theirs; the app's contexts by default. */
  actions?: CreatorActions | null;
  comments?: CommentsActions | null;
  counts?: CountsCache;
  shareEnv?: ShareEnv;
}

export function HomePost({ item, now, today, stats, reactions, events, onPlay, reducedMotion, actions: actionsProp, comments: commentsProp, counts: countsProp, shareEnv }: HomePostProps) {
  const { entry, post } = item;
  const fromApp = useContext(CreatorContext);
  const actions = actionsProp === undefined ? fromApp : actionsProp;
  const talkFromApp = useContext(CommentsContext);
  const comments = commentsProp === undefined ? talkFromApp : commentsProp;
  const openReport = useContext(ReportContext);
  const openShare = useContext(ShareContext);
  const store = useReactions(reactions);
  const person = post.creator;
  // No counts on a game by a player under 16 (the server's word; the counts' own call leaves them out too).
  const counted = !person || person.house || person.adult || person.local === true;
  const counts = useGameCounts(entry.id, countsProp ?? appCounts());
  const talk = useCommentCounts(entry.id, comments);
  const context = { game: entry.id, template: entry.template };
  const headingId = useId();
  // Follow shows when the post came in unfollowed, and stays (as Following) after a tap.
  const [offerFollow] = useState(() => !!person && post.why !== 'followed' && !actions?.follows.has(person.handle) && actions?.account?.handle !== person.handle);
  const isNew = post.why === 'trial' || inTrial(entry, stats, today);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const [ownSheet, setOwnSheet] = useState<ShareRequest | null>(null);
  const [note, setNote] = useShareNote();
  const sharing = useRef(false);
  const media = useRef<HTMLDivElement>(null);
  const [hearts, setHearts] = useState<Array<{ key: number; x: number; y: number }>>([]);
  const heartKey = useRef(0);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMoreOpen(false);
      moreButton.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [moreOpen]);

  const react = (kind: ReactionKind) => {
    const change = reactions.toggle(kind, entry.id);
    events.track(kind, { undo: flag(!change.on) }, context);
    if (change.on && kind === 'like') likeBuzz(reducedMotion);
  };

  // The feed card's double tap: likes (never unlikes), the heart where the second tap landed, a short buzz.
  const likeFromTap = (at: TapPoint) => {
    const change = reactions.set('like', entry.id, true);
    if (change) events.track('like', { undo: flag(false) }, context);
    likeBuzz(reducedMotion);
    if (reducedMotion) return;
    const box = media.current?.getBoundingClientRect();
    const key = (heartKey.current += 1);
    setHearts((now) => [...now.slice(-2), { key, x: at.x - (box?.left ?? 0), y: at.y - (box?.top ?? 0) }]);
  };
  const onMediaTap = useTapIntent(true, { onSingle: () => onPlay(entry), onDouble: likeFromTap });

  const share = () => {
    if (sharing.current) return;
    sharing.current = true;
    setNote(null);
    void shareGame(entry, shareEnv ?? browserShareEnv())
      .then(({ outcome, url }) => {
        const data = shareEventData(outcome);
        if (data) events.track('share', data, context);
        const next = shareNoteFor(outcome, url);
        if (next) setNote(next);
      })
      .finally(() => {
        sharing.current = false;
      });
  };
  const openSheet = () => {
    setMoreOpen(false);
    if (sharing.current) return;
    const env = shareEnv ?? browserShareEnv();
    const request: ShareRequest = { title: entry.title, native: offersShareMenu(env, gameShareData(entry)), share };
    if (openShare) openShare(request);
    else setOwnSheet(request);
  };

  const likes = counted ? shown(counts?.likes) : null;
  const saves = counted ? shown(counts?.saves) : null;
  const shares = counted ? shown(counts?.shares ?? (comments ? talk?.shares : null)) : null;
  const said = shown(talk?.comments);
  const liked = store.has('like', entry.id);
  const saved = store.has('save', entry.id);
  const when = post.at !== undefined ? timeAgo(post.at, now) : null;
  const caption = descriptionOf(entry.description);

  const openCreator = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!person || !actions || !isPlainClick(event)) return;
    event.preventDefault();
    actions.open(person.handle);
  };

  return (
    <article className="post" aria-labelledby={headingId} data-testid="post" data-game={entry.id} data-why={post.why}>
      <div className="post__head">
        {person ? (
          <a className="post__who" href={creatorHref(person.handle)} onClick={openCreator} data-testid="post-creator">
            <StoryFace handle={person.handle} inside>
              <Face id={person.avatar} photo={person.photo} adult={person.adult} size="sm" />
            </StoryFace>
            <span className="post__handle">{personLabel(person)}</span>
            {person.verified ? <VerifiedBadge /> : null}
          </a>
        ) : (
          <span className="post__who post__who--plain">{entry.creator}</span>
        )}
        {isNew ? (
          <span className="post__new" data-testid="post-new">
            {NEW_TAG}
            <span className="visually-hidden">{NEW_TAG_LABEL}</span>
          </span>
        ) : null}
        <span className="post__head-end">
          {offerFollow && person && actions ? <FollowPill handle={person.handle} actions={actions} className="post__follow" /> : null}
          <span className="post__more">
            <button ref={moreButton} type="button" className="post__icon" aria-label={POST_COPY.moreFor(entry.title)} aria-expanded={moreOpen} aria-controls={moreOpen ? moreId : undefined} data-testid="post-more" onClick={() => setMoreOpen((was) => !was)}>
              <MoreIcon />
            </button>
            {moreOpen ? (
              <span className="post__menu" id={moreId} role="group" aria-label={POST_COPY.moreFor(entry.title)} data-testid="post-menu">
                <MenuBack close={() => setMoreOpen(false)} />
                <button type="button" className="post__menu-item" aria-haspopup="dialog" onClick={openSheet} data-testid="post-share-menu">
                  <PlaneIcon width={20} height={20} />
                  <span>{SHARE_COPY.button}</span>
                </button>
                {openReport ? (
                  <button
                    type="button"
                    className="post__menu-item"
                    aria-haspopup="dialog"
                    data-testid="post-report"
                    onClick={() => {
                      setMoreOpen(false);
                      openReport(entry);
                    }}
                  >
                    <FlagIcon width={20} height={20} />
                    <span>{POST_COPY.report}</span>
                  </button>
                ) : null}
              </span>
            ) : null}
          </span>
        </span>
      </div>
      {moreOpen ? <span className="post__scrim" aria-hidden="true" onClick={() => setMoreOpen(false)} /> : null}

      <div className="post__frame" ref={media}>
        <PostMedia entry={entry} label={POST_COPY.play(entry.title)} onTap={onMediaTap}>
          <span className="post__title" id={headingId}>
            {entry.title}
          </span>
          {hearts.map((heart) => (
            <HeartBurst key={heart.key} size="big" at={heart} onDone={() => setHearts((now) => now.filter((h) => h.key !== heart.key))} />
          ))}
        </PostMedia>
      </div>

      <div className="post__actions">
        <button type="button" className="post__icon" aria-pressed={liked} aria-label={POST_COPY.like} data-action="like" onClick={() => react('like')}>
          <HeartIcon />
        </button>
        {comments && talk?.open ? (
          <button type="button" className="post__icon" aria-haspopup="dialog" aria-label={said === null ? COMMENT_COPY.button : `${COMMENT_COPY.button}, ${tn(said, '{n} comment', '{n} comments')}`} data-action="comment" onClick={() => comments.open(entry)}>
            <CommentIcon />
            {said === null ? null : (
              <span className="post__count" aria-hidden="true">
                {formatCount(said)}
              </span>
            )}
          </button>
        ) : null}
        <button type="button" className="post__icon" aria-haspopup="dialog" aria-label={shares === null ? SHARE_COPY.button : `${SHARE_COPY.button}, ${tn(shares, '{n} share', '{n} shares')}`} data-action="share" onClick={openSheet}>
          <PlaneIcon />
          {shares === null ? null : (
            <span className="post__count" aria-hidden="true">
              {formatCount(shares)}
            </span>
          )}
        </button>
        <button type="button" className="post__icon post__icon--end" aria-pressed={saved} aria-label={saves === null ? POST_COPY.save : `${POST_COPY.save}, ${tn(saves, '{n} saves', '{n} saves')}`} data-action="save" onClick={() => react('save')}>
          <SaveIcon />
          {saves === null ? null : (
            <span className="post__count" aria-hidden="true">
              {formatCount(saves)}
            </span>
          )}
        </button>
      </div>

      {likes === null ? null : (
        <p className="post__likes" data-testid="post-likes">
          {POST_COPY.likes(likes)}
        </p>
      )}
      {caption ? <PostCaption handle={person ? personLabel(person) : entry.creator} text={caption} /> : null}
      {comments && talk?.open && said !== null ? (
        <button type="button" className="post__view-comments" aria-haspopup="dialog" onClick={() => comments.open(entry)} data-testid="post-comments">
          {POST_COMMENTS(said)}
        </button>
      ) : null}
      {when ? (
        <p className="post__time">
          <time dateTime={new Date(post.at!).toISOString()} title={when.long}>
            <span aria-hidden="true">{when.short}</span>
            <span className="visually-hidden">{when.long}</span>
          </time>
        </p>
      ) : null}
      <p className="post__note" aria-live="polite">
        {note ? <span>{note.text}</span> : null}
      </p>
      {ownSheet ? <ShareSheet request={ownSheet} onClose={() => setOwnSheet(null)} /> : null}
    </article>
  );
}

const POST_COMMENTS = POST_COPY.comments;

/** The caption: the handle in bold and the description, two lines with "… more" when it runs on (a tap opens it in place). */
export function PostCaption({ handle, text }: { handle: string; text: string }) {
  const box = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const measure = useCallback(() => {
    const node = box.current;
    if (!node || open) return;
    setClipped(node.scrollHeight > node.clientHeight + 1);
  }, [open]);
  useLayoutEffect(measure, [measure, text]);
  return (
    <div className="post__caption" data-open={open || undefined}>
      <p ref={box} className="post__caption-text" id={id}>
        <strong className="post__caption-handle">{handle}</strong> {text}
      </p>
      {clipped || open ? (
        <button type="button" className="post__caption-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen((was) => !was)}>
          {open ? POST_COPY.captionLess : POST_COPY.captionMore}
        </button>
      ) : null}
    </div>
  );
}

/** A game's comment counts, asked only for a viewer who may see comments (else nothing is asked): the rail's own rule. */
function useCommentCounts(id: string, comments: CommentsActions | null): CommentCounts | null {
  const [none] = useState(() => createBatchCache<CommentCounts>({ fetch: null }));
  const answer = useGameCounts<CommentCounts>(id, comments ? comments.counts : none);
  return comments ? answer : null;
}
