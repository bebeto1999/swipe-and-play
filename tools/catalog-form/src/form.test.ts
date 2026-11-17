import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MANIFESTS, getManifest, validateGame } from '@sap/templates';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFINITIONS, type GameDefinition } from './definitions';
import { CatalogFormError, buildCatalog, buildGame, checkCatalog, seedOf, strayFiles, writeCatalog } from './form';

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

  it('writes games that validate against their manifest, with every asset URL backed by a file', () => {
    const paths = new Set(built.files.map((f) => f.path));
    for (const game of built.games) {
      const manifest = getManifest(game.template);
      expect(manifest).toBeDefined();
      const checked = validateGame(manifest!, game);
      expect(checked.ok, game.id).toBe(true);
      expect(game.source).toBe('engine');
      expect(game.tags.length).toBeGreaterThan(0);
      for (const [slot, url] of Object.entries(game.assets)) {
        expect(url.startsWith('/catalog/assets/'), `${game.id}.${slot}`).toBe(true);
        expect(paths.has(url.slice('/catalog/'.length)), `${game.id}.${slot} -> ${url}`).toBe(true);
      }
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

  it('lists every game in index.json in definition order with its URL', () => {
    expect(built.index.games.map((g) => g.id)).toEqual(DEFINITIONS.map((d) => d.id));
    for (const entry of built.index.games) {
      expect(entry.url).toBe(`/catalog/${entry.id}.json`);
      expect(entry).toMatchObject({ template: expect.any(String), title: expect.any(String), creator: expect.any(String), length: expect.stringMatching(/^(short|medium)$/) });
    }
    const indexFile = built.files.find((f) => f.path === 'index.json');
    expect(indexFile).toBeDefined();
    expect(JSON.parse(String(indexFile!.content))).toEqual(built.index);
  });

  it('is deterministic: building twice gives identical bytes', () => {
    const again = buildCatalog(DEFINITIONS);
    expect(again.files.map((f) => f.path)).toEqual(built.files.map((f) => f.path));
    for (const [i, file] of built.files.entries()) expect(bytes(again.files[i]!.content).equals(bytes(file.content)), file.path).toBe(true);
    expect(seedOf('a/b')).toBe(seedOf('a/b'));
    expect(seedOf('a/b')).not.toBe(seedOf('a/c'));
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
});
