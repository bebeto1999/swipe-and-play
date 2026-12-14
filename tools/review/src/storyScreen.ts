/**
 * Stories (docs/stories.md, 2026-12-11): the checks every VIDEO FRAME and every STORY PHOTO goes through, shared by the
 * teasers' worker (teaser.ts: a story's video or photo), the moments' (moment.ts) and the game previews' (preview.ts).
 * Game sprites and profile photos are not here: they keep `ScreenPhoto` (review.ts, services.ts `workersAiScreen`) and
 * the photo check's own numbers, exactly as strict as before.
 *
 * What changed, and why (the review container's log of 2026-12-11: a Beat Cube teaser refused on `frame-002.webp`, an
 * Arrow Hero moment on `frame-001.webp`, a silent sound track refused for `words: handle`):
 * - the frames are asked with a story's own context (`@sap/api/src/screen` `STORY_QUESTIONS`: cartoon game action is not
 *   violence) and refused only on stronger evidence (`storyFlag`: 0.5 on one frame, or the same category at 0.25 on two
 *   frames; under 16 any real person at 0.25, as before; several real people are allowed from 16); a PHOTO story's one
 *   picture keeps the profile photo's 0.25 (`alone`: there is no second frame, and it is a real photo more often);
 * - an answer of the model that cannot be read is not a refusal: a `TemporaryError`, so the job waits and is tried again
 *   (10 minutes, 1 hour, then 00:05 UTC), and the log says so;
 * - what was SAID is no longer refused for an "@name" or a link Whisper heard (`screenTranscript`);
 * - a refusal names its rule, its frame, where in the video and the number: in the log
 *   (`refused (picture: frame-002.webp violence 0.62)`) and on the row (`finish_teaser` / `finish_moment` `p_detail`).
 */
import { storyFlag, storyFlagText, type StoryFlag, type StoryFrame, type StoryScores } from '@sap/api/src/screen';
import { screenTranscript } from '@sap/api/src/commentFilter';

/** One story picture through the model: its numbers. Throws a TemporaryError when the answer cannot be read. */
export type ScreenStory = (picture: { file: string; mime: string; bytes: Uint8Array }) => Promise<StoryScores>;

/** A picture to screen: its file name (for the log), where it is in the video (null: a photo), whether it counts as a frame of its own. */
export interface StoryPicture {
  file: string;
  bytes: Uint8Array;
  atMs: number | null;
  /** False for a video's poster (a moment the frames already cover): never "another frame" of the repeat rule. */
  repeats?: boolean;
  /** True for a photo story's one picture: judged as strictly as a profile photo (`STORY_PHOTO_AT`). */
  alone?: boolean;
  mime?: string;
}

/** Which rule refused, where and how surely, as the row keeps it (`finish_*`'s `p_detail`). */
export interface RefusalDetail {
  rule: string;
  atMs: number | null;
  score: number | null;
}

/** A refusal of the pictures or the words: the note the log prints, and the detail the row keeps. */
export interface StoryRefusal {
  note: string;
  detail: RefusalDetail;
}

/**
 * Screens a video's poster and frames (or a photo story's one picture) by the story rules. Stops at the first picture that
 * settles it (no more calls than needed). Null: nothing to refuse. `seen`: every picture's numbers, for a caller that
 * prints them (the diagnostic).
 */
export async function screenStoryPictures(screen: ScreenStory, pictures: readonly StoryPicture[], adult: boolean, seen?: (frame: StoryFrame) => void): Promise<StoryRefusal | null> {
  const frames: StoryFrame[] = [];
  for (const picture of pictures) {
    const scores = await screen({ file: picture.file, mime: picture.mime ?? 'image/webp', bytes: picture.bytes });
    const frame: StoryFrame = { file: picture.file, atMs: picture.atMs, scores, ...(picture.repeats === false ? { repeats: false } : {}), ...(picture.alone ? { alone: true } : {}) };
    frames.push(frame);
    seen?.(frame);
    const flag = storyFlag(frames, adult);
    if (flag) return refusalOf(flag);
  }
  return null;
}

/** A flag as a refusal: `frame-002.webp violence 0.62`, and the row's detail (the number to two decimals). */
export function refusalOf(flag: StoryFlag): StoryRefusal {
  return { note: storyFlagText(flag), detail: { rule: flag.rule, atMs: flag.atMs === null ? null : Math.max(0, Math.round(flag.atMs)), score: Math.round(flag.score * 100) / 100 } };
}

/** What was said, through the transcript's word check: null when nothing refuses it (an "@name" or a link no longer does). */
export function transcriptRefusal(said: string): StoryRefusal | null {
  const flags = screenTranscript(said).flags;
  return flags.length ? { note: flags.join(', '), detail: { rule: flags.join(', '), atMs: null, score: null } } : null;
}

/** The detail as `finish_teaser` and `finish_moment` take it (`p_detail`), or null. */
export const detailBody = (detail: RefusalDetail | null | undefined): { rule: string; at_ms: number | null; score: number | null } | null =>
  detail ? { rule: detail.rule, at_ms: detail.atMs, score: detail.score } : null;
