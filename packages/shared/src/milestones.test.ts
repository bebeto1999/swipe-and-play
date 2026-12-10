import { describe, expect, it } from 'vitest';
import { MILESTONE_STEPS, milestoneKey, milestoneLine, milestoneNumber, parseMilestone } from './milestones';
import { parseGameRecord, parseWeekBoard } from './records';

describe('creator milestones (part 4b)', () => {
  it('has the steps the server checks', () => {
    expect([...MILESTONE_STEPS]).toEqual([100, 1000, 10000]);
    expect(milestoneNumber(1000)).toBe('1,000');
    expect(milestoneNumber(10000)).toBe('10,000');
  });

  it('says a row in plain words', () => {
    expect(milestoneLine({ kind: 'plays', step: 1000, title: 'Hoop Hero' })).toBe('Your game Hoop Hero reached 1,000 plays');
    expect(milestoneLine({ kind: 'followers', step: 100, title: null })).toBe('You reached 100 followers');
  });

  it('reads my_creator_activity rows of kind milestone, and only the ones that read', () => {
    expect(parseMilestone({ kind: 'milestone', milestone: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: '2026-12-09T10:00:00Z' })).toEqual({
      kind: 'plays',
      step: 1000,
      game: 'hoop',
      title: 'Hoop Hero',
      at: Date.parse('2026-12-09T10:00:00Z'),
    });
    expect(parseMilestone({ kind: 'milestone', milestone: 'followers', step: 100, game: null, title: null, at: '2026-12-09T10:00:00Z' })).toMatchObject({ kind: 'followers', game: null, title: null });
    // Wrong steps and kinds, a plays row without its game, a bad time, another kind of row: none.
    expect(parseMilestone({ kind: 'milestone', milestone: 'plays', step: 500, game: 'hoop', title: 'Hoop', at: '2026-12-09T10:00:00Z' })).toBeNull();
    expect(parseMilestone({ kind: 'milestone', milestone: 'likes', step: 100, at: '2026-12-09T10:00:00Z' })).toBeNull();
    expect(parseMilestone({ kind: 'milestone', milestone: 'plays', step: 100, game: null, title: null, at: '2026-12-09T10:00:00Z' })).toBeNull();
    expect(parseMilestone({ kind: 'milestone', milestone: 'followers', step: 100, at: 'soon' })).toBeNull();
    expect(parseMilestone({ kind: 'crown', milestone: 'followers', step: 100, at: '2026-12-09T10:00:00Z' })).toBeNull();
    expect(milestoneKey({ kind: 'plays', step: 100, game: 'hoop' })).toBe('plays:100:hoop');
  });
});

describe('faces on the bests and the week (part 4b)', () => {
  const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'a'.repeat(64)}.webp`;

  it('keeps a holder’s screened photo and badge, only with a handle', () => {
    const record = parseGameRecord({ game: 'hop', score: 900, handle: 'sam', avatar: 'star-pink', photo: PHOTO, verified: true, page: true, house: false, mine: false });
    expect(record?.holder).toEqual({ handle: 'sam', avatar: 'star-pink', photo: PHOTO, verified: true, page: true, house: false });
    // Not a screened picture's key: dropped (the drawn avatar shows).
    expect(parseGameRecord({ game: 'hop', score: 900, handle: 'sam', photo: 'https://example.com/me.png', verified: false, page: true, house: false, mine: false })?.holder).toEqual({ handle: 'sam', page: true, house: false });
    // No handle ("a player"): no face either.
    expect(parseGameRecord({ game: 'hop', score: 900, handle: null, photo: PHOTO, verified: true, house: false, mine: false })?.holder).toEqual({ handle: null, house: false });
  });

  it('keeps a place’s photo and badge', () => {
    const week = parseWeekBoard({ week: '2026-12-07', top: [{ place: 1, score: 50, handle: 'kim', avatar: 'moon-paper', photo: PHOTO, verified: true, mine: false }], mine: null });
    expect(week?.top[0]).toEqual({ place: 1, score: 50, handle: 'kim', avatar: 'moon-paper', photo: PHOTO, verified: true, mine: false });
  });
});
