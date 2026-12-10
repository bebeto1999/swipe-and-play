import { describe, expect, it } from 'vitest';
import { createMediaResolver, isMomentMediaPath } from './media';
import {
  CLIP_PROBLEMS,
  HOME_MOMENT_EVERY,
  MOMENT_FILE_KEY,
  MOMENT_KEEP,
  MOMENT_MEDIA_RULES,
  MOMENT_OUTPUT,
  MOMENT_UPLOAD_MAX_BYTES,
  MOMENTS_PER_DAY,
  clipBlobOk,
  clipContainerOk,
  isMomentKind,
  momentLiveText,
  momentPath,
  momentPieceKey,
  momentPosterKey,
  momentRefusalText,
  momentRefusedText,
  momentReportTarget,
  momentVideoKey,
  reportedMoment,
} from './moments';

const USER = '11111111-2222-4333-8444-555555555555';
const MOMENT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
// An EBML header whose DocType (0x4282) says webm, as a recorder writes it.
const WEBM_HEAD = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02]);
const MP4_HEAD = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

describe('part 6: the moments contract', () => {
  it('keeps at least the last 10 s in two segments of 20 s, under the clip cap', () => {
    expect(MOMENT_KEEP.windowMs).toBe(10_000);
    expect(MOMENT_KEEP.segmentMs).toBe(2 * MOMENT_KEEP.windowMs);
    // The longest clip (a whole segment) at the recorder's rates fits the clip's cap with room.
    const bytes = ((MOMENT_KEEP.videoBps + MOMENT_KEEP.audioBps) / 8) * (MOMENT_KEEP.segmentMs / 1000);
    expect(bytes).toBeLessThan(MOMENT_MEDIA_RULES.clip.maxBytes);
    expect(MOMENT_MEDIA_RULES.clip.maxMs).toBeGreaterThan(MOMENT_KEEP.segmentMs);
    expect(MOMENT_UPLOAD_MAX_BYTES).toBe(MOMENT_MEDIA_RULES.clip.maxBytes + MOMENT_MEDIA_RULES.face.maxBytes + 64 * 1024);
    expect(CLIP_PROBLEMS).toContain('tainted');
  });

  it('takes a clip that is a video Blob under the cap whose first bytes match its type', () => {
    expect(clipBlobOk(new Blob([WEBM_HEAD], { type: 'video/webm;codecs=vp8,opus' }))).toBe(true);
    expect(clipBlobOk(new Blob([MP4_HEAD], { type: 'video/mp4' }))).toBe(true);
    expect(clipBlobOk(new Blob([WEBM_HEAD], { type: 'image/png' }))).toBe(false);
    expect(clipBlobOk(new Blob([], { type: 'video/webm' }))).toBe(false);
    expect(clipBlobOk({ size: 10, type: 'video/webm' })).toBe(false);
    expect(clipBlobOk(new Blob([new Uint8Array(MOMENT_MEDIA_RULES.clip.maxBytes + 1)], { type: 'video/webm' }))).toBe(false);
    expect(clipContainerOk('video/webm', WEBM_HEAD)).toBe(true);
    expect(clipContainerOk('video/mp4', MP4_HEAD)).toBe(true);
    // A WebM that says it is an MP4, and an HTML page that says it is a WebM.
    expect(clipContainerOk('video/mp4', WEBM_HEAD)).toBe(false);
    expect(clipContainerOk('video/webm', new TextEncoder().encode('<html><body>'))).toBe(false);
  });

  it('names the files and the paths', () => {
    expect(momentPath(MOMENT)).toBe(`/api/moments/${MOMENT}`);
    expect(momentPieceKey(USER, MOMENT, 'face')).toBe(`reviews/${USER}/moments/${MOMENT}/face.sealed`);
    const video = momentVideoKey(USER, MOMENT, '0123abcd');
    const poster = momentPosterKey(USER, MOMENT, '0123abcd');
    expect(video).toBe(`moments/${USER}/${MOMENT}.0123abcd.mp4`);
    expect(MOMENT_FILE_KEY.test(video) && MOMENT_FILE_KEY.test(poster)).toBe(true);
    expect(MOMENT_FILE_KEY.test(`moments/${USER}/../${MOMENT}.0123abcd.mp4`)).toBe(false);
    // The media resolver's own copy of the pattern says the same.
    for (const key of [video, poster, `moments/${USER}/${MOMENT}.0123abcd.mov`, `creator/x/${MOMENT}.0123abcd.mp4`]) expect(isMomentMediaPath(key)).toBe(MOMENT_FILE_KEY.test(key));
  });

  it('resolves a moment file to the media base with no manifest entry', () => {
    const resolver = createMediaResolver({ base: 'https://media.example', origin: 'https://play.example', manifest: { version: 1, objects: {} } });
    expect(resolver.resolve(`https://play.example/moments/${USER}/${MOMENT}.0123abcd.mp4`)).toBe(`https://media.example/moments/${USER}/${MOMENT}.0123abcd.mp4`);
    expect(resolver.resolve(`https://play.example/moments/${USER}/nope.mp4`)).toBe(`https://play.example/moments/${USER}/nope.mp4`);
  });

  it('says the result in plain words, and keys a moment report apart from a game', () => {
    expect(isMomentKind('crown') && !isMomentKind('win')).toBe(true);
    expect(momentLiveText('Paint Grab')).toBe('Your moment on Paint Grab is live');
    expect(momentRefusedText('Paint Grab', 'words')).toBe(`Your moment on Paint Grab couldn't be used: ${momentRefusalText('words')}`);
    expect(momentRefusalText('something new')).toBe(momentRefusalText(null));
    expect(reportedMoment(momentReportTarget(MOMENT))).toBe(MOMENT);
    expect(reportedMoment('moment:not-a-uuid')).toBeNull();
    expect(reportedMoment('paint-grab')).toBeNull();
    expect(MOMENTS_PER_DAY).toBe(3);
    expect(HOME_MOMENT_EVERY).toBe(5);
    expect(MOMENT_OUTPUT.width / MOMENT_OUTPUT.height).toBeCloseTo(9 / 16, 2);
  });
});
