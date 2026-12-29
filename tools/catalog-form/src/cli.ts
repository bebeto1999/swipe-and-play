import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardProblems, cardSummary } from './cards/list';
import { clipSummary } from './clips/manifest';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog, checkCatalog, writeCatalog } from './form';
import { FloorError, gamesSqlUpToDate, writeGamesSql } from './games-sql';
import { mediaProblems, mediaSummary, readMediaManifest } from './media/check';
import { collectMedia } from './media/plan';

// The internal catalog form's command line. `npm run catalog` (root) or `npm run write -w
// @sap/catalog-form` writes apps/web/public/catalog from src/definitions.ts; `--check` only
// reports how the disk differs from the definitions and exits 1 when it does (for CI). The catalog's
// games are the outside builds (step 21), counted under their key, html5. The preview clips are
// recorded by `npm run catalog:clips` (src/clips-cli.ts, step 22), not here; --check also checks them against
// clips.json (every game's clip present, within the budget, the files the manifest describes), and since step 28
// against media.json (every clip, still and poster in the R2 bucket as it is on disk: npm run media:upload).
// 2026-12-29: and against share/cards.json (every game's picture for a shared link, made from the still it has now, and the
// app's own: npm run catalog:cards).
// 2026-12-07: the engine games, the built-in library and the gated v2 catalog (decks) went with the old engine.
export const CATALOG_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'catalog');
/** What the web app serves as it is: the catalog, and the pictures of shared links beside it. */
const PUBLIC_DIR = dirname(CATALOG_DIR);

const check = process.argv.includes('--check') || process.env.CATALOG_CHECK === '1';
const built = buildCatalog(CATALOG_DEFINITIONS);
const perTemplate = new Map<string, number>();
for (const game of built.index.games) perTemplate.set(game.template, (perTemplate.get(game.template) ?? 0) + 1);
const summary = [...perTemplate.entries()].map(([id, n]) => `${id} ${n}`).join(', ');

for (const warning of built.warnings) console.warn(warning);
if (check) {
  const problems = checkCatalog(CATALOG_DIR, built);
  // Step 25: the Supabase games mirror's upsert follows the catalog (npm run games:sql writes it).
  if (problems.length === 0 && !gamesSqlUpToDate()) problems.push('supabase/seed/games.sql: out of date with the catalog (npm run games:sql, then apply it in the SQL editor)');
  // Step 28: every clip, still and poster is in the R2 bucket as it is on disk (media.json).
  const media = problems.length === 0 ? collectMedia(built.entries, { catalogDir: CATALOG_DIR }) : [];
  // The media and the cards both come from the recorded stills: named together, each line with its own command.
  if (problems.length === 0) problems.push(...mediaProblems(media, readMediaManifest(CATALOG_DIR)), ...cardProblems(PUBLIC_DIR, built.entries));
  if (problems.length === 0) {
    console.log(`catalog up to date: ${built.index.games.length} games (${summary}), ${built.files.length} files`);
    // Step 22: every game's clip is there, within the budget, the files clips.json describes.
    console.log(clipSummary(CATALOG_DIR, built.entries));
    console.log(mediaSummary(media));
    console.log(cardSummary(PUBLIC_DIR));
  } else {
    console.error(`catalog out of date (${problems.length}):\n${problems.join('\n')}\nrun: npm run catalog`);
    process.exitCode = 1;
  }
} else {
  const report = writeCatalog(CATALOG_DIR, built);
  console.log(`catalog: ${built.index.games.length} games (${summary}) in ${CATALOG_DIR}`);
  console.log(`written ${report.written.length}, unchanged ${report.unchanged.length}, removed ${report.removed.length}`);
  for (const path of report.written) console.log(`  + ${path}`);
  for (const path of report.removed) console.log(`  - ${path}`);
  // Step 25: the games mirror's upsert (supabase/seed/games.sql), from the catalog just written. Step 33:
  // only once the catalog passes the check (the technical floor; a clip still to record holds it back).
  try {
    const floor = () => checkCatalog(CATALOG_DIR, built);
    if (writeGamesSql(undefined, undefined, floor)) console.log('games.sql: written, apply supabase/seed/games.sql in the Supabase SQL editor');
  } catch (error) {
    if (!(error instanceof FloorError)) throw error;
    console.log(`games.sql: not written until the catalog passes npm run catalog:check (${error.problems.length} problems: record the clips, then npm run games:sql)`);
  }
  if (report.missing.length) {
    console.log(`clips to record (${report.missing.length}), run: npm run catalog:clips`);
    for (const path of report.missing) console.log(`  ? ${path}`);
  } else {
    // Step 28: a new or changed media file reaches the bucket with the next upload.
    const media = mediaProblems(collectMedia(built.entries, { catalogDir: CATALOG_DIR }), readMediaManifest(CATALOG_DIR));
    if (media.length) console.log(`media: ${media.length} files not in the R2 bucket as they are on disk, run: npm run media:upload`);
    const cards = cardProblems(PUBLIC_DIR, built.entries);
    if (cards.length) console.log(`cards: ${cards.length} pictures of shared links to make, run: npm run catalog:cards`);
  }
}
