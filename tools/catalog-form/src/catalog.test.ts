import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP_BUDGET_BYTES, CLIP_FPS, MEDIA_MANIFEST_FILE, HOUSE_HANDLE, MOODS, THIRD_PARTY_TEMPLATE, drawingProblem, isThirdPartySource } from '@sap/shared';
import { CLIP_MANIFEST_FILE, CLIP_STILL_BUDGET_BYTES, MANIFESTS, categoryOf, checkLength, describeIssues, getManifest, isLibraryUrl, libraryEntries, validateClipManifest, validateEntry, validateGame, variantOf, type ClipManifest, type Game, type Library, type ThirdPartyGame } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { CATALOG_DEFINITIONS } from './definitions';
import { clipProblems, sha256 } from './clips/manifest';
import { INDEX_FILE, buildCatalog, catalogNameProblems, checkCatalog, type CatalogIndex } from './form';

// The catalog as committed under apps/web/public/catalog: what the feed and the player serve.
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'catalog');
// The built-in asset library (step 19) beside it: the games' assets live there.
const LIBRARY = join(DIR, '..', 'library');

// The game JSON files: every JSON but the index, (step 22) the clip manifest and (step 28) the media manifest.
const gameFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== INDEX_FILE && f !== CLIP_MANIFEST_FILE && f !== MEDIA_MANIFEST_FILE);
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
/** A third-party build on disk (step 21): its `source` is submitted or licensed. */
const isBuild = (game: { source: string }) => isThirdPartySource(game.source);
/** The engine games' files: the manifest and library checks are about them. */
const engineFiles = () => gameFiles().filter((f) => !isBuild(readJson<{ source: string }>(join(DIR, f))));

