import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOUSE_HANDLE, HOUSE_NAME, MOODS, THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildPosterFor } from './assets';
import { CATALOG_DEFINITIONS, CLIP_FILE, CLIP_PREVIEW, CLIP_SECONDS, EXTERNAL_DEFINITIONS, isExternalDefinition, type ExternalDefinition } from './definitions';
import { validateEntry } from './entry';
import { CatalogFormError, POSTER_FILE, buildCatalog, buildExternal, checkCatalog, clipFiles, missingRecorded, seedOf, strayFiles, writeCatalog } from './form';
import { MMINER_DEFINITIONS } from './mminer';

const fixture = (): ExternalDefinition => structuredClone(EXTERNAL_DEFINITIONS[0]!);
/** The Unity games (2026-12-25, `unity-games/`), and those of them played with taps or a hold, in the feed's normal swipe mode. */
const UNITY = ['glowcoil', 'slippyderby', 'chophop', 'noodlepup', 'skydip', 'octogoal', 'ropetroop', 'snowplop', 'toppletrain', 'clatterline', 'snugpot', 'whooshfish', 'zestyloop', 'ticktrot', 'crownswap', 'quartetto', 'bopalong', 'puzzle', 'nightswarm', 'tankbrawl', 'sneakylevel', 'gridiron', 'hauntedkeep', 'hillclimber', 'stuntbike', 'driveover', 'neonwave', 'beatcube', 'burgerstack', 'brickblitz', 'pinpull', 'idlemine', 'arrowhero', 'pizzarush', 'spicespill', 'foilfiesta', 'snakearena', 'hoopflick', 'swinghook', 'paintgrab', 'armymerge', 'hoproad', 'stacktower', 'helixfall', 'shelfsort', 'runner', 'snowoutpost', 'sunnyfarm', 'fruitdrop', 'trafficrush', 'doubleup', 'brainbits', 'quizduel', 'poursort', 'mahjongmatch', 'patience', 'wordwheel', 'fiveletters', 'numberplace', 'tiletrio', 'cleanshine', 'blockdrop', 'dakarrapide'];
const TAPPED = ['sneakylevel', 'hillclimber', 'chophop', 'skydip', 'ropetroop', 'toppletrain', 'whooshfish', 'driveover', 'neonwave', 'beatcube', 'burgerstack', 'pinpull', 'foilfiesta', 'swinghook', 'stacktower', 'runner', 'snowoutpost', 'brainbits', 'quizduel', 'poursort', 'mahjongmatch', 'fiveletters', 'numberplace', 'tiletrio'];
/** Pop Parade's line under the title (2026-12-09). */
const POP_LINE = 'Pop the balloons as they float up, before three of them get away.';
const bytes = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content) : Buffer.from(content));

