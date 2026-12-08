/**
 * What Publish holds a game to before it sends it (sapListingChecks: the Swipe & Play review's listing
 * rules) and the feed zip's fixed bytes (the same project packs to the same zip, so the review finds it).
 */
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { newProject } from '../src/core/defaults';
import type { FeedMood, Project } from '../src/core/schema';
import { packSap, sapListingChecks, SAP_TITLE_MAX } from '../src/export/swipeandplay';
import { EXAMPLES } from '../src/examples';

function listed(): Project {
  const p = newProject('Tap Tower', '2d');
  p.settings.feed = { category: 'timing', moods: ['chill'], length: 'short' };
  return p;
}
const texts = (p: Project) => sapListingChecks(p).map((c) => c.text);

describe('Publish: the listing the review needs', () => {
  it('a listed game passes, and every check it makes is an error', () => {
    expect(sapListingChecks(listed())).toEqual([]);
    const p = newProject('', '2d');
    p.name = 'x'.repeat(61);
    p.settings.feed = { moods: ['chill', 'nope' as FeedMood] };
    expect(sapListingChecks(p).length).toBeGreaterThan(0);
    expect(sapListingChecks(p).every((c) => c.level === 'error')).toBe(true);
  });

  it('a new project has no category, and the review refuses a game without one', () => {
    const p = newProject('Fresh', '2d');
    expect(p.settings.feed?.category).toBeUndefined();
    expect(texts(p)).toEqual(['Pick what kind of game it is.']);
  });

  it('a title of 1 to 60 characters with no control characters', () => {
    const p = listed();
    p.name = 'x'.repeat(SAP_TITLE_MAX);
    expect(texts(p)).toEqual([]);
    p.name = 'x'.repeat(SAP_TITLE_MAX + 1);
    expect(texts(p)).toEqual(['The title is 61 characters; the feed takes 60 at most.']);
    p.name = `  ${'x'.repeat(SAP_TITLE_MAX)}  `;
    expect(texts(p)).toEqual([]);
    p.name = '   ';
    expect(texts(p)).toEqual(['Give the game a title.']);
    p.name = 'Two\nlines';
    expect(texts(p)).toEqual(['The title has a line break or another hidden character. Type it again on one line.']);
    p.name = 'Tab\there';
    expect(texts(p)).toHaveLength(1);
  });

  it('an empty name ships as "Game" (the listing\'s title), which passes', () => {
    const p = listed();
    p.name = '';
    expect(texts(p)).toEqual([]);
  });

  it('at most three known moods, each once; none is fine', () => {
    const p = listed();
    p.settings.feed!.moods = ['chill', 'aim', 'silly'];
    expect(texts(p)).toEqual([]);
    p.settings.feed!.moods = [];
    expect(texts(p)).toEqual([]);
    p.settings.feed!.moods = ['chill', 'chill'];
    expect(texts(p)).toEqual(['Pick at most three moods from the list.']);
    p.settings.feed!.moods = ['spooky' as FeedMood];
    expect(texts(p)).toEqual(['Pick at most three moods from the list.']);
  });

  it('a length of short or medium (unset ships as short)', () => {
    const p = listed();
    delete p.settings.feed!.length;
    expect(texts(p)).toEqual([]);
    p.settings.feed!.length = 'long' as 'short';
    expect(texts(p)).toEqual(['Pick how long a run is: short or medium.']);
  });

  it('a category from the feed\'s list', () => {
    const p = listed();
    p.settings.feed!.category = 'puzzle' as 'timing';
    expect(texts(p)).toEqual(['Pick what kind of game it is.']);
  });

  it('every example passes', () => {
    const bad = EXAMPLES.flatMap((e) => sapListingChecks(e.make()).map((c) => `${e.id}: ${c.text}`));
    expect(bad).toEqual([]);
  }, 120_000);
});

describe('Publish: one project, one zip', () => {
  const parts = { runtime: 'window.mminer={};', sdk: 'window.SAP={};', assets: {} };

  it('packs the same project to the same bytes, whenever it is packed', async () => {
    const p = listed();
    const a = packSap(p, parts).zip;
    await new Promise((r) => setTimeout(r, 2100)); // zip dates count in 2 s steps
    const b = packSap(p, parts).zip;
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(Object.keys(unzipSync(a))).toContain('game.js');
  }, 10_000);

  it('a changed project packs to other bytes', () => {
    const p = listed();
    const a = packSap(p, parts).zip;
    p.name = 'Tap Tower 2';
    expect(Buffer.from(a).equals(Buffer.from(packSap(p, parts).zip))).toBe(false);
  });
});
