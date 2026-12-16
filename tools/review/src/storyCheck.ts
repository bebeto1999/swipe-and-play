/**
 * The diagnostic of the story checks (docs/review-server.md, "Trying the story check on a file"; docs/stories.md):
 *
 *   node review-worker.mjs --screen-story <a picture or a video> [--photo-check]
 *
 * It screens ONE local file as a story's pictures are screened and prints every question's number, frame by frame, then
 * what the story rules decide (16 and over, and under 16). Nothing is uploaded, no database is read or written, no queue
 * is touched: it needs only `CF_ACCOUNT_ID`, `CF_AI_TOKEN` and ffmpeg. It is how a refusal seen in the log is looked into
 * (and how the rules of 2026-12-11 were tried on real frames).
 *
 * - A picture (JPEG, PNG or WebP by its own bytes): re-encoded as a photo story is (WebP inside 720x1280, metadata left
 *   behind); a WebP already that small is sent as it is (a frame the worker made).
 * - A video (anything else ffmpeg decodes): one frame a second, inside 360x640, at most `STORY_CHECK_FRAMES` of them (a
 *   story is 15 s at most). Unlike the worker it never stops at the first flag: every frame's numbers are printed.
 * - `--photo-check`: each picture ALSO goes through the profile photo and sprite check (the one frames went through
 *   before 2026-12-11), and its verdict is printed beside the numbers. It doubles the calls.
 *
 * Each picture costs one Workers AI call (about 33 neurons of the 10,000 free a day).
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { STORY_CATEGORIES, STORY_FLAG_AT, STORY_PERSON_AT, STORY_PHOTO_AT, STORY_REPEAT_AT, STORY_REPEAT_FRAMES, storyFlag, storyFlagText, type StoryFrame, type StoryScores } from '@sap/api/src/screen';
import { TEASER_PHOTO_CHECK, teaserClockText, teaserPhotoFit, teaserPhotoInfo } from '@sap/shared/teasers';
import { photoArgs, probe, type Ffmpeg } from './previewMedia';
import type { ScreenPhoto } from './review';
import type { ScreenStory } from './storyScreen';

/** A video's frames screened by the diagnostic, at most (a story is 15 s; the worker adds the poster and 2 of the face). */
export const STORY_CHECK_FRAMES = 20;

export interface StoryCheckDeps {
  screen: ScreenStory;
  ffmpeg: Ffmpeg;
  print: (line: string) => void;
  /** `--photo-check`: the profile photo and sprite check, for its verdict beside the story's numbers. */
  photo?: ScreenPhoto;
}

/** `pass`: the story rules refuse nothing (16 and over); `refused`: they refuse; `unsure`: a picture could not be read or screened. */
export type StoryCheckVerdict = 'pass' | 'refused' | 'unsure';

const NUMBERS = [...STORY_CATEGORIES, 'person', 'several'] as const satisfies ReadonlyArray<keyof StoryScores>;
const two = (n: number) => n.toFixed(2);

/** One frame every second of a video, inside 360x640 (never stretched), as WebP: the worker's frames, for any video. */
export function storyCheckFramesArgs(video: string, pattern: string): string[] {
  return [
    '-hide_banner', '-nostdin', '-y', '-i', video,
    '-vf', 'fps=1:start_time=0:round=near,scale=360:640:force_original_aspect_ratio=decrease:force_divisible_by=2',
    '-frames:v', String(STORY_CHECK_FRAMES), '-an', '-c:v', 'libwebp', '-quality', '80', '-f', 'image2', pattern,
  ];
}

