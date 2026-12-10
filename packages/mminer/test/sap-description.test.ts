/**
 * A game's description in the Swipe & Play feed (2026-12-09): it rides in the feed settings, goes into the listing
 * (swipeandplay.json) tidied, is checked before Publish like the title, and a game without one builds as before.
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { newProject } from '../src/core/defaults';
import type { Project } from '../src/core/schema';
import { DESCRIPTION_MAX, descriptionProblems, fitDescription, tidyDescription } from '../src/export/description';
import { packSap, sapListing, sapListingChecks } from '../src/export/swipeandplay';

function listed(description?: string): Project {
  const p = newProject('Tap Tower', '2d');
  p.settings.feed = { category: 'timing', moods: ['chill'], length: 'short', ...(description === undefined ? {} : { description }) };
  return p;
}
const texts = (p: Project) => sapListingChecks(p).map((c) => c.text);

describe('the description in the listing', () => {
  it('rides in the listing tidied, after the title; none and blank leave it out', () => {
    expect(sapListing(listed('  Stack the slabs   as high\r\nas you can.  ')).description).toBe('Stack the slabs as high\nas you can.');
    expect(Object.keys(sapListing(listed('Stack it.'))).slice(0, 3)).toEqual(['id', 'title', 'description']);
    expect('description' in sapListing(listed())).toBe(false);
    expect('description' in sapListing(listed(''))).toBe(false);
    expect('description' in sapListing(listed(' \n '))).toBe(false);
  });

  it('a game without a description builds the listing it had before', async () => {
    const parts = { runtime: 'window.mminer={};', sdk: 'window.SAP={};', assets: {} };
    const before = JSON.parse(strFromU8(unzipSync(packSap(listed(), parts).zip)['swipeandplay.json']!)) as Record<string, unknown>;
    expect(Object.keys(before)).toEqual(['id', 'title', 'length', 'moods', 'category', 'needsVerticalInput', 'engine', 'sdk']);
    const withOne = JSON.parse(strFromU8(unzipSync(packSap(listed('Stack it high.'), parts).zip)['swipeandplay.json']!)) as Record<string, unknown>;
    expect(withOne.description).toBe('Stack it high.');
  });

  it('is checked before Publish: 120 characters, two lines, nothing hidden, no link, email or phone', () => {
    expect(texts(listed('x'.repeat(DESCRIPTION_MAX)))).toEqual([]);
    expect(texts(listed('One line\nand a second'))).toEqual([]);
    expect(texts(listed('x'.repeat(DESCRIPTION_MAX + 1)))).toEqual(['The description is 121 characters; the feed takes 120 at most.']);
    expect(texts(listed('One\ntwo\nthree'))).toEqual(['The description has more than two lines: keep it to one or two.']);
    expect(texts(listed('Bell\u0007'))).toEqual(['The description has a hidden character. Type it again.']);
    expect(texts(listed('More at mygames.com'))).toEqual(['The description has a link: take it out.']);
    expect(texts(listed('Call 555 123 4567'))).toEqual(['The description has a phone number: take it out.']);
    expect(sapListingChecks(listed('x'.repeat(200))).every((c) => c.level === 'error')).toBe(true);
  });

  it('a pitch is fitted to the rule', () => {
    const pitch = 'Guide a sleepy owl through a forest of glowing lanterns, collect fireflies for light, and land on the old oak before the dawn wakes everyone.';
    const fit = fitDescription(pitch);
    expect([...fit].length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(descriptionProblems(fit)).toEqual([]);
    expect(fit.endsWith('…')).toBe(true);
    expect(tidyDescription(fit)).toBe(fit);
  });
});