describe('the catalog on disk', () => {
  it('exists with at least 12 games, at least 3 per template', () => {
    expect(existsSync(DIR), DIR).toBe(true);
    const games = gameFiles().map((f) => readJson<Game>(join(DIR, f)));
    expect(games.length).toBeGreaterThanOrEqual(12);
    for (const manifest of MANIFESTS) expect(games.filter((g) => g.template === manifest.id).length, manifest.id).toBeGreaterThanOrEqual(3);
  });

  it('holds only game JSON that validates as an entry (step 21), engine games against their manifest, each named by its id', () => {
    let builds = 0;
    for (const file of gameFiles()) {
      const entry = readJson<{ id: string; source: string }>(join(DIR, file));
      const checked = validateEntry(entry);
      expect(checked.ok, `${file}: ${checked.ok ? '' : describeIssues(checked.issues)}`).toBe(true);
      expect(`${entry.id}.json`).toBe(file);
      if (isBuild(entry)) builds += 1;
    }
    expect(builds, 'a third-party build at least: the source-agnostic proof').toBeGreaterThanOrEqual(1);
    for (const file of engineFiles()) {
      const game = readJson<Game>(join(DIR, file));
      expect(`${game.id}.json`).toBe(file);
      const manifest = getManifest(game.template);
      expect(manifest, `${file}: template ${game.template}`).toBeDefined();
      const checked = validateGame(manifest!, game);
      expect(checked.ok, `${file}: ${checked.ok ? '' : describeIssues(checked.issues)}`).toBe(true);
      expect(game.source).toBe('engine');
      expect(['short', 'medium']).toContain(game.length);
      expect(game.tags.length).toBeGreaterThan(0);
    }
  });

  it('lists in index.json exactly the game files present, in the same shape', () => {
    const index = readJson<CatalogIndex>(join(DIR, INDEX_FILE));
    expect([...index.games.map((g) => g.id)].sort()).toEqual(gameFiles().map((f) => f.replace(/\.json$/, '')).sort());
    for (const entry of index.games) {
      if (entry.source) {
        const build = readJson<ThirdPartyGame>(join(DIR, `${entry.id}.json`));
        const line = { id: build.id, source: build.source, template: THIRD_PARTY_TEMPLATE, category: build.category, title: build.title, creator: build.creator, creatorHandle: HOUSE_HANDLE, tags: build.tags, length: build.length, url: `/catalog/${build.id}.json`, build: build.build, preview: build.preview };
        expect(entry, 'a build: its source, the html5 key, its build path').toEqual({ ...line, ...(build.handleMode ? { handleMode: true } : {}) });
        continue;
      }
      const game = readJson<Game>(join(DIR, `${entry.id}.json`));
      const category = categoryOf(getManifest(game.template)!);
      // v1.1 step 3: every first-party game is credited to the house account, linked by its handle.
      // v1.2 step 3: a game with a variant names it (`variantOf`); the lines of the games made before have none.
      const variant = variantOf(getManifest(game.template)!, game.params);
      expect(entry).toEqual({ id: game.id, template: game.template, ...(variant ? { variant } : {}), category, title: game.title, creator: game.creator, creatorHandle: HOUSE_HANDLE, tags: game.tags, length: game.length, url: `/catalog/${game.id}.json`, preview: game.preview, ...(game.handleMode ? { handleMode: true } : {}) });
    }
  });

  it('is migrated to the vocabulary (step 20): moods only, and every declared length the one its levels run', () => {
    for (const file of gameFiles()) {
      const game = readJson<Game>(join(DIR, file));
      for (const tag of game.tags) expect(MOODS, `${file}: ${tag}`).toContain(tag);
      // A build has no levels to pace: its declared length is trusted (step 40's checker measures it).
      if (isBuild(game)) continue;
      expect(checkLength(getManifest(game.template)!, game).verdict, file).toBe('ok');
    }
  });

  it('points every game asset into the built-in library, at an entry of its own template and slot whose file is on disk (step 19)', () => {
    const library = readJson<Library>(join(LIBRARY, 'library.json'));
    const byUrl = new Map(libraryEntries(library).map((e) => [e.url, e]));
    for (const file of engineFiles()) {
      const game = readJson<Game>(join(DIR, file));
      expect(Object.keys(game.assets).length, file).toBeGreaterThan(0);
      const drawn: string[] = [];
      for (const [slot, url] of Object.entries(game.assets)) {
        // v1.2 step 6: a slot drawn in the pixel tool is the game's own drawing beside its poster (a drawing's PNG).
        if (url === `/catalog/assets/${game.id}/${slot}.png`) {
          const bytes = readFileSync(join(DIR, 'assets', game.id, `${slot}.png`));
          expect(drawingProblem(new Uint8Array(bytes)), `${file} ${slot}`).toBeNull();
          drawn.push(`${slot}.png`);
          continue;
        }
        expect(isLibraryUrl(url), `${file} ${slot} -> ${url}`).toBe(true);
        const entry = byUrl.get(url);
        expect(entry, `${file} ${slot}: ${url} is listed in library.json`).toMatchObject({ template: game.template, slot });
        const path = join(LIBRARY, url.slice('/library/'.length));
        expect(existsSync(path), `${file} ${slot} -> ${url}`).toBe(true);
        expect(statSync(path).size).toBe(entry?.bytes);
      }
      // No stand-ins left under the catalog: a game's folder holds its poster and (step 22) its clip and still (v1.2 step 6: and its drawings).
      expect(readdirSync(join(DIR, 'assets', game.id)).sort(), game.id).toEqual(['poster.svg', 'preview.mp4', 'preview.webm', 'preview.webp', ...drawn].sort());
    }
  });

  it('has a file on disk for its poster, its clip in both encodings and its still (step 22: every game)', () => {
    for (const file of gameFiles()) {
      const game = readJson<Game>(join(DIR, file));
      expect(game.preview?.poster, `${file} has a poster`).toBeDefined();
      expect(game.preview?.clips, `${file} has its clip, MP4 then WebM`).toEqual([expect.stringMatching(/\.mp4$/), expect.stringMatching(/\.webm$/)]);
      expect(game.preview?.clips).toContain(game.preview?.clip);
      expect(game.preview?.still).toMatch(/\.webp$/);
      expect(game.preview?.seconds).toBeGreaterThanOrEqual(6);
      expect(game.preview?.seconds).toBeLessThanOrEqual(8);
      const urls: Array<[string, string, number]> = [
        ['preview.poster', game.preview!.poster!, Infinity],
        ...game.preview!.clips!.map((url): [string, string, number] => ['preview.clips', url, CLIP_BUDGET_BYTES]),
        ['preview.still', game.preview!.still!, CLIP_STILL_BUDGET_BYTES],
      ];
      for (const [slot, url, budget] of urls) {
        expect(url.startsWith('/catalog/'), `${file} ${slot}`).toBe(true);
        const path = join(DIR, url.slice('/catalog/'.length));
        expect(existsSync(path), `${file} ${slot} -> ${url}`).toBe(true);
        expect(readFileSync(path).length).toBeGreaterThan(40);
        // The card's background: short, muted, small (the board's one small file per game behind the CDN).
        expect(statSync(path).size, `${url} within its budget`).toBeLessThanOrEqual(budget);
      }
    }
  });

  it('lists every game in clips.json, recorded from real play, each file within the budget and the one it describes (step 22)', () => {
    const json = readJson<ClipManifest>(join(DIR, CLIP_MANIFEST_FILE));
    const ids = readJson<CatalogIndex>(join(DIR, INDEX_FILE)).games.map((g) => g.id);
    const checked = validateClipManifest(json, { ids, fps: CLIP_FPS });
    expect(checked.ok, checked.ok ? '' : describeIssues(checked.issues)).toBe(true);
    expect(json.clips.map((c) => c.id), 'one entry per game, in hand order').toEqual(ids);
    for (const clip of json.clips) {
      expect(clip.from).toBe('real-play');
      expect(clip.window.from, `${clip.id}: the window starts at or after the first drawn frame`).toBeGreaterThanOrEqual(0);
      expect(clip.take.firstFrame, `${clip.id} said first-frame: the take started on the game, not a menu or a load`).toBe(true);
      for (const file of [...clip.files, clip.still]) {
        const content = readFileSync(join(DIR, file.url.slice('/catalog/'.length)));
        expect(content.length, file.url).toBe(file.bytes);
        expect(sha256(content), file.url).toBe(file.sha256);
      }
    }
    expect(clipProblems(DIR, buildCatalog(CATALOG_DEFINITIONS).entries)).toEqual([]);
  });

  it('is exactly what the definitions build (run `npm run catalog` after editing definitions.ts)', () => {
    const problems = checkCatalog(DIR, buildCatalog(CATALOG_DEFINITIONS));
    expect(problems).toEqual([]);
  });

  it('v2.0 step 9: carries no other game’s name (every title and start card’s title; its sentences may mention one); a renamed game would fail the check', () => {
    const built = buildCatalog(CATALOG_DEFINITIONS);
    expect(catalogNameProblems(built)).toEqual([]);
    const first = built.games[0]!;
    const named = { ...first, title: 'Geometry Dash', texts: { ...first.texts, title: 'Mario Says Hi', gameover: 'Mario says hi' } } as typeof first;
    expect(catalogNameProblems({ games: [named], external: [] })).toEqual([
      `names: ${first.id} title "Geometry Dash": Geometry Dash is the name of a game by RobTop Games: pick your own name.`,
      `names: ${first.id} words "Mario Says Hi": Mario is a character from Super Mario by Nintendo: pick your own name.`,
    ]);
    const build = built.external[0]!;
    expect(catalogNameProblems({ games: [], external: [{ ...build, title: 'Slither.io' }] })).toEqual([`names: ${build.id} title "Slither.io": Slither.io is the name of a game by Lowtech Studios: pick your own name.`]);
  });
});
