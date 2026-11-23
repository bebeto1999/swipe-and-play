import { describe, expect, it } from 'vitest';
import { createMediaResolver } from './media';
import { PUBLISH_REASONS, creatorMediaKey, creatorMediaParts, hasCreatorClip, isCreatorMediaPath, isPublishReason, readCreatorMedia } from './publish';

describe('the publish loop’s shared rules (v1.2 step 1)', () => {
  it('names a creator game’s media by game, kind and content: creator/<game>/<name>.<hash8>.<ext>', () => {
    expect(creatorMediaKey('c-abcdefghij', 'poster', 'ab'.repeat(32), 'webp')).toBe('creator/c-abcdefghij/poster.abababab.webp');
    expect(creatorMediaKey('c-abcdefghij', 'preview', '0123456789abcdef', 'mp4')).toBe('creator/c-abcdefghij/preview.01234567.mp4');
    expect(() => creatorMediaKey('../x', 'poster', 'ab'.repeat(32), 'webp')).toThrow();
    expect(() => creatorMediaKey('c-a', 'still', 'ab'.repeat(32), 'png')).toThrow();
    expect(creatorMediaParts('creator/c-abcdefghij/still.0123abcd.webp')).toEqual({ game: 'c-abcdefghij', name: 'still', hash: '0123abcd', ext: 'webp' });
    expect(isCreatorMediaPath('creator/c-a/poster.0123abcd.webp', 'c-b')).toBe(false);
    expect(isCreatorMediaPath('creator/c-a/poster.0123abcd.mp4')).toBe(false);
    expect(isCreatorMediaPath('creator/c-a/../poster.0123abcd.webp')).toBe(false);
  });

  it('reads a server answer’s media: this game’s keys of the right kind only, the clip only with its still', () => {
    const clips = ['creator/c-a/preview.22222222.webm', 'creator/c-a/preview.11111111.mp4'];
    expect(readCreatorMedia({ poster: 'creator/c-a/poster.0123abcd.webp', clips, still: 'creator/c-a/still.33333333.webp', seconds: 7 }, 'c-a')).toEqual({
      poster: 'creator/c-a/poster.0123abcd.webp',
      clips: ['creator/c-a/preview.11111111.mp4', 'creator/c-a/preview.22222222.webm'],
      clip: 'creator/c-a/preview.22222222.webm',
      still: 'creator/c-a/still.33333333.webp',
      seconds: 7,
    });
    expect(readCreatorMedia({ poster: 'creator/c-b/poster.0123abcd.webp' }, 'c-a')).toBeNull();
    expect(readCreatorMedia({ clips }, 'c-a')).toBeNull();
    expect(readCreatorMedia(null, 'c-a')).toBeNull();
    expect(hasCreatorClip(readCreatorMedia({ clips, still: 'creator/c-a/still.33333333.webp' }, 'c-a'))).toBe(true);
    expect(hasCreatorClip({ poster: 'creator/c-a/poster.0123abcd.webp' })).toBe(false);
  });

  it('resolves a creator game’s media to the bucket with the base alone (no manifest entry)', () => {
    const resolver = createMediaResolver({ base: 'https://media.example', manifest: { version: 1, objects: {} }, origin: 'https://app.example', warn: () => undefined });
    expect(resolver.resolve('/creator/c-a/poster.0123abcd.webp')).toBe('https://media.example/creator/c-a/poster.0123abcd.webp');
    expect(resolver.resolve('/creator/c-a/evil.svg')).toBe('/creator/c-a/evil.svg');
    expect(createMediaResolver({ origin: 'https://app.example' }).resolve('/creator/c-a/poster.0123abcd.webp')).toBe('/creator/c-a/poster.0123abcd.webp');
  });

  it('knows the calm reasons', () => {
    expect(PUBLISH_REASONS).toContain('title');
    expect(isPublishReason('words')).toBe(true);
    expect(isPublishReason('flags')).toBe(false);
  });
});
