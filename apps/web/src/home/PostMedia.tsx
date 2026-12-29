import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { pictureUrls, previewUrl, type CatalogEntry } from '../catalog/catalog';
import { mediaCrossOrigin, mediaKeyUrl } from '../media/media';
import { PreviewSoundButton } from '../media/PreviewMedia';
import { previewSongOf, usePreviewSong } from '../media/previewSong';
import { playPreview, usePreviewSound, useVideoSound } from '../media/previewSound';

/**
 * A post's media (part 4a): never a live game (no frame on Home). In order of what the game has:
 * - part 5b's preview video (`previewVideo`, a Studio game's own short clip, with its `poster`), else the catalog's clip
 *   (`preview.clips` / `preview.clip`, the house games'): looping, played only while the post is the one most on
 *   screen (at least 60% of it, `ACTIVE_RATIO`), one at a time, never under reduced motion or a data saver. 2026-12-22: with
 *   its sound (a clip without `clipSound` has none: a song under it, `media/previewSong.ts`), and a sound button beside the media. A picture
 *   alone sounds only when its creator picked a song;
 * - else, and under the video until it plays, the game's picture (part 5b's `poster`, the catalog's still, then its poster);
 * - else a tidy title tile in the game's category colour (a Studio game with neither).
 * A picture or a video that fails moves on to the next; none left is the tile.
 */
export const ACTIVE_RATIO = 0.6;
/** From here a media counts as wholly on screen: between two of them, the one that came in last plays. */
export const WHOLE_RATIO = 0.97;

/** What the watch knows of one media: how much of it is on screen, and when that last grew (a count of the observer's calls). */
export interface SeenMedia {
  id: string;
  ratio: number;
  grew: number;
}

/**
 * The media that may play: at least `ACTIVE_RATIO` on screen and the most in view. When several are wholly on screen (a crown's
 * card over the game of the day, on a tall window), the last one to come in: the card just swiped to, not the other one.
 */
export function frontMedia(seen: Iterable<SeenMedia>): string | null {
  let best: SeenMedia | null = null;
  const shown = (media: SeenMedia) => (media.ratio >= WHOLE_RATIO ? 1 : media.ratio);
  for (const media of seen) {
    if (media.ratio < ACTIVE_RATIO) continue;
    if (!best || shown(media) > shown(best) || (shown(media) === shown(best) && media.grew > best.grew)) best = media;
  }
  return best?.id ?? null;
}

/** What a post can show, best first. */
export interface PostSources {
  videos: Array<{ src: string; type?: string }>;
  pictures: string[];
}

