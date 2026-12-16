import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEASER_IMPORT } from '@sap/shared/teasers';
import { IMPORT_TYPES_SILENT, IMPORT_TYPES_SOUND, closeImport, coverRect, importSpanMs, importType, importVideo, prepareImport } from './importVideo';

// Part 3, "From my phone": the pure parts here (jsdom has no MediaRecorder, canvas stream or decoder); the re-record
// itself runs in the e2e (Chromium, tests/e2e/teasers.spec.ts) on a real MP4.

afterEach(() => vi.unstubAllGlobals());

describe('importing a video (Part 3)', () => {
  it('crops to cover 720x1280 from the middle: a landscape video loses its sides, a tall one its top and bottom', () => {
    const wide = coverRect(1920, 1080);
    expect(wide.sh).toBeCloseTo(1080);
    expect(wide.sw).toBeCloseTo((1080 * 720) / 1280);
    expect(wide.sx).toBeCloseTo((1920 - wide.sw) / 2);
    expect(wide.sy).toBe(0);
    const tall = coverRect(1080, 2400);
    expect(tall.sw).toBeCloseTo(1080);
    expect(tall.sy).toBeCloseTo((2400 - (1080 * 1280) / 720) / 2);
    expect(coverRect(720, 1280)).toEqual({ sx: 0, sy: 0, sw: 720, sh: 1280 });
    expect(coverRect(0, 0).sw).toBe(0);
  });

  it('uses the first 15 s at most; shorter than 3 s is refused; a length the browser does not know records up to 15 s', () => {
    expect(importSpanMs(7)).toBe(7_000);
    expect(importSpanMs(42.5)).toBe(TEASER_IMPORT.maxMs);
    expect(importSpanMs(3)).toBe(3_000);
    expect(importSpanMs(2.9)).toBeNull();
    expect(importSpanMs(0)).toBeNull();
    expect(importSpanMs(Number.NaN)).toBeNull();
    expect(importSpanMs(Number.POSITIVE_INFINITY)).toBe(TEASER_IMPORT.maxMs);
  });

  it('records WebM where the browser can (Chrome), else MP4 (Safari); without sound, a type without an audio codec', () => {
    expect(importType(true, () => true)).toBe(IMPORT_TYPES_SOUND[0]);
    expect(importType(true, (t) => t.startsWith('video/mp4'))).toBe('video/mp4;codecs=avc1.42E01E,mp4a.40.2');
    expect(importType(false, (t) => t === 'video/mp4')).toBe('video/mp4');
    expect(IMPORT_TYPES_SILENT.some((t) => /opus|mp4a/.test(t))).toBe(false);
    expect(importType(true, () => false)).toBeNull();
  });

  it('the session is made in the tap: muted under 16, its element started once; closed, it lets go of the file', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: () => 'blob:chosen', revokeObjectURL: revoke }));
    const teen = prepareImport(false);
    expect(teen.video.muted).toBe(true);
    expect(teen.audio).toBeNull();
    expect(teen.url).toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    const again = prepareImport(true, new Blob(['v'], { type: 'video/mp4' }));
    expect(again.video.muted).toBe(false);
    expect(again.url).toBe('blob:chosen');
    expect(again.video.getAttribute('playsinline')).toBe('');
    closeImport(again);
    expect(revoke).toHaveBeenCalledWith('blob:chosen');
    expect(again.url).toBeNull();
  });

  it('without a recorder (an old browser): unsupported, nothing kept', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    vi.stubGlobal('MediaRecorder', undefined);
    const session = prepareImport(false);
    expect(await importVideo(session, new Blob(['v'], { type: 'video/mp4' }), null)).toEqual({ ok: false, problem: 'unsupported' });
  });
});
