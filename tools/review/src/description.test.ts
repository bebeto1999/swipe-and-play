/**
 * A game's description in the review (2026-12-09): the listing carries it (swipeandplay.json, rebuilt from the project);
 * its shape is the listing's check, its words go through the word screen and the names check as running text; a refusal
 * names the description, and a game with a good one is published with it.
 */
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { newProject } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';
import { assembleSapFiles } from '@sap/mminer/export/swipeandplay';
import { DESCRIPTION_WHERE, listingReasons, reviewBuild, wordReasons, type ReviewOptions } from './review';
import { repoInputs } from './inputs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const INPUTS = repoInputs(REPO);
const RUNTIME_URL = [...INPUTS.runtimes].sort().at(-1) ?? '';
const options: ReviewOptions = { ...INPUTS, band: 'teen', screen: async () => ({ approved: true, person: false }) };

function gameWith(description: string | undefined): Record<string, Uint8Array> {
  const p: Project = newProject('Sky Hop', '2d');
  p.settings.feed = { ...(p.settings.feed ?? {}), category: 'runner', ...(description === undefined ? {} : { description }) };
  // The game ends (2026-12-14: a game with no end is refused, whatever its description).
  p.scenes[0]!.rules.push({ id: 'end', on: true, when: [{ type: 'tap', params: { target: '*' } }], then: [{ type: 'endRun', params: {} }] });
  return assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets: {} });
}
const verdictOf = async (description: string | undefined) => {
  const outcome = await reviewBuild(gameWith(description), options);
  return outcome.verdict === 'refused' ? outcome.reasons : outcome.verdict === 'published' ? { published: outcome.listing.description ?? null } : outcome.verdict;
};

const listing = { id: 'x', title: 'Sky Hop', length: 'short', moods: ['chill'], category: 'runner', needsVerticalInput: false, engine: 'mMiner', sdk: '1' } as const;

describe('the review of a description', () => {
  it('publishes a game with a good description, or none, and keeps it in the listing', async () => {
    expect(await verdictOf('Hop from cloud to cloud.\nDon’t look down!')).toEqual({ published: 'Hop from cloud to cloud.\nDon’t look down!' });
    expect(await verdictOf(undefined)).toEqual({ published: null });
    expect(await verdictOf('')).toEqual({ published: null });
  });

  it('refuses rude words, a way to talk elsewhere and another game\'s name, naming the description', async () => {
    expect(await verdictOf('The shit hardest jumps')).toEqual([{ reason: 'words', text: DESCRIPTION_WHERE }]);
    expect(await verdictOf('Add me on snapchat for tips')).toEqual([{ reason: 'words', text: DESCRIPTION_WHERE }]);
    expect(await verdictOf('Made by @samplays')).toEqual([{ reason: 'words', text: DESCRIPTION_WHERE }]);
    expect(await verdictOf('Like Flappy Bird, but with frogs')).toEqual([{ reason: 'name', text: DESCRIPTION_WHERE }]);
    expect(await verdictOf('More levels at mygames.com')).toEqual([{ reason: 'words', text: DESCRIPTION_WHERE }]);
  });

  it('refuses a description past the rule as the listing\'s problem, in plain words', async () => {
    expect(await verdictOf('x'.repeat(121))).toEqual([{ reason: 'build', text: 'The description is too long: 120 characters at most.' }]);
    expect(await verdictOf('One\nTwo\nThree')).toEqual([{ reason: 'build', text: 'The description has more than two lines: keep it to one or two.' }]);
  });

  it('reads the names check as running text: a title-only name used as a word passes', () => {
    expect(wordReasons('Sky Hop', [], [], 'Walk through the portal to the next sky.')).toEqual([]);
    expect(wordReasons('Sky Hop', [], [], 'Hop like Mario')).toEqual([{ reason: 'name', text: DESCRIPTION_WHERE }]);
    expect(wordReasons('Sky Hop', [], [], '   ')).toEqual([]);
  });

  it('checks the listing\'s description: text, tidy, the rule', () => {
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], description: 'Hop the clouds.' })).toEqual([]);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'] })).toEqual([]);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], description: '' }).map((r) => r.reason)).toEqual(['build']);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], description: ' Hop ' }).map((r) => r.reason)).toEqual(['build']);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], description: 42 as unknown as string }).map((r) => r.reason)).toEqual(['build']);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], description: 'Call 555 123 4567' })).toEqual([{ reason: 'words', text: DESCRIPTION_WHERE }]);
  });
});
