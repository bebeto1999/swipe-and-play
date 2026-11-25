import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { builtLibrary, imageFor } from '@sap/assets';
import { CLIP_FORMATS, MEDIA_MANIFEST_FILE, THIRD_PARTY_TEMPLATE, drawingProblem, encodeDrawing, type CategoryId, type GameLength, type MoodId, type ThirdPartySource } from '@sap/shared';
import { CLIP_MANIFEST_FILE, categoryOf, checkLength, describeIssues, findLibraryEntry, gameNameProblems, getManifest, previewClips, validateEntry, validateGame, variantOf, type Game, type GameEntry, type GamePreview, type Library, type ThirdPartyGame } from '@sap/templates';
import { nameProblems } from '@sap/shared/names';
import { buildPosterFor, posterFor } from './assets';
import { clipProblems } from './clips/manifest';
import { isExternalDefinition, type CatalogDefinition, type ExternalDefinition, type GameDefinition } from './definitions';
import { drawingSvg, pixelsOfArt } from './drawnGames';

/**
 * The catalog form's engine. `buildCatalog` is pure: definitions in, a list of files out (game
 * JSON validated by `validateGame`, an `index.json`, and each game's poster), the same bytes for
 * the same definitions. A game's assets are entries of the built-in library (step 19): its slots
 * name `/library/<template>/<slot>/<look>.svg|wav` URLs by the definition's looks, and the library
 * itself is written by `@sap/assets` (the CLI writes it first). `writeCatalog` puts them on disk and removes what the definitions no
 * longer name, so a rerun converges; `checkCatalog` says how the disk differs from the build.
 *
 * Recorded files (step 12): a preview clip is made by `npm run catalog:clips` (Playwright records
 * the game's preview through the feed's own host), not by the form, and a video never encodes to the
 * same bytes twice. The build names such files in `recorded`; the write leaves them alone, the stray
 * scan keeps them and the check asks only that they exist and are not empty. Step 22: a clip is
 * named with its other encoding and its still (`clipFiles`), and the clip manifest `clips.json` the
 * recorder writes beside them is a recorded file too; the check reads it (`clips/manifest.ts`):
 * every game with a clip has its entry, each file within the budget and the one the entry describes.
 *
 * Third-party builds (step 21, `ExternalDefinition`): an entry JSON validated by `validateEntry`, a
 * stand-in poster and an index line with `source`, `template: "html5"` and `build`; no assets.
 */
export interface CatalogFile {
  /** Relative to the catalog folder, posix separators (it doubles as the URL path). */
  path: string;
  content: string | Uint8Array;
}

export interface CatalogIndexEntry {
  id: string;
  /** A third-party build's source (step 21); absent for an engine game. */
  source?: ThirdPartySource;
  /** The engine template, or `html5` (`THIRD_PARTY_TEMPLATE`) for a build: the feed order's key. */
  template: string;
  /**
   * v1.2 step 3: the game's variant (`variantOf`: its variant params off their defaults, `double-jump+shield`), only
   * when it has one, so every line of a game made before the variants is unchanged; the feed's spread counts it.
   */
  variant?: string;
  /** The template's category (step 20): derived from its manifest, never typed per game. */
  category: CategoryId;
  title: string;
  creator: string;
  /** v1.1 step 3: the creator's handle, the card's link to the creator page (every first-party game: the house account's). */
  creatorHandle?: string;
  /** Moods from the vocabulary (step 20). */
  tags: MoodId[];
  length: GameLength;
  /** Root-relative URL of the game JSON on the feed origin. */
  url: string;
  /** The card's preview (step 12): poster, clip and its length, root-relative like `url`. */
  preview?: GamePreview;
  /** Handle mode (step 13): the game keeps vertical swipes; the feed shows an edge handle to leave. */
  handleMode?: boolean;
  /** A third-party build's page on the game origin (step 21), root-relative; absent for an engine game. */
  build?: string;
}

