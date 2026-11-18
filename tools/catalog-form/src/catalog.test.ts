import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFESTS, describeIssues, getManifest, validateGame, type Game } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { DEFINITIONS } from './definitions';
import { INDEX_FILE, buildCatalog, checkCatalog, type CatalogIndex } from './form';

// The catalog as committed under apps/web/public/catalog: what the feed and the player serve.
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'catalog');

const gameFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== INDEX_FILE);
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('the catalog on disk', () => {
  it('exists with at least 12 games, at least 3 per template', () => {
    expect(existsSync(DIR), DIR).toBe(true);
    const games = gameFiles().map((f) => readJson<Game>(join(DIR, f)));
    expect(games.length).toBeGreaterThanOrEqual(12);
    for (const manifest of MANIFESTS) expect(games.filter((g) => g.template === manifest.id).length, manifest.id).toBeGreaterThanOrEqual(3);
  });

  it('holds only game JSON that validates against its manifest, named by its id', () => {
    for (const file of gameFiles()) {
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
      const game = readJson<Game>(join(DIR, `${entry.id}.json`));
      expect(entry).toEqual({ id: game.id, template: game.template, title: game.title, creator: game.creator, tags: game.tags, length: game.length, url: `/catalog/${game.id}.json`, preview: game.preview, ...(game.handleMode ? { handleMode: true } : {}) });
    }
  });

  it('has a file on disk for every asset URL a game names, and for its poster and clip', () => {
    let clips = 0;
    for (const file of gameFiles()) {
      const game = readJson<Game>(join(DIR, file));
      const urls = Object.entries(game.assets);
      expect(game.preview?.poster, `${file} has a poster`).toBeDefined();
      if (game.preview?.poster) urls.push(['preview.poster', game.preview.poster]);
      if (game.preview?.clip) {
        urls.push(['preview.clip', game.preview.clip]);
        clips += 1;
        expect(game.preview.clip).toMatch(/\.(webm|mp4)$/);
        expect(game.preview.seconds).toBeGreaterThanOrEqual(5);
        // The card's background: short, muted, small (the board's one small file per game behind the CDN).
        expect(statSync(join(DIR, game.preview.clip.slice('/catalog/'.length))).size).toBeLessThan(1024 * 1024);
      }
      for (const [slot, url] of urls) {
        expect(url.startsWith('/catalog/'), `${file} ${slot}`).toBe(true);
        const path = join(DIR, url.slice('/catalog/'.length));
        expect(existsSync(path), `${file} ${slot} -> ${url}`).toBe(true);
        expect(readFileSync(path).length).toBeGreaterThan(40);
      }
    }
    expect(clips, 'two or three games carry a recorded clip').toBeGreaterThanOrEqual(2);
  });

  it('is exactly what the definitions build (run `npm run catalog` after editing definitions.ts)', () => {
    const problems = checkCatalog(DIR, buildCatalog(DEFINITIONS));
    expect(problems).toEqual([]);
  });
});
