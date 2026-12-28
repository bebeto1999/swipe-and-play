/**
 * The studio keeps copies of the review's names (apps/studio/src/studio/publish.ts: C:\mMiner has no
 * @sap/shared) and its own listing check (sapListingChecks in packages/mminer/src/export/swipeandplay.ts,
 * the publish screen's). The mMiner session asked (2026-12-08) for this side to hold them equal, as
 * sdk:check does for the SDK: a change to packages/shared/src/reviews.ts, names.ts or the review's
 * listingReasons fails here instead of drifting.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AT_NAME_PATTERN, DESCRIPTION_LINES_MAX, DESCRIPTION_MAX, EMAIL_PATTERN, LINK_PATTERNS, NEW_CREATOR_DAYS, PHONE_PATTERN, REVIEWS_PATH, REVIEWS_PER_DAY,
  REVIEWS_PER_DAY_NEW, REVIEW_MAX_BYTES, REVIEW_REASONS, REVIEW_REPLACES_FIELD, REVIEW_STATUSES, STUDIO_GAME_ID_PATTERN, descriptionProblems, fitDescription, tidyDescription,
} from '@sap/shared';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import { NAME_POLICY } from '@sap/shared/names';
import * as engineDescription from '@sap/mminer/export/description';
import { newProject } from '@sap/mminer/core/defaults';
import type { FeedCategory, FeedMood, Project } from '@sap/mminer/core/schema';
import { sapReviewManifest } from '@sap/mminer/export/sap-review';
import { sapListing, sapListingChecks } from '@sap/mminer/export/swipeandplay';
import { FR } from '../../../apps/studio/src/i18n/fr';
import * as studio from '../../../apps/studio/src/studio/publish';
import { DESCRIPTION_WHERE, NO_END_TEXT, REMIX_EMPTY_TEXT, REMIX_UNREAD_TEXT, VOICE_TOO_LONG_TEXT, VOICE_WHERE, listingReasons, wordReasons } from './review';

/** Descriptions both copies of the rule must answer alike (`@sap/shared` descriptions.ts and the engine's export/description.ts). */
const DESCRIPTION_CASES: string[] = [
  '', '   ', 'Hop the logs.', '  Hop   the\tlogs.  ', 'One\r\n\r\ntwo', 'One\ntwo\nthree', 'x'.repeat(120), 'x'.repeat(121), '🔥'.repeat(120), '🔥'.repeat(121),
  'Bell\u0007', 'C1 \u0085', 'see https://example.org', 'www.example.org', 'mygames.com', 'mygames dot com', 'kid@example.org', 'kid (at) mail (dot) org',
  'Call 555 123 4567', 'Beat 1,000,000 points', 'Made by @sam_plays', 'kid@mail', 'Merge twins up to 2048.',
  'Steer a tiny glowing comet through a field of asteroids, collect stardust to grow your tail, and dodge the black holes that pull you in.',
  'Line one\nline two\nline three is cut off', 'x'.repeat(300),
];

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
    // Game updates (2026-12-14): the form field that names the game an update replaces, and a game id's shape.
    expect(studio.REVIEW_REPLACES_FIELD).toBe(REVIEW_REPLACES_FIELD);
    expect(studio.GAME_ID.source).toBe(STUDIO_GAME_ID_PATTERN.source);
  });
});

