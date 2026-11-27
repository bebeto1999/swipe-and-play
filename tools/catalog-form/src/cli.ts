import { LIBRARY_DIR, builtLibrary, checkLibrary, writeLibrary } from '@sap/assets';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipSummary } from './clips/manifest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { MEDIA_MANIFEST_FILE } from '@sap/shared';
import { CATALOG_V2_BASE, CATALOG_V2_DIR, GAMES_V2_SQL_FILE, buildDeckCatalog, checkDeckCatalog, gamesV2Sql, sunsetsOnDisk, writeDeckCatalog } from './deckCatalog';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog, checkCatalog, writeCatalog } from './form';
import { FloorError, gamesSqlUpToDate, writeGamesSql } from './games-sql';
import { mediaProblems, mediaSummary, readMediaManifest } from './media/check';
import { collectDeckMedia, collectMedia } from './media/plan';

// The internal catalog form's command line. `npm run catalog` (root) or `npm run write -w
// @sap/catalog-form` writes apps/web/public/catalog from src/definitions.ts; `--check` only
// reports how the disk differs from the definitions and exits 1 when it does (for CI). The games'
// assets live in the built-in library (step 19, apps/web/public/library, `@sap/assets`): both modes
// cover it first, so the catalog never points at a file that is not there. Third-party builds (step 21)
// are listed in CATALOG_DEFINITIONS beside the engine games and counted under their key, html5. The preview clips are
// recorded by `npm run catalog:clips` (src/clips-cli.ts, step 22), not here; --check also checks them against
// clips.json (every game's clip present, within the budget, the files the manifest describes), and since step 28
// against media.json (every clip, still, poster and library file in the R2 bucket as it is on disk: npm run media:upload).
export const CATALOG_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'catalog');

const check = process.argv.includes('--check') || process.env.CATALOG_CHECK === '1';
const built = buildCatalog(CATALOG_DEFINITIONS);
const perTemplate = new Map<string, number>();
for (const game of built.index.games) perTemplate.set(game.template, (perTemplate.get(game.template) ?? 0) + 1);
const summary = [...perTemplate.entries()].map(([id, n]) => `${id} ${n}`).join(', ');

const library = builtLibrary();
// v2.0 step 20: the gated catalog (apps/web/catalog-v2: the first-party decks, the converted games, the Classic shelf, the
// retirement list), served only by the dev server and a build with VITE_SAP_V2_CATALOG=1 (src/deckCatalog.ts).
const decks = buildDeckCatalog(built.games, undefined, sunsetsOnDisk());
const deckSql = gamesV2Sql(decks);
const deckSqlCurrent = existsSync(GAMES_V2_SQL_FILE) && readFileSync(GAMES_V2_SQL_FILE, 'utf8') === deckSql;
const deckSummary = `${decks.index.games.length} decks, ${decks.index.converted.length} converted, ${decks.index.classic.length} classic, ${decks.index.retire.sunsets.length} sunsets`;
// Step 20: a declared length just outside its band (within the margin) is a warning, not a refusal.
for (const warning of built.warnings) console.warn(`length: ${warning}`);
if (check) {
  const problems = [...checkLibrary(LIBRARY_DIR, library), ...checkCatalog(CATALOG_DIR, built), ...checkDeckCatalog(CATALOG_V2_DIR, decks), ...(deckSqlCurrent ? [] : ['supabase/seed/games-v2.sql: out of date with the gated catalog (npm run catalog)'])];
  // Step 25: the Supabase games mirror's upsert follows the catalog (npm run games:sql writes it).
  if (problems.length === 0 && !gamesSqlUpToDate()) problems.push('supabase/seed/games.sql: out of date with the catalog (npm run games:sql, then apply it in the SQL editor)');
  // Step 28: every clip, still, poster and library file is in the R2 bucket as it is on disk (media.json).
  const media = problems.length === 0 ? collectMedia(built.entries, library.library, { catalogDir: CATALOG_DIR, libraryDir: LIBRARY_DIR }) : [];
  if (problems.length === 0) problems.push(...mediaProblems(media, readMediaManifest(CATALOG_DIR)));
  // The deck media step: the gated decks' poster, clips and still in the bucket as on disk too (the gated folder's media.json).
  const deckMedia = problems.length === 0 ? collectDeckMedia(decks.entries, { catalogDir: CATALOG_DIR, libraryDir: LIBRARY_DIR, gatedDir: CATALOG_V2_DIR }) : [];
  if (problems.length === 0) problems.push(...mediaProblems(deckMedia, readMediaManifest(CATALOG_V2_DIR), `catalog-v2/${MEDIA_MANIFEST_FILE}`));
  if (problems.length === 0) {
    console.log(`catalog up to date: ${built.index.games.length} games (${summary}), ${built.files.length} files`);
    // Step 22: every game's clip is there, within the budget, the files clips.json describes.
    console.log(clipSummary(CATALOG_DIR, built.entries));
    console.log(mediaSummary(media));
    console.log(`gated catalog up to date (behind VITE_SAP_V2_CATALOG): ${deckSummary}`);
    console.log(`gated ${clipSummary(CATALOG_V2_DIR, decks.entries, { base: CATALOG_V2_BASE }).replace(/ games /, ' decks ')}`);
    console.log(`gated ${mediaSummary(deckMedia, `catalog-v2/${MEDIA_MANIFEST_FILE}`)}`);
  }
  else {
    console.error(`catalog out of date (${problems.length}):\n${problems.join('\n')}\nrun: npm run catalog`);
    process.exitCode = 1;
  }
} else {
  const lib = writeLibrary(LIBRARY_DIR, library);
  console.log(`library: written ${lib.written.length}, unchanged ${lib.unchanged.length}, removed ${lib.removed.length}`);
  const report = writeCatalog(CATALOG_DIR, built);
  console.log(`catalog: ${built.index.games.length} games (${summary}) in ${CATALOG_DIR}`);
  console.log(`written ${report.written.length}, unchanged ${report.unchanged.length}, removed ${report.removed.length}`);
  for (const path of report.written) console.log(`  + ${path}`);
  for (const path of report.removed) console.log(`  - ${path}`);
  const gated = writeDeckCatalog(CATALOG_V2_DIR, decks);
  if (!deckSqlCurrent) writeFileSync(GAMES_V2_SQL_FILE, deckSql);
  console.log(`gated catalog (behind VITE_SAP_V2_CATALOG): ${deckSummary} in ${CATALOG_V2_DIR}; written ${gated.written.length}, unchanged ${gated.unchanged.length}, removed ${gated.removed.length}`);
  // The deck media step: the decks' clips and stills are recorded by npm run catalog:clips (their posters are written above).
  if (gated.missing.length) console.log(`deck clips to record (${gated.missing.length} files), run: npm run catalog:clips -- --decks`);
  // Step 25: the games mirror's upsert (supabase/seed/games.sql), from the catalog just written. Step 33:
  // only once the catalog passes the check (the technical floor; a clip still to record holds it back).
  try {
    const floor = () => [...checkLibrary(LIBRARY_DIR, library), ...checkCatalog(CATALOG_DIR, built)];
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
    const media = mediaProblems(collectMedia(built.entries, library.library, { catalogDir: CATALOG_DIR, libraryDir: LIBRARY_DIR }), readMediaManifest(CATALOG_DIR));
    if (media.length) console.log(`media: ${media.length} files not in the R2 bucket as they are on disk, run: npm run media:upload`);
  }
}
