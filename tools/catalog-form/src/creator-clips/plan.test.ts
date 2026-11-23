import { describe, expect, it } from 'vitest';
import { CLIP_TRIES, afterAttempt, backoffMs, clipOf, clipsDue, parseCreatorClipRows, picturesOf, type ClipFailure, type CreatorClipRow } from './plan';

// v1.2 step 1: the owner's clip recorder for creator games picks what to record (the pure planner).

const row = (id: string, publishedAt: string, preview: unknown = null): Record<string, unknown> => ({ id, template: 'runner', title: id, definition: { id, template: 'runner', assets: {} }, published_at: publishedAt, preview });
const CLIP = (id: string) => ({ poster: `creator/${id}/poster.0123abcd.webp`, clips: [`creator/${id}/preview.11111111.mp4`, `creator/${id}/preview.22222222.webm`], still: `creator/${id}/still.33333333.webp`, seconds: 7 });

describe('the creator clip planner (v1.2 step 1)', () => {
  const rows = parseCreatorClipRows([
    row('c-new', '2026-11-23T12:00:00Z', { poster: 'creator/c-new/poster.0123abcd.webp' }),
    row('c-old', '2026-11-23T10:00:00Z'),
    row('c-done', '2026-11-23T09:00:00Z', CLIP('c-done')),
    { id: 'broken' },
  ]);

  it('reads creator_games rows and picks the published games without a clip, the longest waiting first', () => {
    expect(rows.map((r) => r.id)).toEqual(['c-new', 'c-old', 'c-done']);
    expect(clipsDue(rows, new Map(), Date.now()).map((r) => r.id)).toEqual(['c-old', 'c-new']);
    expect(clipsDue(rows, new Map(), Date.now(), 1).map((r) => r.id)).toEqual(['c-old']);
  });

  it('is idempotent: a recorded game is never due again, and the same pass over the same rows picks the same games', () => {
    const now = Date.now();
    expect(clipsDue(rows, new Map(), now)).toEqual(clipsDue(rows, new Map(), now));
    const recorded = rows.map((r): CreatorClipRow => (r.id === 'c-old' ? { ...r, media: { ...CLIP('c-old'), clip: 'creator/c-old/preview.22222222.webm' } } : r));
    expect(clipsDue(recorded, new Map(), now).map((r) => r.id)).toEqual(['c-new']);
  });

  it('backs off a failing version (10 minutes, doubling), gives it up after a few tries, and starts again when the game is published again', () => {
    const now = 1_000_000_000_000;
    let failures: Map<string, ClipFailure> = new Map();
    const old = rows.find((r) => r.id === 'c-old')!;
    failures = afterAttempt(failures, old, false, now);
    expect(failures.get('c-old')).toEqual({ publishedAt: old.publishedAt, count: 1, at: now });
    expect(clipsDue(rows, failures, now + backoffMs(1) - 1).map((r) => r.id)).toEqual(['c-new']);
    expect(clipsDue(rows, failures, now + backoffMs(1)).map((r) => r.id)).toEqual(['c-old', 'c-new']);
    expect(backoffMs(2)).toBe(2 * backoffMs(1));
    for (let i = 1; i < CLIP_TRIES; i += 1) failures = afterAttempt(failures, old, false, now);
    expect(clipsDue(rows, failures, now + 365 * 86_400_000).map((r) => r.id)).toEqual(['c-new']);
    const republished = { ...old, publishedAt: '2026-11-24T08:00:00Z' };
    expect(clipsDue([republished], failures, now).map((r) => r.id)).toEqual(['c-old']);
    expect(afterAttempt(failures, republished, false, now).get('c-old')?.count).toBe(1);
    expect(afterAttempt(failures, old, true, now).has('c-old')).toBe(false);
  });

  it('names the take’s files by their content under creator/<id>/ and lists the pictures the record page needs', () => {
    expect(clipOf('c-old', { mp4: 'a'.repeat(64), webm: 'b'.repeat(64), still: 'c'.repeat(64) })).toEqual({
      clips: ['creator/c-old/preview.aaaaaaaa.mp4', 'creator/c-old/preview.bbbbbbbb.webm'],
      still: 'creator/c-old/still.cccccccc.webp',
      seconds: 7,
    });
    const photo = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.webp`;
    expect(picturesOf({ assets: { runner: photo, obstacle: '/library/runner/obstacle/neon.svg' } })).toEqual([photo]);
  });
});
