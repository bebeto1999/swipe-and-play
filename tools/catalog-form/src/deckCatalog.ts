import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP_FORMATS, HOUSE_HANDLE, HOUSE_NAME, MEDIA_MANIFEST_FILE, type MoodId } from '@sap/shared';
import { CLASSIC_TEMPLATES, RETIRE_RULES, type CatalogV2Deck, type CatalogV2Index, type Sunset } from '@sap/shared/catalog-v2';
import { deckCategory, deckKinds, deckNameProblems, deckTemplateKey, describeIssues, validateDeck, type CardKind, type Deck, type Dial } from '@sap/deck';
import { packSlotIds, validateAtlasManifest } from '@sap/deck/atlas';
import { convertGame } from '@sap/deck/convert';
import { CLIP_MANIFEST_FILE, type Game, type GamePreview } from '@sap/templates';
import { clipProblems, type ClipGame } from './clips/manifest';
import { deckPosterSvg, diskPosterSources, type DeckPosterSources } from './deckPoster';
import { DECK_DEFINITIONS, type DeckDefinition } from './decks';
import type { CatalogFile } from './form';
import { gamesSql, type MirrorRow } from './games-sql';

/**
 * v2.0 step 20 (`e2catlg`): the gated catalog, `apps/web/catalog-v2/` (served at `/catalog/v2/*` by the dev server and by a
 * build with `VITE_SAP_V2_CATALOG=1` only; never by the live site until the owner's switch). `npm run catalog` writes it
 * beside the v1 catalog and `npm run catalog:check` fails while it differs from what the definitions build:
 *
 * - one deck JSON a definition (`<id>.json`): the fixture under its catalog id, credited to the house account (`HOUSE_NAME`,
 *   the creator line links `HOUSE_HANDLE`), without what a fixture carries for the harness (a preview, a remix chain, bricks),
 *   valid with its pack's slots and the names check (`validateDeck` runs it last; `deckNameProblems` says which name);
 * - `index.json` (`CatalogV2Index`): the decks' lines, the v1 engine games that convert (played on the v2 runtime under their
 *   own ids while the gate is on), the Classic shelf (the first three templates' games) and the retirement list
 *   (`retire.sunsets`, empty until the owner runs the hold-rate query: the mechanism is `@sap/shared/catalog-v2`).
 */
export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const CATALOG_V2_DIR = join(REPO_ROOT, 'apps', 'web', 'catalog-v2');
export const DECK_FIXTURES_DIR = join(REPO_ROOT, 'packages', 'deck', 'fixtures');
export const PUBLIC_DIR = join(REPO_ROOT, 'apps', 'web', 'public');
export const PACKS_DIR = join(PUBLIC_DIR, 'packs');
export const CATALOG_V2_URL = '/catalog/v2';
export const CATALOG_V2_INDEX = 'index.json';
/** The URL prefix the gated folder is served at: its files' paths under it are their paths in `apps/web/catalog-v2/`. */
export const CATALOG_V2_BASE = `${CATALOG_V2_URL}/`;

/**
 * The deck media step: every deck's media, as a v1 catalog game's (`docs/game-host.md` "Preview clips"), in the GATED folder so
 * a build without the flag carries none: `assets/<id>/poster.svg` (the form's deterministic drawing, `deckPoster.ts`, written
 * here and checked byte for byte), and `assets/<id>/preview.mp4|webm|webp` (recorded from real play by `npm run catalog:clips`,
 * listed in the gated `clips.json`, put in R2 by `npm run media:upload`, which writes the gated `media.json`).
 */
export const DECK_POSTER_FILE = 'poster.svg';
export const DECK_CLIP_STEM = 'preview';
export const DECK_STILL_EXTENSION = 'webp';
/** A deck's clip: 7 s, as the v1 catalog's. */
export const DECK_CLIP_SECONDS = 7;

/** A deck's preview files: the poster the form draws, the clips and still the recorder makes (root-relative URLs), and the recorded paths. */
export function deckPreview(id: string): { preview: GamePreview; recorded: string[] } {
  const rel = (file: string) => posix.join('assets', id, file);
  const url = (file: string) => `${CATALOG_V2_BASE}${rel(file)}`;
  const clips = CLIP_FORMATS.map((format) => `${DECK_CLIP_STEM}.${format.ext}`);
  const still = `${DECK_CLIP_STEM}.${DECK_STILL_EXTENSION}`;
  return {
    preview: { poster: url(DECK_POSTER_FILE), clips: clips.map(url), still: url(still), seconds: DECK_CLIP_SECONDS },
    recorded: [...clips, still].map(rel),
  };
}

