import { describe, expect, it } from 'vitest';
import {
  PHOTO_MAX_SIDE_PX,
  PHOTO_MIN_SIDE_PX,
  SCREENED_PHOTO_PREFIX,
  isPhotoPath,
  isScreenedPhotoPath,
  ownPicturePathsOf,
  photoExtension,
  photoPathsOf,
  screenedPhotoParts,
  screenedPhotoPath,
  screenedPhotoPathsOf,
} from './photo';
import { createMediaResolver } from './media';

const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const SHA = 'a'.repeat(64);

describe('a checked picture’s key (step 37)', () => {
  it('is photos/<user>/<sha256>.<ext>, content-addressed and owned', () => {
    expect(screenedPhotoPath(USER, SHA, 'image/webp')).toBe(`photos/${USER}/${SHA}.webp`);
    expect(screenedPhotoPath(USER, SHA, 'image/png')).toBe(`photos/${USER}/${SHA}.png`);
    expect(SCREENED_PHOTO_PREFIX).toBe('photos/');
    expect(photoExtension('image/png')).toBe('png');
    expect(screenedPhotoParts(`photos/${USER}/${SHA}.png`)).toEqual({ user: USER, sha256: SHA, type: 'image/png' });
    expect(PHOTO_MIN_SIDE_PX).toBe(8);
    expect(PHOTO_MAX_SIDE_PX).toBe(1280);
  });

  it('refuses anything else: another prefix, an upper-case or short hash, another extension, a path trick, a URL', () => {
    for (const bad of [
      `/photos/${USER}/${SHA}.webp`,
      `photos/${USER}/${SHA.toUpperCase()}.webp`,
      `photos/${USER}/${'a'.repeat(63)}.webp`,
      `photos/${USER}/${SHA}.jpg`,
      `photos/${USER}/../${SHA}.webp`,
      `photos/not-a-user/${SHA}.webp`,
      `https://pub-x.r2.dev/photos/${USER}/${SHA}.webp`,
      `photo:p-abcdefghij`,
      `/library/runner/runner/neon.svg`,
      42,
      null,
    ]) {
      expect(isScreenedPhotoPath(bad), String(bad)).toBe(false);
    }
  });

  it('lists a game’s checked pictures apart from its device pictures, each once', () => {
    const key = screenedPhotoPath(USER, SHA, 'image/webp');
    const assets = { runner: key, obstacle: 'photo:p-abcdefghij', coin: key, ground: '/library/runner/ground/neon.svg', jump: 7 };
    expect(screenedPhotoPathsOf(assets)).toEqual([key]);
    expect(photoPathsOf(assets)).toEqual(['photo:p-abcdefghij']);
    expect(ownPicturePathsOf(assets)).toEqual([key, 'photo:p-abcdefghij']);
    expect(isPhotoPath(key)).toBe(false);
    expect(ownPicturePathsOf(null)).toEqual([]);
  });
});

describe('the media resolver and checked pictures (step 37)', () => {
  const BASE = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';
  const WEB = 'https://swipeandplay.pages.dev';
  const key = screenedPhotoPath(USER, SHA, 'image/png');

  it('loads a checked picture from the media base, with or without a manifest', () => {
    const withManifest = createMediaResolver({ base: BASE, manifest: { version: 1, objects: {} }, origin: WEB, warn: () => undefined });
    expect(withManifest.resolve(`${WEB}/${key}`)).toBe(`${BASE}/${key}`);
    expect(withManifest.resolve(`/${key}`)).toBe(`${BASE}/${key}`);
    const noManifest = createMediaResolver({ base: BASE, manifest: null, origin: WEB, warn: () => undefined });
    expect(noManifest.resolve(`${WEB}/${key}`)).toBe(`${BASE}/${key}`);
    expect(noManifest.active).toBe(false);
  });

  it('leaves it alone without a base, from another origin, with a query, or when it is not a checked key', () => {
    expect(createMediaResolver({ origin: WEB, warn: () => undefined }).resolve(`${WEB}/${key}`)).toBe(`${WEB}/${key}`);
    const resolver = createMediaResolver({ base: BASE, manifest: null, origin: WEB, warn: () => undefined });
    expect(resolver.resolve(`https://elsewhere.example/${key}`)).toBe(`https://elsewhere.example/${key}`);
    expect(resolver.resolve(`${WEB}/${key}?x=1`)).toBe(`${WEB}/${key}?x=1`);
    expect(resolver.resolve(`${WEB}/photos/${USER}/nope.png`)).toBe(`${WEB}/photos/${USER}/nope.png`);
  });
});
