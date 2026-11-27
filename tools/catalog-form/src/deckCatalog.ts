import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOUSE_HANDLE, HOUSE_NAME, type MoodId } from '@sap/shared';
import { CLASSIC_TEMPLATES, RETIRE_RULES, type CatalogV2Deck, type CatalogV2Index, type Sunset } from '@sap/shared/catalog-v2';
import { deckCategory, deckKinds, deckNameProblems, deckTemplateKey, describeIssues, validateDeck, type CardKind, type Deck, type Dial } from '@sap/deck';
import { packSlotIds, validateAtlasManifest } from '@sap/deck/atlas';
import { convertGame } from '@sap/deck/convert';
import type { Game } from '@sap/templates';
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
export const PACKS_DIR = join(REPO_ROOT, 'apps', 'web', 'public', 'packs');
export const CATALOG_V2_URL = '/catalog/v2';
export const CATALOG_V2_INDEX = 'index.json';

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
}

/**
 * The gated catalog from the definitions and the v1 catalog's engine games (`v1`, in hand order). Refuses (throws
 * `DeckCatalogError`) a deck that does not validate, an id twice or an id a v1 game has.
 */
export function buildDeckCatalog(v1: readonly Game[], definitions: readonly DeckDefinition[] = DECK_DEFINITIONS, sunsets: readonly Sunset[] = [], read?: (from: string) => unknown): BuiltDeckCatalog {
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
    };
  });
  const converted = v1.filter((g) => convertGame(g as unknown).ok).map((g) => g.id);
  const classic = v1.filter((g) => (CLASSIC_TEMPLATES as readonly string[]).includes(g.template)).map((g) => g.id);
  const index: CatalogV2Index = { v: 2, gate: 'VITE_SAP_V2_CATALOG', games, converted, classic, retire: { rules: RETIRE_RULES, sunsets: [...sunsets] } };
  const files: CatalogFile[] = [{ path: CATALOG_V2_INDEX, content: json(index) }, ...decks.map((deck) => ({ path: `${deck.id}.json`, content: json(deck) }))];
  return { index, decks, files };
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

/** Writes the gated catalog into `dir`, touching only changed files and removing strays. */
export function writeDeckCatalog(dir: string, built: BuiltDeckCatalog): { written: string[]; unchanged: string[]; removed: string[] } {
  const report = { written: [] as string[], unchanged: [] as string[], removed: [] as string[] };
  mkdirSync(dir, { recursive: true });
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (existsSync(target) && readFileSync(target, 'utf8') === file.content) {
      report.unchanged.push(file.path);
      continue;
    }
    writeFileSync(target, file.content);
    report.written.push(file.path);
  }
  const keep = new Set(built.files.map((f) => f.path));
  for (const name of readdirSync(dir)) {
    if (keep.has(name)) continue;
    rmSync(join(dir, name), { recursive: true, force: true });
    report.removed.push(name);
  }
  return report;
}

/** How `dir` differs from the build: one line per missing, changed or stray file. */
export function checkDeckCatalog(dir: string, built: BuiltDeckCatalog): string[] {
  const problems: string[] = [];
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (!existsSync(target)) problems.push(`missing: catalog-v2/${file.path}`);
    else if (readFileSync(target, 'utf8') !== file.content) problems.push(`differs: catalog-v2/${file.path}`);
  }
  if (existsSync(dir)) {
    const keep = new Set(built.files.map((f) => f.path));
    for (const name of readdirSync(dir)) if (!keep.has(name)) problems.push(`stray: catalog-v2/${name}`);
  }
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
