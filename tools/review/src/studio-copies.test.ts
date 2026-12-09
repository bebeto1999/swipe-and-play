/**
 * The studio keeps copies of the review's names (apps/studio/src/studio/publish.ts: C:\mMiner has no
 * @sap/shared) and its own listing check (sapListingChecks in packages/mminer/src/export/swipeandplay.ts,
 * the publish screen's). The mMiner session asked (2026-12-08) for this side to hold them equal, as
 * sdk:check does for the SDK: a change to packages/shared/src/reviews.ts, names.ts or the review's
 * listingReasons fails here instead of drifting.
 */
import { describe, expect, it } from 'vitest';
import { NEW_CREATOR_DAYS, REVIEWS_PATH, REVIEWS_PER_DAY, REVIEWS_PER_DAY_NEW, REVIEW_MAX_BYTES, REVIEW_REASONS, REVIEW_STATUSES } from '@sap/shared';
import { NAME_POLICY } from '@sap/shared/names';
import { newProject } from '@sap/mminer/core/defaults';
import type { FeedCategory, FeedMood, Project } from '@sap/mminer/core/schema';
import { sapListing, sapListingChecks } from '@sap/mminer/export/swipeandplay';
import * as studio from '../../../apps/studio/src/studio/publish';
import { listingReasons } from './review';

describe("the studio's copies of the review's names", () => {
  it('are the same values as @sap/shared', () => {
    expect(studio.REVIEWS_PATH).toBe(REVIEWS_PATH);
    expect(studio.REVIEW_MAX_BYTES).toBe(REVIEW_MAX_BYTES);
    expect(studio.REVIEWS_PER_DAY).toBe(REVIEWS_PER_DAY);
    expect(studio.REVIEWS_PER_DAY_NEW).toBe(REVIEWS_PER_DAY_NEW);
    expect(studio.NEW_CREATOR_DAYS).toBe(NEW_CREATOR_DAYS);
    expect([...studio.REVIEW_STATUSES]).toEqual([...REVIEW_STATUSES]);
    expect([...studio.REVIEW_REASONS]).toEqual([...REVIEW_REASONS]);
    expect(studio.NAME_POLICY).toBe(NAME_POLICY);
  });
});

describe("the publish screen's listing check and the review's", () => {
  const project = (name: string, feed: { category?: string; moods?: string[]; length?: string }): Project => {
    const p = newProject(name, '2d');
    p.settings.feed = { ...(p.settings.feed ?? {}), ...feed } as typeof p.settings.feed;
    return p;
  };
  const cases: Array<[string, Project]> = [
    ['a complete listing', project('Sky Hop', { category: 'runner', moods: ['chill'], length: 'short' })],
    ['no category (a new project)', project('Sky Hop', {})],
    ['an unknown category', project('Sky Hop', { category: 'puzzle' })],
    ['a title of 60', project('x'.repeat(60), { category: 'quiz' })],
    ['a title of 61', project('x'.repeat(61), { category: 'quiz' })],
    ['a title with a line break', project('Sky\nHop', { category: 'quiz' })],
    ['three moods', project('Sky Hop', { category: 'story', moods: ['chill', 'aim', 'silly'] satisfies FeedMood[] })],
    ['a mood twice', project('Sky Hop', { category: 'story', moods: ['chill', 'chill'] })],
    ['an unknown mood', project('Sky Hop', { category: 'story', moods: ['sleepy'] })],
    ['medium', project('Sky Hop', { category: 'timing' satisfies FeedCategory, length: 'medium' })],
    ['an unknown length', project('Sky Hop', { category: 'timing', length: 'long' })],
  ];
  it.each(cases)('agree on %s', (_, p) => {
    const listing = sapListing(p);
    const studioOk = sapListingChecks(p).length === 0;
    const reviewOk = listingReasons(listing.title, listing).length === 0;
    expect(studioOk).toBe(reviewOk);
  });
  it('pass a complete listing and refuse a new project', () => {
    expect(sapListingChecks(cases[0]![1])).toEqual([]);
    expect(listingReasons('Sky Hop', sapListing(cases[1]![1])).map((r) => r.reason)).toEqual(['build']);
  });
});
