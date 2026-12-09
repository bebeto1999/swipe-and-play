import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, EVENT_NAMES, FEED_SLOTS, GAME_LENGTHS, GAME_SOURCES, MOODS, REPORT_REASONS, VARIANT_ARMS } from '@sap/shared';
import { AGE_BANDS } from '../identity/age';
// Branch app-without-engine (2026-12-07): the client modules these names came from (create/gameStats.ts,
// supabase/gamesSync.ts, @sap/templates) went with the engine; the migrations stay, so their values are spelled here.
const SUBMIT_LIMIT_CONSTRAINT = 'games_daily_limit';
const MY_GAME_REMIXES_RPC = 'my_game_remixes';
const STATS_MIN_SAMPLE = 20;
import { SUBMISSIONS_PER_DAY, SUBMISSION_STATUSES } from '@sap/shared';
import { AVATARS, COUNTS_MIN, HANDLE_BLOCKED_SEGMENTS, HANDLE_BLOCKED_WORDS, HANDLE_MAX, HANDLE_MIN, HANDLE_PATTERN, HANDLE_PLATFORM_WORDS, HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME, RESERVED_HANDLES } from '@sap/shared';
import { COMMENT_FLAGS, COMMENT_MAX, COMMENT_REPORTS_PER_DAY, COMMENT_STATUSES, COMMENT_VERDICTS, COMMENTS_PER_DAY } from '@sap/shared';
import { PUBLISH_ATTEMPT_REASONS, PUBLISH_LIMIT_CONSTRAINT, PUBLISHES_PER_DAY } from '@sap/shared';
import { BEST_JUMP_FACTOR, BEST_JUMP_RANK, BEST_MIN_SECONDS, BEST_REPORT_ANSWERS, BEST_REPORTS_PER_DAY, BEST_REPORTS_TO_HIDE, BEST_RUN_SLACK_MINUTES, BEST_RUN_WINDOW_MAX_MINUTES, BEST_RUN_WINDOW_MINUTES, RECORD_CLAIMS_PER_DAY, RECORD_REASONS } from '@sap/shared';
import { isPermanentError } from './rows';
import { ADVICE_MIN_PLAYERS } from '../create/reactions';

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

  it('accept exactly the event names of the schema (the last list in force: v1.1 step 2 re-made the check with nav)', () => {
    const lists = [...sql.matchAll(/(?:name text not null|add constraint events_name_check) check \(name in \(/g)];
    expect(lists.length).toBeGreaterThanOrEqual(2);
    const last = lists.at(-1);
    const rest = sql.slice((last?.index ?? 0) + (last?.[0].length ?? 0));
    const names = [...rest.slice(0, rest.search(/\)/)).matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
    expect(names).toEqual([...EVENT_NAMES]);
    // Re-made, never edited in place: the first list is step 23's, without nav.
    expect(listAfter(/name text not null check \(name in \(/)).not.toContain('nav');
    expect(sql).toContain('alter table public.events drop constraint if exists events_name_check;');
  });

  it('accept exactly the report reasons', () => {
    expect(listAfter(/reason text not null check \(reason in \(/)).toEqual([...REPORT_REASONS]);
  });

  it('describe games with the shared vocabularies', () => {
    expect(listAfter(/source text not null check \(source in \(/)).toEqual([...GAME_SOURCES]);
    // The first list (step 23) named the three action categories; v1.2 step 2 re-made the check with quiz and story: the last one is in force.
    expect(listAfter(/category text not null check \(category in \(/)).toEqual(CATEGORIES.slice(0, 3));
    const last = [...sql.matchAll(/add constraint games_category_check check \(category in \(([^)]*)\)/g)].at(-1)?.[1] ?? '';
    expect([...last.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...CATEGORIES]);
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
    expect(functions.filter((name) => !name.startsWith('private.'))).toEqual(['public.feed_next', 'public.clear_check_reports', 'public.push_history', 'public.push_challenges', 'public.delete_my_data', 'public.ranking_status', 'public.metrics_status', 'public.submit_game', 'public.my_games', 'public.withdraw_game', 'public.record_photo_check', 'public.my_game_stats', 'public.my_games_stats', 'public.open_submission', 'public.close_submission', 'public.my_submissions', 'public.review_submissions', 'public.review_submission', 'public.creator_page', 'public.creator_games', 'public.game_counts', 'public.check_handle', 'public.set_creator_identity', 'public.score_rank', 'public.comment_visible', 'public.open_comment', 'public.close_comment', 'public.delete_comment', 'public.report_comment', 'public.comment_counts', 'public.open_publish', 'public.close_publish', 'public.set_creator_clip', 'public.open_brick_publish', 'public.close_brick_publish', 'public.shelf_bricks', 'public.report_brick', 'public.my_game_remixes', 'public.records_for', 'public.open_record_claim', 'public.close_record_claim', 'public.my_creator_activity', 'public.take_ai_tokens', 'public.settle_ai_tokens', 'public.ai_tokens_left', 'public.open_review', 'public.close_review', 'public.my_reviews', 'public.claim_review', 'public.finish_review', 'public.claim_best', 'public.report_best', 'public.game_stats', 'public.my_games_reactions']);
    // v2.0 step 30: the creator's activity, for signed-in users only.
    expect(sql).toContain('revoke all on function public.my_creator_activity(integer) from public, anon;');
    expect(sql).toContain('grant execute on function public.my_creator_activity(integer) to authenticated;');
    expect(sql).toContain('revoke all on function public.clear_check_reports() from public, anon;');
    expect(sql).toContain('grant execute on function public.clear_check_reports() to authenticated;');
    // Step 24: the account functions, for signed-in users only; step 26: the scoring job's status; step 27: the rollup's; step 37: the picture recorder (secret-gated).
    for (const fn of ['public.push_history(jsonb)', 'public.push_challenges(jsonb)', 'public.delete_my_data()', 'public.ranking_status()', 'public.metrics_status()', 'public.submit_game(jsonb)', 'public.my_games()', 'public.withdraw_game(text)', 'public.record_photo_check(text, text, text, text, text[], text)', 'public.my_game_stats(text)', 'public.my_games_stats()', 'public.open_submission(text, jsonb)', 'public.close_submission(text, bigint, boolean)', 'public.my_submissions()', 'public.my_games_reactions()']) {
      expect(sql).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(sql).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    expect(functions).toEqual(expect.arrayContaining(['private.aggregate_events_hourly', 'private.delete_old_events', 'private.score_games', 'private.score_players', 'private.refresh_feed_scores']));
    const heads = [...sql.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.length).toBeGreaterThanOrEqual(functions.length);
    for (const head of heads) expect(head[0], head[1]).toContain("set search_path = ''");
    for (const name of functions.filter((fn) => fn.startsWith('private.'))) {
      expect(sql, name).toMatch(new RegExp(`revoke all on function ${name.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
    }
    expect(sql).toContain('revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;');
    expect(sql).toContain('grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;');
    // 2026-12-09, the feed's Stage 1: the games' records ([shown, held] per game, nothing personal) are for every caller, anon
    // included: a first visit reads them before its anonymous session is ready.
    expect(sql).toContain('revoke all on function public.game_stats() from public;');
    expect(sql).toContain('grant execute on function public.game_stats() to anon, authenticated;');
  });

  it('the merge (2026-12-08): the old engine games’ removal is granted to nobody; the AI allowance is the AI function’s alone, for accounts, charged before anything is sent', () => {
    const removal = readFileSync(join(DIR, '20261208010000_remove_engine_games.sql'), 'utf8');
    expect(removal).toContain('revoke all on function private.remove_engine_games() from public, anon, authenticated;');
    expect(removal).toContain("where g.source = 'engine'");
    const ai = readFileSync(join(DIR, '20261208020000_ai_allowance.sql'), 'utf8');
    expect(ai).toContain('revoke all on function public.take_ai_tokens(text, integer) from public, anon;');
    expect(ai).toContain('grant execute on function public.take_ai_tokens(text, integer) to authenticated;');
    expect(ai).toContain('revoke all on table private.ai_usage from public, anon, authenticated;');
    expect(ai).toContain('revoke all on function public.ai_tokens_left() from public, anon;');
    // The settle needs the secret but no session (a long answer can outlive the player's token): a ticket, settled once.
    expect(ai).toContain('revoke all on function public.settle_ai_tokens(text, uuid, integer) from public;');
    expect(ai).toContain('grant execute on function public.settle_ai_tokens(text, uuid, integer) to anon, authenticated;');
    expect(ai).toContain('revoke all on table private.ai_open from public, anon, authenticated;');
    expect(ai).toContain('delete from private.ai_open o where o.id = p_ticket returning');
    expect(ai).toMatch(/when 'open_per_account' then 4 /);
    expect(ai).toContain('grant execute on function public.ai_tokens_left() to authenticated;');
    expect(ai).toContain("if not private.photo_check_secret_ok(p_secret) then");
    expect(ai).toContain("p.kind = 'account' and p.deleted_at is null");
    expect(ai).toMatch(/when 'tokens_per_account_day' then 300000 /);
    expect(ai).toMatch(/when 'tokens_all_day' then 3000000 /);
    expect(ai).toMatch(/when 'tokens_per_request' then 100000 /);
    // check_violation (23514): the function answers 429 limit; "per account" tells the account's day from the app's.
    expect(ai).toMatch(/'ai limit: at most % tokens a day per account'[\s\S]*?errcode = 'check_violation'/);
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

  it('step 24: the age bands are the app’s; an anonymous JWT cannot claim an account or write history and challenges; delete_my_data reaches every user table', () => {
    expect(listAfter(/age_band is null or age_band in \(/)).toEqual([...AGE_BANDS]);
    const policy = /create policy "profiles: update own"[\s\S]*?;/.exec(sql)?.[0] ?? '';
    expect(policy).toContain("->> 'is_anonymous'");
    expect(policy).toContain('deleted_at is null');
    expect(sql).toContain('grant update (kind, age_band, deleted_at) on table public.profiles to authenticated;');
    for (const table of ['play_history', 'challenges']) {
      for (const op of ['insert', 'update']) {
        const rule = new RegExp(`create policy "${table}: ${op} own, accounts only"[\\s\\S]*?;`).exec(sql)?.[0] ?? '';
        expect(rule, `${table} ${op}`).toContain("not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)");
      }
    }
    // Every table whose rows belong to a user (a user_id column on profiles) is emptied by delete_my_data.
    const userTables = [...sql.matchAll(/create table if not exists public\.([a-z_]+) \(([\s\S]*?)\n\);/g)].filter((m) => /\buser_id uuid[^,\n]*references public\.profiles/.test(m[2] ?? '')).map((m) => m[1]);
    expect(userTables).toEqual(expect.arrayContaining(['events', 'likes', 'saves', 'follows', 'player_taste', 'play_history', 'challenges', 'photo_checks']));
    // The definition that counts is the last one (each later step replaced it).
    const body = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    for (const table of userTables) expect(body, table).toContain(`delete from public.${table} where user_id = v_user;`);
    expect(body).toContain('update public.reports set reporter = null, note = null where reporter = v_user;');
    expect(body).toMatch(/update public\.profiles set deleted_at = now\(\)[^;]*where id = v_user;/);
  });

  it('step 26: every number the ranking reads is a row of private.rank_config (tuned with an UPDATE, no migration), read by a stable rank_setting; quality is built on hold and return', () => {
    // Every seed of the table (v1.1 step 3 adds follow_boost in a seed of its own).
    const seed = [...sql.matchAll(/insert into private\.rank_config \(name, value, note\) values([\s\S]*?)on conflict \(name\) do nothing;/g)].map((m) => m[1] ?? '').join('\n');
    const seeded = new Set([...seed.matchAll(/\('([a-z_]+)', /g)].map((m) => m[1]));
    const asked = new Set([...sql.replace(/--[^\n]*/g, '').matchAll(/rank_setting\('([a-z_]+)'\)/g)].map((m) => m[1]));
    expect(asked.size).toBeGreaterThanOrEqual(38);
    for (const name of asked) expect(seeded.has(name), `${name} is asked for but not in private.rank_config`).toBe(true);
    // Step 33's names stay, and the step 26 weights and thresholds are there.
    for (const name of ['first_cards_proven', 'proven_min_impressions', 'proven_quality_ratio', 'weight_hold', 'weight_return', 'weight_replay', 'weight_play', 'clickbait_gap', 'quick_exit_threshold', 'clickbait_max_penalty']) {
      expect(seeded.has(name), name).toBe(true);
    }
    // The last definition of rank_setting reads the table and is stable (a cached plan must not keep an old value).
    const heads = [...sql.matchAll(/create or replace function private\.rank_setting\(p_name text\)[\s\S]*?\nas \$\$[\s\S]*?\n\$\$;/g)];
    const last = heads.at(-1)?.[0] ?? '';
    expect(last).toMatch(/\nstable\n/);
    expect(last).toContain('from private.rank_config');
    expect(sql).toContain('alter function private.is_proven(integer, double precision, double precision) stable;');
    expect(sql).toContain('alter function private.explore_positions(bigint, integer) stable;');
    // THE formula takes the five rates; step 25's three-argument one is dropped.
    expect(sql).toContain('create or replace function private.quality_score(p_play_rate double precision, p_hold_rate double precision, p_replay_rate double precision, p_return_rate double precision, p_quick_exit_rate double precision)');
    expect(sql).toContain('drop function if exists private.quality_score(double precision, double precision, double precision);');
  });

  it('step 27: the player-days and the metrics views stay the owner’s; the rollup runs before retention may delete; delete_my_data takes the player-days', () => {
    // The owner's schema: no client grant on it or anything in it (and the Data API does not expose it).
    expect(sql).toContain('revoke all on schema metrics from anon, authenticated;');
    expect(sql).toContain('revoke all on table metrics.player_days from public, anon, authenticated;');
    const views = [...sql.matchAll(/create or replace view (metrics\.[a-z_]+) with \(security_invoker = true\) as/g)].map((m) => m[1]);
    expect(views).toEqual(['metrics.time_to_first_play', 'metrics.games_per_session', 'metrics.engagement', 'metrics.retention', 'metrics.summary']);
    for (const view of views) expect(sql, view).toContain(`revoke all on table ${view} from public, anon, authenticated;`);
    // No view in the exposed schema but v1.1 step 3's public creator fields: a view there is readable through the API.
    expect([...sql.matchAll(/create (?:or replace )?view (public\.[a-z_]+)/g)].map((m) => m[1])).toEqual(['public.creators']);
    // The arms are the test's.
    expect(listAfter(/arm is null or arm in \(/)).toEqual([...VARIANT_ARMS]);
    // The rollup is a private job on its own schedule; the last retention waits for it.
    expect(sql).toContain("select cron.schedule('sap-player-days', '12 * * * *', 'select private.rollup_player_days()');");
    const retention = [...sql.matchAll(/create or replace function private\.delete_old_events\([\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(retention).toContain("where s.job = 'player_days'");
    expect(retention).toContain('and e.received_at <= v_rolled;');
    // The last delete_my_data keeps every step 24 deletion and adds the player-days.
    const bodies = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].map((m) => m[0]);
    const first = bodies[0] ?? '';
    const last = bodies.at(-1) ?? '';
    for (const line of first.match(/(?:delete from|update) [^;]*where[^;]*;/g) ?? []) expect(last, line).toContain(line);
    expect(last).toContain('delete from metrics.player_days where user_id = v_user;');
  });

  it('step 25: the feed API reads the mood picks in MOODS order and deals the slots of FEED_SLOTS', () => {
    expect(listAfter(/from unnest\(array\[/)).toEqual([...MOODS]);
    const slots = new Set([...sql.matchAll(/v_slot := '([a-z]+)'/g)].map((m) => m[1]));
    expect(slots).toEqual(new Set(FEED_SLOTS));
  });

  it('step 35: creator games go in by submit_game only, in review; delete_my_data takes them', () => {
    // Branch app-without-engine: the check of private.template_shape against @sap/templates' manifests went with the engine.
    // Stored in review, under the caller, never published by the call; the daily limit refuses for good (23514).
    const submit = /create or replace function public\.submit_game\(p_game jsonb\)[\s\S]*?\n\$\$;/.exec(sql)?.[0] ?? '';
    expect(submit).toContain('security definer');
    expect(submit).toContain("status = 'review'");
    expect(submit).not.toContain("'published'");
    expect(submit).toContain(`errcode = 'check_violation', constraint = '${SUBMIT_LIMIT_CONSTRAINT}'`);
    expect(submit).toMatch(/v_creator := private\.creator_name\(v_user, v_anonymous\)/);
    expect(sql).toMatch(/when 'submits_per_day' then 10 /);
    // No client writes games: the grants stay select only.
    expect(sql).not.toMatch(/grant (?:insert|update|delete)[^;]*on table public\.games/);
    // The last delete_my_data keeps step 27's and deletes the caller's submitted games.
    const last = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(last).toContain('delete from metrics.player_days where user_id = v_user;');
    expect(last).toContain('delete from public.games where submitted_by = v_user;');
  });

  it('step 37: picture checks are recorded only with the service’s secret (kept as a hash), limited per day, read own only; submit_game wants the sender’s approved check', () => {
    // The secret's hash in a private table nobody reads; the recorder compares hashes.
    expect(sql).toContain('revoke all on table private.photo_check_secrets from public, anon, authenticated;');
    expect(sql).toMatch(/where s\.hash = pg_catalog\.encode\(pg_catalog\.sha256\(pg_catalog\.convert_to\(p_secret, 'UTF8'\)\), 'hex'\)/);
    const record = /create or replace function public\.record_photo_check\([\s\S]*?\n\$\$;/.exec(sql)?.[0] ?? '';
    expect(record).toContain('security definer');
    expect(record).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(record).toContain("v_band is distinct from 'adult' or v_deleted is not null");
    expect(record).toContain("errcode = 'check_violation', constraint = 'photo_checks_daily_limit'");
    expect(record).toContain('v_user uuid := auth.uid();');
    expect(sql).toMatch(/when 'photo_checks_per_day' then 20 /);
    // Clients read their own rows and write none.
    expect(sql).toContain('grant select on table public.photo_checks to authenticated;');
    expect(sql).not.toMatch(/grant (?:insert|update|delete)[^;]*on table public\.photo_checks/);
    expect(sql).toContain('create policy "photo_checks: read own" on public.photo_checks for select to authenticated using (user_id = (select auth.uid()));');
    // The categories the function may flag are the table's.
    expect(listAfter(/categories text\[\] not null default '\{\}' check \(categories <@ array\[/)).toEqual(['sexual', 'violence', 'hate', 'child', 'people', 'uncertain']);
    // The last submit_game checks each checked picture's owner and approval.
    const submit = [...sql.matchAll(/create or replace function public\.submit_game\(p_game jsonb\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(submit).toContain("if split_part(v_path, '/', 2) <> v_user::text then");
    expect(submit).toContain("c.user_id = v_user and c.key = v_path and c.verdict = 'approved'");
    expect(submit).toContain(`errcode = 'check_violation', constraint = '${SUBMIT_LIMIT_CONSTRAINT}'`);
    const last = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(last).toContain('delete from public.photo_checks where user_id = v_user;');
  });

  it('step 41: submissions go in through the upload function only (the service secret, accounts of 16 and over, the daily limit), move on through the owner’s review secret only, and leave with delete_my_data', () => {
    const body = (fn: string) => new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(sql)?.[0] ?? '';
    // No client grant on the table: the functions are the only way in or out.
    expect(sql).toContain('revoke all on table public.submissions from public, anon, authenticated;');
    expect(sql).not.toMatch(/grant [^;]*on table public\.submissions/);
    expect(sql).toContain('revoke all on table private.review_secrets from public, anon, authenticated;');
    // The upload's two calls: the service secret, an account (not anonymous) of 16 and over, the limit before anything is stored.
    const open = body('open_submission');
    expect(open).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(open).toContain("if v_anonymous or v_kind is distinct from 'account' or v_band is distinct from 'adult' or v_deleted is not null then");
    expect(open).toContain("errcode = 'check_violation', constraint = 'build_submissions_daily_limit'");
    expect(open).toContain("'uploading'");
    expect(sql).toMatch(new RegExp(`when 'build_submits_per_day' then ${SUBMISSIONS_PER_DAY} `));
    expect(body('close_submission')).toContain('if not private.photo_check_secret_ok(p_secret) then');
    // The statuses a sender sees are the app's; the owner's functions alone move a status past review.
    expect(listAfter(/status text not null default 'uploading' check \(status in \(/)).toEqual(['uploading', ...SUBMISSION_STATUSES]);
    const review = body('review_submission');
    expect(review).toContain('if not private.review_secret_ok(p_secret) then');
    for (const status of ['checked', 'rejected', 'published']) {
      const setters = [...sql.matchAll(new RegExp(`update public\\.submissions s set status = '${status}'`, 'g'))];
      expect(setters.length, status).toBe(1);
      expect(review, status).toContain(`update public.submissions s set status = '${status}'`);
    }
    expect(review).toContain("if v_status <> 'checked' or v_verdict not in ('pass', 'warn') then");
    for (const fn of ['review_submissions(text, bigint)', 'review_submission(text, bigint, text, jsonb, text)']) {
      expect(sql).toContain(`revoke all on function public.${fn} from public;`);
      expect(sql).toContain(`grant execute on function public.${fn} to anon, authenticated;`);
    }
    // One list: the caller's builds and creator games.
    const mine = body('my_submissions');
    expect(mine).toContain('where s.user_id = (select auth.uid())');
    expect(mine).toContain('where g.submitted_by = (select auth.uid())');
    // The last delete_my_data takes the submissions.
    const last = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(last).toContain('delete from public.submissions where user_id = v_user;');
    expect(last).toContain('delete from public.photo_checks where user_id = v_user;');
  });

  it('step 39: creator stats come from the durable aggregates, for the caller’s own games only; the exit histogram is filled by the aggregation and read by no client', () => {
    // The histogram table: RLS on, no client grant, no player column.
    const table = /create table if not exists public\.game_exit_hist \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? '';
    expect(table).toContain('bucket smallint');
    expect(table).not.toMatch(/user_id|\bwho\b|session/);
    expect(sql).toContain('revoke all on table public.game_exit_hist from public, anon, authenticated;');
    expect(sql).not.toMatch(/grant [^;]*on table public\.game_exit_hist/);
    // The last aggregation keeps every count of step 26's and fills the histogram over the same window.
    const aggregations = [...sql.matchAll(/create or replace function private\.aggregate_events_hourly\([\s\S]*?\n\$\$;/g)].map((m) => m[0]);
    const columns = (body: string) => /insert into public\.event_hourly as h \(([^)]*)\)/.exec(body)?.[1]?.split(',').map((c) => c.trim()) ?? [];
    const last = aggregations.at(-1) ?? '';
    expect(columns(last)).toEqual(expect.arrayContaining([...columns(aggregations.at(-2) ?? ''), 'preview_watches', 'preview_ratio_sum']));
    expect(last).toContain('insert into public.game_exit_hist as x');
    expect(last.match(/where e\.received_at > v_from\s+and e\.received_at <= p_until/g)).toHaveLength(2);
    // The stats: the caller's own games (submitted_by), the small numbers rule the screen's, never raw events.
    const stats = /create or replace function private\.creator_game_stats\([\s\S]*?\n\$\$;/.exec(sql)?.[0] ?? '';
    expect(stats).toContain('and g.submitted_by = p_user');
    expect(stats).toContain(`select ${STATS_MIN_SAMPLE} as min_sample`);
    expect(stats).not.toMatch(/public\.events\b/);
    for (const fn of ['my_game_stats', 'my_games_stats']) {
      const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(sql)?.[0] ?? '';
      expect(body, fn).toContain('security definer');
      expect(body, fn).toContain('v_user uuid := auth.uid();');
      expect(body, fn).toContain(`raise exception '${fn} needs a signed-in user' using errcode = '42501';`);
      expect(body, fn).toMatch(/private\.creator_game_stats\(v_user, /);
    }
  });

  it('2026-12-09, creator numbers with plain advice: the caller’s own games from game_scores, signed-in callers only, the advice’s minimum the client’s', () => {
    const advice = readFileSync(join(DIR, '20261209020000_creator_advice.sql'), 'utf8');
    const body = /create or replace function public\.my_games_reactions\(\)[\s\S]*?\n\$\$;/.exec(advice)?.[0] ?? '';
    expect(body).toContain('security definer');
    expect(body).toContain("set search_path = ''");
    expect(body).toContain('v_user uuid := auth.uid();');
    expect(body).toContain("raise exception 'my_games_reactions needs a signed-in user' using errcode = '42501';");
    // Rows of the caller's games only; the typical numbers are medians over published games, never a game's row.
    expect(body).toContain('where g.submitted_by = v_user');
    expect(body).toContain("where g.status = 'published'");
    expect(body).toContain('percentile_cont(0.5) within group');
    expect(body).toContain(`v_min constant integer := ${ADVICE_MIN_PLAYERS};`);
    expect(body).toContain('v_min_games constant integer := 5;');
    // From the durable scores, never raw events.
    expect(body).toContain('from public.game_scores s');
    expect(body).not.toMatch(/public\.events\b/);
    expect(advice).toContain('revoke all on function public.my_games_reactions() from public, anon;');
    expect(advice).toContain('grant execute on function public.my_games_reactions() to authenticated;');
    expect(advice).not.toMatch(/grant [^;]*to anon/);
  });

  it('2026-12-09, "Ready to publish?": games.readiness for players to read; finish_review (the last one, the job secret’s alone) stores it made tidy and never refuses for it', () => {
    const ready = readFileSync(join(DIR, '20261209030000_readiness.sql'), 'utf8');
    expect(ready).toContain('alter table public.games add column if not exists readiness jsonb;');
    expect(ready).toContain('grant select (readiness) on table public.games to anon, authenticated;');
    expect(ready).toContain('revoke all on function private.review_readiness(jsonb) from public, anon, authenticated;');
    // The finish_review in force is this one, with the same signature and grants as 20261208030000_reviews.sql's.
    const last = sql.slice(sql.lastIndexOf('create or replace function public.finish_review('));
    expect(ready).toContain(last.slice(0, last.indexOf('\n$$;')));
    expect(ready).toContain('create or replace function public.finish_review(p_secret text, p_id uuid, p_verdict text, p_reasons jsonb default null, p_game jsonb default null)');
    expect(ready).toContain('revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;');
    expect(ready).toContain('grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;');
    expect(last).toContain('if not private.review_job_secret_ok(p_secret) then');
    expect(last).toContain("private.review_game_issue(case when jsonb_typeof(p_game) = 'object' then p_game - 'readiness' else p_game end)");
    expect(last).toContain("private.review_readiness(p_game -> 'readiness')");
    // open_review is not this migration's.
    expect(ready).not.toContain('function public.open_review');
  });

  it('v1.1 step 3: the handle rules and the avatars are @sap/shared’s; the public creator fields only; counts from COUNTS_MIN; bests and handles go with delete_my_data', () => {
    const creators = readFileSync(join(DIR, '20261119040000_creators.sql'), 'utf8');
    const arrayIn = (body: string, name: string) => {
      const start = body.indexOf(`${name} constant text[] := array[`);
      expect(start, name).toBeGreaterThan(0);
      const rest = body.slice(start);
      return [...rest.slice(0, rest.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]);
    };
    const issue = /create or replace function private\.handle_issue\(p_handle text\)[\s\S]*?\n\$\$;/.exec(creators)?.[0] ?? '';
    expect(arrayIn(issue, 'v_reserved')).toEqual([...RESERVED_HANDLES]);
    expect(arrayIn(issue, 'v_platform')).toEqual([...HANDLE_PLATFORM_WORDS]);
    expect(arrayIn(issue, 'v_blocked')).toEqual([...HANDLE_BLOCKED_WORDS]);
    expect(arrayIn(issue, 'v_segments')).toEqual([...HANDLE_BLOCKED_SEGMENTS]);
    expect(issue).toContain(`char_length(p_handle) < ${HANDLE_MIN}`);
    expect(issue).toContain(`char_length(p_handle) > ${HANDLE_MAX}`);
    expect(creators).toContain(`handle ~ '${HANDLE_PATTERN.source}'`);
    expect(listAfter(/avatar is null or avatar in \(/)).toEqual([...AVATARS]);
    const library = /create or replace function private\.library_avatars\(\)[\s\S]*?\n\$\$;/.exec(creators)?.[0] ?? '';
    expect([...library.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).filter((id) => id !== 'text')).toEqual([...AVATARS]);
    expect(creators).toContain(`values ('${HOUSE_HANDLE}', '${HOUSE_NAME}', '${HOUSE_AVATAR}')`);
    expect(creators).toMatch(new RegExp(`counts_min\\(\\)[\\s\\S]*?select ${COUNTS_MIN}\\n`));
    // The view: four public fields, no player id, the house account and visible creators only.
    const view = /create or replace view public\.creators[\s\S]*?;\n/.exec(creators)?.[0] ?? '';
    expect(view).toContain('select h.handle, h.name, h.avatar, true as house');
    expect(view).toContain('select p.handle, p.handle as name, p.avatar, false as house');
    expect(view).not.toMatch(/^select [^\n]*p\.id/m);
    // games.submitted_by is no longer readable by clients; published games of held creators are not readable.
    expect(creators).toMatch(/grant select \(id, source, template, title, creator, creator_handle, category, moods, length, definition, build_url, preview, handle_mode, status, created_at, updated_at\)\s+on table public\.games to anon, authenticated;/);
    expect(creators).toContain("using (status = 'published' and not creator_hidden);");
    // The last delete_my_data takes the bests, frees the handle and its followers' rows.
    const body = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(body).toContain('delete from public.game_bests where user_id = v_user;');
    expect(body).toContain('delete from public.follows where creator = v_handle;');
    expect(body).toContain('update public.profiles set handle = null, avatar = null where id = v_user;');
    // The feed: held creators skipped, the follow boost personalized only, the house account's games capped apart.
    const feed = [...sql.matchAll(/create or replace function public\.feed_next\([\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(feed).toContain('and not g.creator_hidden');
    expect(feed).toContain('left join public.follows fo on v_personal and fo.user_id = v_user and fo.creator = g.creator_handle');
    expect(feed.match(new RegExp(`case when g\\.creator_handle = '${HOUSE_HANDLE}' then 'house:' \\|\\| g\\.id`, 'g'))).toHaveLength(2);
    // Every new public function keeps a fixed search_path and the security model it says.
    for (const fn of ['creator_page', 'creator_games', 'game_counts', 'check_handle', 'set_creator_identity', 'score_rank']) {
      const fnBody = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(creators)?.[0] ?? '';
      expect(fnBody, fn).toContain('security definer');
      expect(fnBody, fn).toContain("set search_path = ''");
    }
    expect(creators).toContain('grant execute on function public.set_creator_identity(text, text) to authenticated;');
    expect(creators).toContain('revoke all on function public.set_creator_identity(text, text) from public, anon;');
  });

  it('v1.1 step 6: comments for accounts of 16 and over only, written through the service secret, the lists and limits @sap/shared’s, gone with delete_my_data', () => {
    const comments = readFileSync(join(DIR, '20261123010000_comments.sql'), 'utf8');
    const table = /create table if not exists public\.comments \(([\s\S]*?)\n\);/.exec(comments)?.[1] ?? '';
    const listIn = (marker: string) => {
      const rest = table.slice(table.indexOf(marker) + marker.length);
      return [...rest.slice(0, rest.search(/[)\]]/)).matchAll(/'([^']+)'/g)].map((m) => m[1]);
    };
    expect(listIn("status text not null default 'hidden' check (status in (")).toEqual([...COMMENT_STATUSES]);
    expect(listIn("verdict text not null default 'pending' check (verdict in (")).toEqual([...COMMENT_VERDICTS]);
    expect(listIn("flags text[] not null default '{}' check (flags <@ array[")).toEqual([...COMMENT_FLAGS]);
    expect(comments).toContain(`char_length(body) between 1 and ${COMMENT_MAX}`);
    expect(comments).toMatch(new RegExp(`when 'comments_per_day' then ${COMMENTS_PER_DAY} `));
    expect(comments).toMatch(new RegExp(`when 'comment_reports_per_day' then ${COMMENT_REPORTS_PER_DAY} `));
    // Reads: the public columns only (no author id, status or verdict), and only through the policy's rule.
    expect(comments).toContain('grant select (id, game_id, author_handle, author_avatar, body, created_at) on table public.comments to anon, authenticated;');
    expect(comments).not.toMatch(/grant (insert|update|delete)[^;]*public\.comments/);
    expect(comments).toContain("using (status = 'visible' and public.comment_visible(game_id));");
    const account = /create or replace function private\.comment_account\([\s\S]*?\n\$\$;/.exec(comments)?.[0] ?? '';
    expect(account).toContain("p.kind = 'account' and p.age_band = 'adult' and p.deleted_at is null");
    expect(account).toContain('not coalesce(p_anonymous, false)');
    const on = /create or replace function private\.comments_on\([\s\S]*?\n\$\$;/.exec(comments)?.[0] ?? '';
    expect(on).toContain("g.submitted_by is null or exists (select 1 from public.profiles c where c.id = g.submitted_by and c.age_band = 'adult'");
    // Writes: the service secret first, every one of them; the limits' SQLSTATE the function reads as 429.
    for (const fn of ['open_comment', 'close_comment', 'delete_comment']) {
      const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(comments)?.[0] ?? '';
      expect(body, fn).toContain('if not private.photo_check_secret_ok(p_secret) then');
    }
    expect(comments).toMatch(/comment limit: at most % comments a day per player[\s\S]*?errcode = 'check_violation', constraint = 'comments_daily_limit'/);
    for (const fn of ['public.comment_visible(text)', 'public.open_comment(text, text, text)', 'public.close_comment(text, bigint, text, text, text[], text)', 'public.delete_comment(text, bigint)', 'public.report_comment(bigint)', 'public.comment_counts(text[])']) {
      expect(comments).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(comments).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    // The last delete_my_data takes the author's comments and keeps every earlier deletion.
    const body = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(body).toContain('delete from public.comments where author = v_user;');
    expect(body).toContain('update public.comment_reports set reporter = null where reporter = v_user;');
    expect(body).toContain('delete from public.game_bests where user_id = v_user;');
  });

  it('v1.2 step 1: a creator game is published for everyone only through the publish function (the service secret, an account, the checks, the daily limit); clips only with the owner’s review secret; delete_my_data takes the attempts', () => {
    const publish = readFileSync(join(DIR, '20261123020000_publish_loop.sql'), 'utf8');
    const body = (fn: string) => new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(publish)?.[0] ?? '';
    for (const fn of ['open_publish', 'close_publish']) expect(body(fn), fn).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(body('open_publish')).toContain(`errcode = 'check_violation', constraint = '${PUBLISH_LIMIT_CONSTRAINT}'`);
    expect(body('open_publish')).toContain('private.publish_issue(v_user, v_anonymous, p_game)');
    expect(body('close_publish')).toContain('private.publish_issue(v_user, v_anonymous, v_game)');
    expect(body('close_publish')).toContain("status = 'published'");
    expect(publish).toMatch(new RegExp(`when 'publishes_per_day' then ${PUBLISHES_PER_DAY} `));
    // Only an account (never an anonymous session), its pictures its own and approved, not paused or removed.
    const issue = /create or replace function private\.publish_issue\([\s\S]*?\n\$\$;/.exec(publish)?.[0] ?? '';
    expect(issue).toContain("coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null");
    expect(issue).toContain("c.user_id = p_user and c.key = v_path and c.verdict = 'approved'");
    expect(issue).toContain("r.game = v_id and r.status = 'open'");
    // A refusal's reasons are the app's.
    expect([...(/reason text check \(reason is null or reason in \(([^)]*)\)\)/.exec(publish)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...PUBLISH_ATTEMPT_REASONS]);
    // The clip: the owner's review secret only.
    expect(body('set_creator_clip')).toContain('if not private.review_secret_ok(p_secret) then');
    for (const fn of ['public.open_publish(text, jsonb)', 'public.close_publish(text, bigint, text, text, text)']) {
      expect(publish).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(publish).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    expect(publish).toContain('revoke all on table private.game_publishes from public, anon, authenticated;');
    expect(sql).not.toMatch(/grant (?:insert|update|delete)[^;]*on table public\.games/);
    const last = [...sql.matchAll(/create or replace function public\.delete_my_data\(\)[\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(last).toContain('delete from private.game_publishes where user_id = v_user;');
    expect(last).toContain('delete from public.comments where author = v_user;');
  });

  it('v1.2 step 6: a teen records and publishes a DRAWING only (the function says which screenings were drawings); a photo still needs 16 and over', () => {
    const drawings = readFileSync(join(DIR, '20261123060000_drawings.sql'), 'utf8');
    expect(drawings).toContain('alter table public.photo_checks add column if not exists drawing boolean not null default false;');
    expect(drawings).toContain("check (not drawing or key like '%.png')");
    // The recorder: step 37's signature dropped, the new one keeps the secret, the limit and the grants.
    expect(drawings).toContain('drop function if exists public.record_photo_check(text, text, text, text, text[], text);');
    const record = [...sql.matchAll(/create or replace function public\.record_photo_check\([\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(record).toContain('p_drawing boolean default false');
    expect(record).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(record).toContain("v_drawing := coalesce(p_drawing, false) and v_ext = 'png';");
    expect(record).toContain("v_band is not distinct from 'adult' or (v_band is not distinct from 'teen' and v_drawing)");
    expect(record).toContain("errcode = 'check_violation', constraint = 'photo_checks_daily_limit'");
    expect(drawings).toContain('revoke all on function public.record_photo_check(text, text, text, text, text[], text, boolean) from public, anon;');
    expect(drawings).toContain('grant execute on function public.record_photo_check(text, text, text, text, text[], text, boolean) to authenticated;');
    // The last publish_issue: under 16 only an approved drawing; every step 1 rule kept.
    const issue = [...sql.matchAll(/create or replace function private\.publish_issue\([\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(issue).toContain("c.verdict = 'approved' and c.drawing");
    expect(issue).toContain("v_band is distinct from 'adult' and not (");
    expect(issue).toContain("coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null");
    expect(issue).toContain("c.user_id = p_user and c.key = v_path and c.verdict = 'approved'");
    expect(issue).toContain("r.game = v_id and r.status = 'open'");
  });
});

describe('v1.2 step 3: template variants on the server', () => {
  const variants = readFileSync(join(DIR, '20261123040000_variants.sql'), 'utf8');
  const all = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n');

  it('v2.0 step 15: a brick goes on the shelf only through the publish function (the service secret, an account, the daily limit); anyone reads the shelf; a deck credits only bricks on it; delete_my_data takes the bricks', () => {
    const file = readFileSync(join(DIR, '20261126020000_brick_shelf.sql'), 'utf8');
    for (const fn of ['public.open_brick_publish(text, jsonb)', 'public.close_brick_publish(text, bigint, text, text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    expect(file).toContain('grant execute on function public.shelf_bricks(integer) to anon, authenticated;');
    expect(file).toContain('revoke all on table public.bricks from public, anon, authenticated;');
    expect(file).toContain("raise exception 'open_brick_publish: only the publish function opens a publish' using errcode = '42501';");
    expect(file).toContain("constraint = 'bricks_publish_daily_limit'");
    expect(file).toContain("v_allowed constant text[] := array['v', 'id', 'source', 'title', 'creator', 'tags', 'length', 'pack', 'tier', 'seed', 'daily', 'noRemix', 'lite', 'dials', 'counts', 'things', 'paths', 'beats', 'cards', 'bricks'];");
    // The last delete_my_data is this file's, and it takes the bricks and their attempts.
    const last = sql.slice(sql.lastIndexOf('create or replace function public.delete_my_data()'));
    expect(last).toContain('delete from public.bricks where submitted_by = v_user;');
    expect(last).toContain('delete from private.brick_publishes where user_id = v_user;');
  });

  it('v2.0 step 16: a brick is reported through report_brick only (any signed-in player, a guest too; the reasons the app’s; the daily limit); the first report pulls it into review; the review is the owner’s; delete_my_data keeps no reporter', () => {
    const file = readFileSync(join(DIR, '20261126030000_brick_reports.sql'), 'utf8');
    expect(file).toContain('revoke all on function public.report_brick(text, text) from public, anon;');
    expect(file).toContain('grant execute on function public.report_brick(text, text) to authenticated;');
    expect(file).toContain('revoke all on table public.brick_reports from public, anon, authenticated;');
    expect(file).toContain('alter table public.brick_reports enable row level security;');
    expect(file).toContain("check (status in ('published', 'review', 'hidden'))");
    const reasons = /reason text not null check \(reason in \(([^)]*)\)\)/.exec(file)?.[1] ?? '';
    expect([...reasons.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...REPORT_REASONS]);
    expect(file).toContain("constraint = 'brick_reports_daily_limit'");
    expect(file).toContain("private.moderation_setting('reports_per_day')");
    expect(file).toMatch(/update public\.bricks b\s+set status = 'review'[\s\S]*?private\.moderation_setting\('pull_threshold'\)/);
    for (const fn of ['private.restore_brick(text, text)', 'private.remove_brick(text, text)']) expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    expect(file).toContain("b.status in ('published', 'review')");
    // The last delete_my_data is this file's: it keeps step 15's bricks and leaves a brick report without its reporter.
    const last = sql.slice(sql.lastIndexOf('create or replace function public.delete_my_data()'));
    expect(last).toContain('update public.brick_reports set reporter = null where reporter = v_user;');
    expect(last).toContain('delete from public.bricks where submitted_by = v_user;');
  });

  it('v2.0 step 23: a record is written only through the records function (the service secret, an account, the gate, the daily limit @sap/shared’s); every player reads the public fields; the rungs sit under the record; delete_my_data takes it', () => {
    const file = readFileSync(join(DIR, '20261127030000_records.sql'), 'utf8');
    for (const fn of ['private.record_claims_per_day()', 'private.record_gate(text)', 'private.record_handle(uuid)', 'private.remove_record(text, text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    for (const fn of ['public.open_record_claim(text, text, double precision)', 'public.close_record_claim(text, bigint, text, text, jsonb, double precision)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    expect(file).toContain('grant execute on function public.records_for(text[]) to anon, authenticated;');
    expect(file).toContain('revoke all on table public.game_records from public, anon, authenticated;');
    // Both doors want the web functions' service secret; the claim wants an account, the gate (the counts' own), the limit.
    expect(file.match(/if not private\.photo_check_secret_ok\(p_secret\) then/g)).toHaveLength(2);
    expect(file).toMatch(/v_anonymous[\s\S]*?p\.kind = 'account'/);
    expect(/create or replace function private\.record_claims_per_day\(\)[\s\S]*?select (\d+)/.exec(file)?.[1]).toBe(String(RECORD_CLAIMS_PER_DAY));
    const gate = /create or replace function private\.record_gate[\s\S]*?\$\$;/.exec(file)?.[0] ?? '';
    expect(gate).toContain('>= private.counts_min()');
    expect(gate).toContain("coalesce(p.age_band, 'teen') <> 'adult'");
    expect(gate).toContain("g.source = 'engine'");
    expect(COUNTS_MIN).toBe(20);
    // The holder is named only with a public creator page; the rungs only under a verified record.
    expect(file).toMatch(/create or replace function private\.record_handle[\s\S]*?exists \(select 1 from public\.games g where g\.submitted_by = p\.id and g\.status = 'published' and not g\.creator_hidden\)/);
    const rank = sql.slice(sql.lastIndexOf('create or replace function public.score_rank('));
    expect(rank).toContain('b.best <= v_record');
    expect(rank).toContain("'players', v_players, 'beaten', v_beaten");
    expect(sql.slice(sql.lastIndexOf('create or replace function public.delete_my_data()'))).toContain('delete from private.record_claims where user_id = v_user;');
  });

  it('global best scores (2026-12-08): claim_best and report_best for accounts with their own session (no secret); the old gate minus the engine; the checks’ numbers and words @sap/shared’s; a hidden best shows nowhere; delete_my_data takes the reports', () => {
    const file = readFileSync(join(DIR, '20261208040000_best_scores.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    for (const fn of ['public.claim_best(text, double precision, double precision)', 'public.report_best(text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    for (const fn of ['private.best_setting(text)', 'private.record_gate(text)', 'private.best_review()', 'private.release_best(bigint)', 'private.drop_held(bigint, text)', 'private.remove_record(text, text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    expect(file).toContain('alter table private.best_reports enable row level security;');
    expect(file).toContain('revoke all on table private.best_reports from public, anon, authenticated;');
    // The replay's two doors are gone; the claim wants an account (never an anonymous JWT), a recent play-start, the limit.
    expect(file).toContain('drop function if exists public.open_record_claim(text, text, double precision);');
    expect(file).toContain('drop function if exists public.close_record_claim(text, bigint, text, text, jsonb, double precision);');
    const claim = body(file, 'create or replace function public.claim_best(');
    expect(claim).not.toMatch(/secret/);
    expect(claim).toContain("->> 'is_anonymous'");
    expect(claim).toContain("p.kind = 'account' and p.deleted_at is null");
    expect(claim).toContain("e.name = 'play-start' and e.received_at > pg_catalog.now() - v_window");
    expect(claim).toContain('private.record_claims_per_day()');
    expect(claim).toContain("pg_catalog.hashtextextended('public.claim_best:' || v_user::text, 0)");
    expect(claim).toContain('b.user_id <> v_user');
    // The run's window: max(30 minutes, the seconds + 10 minutes), at most 3 hours; nothing above 0 to compare with holds.
    expect(claim).toContain('v_window := least(');
    expect(claim).toContain("pg_catalog.make_interval(secs => p_seconds) + pg_catalog.make_interval(mins => private.best_setting('run_window_slack_minutes')::integer)");
    expect(claim).toContain("pg_catalog.make_interval(mins => private.best_setting('run_window_max_minutes')::integer)");
    expect(claim).toContain("if v_reference is null or v_reference <= 0 or p_score > v_reference * private.best_setting('jump_factor') then");
    // Its answer's words are @sap/shared's: best, held, or refused with one of RECORD_REASONS (held is its own verdict).
    const words = new Set([...claim.matchAll(/'reason', '([a-z-]+)'|v_reason := '([a-z-]+)'/g)].map((m) => m[1] ?? m[2]));
    expect(words).toEqual(new Set(RECORD_REASONS.filter((reason) => reason !== 'held')));
    expect(claim).toContain("jsonb_build_object('verdict', 'held')");
    expect(claim).toContain("jsonb_build_object('verdict', 'best', 'best', jsonb_build_object(");
    const report = body(file, 'create or replace function public.report_best(');
    expect(new Set([...report.matchAll(/return '([a-z]+)';/g)].map((m) => m[1]))).toEqual(new Set(BEST_REPORT_ANSWERS));
    // 20 reports a day per account, one at a time.
    expect(report).toContain("pg_catalog.hashtextextended('public.report_best:' || v_user::text, 0)");
    expect(report).toContain("b.reporter = v_user and b.at > pg_catalog.now() - interval '1 day'");
    expect(report).toContain("if v_count >= private.best_setting('reports_per_day') then");
    // The numbers.
    const setting = (name: string) => new RegExp(`when '${name}' then ([0-9]+) `).exec(file)?.[1];
    expect(setting('run_window_minutes')).toBe(String(BEST_RUN_WINDOW_MINUTES));
    expect(setting('min_seconds')).toBe(String(BEST_MIN_SECONDS));
    expect(setting('jump_factor')).toBe(String(BEST_JUMP_FACTOR));
    expect(setting('jump_rank')).toBe(String(BEST_JUMP_RANK));
    expect(setting('reports_to_hide')).toBe(String(BEST_REPORTS_TO_HIDE));
    expect(setting('run_window_slack_minutes')).toBe(String(BEST_RUN_SLACK_MINUTES));
    expect(setting('run_window_max_minutes')).toBe(String(BEST_RUN_WINDOW_MAX_MINUTES));
    expect(setting('reports_per_day')).toBe(String(BEST_REPORTS_PER_DAY));
    expect(RECORD_CLAIMS_PER_DAY).toBe(20);
    // The gate in force: the old one minus its engine-only conditions.
    const gate = body(sql, 'create or replace function private.record_gate(');
    expect(gate).not.toContain("g.source = 'engine'");
    expect(gate).not.toContain('definition is not null');
    expect(gate).toContain('>= private.counts_min()');
    expect(gate).toContain("coalesce(p.age_band, 'teen') <> 'adult'");
    // A best hidden by reports shows nowhere: not in the reads, not a rung, not in the creator's activity.
    expect(body(sql, 'create or replace function public.records_for(')).toContain('where private.record_gate(g.id) and r.hidden_at is null');
    expect(body(sql, 'create or replace function public.score_rank(')).toContain('r.hidden_at is null');
    expect(body(sql, 'create or replace function public.my_creator_activity(')).toContain('gr.hidden_at is null');
    // Delete my data: the reports go before the claims they point at.
    const del = body(sql, 'create or replace function public.delete_my_data()');
    expect(del).toContain('delete from private.best_reports where reporter = v_user;');
    expect(del.indexOf('delete from private.best_reports b where b.claim in')).toBeLessThan(del.indexOf('delete from private.record_claims where user_id = v_user;'));
    expect(del).toContain('delete from public.reviews where user_id = v_user;');
  });

  it('v2.0 step 22: a remix is checked by remix_issue (the parent up, no "no remix", the chain the parent’s as it reads today); every player reads chains as they read today; a game’s remixes only for its creator', () => {
    const file = readFileSync(join(DIR, '20261127020000_remix.sql'), 'utf8');
    for (const fn of ['private.remix_chain_now(jsonb, boolean)', 'private.remix_issue(jsonb, text, boolean)', 'private.game_remix_counts(text)', 'private.publish_issue(uuid, boolean, jsonb)', 'private.brick_publish_issue(uuid, boolean, jsonb)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    expect(file).toContain('revoke all on function public.my_game_remixes(text) from public, anon;');
    expect(file).toContain(`grant execute on function public.my_game_remixes(text) to authenticated;`);
    expect(file).toContain(MY_GAME_REMIXES_RPC);
    // The last publish_issue, brick_publish_issue, creator_games and shelf_bricks are this file's.
    const last = (marker: string) => sql.slice(sql.lastIndexOf(marker));
    expect(last('create or replace function private.publish_issue(')).toContain("private.creator_deck_issue(p_game - 'remix')");
    expect(last('create or replace function private.publish_issue(')).toContain("private.remix_issue(p_game -> 'remix', p_game ->> 'id', false)");
    expect(last('create or replace function private.brick_publish_issue(')).toContain("private.remix_issue(p_brick -> 'remix', p_brick ->> 'brick', true)");
    expect(last('create or replace function public.creator_games(')).toContain("private.remix_chain_now(g.definition #> '{remix,chain}', false)");
    expect(last('create or replace function public.shelf_bricks(')).toContain("private.remix_chain_now(b.definition #> '{remix,chain}', true)");
    // A creator's deck alone still refuses a remix field (studio_decks.sql's test holds): the publish strips it first.
    expect(/v_allowed constant text\[\] := array\[([^\]]*)\]/.exec(last('create or replace function private.creator_deck_issue('))?.[1]).not.toMatch(/'remix'/);
    expect(file).toMatch(/remix: the %s it remixes says no remix/);
  });

  it('generates games.variant from each row’s definition through private.game_variant (the shape’s variants, in order); not granted to clients', () => {
    expect(variants).toContain("alter table public.games add column if not exists variant text generated always as (private.game_variant(template, definition -> 'params')) stored;");
    const fn = /create or replace function private\.game_variant\(p_template text, p_params jsonb\)[\s\S]*?\n\$\$;/.exec(variants)?.[0] ?? '';
    expect(fn).toContain('immutable');
    expect(fn).toContain("private.template_shape(p_template) -> 'variants'");
    expect(fn).toContain("string_agg(w.word, '+' order by w.i)");
    expect(fn).toContain("'no-' || (v.item ->> 'id')");
    // The column grants of v1.1 step 3 stay the last word: clients read no variant.
    expect(all.slice(all.lastIndexOf('on table public.games to anon, authenticated;') - 300)).not.toMatch(/grant select \([^)]*variant/);
  });

  it('feed_next counts template plus variant: a fifth level for a forced repeat of the template, another variant first', () => {
    const feed = [...all.matchAll(/create or replace function public\.feed_next\([\s\S]*?\n\$\$;/g)].at(-1)?.[0] ?? '';
    expect(feed).toContain('private.variant_key(g.source, g.template, g.variant)');
    expect(feed).toContain('for v_level in 0 .. 4 loop');
    expect(feed).toContain('and (v_level >= 3 or c.key is distinct from v_prev)');
    expect(feed).toContain('and (v_level <> 3 or c.vkey is distinct from v_prev_v)');
    expect(feed).toContain('create temp table if not exists feed_pool2 (');
    expect(feed).not.toMatch(/pg_temp\.feed_pool\b(?!2)/);
    // The opening's proven first cards and the exploration slot are untouched.
    expect(feed).toContain('v_guard := v_protect and exists (select 1 from pg_temp.feed_pool2 c where not c.taken and c.proven);');
    expect(feed).toContain("if v_pick is null and not v_protect and v_pos = any (v_explore) then");
    const key = /create or replace function private\.variant_key\([\s\S]*?\n\$\$;/.exec(variants)?.[0] ?? '';
    expect(key).toContain("private.order_key(p_source, p_template) || case when coalesce(p_variant, '') <> '' then ':' || p_variant else '' end");
  });
});
