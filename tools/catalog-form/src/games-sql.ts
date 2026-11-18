import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, GAME_MOODS_MAX, MOODS, THIRD_PARTY_TEMPLATE, isBuildPath, isThirdPartySource } from '@sap/shared';
import { INDEX_FILE } from './form';

/**
 * The Supabase games mirror from the catalog (step 25, `npm run games:sql`): `public.games` holds the
 * catalog the feed ranks (`public.feed_next` deals published rows only), and no client may write it
 * (there is no service key either), so the mirror is filled by SQL pasted into the dashboard's SQL
 * editor. This turns `apps/web/public/catalog/index.json` (and each engine game's JSON, the row's
 * `definition`) into one idempotent upsert: deterministic (index order, no timestamps, no secrets),
 * new rows `published`, existing rows updated only when a field changed and never re-published (a
 * moderator's `hidden` or `review` stands). A game taken out of the catalog stays in the mirror: set
 * its status by hand (`docs/supabase.md`). Re-run it and apply the file whenever the catalog changes;
 * `npm run catalog` writes it and `npm run catalog:check` (and a unit test) fail while it is stale.
 */
export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const GAMES_SQL_FILE = join(REPO_ROOT, 'supabase', 'seed', 'games.sql');
export const GAMES_SQL_CATALOG_DIR = join(REPO_ROOT, 'apps', 'web', 'public', 'catalog');
/** The mirror's limit on a definition (`games.definition`, 64 KB of JSON text). */
export const DEFINITION_MAX_BYTES = 65_536;

/** A line of the catalog index, as the generator reads it. */
export interface MirrorIndexEntry {
  id: string;
  source?: string;
  template: string;
  category?: string;
  title: string;
  creator: string;
  tags?: string[];
  length: string;
  url: string;
  preview?: unknown;
  handleMode?: boolean;
  build?: string;
}

