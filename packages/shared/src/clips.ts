/**
 * Preview clips (step 22, `glo8hkq` "Auto-generated gameplay preview clips"). Plain TS: the web
 * bundle reads it (the card's `<source>` order and types); the clip manifest's zod schema lives in
 * `@sap/templates` `clips.ts`, the recorder in `tools/catalog-form` (`npm run catalog:clips`).
 *
 * Every catalog game has one short muted clip recorded from real play (the game's own preview run,
 * driven over the bridge exactly as the feed drives it), encoded twice: H.264 in MP4 (what iOS
 * Safari and every phone decode in hardware) and VP9 in WebM (Chromium builds without proprietary
 * codecs). The card offers them as `<source>` elements in `CLIP_FORMATS` order, so a browser that
 * can play the MP4 takes it and the rest fall through to the WebM.
 */
export interface ClipFormat {
  /** The file extension (lower case), also the format's id. */
  ext: 'mp4' | 'webm';
  /** The container's MIME type. */
  mime: string;
  /** The RFC 6381 codecs string the recorder encodes to (`canPlayType` decides on it, not on the container alone). */
  codecs: string;
}

/**
 * The encodings, in the order the card offers them: MP4 first (H.264 Main, level 3.1: 480×854 at
 * 25 fps sits exactly on level 3.0's ceiling, so the recorder asks for 3.1), WebM second (VP9).
 */
export const CLIP_FORMATS: ReadonlyArray<ClipFormat> = [
  { ext: 'mp4', mime: 'video/mp4', codecs: 'avc1.4D401F' },
  { ext: 'webm', mime: 'video/webm', codecs: 'vp9' },
];

/** The clip's picture: portrait 9:16 at "480p" (the card is a phone-shaped column). */
export const CLIP_SIZE = { width: 480, height: 854 } as const;
/** The clip's frame rate: one frame every 40 ms of game time. */
export const CLIP_FPS = 25;
/** The size budget of one clip file (each encoding): the board's one small file per game behind the CDN. */
export const CLIP_BUDGET_BYTES = 600 * 1024;
/** Where a clip comes from: recorded from the game's own run, never edited, sped up or composited. */
export const CLIP_FROM = 'real-play';

/** The lower-case extension of a URL's path (`a/clip.MP4?v=2` → `mp4`), or null. */
function extensionOf(url: string): string | null {
  const path = url.split(/[?#]/, 1)[0] ?? '';
  const dot = path.lastIndexOf('.');
  if (dot < 0 || dot < path.lastIndexOf('/')) return null;
  return path.slice(dot + 1).toLowerCase() || null;
}

/** The format of a clip URL, by its extension; null for anything else. */
export function clipFormatOf(url: string): ClipFormat | null {
  const ext = extensionOf(url);
  return CLIP_FORMATS.find((format) => format.ext === ext) ?? null;
}

/** The full `type` of a clip file (`video/mp4; codecs="avc1.4D401F"`), what a `<source type>` and the manifest carry. */
export function clipType(format: ClipFormat): string {
  return `${format.mime}; codecs="${format.codecs}"`;
}

export interface ClipSource {
  src: string;
  type: string;
}

/**
 * The `<source>` list for a clip's URLs, in `CLIP_FORMATS` order (MP4 first), one per format, with
 * their full types; URLs of no known format are dropped. With `canPlay` (the video element's
 * `canPlayType`), a format the browser says it cannot play is dropped too, unless that would leave
 * nothing (then the list stays whole and the browser decides).
 */
export function clipSources(urls: ReadonlyArray<string>, canPlay?: (type: string) => string): ClipSource[] {
  const sources: ClipSource[] = [];
  for (const format of CLIP_FORMATS) {
    const src = urls.find((url) => clipFormatOf(url) === format);
    if (src) sources.push({ src, type: clipType(format) });
  }
  if (!canPlay) return sources;
  const playable = sources.filter((source) => canPlay(source.type) !== '');
  return playable.length > 0 ? playable : sources;
}
