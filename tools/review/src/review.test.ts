/**
 * The automated review (src/review.ts): every engine example passes as the studio builds it, for a
 * publisher of 16 and over and one of 13 to 15; a changed build, bad words, another game's name and each
 * picture rule are refused with the right reason; a screening that cannot answer is an error, not a refusal.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8 } from 'fflate';
import sharp from 'sharp';
import { newAsset, newProject, newScript } from '@sap/mminer/core/defaults';
import type { Project, SceneObject } from '@sap/mminer/core/schema';
import { usedAssetIds } from '@sap/mminer/export/assets';
import { assembleSapFiles, projectForFeed } from '@sap/mminer/export/swipeandplay';
import { EXAMPLES } from '@sap/mminer/examples';
import { READINESS_IDS, READY_MAX_BYTES, readiness, readinessRecord } from '@sap/mminer/export/readiness';
import { NO_END_TEXT, listingReasons, parseBody, readinessOf, reviewBuild, tidyReasons, wordReasons, type PhotoScreen, type ReviewOptions } from './review';
import { repoInputs } from './inputs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const mediaFile = (url: string) => `${REPO}packages/mminer/media/${url.replace(/^\.?\//, '')}`;
const INPUTS = repoInputs(REPO);
const RUNTIME_URL = [...INPUTS.runtimes].sort().at(-1) ?? '';

const clean: PhotoScreen = { approved: true, person: false };
const options = (band: ReviewOptions['band'], screen: (bytes: Uint8Array) => PhotoScreen = () => clean): ReviewOptions => ({ ...INPUTS, band, screen: async (photo) => screen(photo.bytes) });

function shippedBytes(project: Project): Record<string, Uint8Array> {
  const p = projectForFeed(project);
  const used = usedAssetIds(p);
  const out: Record<string, Uint8Array> = {};
  for (const a of p.assets) {
    const url = a.meta.url;
    if (!used.has(a.id) || typeof url !== 'string') continue;
    const file = mediaFile(url);
    if (existsSync(file)) out[a.id] = new Uint8Array(readFileSync(file));
  }
  return out;
}

const build = (p: Project, assets: Record<string, Uint8Array>) => assembleSapFiles(p, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets });
const png = async (w: number, h: number, r = 200) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 80, b: 40 } } }).png().toBuffer());

/**
 * A new studio project with the category its creator picks at publish (a new project has none) and, unless `ends` is
 * false, an end to its run (2026-12-14: a game with no end is refused; a new project has none either).
 */
function studioProject(name: string, category: 'runner' | null = 'runner', ends = true): Project {
  const p = newProject(name, '2d');
  if (category) p.settings.feed = { ...(p.settings.feed ?? {}), category };
  if (ends) p.scripts.push(newScript('Finish', 'ai', 'behaviour("Finish", { update() { if (this.game.time > 60) this.game.feed.over(); } });'));
  return p;
}

/** A studio game with one own picture, used as `use` says (a face, or a sprite). */
async function gameWithPicture(use: 'face' | 'sprite', name = 'Picnic Dash'): Promise<Record<string, Uint8Array>> {
  const p = studioProject(name);
  const photo = newAsset('My picture', 'image', 'import', 0, { width: 64, height: 48 });
  photo.mime = 'image/png';
  photo.blobKey = 'b1';
  p.assets.push(photo);
  const scene = p.scenes[0]!;
  const base = scene.objects[0]!;
  const extra: Partial<SceneObject> = use === 'face'
    ? { character: { preset: 'kid', face: photo.id } as unknown as SceneObject['character'] }
    : { sprite: { asset: photo.id, width: 1, height: 1 } as SceneObject['sprite'] };
  scene.objects.push({ ...base, id: 'h1', name: 'Hero', tags: [], ...extra } as SceneObject);
  return build(p, { [photo.id]: await png(64, 48) });
}

/** A studio game with no own picture and one script line players read. */
function gameWithWords(title: string, line: string, category: 'runner' | null = 'runner'): Record<string, Uint8Array> {
  const p = studioProject(title, category);
  p.scripts.push(newScript('Cheer', 'ai', `behaviour("Cheer", { start() { this.game.popText(${JSON.stringify(line)}, this.entity); } });`));
  return build(p, {});
}

