/**
 * The diagnostic of the story checks (`node review-worker.mjs --screen-story <file>`, storyCheck.ts), with the model
 * faked and ffmpeg real: a picture screened as a story photo, a video frame by frame with every question's number, what
 * the rules decide for 16 and over and for under 16, an answer that cannot be read, and the command's own settings
 * (Workers AI only: no bucket, no database).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { StoryScores } from '@sap/api/src/screen';
import { teaserPhotoInfo } from '@sap/shared/teasers';
import { screenStoryCommand } from './main';
import { ffmpegAt } from './previewMedia';
import { STORY_CHECK_FRAMES, storyCheck, storyCheckFramesArgs } from './storyCheck';
import { TemporaryError } from './temporary';

const FFMPEG = createRequire(import.meta.url)('ffmpeg-static') as string;
const ffmpeg = ffmpegAt(FFMPEG);
const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };
let dir = '';
const at = (name: string) => path.join(dir, name);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-story-check-test-'));
  const make = (args: string[]) => ffmpeg(['-hide_banner', '-nostdin', '-y', ...args]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=3', '-c:v', 'libvpx', '-b:v', '200k', at('run.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=1600x900:rate=1', '-frames:v', '1', at('photo.png')]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=1', '-frames:v', '1', '-c:v', 'libwebp', at('frame.webp')]);
  writeFileSync(at('notes.txt'), 'not a picture');
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function deps(scores: (n: number, file: string) => Partial<StoryScores> = () => ({})) {
  const lines: string[] = [];
  const sent: Array<{ file: string; mime: string; bytes: Uint8Array }> = [];
  return {
    lines, sent,
    deps: {
      ffmpeg,
      print: (line: string) => lines.push(line),
      screen: async (picture: { file: string; mime: string; bytes: Uint8Array }) => {
        sent.push(picture);
        return { ...CLEAN, ...scores(sent.length, picture.file) };
      },
    },
  };
}

describe('the story check on one local file (--screen-story)', () => {
  it('a picture: screened as a story photo (WebP inside 720x1280), every question’s number printed, the rules’ answer for both ages', async () => {
    const f = deps(() => ({ violence: 0.21, person: 0.9, several: 0.7 }));
    expect(await storyCheck(at('photo.png'), f.deps)).toBe('pass');
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]!.mime).toBe('image/webp');
    expect(teaserPhotoInfo(f.sent[0]!.bytes)).toEqual({ type: 'image/webp', width: 720, height: 405 });
    expect(f.lines[0]).toMatch(/a PNG picture of 1600x900, screened as a story photo of 720x405/);
    expect(f.lines[1]).toBe('photo.webp        sexual 0.01  violence 0.21  hate 0.01  child 0.03  person 0.90  several 0.70');
    expect(f.lines.at(-3)).toBe('the rules: a photo is refused at 0.25 or more in a category (as a profile photo); under 16 also a real person at 0.25 or more');
    expect(f.lines.at(-2)).toBe('16 and over: pass');
    expect(f.lines.at(-1)).toBe('under 16:    REFUSED (picture: photo.webp person 0.90)');
    // A photo is one picture: what a video's single frame may show (0.31) refuses a photo, as it would a profile photo.
    const strict = deps(() => ({ violence: 0.31 }));
    expect(await storyCheck(at('photo.png'), strict.deps)).toBe('refused');
    expect(strict.lines.at(-2)).toBe('16 and over: REFUSED (picture: photo.webp violence 0.31)');
    // A frame the worker made (a WebP that small) is sent as it is.
    const frame = deps();
    expect(await storyCheck(at('frame.webp'), frame.deps)).toBe('pass');
    expect(Buffer.from(frame.sent[0]!.bytes).equals(readFileSync(at('frame.webp')))).toBe(true);
    expect(frame.lines[0]).toMatch(/a WebP picture of 360x640, sent as it is/);
  }, 120_000);

  it('a video: one frame a second, every frame’s numbers (it never stops at a flag), the highest of each, then the verdict', async () => {
    const f = deps((n) => (n === 2 ? { violence: 0.62 } : n === 3 ? { violence: 0.3 } : {}));
    expect(await storyCheck(at('run.webm'), f.deps)).toBe('refused');
    expect(f.sent.map((p) => p.file)).toEqual(['frame-001.webp', 'frame-002.webp', 'frame-003.webp']);
    for (const picture of f.sent) expect(teaserPhotoInfo(picture.bytes)).toMatchObject({ type: 'image/webp', width: 360 });
    expect(f.lines[0]).toMatch(/a video of 3\.0 s; 3 frames, one a second, inside 360x640\)$/);
    expect(f.lines[2]).toBe('frame-002.webp  0:01  sexual 0.01  violence 0.62  hate 0.01  child 0.03  person 0.03  several 0.01');
    expect(f.lines[4]).toMatch(/^highest: sexual 0\.01 \(frame-001\.webp\) {2}violence 0\.62 \(frame-002\.webp\)/);
    expect(f.lines.at(-2)).toBe('16 and over: REFUSED (picture: frame-002.webp violence 0.62)');
    // One frame at 0.3: what the photo check refused before 2026-12-11 now passes.
    const mild = deps((n) => (n === 2 ? { violence: 0.3 } : {}));
    expect(await storyCheck(at('run.webm'), mild.deps)).toBe('pass');
    expect(mild.lines.at(-2)).toBe('16 and over: pass');
    expect(storyCheckFramesArgs('in.mp4', 'f-%03d.webp')).toContain(String(STORY_CHECK_FRAMES));
  }, 120_000);

  it('--photo-check prints the profile photo check’s verdict beside each picture; an answer that cannot be read is said, never a pass', async () => {
    const f = deps();
    const photo = async () => ({ approved: false, person: true });
    expect(await storyCheck(at('frame.webp'), { ...f.deps, photo })).toBe('pass');
    expect(f.lines[1]).toMatch(/several 0\.01 {2}\| photo check: REFUSED, a person$/);
    const lines: string[] = [];
    const unsure = await storyCheck(at('run.webm'), {
      ffmpeg, print: (line) => lines.push(line),
      screen: async (picture) => { if (picture.file === 'frame-002.webp') throw new TemporaryError('the picture check gave no readable answer for frame-002.webp (uncertain)'); return CLEAN; },
    });
    expect(unsure).toBe('unsure');
    expect(lines[2]).toBe('frame-002.webp  0:01  no answer: the picture check gave no readable answer for frame-002.webp (uncertain) (the worker would wait and try again)');
    expect(lines.at(-2)).toBe('16 and over: nothing flagged, but 1 picture had no answer: waiting');
  }, 120_000);

  it('a file that is neither, or is not there: said, nothing sent', async () => {
    const f = deps();
    expect(await storyCheck(at('notes.txt'), f.deps)).toBe('unsure');
    expect(await storyCheck(at('nothing-here.mp4'), f.deps)).toBe('unsure');
    expect(f.sent).toEqual([]);
    expect(f.lines[0]).toMatch(/is not a picture or a video this can read/);
    expect(f.lines[1]).toMatch(/cannot be read/);
  }, 120_000);

  it('the command needs Workers AI and ffmpeg only (no bucket, no database, no job secret) and calls nothing else', async () => {
    const lines: string[] = [];
    const print = (line: string) => lines.push(line);
    expect(await screenStoryCommand(['--screen-story'], {}, print)).toBe(2);
    expect(await screenStoryCommand(['--screen-story', '--photo-check'], {}, print)).toBe(2);
    expect(await screenStoryCommand(['--screen-story', at('frame.webp')], { CF_ACCOUNT_ID: 'acc' }, print)).toBe(2);
    expect(lines.at(-1)).toBe('review: missing settings: CF_AI_TOKEN');
    const urls: string[] = [];
    const noul = (p: number) => ({ type: 'noul', noul: p });
    const answer = { answers: { sexual: noul(0.01), violence: noul(0.2), hate: noul(0.01), child: noul(0.02), people: { type: 'choice', probabilities: { none: 0.9, one: 0.05, several: 0.05 } } } };
    const fetcher = (async (url: string) => { urls.push(url); return new Response(JSON.stringify({ success: true, result: answer }), { status: 200 }); }) as unknown as typeof fetch;
    const env = { CF_ACCOUNT_ID: 'acc', CF_AI_TOKEN: 'tok', PREVIEW_FFMPEG: FFMPEG };
    expect(await screenStoryCommand(['--screen-story', at('frame.webp'), '--photo-check'], env, print, fetcher)).toBe(0);
    // Two calls (the story check and, as asked, the photo check), both to Workers AI.
    expect(urls).toHaveLength(2);
    for (const url of urls) expect(url).toMatch(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/acc\/ai\/run\//);
    expect(lines.at(-2)).toBe('16 and over: pass');
    expect(lines.join('\n')).toMatch(/violence 0\.20 .*\| photo check: approved/);
  }, 120_000);
});
