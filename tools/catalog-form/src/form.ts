import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { builtLibrary, imageFor } from '@sap/assets';
import type { CategoryId, GameLength, MoodId } from '@sap/shared';
import { categoryOf, checkLength, describeIssues, findLibraryEntry, getManifest, validateGame, type Game, type GamePreview, type Library } from '@sap/templates';
import { posterFor } from './assets';
import type { GameDefinition } from './definitions';

/**
 * The catalog form's engine. `buildCatalog` is pure: definitions in, a list of files out (game
 * JSON validated by `validateGame`, an `index.json`, and each game's poster), the same bytes for
 * the same definitions. A game's assets are entries of the built-in library (step 19): its slots
 * name `/library/<template>/<slot>/<look>.svg|wav` URLs by the definition's looks, and the library
 * itself is written by `@sap/assets` (the CLI writes it first). `writeCatalog` puts them on disk and removes what the definitions no
 * longer name, so a rerun converges; `checkCatalog` says how the disk differs from the build.
 *
 * Recorded files (step 12): a preview clip is made by `npm run catalog:clips` (Playwright records
 * the play page), not by the form, and a video never encodes to the same bytes twice. The build
 * names such files in `recorded`; the write leaves them alone, the stray scan keeps them and the
 * check asks only that they exist and are not empty.
 */
export interface CatalogFile {
  /** Relative to the catalog folder, posix separators (it doubles as the URL path). */
  path: string;
  content: string | Uint8Array;
}

export interface CatalogIndexEntry {
  id: string;
  template: string;
  /** The template's category (step 20): derived from its manifest, never typed per game. */
  category: CategoryId;
  title: string;
  creator: string;
  /** Moods from the vocabulary (step 20). */
  tags: MoodId[];
  length: GameLength;
  /** Root-relative URL of the game JSON on the feed origin. */
  url: string;
  /** The card's preview (step 12): poster, clip and its length, root-relative like `url`. */
  preview?: GamePreview;
  /** Handle mode (step 13): the game keeps vertical swipes; the feed shows an edge handle to leave. */
  handleMode?: boolean;
}

export interface CatalogIndex {
  games: CatalogIndexEntry[];
}

