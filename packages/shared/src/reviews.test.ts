import { describe, expect, it } from 'vitest';
import { REVIEW_KEY_PATTERN, isReviewReason, isReviewStatus, reviewKey, reviewKeyParts, studioGameBuildUrl, studioGameId, studioGameKey } from './reviews';

const USER = '0b6c3f0e-1d2a-4c5b-9e8f-7a6b5c4d3e2f';
const SHA = 'a'.repeat(64);

describe('reviews (the merge, step 7)', () => {
  it('keys an uploaded build under reviews/<user>/<sha256>.zip and reads it back', () => {
    const key = reviewKey(USER, SHA);
    expect(key).toBe(`reviews/${USER}/${SHA}.zip`);
    expect(REVIEW_KEY_PATTERN.test(key)).toBe(true);
    expect(reviewKeyParts(key)).toEqual({ user: USER, sha256: SHA });
    expect(reviewKeyParts(`submissions/${USER}/${SHA}.zip`)).toBeNull();
    expect(reviewKeyParts(`reviews/${USER}/../${SHA}.zip`)).toBeNull();
  });

  it('names a published game after its review, one game per review', () => {
    expect(studioGameId('8F1E2D3C-4B5A-4978-8695-A4B3C2D1E0F9')).toBe('u-8f1e2d3c4b5a');
    expect(() => studioGameId('not-a-uuid')).toThrow();
    expect(studioGameBuildUrl('u-8f1e2d3c4b5a')).toBe('/u/u-8f1e2d3c4b5a/');
  });

  it('keeps a published file inside its game folder', () => {
    expect(studioGameKey('u-8f1e2d3c4b5a', 'assets/hero.png')).toBe('games/u-8f1e2d3c4b5a/assets/hero.png');
    for (const bad of ['../x.js', 'a/../../x', '/abs.js', 'a//b', './a', '']) expect(() => studioGameKey('u-8f1e2d3c4b5a', bad)).toThrow();
    expect(() => studioGameKey('fruitdrop', 'game.js')).toThrow();
  });

  it('knows its statuses and reasons', () => {
    expect(isReviewStatus('queued')).toBe(true);
    expect(isReviewStatus('review')).toBe(false);
    expect(isReviewReason('face')).toBe(true);
    expect(isReviewReason('flag')).toBe(false);
  });
});