export interface CatalogIndex {
  games: CatalogIndexEntry[];
}

export interface BuiltCatalog {
  /** The engine games (validated against their manifests). */
  games: Game[];
  /** The third-party builds (step 21, validated by `validateEntry`). */
  external: ThirdPartyGame[];
  /** Every game in hand order, both kinds: what the index lists. */
  entries: GameEntry[];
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
/** A clip's still (step 22): its first frame as a WebP picture, named from the clip's stem. */
export const STILL_EXTENSION = 'webp';

/**
 * The preview files a clip name stands for (step 22): the clip as named (`clip`), every encoding of
 * it from its stem in `CLIP_FORMATS` order, MP4 first (`clips`), and its still; all recorded by
 * `npm run catalog:clips`, none written by the form. URLs are root-relative like the poster's.
 */
export function clipFiles(id: string, clip: string): { preview: Pick<GamePreview, 'clip' | 'clips' | 'still'>; recorded: string[] } {
  if (/[/\\]/.test(clip)) throw new CatalogFormError(`a clip is a file name under assets/${id}/, not a path: "${clip}"`, id);
  const dot = clip.lastIndexOf('.');
  const stem = dot > 0 ? clip.slice(0, dot) : clip;
  const encodings = CLIP_FORMATS.map((format) => `${stem}.${format.ext}`);
  const still = `${stem}.${STILL_EXTENSION}`;
  const url = (file: string) => posix.join(CATALOG_URL_BASE, 'assets', id, file);
  const files = encodings.includes(clip) ? encodings : [clip];
  return {
    preview: { clip: url(clip), clips: files.map(url), still: url(still) },
    recorded: [...files, still].map((file) => posix.join('assets', id, file)),
  };
}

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
  for (const key of Object.keys(def.drawings ?? {})) {
    if (!manifest.assetSlots.some((s) => s.id === key && s.kind === 'image')) throw new CatalogFormError(`drawings names "${key}", not a picture slot of "${def.template}"`, def.id);
  }
  for (const slot of manifest.assetSlots) {
    if (skip.has(slot.id)) continue;
    // v1.2 step 6: a slot drawn in the pixel tool: the tool's PNG beside the poster, the poster draws it as rects.
    const art = def.drawings?.[slot.id];
    if (art) {
      const drawing = pixelsOfArt(art);
      const bytes = encodeDrawing(drawing);
      const problem = drawingProblem(bytes);
      if (problem) throw new CatalogFormError(`the drawing for "${slot.id}" is not a drawing: ${problem}`, def.id);
      const path = posix.join('assets', def.id, `${slot.id}.png`);
      files.push({ path, content: bytes });
      assets[slot.id] = posix.join(CATALOG_URL_BASE, path);
      sprites[slot.id] = drawingSvg(drawing);
      continue;
    }
    const look = lookFor(def, slot);
    const entry = findLibraryEntry(library, def.template, slot.id, look);
    if (!entry || entry.kind !== slot.kind) throw new CatalogFormError(`the library has no "${look}" ${slot.kind} for slot "${slot.id}"`, def.id);
    assets[slot.id] = entry.url;
    const picture = slot.kind === 'image' ? imageFor(def.template, slot.id, look) : null;
    if (picture) sprites[slot.id] = picture;
  }
  // The preview: a poster for every game, a recorded clip for the ones that ask for one.
  const posterPath = posix.join('assets', def.id, POSTER_FILE);
  // v1.2 step 2: a story's poster shows its first scene (its place and its character).
  const first = def.content?.kind === 'story' ? def.content.scenes[0] : undefined;
  const posterSprites = first ? { place: sprites[first.place], ...(first.who ? { who: sprites[first.who] } : {}) } : sprites;
  // v1.2 step 3: the params too, so a variant shows on the poster (none of an older game's params draws anything new).
  const poster = posterFor(def.template, def.palette, seedOf(`${def.id}/poster`), undefined, posterSprites, def.params);
  if (poster === null) throw new CatalogFormError(`no poster generator for template "${def.template}"`, def.id);
  files.push({ path: posterPath, content: poster });
  let preview: GamePreview = { poster: posix.join(CATALOG_URL_BASE, posterPath) };
  if (def.preview?.clip) {
    const clip = clipFiles(def.id, def.preview.clip);
    recorded.push(...clip.recorded);
    preview = { ...preview, ...clip.preview };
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
    ...(def.content ? { content: def.content } : {}),
    ...(def.rules ? { rules: def.rules } : {}),
  };
  const checked = validateGame(manifest, game);
  if (!checked.ok) throw new CatalogFormError(`does not fit template "${def.template}":\n${describeIssues(checked.issues)}`, def.id);
  // The length rule (step 20): a length far off its band was refused above; one just outside it warns.
  const length = checkLength(manifest, game);
  const warnings = length.verdict === 'warn' && length.message ? [`${def.id}: ${length.message}`] : [];
  files.push({ path: `${def.id}.json`, content: json(game) });
  return { game, files, recorded, warnings };
}

