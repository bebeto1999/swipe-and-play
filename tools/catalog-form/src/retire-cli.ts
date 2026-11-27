import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextSunsets, sunsetState, type CatalogV2Index, type GameHold } from '@sap/shared/catalog-v2';
import { CATALOG_V2_DIR, CATALOG_V2_INDEX } from './deckCatalog';

/**
 * v2.0 step 20 (`e2catlg`): retirement by hold rate with a sunset date, the owner's run (`npm run catalog:retire --
 * <stats.json> [--today YYYY-MM-DD] [--dry-run]`). The figures are the server's: in the Supabase SQL editor,
 *
 *   select json_agg(json_build_object('id', game, 'plays', plays, 'holds', holds) order by game) from public.game_scores;
 *
 * saved as a JSON file (raw counts over the 90-day window). The run lays them over the gated index's sunsets
 * (`@sap/shared/catalog-v2` `nextSunsets`: under the bar after the plays it needs, outside a deck's first 28 days, a sunset
 * 14 days ahead; back over the bar before then, no sunset) and writes them into `apps/web/catalog-v2/index.json`, where
 * `npm run catalog` keeps them and the gated feed reads them (a game past its sunset leaves the deal). Nothing reaches the
 * live feed until the gate is on; no database is written.
 */
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const todayAt = args.indexOf('--today');
const today = todayAt >= 0 ? (args[todayAt + 1] ?? '') : new Date().toISOString().slice(0, 10);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
  console.error('usage: npm run catalog:retire -- <stats.json> [--today YYYY-MM-DD] [--dry-run]');
  process.exit(2);
}
const stats = JSON.parse(readFileSync(file, 'utf8')) as GameHold[];
if (!Array.isArray(stats) || stats.some((s) => typeof s?.id !== 'string' || !Number.isFinite(s.plays) || !Number.isFinite(s.holds))) {
  console.error(`${file}: expected [{"id", "plays", "holds"}, ...] (the query in this file's comment)`);
  process.exit(2);
}
const indexFile = join(CATALOG_V2_DIR, CATALOG_V2_INDEX);
const index = JSON.parse(readFileSync(indexFile, 'utf8')) as CatalogV2Index;
const entered = Object.fromEntries(index.games.map((d) => [d.id, d.entered]));
const sunsets = nextSunsets(index.retire.sunsets, stats, today, entered, index.retire.rules);
for (const s of sunsets) console.log(`${s.id}: hold rate ${s.holdRate}, under the bar since ${s.since}, ${sunsetState(s.id, sunsets, today) === 'retired' ? 'retired on' : 'leaves the feed on'} ${s.sunset}`);
const gone = index.retire.sunsets.filter((s) => !sunsets.some((n) => n.id === s.id)).map((s) => s.id);
if (gone.length) console.log(`back over the bar (sunset cancelled): ${gone.join(', ')}`);
if (args.includes('--dry-run')) console.log('dry run: nothing written');
else {
  writeFileSync(indexFile, `${JSON.stringify({ ...index, retire: { ...index.retire, sunsets } }, null, 2)}\n`);
  console.log(`${sunsets.length} sunsets written to apps/web/catalog-v2/index.json (then: npm run catalog, which keeps them)`);
}