const reasonsOf = (outcome: Awaited<ReturnType<typeof reviewBuild>>) => (outcome.verdict === 'refused' ? outcome.reasons.map((r) => r.reason) : outcome.verdict);

describe('the automated review', () => {
  it('publishes every engine example as the studio builds it, for 16 and over and for 13 to 15', async () => {
    for (const e of EXAMPLES) {
      const ex = e.make();
      const files = build(ex, shippedBytes(ex));
      for (const band of ['adult', 'teen'] as const) {
        const outcome = await reviewBuild(files, options(band, () => { throw new Error('no own picture to screen'); }));
        expect(outcome.verdict === 'refused' ? outcome.reasons : outcome.verdict, `${e.id} (${band})`).toBe('published');
        if (outcome.verdict === 'published') {
          expect(outcome.listing.runtime).toBe(RUNTIME_URL);
          expect(outcome.title).toBe(ex.name);
        }
      }
    }
  }, 600_000);

  it('refuses a build changed after the studio made it, without screening a picture', async () => {
    const files = await gameWithPicture('sprite');
    let screened = 0;
    const changed = { ...files, 'game.js': strToU8(`${strFromU8(files['game.js']!)}fetch("https://example.com/");\n`) };
    const outcome = await reviewBuild(changed, options('adult', () => { screened += 1; return clean; }));
    expect(reasonsOf(outcome)).toEqual(['build']);
    expect(screened).toBe(0);
    expect(reasonsOf(await reviewBuild({ ...files, 'evil.js': strToU8('alert(1)') }, options('adult')))).toEqual(['build']);
  });

  it('refuses a script that would escape its function, and never runs it', async () => {
    const p = studioProject('Escape');
    (globalThis as { escaped?: boolean }).escaped = false;
    p.scripts.push(newScript('Sneak', 'developer', '}, [globalThis.escaped = true]: 0, x: function () {'));
    const outcome = await reviewBuild(build(p, {}), options('adult'));
    expect(reasonsOf(outcome)).toContain('build');
    expect((globalThis as { escaped?: boolean }).escaped).toBe(false);
    expect(parseBody('return 1;')).toBeNull();
    expect(parseBody('}, x: function () {')).toEqual(expect.any(String));
  });

  it('refuses bad words and another game\'s name, in the title and in the game', async () => {
    expect(reasonsOf(await reviewBuild(gameWithWords('Shit Runner', 'Go!'), options('adult')))).toEqual(['title']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Flappy Bird', 'Go!'), options('adult')))).toEqual(['title']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'add me on snapchat'), options('adult')))).toEqual(['words']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'You are a bitch'), options('adult')))).toEqual(['words']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'Help Mario jump'), options('adult')))).toEqual(['name']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'Well done!'), options('teen')))).toBe('published');
  });

  it('holds script strings to words, links and emails only (a level written in digits is not a phone number)', () => {
    expect(wordReasons('Sky Hop', [], [{ where: 'script Level', text: '0011001100110011' }, { where: 'script Level', text: 'G.111111111.G' }, { where: 'script Level', text: '.S....w.cc..E.' }])).toEqual([]);
    expect(wordReasons('Sky Hop', [], [{ where: 'script Level', text: 'see https://example.com' }])).toEqual([{ reason: 'words', text: 'script Level' }]);
    expect(wordReasons('Sky Hop', [{ where: 'ui text', text: 'call 0612345678' }], [])).toEqual([{ reason: 'words', text: 'ui text' }]);
  });

  it('takes a face photo only from 16 and over, screened', async () => {
    const face = await gameWithPicture('face');
    expect(reasonsOf(await reviewBuild(face, options('adult', () => ({ approved: true, person: true }))))).toBe('published');
    let screened = 0;
    const teen = await reviewBuild(face, options('teen', () => { screened += 1; return clean; }));
    expect(reasonsOf(teen)).toEqual(['face']);
    expect(screened).toBe(0);
    expect(reasonsOf(await reviewBuild(face, options('adult', () => ({ approved: false, person: true }))))).toEqual(['picture']);
  });

  it('screens every other own picture: refused when it does not pass, and under 16 when it shows a person', async () => {
    const sprite = await gameWithPicture('sprite');
    expect(reasonsOf(await reviewBuild(sprite, options('teen')))).toBe('published');
    expect(reasonsOf(await reviewBuild(sprite, options('adult', () => ({ approved: false, person: false }))))).toEqual(['picture']);
    expect(reasonsOf(await reviewBuild(sprite, options('teen', () => ({ approved: true, person: true }))))).toEqual(['person']);
    expect(reasonsOf(await reviewBuild(sprite, options('adult', () => ({ approved: true, person: true }))))).toBe('published');
  });

  it('ends in error, not a refusal, when the screening cannot answer', async () => {
    const outcome = await reviewBuild(await gameWithPicture('sprite'), options('adult', () => { throw new Error('model busy'); }));
    expect(outcome.verdict).toBe('error');
  });

  it('wants what the feed shows a game by: a title of at most 60, a category, known moods, a length', async () => {
    const listing = { id: 'x', title: 'Sky Hop', length: 'short', moods: ['chill'], category: 'runner', needsVerticalInput: false, engine: 'mMiner 0.1.0', sdk: '1' } as const;
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'] })).toEqual([]);
    expect(listingReasons('x'.repeat(61), { ...listing, moods: ['chill'] }).map((r) => r.reason)).toEqual(['title']);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill'], category: undefined }).map((r) => r.reason)).toEqual(['build']);
    expect(listingReasons('Sky Hop', { ...listing, moods: ['chill', 'chill'] }).map((r) => r.reason)).toEqual(['build']);
    // A new studio project has no category: refused until its creator picks one.
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'Go!', null), options('adult')))).toEqual(['build']);
    expect(reasonsOf(await reviewBuild(gameWithWords('Sky Hop', 'Go!'), options('adult')))).toBe('published');
  });

  it('works out a published game\'s readiness from its build (advice: a game that is not ready is still published)', async () => {
    const ex = EXAMPLES[0]!.make();
    const files = build(ex, shippedBytes(ex));
    const outcome = await reviewBuild(files, options('adult'));
    expect(outcome.verdict).toBe('published');
    const bytes = Object.values(files).reduce((n, b) => n + b.byteLength, 0);
    if (outcome.verdict === 'published') expect(outcome.readiness).toEqual(readinessRecord(readiness(projectForFeed(ex), { bytes })));

    // A bare new game with only an end: no sound, no score, nothing that says what to do, the default title, no cover. Published all the same.
    const bare = await reviewBuild(build(studioProject('My game'), {}), options('teen'));
    expect(bare.verdict).toBe('published');
    if (bare.verdict === 'published') {
      expect(bare.readiness).toMatchObject({ passed: false, score: 29 });
      expect(bare.readiness!.checks).toEqual(READINESS_IDS.map((id) => ({ id, ok: id === 'light' || id === 'portrait' })));
    }
    // Refused builds carry none; a build without a project has none.
    expect('readiness' in (await reviewBuild(gameWithWords('Shit Runner', 'Go!'), options('adult')))).toBe(false);
    expect(readinessOf(null, files)).toBeNull();
    // The build's real bytes decide "loads light".
    expect(readinessOf(ex, { 'big.bin': new Uint8Array(READY_MAX_BYTES + 1) })!.checks.find((c) => c.id === 'light')!.ok).toBe(false);
  });

  it('refuses a game that never ends (2026-12-14: the one readiness point that is required), in plain words, without screening a picture', async () => {
    let screened = 0;
    const outcome = await reviewBuild(build(studioProject('Endless Hop', 'runner', false), {}), options('adult', () => { screened += 1; return clean; }));
    expect(outcome).toEqual({ verdict: 'refused', title: 'Endless Hop', reasons: [{ reason: 'build', text: NO_END_TEXT }] });
    expect(screened).toBe(0);
    // Plain words for the creator: no code names.
    expect(NO_END_TEXT).not.toMatch(/feed\.|over\(|endRun|game\./);
    // The same game with an end passes.
    expect((await reviewBuild(build(studioProject('Endless Hop'), {}), options('adult'))).verdict).toBe('published');
  });

  it('keeps reasons short: each once, cut, at most 20', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ reason: 'words' as const, text: `line ${i} ${'x'.repeat(300)}` }));
    const tidy = tidyReasons([{ reason: 'title' }, { reason: 'title' }, ...many]);
    expect(tidy).toHaveLength(20);
    expect(tidy[0]).toEqual({ reason: 'title' });
    expect(tidy[1]!.text!.length).toBe(200);
  });
});
