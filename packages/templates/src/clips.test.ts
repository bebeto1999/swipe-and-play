import { CLIP_BUDGET_BYTES } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { CLIP_MANIFEST_VERSION, CLIP_STILL_BUDGET_BYTES, validateClipManifest, type ClipEntry, type ClipManifest } from './clips';

const SHA = 'a'.repeat(64);
const entry = (id: string, over: Partial<ClipEntry> = {}): ClipEntry => ({
  id,
  files: [
    { type: 'video/mp4; codecs="avc1.4D401F"', url: `/catalog/assets/${id}/preview.mp4`, bytes: 200_000, sha256: SHA },
    { type: 'video/webm; codecs="vp9"', url: `/catalog/assets/${id}/preview.webm`, bytes: 180_000, sha256: SHA },
  ],
  still: { type: 'image/webp', url: `/catalog/assets/${id}/preview.webp`, bytes: 30_000, sha256: SHA },
  seconds: 7,
  window: { from: 3.2, to: 10.2 },
  liveliness: 0.42,
  recordedAt: '2026-11-18T09:00:00.000Z',
  from: 'real-play',
  take: { seconds: 20, fps: 25, firstFrame: true },
  ...over,
});
const manifest = (...clips: ClipEntry[]): ClipManifest => ({ version: CLIP_MANIFEST_VERSION, budgetBytes: CLIP_BUDGET_BYTES, clips });
const issues = (input: unknown, options = {}) => {
  const checked = validateClipManifest(input, options);
  return checked.ok ? [] : checked.issues;
};
const paths = (input: unknown, options = {}) => issues(input, options).map((i) => i.path);

describe('the clip manifest (step 22)', () => {
  it('accepts one entry per game with its encodings, still, window and provenance', () => {
    expect(issues(manifest(entry('a'), entry('b')), { ids: ['a', 'b'] })).toEqual([]);
    expect(issues(manifest(entry('a', { files: [entry('a').files[1]!] })))).toEqual([]);
  });

  it('marks every clip as recorded from real play, with a real timestamp and SHA-256', () => {
    expect(paths(manifest(entry('a', { from: 'edited' as 'real-play' })))).toEqual(['clips[0].from']);
    expect(paths(manifest(entry('a', { recordedAt: 'yesterday' })))).toEqual(['clips[0].recordedAt']);
    const bad = entry('a');
    bad.files[0]!.sha256 = 'XYZ';
    expect(paths(manifest(bad))).toEqual(['clips[0].files[0].sha256']);
    expect(paths({ ...manifest(entry('a')), version: 2 })).toEqual(['version']);
  });

  it('enforces the budget per file and per still', () => {
    const big = entry('a');
    big.files[1]!.bytes = CLIP_BUDGET_BYTES + 1;
    expect(issues(manifest(big))).toEqual([{ path: 'clips[0].files[1].bytes', message: `${CLIP_BUDGET_BYTES + 1} bytes is over the clip budget of ${CLIP_BUDGET_BYTES}` }]);
    expect(paths(manifest(entry('a')), { budgetBytes: 150_000 })).toEqual(['clips[0].files[0].bytes', 'clips[0].files[1].bytes']);
    const heavyStill = entry('a');
    heavyStill.still.bytes = CLIP_STILL_BUDGET_BYTES + 1;
    expect(paths(manifest(heavyStill))).toEqual(['clips[0].still.bytes']);
  });

  it('wants each file typed by its format, MP4 before WebM, one per format, in the game’s own folder', () => {
    const mistyped = entry('a');
    mistyped.files[0]!.type = 'video/mp4';
    expect(paths(manifest(mistyped))).toEqual(['clips[0].files[0].type']);
    const swapped = entry('a');
    swapped.files.reverse();
    expect(paths(manifest(swapped))).toEqual(['clips[0].files']);
    const twice = entry('a', { files: [entry('a').files[0]!, entry('a').files[0]!] });
    expect(paths(manifest(twice))).toEqual(['clips[0].files[1].url']);
    const elsewhere = entry('a', { files: [entry('b').files[0]!] });
    expect(paths(manifest(elsewhere))).toEqual(['clips[0].files[0].url']);
    expect(paths(manifest(entry('a', { files: [{ ...entry('a').files[0]!, url: '/catalog/assets/a/preview.mov' }] })))).toEqual(['clips[0].files[0].url']);
  });

  it('keeps the window after the first frame, inside the take and as long as the clip', () => {
    expect(paths(manifest(entry('a', { window: { from: -0.5, to: 6.5 } })))).toEqual(['clips[0].window.from']);
    expect(paths(manifest(entry('a', { window: { from: 3, to: 9 } })))).toEqual(['clips[0].window']);
    expect(paths(manifest(entry('a', { window: { from: 3.02, to: 10 } }))), 'a frame off is fine').toEqual([]);
    expect(paths(manifest(entry('a', { window: { from: 15, to: 22 } })))).toEqual(['clips[0].window.to']);
  });

  it('covers the catalog exactly once when given its ids', () => {
    expect(issues(manifest(entry('a')), { ids: ['a', 'b'] })).toEqual([{ path: 'clips', message: 'no clip for "b"' }]);
    expect(paths(manifest(entry('a'), entry('c')), { ids: ['a'] })).toEqual(['clips[1].id']);
    expect(paths(manifest(entry('a'), entry('a')), { ids: ['a'] })).toEqual(['clips[1].id']);
  });
});

describe('a gated catalog’s clip manifest (the deck media step)', () => {
  it('takes the decks’ files in their own folder under the gated assets, and nothing else', () => {
    const at = (id: string) => `/catalog/v2/assets/${id}/`;
    const deck = (id: string): ClipEntry => {
      const base = entry(id);
      return { ...base, files: base.files.map((f) => ({ ...f, url: f.url.replace('/catalog/assets/', '/catalog/v2/assets/') })), still: { ...base.still, url: `${at(id)}preview.webp` } };
    };
    expect(issues(manifest(deck('puff-flyer')), { ids: ['puff-flyer'], assets: '/catalog/v2/assets/' })).toEqual([]);
    expect(paths(manifest(deck('puff-flyer')), { ids: ['puff-flyer'] })).toEqual(['clips[0].files[0].url', 'clips[0].files[1].url', 'clips[0].still.url']);
    expect(paths(manifest(entry('puff-flyer')), { assets: '/catalog/v2/assets/' })).toEqual(['clips[0].files[0].url', 'clips[0].files[1].url', 'clips[0].still.url']);
    const outside = deck('puff-flyer');
    outside.still = { ...outside.still, url: '/catalog/v2/elsewhere/preview.webp' };
    expect(paths(manifest(outside), { assets: '/catalog/v2/assets/' })).toContain('clips[0].still.url');
  });
});