/** One row of `public.games`, as the generator writes it. */
export interface MirrorRow {
  id: string;
  source: string;
  template: string;
  title: string;
  creator: string;
  category: string;
  moods: string[];
  length: string;
  definition: unknown;
  buildUrl: string | null;
  preview: unknown;
  handleMode: boolean;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const TEMPLATE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$/;
const BUILD_URL = /^\/[A-Za-z0-9][A-Za-z0-9_./-]*$/;

/** The row for an index entry; `readGame` reads an engine game's JSON by its catalog URL. Throws when the mirror's checks would refuse it. */
export function mirrorRow(entry: MirrorIndexEntry, readGame: (url: string) => unknown): MirrorRow {
  const where = `games.sql: ${entry.id}`;
  if (!ID.test(entry.id)) throw new Error(`${where}: the id does not fit the mirror`);
  const thirdParty = isThirdPartySource(entry.source);
  const source = entry.source ?? 'engine';
  if (source !== 'engine' && !thirdParty) throw new Error(`${where}: unknown source ${source}`);
  const template = thirdParty ? THIRD_PARTY_TEMPLATE : entry.template;
  if (!TEMPLATE.test(template)) throw new Error(`${where}: the template does not fit the mirror`);
  for (const [field, text] of [['title', entry.title], ['creator', entry.creator]] as const) {
    if (text.length < 1 || text.length > 80) throw new Error(`${where}: the ${field} must be 1 to 80 characters`);
  }
  if (!entry.category || !(CATEGORIES as readonly string[]).includes(entry.category)) throw new Error(`${where}: unknown category ${entry.category}`);
  const moods = entry.tags ?? [];
  if (moods.length > GAME_MOODS_MAX || moods.some((mood) => !(MOODS as readonly string[]).includes(mood))) throw new Error(`${where}: moods ${moods.join(', ')}`);
  if (entry.length !== 'short' && entry.length !== 'medium') throw new Error(`${where}: unknown length ${entry.length}`);
  let definition: unknown = null;
  let buildUrl: string | null = null;
  if (thirdParty) {
    if (!entry.build || !isBuildPath(entry.build) || !BUILD_URL.test(entry.build)) throw new Error(`${where}: a build needs its path`);
    buildUrl = entry.build;
  } else {
    definition = readGame(entry.url);
    if (!definition || typeof definition !== 'object' || Array.isArray(definition)) throw new Error(`${where}: the game JSON is not an object`);
    if (Buffer.byteLength(JSON.stringify(definition), 'utf8') > DEFINITION_MAX_BYTES) throw new Error(`${where}: the game JSON is over 64 KB`);
  }
  return { id: entry.id, source, template, title: entry.title, creator: entry.creator, category: entry.category, moods: [...moods], length: entry.length, definition, buildUrl, preview: entry.preview ?? null, handleMode: entry.handleMode === true };
}

/** A SQL string literal (standard strings: a quote is doubled). */
export const sqlText = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const sqlJson = (value: unknown): string => (value === null || value === undefined ? 'null' : `${sqlText(JSON.stringify(value))}::jsonb`);
const sqlMoods = (moods: readonly string[]): string => (moods.length ? `array[${moods.map(sqlText).join(', ')}]::text[]` : `'{}'::text[]`);

const COLUMNS = ['source', 'template', 'title', 'creator', 'category', 'moods', 'length', 'definition', 'build_url', 'preview', 'handle_mode'] as const;

/** The upsert for `rows` (one statement), then a check query naming what the mirror holds for them. */
export function gamesSql(rows: readonly MirrorRow[]): string {
  const perTemplate = new Map<string, number>();
  for (const row of rows) perTemplate.set(row.template, (perTemplate.get(row.template) ?? 0) + 1);
  const summary = [...perTemplate.entries()].map(([template, n]) => `${template} ${n}`).join(', ');
  const values = rows.map(
    (row) =>
      `  (${[
        sqlText(row.id),
        sqlText(row.source),
        sqlText(row.template),
        sqlText(row.title),
        sqlText(row.creator),
        sqlText(row.category),
        sqlMoods(row.moods),
        sqlText(row.length),
        sqlJson(row.definition),
        row.buildUrl === null ? 'null' : sqlText(row.buildUrl),
        sqlJson(row.preview),
        row.handleMode ? 'true' : 'false',
        `'published'`,
      ].join(', ')})`,
  );
  return [
    '-- The games mirror (public.games) from the catalog, step 25. GENERATED by npm run games:sql',
    '-- (tools/catalog-form/src/games-sql.ts) from apps/web/public/catalog: do not edit by hand.',
    '--',
    '-- Paste the whole file into the SQL editor of the Supabase project and Run (docs/supabase.md). It is',
    '-- idempotent: a new game is inserted as published; an existing one is updated only when a field',
    '-- changed, and its status (a moderator\'s hidden or review) is never touched. A game taken out of the',
    '-- catalog stays in the mirror: hide it by hand. The last query lists what the mirror holds for them.',
    `-- ${rows.length} games (${summary}).`,
    '',
    `insert into public.games as g (id, ${COLUMNS.join(', ')}, status)`,
    'values',
    values.join(',\n'),
    'on conflict (id) do update set',
    COLUMNS.map((column) => `  ${column} = excluded.${column}`).join(',\n') + ',',
    '  updated_at = now()',
    `where (${COLUMNS.map((column) => `g.${column}`).join(', ')})`,
    `  is distinct from (${COLUMNS.map((column) => `excluded.${column}`).join(', ')});`,
    '',
    `select g.id, g.source, g.template, g.status, g.updated_at from public.games g where g.id in (${rows.map((row) => sqlText(row.id)).join(', ')}) order by g.id;`,
    '',
  ].join('\n');
}

/** The SQL for the catalog in `dir` (its `index.json` and each engine game's JSON). */
export function gamesSqlFromDisk(dir: string = GAMES_SQL_CATALOG_DIR): string {
  const index = JSON.parse(readFileSync(join(dir, INDEX_FILE), 'utf8')) as { games: MirrorIndexEntry[] };
  const readGame = (url: string) => {
    const name = url.replace(/^\/catalog\//, '');
    if (name.includes('/') || name.includes('\\') || !name.endsWith('.json')) throw new Error(`games.sql: unexpected game URL ${url}`);
    return JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown;
  };
  return gamesSql(index.games.map((entry) => mirrorRow(entry, readGame)));
}

/** Writes `supabase/seed/games.sql` when it differs; returns whether it was written. */
export function writeGamesSql(file: string = GAMES_SQL_FILE, dir: string = GAMES_SQL_CATALOG_DIR): boolean {
  const sql = gamesSqlFromDisk(dir);
  if (existsSync(file) && readFileSync(file, 'utf8') === sql) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, sql);
  return true;
}

/** Whether `supabase/seed/games.sql` is the SQL the catalog on disk gives. */
export function gamesSqlUpToDate(file: string = GAMES_SQL_FILE, dir: string = GAMES_SQL_CATALOG_DIR): boolean {
  return existsSync(file) && readFileSync(file, 'utf8') === gamesSqlFromDisk(dir);
}