/**
 * A third-party build's catalog files (step 21): its entry JSON (validated by `validateEntry`: moods,
 * a declared category, a length taken as declared, a build path on the game origin) and a stand-in
 * poster. No assets, params or levels: the build brings its own. A clip is recorded, like an engine
 * game's (step 22 records builds too).
 */
export function buildExternal(def: ExternalDefinition): { entry: ThirdPartyGame; files: CatalogFile[]; recorded: string[] } {
  const files: CatalogFile[] = [];
  const recorded: string[] = [];
  const posterPath = posix.join('assets', def.id, POSTER_FILE);
  files.push({ path: posterPath, content: buildPosterFor(def.palette, seedOf(`${def.id}/poster`)) });
  let preview: GamePreview = { poster: posix.join(CATALOG_URL_BASE, posterPath) };
  if (def.preview?.clip) {
    const clip = clipFiles(def.id, def.preview.clip);
    recorded.push(...clip.recorded);
    preview = { ...preview, ...clip.preview };
    if (def.preview.seconds !== undefined) preview.seconds = def.preview.seconds;
  }
  const entry: ThirdPartyGame = {
    id: def.id,
    source: def.source,
    title: def.title,
    creator: def.creator,
    category: def.category,
    tags: def.tags,
    length: def.length,
    build: def.build,
    preview,
    ...(def.handleMode ? { handleMode: true } : {}),
  };
  const checked = validateEntry(entry);
  if (!checked.ok) throw new CatalogFormError(`is not a valid ${def.source} entry:\n${describeIssues(checked.issues)}`, def.id);
  files.push({ path: `${def.id}.json`, content: json(entry) });
  return { entry, files, recorded };
}

/** The index line of a third-party build: its source, the shared `html5` key as its template, and its build path. */
function externalIndexEntry(entry: ThirdPartyGame, creatorHandle?: string): CatalogIndexEntry {
  return {
    id: entry.id,
    source: entry.source,
    template: THIRD_PARTY_TEMPLATE,
    category: entry.category,
    title: entry.title,
    creator: entry.creator,
    ...(creatorHandle ? { creatorHandle } : {}),
    tags: entry.tags,
    length: entry.length,
    url: `${CATALOG_URL_BASE}/${entry.id}.json`,
    build: entry.build,
    ...(entry.preview ? { preview: entry.preview } : {}),
    ...(entry.handleMode ? { handleMode: true } : {}),
  };
}

/**
 * The whole catalog from its definitions, in their order: engine games (`GameDefinition`) and, since
 * step 21, third-party builds (`ExternalDefinition`). Ids and titles are unique across both.
 */