export interface BuiltCatalog {
  games: Game[];
  index: CatalogIndex;
  files: CatalogFile[];
  /** Files the catalog needs that the form does not write (the recorded clips), relative like `files[].path`. */
  recorded: string[];
  /** Declared lengths within the margin of their band but outside it (step 20): the CLI prints them, the tests want none. */
  warnings: string[];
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

/** Where a game's poster and clip live, under its own asset folder. */
export const POSTER_FILE = 'poster.svg';

/** The look a definition gives one slot: its own override, else the game's picture or sound look. */
export function lookFor(def: GameDefinition, slot: { id: string; kind: 'image' | 'sound' }): string {
  return def.looks?.[slot.id] ?? (slot.kind === 'image' ? def.look : def.sound);
}

export function buildGame(def: GameDefinition, library: Library = builtLibrary().library): { game: Game; files: CatalogFile[]; recorded: string[]; warnings: string[] } {
  const manifest = getManifest(def.template);
  if (!manifest) throw new CatalogFormError(`unknown template "${def.template}"`, def.id);
  const skip = new Set(def.skipSlots ?? []);
  const files: CatalogFile[] = [];
  const recorded: string[] = [];
  const assets: Record<string, string> = {};
  const sprites: Record<string, string> = {};
  for (const key of Object.keys(def.looks ?? {})) {
    if (!manifest.assetSlots.some((s) => s.id === key)) throw new CatalogFormError(`looks names "${key}", not an asset slot of "${def.template}"`, def.id);
  }
  for (const slot of manifest.assetSlots) {
    if (skip.has(slot.id)) continue;
    const look = lookFor(def, slot);
    const entry = findLibraryEntry(library, def.template, slot.id, look);
    if (!entry || entry.kind !== slot.kind) throw new CatalogFormError(`the library has no "${look}" ${slot.kind} for slot "${slot.id}"`, def.id);
    assets[slot.id] = entry.url;
    const picture = slot.kind === 'image' ? imageFor(def.template, slot.id, look) : null;
    if (picture) sprites[slot.id] = picture;
  }
  // The preview: a poster for every game, a recorded clip for the ones that ask for one.
  const posterPath = posix.join('assets', def.id, POSTER_FILE);
  const poster = posterFor(def.template, def.palette, seedOf(`${def.id}/poster`), undefined, sprites);
  if (poster === null) throw new CatalogFormError(`no poster generator for template "${def.template}"`, def.id);
  files.push({ path: posterPath, content: poster });
  const preview: GamePreview = { poster: posix.join(CATALOG_URL_BASE, posterPath) };
  if (def.preview?.clip) {
    if (/[/\\]/.test(def.preview.clip)) throw new CatalogFormError(`a clip is a file name under assets/${def.id}/, not a path: "${def.preview.clip}"`, def.id);
    const clipPath = posix.join('assets', def.id, def.preview.clip);
    recorded.push(clipPath);
    preview.clip = posix.join(CATALOG_URL_BASE, clipPath);
    if (def.preview.seconds !== undefined) preview.seconds = def.preview.seconds;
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
    preview,
    ...(def.handleMode ? { handleMode: true } : {}),
  };
  const checked = validateGame(manifest, game);
  if (!checked.ok) throw new CatalogFormError(`does not fit template "${def.template}":\n${describeIssues(checked.issues)}`, def.id);
  // The length rule (step 20): a length far off its band was refused above; one just outside it warns.
  const length = checkLength(manifest, game);
  const warnings = length.verdict === 'warn' && length.message ? [`${def.id}: ${length.message}`] : [];
  files.push({ path: `${def.id}.json`, content: json(game) });
  return { game, files, recorded, warnings };
}

export function buildCatalog(definitions: ReadonlyArray<GameDefinition>): BuiltCatalog {
  const ids = new Set<string>();
  const titles = new Set<string>();
  const games: Game[] = [];
  const files: CatalogFile[] = [];
  const recorded: string[] = [];
  const warnings: string[] = [];
  for (const def of definitions) {
    if (ids.has(def.id)) throw new CatalogFormError('duplicate id', def.id);
    if (titles.has(def.title.toLowerCase())) throw new CatalogFormError(`duplicate title "${def.title}"`, def.id);
    ids.add(def.id);
    titles.add(def.title.toLowerCase());
    const built = buildGame(def);
    games.push(built.game);
    files.push(...built.files);
    recorded.push(...built.recorded);
    warnings.push(...built.warnings);
  }
  const category = (template: string): CategoryId => {
    const manifest = getManifest(template);
    if (!manifest) throw new CatalogFormError(`unknown template "${template}"`);
    return categoryOf(manifest);
  };
  const index: CatalogIndex = {
    games: games.map((g) => ({
      id: g.id,
      template: g.template,
      category: category(g.template),
      title: g.title,
      creator: g.creator,
      tags: g.tags,
      length: g.length,
      url: `${CATALOG_URL_BASE}/${g.id}.json`,
      ...(g.preview ? { preview: g.preview } : {}),
      ...(g.handleMode ? { handleMode: true } : {}),
    })),
  };
  files.push({ path: INDEX_FILE, content: json(index) });
  return { games, index, files, recorded, warnings };
}

const toBytes = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content));

/** The recorded files (clips) the disk lacks, or holds empty. */
export function missingRecorded(dir: string, built: BuiltCatalog): string[] {
  return built.recorded.filter((path) => {
    const target = join(dir, path);
    return !existsSync(target) || statSync(target).size === 0;
  });
}

/** Files on disk that a build would not write: stray game JSON and asset folders of games that are gone. */
export function strayFiles(dir: string, built: BuiltCatalog): string[] {
  if (!existsSync(dir)) return [];
  const wanted = new Set([...built.files.map((f) => f.path), ...built.recorded]);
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
  /** Recorded files (clips) the catalog names but the disk lacks: `npm run catalog:clips` makes them. */
  missing: string[];
}

/**
 * Writes the build into `dir` (creating it), touching only files whose bytes change, and removes
 * strays. Recorded files are left as they are and reported when missing.
 */
export function writeCatalog(dir: string, built: BuiltCatalog): WriteReport {
  const report: WriteReport = { written: [], unchanged: [], removed: [], missing: [] };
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
  report.missing = missingRecorded(dir, built);
  return report;
}

/**
 * How `dir` differs from the build: one line per missing, changed or stray file, and per recorded
 * file that is absent or empty (`missing:` too); empty when up to date.
 */
export function checkCatalog(dir: string, built: BuiltCatalog): string[] {
  const problems: string[] = [];
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (!existsSync(target)) problems.push(`missing: ${file.path}`);
    else if (!readFileSync(target).equals(toBytes(file.content))) problems.push(`differs: ${file.path}`);
  }
  for (const path of missingRecorded(dir, built)) problems.push(`missing: ${path} (recorded by npm run catalog:clips)`);
  for (const stray of strayFiles(dir, built)) problems.push(`stray: ${stray}`);
  return problems;
}
