import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { describeIssues, getManifest, validateGame, type Game } from '@sap/templates';
import { svgFor, wavFor } from './assets';
import type { GameDefinition } from './definitions';

/**
 * The catalog form's engine. `buildCatalog` is pure: definitions in, a list of files out (game
 * JSON validated by `validateGame`, an `index.json`, and the stand-in assets), the same bytes for
 * the same definitions. `writeCatalog` puts them on disk and removes what the definitions no
 * longer name, so a rerun converges; `checkCatalog` says how the disk differs from the build.
 */
export interface CatalogFile {
  /** Relative to the catalog folder, posix separators (it doubles as the URL path). */
  path: string;
  content: string | Uint8Array;
}

export interface CatalogIndexEntry {
  id: string;
  template: string;
  title: string;
  creator: string;
  tags: string[];
  length: 'short' | 'medium';
  /** Root-relative URL of the game JSON on the feed origin. */
  url: string;
}

export interface CatalogIndex {
  games: CatalogIndexEntry[];
}

export interface BuiltCatalog {
  games: Game[];
  index: CatalogIndex;
  files: CatalogFile[];
}

/** Where the catalog lives, as served by the feed origin. */
export const CATALOG_URL_BASE = '/catalog';
export const INDEX_FILE = 'index.json';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** FNV-1a over a string: a stable seed per asset. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export class CatalogFormError extends Error {
  constructor(
    message: string,
    readonly gameId: string | null = null,
  ) {
    super(gameId ? `${gameId}: ${message}` : message);
    this.name = 'CatalogFormError';
  }
}

export function buildGame(def: GameDefinition): { game: Game; files: CatalogFile[] } {
  const manifest = getManifest(def.template);
  if (!manifest) throw new CatalogFormError(`unknown template "${def.template}"`, def.id);
  const skip = new Set(def.skipSlots ?? []);
  const files: CatalogFile[] = [];
  const assets: Record<string, string> = {};
  for (const slot of manifest.assetSlots) {
    if (skip.has(slot.id)) continue;
    const ext = slot.kind === 'image' ? 'svg' : 'wav';
    const path = posix.join('assets', def.id, `${slot.id}.${ext}`);
    const seed = seedOf(`${def.id}/${slot.id}`);
    const content = slot.kind === 'image' ? svgFor(def.template, slot.id, slot.size ?? { w: 128, h: 128 }, def.palette, seed) : wavFor(slot.id, seed);
    if (content === null) throw new CatalogFormError(`no stand-in generator for ${slot.kind} slot "${slot.id}"`, def.id);
    files.push({ path, content });
    assets[slot.id] = posix.join(CATALOG_URL_BASE, path);
  }
  const game: Game = {
    id: def.id,
    template: def.template,
    version: manifest.version,
    title: def.title,
    creator: def.creator,
    source: 'engine',
    tags: def.tags,
    length: def.length,
    assets,
    params: def.params,
    texts: def.texts,
    levels: def.levels,
  };
  const checked = validateGame(manifest, game);
  if (!checked.ok) throw new CatalogFormError(`does not fit template "${def.template}":\n${describeIssues(checked.issues)}`, def.id);
  files.push({ path: `${def.id}.json`, content: json(game) });
  return { game, files };
}

export function buildCatalog(definitions: ReadonlyArray<GameDefinition>): BuiltCatalog {
  const ids = new Set<string>();
  const titles = new Set<string>();
  const games: Game[] = [];
  const files: CatalogFile[] = [];
  for (const def of definitions) {
    if (ids.has(def.id)) throw new CatalogFormError('duplicate id', def.id);
    if (titles.has(def.title.toLowerCase())) throw new CatalogFormError(`duplicate title "${def.title}"`, def.id);
    ids.add(def.id);
    titles.add(def.title.toLowerCase());
    const built = buildGame(def);
    games.push(built.game);
    files.push(...built.files);
  }
  const index: CatalogIndex = {
    games: games.map((g) => ({ id: g.id, template: g.template, title: g.title, creator: g.creator, tags: g.tags, length: g.length, url: `${CATALOG_URL_BASE}/${g.id}.json` })),
  };
  files.push({ path: INDEX_FILE, content: json(index) });
  return { games, index, files };
}

const toBytes = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content));

/** Files on disk that a build would not write: stray game JSON and asset folders of games that are gone. */
export function strayFiles(dir: string, built: BuiltCatalog): string[] {
  if (!existsSync(dir)) return [];
  const wanted = new Set(built.files.map((f) => f.path));
  const stray: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.json') && !wanted.has(name)) stray.push(name);
  }
  const assetsDir = join(dir, 'assets');
  if (existsSync(assetsDir)) {
    for (const id of readdirSync(assetsDir)) {
      const folder = join(assetsDir, id);
      if (!statSync(folder).isDirectory()) {
        stray.push(posix.join('assets', id));
        continue;
      }
      for (const file of readdirSync(folder)) {
        const rel = posix.join('assets', id, file);
        if (!wanted.has(rel)) stray.push(rel);
      }
    }
  }
  return stray.sort();
}

export interface WriteReport {
  written: string[];
  unchanged: string[];
  removed: string[];
}

/** Writes the build into `dir` (creating it), touching only files whose bytes change, and removes strays. */
export function writeCatalog(dir: string, built: BuiltCatalog): WriteReport {
  const report: WriteReport = { written: [], unchanged: [], removed: [] };
  mkdirSync(dir, { recursive: true });
  for (const file of built.files) {
    const target = join(dir, file.path);
    const bytes = toBytes(file.content);
    if (existsSync(target) && readFileSync(target).equals(bytes)) {
      report.unchanged.push(file.path);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    report.written.push(file.path);
  }
  for (const stray of strayFiles(dir, built)) {
    rmSync(join(dir, stray), { recursive: true, force: true });
    report.removed.push(stray);
  }
  const assetsDir = join(dir, 'assets');
  if (existsSync(assetsDir)) {
    for (const id of readdirSync(assetsDir)) {
      const folder = join(assetsDir, id);
      if (statSync(folder).isDirectory() && readdirSync(folder).length === 0) rmSync(folder, { recursive: true, force: true });
    }
  }
  return report;
}

/** How `dir` differs from the build: one line per missing, changed or stray file; empty when up to date. */
export function checkCatalog(dir: string, built: BuiltCatalog): string[] {
  const problems: string[] = [];
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (!existsSync(target)) problems.push(`missing: ${file.path}`);
    else if (!readFileSync(target).equals(toBytes(file.content))) problems.push(`differs: ${file.path}`);
  }
  for (const stray of strayFiles(dir, built)) problems.push(`stray: ${stray}`);
  return problems;
}