export async function storyCheck(file: string, deps: StoryCheckDeps): Promise<StoryCheckVerdict> {
  const { print } = deps;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(readFileSync(file));
  } catch (error) {
    print(`story check: ${file} cannot be read (${error instanceof Error ? error.message : String(error)})`);
    return 'unsure';
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'sap-story-check-'));
  try {
    // The pictures to screen: the file itself as a story photo, or a video's frames.
    const pictures: Array<{ file: string; bytes: Uint8Array; atMs: number | null }> = [];
    const info = teaserPhotoInfo(bytes);
    if (info) {
      // What the review job screens: a copy inside TEASER_PHOTO_CHECK (the stored picture may be bigger since 2026-12-15).
      const size = teaserPhotoFit(info.width, info.height, TEASER_PHOTO_CHECK);
      if (info.type === 'image/webp' && size.width === info.width && size.height === info.height) {
        pictures.push({ file: path.basename(file), bytes, atMs: null });
        print(`story check: ${file} (a WebP picture of ${info.width}x${info.height}, sent as it is)`);
      } else {
        const out = path.join(dir, 'photo.webp');
        await deps.ffmpeg(photoArgs(file, info.type, out, size));
        pictures.push({ file: 'photo.webp', bytes: new Uint8Array(readFileSync(out)), atMs: null });
        print(`story check: ${file} (a ${info.type === 'image/jpeg' ? 'JPEG' : info.type === 'image/png' ? 'PNG' : 'WebP'} picture of ${info.width}x${info.height}, screened as a story photo of ${size.width}x${size.height})`);
      }
    } else {
      let ms = 0;
      try {
        const read = await probe(deps.ffmpeg, file);
        if (!read.video) throw new Error('no video in it');
        ms = read.ms;
        await deps.ffmpeg(storyCheckFramesArgs(file, path.join(dir, 'frame-%03d.webp')));
      } catch (error) {
        print(`story check: ${file} is not a picture or a video this can read (${(error instanceof Error ? error.message : String(error)).split('\n').at(-1) ?? ''})`);
        return 'unsure';
      }
      const names = readdirSync(dir).filter((name) => /^frame-\d{3}\.webp$/.test(name)).sort();
      names.forEach((name, i) => pictures.push({ file: name, bytes: new Uint8Array(readFileSync(path.join(dir, name))), atMs: i * 1000 }));
      print(`story check: ${file} (a video of ${(ms / 1000).toFixed(1)} s; ${names.length} frame${names.length === 1 ? '' : 's'}, one a second, inside 360x640${ms > STORY_CHECK_FRAMES * 1000 ? `; only its first ${STORY_CHECK_FRAMES} s` : ''})`);
    }
    if (!pictures.length) {
      print('story check: no picture came out of it');
      return 'unsure';
    }

    // Every picture's numbers (never stopping at a flag, unlike the worker).
    const frames: StoryFrame[] = [];
    let unread = 0;
    const width = Math.max(...pictures.map((p) => p.file.length));
    for (const picture of pictures) {
      const where = `${picture.file.padEnd(width)}  ${picture.atMs === null ? '    ' : teaserClockText(picture.atMs)}`;
      let old = '';
      if (deps.photo) {
        try {
          const verdict = await deps.photo({ file: picture.file, sha256: '', mime: 'image/webp', bytes: picture.bytes, use: 'image' });
          old = `  | photo check: ${verdict.approved ? 'approved' : 'REFUSED'}${verdict.person ? ', a person' : ''}`;
        } catch (error) {
          old = `  | photo check: no answer (${error instanceof Error ? error.message : String(error)})`;
        }
      }
      try {
        const scores = await deps.screen({ file: picture.file, mime: 'image/webp', bytes: picture.bytes });
        // A picture is screened as a photo story is: alone, so at the photo's number.
        frames.push({ file: picture.file, atMs: picture.atMs, scores, ...(info ? { alone: true } : {}) });
        print(`${where}  ${NUMBERS.map((name) => `${name} ${two(scores[name])}`).join('  ')}${old}`);
      } catch (error) {
        unread += 1;
        print(`${where}  no answer: ${error instanceof Error ? error.message : String(error)} (the worker would wait and try again)${old}`);
      }
    }

    // What the rules decide.
    if (frames.length) {
      const highest = NUMBERS.map((name) => {
        const top = frames.reduce((a, b) => (b.scores[name] > a.scores[name] ? b : a));
        return `${name} ${two(top.scores[name])}${frames.length > 1 ? ` (${top.file})` : ''}`;
      });
      print(`highest: ${highest.join('  ')}`);
    }
    print(info
      ? `the rules: a photo is refused at ${two(STORY_PHOTO_AT)} or more in a category (as a profile photo); under 16 also a real person at ${two(STORY_PERSON_AT)} or more`
      : `the rules: refused at ${two(STORY_FLAG_AT)} or more on one picture, or at ${two(STORY_REPEAT_AT)} or more in the same category on ${STORY_REPEAT_FRAMES} frames; under 16 also a real person at ${two(STORY_PERSON_AT)} or more`);
    const adult = storyFlag(frames, true);
    const teen = storyFlag(frames, false);
    const says = (flag: ReturnType<typeof storyFlag>) => (flag ? `REFUSED (picture: ${storyFlagText(flag)})` : unread ? `nothing flagged, but ${unread} picture${unread === 1 ? '' : 's'} had no answer: waiting` : 'pass');
    print(`16 and over: ${says(adult)}`);
    print(`under 16:    ${says(teen)}`);
    return adult ? 'refused' : unread ? 'unsure' : 'pass';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
