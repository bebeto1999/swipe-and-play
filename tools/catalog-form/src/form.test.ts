import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtLibrary, imageFor, svgBody } from '@sap/assets';
import { HOUSE_HANDLE, HOUSE_NAME, MOODS, THIRD_PARTY_TEMPLATE, drawingProblem, encodeDrawing } from '@sap/shared';
import { MANIFESTS, categoryOf, checkLength, findLibraryEntry, getManifest, isLibraryUrl, validateEntry, validateGame } from '@sap/templates';
import { afterEach, describe, expect, it } from 'vitest';
import { buildPosterFor } from './assets';
import { CATALOG_DEFINITIONS, CLIP_FILE, CLIP_PREVIEW, CLIP_SECONDS, DEFINITIONS, EXTERNAL_DEFINITIONS, isExternalDefinition, type ExternalDefinition, type GameDefinition } from './definitions';
import { CatalogFormError, POSTER_FILE, buildCatalog, buildExternal, buildGame, checkCatalog, clipFiles, lookFor, missingRecorded, seedOf, strayFiles, writeCatalog } from './form';
import { drawingSvg, pixelsOfArt } from './drawnGames';

const first = (): GameDefinition => structuredClone(DEFINITIONS[0]!);
const bytes = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content) : Buffer.from(content));

