import { t } from '@sap/shared/i18n';
import { useContext, useEffect, useRef, useState, type MouseEvent } from 'react';
import { MutedIcon, PlayIcon, SoundIcon } from '../feed/icons';
import { systemReducesMotion } from '../settings/motion';
import { appSettings } from '../settings/prefs';
import { SettingsContext, useSettings } from '../settings/useSettings';
import { mediaCrossOrigin } from './media';
import { playPreview, usePreviewSound, useVideoSound } from './previewSound';

/**
 * Part 5b (2026-12-09): a creator's preview video in a box: the GameCard's media area before Tap to play, and Home's posts
 * (part 4a) the same way. The poster from the first paint; over it the video, looping and inline, that plays only while
 * `active` and pauses and rewinds when not. 2026-12-22 (the owner: "sound are on by default"): with its sound, from the
 * start, unless the Sound setting is off or the player tapped a sound button (`previewSound.ts`: one choice for every
 * preview, kept for the visit). With Save data on, or less motion asked for (the system's or the app's), the poster
 * and a "Play preview" pill until the player taps it (`still`; the video is not even asked for until then). A video that
 * cannot load or play says so once (`onFail`: `load` or `refused`) and the box keeps its poster.
 *
 * The box fills its positioned parent (`inset: 0`). Its two controls are real buttons above anything else in the parent
 * (`styles/preview-media.css`): a click on them never reaches a tap layer beside them. Where they sit is the parent's to
 * say through `--preview-media-top`, `--preview-media-right` (the defaults: the top right corner, inside the safe area).
 */
export type PreviewFailure = 'load' | 'refused';

export interface PreviewMediaProps {
  /** The video's URL (a key made one with `mediaKeyUrl`): H.264 and AAC in MP4. */
  video: string;
  /** The poster's URL: shown first, under the video, and alone while the video waits or after it failed. */
  poster?: string;
  /** Plays only while true; paused and rewound to its start when false (the controls go too). */
  active: boolean;
  /** What the preview is of (the game's title), for the controls' names. */
  title: string;
  /**
   * The poster and "Play preview" until the player taps it. Without it: the app's Save data setting, or less motion
   * (the system's `prefers-reduced-motion` or the app's Reduce motion).
   */
  still?: boolean;
  /** The controls out of sight and the sound off (the parent's game is starting over it, its chrome is hidden). */
  quiet?: boolean;
  /** The sound off for now, the controls still there (a sheet lies over the parent). */
  silent?: boolean;
  /** The video could not load or decode (`load`), or the browser declined to play it (`refused`). Said once. */
  onFail?: (reason: PreviewFailure) => void;
  /** The player tapped "Play preview". */
  onAsk?: () => void;
  /** `eager` for a box on screen now (the feed's card), `lazy` (the default) for a list. */
  posterLoading?: 'eager' | 'lazy';
  className?: string;
}

/** The controls' words. */
export const PLAY_PREVIEW = t('Play preview');
export const playPreviewLabel = (title: string): string => t`Play the preview of ${title}`;
export const previewSoundLabel = (title: string): string => t`Sound for the preview of ${title}`;