describe("the publish screen's listing check and the review's", () => {
  const project = (name: string, feed: { category?: string; moods?: string[]; length?: string; description?: string }): Project => {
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

  // 2026-12-09: the description rides in the listing; the studio refuses what the review would (its words aside).
  const described = (description: string) => project('Sky Hop', { category: 'runner', description });
  it.each(DESCRIPTION_CASES)('agree on the description %j', (text) => {
    const p = described(text);
    expect(sapListingChecks(p).length === 0).toBe(listingReasons('Sky Hop', sapListing(p)).length === 0);
  });
});


describe("the studio's copy of the description rule", () => {
  it('has the same limits and patterns as @sap/shared', () => {
    expect(engineDescription.DESCRIPTION_MAX).toBe(DESCRIPTION_MAX);
    expect(engineDescription.DESCRIPTION_LINES_MAX).toBe(DESCRIPTION_LINES_MAX);
    expect(engineDescription.LINK_PATTERNS.map((r) => r.source)).toEqual(LINK_PATTERNS.map((r) => r.source));
    expect(engineDescription.EMAIL_PATTERN.source).toBe(EMAIL_PATTERN.source);
    expect(engineDescription.PHONE_PATTERN.source).toBe(PHONE_PATTERN.source);
    expect(engineDescription.AT_NAME_PATTERN.source).toBe(AT_NAME_PATTERN.source);
  });

  it.each(DESCRIPTION_CASES)('tidies, checks and fits %j alike', (text) => {
    expect(engineDescription.tidyDescription(text)).toBe(tidyDescription(text));
    expect(engineDescription.descriptionProblems(text)).toEqual(descriptionProblems(text));
    expect(engineDescription.descriptionProblems(tidyDescription(text))).toEqual(descriptionProblems(tidyDescription(text)));
    expect(engineDescription.fitDescription(text)).toBe(fitDescription(text));
  });
});

/** 2026-12-28: what a refused creator reads in French. The review writes in English, so a sentence it gains needs its French in the studio's list. */
describe("the review's reasons, in the studio's French", () => {
  afterEach(() => setLanguage('en'));
  const inFrench = (r: studio.ReviewRefusal): string => { setLanguage('fr', readyWords(FR)); return studio.reasonWords(r); };
  const ENGLISH = /\b(the|and|from|is|was|not|its|with|this|by|of)\b/i;
  /** The sentences a file puts in a refusal, as it writes them, each value a stand-in. */
  const sentences = (path: string): string[] => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    return [...source.matchAll(/\btext: (?:'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g)]
      .map((m) => (m[1] ?? m[2]!).replace(/\\'/g, "'").replace(/\$\{bad\}/, 'uses eval').replace(/\$\{\(e as Error\)\.message\}/, 'x1').replace(/\$\{(?:[^{}'`]|'[^']*')*\}/g, '7'));
  };

  it('has every sentence of the build check and of the review', () => {
    const all = [...sentences('../../../packages/mminer/src/export/sap-verify.ts'), ...sentences('./review.ts'), ...sentences('./worker.ts'), NO_END_TEXT];
    expect(all.length).toBeGreaterThan(20);
    expect(all).toContain('Built by mMiner 7, checked by 7: reload the studio and publish again.');
    expect(all.map((text) => inFrench({ reason: 'build', text })).filter((said) => ENGLISH.test(said))).toEqual([]);
    expect(inFrench({ reason: 'build', text: NO_END_TEXT })).toMatch(/^Le jeu envoyé\s: Le jeu n’a pas de fin\./);
    for (const text of [REMIX_EMPTY_TEXT, REMIX_UNREAD_TEXT]) expect(inFrench({ reason: 'remix', text })).not.toMatch(ENGLISH);
    for (const where of Object.values(VOICE_WHERE)) {
      expect(inFrench({ reason: 'voice', text: where })).toMatch(/accepté\s: le son d[ue]/);
      expect(inFrench({ reason: 'build', text: `${VOICE_TOO_LONG_TEXT} (${where})` })).not.toMatch(ENGLISH);
    }
  });

  it('says where the words were found, and keeps the names the creator gave', async () => {
    const p = newProject('Sky Hop', '2d');
    const scene = p.scenes[0]!;
    scene.name = 'The Cave';
    scene.objects[0]!.name = 'Coin';
    scene.objects[0]!.text = { text: 'one' } as never;
    scene.rules.push({ id: 'r', on: true, name: 'Big win', when: [], then: [{ type: 'popText', params: { text: 'two' } }] });
    p.screens.push({ id: 's', name: 'Intro', kind: 'overlay', elements: [{ id: 'e1', type: 'text', text: 'three' }, { id: 'e2', type: 'button', text: 'four' }] } as never);
    p.variables.push({ id: 'v', name: 'mood', value: 'five' } as never);
    p.remix = { of: 'fox', line: 'six' };
    const { texts } = await sapReviewManifest(p, { assets: {} });
    const places = [...texts.map((t) => t.where), 'script Boss', DESCRIPTION_WHERE];
    expect(wordReasons('Sky Hop', [{ where: 'script Boss', text: 'shit' }], [])).toEqual([{ reason: 'words', text: 'script Boss' }]);
    const said = places.map((text) => inFrench({ reason: 'words', text }).replace(/^Des mots que le fil n’accepte pas, dans (.*)\. Change-les\.$/, '$1'));
    expect(said).toEqual([
      'le titre', 'tes mots pour la fin d’une partie', 'l’écran Intro', 'un bouton de l’écran Intro', 'le texte de Coin (scène The Cave)', 'la règle Big win (scène The Cave)', 'la variable mood', 'le script Boss', 'la description',
    ]);
    expect(inFrench({ reason: 'picture', text: 'assets/a_1.glb (picture 2)' })).toContain('assets/a_1.glb (image 2)');
  });
});
