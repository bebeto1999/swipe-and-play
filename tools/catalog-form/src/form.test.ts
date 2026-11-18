import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtLibrary, imageFor, svgBody } from '@sap/assets';
import { MOODS } from '@sap/shared';
import { MANIFESTS, categoryOf, checkLength, findLibraryEntry, getManifest, isLibraryUrl, validateGame } from '@sap/templates';
import { afterEach, describe, expect, it } from 'vitest';
import { CLIP_FILE, DEFINITIONS, type GameDefinition } from './definitions';
import { CatalogFormError, POSTER_FILE, buildCatalog, buildGame, checkCatalog, lookFor, missingRecorded, seedOf, strayFiles, writeCatalog } from './form';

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
        expect(isLibraryUrl(url), `${game.id}.${slot} -> ${url}`).toBe(true);
        const kind = manifest!.assetSlots.find((s) => s.id === slot)!.kind;
        expect(findLibraryEntry(library, game.template, slot, lookFor(def, { id: slot, kind }))?.url, `${game.id}.${slot}`).toBe(url);
      }
      // The catalog writes only the game's own files now: its JSON and poster (the clip is recorded).
      expect(built.files.filter((f) => f.path.startsWith(`assets/${game.id}/`)).map((f) => f.path)).toEqual([`assets/${game.id}/${POSTER_FILE}`]);
      expect(paths.has(`${game.id}.json`)).toBe(true);
    }
  });

  it('makes three visibly different games per template: different titles, palettes and params', () => {
    for (const manifest of MANIFESTS) {
      const defs = DEFINITIONS.filter((d) => d.template === manifest.id);
      const palettes = new Set(defs.map((d) => `${d.palette.bg}/${d.palette.primary}`));
      const params = new Set(defs.map((d) => JSON.stringify(d.params)));
      const creators = new Set(defs.map((d) => d.creator));
      expect(palettes.size, `${manifest.id} palettes`).toBe(defs.length);
      expect(params.size, `${manifest.id} params`).toBe(defs.length);
      expect(creators.size, `${manifest.id} creators`).toBeGreaterThanOrEqual(3);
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
      const main = getManifest(game.template)!.assetSlots.find((s) => s.kind === 'image')!.id;
      expect(poster, game.id).toContain('<svg x=');
      expect(poster, `${game.id} shows its ${main}`).toContain(svgBody(imageFor(game.template, main, lookFor(def, { id: main, kind: 'image' }))!));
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

  it('gives every game a poster and names a recorded clip for the games that ask for one (step 12)', () => {
    const paths = new Set(built.files.map((f) => f.path));
    const withClips = DEFINITIONS.filter((d) => d.preview?.clip);
    expect(withClips.length).toBeGreaterThanOrEqual(2);
    expect(new Set(withClips.map((d) => d.template)).size, 'clips across templates').toBeGreaterThanOrEqual(2);
    for (const game of built.games) {
      const def = DEFINITIONS.find((d) => d.id === game.id)!;
      expect(game.preview?.poster).toBe(`/catalog/assets/${game.id}/${POSTER_FILE}`);
      expect(paths.has(`assets/${game.id}/${POSTER_FILE}`), `${game.id} poster written`).toBe(true);
      if (def.preview?.clip) {
        expect(game.preview?.clip).toBe(`/catalog/assets/${game.id}/${def.preview.clip}`);
        expect(game.preview?.seconds).toBe(def.preview.seconds);
        expect(built.recorded).toContain(`assets/${game.id}/${def.preview.clip}`);
        expect(paths.has(`assets/${game.id}/${def.preview.clip}`), 'a clip is recorded, not written').toBe(false);
      } else {
        expect(game.preview?.clip).toBeUndefined();
        expect(game.preview?.seconds).toBeUndefined();
      }
    }
    expect(built.recorded).toHaveLength(withClips.length);
    const nested = first();
    nested.preview = { clip: 'clips/preview.webm' };
    expect(() => buildGame(nested)).toThrow(/file name/);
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

describe('writeCatalog and checkCatalog', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('writes, reports no difference, leaves unchanged files alone and removes strays on a rerun', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-catalog-'));
    const defs = DEFINITIONS.slice(0, 2);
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
    expect(built.recorded).toEqual([clip]);

    const report = writeCatalog(dir, built);
    expect(report.missing).toEqual([clip]);
    expect(missingRecorded(dir, built)).toEqual([clip]);
    expect(checkCatalog(dir, built)).toEqual([`missing: ${clip} (recorded by npm run catalog:clips)`]);

    writeFileSync(join(dir, clip), '');
    expect(checkCatalog(dir, built), 'an empty clip is still missing').toHaveLength(1);
    writeFileSync(join(dir, clip), 'webm bytes');
    expect(strayFiles(dir, built)).toEqual([]);
    expect(checkCatalog(dir, built)).toEqual([]);
    const again = writeCatalog(dir, built);
    expect(again.missing).toEqual([]);
    expect(again.removed).toEqual([]);
    expect(readFileSync(join(dir, clip), 'utf8'), 'the write never touches a recording').toBe('webm bytes');

    const without = buildCatalog([{ ...def, preview: undefined }]);
    expect(strayFiles(dir, without), 'a clip the definitions no longer name is a stray').toEqual([clip]);
  });
});
