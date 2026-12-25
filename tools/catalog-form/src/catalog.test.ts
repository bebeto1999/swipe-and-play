import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP_BUDGET_BYTES, CLIP_FPS, MEDIA_MANIFEST_FILE, HOUSE_HANDLE, MOODS, THIRD_PARTY_TEMPLATE, descriptionProblems, isThirdPartySource } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { CATALOG_DEFINITIONS } from './definitions';
import { clipProblems, sha256 } from './clips/manifest';
import { CLIP_MANIFEST_FILE, CLIP_STILL_BUDGET_BYTES, validateClipManifest, type ClipManifest } from './clipsSchema';
import { describeIssues, validateEntry, type ThirdPartyGame } from './entry';
import { INDEX_FILE, buildCatalog, catalogNameProblems, checkCatalog, type CatalogIndex } from './form';

// The catalog as committed under apps/web/public/catalog: what the feed serves. 2026-12-07: the outside builds only
// (the engine games left with the old engine, the owner's decision).
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'catalog');

// The entry JSON files: every JSON but the index, (step 22) the clip manifest and (step 28) the media manifest.
const gameFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== INDEX_FILE && f !== CLIP_MANIFEST_FILE && f !== MEDIA_MANIFEST_FILE);
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('the catalog on disk', () => {
  it('exists with the outside builds: every game a third-party build, none an engine game', () => {
    expect(existsSync(DIR), DIR).toBe(true);
    const games = gameFiles().map((f) => readJson<{ source: string }>(join(DIR, f)));
    expect(games.length).toBeGreaterThanOrEqual(1);
    for (const game of games) expect(isThirdPartySource(game.source)).toBe(true);
    // No engine game left behind: no library, no packs, no gated v2 catalog beside the catalog.
    for (const gone of [join(DIR, '..', 'library'), join(DIR, '..', 'packs'), join(DIR, '..', '..', 'catalog-v2')]) expect(existsSync(gone), gone).toBe(false);
  });

  it('holds only entry JSON that validates (step 21), each named by its id', () => {
    for (const file of gameFiles()) {
      const entry = readJson<{ id: string; source: string }>(join(DIR, file));
      const checked = validateEntry(entry);
      expect(checked.ok, `${file}: ${checked.ok ? '' : describeIssues(checked.issues)}`).toBe(true);
      expect(`${entry.id}.json`).toBe(file);
    }
  });

  it('lists in index.json exactly the game files present, in the same shape', () => {
    const index = readJson<CatalogIndex>(join(DIR, INDEX_FILE));
    expect([...index.games.map((g) => g.id)].sort()).toEqual(gameFiles().map((f) => f.replace(/\.json$/, '')).sort());
    for (const entry of index.games) {
      const build = readJson<ThirdPartyGame>(join(DIR, `${entry.id}.json`));
      // v1.1 step 3: every first-party game is credited to the house account, linked by its handle.
      const line = { id: build.id, source: build.source, template: THIRD_PARTY_TEMPLATE, category: build.category, title: build.title, ...(build.description ? { description: build.description } : {}), creator: build.creator, creatorHandle: HOUSE_HANDLE, tags: build.tags, length: build.length, url: `/catalog/${build.id}.json`, build: build.build, preview: build.preview };
      expect(entry, 'a build: its source, the html5 key, its build path').toEqual({ ...line, ...(build.handleMode ? { handleMode: true } : {}), ...(build.added ? { added: build.added } : {}), ...(build.song ? { song: build.song } : {}), ...(build.clipSound ? { clipSound: true } : {}) });
    }
  });

  it('is migrated to the vocabulary (step 20): moods only', () => {
    for (const file of gameFiles()) {
      const game = readJson<ThirdPartyGame>(join(DIR, file));
      for (const tag of game.tags) expect(MOODS, `${file}: ${tag}`).toContain(tag);
    }
  });

  it('has a file on disk for its poster, its clip in both encodings and its still (step 22: every game)', () => {
    for (const file of gameFiles()) {
      const game = readJson<ThirdPartyGame>(join(DIR, file));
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
      // A game's folder holds its poster and (step 22) its clip and still, nothing else.
      expect(readdirSync(join(DIR, 'assets', game.id)).sort(), game.id).toEqual(['poster.svg', 'preview.mp4', 'preview.webm', 'preview.webp']);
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

  it('v2.0 step 9: carries no other game’s name; a renamed game would fail the check', () => {
    const built = buildCatalog(CATALOG_DEFINITIONS);
    expect(catalogNameProblems(built)).toEqual([]);
    const build = built.external[0]!;
    expect(catalogNameProblems({ external: [{ ...build, title: 'Slither.io' }] })).toEqual([`names: ${build.id} title "Slither.io": Slither.io is the name of a game by Lowtech Studios: pick your own name.`]);
    // 2026-12-09: the description too, as running text.
    expect(catalogNameProblems({ external: [{ ...build, description: 'Like Flappy Bird, with frogs.' }] })).toHaveLength(1);
  });

  it('2026-12-09: every house game has a description of one line, at most 100 characters, in its file and in the index', () => {
    const built = buildCatalog(CATALOG_DEFINITIONS);
    const index = readJson<CatalogIndex>(join(DIR, INDEX_FILE));
    for (const entry of built.external) {
      expect(entry.description, entry.id).toEqual(expect.any(String));
      expect([...entry.description!].length, entry.id).toBeLessThanOrEqual(100);
      expect(entry.description, entry.id).not.toContain('\n');
      expect(descriptionProblems(entry.description!), entry.id).toEqual([]);
      expect(index.games.find((g) => g.id === entry.id)?.description, entry.id).toBe(entry.description);
      expect(readJson<ThirdPartyGame>(join(DIR, `${entry.id}.json`)).description, entry.id).toBe(entry.description);
    }
    expect(new Set(built.external.map((e) => e.description)).size).toBe(built.external.length);
  });
});
