import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, EVENT_NAMES, GAME_LENGTHS, GAME_SOURCES, MOODS, REPORT_REASONS } from '@sap/shared';

/**
 * The migrations (supabase/migrations/*.sql) spell out the closed lists of @sap/shared in their
 * checks. A list that grows in TypeScript without a migration would make the server refuse the new
 * value (the client then drops those rows: supabase/rows.ts), so the lists must match.
 */
const DIR = join(__dirname, '..', '..', '..', '..', 'supabase', 'migrations');
const files = readdirSync(DIR).filter((name) => name.endsWith('.sql')).sort();
const sql = files.map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');

/** The quoted values of the `in (...)` check on `column`, or of the `array[...]` after it. */
function listAfter(marker: RegExp): string[] {
  const match = marker.exec(sql);
  if (!match) throw new Error(`no ${marker} in the migrations`);
  const rest = sql.slice(match.index + match[0].length);
  const end = rest.search(/[)\]]/);
  return [...rest.slice(0, end).matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
}

describe('the migrations', () => {
  it('are timestamped and in order', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const name of files) expect(name).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  it('accept exactly the event names of the schema', () => {
    expect(listAfter(/name text not null check \(name in \(/)).toEqual([...EVENT_NAMES]);
  });

  it('accept exactly the report reasons', () => {
    expect(listAfter(/reason text not null check \(reason in \(/)).toEqual([...REPORT_REASONS]);
  });

  it('describe games with the shared vocabularies', () => {
    expect(listAfter(/source text not null check \(source in \(/)).toEqual([...GAME_SOURCES]);
    expect(listAfter(/category text not null check \(category in \(/)).toEqual([...CATEGORIES]);
    expect(listAfter(/length text not null check \(length in \(/)).toEqual([...GAME_LENGTHS]);
    expect(listAfter(/moods <@ array\[/)).toEqual([...MOODS]);
  });

  it('turn row level security on for every table they create', () => {
    const tables = [...sql.matchAll(/create table if not exists ([a-z_.]+)/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThanOrEqual(9);
    for (const table of tables) expect(sql).toContain(`alter table ${table} enable row level security;`);
  });

  it('keep the job functions out of the API: security definer, a fixed search_path, the private schema', () => {
    const functions = [...sql.matchAll(/create or replace function ([a-z_.]+)\(/g)].map((m) => m[1]);
    expect(functions).toEqual(['private.aggregate_events_hourly', 'private.delete_old_events']);
    expect(sql.match(/security definer\s+set search_path = ''/g)).toHaveLength(2);
  });
});