/** Part 5b: whether previews wait for a tap here (Save data, or less motion asked for): Home's posts and the cards read it. */
export function usePreviewStill(): boolean {
  const provided = useContext(SettingsContext);
  const { saveData, reduceMotion } = useSettings(provided ?? appSettings());
  const [system, setSystem] = useState(() => systemReducesMotion());
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystem(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return saveData || reduceMotion || system;
}

/** The round sound button on a preview: every preview's sound, off or on. */
export function PreviewSoundButton({ title }: { title: string }) {
  const sound = usePreviewSound();
  const on = sound.audible();
  return (
    <button
      type="button"
      className="preview-media__sound"
      aria-label={previewSoundLabel(title)}
      aria-pressed={on}
      data-preview-sound=""
      data-testid="preview-sound"
      onClick={(event) => {
        event.stopPropagation();
        sound.toggle();
      }}
    >
      {on ? <SoundIcon width={20} height={20} /> : <MutedIcon width={20} height={20} />}
    </button>
  );
}

export function PreviewMedia({ video, poster, active, title, still: stillProp, quiet = false, silent = false, onFail, onAsk, posterLoading = 'lazy', className }: PreviewMediaProps) {
  const settingsStill = usePreviewStill();
  const still = stillProp ?? settingsStill;
  const element = useRef<HTMLVideoElement>(null);
  const [asked, setAsked] = useState(false);
  const sound = usePreviewSound();
  const [failed, setFailed] = useState<PreviewFailure | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  // The `active` the box last saw (React's previous-props pattern): leaving forgets the tap.
  const [seenActive, setSeenActive] = useState(active);
  if (active !== seenActive) {
    setSeenActive(active);
    if (!active) setAsked(false);
  }
  const latestFail = useRef(onFail);
  latestFail.current = onFail;

  const waiting = still && !asked;
  const mounted = !waiting && failed === null;
  const playing = mounted && active;
  const may = playing && !quiet && !silent;
  const posterUrl = posterFailed ? undefined : poster;

  // The first failure stands, and is said once.
  const failedOnce = useRef(false);
  const fail = (reason: PreviewFailure) => {
    if (failedOnce.current) return;
    failedOnce.current = true;
    setFailed(reason);
    latestFail.current?.(reason);
  };

  // Plays while active; else paused, and back at its start once the box is not active.
  useEffect(() => {
    const el = element.current;
    if (!el) return;
    if (playing) {
      playPreview(el, sound, may).catch((reason: unknown) => {
        // A pause that interrupted the play is not a failure; a refusal of the muted video too (a low-power mode) keeps the poster.
        const name = (reason as { name?: unknown } | null)?.name;
        if (name === 'AbortError') return;
        fail(name === 'NotAllowedError' ? 'refused' : 'load');
      });
      return;
    }
    el.pause();
    if (!active) {
      try {
        el.currentTime = 0;
      } catch {
        // Nothing loaded yet: nothing to rewind.
      }
    }
    // `fail` only sets state; the sound's own changes reach the playing video through `useVideoSound`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, active, mounted]);

  useVideoSound(element, sound, may, mounted);

  const stop = (event: MouseEvent) => event.stopPropagation();
  const ask = (event: MouseEvent) => {
    stop(event);
    setAsked(true);
    onAsk?.();
  };

  const classes = ['preview-media'];
  if (className) classes.push(className);
  const state = failed ? 'failed' : waiting ? 'waiting' : playing ? 'playing' : 'paused';

  return (
    <div className={classes.join(' ')} data-testid="preview-media" data-state={state}>
      {posterUrl ? (
        <img className="preview-media__poster" src={posterUrl} crossOrigin={mediaCrossOrigin(posterUrl)} alt="" aria-hidden="true" decoding="async" loading={posterLoading} draggable={false} onError={() => setPosterFailed(true)} />
      ) : null}
      {mounted ? (
        // Looping, inline and metadata-only until it plays: a moving picture, never a player. Its sound is `useVideoSound`'s.
        <video
          ref={element}
          className="preview-media__video"
          src={video}
          poster={posterUrl}
          crossOrigin={mediaCrossOrigin(video)}
          loop
          playsInline
          preload="metadata"
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden="true"
          tabIndex={-1}
          data-testid="preview-video"
          onError={() => fail('load')}
        />
      ) : null}
      {active && !quiet && failed === null ? (
        <div className="preview-media__controls">
          {waiting ? (
            <button type="button" className="preview-media__ask" aria-label={playPreviewLabel(title)} data-testid="preview-play" onClick={ask}>
              <PlayIcon width={16} height={16} />
              <span>{PLAY_PREVIEW}</span>
            </button>
          ) : (
            <PreviewSoundButton title={title} />
          )}
        </div>
      ) : null}
    </div>
  );
}