/** The dials a deck's Lite template shows, by its cards' kinds (the rest of the deck is Studio's). */
const LITE_DIALS: Readonly<Record<CardKind, readonly Dial[]>> = {
  run: ['speed', 'gravity', 'timeOfDay'],
  arena: ['speed', 'chaos', 'darkness'],
  aim: ['gravity', 'bounce', 'timeOfDay'],
  beat: ['timeOfDay', 'darkness'],
  ask: ['timeOfDay', 'darkness'],
  tell: ['timeOfDay', 'darkness'],
  dress: ['timeOfDay'],
};

/** A deck's Lite knobs: its kinds' dials, in the order the kinds first come, each once. */
export function liteKnobs(kinds: readonly CardKind[]): Dial[] {
  const out: Dial[] = [];
  for (const kind of kinds) for (const dial of LITE_DIALS[kind]) if (!out.includes(dial)) out.push(dial);
  return out;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const slotsOf = (pack: string): string[] => {
  const file = join(PACKS_DIR, pack, 'pack.json');
  if (!existsSync(file)) throw new Error(`no pack "${pack}" on disk (apps/web/public/packs/${pack}/pack.json)`);
  const v = validateAtlasManifest(JSON.parse(readFileSync(file, 'utf8')));
  if (!v.ok) throw new Error(`pack "${pack}": ${describeIssues(v.issues)}`);
  return packSlotIds(v.deck);
};

export class DeckCatalogError extends Error {
  constructor(readonly problems: string[]) {
    super(`the gated catalog cannot be built:\n${problems.join('\n')}`);
  }
}

/** One definition's deck: the fixture as the catalog's game (its id, title and the house's credit). */
export function catalogDeck(def: DeckDefinition, read: (from: string) => unknown = readFixture): Deck {
  const fixture = read(def.from) as Record<string, unknown>;
  const { preview: _preview, remix: _remix, bricks: _bricks, ...rest } = fixture;
  const candidate = { ...rest, id: def.id, source: 'engine', creator: HOUSE_NAME, ...(def.title ? { title: def.title } : {}), ...(def.progress ? { progress: def.progress } : {}) };
  const pack = typeof fixture.pack === 'string' ? fixture.pack : '';
  const v = validateDeck(candidate, { packSlots: slotsOf(pack) });
  if (!v.ok) {
    const names = deckNameProblems(candidate).map((p) => `${p.path} "${p.text}": ${p.message}`);
    throw new DeckCatalogError([`${def.id} (${def.from}): ${describeIssues(v.issues)}`, ...names]);
  }
  return v.deck;
}

export function readFixture(from: string): unknown {
  return JSON.parse(readFileSync(join(DECK_FIXTURES_DIR, `${from}.json`), 'utf8'));
}

export interface BuiltDeckCatalog {
  index: CatalogV2Index;
  decks: Deck[];
  files: CatalogFile[];
  /** The deck media step: the decks as the clip tools read them (id and preview), in catalog order. */
  entries: ClipGame[];
  /** Files the gated catalog needs that the form does not write (the recorded clips, stills and `clips.json`). */
  recorded: string[];
}

/**
 * The gated catalog from the definitions and the v1 catalog's engine games (`v1`, in hand order). Refuses (throws
 * `DeckCatalogError`) a deck that does not validate, an id twice or an id a v1 game has.
 */
export function buildDeckCatalog(v1: readonly Game[], definitions: readonly DeckDefinition[] = DECK_DEFINITIONS, sunsets: readonly Sunset[] = [], read?: (from: string) => unknown, sources: DeckPosterSources = diskPosterSources(PUBLIC_DIR)): BuiltDeckCatalog {
  const problems: string[] = [];
  const taken = new Set(v1.map((g) => g.id));
  const seen = new Set<string>();
  for (const def of definitions) {
    if (taken.has(def.id)) problems.push(`${def.id}: a v1 game of the catalog has this id`);
    if (seen.has(def.id)) problems.push(`${def.id}: twice in the definitions`);
    seen.add(def.id);
  }
  if (problems.length) throw new DeckCatalogError(problems);
  const decks = definitions.map((def) => catalogDeck(def, read));
  const media = decks.map((deck) => deckPreview(deck.id));
  const posters = decks.map((deck) => {
    const svg = deckPosterSvg(deck, sources);
    if (svg === null) problems.push(`${deck.id}: no poster (its pack "${deck.pack ?? ''}" is not on disk)`);
    return svg ?? '';
  });
  if (problems.length) throw new DeckCatalogError(problems);
  const games: CatalogV2Deck[] = decks.map((deck, i) => {
    const def = definitions[i] as DeckDefinition;
    const kinds = deckKinds(deck);
    return {
      id: deck.id,
      source: 'engine',
      template: deckTemplateKey(deck),
      category: deckCategory(deck),
      kinds,
      shelf: def.shelf,
      title: deck.title,
      creator: HOUSE_NAME,
      creatorHandle: HOUSE_HANDLE,
      tags: deck.tags as MoodId[],
      length: deck.length,
      url: `${CATALOG_V2_URL}/${deck.id}.json`,
      pack: deck.pack ?? '',
      entered: def.entered,
      lite: liteKnobs(kinds),
      preview: media[i]?.preview ?? {},
    };
  });
  const converted = v1.filter((g) => convertGame(g as unknown).ok).map((g) => g.id);
  const classic = v1.filter((g) => (CLASSIC_TEMPLATES as readonly string[]).includes(g.template)).map((g) => g.id);
  const index: CatalogV2Index = { v: 2, gate: 'VITE_SAP_V2_CATALOG', games, converted, classic, retire: { rules: RETIRE_RULES, sunsets: [...sunsets] } };
  const files: CatalogFile[] = [
    { path: CATALOG_V2_INDEX, content: json(index) },
    ...decks.map((deck) => ({ path: `${deck.id}.json`, content: json(deck) })),
    ...decks.map((deck, i) => ({ path: posix.join('assets', deck.id, DECK_POSTER_FILE), content: posters[i] ?? '' })),
  ];
  const entries = games.map((g) => ({ id: g.id, preview: g.preview }));
  const recorded = [...media.flatMap((m) => m.recorded), ...(decks.length ? [CLIP_MANIFEST_FILE] : [])];
  return { index, decks, files, entries, recorded };
}

/** The sunsets the index on disk carries (kept across a rewrite: the owner's retirement list is data, not a definition). */
export function sunsetsOnDisk(dir: string = CATALOG_V2_DIR): Sunset[] {
  const file = join(dir, CATALOG_V2_INDEX);
  if (!existsSync(file)) return [];
  try {
    const index = JSON.parse(readFileSync(file, 'utf8')) as Partial<CatalogV2Index>;
    return Array.isArray(index.retire?.sunsets) ? index.retire.sunsets : [];
  } catch {
    return [];
  }
}

/** The recorded files (clips, stills, `clips.json`) the disk lacks, or holds empty. */
export function missingDeckMedia(dir: string, built: Pick<BuiltDeckCatalog, 'recorded'>): string[] {
  return built.recorded.filter((path) => {
    const target = join(dir, path);
    return !existsSync(target) || statSync(target).size === 0;
  });
}

/**
 * Files on disk that a build would not write and the recorder or the upload did not make: anything at the top but the
 * written and recorded files, `media.json` (the upload's) and `assets/`; under `assets/`, anything but a deck's own files.
 */
export function deckStrays(dir: string, built: Pick<BuiltDeckCatalog, 'files' | 'recorded'>): string[] {
  if (!existsSync(dir)) return [];
  const wanted = new Set([...built.files.map((f) => f.path), ...built.recorded, MEDIA_MANIFEST_FILE]);
  const stray: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'assets' && statSync(join(dir, name)).isDirectory()) continue;
    if (!wanted.has(name)) stray.push(name);
  }
  const assets = join(dir, 'assets');
  if (existsSync(assets) && statSync(assets).isDirectory()) {
    for (const id of readdirSync(assets)) {
      const folder = join(assets, id);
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

/** Writes the gated catalog into `dir`, touching only changed files and removing strays; the recorded media are left alone. */
export function writeDeckCatalog(dir: string, built: BuiltDeckCatalog): { written: string[]; unchanged: string[]; removed: string[]; missing: string[] } {
  const report = { written: [] as string[], unchanged: [] as string[], removed: [] as string[], missing: [] as string[] };
  mkdirSync(dir, { recursive: true });
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (existsSync(target) && readFileSync(target, 'utf8') === file.content) {
      report.unchanged.push(file.path);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
    report.written.push(file.path);
  }
  for (const name of deckStrays(dir, built)) {
    rmSync(join(dir, name), { recursive: true, force: true });
    report.removed.push(name);
  }
  const assets = join(dir, 'assets');
  if (existsSync(assets)) {
    for (const id of readdirSync(assets)) {
      const folder = join(assets, id);
      if (statSync(folder).isDirectory() && readdirSync(folder).length === 0) rmSync(folder, { recursive: true, force: true });
    }
  }
  report.missing = missingDeckMedia(dir, built);
  return report;
}

/**
 * How `dir` differs from the build: one line per missing, changed or stray file; since the deck media step also per recorded
 * file missing or empty and per clip problem (`clips/manifest.ts` `clipProblems` over the gated `clips.json`: every deck's
 * entry, within the budget, exactly the files it describes), as `checkCatalog` holds the v1 games.
 */
export function checkDeckCatalog(dir: string, built: BuiltDeckCatalog): string[] {
  const problems: string[] = [];
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (!existsSync(target)) problems.push(`missing: catalog-v2/${file.path}`);
    else if (readFileSync(target, 'utf8') !== file.content) problems.push(`differs: catalog-v2/${file.path}`);
  }
  for (const path of missingDeckMedia(dir, built)) problems.push(`missing: catalog-v2/${path} (recorded by npm run catalog:clips)`);
  problems.push(...clipProblems(dir, built.entries, { base: CATALOG_V2_BASE }).map((p) => `catalog-v2: ${p}`));
  for (const name of deckStrays(dir, built)) problems.push(`stray: catalog-v2/${name}`);
  return problems;
}

/**
 * v2.0 step 20b: the games mirror's rows for the decks (`supabase/seed/games-v2.sql`), so the SERVER's ranked feed deals
 * them: a deck is a published row with no score yet, a trial game its exploration slot deals first (`feed_next`). NOT
 * APPLIED: the owner pastes it in the SQL editor only together with the gated deploy (a row the live app's catalog lacks
 * is skipped by the client, so applied early it only wastes exploration slots). Same upsert as `games.sql`.
 */
export const GAMES_V2_SQL_FILE = join(REPO_ROOT, 'supabase', 'seed', 'games-v2.sql');

export function gamesV2Sql(built: BuiltDeckCatalog): string {
  const rows: MirrorRow[] = built.index.games.map((entry, i) => ({
    id: entry.id,
    source: 'engine',
    template: entry.template,
    title: entry.title,
    creator: entry.creator,
    creatorHandle: entry.creatorHandle,
    category: entry.category,
    moods: entry.tags,
    length: entry.length,
    definition: built.decks[i],
    buildUrl: null,
    preview: null,
    handleMode: false,
  }));
  const sql = gamesSql(rows).split('\n');
  const body = sql.slice(sql.findIndex((line) => line.startsWith('insert into public.games')));
  return [
    '-- The games mirror\'s rows for the GATED catalog\'s decks (v2.0 step 20). GENERATED by npm run catalog',
    '-- (tools/catalog-form/src/deckCatalog.ts) from apps/web/catalog-v2: do not edit by hand.',
    '--',
    '-- NOT APPLIED. Apply it ONLY with the gated deploy (VITE_SAP_V2_CATALOG=1, after the owner\'s five-teen Studio',
    '-- test): applied early, the ranked feed deals decks the live app\'s catalog does not have (the app skips them).',
    '-- Then paste the whole file into the SQL editor of the Supabase project and Run, after games.sql. Idempotent',
    '-- as games.sql: a new deck is inserted as published with no score, so the exploration slot deals it first.',
    `-- ${rows.length} decks.`,
    '',
    ...body,
  ].join('\n');
}