describe('buildCatalog (2026-12-07: the outside builds only)', () => {
  const built = buildCatalog(CATALOG_DEFINITIONS);

  it('lists the outside builds in hand order, every one a build, with unique ids and titles', () => {
    expect(EXTERNAL_DEFINITIONS.map((d) => [d.id, d.source])).toEqual(['pop-parade', 'meldrop', ...UNITY].map((id) => [id, 'submitted']));
    expect(CATALOG_DEFINITIONS.every(isExternalDefinition)).toBe(true);
    expect(built.index.games.map((g) => g.id)).toEqual(CATALOG_DEFINITIONS.map((d) => d.id));
    // The merge (2026-12-08): after the two outside builds, the mMiner engine's 79 example games (the owner: the feed's
    // house games are the engine's examples), each packaged with the shared runtime; 70 since eight left and Crown Swap was remade
    // in Unity on 2026-12-26.
    expect(MMINER_DEFINITIONS).toHaveLength(27);
    expect(MMINER_DEFINITIONS.every((d) => d.source === 'submitted' && d.build === `/builds/${d.id}/`)).toBe(true);
    expect(built.external.map((g) => g.id)).toEqual(['pop-parade', 'meldrop', ...UNITY, ...MMINER_DEFINITIONS.map((d) => d.id)]);
    expect(built.entries.map((g) => g.id)).toEqual(CATALOG_DEFINITIONS.map((d) => d.id));
    expect(new Set(built.entries.map((g) => g.title)).size).toBe(built.entries.length);
    // v1.1 step 3: every first-party game is the house account's (the team), never an invented person.
    for (const def of CATALOG_DEFINITIONS) expect(`${def.creator}/${def.creatorHandle}`).toBe(`${HOUSE_NAME}/${HOUSE_HANDLE}`);
    expect(built.warnings).toEqual([]);
  });

  it('gives every game a poster and a recorded clip in two encodings with its still (steps 12 and 22)', () => {
    const paths = new Set(built.files.map((f) => f.path));
    expect(CATALOG_DEFINITIONS.every((d) => d.preview?.clip === CLIP_FILE && d.preview.seconds === CLIP_SECONDS), 'every game').toBe(true);
    expect(CLIP_SECONDS, 'the board wants 6 to 8 s').toBeGreaterThanOrEqual(6);
    expect(CLIP_SECONDS).toBeLessThanOrEqual(8);
    for (const game of built.entries) {
      const at = (file: string) => `/catalog/assets/${game.id}/${file}`;
      expect(game.preview).toEqual({ poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS });
      expect(paths.has(`assets/${game.id}/${POSTER_FILE}`), `${game.id} poster written`).toBe(true);
      for (const file of ['preview.mp4', 'preview.webm', 'preview.webp']) {
        expect(built.recorded).toContain(`assets/${game.id}/${file}`);
        expect(paths.has(`assets/${game.id}/${file}`), 'recorded, not written').toBe(false);
      }
    }
    expect(built.recorded).toHaveLength(3 * built.entries.length + 1);
    expect(built.recorded.at(-1), 'and the clip manifest').toBe('clips.json');
    const plain = { ...fixture(), preview: undefined };
    expect(buildExternal(plain).entry.preview, 'a game may still go without a clip').toEqual({ poster: `/catalog/assets/${plain.id}/${POSTER_FILE}` });
    expect(buildCatalog([plain]).recorded, 'no clip, no manifest').toEqual([]);
  });

  it('names a clip with every encoding, MP4 first, and its still, from the clip name’s stem (step 22)', () => {
    expect(clipFiles('a', 'preview.webm')).toEqual({
      preview: { clip: '/catalog/assets/a/preview.webm', clips: ['/catalog/assets/a/preview.mp4', '/catalog/assets/a/preview.webm'], still: '/catalog/assets/a/preview.webp' },
      recorded: ['assets/a/preview.mp4', 'assets/a/preview.webm', 'assets/a/preview.webp'],
    });
    expect(clipFiles('a', 'loop.mp4').preview.clips).toEqual(['/catalog/assets/a/loop.mp4', '/catalog/assets/a/loop.webm']);
    expect(() => clipFiles('a', 'x/preview.webm')).toThrow(/file name/);
  });

  it('is deterministic: building twice gives identical bytes', () => {
    const again = buildCatalog(CATALOG_DEFINITIONS);
    expect(again.files.map((f) => f.path)).toEqual(built.files.map((f) => f.path));
    for (const [i, file] of built.files.entries()) expect(bytes(again.files[i]!.content).equals(bytes(file.content)), file.path).toBe(true);
    expect(seedOf('a/b')).toBe(seedOf('a/b'));
    expect(seedOf('a/b')).not.toBe(seedOf('a/c'));
  });

  it('speaks the vocabulary (step 20): moods for tags, a declared category', () => {
    for (const game of built.entries) {
      const entry = built.index.games.find((g) => g.id === game.id)!;
      expect(game.tags.length, `${game.id} has a mood`).toBeGreaterThan(0);
      for (const tag of game.tags) expect(MOODS, `${game.id}: ${tag}`).toContain(tag);
      expect(entry.tags).toEqual(game.tags);
      expect(entry.category).toBe(game.category);
    }
  });

  it('refuses a duplicate id or title', () => {
    expect(() => buildCatalog([fixture(), fixture()])).toThrow(/duplicate id/);
    expect(() => buildCatalog([fixture(), { ...fixture(), id: 'other' }])).toThrow(/duplicate title/);
  });
});

