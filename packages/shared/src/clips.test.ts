import { describe, expect, it } from 'vitest';
import { CLIP_BUDGET_BYTES, CLIP_FORMATS, CLIP_FPS, CLIP_FROM, CLIP_SIZE, clipFormatOf, clipSources, clipType } from './clips';

describe('preview clips (step 22)', () => {
  it('offers MP4 (H.264) first and WebM (VP9) second, each with a codecs string', () => {
    expect(CLIP_FORMATS.map((f) => f.ext)).toEqual(['mp4', 'webm']);
    expect(clipType(CLIP_FORMATS[0]!)).toBe('video/mp4; codecs="avc1.4D401F"');
    expect(clipType(CLIP_FORMATS[1]!)).toBe('video/webm; codecs="vp9"');
  });

  it('records a portrait 480p clip at 25 fps under a 600 KB budget, from real play', () => {
    expect(CLIP_SIZE).toEqual({ width: 480, height: 854 });
    expect(CLIP_FPS).toBe(25);
    expect(CLIP_BUDGET_BYTES).toBe(600 * 1024);
    expect(CLIP_FROM).toBe('real-play');
  });

  it('knows a clip format by the extension of the URL path, whatever its case or query', () => {
    expect(clipFormatOf('/catalog/assets/a/preview.mp4')?.ext).toBe('mp4');
    expect(clipFormatOf('https://cdn.test/a/preview.WEBM?v=2#t=1')?.ext).toBe('webm');
    for (const other of ['/a/preview.mov', '/a/preview', '/a.mp4/clip', '/a/poster.svg']) expect(clipFormatOf(other), other).toBeNull();
  });

  it('lists the sources MP4 first whatever order the URLs come in, one per format, unknown ones dropped', () => {
    const sources = clipSources(['/x/preview.webm', '/x/preview.mov', '/x/preview.mp4', '/x/other.mp4']);
    expect(sources).toEqual([
      { src: '/x/preview.mp4', type: 'video/mp4; codecs="avc1.4D401F"' },
      { src: '/x/preview.webm', type: 'video/webm; codecs="vp9"' },
    ]);
    expect(clipSources(['/x/preview.webm'])).toEqual([{ src: '/x/preview.webm', type: 'video/webm; codecs="vp9"' }]);
    expect(clipSources([])).toEqual([]);
  });

  it('keeps MP4 first where the browser can play it, drops what it cannot, and never drops them all', () => {
    const urls = ['/x/preview.webm', '/x/preview.mp4'];
    const everything = () => 'probably';
    expect(clipSources(urls, everything).map((s) => s.src)).toEqual(['/x/preview.mp4', '/x/preview.webm']);
    const noH264 = (type: string) => (type.startsWith('video/mp4') ? '' : 'maybe');
    expect(clipSources(urls, noH264).map((s) => s.src), 'a Chromium without proprietary codecs').toEqual(['/x/preview.webm']);
    const noVp9 = (type: string) => (type.startsWith('video/webm') ? '' : 'probably');
    expect(clipSources(urls, noVp9).map((s) => s.src), 'an older Safari').toEqual(['/x/preview.mp4']);
    expect(clipSources(urls, () => '').map((s) => s.src), 'nothing known: the browser decides').toEqual(['/x/preview.mp4', '/x/preview.webm']);
  });
});