const typeOf = (src: string): string | undefined => (/\.webm(?:$|[?#])/i.test(src) ? 'video/webm' : /\.mp4(?:$|[?#])/i.test(src) ? 'video/mp4' : undefined);

export function postSourcesOf(entry: Pick<CatalogEntry, 'url' | 'preview' | 'previewVideo' | 'poster'>): PostSources {
  const videos: string[] = [];
  if (entry.previewVideo) videos.push(mediaKeyUrl(entry.previewVideo));
  else for (const clip of entry.preview?.clips?.length ? entry.preview.clips : entry.preview?.clip ? [entry.preview.clip] : []) {
    const url = previewUrl(entry, clip);
    if (url) videos.push(url);
  }
  const pictures = [...(entry.poster ? [mediaKeyUrl(entry.poster)] : []), ...pictureUrls(entry)];
  return {
    videos: videos.filter((src, i) => videos.indexOf(src) === i).map((src) => ({ src, ...(typeOf(src) ? { type: typeOf(src) } : {}) })),
    pictures: pictures.filter((src, i) => pictures.indexOf(src) === i),
  };
}

/** The title tile's tone: the category's colour (timing coral, runner cyan, physics green, quiz and story violet). */
export const tileTone = (category: string | undefined): string =>
  category === 'timing' ? 'coral' : category === 'runner' ? 'cyan' : category === 'physics' ? 'green' : 'violet';

/** Home's watch over its posts' media: which one is the most on screen (its video may play). */
export interface MediaWatch {
  observe(node: Element, id: string): () => void;
  active: string | null;
  /** Videos may play (no reduced motion, no data saver, nothing over the page). */
  motion: boolean;
}

export const MediaWatchContext = createContext<MediaWatch | null>(null);

/**
 * How long a post must stay the front one before its video is asked for (2026-12-28): a clip once started is downloaded
 * whole (`hosting/sw.ts`), so ten posts flung past cost ten clips of the player's data.
 */
export const SETTLE_MS = 250;

/** The watch: one IntersectionObserver over every post's media; `frontMedia` says which one plays, once the page rests on it. */
export function useMediaWatch(motion: boolean): MediaWatch {
  const [active, setActive] = useState<string | null>(null);
  const ratios = useRef(new Map<Element, SeenMedia>());
  const calls = useRef(0);
  const observer = useRef<IntersectionObserver | null>(null);
  const front = useRef<string | null>(null);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pick = useCallback(() => {
    const next = frontMedia(ratios.current.values());
    if (next === front.current) return;
    front.current = next;
    clearTimeout(settling.current);
    // The one that left stops at once.
    setActive(null);
    if (next !== null && observer.current) settling.current = setTimeout(() => setActive(next), SETTLE_MS);
  }, []);
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const watch = new IntersectionObserver(
      (entries) => {
        calls.current += 1;
        for (const entry of entries) {
          const known = ratios.current.get(entry.target);
          if (!known) continue;
          const ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
          if (ratio > known.ratio) known.grew = calls.current;
          known.ratio = ratio;
        }
        pick();
      },
      { threshold: [0, 0.25, 0.5, ACTIVE_RATIO, 0.75, 0.9, WHOLE_RATIO, 1] },
    );
    observer.current = watch;
    for (const node of ratios.current.keys()) watch.observe(node);
    return () => {
      watch.disconnect();
      observer.current = null;
      clearTimeout(settling.current);
      front.current = null;
    };
  }, [pick]);
  const observe = useCallback(
    (node: Element, id: string) => {
      ratios.current.set(node, { id, ratio: 0, grew: 0 });
      observer.current?.observe(node);
      return () => {
        ratios.current.delete(node);
        observer.current?.unobserve(node);
        pick();
      };
    },
    [pick],
  );
  return { observe, active, motion };
}

export interface PostMediaProps {
  entry: CatalogEntry;
  /** Its words for a screen reader: what a tap does ("Play <title>"). */
  label: string;
  /** A tap (a click): the post's own recogniser says single or double. */
  onTap: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Drawn over the media (the double tap's hearts, the title chip). */
  children?: ReactNode;
  /** Home B: another shape than a post's (the game of the day's card), its own test id. */
  className?: string;
  testId?: string;
  /** The media's name for the watch, when the same game shows twice on the page (the game of the day and its post). */
  watchId?: string;
}

export function PostMedia({ entry, label, onTap, children, className, testId = 'post-media', watchId }: PostMediaProps) {
  const watch = useContext(MediaWatchContext);
  const box = useRef<HTMLButtonElement>(null);
  const sources = postSourcesOf(entry);
  const [failedPictures, setFailedPictures] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const picture = sources.pictures[failedPictures];
  const watched = watchId ?? entry.id;
  const onScreen = !!watch && watch.motion && watch.active === watched;
  const playing = onScreen && sources.videos.length > 0 && !videoFailed;
  const video = useRef<HTMLVideoElement>(null);
  const sound = usePreviewSound();
  const ownSound = !!entry.previewVideo || entry.clipSound === true;
  const song = onScreen && (playing ? !ownSound : !!entry.song) ? previewSongOf(entry) : null;
  usePreviewSong(song, onScreen, sound);
  useVideoSound(video, sound, playing && ownSound, playing);
  useEffect(() => {
    if (playing && video.current) playPreview(video.current, sound, ownSound).catch(() => undefined);
    // Once as the video appears: the sound's own changes reach it through `useVideoSound`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    const node = box.current;
    if (!node || !watch) return;
    return watch.observe(node, watched);
    // The watch's observe is stable; a new game in this post re-registers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, watch?.observe]);

  return (
    <>
      <button ref={box} type="button" className={className ? `post__media ${className}` : 'post__media'} aria-label={label} data-testid={testId} data-playing={playing ? 'true' : undefined} data-tile={picture ? undefined : 'true'} onClick={onTap}>
        {picture ? (
          <img
            key={picture}
            className="post__picture"
            src={picture}
            crossOrigin={mediaCrossOrigin(picture)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailedPictures((n) => n + 1)}
          />
        ) : (
          <span className={`post__tile post__tile--${tileTone(entry.category)}`} data-testid="post-tile" aria-hidden="true">
            <span className="post__tile-title">{entry.title}</span>
          </span>
        )}
        {playing ? (
          <video
            ref={video}
            className="post__video"
            playsInline
            loop
            preload="metadata"
            crossOrigin={mediaCrossOrigin(sources.videos[0]?.src)}
            aria-hidden="true"
            tabIndex={-1}
            data-testid="post-video"
            onError={() => setVideoFailed(true)}
          >
            {sources.videos.map(({ src, type }) => (
              <source key={src} src={src} type={type} onError={() => (src === sources.videos.at(-1)?.src ? setVideoFailed(true) : undefined)} />
            ))}
          </video>
        ) : null}
        {children}
      </button>
      {playing || song ? (
        // Beside the media's button, never inside it: its tap is the sound's alone.
        <div className="preview-media__controls">
          <PreviewSoundButton title={entry.title} />
        </div>
      ) : null}
    </>
  );
}