describe('the external kind: third-party builds (step 21)', () => {
  const built = buildCatalog(CATALOG_DEFINITIONS);

  it('writes a validated entry JSON and a stand-in poster, no assets, levels or library files', () => {
    const { entry, files, recorded } = buildExternal(fixture());
    expect(validateEntry(entry)).toEqual({ ok: true, value: entry });
    const at = (file: string) => `/catalog/assets/pop-parade/${file}`;
    const preview = { poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS };
    expect(entry).toEqual({ id: 'pop-parade', source: 'submitted', title: 'Pop Parade', description: POP_LINE, creator: HOUSE_NAME, category: 'timing', tags: ['quick-reflex', 'silly'], length: 'short', build: '/builds/pop-parade/', preview });
    expect('assets' in entry || 'levels' in entry || 'template' in entry).toBe(false);
    expect(files.map((f) => f.path)).toEqual([`assets/pop-parade/${POSTER_FILE}`, 'pop-parade.json']);
    expect(JSON.parse(String(files[1]!.content))).toEqual(entry);
    expect(recorded, 'a build records its clip too (step 22)').toEqual(['assets/pop-parade/preview.mp4', 'assets/pop-parade/preview.webm', 'assets/pop-parade/preview.webp']);
    const poster = String(files[0]!.content);
    expect(poster).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 540 960"/);
    expect(poster).not.toMatch(/<text|href=/);
    expect(poster).toBe(buildPosterFor(fixture().palette, seedOf('pop-parade/poster')));
  });

  it('indexes the build with its source, the shared html5 key as its template, its category and its build path', () => {
    const line = built.index.games.find((g) => g.id === 'pop-parade');
    const at = (file: string) => `/catalog/assets/pop-parade/${file}`;
    const preview = { poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS };
    expect(line).toEqual({ id: 'pop-parade', source: 'submitted', template: THIRD_PARTY_TEMPLATE, category: 'timing', title: 'Pop Parade', description: POP_LINE, creator: HOUSE_NAME, creatorHandle: HOUSE_HANDLE, tags: ['quick-reflex', 'silly'], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/', preview });
    const indexFile = built.files.find((f) => f.path === 'index.json');
    expect(JSON.parse(String(indexFile!.content))).toEqual(built.index);
  });

  it('carries a clip and handle mode when a build asks for them', () => {
    const licensed = { ...fixture(), source: 'licensed' as const, handleMode: true, preview: { ...CLIP_PREVIEW, seconds: 6 } };
    const { entry, recorded } = buildExternal(licensed);
    expect(entry).toMatchObject({ source: 'licensed', handleMode: true, preview: { clip: `/catalog/assets/pop-parade/${CLIP_FILE}`, seconds: 6 } });
    expect(recorded).toHaveLength(3);
    expect(buildCatalog([licensed]).index.games[0]).toMatchObject({ source: 'licensed', template: THIRD_PARTY_TEMPLATE, handleMode: true });
    // Only the games whose build declares vertical input (drag mode, the checker's handle mode) carry it: Meldrop and 42 mMiner
    // games (seven until 2026-12-22, when every game played with drags got it: the feed holds still while they play).
    const handled = built.index.games.filter((game) => 'handleMode' in game).map((game) => game.id);
    // 2026-12-25: and the Unity games but those played with taps or a hold. 2026-12-26: eight games left the catalog.
    expect(handled).toEqual([...UNITY.filter((id) => !TAPPED.includes(id)), 'badminton', 'blockburst', 'cardclash', 'cliffdash', 'grainsort', 'heartmaze', 'holemuncher', 'lastsquad', 'mergecafe', 'mergekeep', 'minigolf', 'poolbreak', 'railrush', 'skysweep', 'tunnelglide', 'wheelrush']);
    for (const id of handled) expect(CATALOG_DEFINITIONS.find((d) => d.id === id)?.handleMode, id).toBe(true);
  });

  it('refuses a build off the game origin, a free tag and a nested clip, and an engine entry', () => {
    expect(() => buildExternal({ ...fixture(), build: 'https://portal.example/game/' })).toThrow(/build: a path on the game origin/);
    expect(() => buildExternal({ ...fixture(), build: '/play/' })).toThrow(CatalogFormError);
    expect(() => buildExternal({ ...fixture(), tags: ['balloons' as never] })).toThrow(/tags\[0\]/);
    expect(() => buildExternal({ ...fixture(), preview: { clip: 'clips/a.webm' } })).toThrow(/file name/);
    expect(validateEntry({ id: 'x', source: 'engine', template: 'runner' })).toMatchObject({ ok: false, issues: [{ path: 'source' }] });
  });

  it('2026-12-09: carries a description that keeps the rule, and none when a build has none', () => {
    const { description: _none, ...plain } = fixture();
    expect('description' in buildExternal(plain).entry).toBe(false);
    expect('description' in buildCatalog([plain]).index.games[0]!).toBe(false);
    expect(buildExternal({ ...fixture(), description: 'Two lines\nat most.' }).entry.description).toBe('Two lines\nat most.');
    expect(() => buildExternal({ ...fixture(), description: 'x'.repeat(121) })).toThrow(/description: at most 120 characters/);
    expect(() => buildExternal({ ...fixture(), description: 'One\ntwo\nthree' })).toThrow(/description: The description has more than two lines/);
    expect(() => buildExternal({ ...fixture(), description: ' Untidy ' })).toThrow(/description: a description is written tidy/);
    expect(() => buildExternal({ ...fixture(), description: 'More at mygames.com' })).toThrow(/description: The description has a link/);
  });
});

describe('writeCatalog and checkCatalog', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('writes, reports no difference, leaves unchanged files alone and removes strays on a rerun', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-catalog-'));
    // Without clips: this test is about the files the form writes (the next one is about recorded ones).
    const defs = EXTERNAL_DEFINITIONS.map((d) => ({ ...d, preview: undefined }));
    const built = buildCatalog(defs);
    const report = writeCatalog(dir, built);
    expect(report.written.length).toBe(built.files.length);
    expect(checkCatalog(dir, built)).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).games).toHaveLength(EXTERNAL_DEFINITIONS.length);

    writeFileSync(join(dir, 'old-game.json'), '{}');
    writeFileSync(join(dir, 'assets', defs[0]!.id, 'extra.svg'), '<svg/>');
    expect(strayFiles(dir, built)).toEqual([`assets/${defs[0]!.id}/extra.svg`, 'old-game.json']);
    expect(checkCatalog(dir, built)).toEqual([`stray: assets/${defs[0]!.id}/extra.svg`, 'stray: old-game.json']);

    const again = writeCatalog(dir, built);
    expect(again.written).toEqual([]);
    expect(again.unchanged.length).toBe(built.files.length);
    expect(again.removed).toEqual([`assets/${defs[0]!.id}/extra.svg`, 'old-game.json']);
    expect(checkCatalog(dir, built)).toEqual([]);

    const fewer = buildCatalog(defs.slice(0, 1));
    expect(checkCatalog(dir, fewer)).toContain(`stray: ${defs[1]!.id}.json`);
    writeCatalog(dir, fewer);
    expect(checkCatalog(dir, fewer)).toEqual([]);
    expect(checkCatalog(dir, built).filter((p) => p.startsWith('missing:')).length).toBeGreaterThan(0);
  });

  it('leaves a recorded clip alone, never calls it a stray, and reports it missing or empty until it is recorded', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-catalog-'));
    const def = { ...fixture(), preview: { clip: CLIP_FILE, seconds: 7 } };
    const built = buildCatalog([def]);
    const clip = `assets/${def.id}/${CLIP_FILE}`;
    const recorded = [`assets/${def.id}/preview.mp4`, clip, `assets/${def.id}/preview.webp`, 'clips.json'];
    expect(built.recorded).toEqual(recorded);

    const report = writeCatalog(dir, built);
    expect(report.missing).toEqual(recorded);
    expect(missingRecorded(dir, built)).toEqual(recorded);
    expect(checkCatalog(dir, built)).toEqual(recorded.map((path) => `missing: ${path} (recorded by npm run catalog:clips)`));

    writeFileSync(join(dir, clip), '');
    expect(checkCatalog(dir, built).filter((p) => p.includes(clip)), 'an empty clip is still missing').toHaveLength(1);
    for (const path of recorded.slice(0, 3)) writeFileSync(join(dir, path), 'recorded bytes');
    expect(strayFiles(dir, built)).toEqual([]);
    expect(checkCatalog(dir, built), 'the manifest is still missing').toEqual(['missing: clips.json (recorded by npm run catalog:clips)']);
    const again = writeCatalog(dir, built);
    expect(again.missing).toEqual(['clips.json']);
    expect(again.removed).toEqual([]);
    expect(readFileSync(join(dir, clip), 'utf8'), 'the write never touches a recording').toBe('recorded bytes');

    const without = buildCatalog([{ ...def, preview: undefined }]);
    expect(strayFiles(dir, without), 'a clip the definitions no longer name is a stray').toEqual(recorded.slice(0, 3));
  });
});
