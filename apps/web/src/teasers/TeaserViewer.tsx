import { useCallback, useContext, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { flag, HOUSE_NAME } from '@sap/shared';
import type { TeaserCreator, TeaserRow } from '@sap/shared/teasers';
import type { Tracker } from '../events/track';
import { BinIcon, ChevronIcon, CloseIcon, FlagIcon, HeartIcon, MoreIcon, MutedIcon, PlaneIcon, PlayIcon, PlusIcon, SoundIcon } from '../feed/icons';
import { Face } from '../identity/Face';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { appSettings } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';
import { FollowPill, type CreatorActions } from '../social/CreatorLine';
import type { ReactionsStore } from '../social/reactions';
import { useReactions } from '../social/useReactions';
import { browserShareEnv, shareEventData, shareGame, shareNoteFor, type ShareEnv, type ShareNote } from '../social/share';
import { TeaserStickerArt } from './TeaserStickerArt';
import { firstUnseen, type TeaserSeenStore } from './teaserState';

/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": the viewer (the board `StoryView.dc.html`), full screen over the app.
 *
 * - One segment per teaser of the creator in the progress bars; a tap on the right two thirds moves on, on the left third
 *   back, across teasers and then creators (the circles row's order); a press holds it; swipe up plays the game; swipe
 *   down, Escape or Close shut it. Each teaser shown is marked seen on this device (the circle's ring goes quiet).
 * - The creator's line: the face (a photo for 16 and over only, else the drawn avatar), the handle, Rising when rising
 *   (Part 3: Suggested when suggested to a new player), the age ("3 h").
 * - The sticker drawn over the video ("Beat my 1,535" with the creator's live best).
 * - Play <game> (and swipe up) opens the game in the Feed; Follow; Like (likes the GAME, the feed's like); Share (the
 *   game's link); ··· with Report (the app's report sheet, `teaser:<id>`), or Delete for the creator's own.
 * - It plays muted until the sound is tapped, like posts; on Save data it shows the poster for a few seconds instead.
 */
export const TEASER_VIEW_COPY = {
  label: (who: string) => `${who}’s teasers`,
  close: 'Close',
  rising: 'Rising',
  suggested: 'Suggested',
  swipe: 'Swipe up to play',
  play: (title: string) => `Play ${title}`,
  like: 'Like the game',
  share: 'Share the game',
  more: 'More',
  report: 'Report',
  remove: 'Delete',
  removeAsk: 'Delete this teaser? It goes for everyone, now.',
  removeYes: 'Delete',
  removeNo: 'Keep',
  removeFailed: 'It could not be deleted right now. Try again.',
  newTeaser: 'New teaser',
  sound: 'Sound',
  segment: (n: number, of: number) => `Teaser ${n} of ${of}`,
  age: (ms: number) => {
    const minutes = Math.max(0, Math.floor(ms / 60_000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return `${minutes} m`;
    return `${Math.min(24, Math.floor(minutes / 60))} h`;
  },
} as const;

/** A still (Save data, or a video that does not play) shows this long. */
export const TEASER_STILL_MS = 5000;
/** A press longer than this holds the teaser instead of moving on. */
const HOLD_MS = 250;
/** A swipe this far (px) up plays the game, down closes. */
const SWIPE_PX = 60;

export interface TeaserViewerProps {
  creators: TeaserCreator[];
  start: number;
  seen: TeaserSeenStore | null;
  reactions: ReactionsStore;
  events?: Tracker;
  creatorActions: CreatorActions | null;
  onClose: () => void;
  /** Play <game> and swipe up: the game in the Feed (the viewer closes). */
  onPlay: (game: string, title: string) => void;
  /** Report on another creator's teaser (the viewer closes; the app's sheet opens). */
  onReport?: (teaser: TeaserRow, creator: TeaserCreator) => void;
  /** Delete on the creator's own teaser: true once it is gone. */
  onDelete?: (teaser: TeaserRow) => Promise<boolean>;
  /** The creator's own teasers: New teaser in Follow's place. */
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
  const [muted, setMuted] = useState(true);
  const [held, setHeld] = useState(false);
  const [menu, setMenu] = useState<'closed' | 'open' | 'ask'>('closed');
  const [note, setNote] = useState<ShareNote | string | null>(null);
  const [stillFailed, setStillFailed] = useState<string | null>(null);
  useReactions(reactions);
  const provided = useContext(SettingsContext);
  const { saveData } = useSettings(provided ?? appSettings());
  const video = useRef<HTMLVideoElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const shownAt = useRef(0);
  const holdStart = useRef<number | null>(null);
  const heldFor = useRef(0);
  const sharing = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;

  const creator = creators[at.c];
  const teaser = creator?.teasers[at.t];
  const still = saveData || stillFailed === teaser?.id;
  const paused = held || menu !== 'closed';

  const atRef = useRef(at);
  atRef.current = at;
  const listRef = useRef(creators);
  listRef.current = creators;
  const next = useCallback(() => {
    setMenu('closed');
    const was = atRef.current;
    const list = listRef.current;
    const here = list[was.c];
    if (here && was.t + 1 < here.teasers.length) return setAt({ c: was.c, t: was.t + 1 });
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
    if (before) return setAt({ c: was.c - 1, t: before.teasers.length - 1 });
    // The first teaser of the first creator: from its start again.
    if (video.current) video.current.currentTime = 0;
    shownAt.current = performance.now();
    heldFor.current = 0;
  }, []);

  // Nothing left to show (the last one deleted): closed.
  useEffect(() => {
    if (!creator || !teaser) close.current();
  }, [creator, teaser]);

  // Seen on this device once shown.
  useEffect(() => {
    if (teaser) seen?.mark(teaser.id);
    shownAt.current = performance.now();
    heldFor.current = 0;
  }, [teaser, seen]);

  // The progress: the video's own time, or the still's clock; at the end, the next one.
  useEffect(() => {
    if (!teaser) return;
    let frame = 0;
    const tick = () => {
      let progress = 0;
      const media = video.current;
      if (!still && media && Number.isFinite(media.duration) && media.duration > 0) progress = media.currentTime / media.duration;
      else if (still) {
        const pausedFor = holdStart.current !== null ? performance.now() - holdStart.current : 0;
        progress = (performance.now() - shownAt.current - heldFor.current - pausedFor) / TEASER_STILL_MS;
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
  }, [teaser, still, next]);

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
        void media.play()?.catch(() => undefined);
      } catch {
        // jsdom
      }
    }
  }, [paused, still, teaser]);

  // The keys: arrows move, Escape shuts the menu, then the viewer; nothing reaches the app under it.
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (menu !== 'closed') setMenu('closed');
        else close.current();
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
  const liked = reactions.has('like', teaser.game);
  const videoUrl = mediaKeyUrl(teaser.video);
  const posterUrl = mediaKeyUrl(teaser.poster);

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
    if (dy < -SWIPE_PX && Math.abs(dy) > Math.abs(dx)) return onPlay(teaser.game, teaser.title);
    if (dy > SWIPE_PX && Math.abs(dy) > Math.abs(dx)) return close.current();
    if (performance.now() - was.at > HOLD_MS || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) back();
    else next();
  };

  const like = () => {
    const change = reactions.toggle('like', teaser.game);
    events?.track('like', { undo: flag(!change.on) }, { game: teaser.game });
  };
  const share = () => {
    if (sharing.current) return;
    sharing.current = true;
    setNote(null);
    void shareGame({ id: teaser.game, title: teaser.title }, shareEnv ?? browserShareEnv())
      .then(({ outcome, url }) => {
        const data = shareEventData(outcome);
        if (data) events?.track('share', data, { game: teaser.game });
        setNote(shareNoteFor(outcome, url));
      })
      .finally(() => {
        sharing.current = false;
      });
  };
  const remove = async () => {
    if (!onDelete) return;
    const gone = await onDelete(teaser).catch(() => false);
    if (!gone) {
      setNote(TEASER_VIEW_COPY.removeFailed);
      setMenu('closed');
      return;
    }
    setMenu('closed');
    const was = atRef.current;
    const updated = listRef.current.map((c, i) => (i === was.c ? { ...c, teasers: c.teasers.filter((row) => row.id !== teaser.id) } : c));
    const left = updated[was.c]?.teasers.length ?? 0;
    const kept = updated.filter((c) => c.teasers.length > 0);
    if (kept.length === 0) return close.current();
    setCreators(kept);
    setAt(left > 0 ? { c: was.c, t: Math.min(was.t, left - 1) } : { c: Math.min(was.c, kept.length - 1), t: 0 });
  };
  const noteText = typeof note === 'string' ? note : note?.text;

  const viewer = (
    <div className="teaser-view" role="dialog" aria-modal="true" aria-labelledby={labelId} data-testid="teaser-viewer" data-teaser={teaser.id} data-creator={person.handle} data-still={still ? 'true' : undefined} data-paused={paused ? 'true' : undefined}>
      <div className="teaser-view__media" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => ((press.current = null), setHeld(false))} data-testid="teaser-media">
        {still ? (
          <img className="teaser-view__video" src={posterUrl} crossOrigin={mediaCrossOrigin(posterUrl)} alt="" draggable={false} data-testid="teaser-poster" />
        ) : (
          <video
            key={teaser.id}
            ref={video}
            className="teaser-view__video"
            src={videoUrl}
            poster={posterUrl}
            crossOrigin={mediaCrossOrigin(videoUrl)}
            muted={muted}
            playsInline
            autoPlay
            preload="auto"
            aria-label={`${who}: ${teaser.title}`}
            data-testid="teaser-video"
            onEnded={next}
            onError={() => setStillFailed(teaser.id)}
          />
        )}
        <span className="teaser-view__sticker">
          <TeaserStickerArt sticker={teaser.sticker} best={teaser.best} />
        </span>
      </div>

      <div className="teaser-view__top">
        <ol className="teaser-view__bars" aria-label={TEASER_VIEW_COPY.segment(at.t + 1, creator.teasers.length)}>
          {creator.teasers.map((row, i) => (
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
            <button type="button" className="teaser-view__icon" aria-pressed={!muted} aria-label={TEASER_VIEW_COPY.sound} onClick={() => setMuted((was) => !was)} data-testid="teaser-sound">
              {muted ? <MutedIcon width={22} height={22} /> : <SoundIcon width={22} height={22} />}
            </button>
          )}
          <button ref={closeButton} type="button" className="teaser-view__icon" aria-label={TEASER_VIEW_COPY.close} onClick={() => close.current()} data-testid="teaser-close">
            <CloseIcon width={24} height={24} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      <div className="teaser-view__foot">
        <p className="teaser-view__swipe" aria-hidden="true">
          <ChevronIcon width={22} height={22} strokeWidth={2.4} className="teaser-view__up" />
          {TEASER_VIEW_COPY.swipe}
        </p>
        <button type="button" className="btn btn--primary teaser-view__play" onClick={() => onPlay(teaser.game, teaser.title)} data-testid="teaser-play">
          <PlayIcon width={20} height={20} />
          <span className="teaser-view__play-words">{TEASER_VIEW_COPY.play(teaser.title)}</span>
        </button>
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
          ) : creatorActions && !person.house ? (
            <FollowPill handle={person.handle} actions={creatorActions} className="teaser-view__follow" />
          ) : (
            <span className="teaser-view__follow" />
          )}
          <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-pressed={liked} aria-label={TEASER_VIEW_COPY.like} onClick={like} data-testid="teaser-like">
            <HeartIcon width={24} height={24} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-label={TEASER_VIEW_COPY.share} onClick={share} data-testid="teaser-share-game">
            <PlaneIcon width={23} height={23} />
          </button>
          <div className="teaser-view__more">
            <button type="button" className="teaser-view__icon teaser-view__icon--round" aria-label={TEASER_VIEW_COPY.more} aria-haspopup="menu" aria-expanded={menu !== 'closed'} onClick={() => setMenu((was) => (was === 'closed' ? 'open' : 'closed'))} data-testid="teaser-more">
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
              <button type="button" className="btn btn--ghost" onClick={() => void remove()} data-testid="teaser-delete-yes">
                {TEASER_VIEW_COPY.removeYes}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setMenu('closed')}>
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
