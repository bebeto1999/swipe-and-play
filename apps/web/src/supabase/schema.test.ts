import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, EVENT_NAMES, FEED_SLOTS, GAME_LENGTHS, GAME_SOURCES, MOODS, REPORT_REASONS } from '@sap/shared';
import { isPermanentError } from './rows';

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

  it('keep the server functions out of the API: a fixed search_path; the private schema, granted to no client; the feed API and the check clean-up for signed-in users', () => {
    const functions = [...new Set([...sql.matchAll(/create or replace function ([a-z_.]+)\(/g)].map((m) => m[1] ?? ''))];
    expect(functions.filter((name) => !name.startsWith('private.'))).toEqual(['public.feed_next', 'public.clear_check_reports']);
    expect(sql).toContain('revoke all on function public.clear_check_reports() from public, anon;');
    expect(sql).toContain('grant execute on function public.clear_check_reports() to authenticated;');
    expect(functions).toEqual(expect.arrayContaining(['private.aggregate_events_hourly', 'private.delete_old_events', 'private.score_games', 'private.score_players', 'private.refresh_feed_scores']));
    const heads = [...sql.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.length).toBeGreaterThanOrEqual(functions.length);
    for (const head of heads) expect(head[0], head[1]).toContain("set search_path = ''");
    for (const name of functions.filter((fn) => fn.startsWith('private.'))) {
      expect(sql, name).toMatch(new RegExp(`revoke all on function ${name.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
    }
    expect(sql).toContain('revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;');
    expect(sql).toContain('grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;');
  });

  it('qualify every UPDATE and DELETE with WHERE: API requests run under pg_safeupdate (step 25), triggers and the functions clients call included', () => {
    const code = sql.replace(/--[^\n]*/g, '');
    const writes = [...code.matchAll(/\b(?:update\s+[a-z_.]+(?:\s+(?:as\s+)?[a-z]+)?\s+set\b|delete\s+from\b)[^;]*;/gi)].map((m) => m[0]);
    expect(writes.length).toBeGreaterThanOrEqual(10);
    for (const write of writes) expect(write, write).toMatch(/\bwhere\b/i);
  });

  it('step 33: a report pulls its game into review (an AFTER INSERT trigger), the daily limit refuses with an SQLSTATE the app drops for good', () => {
    expect(sql).toContain('create trigger reports_daily_limit before insert on public.reports');
    expect(sql).toContain('create trigger reports_pull_game after insert on public.reports');
    expect(sql).toMatch(/report limit: at most % reports a day per player[\s\S]*?errcode = 'check_violation'/);
    // check_violation is SQLSTATE 23514: the reports sync drops such a row instead of retrying it forever.
    expect(isPermanentError({ code: '23514' })).toBe(true);
    expect(sql).toMatch(/when 'pull_threshold' then 1 /);
    expect(sql).toMatch(/when 'reports_per_day' then 10 /);
    expect(sql).toMatch(/when 'first_cards_proven' then 10 /);
  });

  it('step 25: the feed API reads the mood picks in MOODS order and deals the slots of FEED_SLOTS', () => {
    expect(listAfter(/from unnest\(array\[/)).toEqual([...MOODS]);
    const slots = new Set([...sql.matchAll(/v_slot := '([a-z]+)'/g)].map((m) => m[1]));
    expect(slots).toEqual(new Set(FEED_SLOTS));
  });
});