export function buildCatalog(definitions: ReadonlyArray<CatalogDefinition>): BuiltCatalog {
  const ids = new Set<string>();
  const titles = new Set<string>();
  const games: Game[] = [];
  const external: ThirdPartyGame[] = [];
  const entries: GameEntry[] = [];
  const files: CatalogFile[] = [];
  const recorded: string[] = [];
  const warnings: string[] = [];
  const handles = new Map<string, string>();
  for (const def of definitions) {
    if (def.creatorHandle) handles.set(def.id, def.creatorHandle);
    if (ids.has(def.id)) throw new CatalogFormError('duplicate id', def.id);
    if (titles.has(def.title.toLowerCase())) throw new CatalogFormError(`duplicate title "${def.title}"`, def.id);
    ids.add(def.id);
    titles.add(def.title.toLowerCase());
    if (isExternalDefinition(def)) {
      const built = buildExternal(def);
      external.push(built.entry);
      entries.push(built.entry);
      files.push(...built.files);
      recorded.push(...built.recorded);
      continue;
    }
    const built = buildGame(def);
    games.push(built.game);
    entries.push(built.game as GameEntry);
    files.push(...built.files);
    recorded.push(...built.recorded);
    warnings.push(...built.warnings);
  }
  const category = (template: string): CategoryId => {
    const manifest = getManifest(template);
    if (!manifest) throw new CatalogFormError(`unknown template "${template}"`);
    return categoryOf(manifest);
  };
  const variant = (game: Game): string => {
    const manifest = getManifest(game.template);
    return manifest ? variantOf(manifest, game.params) : '';
  };
  const index: CatalogIndex = {
    games: entries.map((g) =>
      g.source !== 'engine'
        ? externalIndexEntry(g, handles.get(g.id))
        : {
            id: g.id,
            template: g.template,
            ...(variant(g) ? { variant: variant(g) } : {}),
            category: category(g.template),
            title: g.title,
            creator: g.creator,
            ...(handles.has(g.id) ? { creatorHandle: handles.get(g.id) } : {}),
            tags: g.tags,
            length: g.length,
            url: `${CATALOG_URL_BASE}/${g.id}.json`,
            ...(g.preview ? { preview: g.preview } : {}),
            ...(g.handleMode ? { handleMode: true } : {}),
          },
    ),
  };
  files.push({ path: INDEX_FILE, content: json(index) });
  // The clip manifest (step 22), written by the recorder beside the clips.
  if (entries.some((e) => previewClips(e.preview).length > 0)) recorded.push(CLIP_MANIFEST_FILE);
  return { games, external, entries, index, files, recorded, warnings };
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
  // Step 28: the media manifest is written by `npm run media:upload` and checked by `catalog:check`, never a stray.
  const wanted = new Set([...built.files.map((f) => f.path), ...built.recorded, MEDIA_MANIFEST_FILE]);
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
  problems.push(...clipProblems(dir, built.entries));
  for (const stray of strayFiles(dir, built)) problems.push(`stray: ${stray}`);
  problems.push(...catalogNameProblems(built));
  return problems;
}

/**
 * v2.0 step 9 (`e2names`): other games' names in the first-party catalog, as a creator's game is held to them (`@sap/templates`
 * `gameNameProblems` over every engine game's title and start card's title, its sentences skipped; `@sap/shared` `nameProblems` over every build's title).
 * `catalog:check` (and so `games:sql` and `deploy`) fails on one; the fix is a new name in `definitions.ts`.
 */
export function catalogNameProblems(built: Pick<BuiltCatalog, 'games' | 'external'>): string[] {
  const problems: string[] = [];
  for (const game of built.games) for (const p of gameNameProblems(game)) problems.push(`names: ${game.id} ${p.field} "${p.text}": ${p.message}`);
  for (const entry of built.external) for (const p of nameProblems([{ text: entry.title, title: true }])) problems.push(`names: ${entry.id} title "${p.text}": ${p.message}`);
  return problems;
}
