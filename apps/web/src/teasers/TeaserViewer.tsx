import { t } from '@sap/shared/i18n';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { flag, HOUSE_NAME } from '@sap/shared';
import { TEASER_PHOTO_SHOW_MS, type StoryCreator, type StoryRow } from '@sap/shared/teasers';
import type { Tracker } from '../events/track';
import { BinIcon, ChevronIcon, CloseIcon, FlagIcon, HeartIcon, MoreIcon, MutedIcon, PlaneIcon, PlayIcon, PlusIcon, SoundIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { playPreview, usePreviewSound, useVideoSound } from '../media/previewSound';
import { appSettings } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';
import { FollowPill, type CreatorActions } from '../social/CreatorLine';
import type { ReactionsStore } from '../social/reactions';
import { useReactions } from '../social/useReactions';
import { browserShareEnv, shareEventData, shareGame, shareNoteFor, type ShareEnv, type ShareNote } from '../social/share';
import { TeaserStickerArt } from './TeaserStickerArt';
import { firstUnseen, useStoryViewerOpen, type TeaserSeenStore } from './teaserState';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": the viewer (the board `StoryView.dc.html`), full screen over the app.
 * Since docs/stories.md (2026-12-11) what it shows is a STORY: a video or a photo, with or without a game.
 *
 * - One segment per story of the person in the progress bars; a tap on the right two thirds moves on, on the left third
 *   back, across stories and then people (the circles row's order); a press holds it; swipe up plays the game (when one
 *   is tagged); swipe down, Escape or Close shut it. Each story shown (a photo once it has loaded) is marked seen on this device (the ring goes quiet).
 * - The person's line: the face (a photo for 16 and over only, else the drawn avatar), the handle, Rising when rising
 *   (Part 3: Suggested when suggested to a new player), the age ("3 h").
 * - The sticker drawn over the picture ("Beat my 1,535" with the creator's live best), and the caption under it: plain
 *   text in a dim pill, never markup.
 * - A photo is shown WHOLE (contain, never cropped) for `TEASER_PHOTO_SHOW_MS` on the progress bar, and has no sound
 *   button. A video plays with its sound, like every preview (`media/previewSound.ts`); on Save data its poster shows a few seconds instead.
 * - With a tagged game: Play <game> (and swipe up) opens the game in the Feed; Like (likes the GAME, the feed's like);
 *   Share (the game's link). With no game there is no Play button, no title, no "Swipe up to play", and no Like or Share
 *   (both are the game's).
 * - Follow (on the house's stories too: its label and face stay the house's; never on one's own, where New story stands
 *   in its place); ··· with Report (the app's report sheet, `teaser:<id>`), or Delete for one's own.
 */
export const TEASER_VIEW_COPY = {
  label: (who: string) => t`${who}’s stories`,
  story: (who: string) => t`${who}’s story`,
  photo: (who: string) => t`${who}’s photo`,
  close: t('Close'),
  lost: t('This story could not load.'),
  rising: t('Rising'),
  suggested: t('Suggested'),
  swipe: t('Swipe up to play'),
  play: (title: string) => t`Play ${title}`,
  like: t('Like the game'),
  share: t('Share the game'),
  more: t('More'),
  report: t('Report'),
  remove: t('Delete'),
  removeAsk: t('Delete this story? It goes for everyone, now.'),
  removeYes: t('Delete'),
  removing: t('Deleting…'),
  removeNo: t('Keep'),
  removeFailed: t('It could not be deleted right now. Try again.'),
  newTeaser: t('New story'),
  sound: t('Sound'),
  segment: (n: number, of: number) => t`Story ${n} of ${of}`,
  age: (ms: number) => {
    const minutes = Math.max(0, Math.floor(ms / 60_000));
    if (minutes < 1) return t('now');
    if (minutes < 60) return t`${minutes} m`;
    return `${Math.min(24, Math.floor(minutes / 60))} h`;
  },
} as const;

/** A still (Save data, or a video that does not play) shows this long. */
export const TEASER_STILL_MS = 5000;
/** A video that has shown nothing after this long (its file refused, a dead line) gives way to its cover: never an empty screen. */
export const TEASER_STALL_MS = 8000;
/** A picture that has not come after this long is said not to load, and the next story follows; it is not counted as seen. */
export const TEASER_PICTURE_WAIT_MS = 10_000;
/** A press longer than this holds the story instead of moving on. */
const HOLD_MS = 250;
/** A swipe this far (px) up plays the game, down closes. */
const SWIPE_PX = 60;

export interface TeaserViewerProps {
  creators: StoryCreator[];
  start: number;
  seen: TeaserSeenStore | null;
  reactions: ReactionsStore;
  events?: Tracker;
  creatorActions: CreatorActions | null;
  onClose: () => void;
  /** Play <game> and swipe up, on a story with a tagged game: the game in the Feed (the viewer closes). */
  onPlay: (game: string, title: string) => void;
  /** Report on another person's story (the viewer closes; the app's sheet opens). */
  onReport?: (teaser: StoryRow, creator: StoryCreator) => void;
  /** Delete on one's own story: true once it is gone. */
  onDelete?: (teaser: StoryRow) => Promise<boolean>;
  /** One's own stories: New story in Follow's place. */
  onMake?: () => void;
  now?: () => number;
  shareEnv?: ShareEnv;
}

interface At {
  c: number;
  t: number;
}

export function TeaserViewer({ creators: given, start, seen, reactions, events, creatorActions, onClose, onPlay, onReport, onDelete, onMake, now = Date.now, shareEnv }: TeaserViewerProps) {
  const labelId = useId();
  const [creators, setCreators] = useState(given);
  const [at, setAt] = useState<At>(() => {
    const c = Math.min(Math.max(0, start), Math.max(0, given.length - 1));
    const creator = given[c];
    return { c, t: creator ? firstUnseen(creator, seen) : 0 };
  });
  const sound = usePreviewSound();
  const [held, setHeld] = useState(false);
  // The app is out of sight: a still's clock waits (a video's own time does by itself).
  const [away, setAway] = useState(false);
  const [menu, setMenu] = useState<'closed' | 'open' | 'ask'>('closed');
  const [note, setNote] = useState<ShareNote | string | null>(null);
  const [stillFailed, setStillFailed] = useState<string | null>(null);
  // The cover (or the photo) did not load either: a plain line instead of an empty screen.
  const [lost, setLost] = useState<string | null>(null);
  useReactions(reactions);
  const provided = useContext(SettingsContext);
  const { saveData } = useSettings(provided ?? appSettings());
  const video = useRef<HTMLVideoElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  // When the still on screen came up; null while its picture is on its way.
  const shownAt = useRef<number | null>(null);
  const holdStart = useRef<number | null>(null);
  const heldFor = useRef(0);
  const sharing = useRef(false);
  // A delete under way: a second tap would ask again for what is gone, and be told it failed.
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const live = useRef(true);
  const close = useRef(onClose);
  close.current = onClose;

  const creator = creators[at.c];
  const teaser = creator?.stories[at.t];
  // A photo is a still by nature; a video is one on Save data, or when it does not play.
  const photo = teaser?.kind === 'photo';
  const still = photo || saveData || stillFailed === teaser?.id;
  const stillMs = photo ? TEASER_PHOTO_SHOW_MS : TEASER_STILL_MS;
  const paused = held || menu !== 'closed' || (still && away);

  const atRef = useRef(at);
  atRef.current = at;
  const listRef = useRef(creators);
  listRef.current = creators;
  const next = useCallback(() => {
    setMenu('closed');
    const was = atRef.current;
    const list = listRef.current;
    const here = list[was.c];
    if (here && was.t + 1 < here.stories.length) return setAt({ c: was.c, t: was.t + 1 });
    const following = list[was.c + 1];
    if (following) return setAt({ c: was.c + 1, t: firstUnseen(following, seen) });
    close.current();
  }, [seen]);
  const back = useCallback(() => {
    setMenu('closed');
    const was = atRef.current;
    const list = listRef.current;
    if (was.t > 0) return setAt({ c: was.c, t: was.t - 1 });
    const before = list[was.c - 1];
    if (before) return setAt({ c: was.c - 1, t: before.stories.length - 1 });
    // The first story of the first person: from its start again.
    if (video.current) video.current.currentTime = 0;
    if (shownAt.current !== null) shownAt.current = performance.now();
    heldFor.current = 0;
  }, []);

  // Nothing left to show (the last one deleted): closed.
  useEffect(() => {
    if (!creator || !teaser) close.current();
  }, [creator, teaser]);

  // Seen on this device once shown. A still's clock starts when its picture is there (2026-12-28: on a slow line a photo was
  // skipped, and counted as seen, before it had loaded); one that does not come says so and gives way to the next story.
  // (A layout effect: the picture's own load event must not come before it.)
  const startStill = useCallback(() => {
    const from = performance.now();
    shownAt.current = from;
    heldFor.current = 0;
    if (holdStart.current !== null) holdStart.current = from;
  }, []);
  const id = teaser?.id;
  useLayoutEffect(() => {
    shownAt.current = null;
    heldFor.current = 0;
    if (!id) return;
    if (!still) return seen?.mark(id);
    const timer = setTimeout(() => {
      if (shownAt.current !== null) return;
      setLost(id);
      startStill();
    }, TEASER_PICTURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [id, still, seen, startStill]);
  const pictureCame = (loaded: boolean) => {
    if (!id) return;
    setLost(loaded ? null : id);
    if (loaded) seen?.mark(id);
    startStill();
  };
  useEffect(() => {
    const onVisibility = () => setAway(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // The progress: the video's own time, or the still's clock; at the end, the next one.
  useEffect(() => {
    if (!teaser) return;
    let frame = 0;
    const tick = () => {
      let progress = 0;
      const media = video.current;
      if (!still && media && Number.isFinite(media.duration) && media.duration > 0) progress = media.currentTime / media.duration;
      else if (still && shownAt.current !== null) {
        const pausedFor = holdStart.current !== null ? performance.now() - holdStart.current : 0;
        progress = (performance.now() - shownAt.current - heldFor.current - pausedFor) / stillMs;
        if (progress >= 1) {
          next();
          return;
        }
      }
      if (fill.current) fill.current.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [teaser, still, stillMs, next]);

  // A video that does not start (found live on 2026-12-15: its file was refused and the screen stayed empty, the error
  // event unheard): its cover instead, at once when the element already says so, else after TEASER_STALL_MS without a
  // frame.
  useEffect(() => {
    if (!teaser || still) return;
    const id = teaser.id;
    if (video.current?.error) return setStillFailed(id);
    const timer = setTimeout(() => {
      const media = video.current;
      if (media && (media.error || media.readyState < 2)) setStillFailed(id);
    }, TEASER_STALL_MS);
    return () => clearTimeout(timer);
  }, [teaser, still]);

  // Held (a press, the menu): the video waits; the still's clock too.
  useEffect(() => {
    const media = video.current;
    if (paused) {
      holdStart.current = performance.now();
      media?.pause();
      return;
    }
    if (holdStart.current !== null) heldFor.current += performance.now() - holdStart.current;
    holdStart.current = null;
    if (media && !still) {
      try {
        void playPreview(media, sound, true).catch(() => undefined);
      } catch {
        // jsdom
      }
    }
  }, [paused, still, teaser, sound]);
  useVideoSound(video, sound, true, still ? null : teaser?.id);

  // The keys: arrows move, Escape shuts the menu, then the viewer; nothing reaches the app under it.
  // Stories everywhere (2026-12-16): a sheet under the viewer (the comments) leaves it the keys, and the face or circle
  // that opened it has the focus back when it closes.
  // The opener is read as the viewer first renders: once it shows, the app under it is inert and has lost the focus.
  useStoryViewerOpen();
  const [opener] = useState(() => (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (menu !== 'closed') {
          if (!deleting.current) setMenu('closed');
        } else close.current();
        return;
      }
      if (menu !== 'closed') return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        next();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        back();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [menu, next, back]);

  useEffect(() => {
    if (!note || typeof note === 'string') return;
    const timer = setTimeout(() => setNote(null), note.ms);
    return () => clearTimeout(timer);
  }, [note]);

  if (!creator || !teaser) return null;
  const person = creator.person;
  const who = person.house ? HOUSE_NAME : person.handle;
  const own = teaser.mine;
  // The tagged game (its Play button, its like, its link): none on a story about nothing in the catalog.
  const game = teaser.game ? { id: teaser.game, title: teaser.title ?? teaser.game } : null;
  const liked = game ? reactions.has('like', game.id) : false;
  const videoUrl = teaser.video ? mediaKeyUrl(teaser.video) : undefined;
  const posterUrl = mediaKeyUrl(photo ? (teaser.picture ?? teaser.poster) : teaser.poster);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (menu !== 'closed') return;
    press.current = { x: event.clientX, y: event.clientY, at: performance.now() };
    const pressed = press.current;
    setTimeout(() => {
      if (press.current === pressed) setHeld(true);
    }, HOLD_MS);
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const was = press.current;
    press.current = null;
    setHeld(false);
    if (!was || menu !== 'closed') return;
    const dx = event.clientX - was.x;
    const dy = event.clientY - was.y;
    if (dy < -SWIPE_PX && Math.abs(dy) > Math.abs(dx)) return game ? onPlay(game.id, game.title) : undefined;
    if (dy > SWIPE_PX && Math.abs(dy) > Math.abs(dx)) return close.current();
    if (performance.now() - was.at > HOLD_MS || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) back();
    else next();
  };

  const like = () => {
    if (!game) return;
    const change = reactions.toggle('like', game.id);
    events?.track('like', { undo: flag(!change.on) }, { game: game.id });
  };
  const share = () => {
    if (!game || sharing.current) return;
    sharing.current = true;
    setNote(null);
    void shareGame({ id: game.id, title: game.title }, shareEnv ?? browserShareEnv())
      .then(({ outcome, url }) => {
        const data = shareEventData(outcome);
        if (data) events?.track('share', data, { game: game.id });
        setNote(shareNoteFor(outcome, url));
      })
      .finally(() => {
        sharing.current = false;
      });
  };
  const remove = async () => {
    if (!onDelete || deleting.current) return;
    deleting.current = true;
    setRemoving(true);
    const gone = await onDelete(teaser).catch(() => false);
    deleting.current = false;
    // Closed meanwhile: whatever is open by now is not this one's to change.
    if (!live.current) return;
    setRemoving(false);
    if (!gone) {
      setNote(TEASER_VIEW_COPY.removeFailed);
      setMenu('closed');
      return;
    }
    setMenu('closed');
    const was = atRef.current;
    const updated = listRef.current.map((c, i) => (i === was.c ? { ...c, stories: c.stories.filter((row) => row.id !== teaser.id) } : c));
    const left = updated[was.c]?.stories.length ?? 0;
    const kept = updated.filter((c) => c.stories.length > 0);
    if (kept.length === 0) return close.current();
    setCreators(kept);
    setAt(left > 0 ? { c: was.c, t: Math.min(was.t, left - 1) } : { c: Math.min(was.c, kept.length - 1), t: 0 });
  };
  const noteText = typeof note === 'string' ? note : note?.text;

  const viewer = (
    <div
      className="teaser-view"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      data-testid="teaser-viewer"
      data-teaser={teaser.id}
      data-creator={person.handle}
      data-kind={teaser.kind}
      data-game={game?.id}
      data-still={still ? 'true' : undefined}
      data-paused={paused ? 'true' : undefined}
    >
      <div className="teaser-view__media" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => ((press.current = null), setHeld(false))} data-testid="teaser-media">
        {photo ? (
          // A photo: whole, never cropped (the bands around it are the screen's own dark).
          <img key={teaser.id} className="teaser-view__video teaser-view__video--photo" src={posterUrl} crossOrigin={mediaCrossOrigin(posterUrl)} alt={TEASER_VIEW_COPY.photo(who)} draggable={false} onLoad={() => pictureCame(true)} onError={() => pictureCame(false)} data-testid="teaser-photo" />
        ) : still ? (
          <img key={teaser.id} className="teaser-view__video" src={posterUrl} crossOrigin={mediaCrossOrigin(posterUrl)} alt="" draggable={false} onLoad={() => pictureCame(true)} onError={() => pictureCame(false)} data-testid="teaser-poster" />
        ) : (
          <video
            key={teaser.id}
            ref={video}
            className="teaser-view__video"
            src={videoUrl}
            poster={posterUrl}
            crossOrigin={mediaCrossOrigin(videoUrl)}
            playsInline
            preload="auto"
            aria-label={game ? t`${who}: ${game.title}` : TEASER_VIEW_COPY.story(who)}
            data-testid="teaser-video"
            onEnded={next}
            onError={() => setStillFailed(teaser.id)}
          />
        )}
        {lost === teaser.id ? (
          <p className="teaser-view__lost" role="status" data-testid="teaser-lost">
            {TEASER_VIEW_COPY.lost}
          </p>
        ) : null}
        <span className="teaser-view__sticker">
          <TeaserStickerArt sticker={teaser.sticker} best={teaser.best} />
        </span>
      </div>

      <div className="teaser-view__top">
        <ol className="teaser-view__bars" aria-label={TEASER_VIEW_COPY.segment(at.t + 1, creator.stories.length)}>
          {creator.stories.map((row, i) => (
            <li key={row.id} className="teaser-view__bar" data-done={i < at.t ? 'true' : undefined}>
              {i === at.t ? <span ref={fill} className="teaser-view__fill" /> : null}
            </li>
          ))}
        </ol>
        <div className="teaser-view__who">
          <Face id={person.avatar} photo={person.photo} adult={person.adult} size="sm" className="teaser-view__face" />
          <p className="teaser-view__line" id={labelId}>
            <span className="teaser-view__handle">{who}</span>
            {creator.rising ? (
              <span className="teaser-view__rising">{TEASER_VIEW_COPY.rising}</span>
            ) : creator.suggested ? (
              <span className="teaser-view__rising teaser-view__rising--suggested" data-testid="teaser-suggested">
                {TEASER_VIEW_COPY.suggested}
              </span>
            ) : null}
            <span className="teaser-view__age">{TEASER_VIEW_COPY.age(now() - Date.parse(teaser.at))}</span>
          </p>
          {still ? null : (
            <button type="button" className="teaser-view__icon" aria-pressed={sound.audible()} aria-label={TEASER_VIEW_COPY.sound} onClick={() => sound.toggle()} data-preview-sound="" data-testid="teaser-sound">
              {sound.audible() ? <SoundIcon width={22} height={22} /> : <MutedIcon width={22} height={22} />}
            </button>
          )}
          <button ref={closeButton} type="button" className="teaser-view__icon" aria-label={TEASER_VIEW_COPY.close} onClick={() => close.current()} data-testid="teaser-close">
            <CloseIcon width={24} height={24} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      <div className="teaser-view__foot">
        {/* The author's words: text, as typed (React writes it as a text node; nothing in it is ever markup). */}
        {teaser.caption ? (
          <p className="story-caption teaser-view__caption" data-testid="teaser-caption">
            {teaser.caption}
          </p>
        ) : null}
        {game ? (
          <>
            <p className="teaser-view__swipe" aria-hidden="true">
              <ChevronIcon width={22} height={22} strokeWidth={2.4} className="teaser-view__up" />
              {TEASER_VIEW_COPY.swipe}
            </p>
            <button type="button" className="btn btn--primary teaser-view__play" onClick={() => onPlay(game.id, game.title)} data-testid="teaser-play">
              <PlayIcon width={20} height={20} />
              <span className="teaser-view__play-words">{TEASER_VIEW_COPY.play(game.title)}</span>
            </button>
          </>
        ) : null}
        <div className="teaser-view__actions">
          {own ? (
            onMake ? (
              <button type="button" className="btn btn--ghost teaser-view__follow" onClick={onMake} data-testid="teaser-new">
                <PlusIcon width={18} height={18} strokeWidth={2.6} />
                {TEASER_VIEW_COPY.newTeaser}
              </button>
            ) : (
              <span className="teaser-view__follow" />
            )
          ) : creatorActions ? (
            // The house's stories too (2026-12-11: the house is an account that posts; a follow is by handle, as on its page).
            <FollowPill handle={person.handle} actions={creatorActions} className="teaser-view__follow" />
          ) : (
            <span className="teaser-view__follow" />
          )}
          {/* Like and Share are the GAME's (the feed's like, the game's link): only with a tagged game. */}
          {game ? (
            <>
              <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-pressed={liked} aria-label={TEASER_VIEW_COPY.like} onClick={like} data-testid="teaser-like">
                <HeartIcon width={24} height={24} fill={liked ? 'currentColor' : 'none'} />
              </button>
              <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-label={TEASER_VIEW_COPY.share} onClick={share} data-testid="teaser-share-game">
                <PlaneIcon width={23} height={23} />
              </button>
            </>
          ) : null}
          <div className="teaser-view__more">
            <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-label={TEASER_VIEW_COPY.more} aria-haspopup="menu" aria-expanded={menu !== 'closed'} disabled={removing} onClick={() => setMenu((was) => (was === 'closed' ? 'open' : 'closed'))} data-testid="teaser-more">
              <MoreIcon width={22} height={22} />
            </button>
            {menu === 'open' ? (
              <div className="teaser-view__menu" role="menu">
                {own && onDelete ? (
                  <button type="button" role="menuitem" className="teaser-view__menu-item" onClick={() => setMenu('ask')} data-testid="teaser-delete">
                    <BinIcon width={18} height={18} />
                    {TEASER_VIEW_COPY.remove}
                  </button>
                ) : null}
                {!own && onReport ? (
                  <button type="button" role="menuitem" className="teaser-view__menu-item" onClick={() => onReport(teaser, creator)} data-testid="teaser-report">
                    <FlagIcon width={18} height={18} />
                    {TEASER_VIEW_COPY.report}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {menu === 'ask' ? (
          <div className="teaser-view__ask" role="alertdialog" aria-label={TEASER_VIEW_COPY.removeAsk} data-testid="teaser-delete-ask">
            <p className="teaser-view__ask-line">{TEASER_VIEW_COPY.removeAsk}</p>
            <div className="moment__row">
              <button type="button" className="btn btn--ghost" disabled={removing} onClick={() => void remove()} data-testid="teaser-delete-yes">
                {removing ? TEASER_VIEW_COPY.removing : TEASER_VIEW_COPY.removeYes}
              </button>
              <button type="button" className="btn btn--ghost" disabled={removing} onClick={() => setMenu('closed')}>
                {TEASER_VIEW_COPY.removeNo}
              </button>
            </div>
          </div>
        ) : null}
        <p className="teaser-view__note" aria-live="polite" data-testid="teaser-note">
          {noteText ? <span className="card__note">{noteText}</span> : null}
        </p>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? viewer : createPortal(viewer, document.body);
}
