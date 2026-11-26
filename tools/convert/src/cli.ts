import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { deckReading } from '@sap/deck';
import { convertGame, isConvertible } from '@sap/deck/convert';
import { describeIssues } from '@sap/templates';
import { CATALOG, catalogGames } from './diff';

/**
 * `npm run convert:check [-- <file or folder> ...]` (v2.0 step 13): converts every engine game of the catalog, and every
 * v1 game JSON in the files and folders given (creator games saved as JSON: the dry run the owner runs before turning the
 * v2 switch on, `docs/engine-v2/README.md` "What step 13 built"), and says for each whether its deck passes `validateDeck`,
 * what it reads as (a line per card) and what did not carry across. Writes nothing; exits 1 when a game does not convert.
 * `--dev` adds the creator games published on the dev project, read with the web app's publishable key from
 * `apps/web/.env.local` (the `creator_games` function the feed and the clip recorder read: a read, nothing is written).
 */

/** The published creator games of the Supabase project in `apps/web/.env.local` (read-only). */
async function devGames(): Promise<Array<{ from: string; json: unknown }>> {
  const file = join(__dirname, '../../../apps/web/.env.local');
  if (!existsSync(file)) throw new Error('apps/web/.env.local is missing (the Supabase URL and publishable key)');
  const env = Object.fromEntries(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line))
      .flatMap((m) => (m ? [[m[1] ?? '', (m[2] ?? '').replace(/^["']|["']$/g, '')]] : [])),
  ) as Record<string, string>;
  const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, '') ?? '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
  if (!url || !key || /^sb_secret_|service_role/i.test(key)) throw new Error('apps/web/.env.local needs the Supabase URL and the PUBLISHABLE key');
  const response = await fetch(`${url}/rest/v1/rpc/creator_games`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ p_ids: null, p_limit: 100 }), signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`creator_games: HTTP ${response.status}`);
  const rows = (await response.json()) as Array<{ id?: string; definition?: unknown }>;
  return (Array.isArray(rows) ? rows : []).map((row) => ({ from: `dev/${row.id ?? '?'}`, json: row.definition }));
}
function filesOf(path: string): string[] {
  if (statSync(path).isDirectory()) return readdirSync(path).filter((f) => f.endsWith('.json')).map((f) => join(path, f));
  return [path];
}

const args = process.argv.slice(2).filter((a) => a !== '--');
const verbose = args.includes('--verbose');
const inputs: Array<{ from: string; json: unknown }> = [
  ...catalogGames().map((game) => ({ from: `catalog/${game.id}.json`, json: game as unknown })),
  ...args.filter((a) => !a.startsWith('--')).flatMap(filesOf).flatMap((file) => {
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    // A file of many (an array, or `{games: [...]}` as an export of rows) or one game.
    const list = Array.isArray(json) ? json : typeof json === 'object' && json !== null && Array.isArray((json as { games?: unknown }).games) ? (json as { games: unknown[] }).games : [json];
    return list.map((item, i) => ({ from: list.length > 1 ? `${file}#${i}` : file, json: item }));
  }),
];

if (args.includes('--dev')) inputs.push(...(await devGames()));

let failed = 0;
let skipped = 0;
for (const { from, json } of inputs) {
  if (!isConvertible(json)) {
    skipped += 1;
    if (verbose) console.log(`- ${from}: not a v1 engine game (left as it is)`);
    continue;
  }
  const result = convertGame(json);
  if (!result.ok) {
    failed += 1;
    console.log(`FAIL ${from}\n  ${describeIssues(result.issues).split('\n').join('\n  ')}`);
    continue;
  }
  const reading = deckReading(result.deck);
  console.log(`ok   ${from} → ${reading.row} (${result.notes.length} note${result.notes.length === 1 ? '' : 's'})`);
  if (verbose) {
    for (const card of reading.cards) console.log(`     ${card.heading}: ${card.sentence}`);
    for (const note of result.notes) console.log(`     · ${note.text}`);
  }
}
console.log(`\n${inputs.length - skipped - failed} converted, ${failed} failed, ${skipped} left as they are (catalog: ${CATALOG}).`);
process.exit(failed ? 1 : 0);
