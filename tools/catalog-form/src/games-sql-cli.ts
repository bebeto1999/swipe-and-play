import { relative } from 'node:path';
import { GAMES_SQL_FILE, REPO_ROOT, gamesSqlUpToDate, writeGamesSql } from './games-sql';

// `npm run games:sql` (root): writes supabase/seed/games.sql, the upsert that fills the Supabase games
// mirror from apps/web/public/catalog (step 25; see games-sql.ts). `-- --check` only says whether the
// file is up to date and exits 1 when it is not. Applying it is a paste into the dashboard's SQL editor
// (docs/supabase.md "The games mirror").
const file = relative(REPO_ROOT, GAMES_SQL_FILE).replaceAll('\\', '/');
if (process.argv.includes('--check')) {
  if (gamesSqlUpToDate()) console.log(`${file} up to date`);
  else {
    console.error(`${file} is out of date: run npm run games:sql, then apply it in the SQL editor`);
    process.exitCode = 1;
  }
} else {
  const written = writeGamesSql();
  console.log(written ? `${file} written: apply it in the Supabase SQL editor (docs/supabase.md)` : `${file} unchanged`);
}
