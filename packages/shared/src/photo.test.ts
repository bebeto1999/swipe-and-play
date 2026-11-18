import { describe, expect, it } from 'vitest';
import {
  PHOTO_DATA_MAX_CHARS,
  PHOTO_MAX_BYTES,
  PHOTOS_MAX_BYTES,
  PHOTOS_PER_GAME_MAX,
  base64Bytes,
  isPhotoPath,
  looksLikePhotoPath,
  newPhotoId,
  photoDataProblem,
  photoIdOf,
  photoPath,
  photoPathsOf,
  readPhotoData,
} from './index';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP_HEAD = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')];
const dataUrl = (type: string, head: number[], size: number) => `data:${type};base64,${Buffer.concat([Buffer.from(head), Buffer.alloc(Math.max(0, size - head.length))]).toString('base64')}`;

describe('photo paths (step 36)', () => {
  it('names a picture by a local path that only a well-formed id fits', () => {
    const id = newPhotoId(() => 0.5);
    expect(id).toMatch(/^p-[a-z0-9]{10}$/);
    expect(photoPath(id)).toBe(`photo:${id}`);
    expect(photoIdOf(`photo:${id}`)).toBe(id);
    expect(isPhotoPath('photo:p-abcdefghij')).toBe(true);
    for (const bad of ['photo:', 'photo:p-ABCDEFGHIJ', 'photo:p-short', 'photo:../x', '/library/runner/runner/neon.svg', 'https://x.test/photo:p-abcdefghij', 42, null]) expect(isPhotoPath(bad)).toBe(false);
  });

  it('spots anything that starts like a photo path (what a URL-loaded game must never hold)', () => {
    expect(looksLikePhotoPath('photo:p-abcdefghij')).toBe(true);
    expect(looksLikePhotoPath(' PHOTO:whatever')).toBe(true);
    expect(looksLikePhotoPath('/library/runner/runner/neon.svg')).toBe(false);
  });

  it('lists the photo paths of a game’s assets once each, in slot order', () => {
    const a = 'photo:p-aaaaaaaaaa';
    const b = 'photo:p-bbbbbbbbbb';
    expect(photoPathsOf({ runner: a, obstacle: '/library/runner/obstacle/neon.svg', coin: b, ground: a })).toEqual([a, b]);
    expect(photoPathsOf(null)).toEqual([]);
    expect(photoPathsOf(['photo:p-aaaaaaaaaa'])).toEqual([]);
  });
});

describe('a picture handed over as a data URL (re-validated in the frame)', () => {
  it('accepts a PNG or a WebP within the cap and says its type and size', () => {
    expect(readPhotoData(dataUrl('image/png', PNG_HEAD, 300))).toEqual({ type: 'image/png', bytes: 300 });
    expect(readPhotoData(dataUrl('image/webp', WEBP_HEAD, 3000))).toEqual({ type: 'image/webp', bytes: 3000 });
    expect(photoDataProblem(dataUrl('image/webp', WEBP_HEAD, PHOTO_MAX_BYTES))).toBeNull();
  });

  it('refuses another type, a body that is not base64, a wrong signature and anything over the cap', () => {
    expect(photoDataProblem(dataUrl('image/jpeg', [0xff, 0xd8, 0xff], 300))).toMatch(/PNG or WebP/);
    expect(photoDataProblem('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toMatch(/PNG or WebP/);
    expect(photoDataProblem('https://example.com/a.png')).toMatch(/PNG or WebP/);
    expect(photoDataProblem('data:image/png;base64,not base64 at all!!')).toBe('not base64');
    expect(photoDataProblem(dataUrl('image/png', WEBP_HEAD, 300))).toBe('not a PNG file');
    expect(photoDataProblem(dataUrl('image/webp', PNG_HEAD, 300))).toBe('not a WebP file');
    expect(photoDataProblem(dataUrl('image/png', PNG_HEAD, PHOTO_MAX_BYTES + 3))).toMatch(/at most|larger than/);
    expect(photoDataProblem({})).toBe('not a picture');
  });

  it('caps the data URL’s length before reading it, and a game’s pictures together', () => {
    expect(PHOTO_DATA_MAX_CHARS).toBe('data:image/webp;base64,'.length + Math.ceil(PHOTO_MAX_BYTES / 3) * 4);
    expect(photoDataProblem(`data:image/png;base64,${'A'.repeat(PHOTO_DATA_MAX_CHARS)}`)).toMatch(/larger than/);
    expect(PHOTOS_MAX_BYTES).toBe(PHOTOS_PER_GAME_MAX * PHOTO_MAX_BYTES);
    expect(base64Bytes('QUJD')).toBe(3);
    expect(base64Bytes('QUI=')).toBe(2);
    expect(base64Bytes('QQ==')).toBe(1);
  });
});