describe('buildCatalog', () => {
  const built = buildCatalog(DEFINITIONS);

  it('builds at least 12 games, at least 3 per template, with unique ids and titles', () => {
    expect(built.games.length).toBeGreaterThanOrEqual(12);
    for (const manifest of MANIFESTS) {
      expect(built.games.filter((g) => g.template === manifest.id).length, manifest.id).toBeGreaterThanOrEqual(3);
    }
    expect(new Set(built.games.map((g) => g.id)).size).toBe(built.games.length);
    expect(new Set(built.games.map((g) => g.title)).size).toBe(built.games.length);
  });

  it('writes games that validate against their manifest, every asset an entry of the built-in library (step 19)', () => {
    const paths = new Set(built.files.map((f) => f.path));
    const { library } = builtLibrary();
    for (const game of built.games) {
      const manifest = getManifest(game.template);
      expect(manifest).toBeDefined();
      const checked = validateGame(manifest!, game);
      expect(checked.ok, game.id).toBe(true);
      expect(game.source).toBe('engine');
      expect(game.tags.length).toBeGreaterThan(0);
      const def = DEFINITIONS.find((d) => d.id === game.id)!;
      for (const [slot, url] of Object.entries(game.assets)) {
        // v1.2 step 6: a drawn slot is the game's own drawing (its PNG beside the poster), never the library's.
        if (def.drawings?.[slot]) {
          expect(url, `${game.id}.${slot}`).toBe(`/catalog/assets/${game.id}/${slot}.png`);
          continue;
        }
        expect(isLibraryUrl(url), `${game.id}.${slot} -> ${url}`).toBe(true);
        const kind = manifest!.assetSlots.find((s) => s.id === slot)!.kind;
        expect(findLibraryEntry(library, game.template, slot, lookFor(def, { id: slot, kind }))?.url, `${game.id}.${slot}`).toBe(url);
      }
      // The catalog writes only the game's own files now: its JSON and poster (the clip is recorded); v1.2 step 6: and its drawings.
      expect(built.files.filter((f) => f.path.startsWith(`assets/${game.id}/`)).map((f) => f.path)).toEqual([...Object.keys(def.drawings ?? {}).map((slot) => `assets/${game.id}/${slot}.png`), `assets/${game.id}/${POSTER_FILE}`]);
      expect(paths.has(`${game.id}.json`)).toBe(true);
    }
  });

  it('makes three visibly different games per template: different titles, palettes and params', () => {
    for (const manifest of MANIFESTS) {
      const defs = DEFINITIONS.filter((d) => d.template === manifest.id);
      const palettes = new Set(defs.map((d) => `${d.palette.bg}/${d.palette.primary}`));
      const params = new Set(defs.map((d) => JSON.stringify(d.params)));
      // v1.1 step 3: every first-party game is the house account's (the team), never an invented person.
      const creators = new Set(defs.map((d) => `${d.creator}/${d.creatorHandle}`));
      expect(palettes.size, `${manifest.id} palettes`).toBe(defs.length);
      expect(params.size, `${manifest.id} params`).toBe(defs.length);
      expect([...creators], `${manifest.id} creators`).toEqual([`${HOUSE_NAME}/${HOUSE_HANDLE}`]);
      const choices = manifest.params.filter((p) => p.type === 'choice');
      for (const choice of choices) {
        const used = new Set(defs.map((d) => d.params[choice.id]));
        expect(used.size, `${manifest.id} uses more than one ${choice.id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('gives the games of one template visibly different library looks (step 19): a main sprite and a picture set each their own', () => {
    for (const manifest of MANIFESTS) {
      const games = built.games.filter((g) => g.template === manifest.id);
      const main = manifest.assetSlots.find((s) => s.kind === 'image')!.id;
      expect(new Set(games.map((g) => g.assets[main])).size, `${manifest.id}: every game its own ${main}`).toBe(games.length);
      const pictures = (g: (typeof games)[number]) => manifest.assetSlots.filter((s) => s.kind === 'image').map((s) => g.assets[s.id] ?? '-').join(' ');
      expect(new Set(games.map(pictures)).size, `${manifest.id}: every game its own picture set`).toBe(games.length);
      const sounds = new Set(DEFINITIONS.filter((d) => d.template === manifest.id).map((d) => d.sound));
      expect(sounds.size, `${manifest.id}: more than one sound look`).toBeGreaterThanOrEqual(3);
    }
  });

  it('mixes looks per slot and refuses a look or a slot the library does not have', () => {
    const mixed = buildGame(DEFINITIONS.find((d) => d.looks)!);
    expect(mixed.game.assets.puck).toBe('/library/flick/puck/desert.svg');
    expect(mixed.game.assets.goal).toBe('/library/flick/goal/jungle.svg');
    const wrong = first();
    wrong.looks = { hero: 'chip' };
    expect(() => buildGame(wrong)).toThrow(/no "chip" image for slot "hero"/);
    const stray = first();
    stray.looks = { sidekick: 'neon' };
    expect(() => buildGame(stray)).toThrow(/looks names "sidekick"/);
  });

  it('draws each poster with the library sprites of the game nested in it (step 19)', () => {
    for (const game of built.games) {
      const poster = String(built.files.find((f) => f.path === `assets/${game.id}/${POSTER_FILE}`)?.content);
      const def = DEFINITIONS.find((d) => d.id === game.id)!;
      // v1.2 step 2: a story's poster shows its first scene's place.
      const main = def.content?.kind === 'story' ? def.content.scenes[0]!.place : getManifest(game.template)!.assetSlots.find((s) => s.kind === 'image')!.id;
      expect(poster, game.id).toContain('<svg x=');
      // v1.2 step 6: a drawn slot shows its drawing (pixel rects), else the library's sprite.
      const sprite = def.drawings?.[main] ? drawingSvg(pixelsOfArt(def.drawings[main]!)) : imageFor(game.template, main, lookFor(def, { id: main, kind: 'image' }))!;
      expect(poster, `${game.id} shows its ${main}`).toContain(svgBody(sprite));
      expect(poster).not.toMatch(/<text|href=/);
    }
  });

  it('lists every game in index.json in definition order with its URL and its preview', () => {
    expect(built.index.games.map((g) => g.id)).toEqual(DEFINITIONS.map((d) => d.id));
    for (const entry of built.index.games) {
      expect(entry.url).toBe(`/catalog/${entry.id}.json`);
      expect(entry).toMatchObject({ template: expect.any(String), title: expect.any(String), creator: expect.any(String), length: expect.stringMatching(/^(short|medium)$/) });
      expect(entry.preview).toEqual(built.games.find((g) => g.id === entry.id)?.preview);
    }
    const indexFile = built.files.find((f) => f.path === 'index.json');
    expect(indexFile).toBeDefined();
    expect(JSON.parse(String(indexFile!.content))).toEqual(built.index);
  });

  it('gives every game a poster and a recorded clip in two encodings with its still (steps 12 and 22)', () => {
    const paths = new Set(built.files.map((f) => f.path));
    expect(CATALOG_DEFINITIONS.every((d) => d.preview?.clip === CLIP_FILE && d.preview.seconds === CLIP_SECONDS), 'every game, engine and build').toBe(true);
    expect(CLIP_SECONDS, 'the board wants 6 to 8 s').toBeGreaterThanOrEqual(6);
    expect(CLIP_SECONDS).toBeLessThanOrEqual(8);
    for (const game of built.games) {
      const at = (file: string) => `/catalog/assets/${game.id}/${file}`;
      expect(game.preview).toEqual({ poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS });
      expect(paths.has(`assets/${game.id}/${POSTER_FILE}`), `${game.id} poster written`).toBe(true);
      for (const file of ['preview.mp4', 'preview.webm', 'preview.webp']) {
        expect(built.recorded).toContain(`assets/${game.id}/${file}`);
        expect(paths.has(`assets/${game.id}/${file}`), 'recorded, not written').toBe(false);
      }
    }
    expect(built.recorded).toHaveLength(3 * built.games.length + 1);
    expect(built.recorded.at(-1), 'and the clip manifest').toBe('clips.json');
    const nested = first();
    nested.preview = { clip: 'clips/preview.webm' };
    expect(() => buildGame(nested)).toThrow(/file name/);
    const plain = first();
    delete plain.preview;
    expect(buildGame(plain).game.preview, 'a game may still go without a clip: the live preview').toEqual({ poster: `/catalog/assets/${plain.id}/${POSTER_FILE}` });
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

  it('carries handleMode into the game JSON and the index for the one stand-in, and for nothing else (step 13)', () => {
    const handled = DEFINITIONS.filter((d) => d.handleMode);
    expect(handled.map((d) => d.id)).toEqual(['rope-drop']);
    expect(DEFINITIONS.at(-1)?.id, 'last in hand order: the first cards stay as the proofs expect').toBe('rope-drop');
    for (const game of built.games) {
      const def = DEFINITIONS.find((d) => d.id === game.id)!;
      const entry = built.index.games.find((g) => g.id === game.id)!;
      if (def.handleMode) {
        expect(game.handleMode).toBe(true);
        expect(entry.handleMode).toBe(true);
      } else {
        expect('handleMode' in game).toBe(false);
        expect('handleMode' in entry).toBe(false);
      }
    }
  });

  it('is deterministic: building twice gives identical bytes', () => {
    const again = buildCatalog(DEFINITIONS);
    expect(again.files.map((f) => f.path)).toEqual(built.files.map((f) => f.path));
    for (const [i, file] of built.files.entries()) expect(bytes(again.files[i]!.content).equals(bytes(file.content)), file.path).toBe(true);
    expect(seedOf('a/b')).toBe(seedOf('a/b'));
    expect(seedOf('a/b')).not.toBe(seedOf('a/c'));
  });

  it('speaks the vocabulary (step 20): moods for tags, the template’s category, a length inside its band', () => {
    for (const game of built.games) {
      const manifest = getManifest(game.template)!;
      const entry = built.index.games.find((g) => g.id === game.id)!;
      expect(game.tags.length, `${game.id} has a mood`).toBeGreaterThan(0);
      for (const tag of game.tags) expect(MOODS, `${game.id}: ${tag}`).toContain(tag);
      expect(entry.tags).toEqual(game.tags);
      expect(entry.category, `${game.id}: derived from ${game.template}`).toBe(categoryOf(manifest));
      const length = checkLength(manifest, game);
      expect(length.verdict, `${game.id}: ${length.message ?? ''}`).toBe('ok');
      expect(length.fits, `${game.id} runs ${length.expected} s`).toBe(game.length);
    }
    expect(built.warnings).toEqual([]);
    // Every template offers a short game outside handle mode and a mood a new player can match.
    for (const manifest of MANIFESTS) {
      const games = built.games.filter((g) => g.template === manifest.id && !g.handleMode);
      expect(games.some((g) => g.length === 'short'), `${manifest.id} short`).toBe(true);
      expect(games.some((g) => g.length === 'medium'), `${manifest.id} medium`).toBe(true);
    }
    expect(new Set(built.games.flatMap((g) => g.tags)), 'every mood is in the catalog').toEqual(new Set(MOODS));
  });

  it('refuses a free tag and a length far off its pacing, and warns about one just off it', () => {
    const neon = first();
    neon.tags = ['neon' as never];
    expect(() => buildGame(neon)).toThrow(/tags\[0\]: "neon" is not a mood/);
    const quick = first(); // neon-metronome: three levels, 75 s
    quick.length = 'short';
    expect(() => buildGame(quick)).toThrow(/length: declared short, but its levels run 75 s/);
    const nearly = first();
    nearly.length = 'short';
    nearly.levels = [{ pattern: 'syncopated' }, { pattern: 'syncopated' }, { pattern: 'steady' }]; // 70 s
    expect(buildGame(nearly).warnings).toEqual([expect.stringMatching(/^neon-metronome: declared short, but its levels run 70 s/)]);
  });

  it('refuses a game that leaves a required slot empty or breaks a param, naming the problem', () => {
    const noHero = first();
    noHero.skipSlots = ['hero'];
    expect(() => buildGame(noHero)).toThrow(CatalogFormError);
    expect(() => buildGame(noHero)).toThrow(/assets\.hero/);
    const fast = first();
    fast.params = { ...fast.params, bpm: 999 };
    expect(() => buildGame(fast)).toThrow(/params\.bpm/);
    const twice = [first(), first()];
    expect(() => buildCatalog(twice)).toThrow(/duplicate id/);
  });
});

describe('the external kind: third-party builds (step 21)', () => {
  const fixture = (): ExternalDefinition => structuredClone(EXTERNAL_DEFINITIONS[0]!);
  const built = buildCatalog(CATALOG_DEFINITIONS);

  it('lists the fixture build in the hand order outside places 0 to 2, the handle-mode stand-in still last', () => {
    expect(EXTERNAL_DEFINITIONS.map((d) => [d.id, d.source])).toEqual([['pop-parade', 'submitted'], ['meldrop', 'submitted']]);
    expect(CATALOG_DEFINITIONS).toHaveLength(DEFINITIONS.length + EXTERNAL_DEFINITIONS.length);
    const at = CATALOG_DEFINITIONS.findIndex(isExternalDefinition);
    expect(at, 'the frame census proofs read places 0 to 2').toBeGreaterThan(2);
    expect(CATALOG_DEFINITIONS.slice(0, 3).every((d) => !isExternalDefinition(d))).toBe(true);
    expect(CATALOG_DEFINITIONS.at(-1)?.id).toBe('rope-drop');
    expect(CATALOG_DEFINITIONS.filter((d) => !isExternalDefinition(d)).map((d) => d.id), 'the engine games keep their order').toEqual(DEFINITIONS.map((d) => d.id));
  });

  it('writes a validated entry JSON and a stand-in poster, no assets, levels or library files', () => {
    const { entry, files, recorded } = buildExternal(fixture());
    expect(validateEntry(entry)).toEqual({ ok: true, value: entry });
    const at = (file: string) => `/catalog/assets/pop-parade/${file}`;
    const preview = { poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS };
    expect(entry).toEqual({ id: 'pop-parade', source: 'submitted', title: 'Pop Parade', creator: HOUSE_NAME, category: 'timing', tags: ['quick-reflex', 'silly'], length: 'short', build: '/builds/pop-parade/', preview });
    expect('assets' in entry || 'levels' in entry || 'template' in entry).toBe(false);
    expect(files.map((f) => f.path)).toEqual([`assets/pop-parade/${POSTER_FILE}`, 'pop-parade.json']);
    expect(JSON.parse(String(files[1]!.content))).toEqual(entry);
    expect(recorded, 'a build records its clip too (step 22)').toEqual(['assets/pop-parade/preview.mp4', 'assets/pop-parade/preview.webm', 'assets/pop-parade/preview.webp']);
    const poster = String(files[0]!.content);
    expect(poster).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 540 960"/);
    expect(poster).not.toMatch(/<text|href=/);
    expect(poster).toBe(buildPosterFor(fixture().palette, seedOf('pop-parade/poster')));
  });

  it('indexes the build with its source, the shared html5 key as its template, its category and its build path, beside the engine games', () => {
    const line = built.index.games.find((g) => g.id === 'pop-parade');
    const at = (file: string) => `/catalog/assets/pop-parade/${file}`;
    const preview = { poster: at(POSTER_FILE), clip: at('preview.webm'), clips: [at('preview.mp4'), at('preview.webm')], still: at('preview.webp'), seconds: CLIP_SECONDS };
    expect(line).toEqual({ id: 'pop-parade', source: 'submitted', template: THIRD_PARTY_TEMPLATE, category: 'timing', title: 'Pop Parade', creator: HOUSE_NAME, creatorHandle: HOUSE_HANDLE, tags: ['quick-reflex', 'silly'], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/', preview });
    expect(built.index.games.map((g) => g.id)).toEqual(CATALOG_DEFINITIONS.map((d) => d.id));
    expect(built.games.map((g) => g.id), 'games: the engine games only').toEqual(DEFINITIONS.map((d) => d.id));
    expect(built.external.map((g) => g.id)).toEqual(['pop-parade', 'meldrop']);
    expect(built.entries.map((g) => g.id)).toEqual(CATALOG_DEFINITIONS.map((d) => d.id));
    for (const engine of built.index.games.filter((g) => !EXTERNAL_DEFINITIONS.some((d) => d.id === g.id))) expect('source' in engine || 'build' in engine, engine.id).toBe(false);
    // The engine part of the index is byte for byte what an engine-only catalog writes.
    const engineOnly = buildCatalog(DEFINITIONS);
    expect(built.index.games.filter((g) => !g.source)).toEqual(engineOnly.index.games);
  });

  it('is deterministic and carries a clip and handle mode when a build asks for them', () => {
    const again = buildCatalog(CATALOG_DEFINITIONS);
    for (const [i, file] of built.files.entries()) expect(bytes(again.files[i]!.content).equals(bytes(file.content)), file.path).toBe(true);
    const licensed = { ...fixture(), source: 'licensed' as const, handleMode: true, preview: { ...CLIP_PREVIEW, seconds: 6 } };
    const { entry, recorded } = buildExternal(licensed);
    expect(entry).toMatchObject({ source: 'licensed', handleMode: true, preview: { clip: `/catalog/assets/pop-parade/${CLIP_FILE}`, seconds: 6 } });
    expect(recorded).toHaveLength(3);
    expect(buildCatalog([licensed]).index.games[0]).toMatchObject({ source: 'licensed', template: THIRD_PARTY_TEMPLATE, handleMode: true });
  });

  it('refuses a build off the game origin, a free tag, and an id or title an engine game already has', () => {
    expect(() => buildExternal({ ...fixture(), build: 'https://portal.example/game/' })).toThrow(/build: a path on the game origin/);
    expect(() => buildExternal({ ...fixture(), build: '/play/' })).toThrow(CatalogFormError);
    expect(() => buildExternal({ ...fixture(), tags: ['balloons' as never] })).toThrow(/tags\[0\]/);
    expect(() => buildExternal({ ...fixture(), preview: { clip: 'clips/a.webm' } })).toThrow(/file name/);
    expect(() => buildCatalog([...DEFINITIONS, { ...fixture(), id: DEFINITIONS[0]!.id }])).toThrow(/duplicate id/);
    expect(() => buildCatalog([...DEFINITIONS, { ...fixture(), title: DEFINITIONS[0]!.title }])).toThrow(/duplicate title/);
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
    const defs = DEFINITIONS.slice(0, 2).map((d) => ({ ...d, preview: undefined }));
    const built = buildCatalog(defs);
    const report = writeCatalog(dir, built);
    expect(report.written.length).toBe(built.files.length);
    expect(checkCatalog(dir, built)).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).games).toHaveLength(2);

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
    const def = first();
    def.preview = { clip: CLIP_FILE, seconds: 7 };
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

describe('a game drawn in the pixel tool (v1.2 step 6)', () => {
  const pup = DEFINITIONS.find((d) => d.id === 'pixel-pup')!;

  it('writes the drawing as the tool’s PNG beside the poster, names it in the game, and draws it on the poster as pixels', () => {
    const { game, files } = buildGame(pup);
    expect(game.assets.runner).toBe('/catalog/assets/pixel-pup/runner.png');
    const png = files.find((f) => f.path === 'assets/pixel-pup/runner.png')?.content as Uint8Array;
    expect(drawingProblem(png)).toBeNull();
    expect(Array.from(png)).toEqual(Array.from(encodeDrawing(pixelsOfArt(pup.drawings!.runner!))));
    expect(String(files.find((f) => f.path === 'assets/pixel-pup/poster.svg')?.content)).toContain('shape-rendering="crispEdges"');
    expect(game.creator).toBe(HOUSE_NAME);
    for (const tag of game.tags) expect(MOODS).toContain(tag);
  });

  it('refuses art off the palette, a ragged grid, and a drawing in a sound slot', () => {
    const art = pup.drawings!.runner!;
    expect(() => pixelsOfArt({ ...art, colours: { ...art.colours, K: '#123456' } })).toThrow(/not a library palette colour/);
    expect(() => pixelsOfArt({ ...art, rows: [...art.rows.slice(0, -1), '..'] })).toThrow(/row 31/);
    expect(() => buildGame({ ...pup, drawings: { jump: art } })).toThrow(/not a picture slot/);
  });
});
