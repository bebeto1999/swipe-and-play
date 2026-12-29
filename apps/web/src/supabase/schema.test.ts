import { PREVIEW_MUSIC } from '@sap/shared/preview';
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
import { COMMENT_FLAGS, COMMENT_LIKES_PER_DAY, COMMENT_MAX, COMMENT_REPORTS_PER_DAY, COMMENT_STATUSES, COMMENT_VERDICTS, COMMENTS_PER_DAY } from '@sap/shared';
import { PUBLISH_ATTEMPT_REASONS, PUBLISH_LIMIT_CONSTRAINT, PUBLISHES_PER_DAY } from '@sap/shared';
import { BEST_JUMP_FACTOR, BEST_JUMP_RANK, BEST_MIN_SECONDS, BEST_REPORT_ANSWERS, BEST_REPORTS_PER_DAY, BEST_REPORTS_TO_HIDE, BEST_RUN_SLACK_MINUTES, BEST_RUN_WINDOW_MAX_MINUTES, BEST_RUN_WINDOW_MINUTES, RECORD_CLAIMS_PER_DAY, RECORD_REASONS } from '@sap/shared';
import { DESCRIPTION_LINES_MAX, DESCRIPTION_MAX, STUDIO_GAME_ID_PATTERN } from '@sap/shared';
import { PREVIEW_LATE_MINUTES, PREVIEW_LIMIT_CONSTRAINT, PREVIEW_MEDIA_RULES, PREVIEW_OUTPUT, PREVIEW_REFUSALS, PREVIEW_UPLOAD_MAX_BYTES, PREVIEW_UPLOADS_PER_DAY } from '@sap/shared/preview';
import { HOME_MOMENT_EVERY, MOMENT_CLAIM_FRESH_MINUTES, MOMENT_CORNERS, MOMENT_KINDS, MOMENT_LIKES_PER_DAY, MOMENT_LIMIT_CONSTRAINT, MOMENT_MEDIA_RULES, MOMENT_OUTPUT, MOMENT_REFUSALS, MOMENT_STATUSES, MOMENT_UPLOAD_MAX_BYTES, MOMENTS_PER_DAY } from '@sap/shared/moments';
import { TEASER_CAPTION_MAX, TEASER_CHECK_HOURS, TEASER_CORNERS, TEASER_LIMIT_CONSTRAINT, TEASER_LIVE_HOURS, TEASER_MEDIA_RULES, TEASER_MUSIC_IDS, TEASER_OPENS_CONSTRAINT, TEASER_OPENS_PER_DAY, TEASER_OUTPUT, TEASER_PHOTO_OUTPUT, TEASER_PHOTO_PIECE, TEASER_PHOTO_RULES, TEASER_REFUSALS, TEASER_SOURCES, TEASER_STICKERS, TEASER_SUGGEST, TEASER_SWEEP_AFTER_HOURS, TEASER_UPLOAD_MAX_BYTES, TEASERS_PER_DAY } from '@sap/shared/teasers';
import { PROFILE_BIO_LINES_MAX, PROFILE_BIO_MAX, PROFILE_NAME_MAX, PROFILE_TEXTS_PER_DAY, PROFILE_TEXT_FLAGS } from '@sap/shared';
import { isPermanentError } from './rows';
import { ADVICE_MIN_PLAYERS } from '../create/reactions';
import { HIDE_MY_GAME_RPC, SHOW_MY_GAME_RPC } from '../create/gameActions';
import { REVIEW_REASONS } from '@sap/shared';
import { REMIX_LINE_MAX, REMIX_LOOKS, VOICE_SLOTS } from '@sap/shared/remix';

/**
 * The migrations (supabase/migrations/*.sql) spell out the closed lists of @sap/shared in their
 * checks. A list that grows in TypeScript without a migration would make the server refuse the new
 * value (the client then drops those rows: supabase/rows.ts), so the lists must match.
 */
const DIR = join(__dirname, '..', '..', '..', '..', 'supabase', 'migrations');
const files = readdirSync(DIR).filter((name) => name.endsWith('.sql')).sort();
const sql = files.map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
/**
 * Prepared for the owner's decision (2026-12-28), neither decided nor applied: it re-makes claim_best with another wild jump
 * check. The claim in force is still the one before it, so the best score's tests read the migrations without this file.
 */
const FIRST_BESTS = '20261228010000_first_bests.sql';
const decided = files.filter((name) => name !== FIRST_BESTS).map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');

/**
 * The size limits each migration was written with, before 20261215010000_picture_quality.sql raised them (the owner,
 * 2026-12-15: "the best quality even if that will impact storage"). The earlier tests read the earlier files as they
 * are; the picture quality test checks that the raise lands on @sap/shared's numbers of today.
 */
const BEFORE_QUALITY = {
  previewGame: 12_582_912, previewVideo: 2_621_440, momentVideo: 1_572_864, teaserVideo: 2_097_152, poster: 153_600, photo: 307_200,
  clip: 6_291_456, momentUpload: 10_551_296, teaserUpload: 12_648_448,
  // The numbers between the picture quality of 2026-12-15 and the 30 seconds of 2026-12-27.
  teaserMs: 15_000, clip2: 8_912_896, momentUpload2: 13_172_736, teaserUpload2: 15_269_888, teaserVideo2: 5_242_880,
} as const;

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
    expect(functions.filter((name) => !name.startsWith('private.'))).toEqual(['public.feed_next', 'public.clear_check_reports', 'public.push_history', 'public.push_challenges', 'public.delete_my_data', 'public.ranking_status', 'public.metrics_status', 'public.submit_game', 'public.my_games', 'public.withdraw_game', 'public.record_photo_check', 'public.my_game_stats', 'public.my_games_stats', 'public.open_submission', 'public.close_submission', 'public.my_submissions', 'public.review_submissions', 'public.review_submission', 'public.creator_page', 'public.creator_games', 'public.game_counts', 'public.check_handle', 'public.set_creator_identity', 'public.score_rank', 'public.comment_visible', 'public.open_comment', 'public.close_comment', 'public.delete_comment', 'public.report_comment', 'public.comment_counts', 'public.open_publish', 'public.close_publish', 'public.set_creator_clip', 'public.open_brick_publish', 'public.close_brick_publish', 'public.shelf_bricks', 'public.report_brick', 'public.my_game_remixes', 'public.records_for', 'public.open_record_claim', 'public.close_record_claim', 'public.my_creator_activity', 'public.take_ai_tokens', 'public.settle_ai_tokens', 'public.ai_tokens_left', 'public.open_review', 'public.close_review', 'public.my_reviews', 'public.claim_review', 'public.finish_review', 'public.claim_best', 'public.report_best', 'public.game_stats', 'public.my_games_reactions', 'public.comment_parent_visible', 'public.like_comment', 'public.unlike_comment', 'public.pin_comment', 'public.unpin_comment', 'public.comment_thread', 'public.player_trophies', 'public.set_profile_photo', 'public.clear_profile_photo', 'public.photo_in_use', 'public.open_profile_text', 'public.close_profile_text', 'public.my_profile', 'public.home_feed', 'public.rising_creators', 'public.player_of_week', 'public.search_players', 'public.open_preview', 'public.close_preview', 'public.my_preview', 'public.claim_preview', 'public.finish_preview', 'public.open_moment', 'public.close_moment', 'public.delete_moment', 'public.claim_moment', 'public.finish_moment', 'public.like_moment', 'public.unlike_moment', 'public.share_moment', 'public.player_moments', 'public.my_moment_status', 'public.home_shelves', 'public.open_teaser', 'public.close_teaser', 'public.delete_teaser', 'public.claim_teaser', 'public.finish_teaser', 'public.expired_teasers', 'public.swept_teasers', 'public.home_teasers', 'public.my_teaser_status', 'public.refuse_teaser_caption', 'public.hide_my_game', 'public.show_my_game', 'public.delete_my_game', 'public.game_remixes', 'public.remix_counts', 'public.stories_of', 'public.set_my_game_cover', 'public.my_game_looks']);
    // v2.0 step 30: the creator's activity, for signed-in users only.
    expect(sql).toContain('revoke all on function public.my_creator_activity(integer) from public, anon;');
    expect(sql).toContain('grant execute on function public.my_creator_activity(integer) to authenticated;');
    expect(sql).toContain('revoke all on function public.clear_check_reports() from public, anon;');
    expect(sql).toContain('grant execute on function public.clear_check_reports() to authenticated;');
    // Step 24: the account functions, for signed-in users only; step 26: the scoring job's status; step 27: the rollup's; step 37: the picture recorder (secret-gated).
    for (const fn of ['public.push_history(jsonb)', 'public.push_challenges(jsonb)', 'public.delete_my_data()', 'public.ranking_status()', 'public.metrics_status()', 'public.submit_game(jsonb)', 'public.my_games()', 'public.withdraw_game(text)', 'public.record_photo_check(text, text, text, text, text[], text)', 'public.my_game_stats(text)', 'public.my_games_stats()', 'public.open_submission(text, jsonb)', 'public.close_submission(text, bigint, boolean)', 'public.my_submissions()', 'public.my_games_reactions()', 'public.hide_my_game(text)', 'public.show_my_game(text)', 'public.delete_my_game(text)']) {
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
    // (2026-12-09: the Instagram-style profile re-makes it with four columns at the end: still the one view.)
    expect([...new Set([...sql.matchAll(/create (?:or replace )?view (public\.[a-z_]+)/g)].map((m) => m[1]))]).toEqual(['public.creators']);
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
    // The same signature and grants as 20261208030000_reviews.sql's. The finish_review in force is
    // 20261214010000_game_updates.sql's since (tested with that file below), which keeps the readiness.
    const last = sql.slice(sql.lastIndexOf('create or replace function public.finish_review('));
    expect(ready).toContain('create or replace function public.finish_review(p_secret text, p_id uuid, p_verdict text, p_reasons jsonb default null, p_game jsonb default null)');
    expect(ready).toContain('revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;');
    expect(ready).toContain('grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;');
    expect(last).toContain('if not private.review_job_secret_ok(p_secret) then');
    expect(last).toContain("private.review_game_issue(case when jsonb_typeof(p_game) = 'object' then p_game - 'readiness' else p_game end)");
    expect(last).toContain("private.review_readiness(p_game -> 'readiness')");
    // open_review is not this migration's.
    expect(ready).not.toContain('function public.open_review');
  });

  it('game descriptions (2026-12-09, NOT APPLIED): games.description for players to read, its shape the rule’s; the listing’s check takes it; finish_review (the last one) stores it and keeps the readiness', () => {
    const desc = readFileSync(join(DIR, '20261210040000_game_descriptions.sql'), 'utf8');
    expect(desc).toContain('alter table public.games add column if not exists description text;');
    expect(desc).toContain('grant select (description) on table public.games to anon, authenticated;');
    expect(desc).toContain(`char_length(description) between 1 and ${DESCRIPTION_MAX}`);
    expect(desc).toContain(`char_length(description) - char_length(replace(description, E'\\n', '')) <= ${DESCRIPTION_LINES_MAX - 1}`);
    // The listing's check: this file's takes the description; the one in force since Remix (2026-12-16) keeps every line
    // of it but the list of fields, which gains remix (tested with that file below).
    const own = desc.slice(desc.lastIndexOf('create or replace function private.review_game_issue('));
    const issue = sql.slice(sql.lastIndexOf('create or replace function private.review_game_issue('));
    expect(own).toContain("array['title', 'moods', 'length', 'category', 'handleMode', 'description']");
    expect(own).toContain(`char_length(v_description) not between 1 and ${DESCRIPTION_MAX}`);
    for (const line of own.slice(0, own.indexOf('\n$$;')).split('\n').filter((l) => !l.includes("array['title', 'moods'"))) expect(issue.slice(0, issue.indexOf('\n$$;')), line).toContain(line);
    expect(desc).toContain('revoke all on function private.review_game_issue(jsonb) from public, anon, authenticated;');
    // This file's finish_review stores the description; the one in force since 2026-12-16 is Remix's
    // (20261216020000_remix.sql, game updates' with a remix's credit; both tested with their files below), with the same
    // signature and grants, the description and the readiness stored as here.
    const last = sql.slice(sql.lastIndexOf('create or replace function public.finish_review('));
    expect(readFileSync(join(DIR, '20261222010000_game_looks.sql'), 'utf8')).toContain(last.slice(0, last.indexOf('\n$$;')));
    expect(desc.slice(desc.lastIndexOf('create or replace function public.finish_review('))).toContain("case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end");
    expect(desc).toContain('revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;');
    expect(desc).toContain('grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;');
    expect(last).toContain('if not private.review_job_secret_ok(p_secret) then');
    expect(last).toContain("private.review_game_issue(case when jsonb_typeof(p_game) = 'object' then p_game - 'readiness' else p_game end)");
    expect(last).toContain("private.review_readiness(p_game -> 'readiness')");
    expect(last).toContain("case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end");
    expect(desc).toContain('NOT APPLIED');
    expect(desc).not.toContain('function public.open_review');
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
    // Step 23's own limit was 20; the one in force (weekly crowns, 2026-12-10: 60) is @sap/shared's.
    expect(/create or replace function private\.record_claims_per_day\(\)[\s\S]*?select (\d+)/.exec(file)?.[1]).toBe('20');
    expect([...sql.matchAll(/create or replace function private\.record_claims_per_day\(\)[\s\S]*?select (\d+)/g)].at(-1)?.[1]).toBe(String(RECORD_CLAIMS_PER_DAY));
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
    // 20 a day here; 60 since weekly crowns (2026-12-10: a run that beats the player's own best of the week is a claim too).
    expect(RECORD_CLAIMS_PER_DAY).toBe(60);
    // Its gate: the old one minus its engine-only conditions (the one in force since 2026-12-09 drops the plays floor too:
    // the next test).
    const gate = body(file, 'create or replace function private.record_gate(');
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

  it('comments like Instagram (2026-12-09, NOT APPLIED): replies one level deep, likes on a comment, the creator’s pin, the thread for adults only, delete_my_data takes likes and pins', () => {
    const file = readFileSync(join(DIR, '20261210020000_comments_social.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210020000_comments_social.sql')).toBeGreaterThan(files.indexOf('20261210010000_records_counts.sql'));
    // Replies: a parent on the same game, one level deep (the trigger), readable only while the comment they answer is.
    expect(file).toContain('add column if not exists parent_id bigint references public.comments (id) on delete cascade;');
    expect(file).toContain('grant select (parent_id) on table public.comments to anon, authenticated;');
    expect(file).toContain("using (status = 'visible' and public.comment_visible(game_id) and (parent_id is null or public.comment_parent_visible(parent_id)))");
    // Every new function for signed-in callers only (the thread, likes and pins check the adult account inside).
    for (const fn of ['public.comment_parent_visible(bigint)', 'public.like_comment(bigint)', 'public.unlike_comment(bigint)', 'public.pin_comment(bigint)', 'public.unpin_comment(bigint)', 'public.comment_thread(text)', 'public.open_comment(text, text, text, bigint)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    // The old three-argument open_comment goes; a call without p_parent reaches the new one (its default).
    expect(file.indexOf('drop function if exists public.open_comment(text, text, text);')).toBeLessThan(file.indexOf('create or replace function public.open_comment('));
    const open = body(file, 'create or replace function public.open_comment(');
    expect(open).toContain('p_parent bigint default null');
    expect(open).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(open).toMatch(/errcode = 'check_violation', constraint = 'comments_daily_limit'/);
    // Likes and pins: no client reads them; one like per player per comment, the daily cap the app knows; one pin per game.
    for (const table of ['public.comment_likes', 'public.comment_pins']) {
      expect(file).toContain(`alter table ${table} enable row level security;`);
      expect(file).toContain(`revoke all on table ${table} from public, anon, authenticated;`);
    }
    expect(file).toContain('primary key (comment_id, user_id)');
    expect(file).toMatch(new RegExp(`when 'comment_likes_per_day' then ${COMMENT_LIKES_PER_DAY} `));
    expect(body(file, 'create or replace function public.like_comment(')).toContain("constraint = 'comment_likes_daily_limit'");
    expect(file).toMatch(/game_id text primary key references public\.games \(id\) on delete cascade/);
    for (const fn of ['like_comment', 'unlike_comment', 'pin_comment', 'unpin_comment']) {
      expect(body(file, `create or replace function public.${fn}(`), fn).toContain('private.comment_account(v_user, v_anonymous)');
    }
    // The thread: adults only, comments on, at most 50 comments.
    const thread = body(file, 'create or replace function public.comment_thread(');
    expect(thread).toContain('returns table (id bigint, parent bigint, handle text, avatar text, body text, created_at timestamptz, likes bigint, liked boolean, by_creator boolean, creator_avatar text, pinned boolean)');
    expect(thread).toContain('private.comment_account(');
    expect(thread).toContain('limit 50');
    // Delete my data: the caller's likes and pins too, and every earlier deletion (the one in force, weekly crowns' since
    // 2026-12-10, keeps every line of this file's).
    const del = body(sql, 'create or replace function public.delete_my_data()');
    for (const line of body(file, 'create or replace function public.delete_my_data()').match(/(?:delete from|update) [^;]*where[^;]*;/g) ?? []) expect(del, line).toContain(line);
    for (const line of ['delete from public.comment_likes where user_id = v_user;', 'delete from public.comment_pins where pinned_by = v_user;', 'delete from public.comments where author = v_user;', 'delete from public.reviews where user_id = v_user;', 'delete from public.game_bests where user_id = v_user;']) {
      expect(del, line).toContain(line);
    }
    // Every moderation knob kept as it was (the function is re-made in full).
    const knobs = (text: string) => [...text.matchAll(/when '([a-z_]+)' then (\d+)/g)].map((m) => `${m[1]}=${m[2]}`);
    const before = sql.slice(0, sql.indexOf(file));
    const last = knobs(body(before, 'create or replace function private.moderation_setting('));
    expect(knobs(body(file, 'create or replace function private.moderation_setting('))).toEqual([...last, `comment_likes_per_day=${COMMENT_LIKES_PER_DAY}`]);
  });

  it('the owner’s feedback of 2026-12-09 (NOT APPLIED): the board from the first play, any account’s handle with its avatar, the first claim shown; the rail’s counts from the first event with shares; counts_min stays for the rest; held claims released only by the owner’s file', () => {
    const file = readFileSync(join(DIR, '20261210010000_records_counts.sql'), 'utf8');
    const code = file.replace(/--[^\n]*/g, '');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    // The gate in force: no plays floor; published, not held, never a creator under 16 or of an unknown band.
    const gate = body(sql, 'create or replace function private.record_gate(');
    expect(gate).not.toContain('counts_min');
    expect(gate).toContain("g.status = 'published' and not g.creator_hidden");
    expect(gate).toContain("coalesce(p.age_band, 'teen') <> 'adult'");
    // The holder: any account's handle (not deleted, not held by creator reports), its avatar, and whether a page goes with it
    // (this file's; 20261210050000_profiles_social.sql makes page true for every holder, tested there).
    const holder = body(file, 'create or replace function private.record_holder(');
    expect(holder).toContain("p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'");
    expect(holder).toContain('select p.handle, p.avatar,');
    expect(holder).toContain("exists (select 1 from public.games g where g.submitted_by = p.id and g.status = 'published' and not g.creator_hidden)");
    expect(file).toContain('revoke all on function private.record_holder(uuid) from public, anon, authenticated;');
    expect(body(sql, 'create or replace function private.record_handle(')).toContain('select h.handle from private.record_holder(p_user) h');
    // records_for and game_counts answer more: dropped first, re-made with the same grants.
    for (const fn of ['records_for', 'game_counts']) {
      const drop = `drop function if exists public.${fn}(text[]);`;
      expect(file).toContain(drop);
      expect(file.indexOf(drop)).toBeLessThan(file.indexOf(`create or replace function public.${fn}(`));
      expect(file).toContain(`revoke all on function public.${fn}(text[]) from public;`);
      expect(file).toContain(`grant execute on function public.${fn}(text[]) to anon, authenticated;`);
    }
    expect(file).toContain('returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean)');
    expect(body(sql, 'create or replace function public.records_for(')).toContain('where private.record_gate(g.id) and r.hidden_at is null');
    // The claim: the first one with no other player's best above 0 is shown; every other check as before.
    const claim = body(decided, 'create or replace function public.claim_best(');
    // (Re-made by 20261210030000_weekly_crowns.sql, which keeps every rule below: the next test.)
    expect(claim).toContain('elsif exists (select 1 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best > 0) then');
    expect(claim).toContain("if v_reference is not null and (v_reference <= 0 or p_score > v_reference * private.best_setting('jump_factor')) then");
    for (const kept of [
      "->> 'is_anonymous'",
      "p.kind = 'account' and p.deleted_at is null",
      "e.name = 'play-start' and e.received_at > pg_catalog.now() - v_window",
      "elsif p_seconds < private.best_setting('min_seconds') then",
      'if v_count >= private.record_claims_per_day() then',
      "if not private.record_gate(p_game) or v_hidden is not null then",
      'if v_best is not null then\n    v_reference := v_best;',
      "offset (private.best_setting('jump_rank')::integer - 1) limit 1;",
      'b.user_id <> v_user',
    ]) {
      expect(claim, kept).toContain(kept);
    }
    expect(claim).not.toMatch(/secret/);
    const words = new Set([...claim.matchAll(/'reason', '([a-z-]+)'|v_reason := '([a-z-]+)'/g)].map((m) => m[1] ?? m[2]));
    expect(words).toEqual(new Set(RECORD_REASONS.filter((reason) => reason !== 'held')));
    expect(claim).toContain("'handle', v_handle, 'avatar', v_avatar, 'page', coalesce(v_page, false), 'house', false, 'mine', true");
    expect(file).toContain('revoke all on function public.claim_best(text, double precision, double precision) from public, anon;');
    expect(file).toContain('grant execute on function public.claim_best(text, double precision, double precision) to authenticated;');
    // The counts: no plays floor, shares are shares plus challenges sent, never a creator under 16 or of an unknown band;
    // comment counts stay an adult account's.
    const counts = body(sql, 'create or replace function public.game_counts(');
    const talk = body(sql, 'create or replace function public.comment_counts(');
    for (const fn of [counts, talk]) {
      expect(fn).not.toContain('counts_min');
      expect(fn).toContain('sum(h.shares + h.challenges_sent)');
      expect(fn).toContain("coalesce(p.age_band, 'teen') <> 'adult'");
    }
    expect(counts).toContain('returns table (game text, plays bigint, likes bigint, saves bigint, shares bigint)');
    expect(talk).toContain("where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean)");
    expect(talk).toContain('case when o.open then');
    expect(file).toContain('revoke all on function public.comment_counts(text[]) from public, anon;');
    expect(file).toContain('grant execute on function public.comment_counts(text[]) to authenticated;');
    // counts_min stays 20 for the creator pages, score_rank and the advice: this file never re-makes it.
    expect(code).not.toContain('private.counts_min');
    expect(/create or replace function private\.counts_min\(\)[\s\S]*?select (\d+)/.exec(sql)?.[1]).toBe(String(COUNTS_MIN));
    expect(body(sql, 'create or replace function public.score_rank(')).toContain('if v_players < private.counts_min() then');
    expect(body(sql, 'create or replace function public.creator_page(')).toContain('v_min integer := private.counts_min();');
    // Held claims are not released by the migration: the owner's file lists them first, its release commented out.
    expect(code).not.toMatch(/release_best|update private\.record_claims|insert into public\.game_records \(/);
    const ops = readFileSync(join(DIR, '..', 'ops', 'release-first-claims.sql'), 'utf8');
    const opsCode = ops.replace(/--[^\n]*/g, '');
    expect(opsCode.trim().startsWith('select')).toBe(true);
    expect(opsCode).not.toMatch(/release_best|\b(?:update|delete|insert)\b/i);
    expect(ops).toMatch(/^-- select q\.claim, q\.game, q\.score, private\.release_best\(q\.claim\) as answer$/m);
  });

  it('weekly crowns (2026-12-10, NOT APPLIED): the week from Monday 00:00 UTC; weekly runs under the best score’s checks through claim_best; crown alerts never for a held claim; the trophies by the teen rule; the owner’s tools; delete_my_data', () => {
    const file = readFileSync(join(DIR, '20261210030000_weekly_crowns.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const before = sql.slice(0, sql.indexOf(file));
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    // After it the game descriptions (2026-12-09: finish_review and review_game_issue) and the Instagram-style profile, which
    // re-makes delete_my_data with every line of this one (its own test below); then the Home page (part 4a), which re-makes
    // none of them (its own test below).
    expect(files.filter((name) => name > '20261210030000_weekly_crowns.sql' && name < '20261210060000')).toEqual(['20261210040000_game_descriptions.sql', '20261210050000_profiles_social.sql']);
    // The two new tables: no client reads them; the week is a Monday; one row per player, game and week; one alert per player and game.
    for (const table of ['public.weekly_bests', 'public.crown_alerts']) {
      expect(file).toContain(`alter table ${table} enable row level security;`);
      expect(file).toContain(`revoke all on table ${table} from public, anon, authenticated;`);
    }
    expect(file).toContain('week date not null check (extract(isodow from week) = 1),');
    expect(file).toContain('primary key (game, week, user_id)');
    expect(file).toContain('primary key (user_id, game)');
    expect(body(file, 'create or replace function private.crown_week(')).toContain("pg_catalog.date_trunc('week', p_at at time zone 'UTC')::date");
    for (const fn of ['private.crown_week(timestamptz)', 'private.crown_open(text)', 'private.crown_board(text, date)', 'private.crown_week_json(text, uuid)', 'private.remove_crown(text, text)', 'private.record_claims_per_day()', 'private.release_best(bigint)', 'private.remove_record(text, text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    // The ranking: the higher score, a tie to the first; deleted accounts out. The week as the app reads it: the holder as
    // records_for names them (handle and library avatar), no photo.
    expect(body(file, 'create or replace function private.crown_board(')).toContain('row_number() over (order by w.score desc, w.at, w.claim)');
    const week = body(file, 'create or replace function private.crown_week_json(');
    expect(week).toContain('left join lateral private.record_holder(b.user_id) h on true');
    expect(week).toContain("jsonb_build_object('place', b.place, 'score', b.score, 'handle', h.handle, 'avatar', h.avatar, 'mine', coalesce(b.user_id = p_user, false))");
    expect(week).not.toMatch(/photo/);
    // records_for: the same answer plus week, the same grants, a hidden best still leaves its game out.
    expect(file.indexOf('drop function if exists public.records_for(text[]);')).toBeLessThan(file.indexOf('create or replace function public.records_for('));
    expect(file).toContain('returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean, week jsonb)');
    expect(file).toContain('revoke all on function public.records_for(text[]) from public;');
    expect(file).toContain('grant execute on function public.records_for(text[]) to anon, authenticated;');
    // The one in force since 20261210080000_milestones.sql (part 4b) adds the holder's photo and badge at the end and keeps
    // every other line of this one (tested there).
    const forBody = body(file, 'create or replace function public.records_for(');
    for (const line of forBody.split('\n').filter((l) => l.trim() && !l.startsWith('returns table'))) expect(body(sql, 'create or replace function public.records_for('), line).toContain(line);
    // The claim in force is this file's: every check of records_counts' claim, the week beside the best, the alerts after
    // the jump hold (a held claim returns before any board or alert is written).
    const claim = body(decided, 'create or replace function public.claim_best(');
    const previous = body(before, 'create or replace function public.claim_best(');
    expect(claim).toBe(body(file, 'create or replace function public.claim_best('));
    for (const kept of previous.match(/^ {2}(?:if|elsif) [^\n]*$/gm) ?? []) {
      if (kept.includes('not-better') || kept.includes('v_best is null and p_score <= 0')) continue;
      expect(claim, kept).toContain(kept);
    }
    expect(claim).toContain('elsif not v_takes_best and not v_takes_week then');
    expect(claim).toContain("v_takes_week := p_score > 0 and (v_week_best is null or p_score > v_week_best);");
    expect(claim.indexOf("jsonb_build_object('verdict', 'held')")).toBeLessThan(claim.indexOf('insert into public.weekly_bests'));
    expect(claim.indexOf("jsonb_build_object('verdict', 'held')")).toBeLessThan(claim.indexOf('insert into public.crown_alerts'));
    expect(claim).toContain("return jsonb_build_object('verdict', 'week', 'week', private.crown_week_json(p_game, v_user));");
    expect(claim).toContain("'house', false, 'mine', true),\n      'week', private.crown_week_json(p_game, v_user));");
    const words = new Set([...claim.matchAll(/'reason', '([a-z-]+)'|v_reason := '([a-z-]+)'/g)].map((m) => m[1] ?? m[2]));
    expect(words).toEqual(new Set(RECORD_REASONS.filter((reason) => reason !== 'held')));
    expect(claim).not.toMatch(/secret/);
    expect(file).toContain('revoke all on function public.claim_best(text, double precision, double precision) from public, anon;');
    expect(file).toContain('grant execute on function public.claim_best(text, double precision, double precision) to authenticated;');
    // The daily claims: @sap/shared's number; the week verdict allowed.
    expect(/create or replace function private\.record_claims_per_day\(\)[\s\S]*?select (\d+)/.exec(file)?.[1]).toBe(String(RECORD_CLAIMS_PER_DAY));
    expect(file).toContain("check (verdict in ('record', 'week', 'beaten', 'refused', 'held', 'dropped', 'removed', 'pending', 'error'));");
    // The owner's tools: a release puts a held run on its week's board (no alert); a removed best takes its crown and alerts.
    const release = body(file, 'create or replace function private.release_best(');
    expect(release).toContain('insert into public.weekly_bests as w');
    expect(release).not.toContain('crown_alerts');
    const remove = body(file, 'create or replace function private.remove_record(');
    expect(remove).toContain('delete from public.weekly_bests w where w.claim = v_claim;');
    expect(remove).toContain('delete from public.crown_alerts a where a.claim = v_claim;');
    // The activity: the crown rows never on a closed board or for a removed claim; the earlier rows as they were.
    const activity = body(sql, 'create or replace function public.my_creator_activity(');
    expect(activity).toContain("'kind', 'crown'");
    expect(activity).toContain("join private.record_claims c on c.id = a.claim and c.verdict in ('record', 'week')");
    expect(activity).toContain('where a.user_id = v_user and private.crown_open(g.id)');
    expect(activity).toContain('gr.hidden_at is null');
    // The trophies: any caller; the creator pages' teen rule (no streak unless adult); a visible account only.
    const trophies = body(file, 'create or replace function public.player_trophies(');
    expect(file).toContain('revoke all on function public.player_trophies(text) from public;');
    expect(file).toContain('grant execute on function public.player_trophies(text) to anon, authenticated;');
    expect(trophies).toContain("coalesce(p.age_band, 'teen') = 'adult'");
    expect(trophies).toContain("p.handle = p_handle and p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible'");
    expect(trophies).toContain("'streak', case when v_adult then v_streak end");
    expect(trophies).toContain('from metrics.player_days d');
    // Delete my data: every line of the one before, and the caller's weeks and alerts (got and caused) before its claims.
    const del = body(sql, 'create or replace function public.delete_my_data()');
    for (const line of body(file, 'create or replace function public.delete_my_data()').match(/(?:delete from|update) [^;]*where[^;]*;/g) ?? []) expect(del, line).toContain(line);
    for (const line of body(before, 'create or replace function public.delete_my_data()').match(/(?:delete from|update) [^;]*where[^;]*;/g) ?? []) expect(del, line).toContain(line);
    for (const line of ['delete from public.crown_alerts where user_id = v_user;', 'delete from public.crown_alerts a where a.taker = v_user;', 'delete from public.weekly_bests where user_id = v_user;']) {
      expect(del, line).toContain(line);
      expect(del.indexOf(line)).toBeLessThan(del.indexOf('delete from private.record_claims where user_id = v_user;'));
    }
  });

  it('the Instagram-style profile (2026-12-09, NOT APPLIED): photo, name and bio by the teen rule and their shapes @sap/shared’s; the name and bio through the service secret only; the badge the owner’s; the public fields at the end; delete_my_data', () => {
    const file = readFileSync(join(DIR, '20261210050000_profiles_social.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const before = sql.slice(0, sql.indexOf(file));
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    // After it only the Home page (part 4a, which re-makes none of its functions or its view), the previews (part 5b), the
    // faces and milestones (part 4b: record_holder and delete_my_data again, keeping every line of these; tested there), and
    // the moments (part 6: moderation_setting and delete_my_data again, keeping every line; tested there), and the teasers
    // (Part 2 of home-b-and-teasers: delete_my_data and the reports' pull again, keeping every line; tested there), and Home
    // B's shelves (Part 1: new functions and a new table only), and the teasers' Part 3 (re-makes only teaser functions).
    // The house account (2026-12-11) re-makes the view public.creators with one more condition and no other change
    // (every column, in order: tested with that file below). Game updates (2026-12-14) re-make only the reviews'
    // open_review, my_reviews and finish_review (tested with that file below): nothing of the profile. Picture quality
    // (2026-12-15) changes only size numbers in six media functions and in the media tables' checks (tested below). A
    // creator's hide and delete (2026-12-16) adds its own three functions and re-makes only the owner's restore_game and
    // publish_game (tested with that file below): nothing of the profile. Remix (2026-12-16) re-makes the reviews' reasons,
    // listing check and finish_review and the creator's activity (tested with that file below): nothing of the profile.
    expect(files.filter((name) => name > '20261210050000_profiles_social.sql' && !['20261210060000_home.sql', '20261210070000_previews.sql', '20261210080000_milestones.sql', '20261210090000_moments.sql', '20261210100000_home_shelves.sql', '20261210110000_teasers.sql', '20261210120000_teasers_more.sql', '20261210130000_house_teasers.sql', '20261211010000_stories.sql', '20261211020000_house_account.sql', '20261214010000_game_updates.sql', '20261215010000_picture_quality.sql', '20261216010000_creator_hide_delete.sql', '20261216020000_remix.sql', '20261216030000_stories_of.sql', '20261222010000_game_looks.sql', '20261227010000_thirty_seconds.sql', FIRST_BESTS].includes(name))).toEqual([]);
    // The shapes: @sap/shared's numbers, in the columns and in the calls' check.
    for (const text of [file, body(file, 'create or replace function private.profile_texts_ok(')]) {
      expect(text).toMatch(new RegExp(`char_length\\((?:p_)?(?:display_)?name\\) between 1 and ${PROFILE_NAME_MAX}`));
      expect(text).toMatch(new RegExp(`char_length\\((?:p_)?bio\\) between 1 and ${PROFILE_BIO_MAX}`));
      expect(text).toContain(`<= ${PROFILE_BIO_LINES_MAX - 1}`);
    }
    expect(file).toContain("check (coalesce(age_band, 'teen') = 'adult' or (photo is null and display_name is null))");
    expect(file).toContain("check (photo is null or photo ~ ('^photos/' || id::text || '/[0-9a-f]{64}\\.(webp|png)$'))");
    // No client writes them: the column grants stay the account's three.
    expect(file).not.toMatch(/grant (?:update|insert)[^;]*on table public\.profiles/);
    expect(sql.match(/grant update \([^)]*\) on table public\.profiles to authenticated;/g)?.at(-1)).toBe('grant update (kind, age_band, deleted_at) on table public.profiles to authenticated;');
    // The guard: the teen rule kept, the photo and name cleared below adult, a photo only with its approved check.
    const guard = body(sql, 'create or replace function private.guard_profile(');
    expect(guard).toBe(body(file, 'create or replace function private.guard_profile('));
    expect(guard).toContain("if old.age_band = 'teen' and new.age_band is distinct from 'teen' and current_user in ('anon', 'authenticated') then");
    expect(guard).toContain("if coalesce(new.age_band, 'teen') <> 'adult' then\n    new.photo := null;\n    new.display_name := null;");
    expect(guard).toContain("c.key = new.photo and c.verdict = 'approved'");
    // The photo: an adult account's own approved screening.
    const photo = body(file, 'create or replace function public.set_profile_photo(');
    expect(photo).toContain("p.kind = 'account' and p.deleted_at is null and p.age_band = 'adult'");
    expect(photo).toContain("c.user_id = v_user and c.key = p_key and c.verdict = 'approved'");
    // The name and bio: the secret's two calls only, the flags the comments' (no names check: a name is a person's), the limit @sap/shared's.
    for (const fn of ['open_profile_text', 'close_profile_text']) expect(body(file, `create or replace function public.${fn}(`), fn).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(listAfter(/flags text\[\] not null default '\{\}' check \(flags <@ array\[(?='word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain'\])/)).toEqual([...PROFILE_TEXT_FLAGS]);
    expect(body(file, 'create or replace function public.close_profile_text(')).toContain(`array[${PROFILE_TEXT_FLAGS.map((f) => `'${f}'`).join(', ')}]::text[]`);
    expect(body(file, 'create or replace function public.open_profile_text(')).toContain("if nullif(p_name, '') is not null and coalesce(v_band, 'teen') <> 'adult' then");
    const knobs = (text: string) => [...text.matchAll(/when '([a-z_]+)' then (\d+)/g)].map((m) => `${m[1]}=${m[2]}`);
    expect(knobs(body(file, 'create or replace function private.moderation_setting('))).toEqual([...knobs(body(before, 'create or replace function private.moderation_setting(')), `profile_texts_per_day=${PROFILE_TEXTS_PER_DAY}`]);
    // A removed or replaced photo: the key it replaced (was), and whether a picture is still in use before the function deletes it.
    expect(photo).toContain("return jsonb_build_object('photo', p_key, 'was', v_was);");
    expect(body(file, 'create or replace function public.clear_profile_photo(')).toContain("return jsonb_build_object('photo', null, 'was', v_was);");
    const inUse = body(file, 'create or replace function public.photo_in_use(');
    expect(inUse).toContain(String.raw`p_key !~ ('^photos/' || v_user::text || '/[0-9a-f]{64}\.(webp|png)$')`);
    expect(inUse).toContain('exists (select 1 from public.profiles p where p.id = v_user and p.photo = p_key)');
    expect(inUse).toContain("where g.submitted_by = v_user and a.value = p_key");
    for (const fn of ['public.photo_in_use(text)', 'public.set_profile_photo(text)', 'public.clear_profile_photo()', 'public.open_profile_text(text, text, text)', 'public.close_profile_text(text, bigint, text, text, text, text[], text)', 'public.my_profile()']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    for (const fn of ['private.set_verified(text, boolean)', 'private.profile_texts_ok(text, text)', 'private.guard_profile()', 'private.moderation_setting(text)']) expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    expect(file).toContain('revoke all on table private.profile_text_checks from public, anon, authenticated;');
    // The public fields: the four as before, then the four new ones (photo and name adults only); never a player id.
    const view = /create or replace view public\.creators[\s\S]*?;\n/.exec(file)?.[0] ?? '';
    expect(view).toContain('select h.handle, h.name, h.avatar, true as house, null::text as photo, null::text as display_name, null::text as bio, false as verified');
    expect(view).toContain("case when p.age_band = 'adult' then p.photo end as photo");
    expect(view).toContain("case when p.age_band = 'adult' then p.display_name end as display_name");
    expect(view).not.toMatch(/p\.id\b(?! and g\.status)|p\.id,/);
    // Every player with a handle is listed and has a page (the owner's player-fame decision of 2026-12-09): no game needed.
    expect(view).toContain("where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible';");
    expect(view).not.toContain('public.games');
    // The holder in force since 20261210080000_milestones.sql (part 4b) adds the photo and the badge after these (tested there).
    const holder = body(sql, 'create or replace function private.record_holder(');
    expect(holder).toContain('select p.handle, p.avatar, true');
    expect(holder).toContain("p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'");
    expect(body(sql, 'create or replace function public.my_profile(')).toContain("'page', v_handle is not null and v_status = 'visible',");
    // The creator page in force is this one: every key before, then the profile's (photo and name by the teen rule).
    const page = body(sql, 'create or replace function public.creator_page(');
    expect(page).not.toContain('jsonb_array_length(v_games) = 0');
    expect(page).toContain('elsif not v_counts then\n    v_records := null;');
    expect(page).toBe(body(file, 'create or replace function public.creator_page('));
    for (const key of ['handle', 'name', 'avatar', 'house', 'games', 'plays', 'followers', 'remixes', 'following', 'photo', 'display_name', 'bio', 'verified', 'games_count', 'follower_count', 'following_count', 'records', 'trophies']) expect(page, key).toContain(`'${key}', `);
    expect(page).toContain('v_min integer := private.counts_min();');
    expect(page).toContain("'photo', case when v_counts and not v_house then v_photo end");
    expect(page).toContain('where r.user_id = v_id and r.hidden_at is null and private.record_gate(r.game)');
    // Delete my data: every line of the one before, and the profile's fields and text checks.
    // (The one in force since 20261210080000_milestones.sql keeps every line of this one, and takes the milestones too.)
    const del = body(sql, 'create or replace function public.delete_my_data()');
    for (const line of body(file, 'create or replace function public.delete_my_data()').split('\n').filter((l) => l.trim())) expect(del, line).toContain(line);
    for (const line of body(before, 'create or replace function public.delete_my_data()').match(/(?:delete from|update) [^;]*where[^;]*;/g) ?? []) expect(del, line).toContain(line);
    for (const line of ['update public.profiles set photo = null, display_name = null, bio = null, verified = false where id = v_user;', 'delete from private.profile_text_checks where user_id = v_user;']) expect(del, line).toContain(line);
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('the Instagram-style Home (part 4a, NOT APPLIED): four read-only calls for every caller; the feed’s safety filters; the fair first audience; the numbers in rank_config; the teen rule on every face', () => {
    const file = readFileSync(join(DIR, '20261210060000_home.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210060000_home.sql')).toBeGreaterThan(files.indexOf('20261210050000_profiles_social.sql'));
    // Read-only: nothing written, no table made, delete_my_data untouched (nothing personal is kept).
    expect(file.replace(/--[^\n]*/g, '')).not.toMatch(/\b(?:insert into public|update public|delete from|create table)\b/i);
    expect(file).not.toContain('function public.delete_my_data(');
    // Every caller, anon included (a first visit reads them before its anonymous session is ready, as game_stats).
    for (const fn of ['public.home_feed(text, integer)', 'public.rising_creators()', 'public.player_of_week()', 'public.search_players(text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public;`);
      expect(file).toContain(`grant execute on function ${fn} to anon, authenticated;`);
    }
    expect(file).toContain('revoke all on function private.home_person(text) from public, anon, authenticated;');
    // The feed's safety filters: published, never a held creator's game, never one the caller reported (unless dismissed).
    const feed = body(file, 'create or replace function public.home_feed(');
    expect(feed).toContain("where g.status = 'published'\n      and not g.creator_hidden");
    expect(feed).toContain("where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'");
    expect(feed).toContain('v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 30);');
    // The fair first audience: every home_trial_every-th post, counted over the whole scroll.
    expect(feed).toContain('v_pos % v_every = v_every - 1');
    // The trial is the card's (apps/web/src/feed/trial.ts): 14 days, 150 showings.
    expect(file).toContain("('home_trial_days', 14, ");
    expect(file).toContain("('home_trial_shown', 150, ");
    // The teen rule: a photo and a name for 16 and over only; a teen's counts null.
    const person = body(file, 'create or replace function private.home_person(');
    expect(person).toContain("'photo', case when x.adult then p.photo end, 'name', case when x.adult then p.display_name end");
    expect(person).toContain("coalesce(p.age_band, 'teen') = 'adult' as adult");
    expect(person).toContain("p.deleted_at is null and p.creator_status = 'visible'");
    expect(body(file, 'create or replace function public.rising_creators(')).toContain("'followers', case when r.adult then r.followers end, 'plays', case when r.adult then r.plays end");
    // A name is searched for 16 and over only; the query's wildcards are plain characters.
    const search = body(file, 'create or replace function public.search_players(');
    expect(search).toContain("case when coalesce(p.age_band, 'teen') = 'adult' then lower(p.display_name) end");
    expect(search).toContain(String.raw`replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_')`);
    expect(search).toContain('limit 20');
    // The week of the crowns is the crowns' own, on open boards only.
    expect(body(file, 'create or replace function public.player_of_week(')).toContain('private.crown_week(now())');
    expect(body(file, 'create or replace function public.player_of_week(')).toContain('private.crown_open(w.game)');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('game previews, the server side (part 5b, NOT APPLIED): the two columns for players to read, their shape the worker’s keys; the jobs private; the upload function’s calls behind the service secret with the age band read there and the daily limit @sap/shared’s; the job’s calls behind its secret; a game leaving published drops its preview', () => {
    const file = readFileSync(join(DIR, '20261210070000_previews.sql'), 'utf8');
    const body = (marker: string) => /^[\s\S]*?\n\$\$;/.exec(file.slice(file.lastIndexOf(marker)))?.[0] ?? '';
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210070000_previews.sql')).toBeGreaterThan(files.indexOf('20261210060000_home.sql'));
    expect(file).toContain('grant select (preview_video, preview_poster) on table public.games to anon, authenticated;');
    expect(file).toContain(String.raw`split_part(preview_video, '/', 3) ~ '^preview\.[0-9a-f]{8}\.mp4$'`);
    expect(file).toContain(String.raw`split_part(preview_poster, '/', 3) ~ '^poster\.[0-9a-f]{8}\.webp$'`);
    expect(file).toContain('revoke all on table private.preview_jobs from public, anon, authenticated;');
    // The upload function's calls: a session and the service secret; the band read from the profile, never the client's word.
    for (const fn of ['public.open_preview(text, uuid, jsonb)', 'public.close_preview(text, uuid, boolean)', 'public.my_preview(uuid)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    const open = body('create or replace function public.open_preview(');
    expect(open).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(open).toContain('from public.profiles p where p.id = v_user');
    expect(open).toContain("if v_personal and v_band <> 'adult' then");
    expect(open).toContain(`v_limit constant integer := ${PREVIEW_UPLOADS_PER_DAY};`);
    expect(open).toContain(`v_late constant interval := interval '${PREVIEW_LATE_MINUTES} minutes';`);
    expect(open).toContain(`constraint = '${PREVIEW_LIMIT_CONSTRAINT}'`);
    expect(open).toMatch(/preview limit: at most % previews a day per creator'[\s\S]*?errcode = 'check_violation'/);
    // The pieces' caps and types are the contract's.
    expect(open).toContain(`v_bytes between 1 and ${BEFORE_QUALITY.previewGame}`);
    expect(open).toContain(`v_bytes between 1 and ${PREVIEW_MEDIA_RULES.face.maxBytes}`);
    expect(open).toContain(`v_bytes between 1 and ${PREVIEW_MEDIA_RULES.voice.maxBytes}`);
    expect(open).toContain("'/previews/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed'");
    // The job's calls: the publishable key and the job's secret.
    for (const fn of ['public.claim_preview(text)', 'public.finish_preview(text, uuid, text, text, jsonb)']) {
      expect(file).toContain(`revoke all on function ${fn} from public;`);
      expect(file).toContain(`grant execute on function ${fn} to anon, authenticated;`);
      expect(body(`create or replace function ${fn.slice(0, fn.indexOf('(') + 1)}`)).toContain('if not private.review_job_secret_ok(p_secret) then');
    }
    const reasons = /reason text check \(reason is null or reason in \(([^)]*)\)\)/.exec(file)?.[1] ?? '';
    expect([...reasons.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...PREVIEW_REFUSALS]);
    expect(body('create or replace function public.finish_preview(')).toContain(`v_video_bytes not between 1 and ${BEFORE_QUALITY.previewVideo}`);
    // A game leaving published drops its preview (removed, pulled by a report, held).
    expect(file).toContain("for each row when (old.status = 'published' and new.status is distinct from 'published')");
    for (const fn of ['private.games_preview_hide()', 'private.restore_preview(text)']) expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    // Delete my data: the jobs go with their reviews; delete_my_data is the profile's, untouched.
    expect(file).toContain('review_id uuid not null references public.reviews (id) on delete cascade');
    expect(file).not.toContain('function public.delete_my_data(');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('faces and milestones (part 4b, NOT APPLIED): the holder’s, the week’s and the comment authors’ photo by the adult rule, the badge; the milestones private, written by triggers on event_hourly and follows that never fail the write; the activity’s milestone rows; delete_my_data', () => {
    const file = readFileSync(join(DIR, '20261210080000_milestones.sql'), 'utf8');
    const crowns = readFileSync(join(DIR, '20261210030000_weekly_crowns.sql'), 'utf8');
    const profiles = readFileSync(join(DIR, '20261210050000_profiles_social.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210080000_milestones.sql')).toBeGreaterThan(files.indexOf('20261210070000_previews.sql'));
    // 1. Faces. The holder: a photo only while the band is adult, the badge for everyone; dropped first (its answer grows).
    // The house account (20261211020000_house_account.sql, 2026-12-11) re-makes record_holder and comment_thread with one
    // more condition on their photo lines (tested with that file): the last ones before it are this file's.
    const upToHouse = sql.slice(0, sql.indexOf(readFileSync(join(DIR, '20261211020000_house_account.sql'), 'utf8')));
    const holder = body(upToHouse, 'create or replace function private.record_holder(');
    expect(holder).toBe(body(file, 'create or replace function private.record_holder('));
    expect(holder).toContain('returns table (handle text, avatar text, page boolean, photo text, verified boolean)');
    expect(holder).toContain("case when coalesce(p.age_band, 'teen') = 'adult' then p.photo end, coalesce(p.verified, false)");
    expect(holder).toContain("where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'");
    expect(file.indexOf('drop function if exists private.record_holder(uuid);')).toBeLessThan(file.indexOf('create or replace function private.record_holder('));
    expect(file).toContain('revoke all on function private.record_holder(uuid) from public, anon, authenticated;');
    // records_for: weekly crowns' answer with photo and verified at its end; every other line kept; the same grants.
    const records = body(sql, 'create or replace function public.records_for(');
    expect(records).toBe(body(file, 'create or replace function public.records_for('));
    expect(records).toContain('returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean, week jsonb, photo text, verified boolean)');
    for (const line of lines(body(crowns, 'create or replace function public.records_for(')).filter((l) => !l.startsWith('returns table'))) expect(records, line).toContain(line);
    expect(file.indexOf('drop function if exists public.records_for(text[]);')).toBeLessThan(file.indexOf('create or replace function public.records_for('));
    expect(file).toContain('revoke all on function public.records_for(text[]) from public;');
    expect(file).toContain('grant execute on function public.records_for(text[]) to anon, authenticated;');
    // The week's places: the holder's photo and badge as records_for names them.
    const week = body(sql, 'create or replace function private.crown_week_json(');
    expect(week).toBe(body(file, 'create or replace function private.crown_week_json('));
    expect(week).toContain("'photo', h.photo, 'verified', coalesce(h.verified, false)");
    expect(week).toContain('left join lateral private.record_holder(b.user_id) h on true');
    // The thread: every rule of comments_social's (adults only, comments on, 50 and 50), the authors' photo by the adult
    // rule and badge, the creator's photo beside a creator's like; dropped first; the same grants.
    const thread = body(upToHouse, 'create or replace function public.comment_thread(');
    expect(thread).toBe(body(file, 'create or replace function public.comment_thread('));
    expect(thread).toContain('returns table (id bigint, parent bigint, handle text, avatar text, body text, created_at timestamptz, likes bigint, liked boolean, by_creator boolean, creator_avatar text, pinned boolean, photo text, verified boolean, creator_photo text)');
    expect(thread).toContain("case when coalesce(ap.age_band, 'teen') = 'adult' then ap.photo end as author_photo");
    expect(thread).toContain("case when coalesce(cp.age_band, 'teen') = 'adult' then cp.photo end as photo");
    expect(thread).toContain('left join public.profiles ap on ap.id = c.author and ap.deleted_at is null');
    for (const kept of ['private.comment_account(', 'and private.comments_on(p_game)', 'limit 50', 'where a.n <= 50', "where c.game_id = p_game and c.status = 'visible' and c.body is not null and exists (select 1 from viewer)", 'order by s.pinned desc, s.likes desc, s.created_at desc, s.id desc']) {
      expect(thread, kept).toContain(kept);
    }
    expect(file.indexOf('drop function if exists public.comment_thread(text);')).toBeLessThan(file.indexOf('create or replace function public.comment_thread('));
    expect(file).toContain('revoke all on function public.comment_thread(text) from public, anon;');
    expect(file).toContain('grant execute on function public.comment_thread(text) to authenticated;');
    // 2. The milestones: a private table, RLS on, no client grant; each step once.
    expect(file).toContain('create table if not exists private.creator_milestones (');
    expect(file).toContain('alter table private.creator_milestones enable row level security;');
    expect(file).toContain('revoke all on table private.creator_milestones from public, anon, authenticated;');
    expect(sql).not.toMatch(/grant [^;]*on table private\.creator_milestones/);
    expect(file).toContain("kind text not null check (kind in ('plays', 'followers'))");
    expect(file).toContain('step integer not null check (step in (100, 1000, 10000))');
    expect(file).toContain("create unique index if not exists creator_milestones_once on private.creator_milestones (user_id, kind, step, coalesce(game, ''));");
    expect(body(file, 'create or replace function private.record_milestones(')).toContain('from unnest(array[100, 1000, 10000]) as s(step)');
    // Where they are written: after each statement writing event_hourly (the hourly job; insert and update apart, one
    // event per trigger with transition tables) and after each new follow.
    expect(file).toMatch(/create trigger event_hourly_milestones_insert after insert on public\.event_hourly\n\s+referencing new table as new_rows\n\s+for each statement execute function private\.milestones_from_plays\(\);/);
    expect(file).toMatch(/create trigger event_hourly_milestones_update after update on public\.event_hourly\n\s+referencing new table as new_rows\n\s+for each statement execute function private\.milestones_from_plays\(\);/);
    expect(file).toMatch(/create trigger follows_milestones after insert on public\.follows\n\s+for each row execute function private\.milestones_from_follow\(\);/);
    // They never fail the write: the work inside a handler that only warns.
    for (const fn of ['milestones_from_plays', 'milestones_from_follow']) {
      const trigger = body(file, `create or replace function private.${fn}(`);
      expect(trigger, fn).toContain('exception when others then');
      expect(trigger, fn).toContain(`raise warning '${fn}: % (%)', sqlerrm, sqlstate;`);
      expect(trigger, fn).not.toMatch(/raise exception/);
      expect(trigger, fn).toContain('security definer');
    }
    // Plays as game_counts sums them (a player's published game, not held); followers as creator_page counts them.
    const plays = body(file, 'create or replace function private.milestones_from_plays(');
    expect(plays).toContain('select coalesce(sum(h.plays), 0)::bigint as plays from public.event_hourly h where h.game = g.id');
    expect(plays).toContain('join public.profiles p on p.id = g.submitted_by and p.deleted_at is null');
    expect(plays).toContain("where g.status = 'published' and not g.creator_hidden");
    expect(body(file, 'create or replace function private.milestones_from_follow(')).toContain("join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null");
    // 3. The activity: this file's has every kind and rule of weekly crowns', the faces, the caller's milestones. The one in
    //    force since Remix (2026-12-16) is that file's: this one's but the remix rows (tested with that file below).
    const activity = body(file, 'create or replace function public.my_creator_activity(');
    for (const kind of ["'kind', 'remix'", "'kind', 'record'", "'kind', 'crown'", "'kind', 'milestone'"]) expect(activity, kind).toContain(kind);
    for (const line of lines(body(crowns, 'create or replace function public.my_creator_activity(')).filter((l) => /^\s+(?:where|join|from|left join)\b/.test(l))) {
      expect(activity, line).toContain(line);
    }
    expect(activity).toContain("'by_avatar', h.avatar, 'by_photo', h.photo, 'by_verified', coalesce(h.verified, false)");
    expect(activity).toContain("'kind', 'milestone', 'milestone', m.kind, 'step', m.step, 'game', m.game, 'title', g.title, 'at', m.reached_at");
    expect(activity).toContain("where m.user_id = v_user and (m.game is null or (g.status = 'published' and not g.creator_hidden))");
    expect(file).toContain('revoke all on function public.my_creator_activity(integer) from public, anon;');
    expect(file).toContain('grant execute on function public.my_creator_activity(integer) to authenticated;');
    // 4. Delete my data: this file's keeps every line of profiles_social's and adds the milestones before the games; the one
    //    in force (20261210090000_moments.sql's, part 6) keeps every line of this one.
    const del = body(sql, 'create or replace function public.delete_my_data()');
    for (const line of lines(body(file, 'create or replace function public.delete_my_data()'))) expect(del, line).toContain(line);
    for (const line of lines(body(profiles, 'create or replace function public.delete_my_data()'))) expect(del, line).toContain(line);
    expect(del.indexOf('delete from private.creator_milestones where user_id = v_user;')).toBeGreaterThan(0);
    expect(del.indexOf('delete from private.creator_milestones where user_id = v_user;')).toBeLessThan(del.indexOf('delete from public.games where submitted_by = v_user;'));
    expect(file).toContain('revoke all on function public.delete_my_data() from public, anon;');
    expect(file).toContain('grant execute on function public.delete_my_data() to authenticated;');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('“Share my run” (part 6, NOT APPLIED): the moments, jobs, opens, likes and shares private to the functions; the claim in one place; the upload function’s calls behind the service secret, the account read there, the contract’s numbers; the job’s calls behind its secret; likes, shares, the reads and Home’s moments by one read rule; reports on a moment; delete_my_data', () => {
    const file = readFileSync(join(DIR, '20261210090000_moments.sql'), 'utf8');
    const profiles = readFileSync(join(DIR, '20261210050000_profiles_social.sql'), 'utf8');
    const home = readFileSync(join(DIR, '20261210060000_home.sql'), 'utf8');
    const previews = readFileSync(join(DIR, '20261210070000_previews.sql'), 'utf8');
    const milestones = readFileSync(join(DIR, '20261210080000_milestones.sql'), 'utf8');
    const creators = readFileSync(join(DIR, '20261119040000_creators.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'moments.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(file).toContain('previews, milestones, then this one with supabase/tests/moments.sql');
    expect(files.indexOf('20261210090000_moments.sql')).toBeGreaterThan(files.indexOf('20261210080000_milestones.sql'));
    expect(test).toContain("raise exception 'PASS: all % moment checks held");
    // Every function: an empty search_path, and security definer (moderation_setting stays as it always was: immutable, no table).
    const heads = [...file.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.length).toBeGreaterThanOrEqual(20);
    for (const head of heads) {
      expect(head[0], head[1]).toContain("set search_path = ''");
      if (head[1] !== 'private.moderation_setting') expect(head[0], head[1]).toContain('security definer');
    }
    // 1. The tables: RLS on, no client grant anywhere.
    for (const table of ['public.moments', 'private.moment_jobs', 'private.moment_opens', 'public.moment_likes', 'public.moment_shares']) {
      expect(file).toContain(`create table if not exists ${table} (`);
      expect(file).toContain(`alter table ${table} enable row level security;`);
      expect(file).toContain(`revoke all on table ${table} from public, anon, authenticated;`);
      expect(sql, table).not.toMatch(new RegExp(`grant [^;]*on table ${table.replace('.', '\\.')}\\b`));
    }
    // The contract's lists and numbers in the checks.
    const list = (re: RegExp) => [...(re.exec(file)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(list(/kind text not null check \(kind in \(([^)]*)\)\)/)).toEqual([...MOMENT_KINDS]);
    expect(list(/reason text check \(reason is null or reason in \(([^)]*)\)\)/)).toEqual([...MOMENT_REFUSALS]);
    expect(list(/status text not null default 'uploading' check \(status in \(([^)]*)\)\)/)).toEqual(['uploading', ...MOMENT_STATUSES, 'review']);
    expect(list(/corner text check \(corner is null or corner in \(([^)]*)\)\)/)).toEqual([...MOMENT_CORNERS]);
    expect(file).toContain(`video_bytes integer check (video_bytes is null or video_bytes between 1 and ${BEFORE_QUALITY.momentVideo})`);
    expect(file).toContain(`poster_bytes integer check (poster_bytes is null or poster_bytes between 1 and ${BEFORE_QUALITY.poster})`);
    expect(file).toContain(`duration_ms integer check (duration_ms is null or duration_ms between 1 and ${MOMENT_OUTPUT.maxMs})`);
    expect(file).toContain(`upload_bytes integer not null check (upload_bytes between 1 and ${BEFORE_QUALITY.momentUpload})`);
    expect(file).toContain(String.raw`video ~ ('^moments/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.mp4$')`);
    expect(file).toContain(String.raw`poster ~ ('^moments/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.webp$')`);
    expect(file).toContain("constraint moment_jobs_sealed_while_open check (status in ('uploading', 'queued', 'making', 'waiting') or seal is null)");
    // 3. The claim, in one place: fresh (the contract's minutes), on an open board, strongest first, the words the database's.
    const claim = body(file, 'create or replace function private.moment_claim(');
    expect(claim).toContain(`v_fresh constant interval := interval '${MOMENT_CLAIM_FRESH_MINUTES} minutes';`);
    expect(claim).toContain('not private.crown_open(p_game)');
    expect(claim).toContain('r.score = p_score and r.at >= v_since and r.hidden_at is null');
    expect(claim).toContain('from private.crown_board(p_game, v_week) b');
    expect(claim).toContain("a.crown in ('best', 'both') and a.claim = v_claim");
    expect(claim).toContain('cross join lateral private.record_holder(a.user_id) h');
    for (const words of ["'beat @' || v_beaten || '''s record on ' || v_title", "'set the record on ' || v_title || ': ' || v_score", "'took this week''s crown on ' || v_title", "'made this week''s top 3 on ' || v_title", "'new best on ' || v_title || ': ' || v_score"]) {
      expect(claim, words).toContain(words);
    }
    expect(claim.indexOf("v_kind := 'record'")).toBeLessThan(claim.indexOf("v_kind := 'crown'"));
    expect(claim.indexOf("v_kind := 'top3'")).toBeLessThan(claim.indexOf("v_kind := 'best'"));
    expect(body(file, 'create or replace function private.moment_score_text(')).toContain("to_char(p_score::numeric, 'FM999,999,999,990')");
    // 4. The upload function's calls: a session and the service secret; the account read from the profile; the contract's caps.
    for (const fn of ['public.open_moment(text, jsonb)', 'public.close_moment(text, uuid, boolean)', 'public.delete_moment(text, uuid)', 'public.like_moment(uuid)', 'public.unlike_moment(uuid)', 'public.share_moment(uuid)', 'public.my_moment_status(text, double precision)', 'public.delete_my_data()']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    for (const fn of ['open_moment', 'close_moment', 'delete_moment']) expect(body(file, `create or replace function public.${fn}(`), fn).toContain('if not private.photo_check_secret_ok(p_secret) then');
    const open = body(file, 'create or replace function public.open_moment(');
    expect(open).toContain('from public.profiles p where p.id = v_user;');
    expect(open).toContain("or v_handle is null or v_held is distinct from 'visible' then");
    expect(open).toContain("if v_face and v_band <> 'adult' then");
    for (const hint of ["hint = 'age'", "hint = 'consent'", "hint = 'claim'", "hint = 'posted'"]) expect(open, hint).toContain(hint);
    expect(open).toContain(`v_limit constant integer := ${MOMENTS_PER_DAY};`);
    expect(open).toContain(`v_fresh constant interval := interval '${MOMENT_CLAIM_FRESH_MINUTES} minutes';`);
    expect(open).toContain(`constraint = '${MOMENT_LIMIT_CONSTRAINT}'`);
    expect(open).toMatch(/'moment limit: at most % moments a day per player'[\s\S]*?errcode = 'check_violation'/);
    expect(open).toContain(`v_bytes between 1 and ${BEFORE_QUALITY.clip}`);
    expect(open).toContain(`v_bytes between 1 and ${MOMENT_MEDIA_RULES.face.maxBytes}`);
    expect(open).toContain(`v_total not between 1 and ${BEFORE_QUALITY.momentUpload}`);
    expect(open).toContain(`v_type in (${MOMENT_MEDIA_RULES.clip.types.map((type) => `'${type}'`).join(', ')})`);
    expect(open).toContain(`v_type in (${MOMENT_MEDIA_RULES.face.types.map((type) => `'${type}'`).join(', ')})`);
    expect(open).toContain("'reviews/' || v_user::text || '/moments/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed'");
    // The claim before the lock; one run once, then the day's limit, both under the lock; nothing stored before them.
    expect(open.indexOf('private.moment_claim(v_user')).toBeLessThan(open.indexOf('pg_advisory_xact_lock'));
    expect(open.indexOf('pg_advisory_xact_lock')).toBeLessThan(open.indexOf("hint = 'posted'"));
    expect(open.indexOf("hint = 'posted'")).toBeLessThan(open.indexOf('from private.moment_opens o'));
    expect(open.indexOf('from private.moment_opens o')).toBeLessThan(open.indexOf('insert into public.moments'));
    expect(body(file, 'create or replace function public.delete_moment(')).toContain("return jsonb_build_object('id', v_id, 'user', v_user, 'video', v_video, 'poster', v_poster);");
    // 5. The job's calls: the publishable key and the job's secret; this moment's own keys; part 5b's retry rule.
    for (const fn of ['public.claim_moment(text)', 'public.finish_moment(text, uuid, text, text, jsonb)']) {
      expect(file).toContain(`revoke all on function ${fn} from public;`);
      expect(file).toContain(`grant execute on function ${fn} to anon, authenticated;`);
      expect(body(file, `create or replace function ${fn.slice(0, fn.indexOf('(') + 1)}`)).toContain('if not private.review_job_secret_ok(p_secret) then');
    }
    const finish = body(file, 'create or replace function public.finish_moment(');
    expect(finish).toContain(`v_video_bytes not between 1 and ${BEFORE_QUALITY.momentVideo}`);
    expect(finish).toContain(`v_poster_bytes not between 1 and ${BEFORE_QUALITY.poster}`);
    expect(finish).toContain(`v_ms not between 1 and ${MOMENT_OUTPUT.maxMs}`);
    expect(finish).toContain(String.raw`v_video !~ ('^moments/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.mp4$')`);
    const retry = (text: string) => text.slice(text.indexOf("if v_verdict = 'retry' then"), text.indexOf('if v_next > v_since + v_window then'));
    expect(retry(finish).length).toBeGreaterThan(100);
    expect(retry(finish)).toBe(retry(body(previews, 'create or replace function public.finish_preview(')).replace('private.preview_jobs', 'private.moment_jobs'));
    expect(finish.match(/seal = null/g)?.length).toBeGreaterThanOrEqual(3);
    // 6. Likes and shares: the cap in moderation_setting (every earlier knob kept); the counts null below 16.
    const knobs = (text: string) => [...text.matchAll(/when '([a-z_]+)' then (\d+)/g)].map((m) => `${m[1]}=${m[2]}`);
    expect(knobs(body(sql, 'create or replace function private.moderation_setting('))).toEqual([...knobs(body(profiles, 'create or replace function private.moderation_setting(')), `moment_likes_per_day=${MOMENT_LIKES_PER_DAY}`]);
    const like = body(file, 'create or replace function public.like_moment(');
    expect(like).toContain("private.moderation_setting('moment_likes_per_day')");
    expect(like).toContain("constraint = 'moment_likes_daily_limit'");
    expect(like).toContain("p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen')");
    const counts = body(file, 'create or replace function private.moment_counts(');
    expect(counts).toContain("coalesce(p.age_band, 'teen') = 'adult' as adult");
    expect(counts).toContain("'likes', case when x.adult then");
    expect(counts).toContain("'shares', case when x.adult then");
    // 7. The reads: one row shape, one read rule (Home's moments keep it too); every caller for a profile; the caller's own.
    const row = body(file, 'create or replace function private.moment_row(');
    for (const key of ['id', 'game', 'title', 'kind', 'score', 'caption', 'video', 'poster', 'face', 'liked', 'mine', 'at', 'player']) expect(row, key).toContain(`'${key}', `);
    expect(row).toContain('private.home_person(p.handle)');
    expect(row).toContain('|| private.moment_counts(m.id)');
    expect(row).toContain('private.moment_visible(m.id)');
    const feed = body(sql, 'create or replace function public.home_feed(');
    expect(feed).toBe(body(file, 'create or replace function public.home_feed('));
    const visible = body(file, 'create or replace function private.moment_visible(');
    for (const rule of ["m.status = 'live' and m.removed_at is null", "g.status = 'published' and not g.creator_hidden", "p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null", "(not m.has_face or coalesce(p.age_band, 'teen') = 'adult')"]) {
      expect(visible, rule).toContain(rule);
      expect(feed, rule).toContain(rule);
    }
    expect(file).toContain('revoke all on function public.player_moments(text, integer, timestamptz) from public;');
    expect(file).toContain('grant execute on function public.player_moments(text, integer, timestamptz) to anon, authenticated;');
    expect(body(file, 'create or replace function public.player_moments(')).toContain('limit least(greatest(coalesce(p_limit, 30), 1), 60)');
    expect(body(file, 'create or replace function public.my_moment_status(')).toContain(`'limit', ${MOMENTS_PER_DAY},`);
    // Home: every line of part 4a's (but its end, which the moments extend, and the comment above the deal), the moments
    // dealt where the scroll leaves 2 (the contract's one in five), never two in a row, never one the caller reported.
    const changed = ['v_done := cardinality(v_dealt) >= v_max or (v_mi > cardinality(v_main) and v_ti > cardinality(v_trial));', '-- Deal the page:', '-- from the main order; when one list runs out, the other.'];
    for (const line of lines(body(home, 'create or replace function public.home_feed(')).filter((l) => !changed.some((c) => l.includes(c)))) expect(feed, line).toContain(line);
    expect(file).toContain(`('home_moment_every', ${HOME_MOMENT_EVERY}, `);
    expect(file).toContain("('home_moment_days', 7, ");
    expect(feed).toContain("v_m_every integer := greatest(private.rank_setting('home_moment_every')::integer, 3);");
    expect(feed).toContain('v_pos % v_m_every = 2');
    expect(feed).toContain('and not v_after_moment');
    expect(feed).toContain("'kind', 'game',");
    expect(feed).toContain("'kind', 'moment',");
    expect(feed).toContain("v_dealt := v_dealt || ('m.' || v_moment::text);");
    expect(feed).toContain("where r.moment = m.id and r.reporter = v_user and r.status <> 'dismissed'");
    expect(file).toContain('revoke all on function public.home_feed(text, integer) from public;');
    expect(file).toContain('grant execute on function public.home_feed(text, integer) to anon, authenticated;');
    // 8. Reports on a moment: one target; the players' column grant with it; the pull keeps every line of the creators'.
    expect(file).toContain('alter table public.reports add column if not exists moment uuid references public.moments (id) on delete cascade;');
    expect(file).toContain('alter table public.reports add constraint reports_one_target check (num_nonnulls(game, creator, moment) = 1);');
    expect(file).toContain('grant insert (id, game, creator, moment, reason, note, created_at) on table public.reports to authenticated;');
    // The pull in force (20261210110000_teasers.sql's, Part 2) keeps every line of this one.
    const pull = body(sql, 'create or replace function private.pull_reported_game(');
    for (const line of lines(body(file, 'create or replace function private.pull_reported_game('))) expect(pull, line).toContain(line);
    for (const line of lines(body(creators, 'create or replace function private.pull_reported_game('))) expect(pull, line).toContain(line);
    expect(pull).toContain("where m.id = new.moment and m.status = 'live' and m.removed_at is null");
    expect(pull).toContain("values ('moment:' || new.moment::text, 'pull', 'live', 'review', v_open, new.id, 'first report');");
    for (const fn of ['private.remove_moment(uuid, text)', 'private.restore_moment(uuid)', 'private.moment_claim(uuid, text, double precision)', 'private.moment_row(uuid, uuid)', 'private.moment_visible(uuid)', 'private.moment_counts(uuid)', 'private.moment_score_text(double precision)', 'private.pull_reported_game()', 'private.moderation_setting(text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    expect(file).toContain('revoke all on table private.moment_review_queue from public, anon, authenticated;');
    // 9. Delete my data: this file's keeps every line of the milestones' and adds the moments before the games; the one in
    //    force (20261210110000_teasers.sql's, Part 2) keeps every line of this one.
    const del = body(sql, 'create or replace function public.delete_my_data()');
    for (const line of lines(body(file, 'create or replace function public.delete_my_data()'))) expect(del, line).toContain(line);
    for (const line of lines(body(milestones, 'create or replace function public.delete_my_data()'))) expect(del, line).toContain(line);
    for (const line of ['delete from public.moment_likes where user_id = v_user;', 'delete from public.moment_shares where user_id = v_user;', 'delete from public.moments where user_id = v_user;', 'delete from private.moment_opens where user_id = v_user;']) {
      expect(del, line).toContain(line);
      expect(del.indexOf(line)).toBeLessThan(del.indexOf('delete from public.games where submitted_by = v_user;'));
    }
    expect(del).toContain("'milestones', v_milestones, 'moments', v_moments, 'moment_likes', v_moment_likes");
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('teasers (Part 2 of home-b-and-teasers, NOT APPLIED): the teasers, jobs and opens private to the functions; who may post read in one place; the upload function’s calls behind the service secret with the contract’s lists and numbers; the job’s calls and the sweep behind its secret, 24 hours from passing and 48 from the posting; the circles by one read rule; reports on a teaser; delete_my_data', () => {
    const file = readFileSync(join(DIR, '20261210110000_teasers.sql'), 'utf8');
    const moments = readFileSync(join(DIR, '20261210090000_moments.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'teasers.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    const list = (re: RegExp) => [...(re.exec(file)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210110000_teasers.sql')).toBeGreaterThan(files.indexOf('20261210090000_moments.sql'));
    expect(test).toContain("raise exception 'PASS: all % teaser checks held");
    expect(test).toContain('Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.');
    // Every function: an empty search_path and security definer.
    const heads = [...file.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.length).toBeGreaterThanOrEqual(17);
    for (const head of heads) {
      expect(head[0], head[1]).toContain("set search_path = ''");
      expect(head[0], head[1]).toContain('security definer');
    }
    // 1. The tables: RLS on, no client grant anywhere.
    for (const table of ['public.teasers', 'private.teaser_jobs', 'private.teaser_opens']) {
      expect(file).toContain(`create table if not exists ${table} (`);
      expect(file).toContain(`alter table ${table} enable row level security;`);
      expect(file).toContain(`revoke all on table ${table} from public, anon, authenticated;`);
      expect(sql, table).not.toMatch(new RegExp(`grant [^;]*on table ${table.replace('.', '\\.')}\\b`));
    }
    // The contract's lists and numbers in the checks.
    // (The first four stickers and 3 a day: 20261211010000_stories.sql adds two stickers and makes it 5, tested there.)
    expect(list(/sticker text check \(sticker is null or sticker in \(([^)]*)\)\)/)).toEqual(TEASER_STICKERS.slice(0, 4));
    expect(list(/music text check \(music is null or music in \(([^)]*)\)\)/)).toEqual([...TEASER_MUSIC_IDS]);
    expect(list(/reason text check \(reason is null or reason in \(([^)]*)\)\)/)).toEqual([...TEASER_REFUSALS]);
    expect(list(/corner text check \(corner is null or corner in \(([^)]*)\)\)/)).toEqual([...TEASER_CORNERS]);
    expect(file).toContain(`video_bytes integer check (video_bytes is null or video_bytes between 1 and ${BEFORE_QUALITY.teaserVideo})`);
    expect(file).toContain(`poster_bytes integer check (poster_bytes is null or poster_bytes between 1 and ${BEFORE_QUALITY.poster})`);
    expect(file).toContain(`duration_ms integer check (duration_ms is null or duration_ms between 1 and ${BEFORE_QUALITY.teaserMs})`);
    expect(file).toContain(`upload_bytes integer not null check (upload_bytes between 1 and ${BEFORE_QUALITY.teaserUpload})`);
    expect(file).toContain(`constraint teasers_ends_a_day_after check (ends_at is null or ends_at = live_at + interval '${TEASER_LIVE_HOURS} hours')`);
    expect(file).toContain(String.raw`video ~ ('^teasers/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.mp4$')`);
    expect(file).toContain(String.raw`poster ~ ('^teasers/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.webp$')`);
    expect(file).toContain("constraint teaser_jobs_sealed_while_open check (status in ('uploading', 'queued', 'making', 'waiting') or seal is null)");
    // 2. Who may post, and the read rule, in one place each.
    const can = body(file, 'create or replace function private.teaser_can_post(');
    expect(can).toContain("p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.handle is not null and p.creator_status = 'visible'");
    expect(can).toContain("g.submitted_by = p_user and g.status = 'published' and not g.creator_hidden");
    const visible = body(file, 'create or replace function private.teaser_visible(');
    for (const rule of ["t.status = 'live' and t.removed_at is null and t.swept_at is null", 't.ends_at > pg_catalog.now()', "g.status = 'published' and not g.creator_hidden and g.submitted_by = t.user_id", "p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null", "(not t.has_face or coalesce(p.age_band, 'teen') = 'adult')"]) {
      expect(visible, rule).toContain(rule);
    }
    // 3. The upload function's calls: a session and the service secret; the account read from the profile; the caps.
    for (const fn of ['public.open_teaser(text, jsonb)', 'public.close_teaser(text, uuid, boolean)', 'public.delete_teaser(text, uuid)', 'public.my_teaser_status()', 'public.delete_my_data()']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    for (const fn of ['open_teaser', 'close_teaser', 'delete_teaser']) expect(body(file, `create or replace function public.${fn}(`), fn).toContain('if not private.photo_check_secret_ok(p_secret) then');
    const open = body(file, 'create or replace function public.open_teaser(');
    expect(open).toContain('from public.profiles p where p.id = v_user;');
    expect(open).toContain("or v_handle is null or v_held is distinct from 'visible' then");
    expect(open).toContain("if v_face and v_band <> 'adult' then");
    for (const hint of ["hint = 'age'", "hint = 'consent'"]) expect(open, hint).toContain(hint);
    expect(open).toContain('g.id = v_game and g.submitted_by = v_user and g.status = \'published\' and not g.creator_hidden');
    expect(open).toContain('v_limit constant integer := 3;');
    expect(open).toContain(`constraint = '${TEASER_LIMIT_CONSTRAINT}'`);
    expect(open).toContain(`v_bytes between 1 and ${BEFORE_QUALITY.clip}`);
    expect(open).toContain(`v_total not between 1 and ${BEFORE_QUALITY.teaserUpload}`);
    expect(open).toContain(`(p_upload ->> 'sticker') not in (${TEASER_STICKERS.slice(0, 4).map((s) => `'${s}'`).join(', ')})`);
    expect(open).toContain(`(p_upload ->> 'music') not in (${TEASER_MUSIC_IDS.map((s) => `'${s}'`).join(', ')})`);
    expect(open).toContain("'reviews/' || v_user::text || '/teasers/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed'");
    expect(open.indexOf('pg_advisory_xact_lock')).toBeLessThan(open.indexOf('from private.teaser_opens o'));
    expect(open.indexOf('from private.teaser_opens o')).toBeLessThan(open.indexOf('insert into public.teasers'));
    expect(body(file, 'create or replace function public.delete_teaser(')).toContain("return jsonb_build_object('id', v_id, 'user', v_user, 'video', v_video, 'poster', v_poster);");
    // 4. The job's calls and the sweep: the publishable key and the job's secret; this teaser's own keys; part 5b's retry
    //    steps, but the window from the posting; 24 hours from passing.
    for (const fn of ['public.claim_teaser(text)', 'public.finish_teaser(text, uuid, text, text, jsonb)', 'public.expired_teasers(text, integer)', 'public.swept_teasers(text, uuid[])']) {
      expect(file).toContain(`revoke all on function ${fn} from public;`);
      expect(file).toContain(`grant execute on function ${fn} to anon, authenticated;`);
      expect(body(file, `create or replace function ${fn.slice(0, fn.indexOf('(') + 1)}`)).toContain('if not private.review_job_secret_ok(p_secret) then');
    }
    const claim = body(file, 'create or replace function public.claim_teaser(');
    expect(claim).toContain(`v_window constant interval := interval '${TEASER_CHECK_HOURS} hours';`);
    expect(claim).toContain("update private.teaser_jobs j set ending = 'time'");
    const finish = body(file, 'create or replace function public.finish_teaser(');
    expect(finish).toContain(`v_video_bytes not between 1 and ${BEFORE_QUALITY.teaserVideo}`);
    expect(finish).toContain(`v_ms not between 1 and ${BEFORE_QUALITY.teaserMs}`);
    expect(finish).toContain(String.raw`v_video !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.mp4$')`);
    expect(finish).toContain(`v_live constant interval := interval '${TEASER_LIVE_HOURS} hours';`);
    expect(finish).toContain('live_at = v_at, ends_at = v_at + v_live');
    expect(finish).toContain('if v_next > v_created + v_window then');
    const steps = (text: string) => text.slice(text.indexOf('v_next := case'), text.indexOf('end;', text.indexOf('v_next := case')));
    expect(steps(finish)).toBe(steps(body(moments, 'create or replace function public.finish_moment(')));
    expect(finish.match(/seal = null/g)?.length).toBeGreaterThanOrEqual(3);
    expect(body(file, 'create or replace function public.expired_teasers(')).toContain(`t.ends_at < pg_catalog.now() - interval '${TEASER_SWEEP_AFTER_HOURS} hours'`);
    // 5. The reads: the circles for every caller, by the read rule, never one the caller reported; the caller's own.
    expect(file).toContain('revoke all on function public.home_teasers() from public;');
    expect(file).toContain('grant execute on function public.home_teasers() to anon, authenticated;');
    const home = body(file, 'create or replace function public.home_teasers(');
    expect(home).toContain('private.teaser_visible(t.id)');
    expect(home).toContain("where r.teaser = t.id and r.reporter = (select me.id from me) and r.status <> 'dismissed'");
    expect(home).toContain('jsonb_array_elements(public.rising_creators())');
    expect(home).toContain("'person', private.home_person(s.handle)");
    expect(home).toContain('where c.followed or c.place is not null');
    expect(body(file, 'create or replace function private.teaser_row(')).toContain("'best', case when t.sticker = 'beat-my-score' then private.teaser_best(t.user_id, t.game) end");
    expect(body(file, 'create or replace function public.my_teaser_status(')).toContain("'limit', 3,");
    // 6. Reports on a teaser: one target of four; the players' column grant in force; the pull keeps every line of the
    //    moments' and pulls a live teaser at the first report.
    expect(file).toContain('alter table public.reports add column if not exists teaser uuid references public.teasers (id) on delete cascade;');
    expect(file).toContain('alter table public.reports add constraint reports_one_target check (num_nonnulls(game, creator, moment, teaser) = 1);');
    expect(sql.match(/grant insert \([^)]*\) on table public\.reports to authenticated;/g)?.at(-1)).toBe('grant insert (id, game, creator, moment, teaser, reason, note, created_at) on table public.reports to authenticated;');
    const pull = body(sql, 'create or replace function private.pull_reported_game(');
    expect(pull).toBe(body(file, 'create or replace function private.pull_reported_game('));
    for (const line of lines(body(moments, 'create or replace function private.pull_reported_game('))) expect(pull, line).toContain(line);
    expect(pull).toContain("where t.id = new.teaser and t.status = 'live' and t.removed_at is null");
    expect(pull).toContain("values ('teaser:' || new.teaser::text, 'pull', 'live', 'review', v_open, new.id, 'first report');");
    expect(pull.indexOf('if new.teaser is not null then')).toBeLessThan(pull.indexOf('where r.game = new.game'));
    for (const fn of ['private.teaser_can_post(uuid)', 'private.teaser_visible(uuid)', 'private.teaser_best(uuid, text)', 'private.teaser_row(uuid, uuid)', 'private.pull_reported_game()', 'private.remove_teaser(uuid, text)', 'private.restore_teaser(uuid)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
    expect(file).toContain('revoke all on table private.teaser_review_queue from public, anon, authenticated;');
    // 7. Delete my data in force is this file's: every line of the moments', and the teasers before the games.
    const del = body(sql, 'create or replace function public.delete_my_data()');
    expect(del).toBe(body(file, 'create or replace function public.delete_my_data()'));
    for (const line of lines(body(moments, 'create or replace function public.delete_my_data()'))) expect(del, line).toContain(line);
    for (const line of ['delete from public.teasers where user_id = v_user;', 'delete from private.teaser_opens where user_id = v_user;']) {
      expect(del, line).toContain(line);
      expect(del.indexOf(line)).toBeLessThan(del.indexOf('delete from public.games where submitted_by = v_user;'));
    }
    expect(del).toContain("'moment_likes', v_moment_likes, 'teasers', v_teasers");
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('teasers, Part 3 (20261210120000_teasers_more.sql, NOT APPLIED): suggested creators for new players, 16 and over only; an imported video’s source and sound, its sound only from 16; every earlier line of the re-made functions kept', () => {
    const file = readFileSync(join(DIR, '20261210120000_teasers_more.sql'), 'utf8');
    const live = readFileSync(join(DIR, '20261210110000_teasers.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'teasers_more.sql'), 'utf8');
    const older = readFileSync(join(DIR, '..', 'tests', 'teasers.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261210120000_teasers_more.sql')).toBeGreaterThan(files.indexOf('20261210110000_teasers.sql'));
    expect(test).toContain("raise exception 'PASS: all % checks of suggested and imported teasers held");
    expect(test).toContain('Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.');
    // The earlier test still holds after this file: no suggestion there (rolled back with it).
    expect(older).toContain("update private.rank_config c set value = 0 where c.name = 'teaser_suggest_max';");
    // Every function: an empty search_path and security definer; only the three re-made.
    const heads = [...file.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.map((h) => h[1])).toEqual(['public.open_teaser', 'public.claim_teaser', 'public.home_teasers']);
    for (const head of heads) {
      expect(head[0], head[1]).toContain("set search_path = ''");
      expect(head[0], head[1]).toContain('security definer');
    }
    // 1. The columns and their checks: @sap/shared's sources; a run keeps its sound.
    expect(file).toContain("alter table public.teasers add column if not exists source text not null default 'run';");
    expect(file).toContain('alter table public.teasers add column if not exists clip_sound boolean not null default true;');
    expect([...(/add constraint teasers_source_known check \(source in \(([^)]*)\)\)/.exec(file)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual(TEASER_SOURCES.slice(0, 2));
    expect(file).toContain("add constraint teasers_run_keeps_sound check (source = 'import' or clip_sound);");
    // 2. The numbers: rows of private.rank_config, @sap/shared's first values, never overwritten.
    expect(file).toContain(`('teaser_suggest_until_follows', ${TEASER_SUGGEST.untilFollows}, `);
    expect(file).toContain(`('teaser_suggest_max', ${TEASER_SUGGEST.max}, `);
    expect(file).toContain(`('teaser_suggest_days', ${TEASER_SUGGEST.days}, `);
    expect(file).toContain('on conflict (name) do nothing;');
    // 3. The open this file makes (re-made again by 20261210130000_house_teasers.sql, its ownership line only, checked
    //    there): every line of the live one, the source and sound read and set aside first, an imported video's sound
    //    under 16 refused (age), both written on the row.
    const upToPart3 = files.filter((name) => name <= '20261210120000_teasers_more.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    const open = body(upToPart3, 'create or replace function public.open_teaser(');
    expect(open).toBe(body(file, 'create or replace function public.open_teaser('));
    for (const line of lines(body(live, 'create or replace function public.open_teaser('))) expect(open, line).toContain(line);
    expect(open).toContain("p_upload := p_upload - 'source' - 'sound';");
    expect(open.indexOf("p_upload := p_upload - 'source' - 'sound';")).toBeLessThan(open.indexOf('jsonb_object_keys(p_upload) k where k not in'));
    expect(open).toContain("if v_source = 'run' and not v_sound then");
    expect(open).toContain("if v_source = 'import' and v_sound and v_band <> 'adult' then");
    expect(open).toMatch(/a video''s own sound is for creators 16 and over' using errcode = '42501', hint = 'age';/);
    expect(open).toContain('update public.teasers t set source = v_source, clip_sound = v_sound where t.id = v_id;');
    expect(open.indexOf('insert into public.teasers')).toBeLessThan(open.indexOf('update public.teasers t set source = v_source'));
    expect(file).toContain('revoke all on function public.open_teaser(text, jsonb) from public, anon;');
    expect(file).toContain('grant execute on function public.open_teaser(text, jsonb) to authenticated;');
    // 4. The claim: dropped and re-made (a new answer), every line kept but its returns, which gains the two at its end.
    expect(file.indexOf('drop function if exists public.claim_teaser(text);')).toBeLessThan(file.indexOf('create or replace function public.claim_teaser('));
    const claim = body(sql, 'create or replace function public.claim_teaser(');
    expect(claim).toBe(body(file, 'create or replace function public.claim_teaser('));
    const before = lines(body(live, 'create or replace function public.claim_teaser('));
    const returns = before.find((line) => line.startsWith('returns table ('));
    for (const line of before) {
      if (line === returns) expect(claim).toContain(`${line.slice(0, -1)}, source text, clip_sound boolean)`);
      else expect(claim, line).toContain(line);
    }
    expect(claim).toContain('t.source, t.clip_sound');
    expect(file).toContain('revoke all on function public.claim_teaser(text) from public;');
    expect(file).toContain('grant execute on function public.claim_teaser(text) to anon, authenticated;');
    // 5. The circles: every line of the live read; suggested creators for a new player, 16 and over only, by the numbers.
    // (In force until 20261211010000_stories.sql, which keeps every line of it and adds one rule: tested there.)
    const home = body(file, 'create or replace function public.home_teasers(');
    expect(body(files.filter((name) => name < '20261211010000_stories.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n'), 'create or replace function public.home_teasers(')).toBe(home);
    for (const line of lines(body(live, 'create or replace function public.home_teasers('))) expect(home, line).toContain(line);
    expect(home).toContain("not exists (select 1 from public.profiles p where p.id = (select me.id from me) and p.kind = 'account')");
    expect(home).toContain("< private.rank_setting('teaser_suggest_until_follows') as yes");
    expect(home).toContain("and coalesce(p.age_band, 'teen') = 'adult'");
    expect(home).toContain('and not c.followed and c.place is null');
    expect(home).toContain("make_interval(days => private.rank_setting('teaser_suggest_days')::integer)");
    expect(home).toContain("limit (select greatest(private.rank_setting('teaser_suggest_max')::integer, 0))");
    expect(home).toContain("where g.submitted_by = c.user_id and g.status = 'published' and not g.creator_hidden");
    expect(home).toContain("'suggested', false,");
    expect(home).toContain("'suggested', true,");
    // The suggested ones come from `creators`, which reads `live`: the read rule and the caller's reports, as before.
    expect(home).toMatch(/suggested as \([\s\S]*?from creators c/);
    expect(file).toContain('revoke all on function public.home_teasers() from public;');
    expect(file).toContain('grant execute on function public.home_teasers() to anon, authenticated;');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('house teasers (20261210130000_house_teasers.sql, the owner\u2019s word 2026-12-10): an account on a private list may tease the house games; the five re-made functions change only their ownership line', () => {
    const file = readFileSync(join(DIR, '20261210130000_house_teasers.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'house_teasers.sql'), 'utf8');
    const allow = readFileSync(join(DIR, '..', 'ops', 'allow-house-teasers.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    expect(files.indexOf('20261210130000_house_teasers.sql')).toBe(files.indexOf('20261210120000_teasers_more.sql') + 1);
    expect(test).toContain("raise exception 'PASS: all % checks of house teasers held");
    // The list: server only, nobody on it until a row is added by hand (the ops script, the owner's account).
    expect(file).toContain('create table if not exists private.house_teaser_posters (');
    expect(file).toContain('alter table private.house_teaser_posters enable row level security;');
    expect(file).toContain('revoke all on table private.house_teaser_posters from public, anon, authenticated;');
    expect(file).not.toMatch(/insert into private\.house_teaser_posters/);
    expect(allow).toContain('insert into private.house_teaser_posters (user_id, note)');
    // The one rule: the user's own game, or a house game (no owner, a house creator's handle) for a user on the list.
    const rule = body(file, 'create or replace function private.teaser_may_tease(');
    expect(rule).toContain("set search_path = ''");
    expect(rule).toContain('security definer');
    expect(rule).toContain('p_owner = p_user');
    expect(rule).toContain('exists (select 1 from private.house_creators h where h.handle = p_creator_handle)');
    expect(rule).toContain('exists (select 1 from private.house_teaser_posters a where a.user_id = p_user)');
    expect(file).toContain('revoke all on function private.teaser_may_tease(uuid, uuid, text) from public, anon, authenticated;');
    // The five functions: in force until 20261211010000_stories.sql (which takes the list's gate away again: the next
    // test), and the same as the ones they replace but for the ownership line (and the games' order).
    const before = files.filter((name) => name < '20261210130000_house_teasers.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    const upToHouse = files.filter((name) => name <= '20261210130000_house_teasers.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    for (const fn of ['private.teaser_can_post', 'private.teaser_visible', 'public.finish_teaser', 'public.open_teaser', 'public.my_teaser_status']) {
      const head = `create or replace function ${fn}(`;
      const made = body(file, head);
      expect(body(upToHouse, head), fn).toBe(made);
      expect(made, fn).toContain('private.teaser_may_tease(');
      expect(made, fn).not.toMatch(/g\.submitted_by = (p_user|v_user|t\.user_id|auth\.uid\(\))(?! *,)/);
      const was = lines(body(before, head));
      const now = lines(made);
      expect(now.length, fn).toBe(was.length);
      const changed = now.filter((line, i) => line !== was[i]);
      expect(changed.length, `${fn}: ${changed.join(' | ')}`).toBeLessThanOrEqual(fn === 'public.my_teaser_status' ? 2 : 1);
      for (const line of changed) expect(line, fn).toMatch(/private\.teaser_may_tease\(|coalesce\(g\.submitted_by = auth\.uid\(\), false\) desc/);
    }
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('stories (20261211010000_stories.sql, NOT APPLIED): every account with a handle posts, about any published game or none; a photo and a caption; 5 a day that count and 15 uploads; why a story or a moment was refused; the re-made functions keep every earlier line but the ones the rules change', () => {
    const file = readFileSync(join(DIR, '20261211010000_stories.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'stories.sql'), 'utf8');
    const body = (text: string, marker: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    const quoted = (text: string | undefined) => [...(text ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const before = files.filter((name) => name < '20261211010000_stories.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    expect(file).toContain("NOT APPLIED: it goes up with the owner's go.");
    expect(files.indexOf('20261211010000_stories.sql')).toBe(files.indexOf('20261210130000_house_teasers.sql') + 1);
    expect(test).toContain("raise exception 'PASS: all % checks of stories held");
    expect(test).toContain('Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.');
    // The older tests say which rule changed under them (they pass on top of this file).
    expect(readFileSync(join(DIR, '..', 'tests', 'teasers.sql'), 'utf8')).toContain('STORIES (20261211010000_stories.sql) changed four rules on purpose');
    expect(readFileSync(join(DIR, '..', 'tests', 'house_teasers.sql'), 'utf8')).toContain('REWRITTEN on 2026-12-11 with the stories');
    // Every function: an empty search_path and security definer; exactly these, each one in force.
    const heads = [...file.matchAll(/create or replace function ([a-z_.]+)\([\s\S]*?\nas \$\$/g)];
    expect(heads.map((h) => h[1])).toEqual(['private.teaser_can_post', 'private.teaser_visible', 'private.teaser_row', 'public.open_teaser', 'public.refuse_teaser_caption', 'public.finish_teaser', 'public.my_teaser_status', 'public.home_teasers', 'public.finish_moment', 'public.my_moment_status']);
    for (const head of heads) {
      expect(head[0], head[1]).toContain("set search_path = ''");
      expect(head[0], head[1]).toContain('security definer');
      expect(body(sql, `create or replace function ${head[1]}(`), head[1]).toBe(body(file, `create or replace function ${head[1]}(`));
    }
    // "Re-made from their latest text with only the needed lines changed": how many earlier lines each one no longer has.
    const dropped: Record<string, number> = { 'private.teaser_can_post': 1, 'private.teaser_visible': 2, 'private.teaser_row': 2, 'public.open_teaser': 20, 'public.finish_teaser': 4, 'public.my_teaser_status': 4, 'public.home_teasers': 0, 'public.finish_moment': 2, 'public.my_moment_status': 1 };
    for (const [fn, count] of Object.entries(dropped)) {
      const made = body(file, `create or replace function ${fn}(`);
      const gone = lines(body(before, `create or replace function ${fn}(`)).filter((line) => !made.includes(line));
      expect(gone.length, `${fn}: ${gone.join(' | ')}`).toBe(count);
    }
    // 1. The table: an optional game that outlives its game's row; the contract's stickers, sources and sizes; a photo is
    //    one picture; why it was refused; the opens that count. No client grant on any table.
    expect(file).toContain('alter table public.teasers alter column game drop not null;');
    expect(file).toContain('alter table public.teasers add constraint teasers_game_fkey foreign key (game) references public.games (id) on delete set null;');
    expect(quoted(/add constraint teasers_sticker_known check \(sticker is null or sticker in \(([^)]*)\)\)/.exec(file)?.[1])).toEqual([...TEASER_STICKERS]);
    expect(quoted(/add constraint teasers_source_known check \(source in \(([^)]*)\)\)/.exec(file)?.[1])).toEqual([...TEASER_SOURCES]);
    expect(file).toContain("add constraint teasers_run_keeps_sound check (source <> 'run' or clip_sound);");
    expect(file).toContain(`add constraint teasers_caption_shape check (caption is null or (char_length(caption) between 1 and ${TEASER_CAPTION_MAX} and caption = btrim(caption)));`);
    expect(file).toContain(`poster_bytes between 1 and (case when source = 'photo' then ${BEFORE_QUALITY.photo} else ${BEFORE_QUALITY.poster} end)`);
    expect(file).toContain("add constraint teasers_photo_is_a_picture check (source <> 'photo' or (video is null and video_bytes is null and duration_ms is null and music is null and not has_face and not clip_sound));");
    expect(file).toContain("(swept_at is not null or (poster is not null and (video is not null or source = 'photo')))");
    for (const table of ['public.teasers', 'public.moments']) {
      for (const column of ['refusal_rule text', 'refusal_at_ms integer', 'refusal_score numeric(3,2)']) expect(file).toContain(`alter table ${table} add column if not exists ${column};`);
    }
    expect(file).toContain('alter table private.teaser_opens add column if not exists counted boolean not null default true;');
    expect(file).not.toMatch(/grant [^;]*on table/);
    expect(file).not.toMatch(/create table/);
    // 2. Who may post: no game needed. The read rule: the tagged game published, or no game (never a run without its
    //    game). The house list gates nothing any more.
    const can = body(file, 'create or replace function private.teaser_can_post(');
    expect(can).toContain("p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.handle is not null and p.creator_status = 'visible'");
    expect(can).not.toContain('public.games');
    const visible = body(file, 'create or replace function private.teaser_visible(');
    expect(visible).toContain('left join public.games g on g.id = t.game');
    expect(visible).toContain("and ((t.game is null and t.source <> 'run') or (g.status = 'published' and not g.creator_hidden))");
    for (const fn of ['private.teaser_can_post', 'private.teaser_visible', 'private.teaser_row', 'public.open_teaser', 'public.finish_teaser', 'public.home_teasers']) {
      expect(body(file, `create or replace function ${fn}(`), fn).not.toContain('teaser_may_tease');
    }
    // 3. One story as the viewer reads it: every earlier key, then kind, source, caption (16 and over only), picture.
    const row = body(file, 'create or replace function private.teaser_row(');
    for (const key of ["'id', t.id, 'game', t.game, 'title', g.title, 'sticker', t.sticker,", "'video', t.video, 'poster', t.poster, 'face', t.has_face,", "'at', t.live_at, 'until', t.ends_at,", "'mine', p_viewer is not null and t.user_id = p_viewer,"]) expect(row, key).toContain(key);
    expect(row).toContain("'kind', case when t.source = 'photo' then 'photo' else 'video' end,");
    expect(row).toContain("'caption', case when coalesce(p.age_band, 'teen') = 'adult' then t.caption end,");
    expect(row).toContain("'picture', case when t.source = 'photo' then t.poster end)");
    expect(row).toContain('left join public.games g on g.id = t.game');
    // 4. The open: the same two arguments; the contract's numbers and lists; a photo's one piece; the caption from 16;
    //    the two limits under the same lock, the tries first.
    const open = body(file, 'create or replace function public.open_teaser(');
    expect(open).toContain('create or replace function public.open_teaser(p_secret text, p_upload jsonb)');
    expect(open).toContain(`v_limit constant integer := ${TEASERS_PER_DAY};`);
    expect(open).toContain(`v_tries constant integer := ${TEASER_OPENS_PER_DAY};`);
    expect(open).toContain(`constraint = '${TEASER_LIMIT_CONSTRAINT}'`);
    expect(open).toContain(`constraint = '${TEASER_OPENS_CONSTRAINT}', hint = 'tries';`);
    expect(open.indexOf('pg_advisory_xact_lock')).toBeLessThan(open.indexOf('from private.teaser_opens o'));
    expect(open.indexOf('if v_tried >= v_tries then')).toBeLessThan(open.indexOf('if v_count >= v_limit then'));
    expect(open.indexOf('if v_count >= v_limit then')).toBeLessThan(open.indexOf('insert into public.teasers'));
    expect(open).toContain('select count(*), count(*) filter (where o.counted) into v_tried, v_count');
    expect(open).toContain(`(p_upload ->> 'source') not in (${TEASER_SOURCES.map((s) => `'${s}'`).join(', ')})`);
    expect(open).toContain(`(p_upload ->> 'sticker') not in (${TEASER_STICKERS.map((s) => `'${s}'`).join(', ')})`);
    expect(open).toContain("if v_sticker = 'beat-my-score' and v_game is null then");
    expect(open).toContain("if v_game is null and v_source = 'run' then");
    expect(open).toContain(`(v_source = 'photo' and v_name = '${TEASER_PHOTO_PIECE}' and v_type in (${TEASER_PHOTO_RULES.types.map((s) => `'${s}'`).join(', ')}) and v_bytes between 1 and ${TEASER_PHOTO_RULES.maxBytes})`);
    expect(open).toContain(`(v_source <> 'photo' and v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and ${BEFORE_QUALITY.clip})`);
    expect(open).toContain("if v_source = 'photo' and v_sound then");
    expect(open).toContain("if v_source = 'photo' and v_music is not null then");
    expect(open).toContain(`char_length(v_caption) not between 1 and ${TEASER_CAPTION_MAX} or v_caption <> btrim(v_caption)`);
    expect(open).toContain("if v_caption is not null and v_band <> 'adult' then");
    expect(open).toMatch(/a caption is for accounts 16 and over' using errcode = '42501', hint = 'age';/);
    expect(open).toContain("p_upload := p_upload - 'source' - 'sound' - 'caption';");
    expect(open).toContain("if v_game is not null and not exists (select 1 from public.games g where g.id = v_game and g.status = 'published' and not g.creator_hidden) then");
    expect(open).toContain('update public.teasers t set source = v_source, clip_sound = v_sound, caption = v_caption where t.id = v_id;');
    // The earlier doors stand: the service's secret, the account from the profile, the face and the imported sound from 16.
    for (const line of ['if not private.photo_check_secret_ok(p_secret) then', "or v_handle is null or v_held is distinct from 'visible' then", "if v_face and v_band <> 'adult' then", "if v_source = 'import' and v_sound and v_band <> 'adult' then", "if v_source = 'run' and not v_sound then"]) expect(open, line).toContain(line);
    expect(file).toContain('revoke all on function public.open_teaser(text, jsonb) from public, anon;');
    expect(file).toContain('grant execute on function public.open_teaser(text, jsonb) to authenticated;');
    // A caption the word check refused: the upload function's call, the caller's own open story only; it stops counting.
    const refuse = body(file, 'create or replace function public.refuse_teaser_caption(');
    expect(refuse).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(refuse).toContain("where t.id = p_id and t.user_id = v_user and t.status = 'uploading' and t.caption is not null");
    expect(refuse).toContain('update private.teaser_opens o set counted = false where o.teaser = v_id and o.counted;');
    expect(file).toContain('revoke all on function public.refuse_teaser_caption(text, uuid) from public, anon;');
    expect(file).toContain('grant execute on function public.refuse_teaser_caption(text, uuid) to authenticated;');
    // 5. The two finishes: dropped and re-made with p_detail last (five arguments still call them); the job's secret; a
    //    photo's one picture; the refusal kept on the row; a refused or errored story stops counting.
    for (const [fn, table] of [['finish_teaser', 'teasers t'], ['finish_moment', 'moments m']] as const) {
      expect(file.indexOf(`drop function if exists public.${fn}(text, uuid, text, text, jsonb);`), fn).toBeGreaterThan(-1);
      expect(file.indexOf(`drop function if exists public.${fn}(text, uuid, text, text, jsonb);`), fn).toBeLessThan(file.indexOf(`create or replace function public.${fn}(`));
      const made = body(file, `create or replace function public.${fn}(`);
      expect(made, fn).toContain(`create or replace function public.${fn}(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null, p_detail jsonb default null)`);
      expect(made, fn).toContain('if not private.review_job_secret_ok(p_secret) then');
      expect(made, fn).toContain("(p_detail ->> 'rule') ~ '^[a-z][a-z, -]{0,59}$'");
      expect(made, fn).toContain(`update public.${table} set status = v_verdict, reason = v_reason, refusal_rule = v_rule, refusal_at_ms = v_rule_at, refusal_score = v_rule_score where ${table.slice(-1)}.id = p_id;`);
      expect(file).toContain(`revoke all on function public.${fn}(text, uuid, text, text, jsonb, jsonb) from public;`);
      expect(file).toContain(`grant execute on function public.${fn}(text, uuid, text, text, jsonb, jsonb) to anon, authenticated;`);
    }
    const finish = body(file, 'create or replace function public.finish_teaser(');
    expect(finish).toContain("if v_verdict = 'live' and v_source = 'photo' then");
    expect(finish).toContain(`v_poster_bytes not between 1 and ${BEFORE_QUALITY.photo}`);
    expect(finish).toContain(`v_poster_bytes not between 1 and ${BEFORE_QUALITY.poster}`);
    expect(finish.match(/update private\.teaser_opens o set counted = false where o\.teaser = p_id and o\.counted;/g)?.length).toBe(2);
    expect(finish).toContain("elsif (v_game is null and v_source = 'run')");
    // 6. The reads: the caller's status with the contract's two limits and the refusal; the circles keep every line and
    //    suggest only creators with games; the moments' status says the refusal too.
    const status = body(file, 'create or replace function public.my_teaser_status(');
    expect(status).toContain(`'limit', ${TEASERS_PER_DAY},`);
    expect(status).toContain(`'opens_limit', ${TEASER_OPENS_PER_DAY},`);
    expect(status).toContain("o.user_id = auth.uid() and o.counted and o.at > now() - interval '1 day'");
    expect(status).toContain("'kind', r.kind, 'caption', r.caption, 'rule', r.rule, 'at_ms', r.at_ms, 'score', r.score)");
    expect(status).toContain('left join public.games g on g.id = t.game');
    expect(file).toContain('revoke all on function public.my_teaser_status() from public, anon;');
    expect(file).toContain('grant execute on function public.my_teaser_status() to authenticated;');
    const home = body(file, 'create or replace function public.home_teasers(');
    for (const line of lines(body(before, 'create or replace function public.home_teasers('))) expect(home, line).toContain(line);
    expect(home).toContain("and (exists (select 1 from public.games o where o.submitted_by = c.user_id and o.status = 'published' and not o.creator_hidden)");
    expect(home).toContain('or exists (select 1 from private.house_teaser_posters a where a.user_id = c.user_id))');
    expect(file).toContain('revoke all on function public.home_teasers() from public;');
    expect(file).toContain('grant execute on function public.home_teasers() to anon, authenticated;');
    const moment = body(file, 'create or replace function public.my_moment_status(');
    expect(moment).toContain(`'limit', ${MOMENTS_PER_DAY},`);
    expect(moment).toContain("'rule', r.rule, 'at_ms', r.at_ms, 'score', r.score)");
    expect(file).toContain('revoke all on function public.my_moment_status(text, double precision) from public, anon;');
    expect(file).toContain('grant execute on function public.my_moment_status(text, double precision) to authenticated;');
    // 7. The private helpers and the owner's queue stay out of every client's reach.
    for (const fn of ['private.teaser_can_post(uuid)', 'private.teaser_visible(uuid)', 'private.teaser_row(uuid, uuid)']) expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    expect(file).toMatch(/create or replace view private\.teaser_review_queue as[\s\S]*?q\.notes,[\s\S]*?t\.caption,\n  t\.source\nfrom public\.teasers t/);
    expect(file).toContain('revoke all on table private.teaser_review_queue from public, anon, authenticated;');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it('the house account (20261211020000_house_account.sql, NOT APPLIED): an account the owner chose takes the house’s handle, by hand; one row for the handle in the public view and the search; never Rising nor the Player of the week; the four re-made texts add one condition only', () => {
    const file = readFileSync(join(DIR, '20261211020000_house_account.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'house_account.sql'), 'utf8');
    const give = readFileSync(join(DIR, '..', 'ops', 'give-house-handle.sql'), 'utf8');
    const before = sql.slice(0, sql.indexOf(file));
    const FN = /^[\s\S]*?\n\$\$;/;
    const body = (text: string, marker: string, end = FN) => end.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').filter((line) => line.trim()).map((line) => line.replace(/;$/, ''));
    const CONDITION = 'not exists (select 1 from private.house_creators hc where hc.handle = p.handle)';
    expect(files.indexOf('20261211020000_house_account.sql')).toBe(files.indexOf('20261211010000_stories.sql') + 1);
    expect(file).toContain('NOT APPLIED');
    expect(test).toContain("raise exception 'PASS: all % checks of the house account held");
    // Each re-made text is the latest one before it plus ONE condition and its comment line: nothing else moved (the
    // view keeps every column in order, so `create or replace view` holds; the functions keep their signatures and grants).
    for (const [marker, end] of [
      ['create or replace view public.creators ', /^[\s\S]*?;\n/],
      ['create or replace function public.search_players(', FN],
      ['create or replace function public.rising_creators(', FN],
      ['create or replace function public.player_of_week(', FN],
    ] as const) {
      const mine = lines(body(file, marker, end));
      const was = lines(body(before, marker, end));
      expect(was.length, marker).toBeGreaterThan(5);
      expect(mine.filter((line) => line.includes(CONDITION)), marker).toHaveLength(1);
      expect(mine.filter((line) => !line.includes(CONDITION) && !line.includes('(20261211020000_house_account.sql)')), marker).toEqual(was);
    }
    // No photo of the account under the house's name: the holder of a best score or a crown, a comment's author, the game's
    // maker. The three changed lines gain one condition each (`and not exists (... house_creators ...)`), nothing else.
    const HOUSE_PHOTO = / and not exists \(select 1 from private\.house_creators hc where hc\.handle = (p\.handle|g\.creator_handle|c\.author_handle)\)/;
    for (const [marker, changed] of [['create or replace function private.record_holder(', 1], ['create or replace function public.comment_thread(', 2]] as const) {
      const mine = lines(body(file, marker)).filter((line) => !line.includes('(20261211020000_house_account.sql)'));
      const was = lines(body(before, marker));
      expect(mine.filter((line) => HOUSE_PHOTO.test(line)), marker).toHaveLength(changed);
      expect(mine.filter((line) => HOUSE_PHOTO.test(line)).every((line) => /then (p|cp|ap)\.photo end/.test(line)), marker).toBe(true);
      expect(mine.map((line) => line.replace(HOUSE_PHOTO, '')), marker).toEqual(was);
    }
    // A handle the account already holds is not judged again (so the house account can change its avatar): ONE line of
    // set_creator_identity changes; taking a handle still goes through handle_issue.
    const identity = lines(body(file, 'create or replace function public.set_creator_identity(')).filter((line) => !line.includes('(20261211020000_house_account.sql)'));
    const KEPT = '  v_issue := case when p_handle is not null and p_handle = v_old then null else private.handle_issue(p_handle) end';
    expect(identity.filter((line) => line === KEPT)).toHaveLength(1);
    expect(identity.map((line) => (line === KEPT ? '  v_issue := private.handle_issue(p_handle)' : line))).toEqual(lines(body(before, 'create or replace function public.set_creator_identity(')));
    expect(file).not.toMatch(/^(grant|revoke) [^\n]*(public\.creators|search_players|rising_creators|player_of_week|record_holder|comment_thread|set_creator_identity)/m);
    // The owner's tool: server only, a house handle only, a visible account of 16 and over only, one account at a time. It
    // never goes through handle_issue: the word stays reserved for everybody else.
    const tool = body(file, 'create or replace function private.give_house_handle(');
    expect(tool).toContain('security definer');
    expect(tool).toContain("set search_path = ''");
    expect(tool).toContain('if p_user is null or p_handle is null or not exists (select 1 from private.house_creators h where h.handle = p_handle) then');
    expect(tool).toContain("if not found or v_kind <> 'account' or v_deleted is not null or v_status is distinct from 'visible' or v_band is distinct from 'adult' then");
    expect(tool).toContain('if exists (select 1 from public.profiles p where p.handle = p_handle and p.id <> p_user) then');
    expect(tool).not.toContain('handle_issue');
    // As set_creator_identity when a handle changes: its own games' credit and the follows of the old handle; then nobody
    // follows themself, and the account is on the house posters' list.
    expect(tool).toContain('update public.games g set creator_handle = p_handle, creator = p_handle, updated_at = pg_catalog.now() where g.submitted_by = p_user;');
    expect(tool).toContain('where f.creator = v_old and not exists (select 1 from public.follows f2 where f2.user_id = f.user_id and f2.creator = p_handle);');
    expect(tool).toContain('delete from public.follows f where f.user_id = p_user and f.creator = p_handle;');
    expect(tool).toContain("insert into private.house_teaser_posters (user_id, note) values (p_user, 'the house account')");
    expect(file).toContain('revoke all on function private.give_house_handle(uuid, text) from public, anon, authenticated;');
    expect(file).not.toMatch(/grant execute on function private\.give_house_handle/);
    // The migration gives the handle to nobody: the ops script does, for the owner's account, with the owner's word.
    expect(file).not.toMatch(/select private\.give_house_handle\(/);
    expect(give).toContain("select private.give_house_handle((select p.id from public.profiles p where p.handle = 'swipy' and p.kind = 'account' and p.deleted_at is null));");
    expect(give).toContain('RUN on 2026-12-14');
    expect(body(sql, 'create or replace function private.handle_issue(')).toContain("'swipeandplay', 'swipe_and_play'");
  });

  it('game updates (20261214010000_game_updates.sql, NOT APPLIED): a review may name the game it replaces; open_review takes only the caller’s own Studio game in the feed and says why not; finish_review (the last one) updates that game’s row, keeps the rest and names the stale builds; my_reviews says what a review replaces; the three re-made texts change only their own lines', () => {
    const file = readFileSync(join(DIR, '20261214010000_game_updates.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'game_updates.sql'), 'utf8');
    const before = sql.slice(0, sql.indexOf(file));
    const FN = /^[\s\S]*?\n\$\$;/;
    const body = (text: string, marker: string) => FN.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').map((line) => line.trim());
    /** The lines of the function as it was before this file that this file's text does not have. */
    const gone = (marker: string) => { const now = new Set(lines(body(file, marker))); return lines(body(before, marker)).filter((line) => !now.has(line)); };
    expect(file).toContain('NOT APPLIED');
    // The last word on open_review and my_reviews (and on no other): picture quality and a creator's hide and delete, after
    // it, touch none of them. Remix (2026-12-16) re-makes finish_review, keeping every line of this one's but the new
    // game's insert (tested with that file below).
    expect(files.filter((name) => name > '20261214010000_game_updates.sql')).toEqual(['20261215010000_picture_quality.sql', '20261216010000_creator_hide_delete.sql', '20261216020000_remix.sql', '20261216030000_stories_of.sql', '20261222010000_game_looks.sql', '20261227010000_thirty_seconds.sql', FIRST_BESTS]);
    expect(readFileSync(join(DIR, '20261215010000_picture_quality.sql'), 'utf8')).not.toMatch(/open_review|my_reviews|finish_review/);
    const later = files.filter((name) => name > '20261214010000_game_updates.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    for (const fn of ['public.open_review', 'public.my_reviews']) expect(later).not.toContain(`create or replace function ${fn}(`);
    expect(later.split('create or replace function public.finish_review(').length, 'remix.sql, then game_looks.sql').toBe(3);
    expect(readFileSync(join(DIR, '20261216020000_remix.sql'), 'utf8')).toContain('create or replace function public.finish_review(');
    expect([...file.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['public.open_review', 'public.my_reviews', 'public.finish_review']);
    expect(file).not.toMatch(/^create (table|or replace view|trigger|policy)/m);

    // 1. The column: a Studio game's id (@sap/shared STUDIO_GAME_ID_PATTERN) or nothing; a published review's game is its
    // own or the one it replaced (a null comparison must not let a row through).
    expect(file).toContain('alter table public.reviews add column if not exists replaces text;');
    expect(file).toContain(`add constraint reviews_replaces_shape check (replaces is null or replaces ~ '${STUDIO_GAME_ID_PATTERN.source}');`);
    expect(file).toMatch(/add constraint reviews_game_of_review check \(\n {2}game is null\n {2}or game = 'u-' \|\| left\(replace\(id::text, '-', ''\), 12\)\n {2}or coalesce\(game = replaces, false\)\n\);/);
    expect(before).toContain("constraint reviews_game_of_review check (game is null or game = 'u-' || left(replace(id::text, '-', ''), 12))");

    // 2. open_review: the service secret, the account rules and the daily limit as before; `replaces` checked before
    // anything is stored; an update is refused out loud, never turned into a second game.
    const open = body(file, 'create or replace function public.open_review(');
    expect(gone('create or replace function public.open_review(')).toEqual([
      "if p_build is null or jsonb_typeof(p_build) <> 'object' or exists (select 1 from jsonb_object_keys(p_build) k where k not in ('sha256', 'bytes')) then",
      "raise exception 'open_review: the build is {sha256, bytes}' using errcode = '22023';",
      'select r.id, r.key, r.status into v_id, v_key, v_status from public.reviews r where r.user_id = v_user and r.sha256 = v_sha for update;',
      "update public.reviews r set status = 'uploading', reasons = '[]'::jsonb, claims = 0, claimed_at = null, finished_at = null",
      'insert into public.reviews (user_id, key, sha256, bytes)',
      "values (v_user, 'reviews/' || v_user::text || '/' || v_sha || '.zip', v_sha, v_bytes::integer)",
    ]);
    expect(open).toContain("k where k not in ('sha256', 'bytes', 'replaces')");
    expect(open).toContain(`v_replaces !~ '${STUDIO_GAME_ID_PATTERN.source}'`);
    expect(open).toContain("where g.id = v_replaces and g.source = 'submitted' and g.submitted_by = v_user;");
    expect(open).toContain("using errcode = 'P0002', hint = 'gone';");
    expect(open).toContain("if v_live_status <> 'published' then");
    expect(open).toContain("using errcode = '55000', hint = 'held';");
    expect(open).toContain("using errcode = '55000', hint = 'older';");
    // The game is read before the lock and the count: a refused update stores nothing and counts nothing; an accepted
    // one is counted like any build.
    expect(open.indexOf("hint = 'held'")).toBeLessThan(open.indexOf('pg_advisory_xact_lock'));
    expect(open.indexOf('pg_advisory_xact_lock')).toBeLessThan(open.indexOf('if v_count >= v_limit then'));
    expect(open.indexOf('if v_count >= v_limit then')).toBeLessThan(open.indexOf('insert into public.reviews (user_id, key, sha256, bytes, replaces)'));
    expect(open).toContain("constraint = 'reviews_daily_limit'");
    expect(open).toContain('if not private.photo_check_secret_ok(p_secret) then');
    expect(file).toContain('revoke all on function public.open_review(text, jsonb) from public, anon;');
    expect(file).toContain('grant execute on function public.open_review(text, jsonb) to authenticated;');

    // 3. my_reviews: the caller's own rows, with what each replaces; dropped first (its answer changed), granted as before.
    expect(gone('create or replace function public.my_reviews(')).toEqual([
      'returns table (id uuid, title text, status text, reasons jsonb, game text, created_at timestamptz)',
      'select r.id, r.title, r.status, r.reasons, r.game, r.created_at',
    ]);
    expect(file.indexOf('drop function if exists public.my_reviews();')).toBeGreaterThan(0);
    expect(file.indexOf('drop function if exists public.my_reviews();')).toBeLessThan(file.indexOf('create or replace function public.my_reviews()'));
    expect(body(file, 'create or replace function public.my_reviews(')).toContain("where r.user_id = (select auth.uid()) and r.status <> 'uploading'");
    expect(file).toContain('revoke all on function public.my_reviews() from public, anon;');
    expect(file).toContain('grant execute on function public.my_reviews() to authenticated;');

    // 4. finish_review: the job's secret alone; an update changes the listing and the build's address of the SAME row,
    // and nothing that carries the game's likes, comments, plays or best scores (they hang on its id).
    const finish = body(file, 'create or replace function public.finish_review(');
    expect(gone('create or replace function public.finish_review(')).toEqual([
      'select r.user_id, r.status into v_user, v_status from public.reviews r where r.id = p_id for update;',
      "v_game := 'u-' || left(replace(p_id::text, '-', ''), 12);   -- @sap/shared studioGameId",
      "select jsonb_build_object('id', r.id, 'status', r.status, 'game', r.game, 'title', r.title, 'reasons', r.reasons)",
    ]);
    expect(finish).toContain('if not private.review_job_secret_ok(p_secret) then');
    expect(finish).toContain("v_build := 'u-' || left(replace(p_id::text, '-', ''), 12);");
    expect(finish).toContain("where g.id = v_replaces and g.source = 'submitted' and g.submitted_by = v_user\n        for update;");
    const update = /update public\.games g\n\s+set ([\s\S]*?)\n\s+where g\.id = v_game;/.exec(finish)?.[1] ?? '';
    expect(update.split(',\n').map((part) => part.trim().split(' = ')[0])).toEqual(['title', 'category', 'moods', 'length', 'handle_mode', 'readiness', 'description', 'build_url', 'updated_at']);
    expect(update).toContain("build_url = '/u/' || v_build || '/'");
    // Held or taken down since the upload: refused with calm words, never a second game.
    expect(finish).toContain("if v_live_status is not null and v_live_status <> 'published' then");
    expect(finish).toContain('[{"reason":"build","text":"The game this would update is not in the feed right now, so it was not updated."}]');
    // Gone: a new game, as before, in the insert's own words.
    expect(finish).toContain("'/u/' || v_game || '/', null,");
    // The stale builds: only ones a newer build replaced more than an hour ago; never this review's.
    expect(finish).toContain("and n.finished_at > r.finished_at and n.finished_at < v_at - interval '1 hour'");
    expect(finish).toContain("where r.user_id = v_user and r.status = 'published' and r.game = v_game and r.id <> p_id");
    expect(finish).toContain("'reasons', r.reasons, 'updated', v_updated, 'stale', v_stale)");
    expect(file).toContain('revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;');
    expect(file).toContain('grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;');

    // The SQL test: one block that always ends with an error (PASS or FAIL), so nothing it made is kept.
    expect(test.match(/^do \$test\$/gm)).toHaveLength(1);
    expect(test.trimEnd().endsWith('$test$;')).toBe(true);
    expect(test).toContain("raise exception 'PASS: all % game update checks held");
    expect(test).not.toMatch(/\bif case when\b/);
    expect(test).not.toMatch(/claim_review\(/);
    expect(test).not.toMatch(/^\s*commit\b/im);
  });

  it('a creator hides or deletes one of their games (20261216010000_creator_hide_delete.sql, NOT APPLIED): its own status private; hide_my_game, show_my_game and delete_my_game for signed-in callers and their own Studio games only; moderation never shows a private game; hide and show again keep the preview', () => {
    const file = readFileSync(join(DIR, '20261216010000_creator_hide_delete.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'creator_hide_delete.sql'), 'utf8');
    const before = sql.slice(0, sql.indexOf(file));
    const FN = /^[\s\S]*?\n\$\$;/;
    const body = (text: string, marker: string) => FN.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').map((line) => line.trim());
    /** The lines of the function as it was before this file that this file's text does not have. */
    const gone = (marker: string) => { const now = new Set(lines(body(file, marker))); return lines(body(before, marker)).filter((line) => !now.has(line)); };
    expect(file).toContain('NOT APPLIED');
    expect([...file.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['public.hide_my_game', 'public.show_my_game', 'public.delete_my_game', 'private.restore_game', 'private.publish_game']);
    // The last word on the two it re-makes, and on the games' status list.
    const later = files.filter((name) => name > '20261216010000_creator_hide_delete.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    for (const fn of ['public.hide_my_game', 'public.show_my_game', 'public.delete_my_game', 'private.restore_game', 'private.publish_game']) expect(later).not.toContain(`create or replace function ${fn}(`);
    expect(later).not.toContain('games_status_check');

    // 1. The status: the three before and private, its own (never moderation's 'hidden').
    expect(file).toContain("alter table public.games add constraint games_status_check check (status in ('published', 'hidden', 'review', 'private'));");
    expect(before).toContain("status text not null default 'review' check (status in ('published', 'hidden', 'review')),");
    expect(file).toContain("check (action in ('pull', 'restore', 'remove', 'publish', 'withdraw', 'hide', 'show', 'delete'))");

    // 2. The three calls: signed-in callers (42501 without a session), their own Studio games only (P0002 for any other).
    for (const name of ['hide_my_game', 'show_my_game', 'delete_my_game']) {
      const fn = body(file, `create or replace function public.${name}(`);
      expect(fn).toContain('security definer');
      expect(fn).toContain("set search_path = ''");
      expect(fn).toContain('v_user uuid := auth.uid();');
      expect(fn).toMatch(/if v_user is null then\n\s+raise exception '[a-z_]+ needs a signed-in user' using errcode = '42501';/);
      expect(fn).toContain("where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user\n  for update;");
      expect(fn).toContain("using errcode = 'P0002';");
      expect(fn).toContain("'creator');");
      expect(file).toContain(`revoke all on function public.${name}(text) from public, anon;`);
      expect(file).toContain(`grant execute on function public.${name}(text) to authenticated;`);
    }
    // Hide only from the feed, show again only from the creator's own hide: neither undoes a report's hold or a take-down.
    const hide = body(file, 'create or replace function public.hide_my_game(');
    expect(hide).toContain("if v_status <> 'published' then");
    expect(hide).toContain("using errcode = '55000', hint = 'held';");
    expect(hide).toContain("update public.games g set status = 'private', updated_at = pg_catalog.now()\n  where g.id = p_game and g.status = 'published';");
    const show = body(file, 'create or replace function public.show_my_game(');
    expect(show).toContain("if v_status <> 'private' then");
    expect(show).toContain("using errcode = '55000', hint = 'held';");
    expect(show).toContain("where g.id = p_game and g.status = 'private';");
    // Reports that came while it was hidden: back to review, by the pull's own count and threshold.
    const pull = body(sql, 'create or replace function private.pull_reported_game(');
    expect(pull).toContain("select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open");
    expect(show).toContain("select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open");
    expect(show).toContain("if v_open >= private.pull_threshold(p_game) then\n    v_to := 'review';");
    // The pull itself never takes a private game (it reads published only).
    expect(pull).toContain("where g.id = new.game and g.status = 'published' and v_open >= private.pull_threshold(new.game);");
    // Delete: as supabase/ops/remove-game.sql, the rows that name the game as text, its reviews, then the row.
    const del = body(file, 'create or replace function public.delete_my_game(');
    const ops = readFileSync(join(DIR, '..', 'ops', 'remove-game.sql'), 'utf8');
    for (const table of ['likes', 'saves', 'play_history']) {
      expect(ops).toContain(`delete from public.${table} where game =`);
      expect(del).toContain(`delete from public.${table} x where x.game = p_game;`);
    }
    for (const table of ['game_bests', 'challenges']) expect(del).toContain(`delete from public.${table} x where x.game = p_game;`);
    expect(del).toContain("and ((r.status = 'published' and r.game = p_game) or (r.status in ('uploading', 'queued') and r.replaces = p_game))");
    expect(del).toContain("delete from public.games g where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user;");
    expect(del.indexOf('select coalesce(jsonb_agg(k.key order by k.key)')).toBeLessThan(del.indexOf('delete from public.likes'));
    expect(del).toContain("return jsonb_build_object('game', p_game, 'deleted', true, 'builds', v_builds, 'media', v_moments || v_zips);");
    // Every other table that names a game holds it by a foreign key that cascades or, for a story, sets null.
    const references = [...sql.matchAll(/references public\.games \(id\)( on delete (?:cascade|set null))?/g)];
    expect(references.length).toBeGreaterThanOrEqual(10);
    for (const ref of references) expect(ref[1], ref[0]).toBeTruthy();

    // 3. The owner's restore leaves a private game private, and brings one taken down while private back private;
    // publish_game refuses one. Nothing else of the two changes.
    expect(gone('create or replace function private.restore_game(')).toEqual([
      "update public.games g set status = 'published', updated_at = pg_catalog.now() where g.id = p_game;",
      "values (p_game, 'restore', v_from, 'published', v_reports, nullif(btrim(p_note), ''), session_user);",
      "return jsonb_build_object('game', p_game, 'action', 'restore', 'from', v_from, 'to', 'published', 'reports_dismissed', v_reports);",
    ]);
    const restore = body(file, 'create or replace function private.restore_game(');
    expect(restore).toContain("if v_from = 'private' or (v_from = 'hidden' and (");
    expect(restore).toContain("where l.game = p_game and l.action = 'remove'");
    expect(gone('create or replace function private.publish_game(')).toEqual([]);
    expect(body(file, 'create or replace function private.publish_game(')).toContain("if v_from = 'private' then");
    for (const fn of ['private.restore_game(text, text)', 'private.publish_game(text, text)']) expect(file).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);

    // 4. Publish again takes no update for a private game: open_review and finish_review (game updates', unchanged here)
    // refuse any game that is not published.
    expect(body(sql, 'create or replace function public.open_review(')).toContain("if v_live_status <> 'published' then");
    expect(body(sql, 'create or replace function public.finish_review(')).toContain("if v_live_status is not null and v_live_status <> 'published' then");

    // 5. The preview: cleared only when a game leaves the feed or its creator's hide for review or hidden.
    expect(file).toContain("for each row when (old.status in ('published', 'private') and new.status not in ('published', 'private'))\n  execute function private.games_preview_hide();");
    expect(file.indexOf('drop trigger if exists games_preview_hide on public.games;')).toBeLessThan(file.indexOf('create trigger games_preview_hide'));
    expect(file).not.toContain('create or replace function private.games_preview_hide(');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);

    // The app's names are these.
    expect(file).toContain(`function public.${HIDE_MY_GAME_RPC}(p_game text)`);
    expect(file).toContain(`function public.${SHOW_MY_GAME_RPC}(p_game text)`);
    expect(file).toContain('DELETE /api/games/<id> (apps/api/src/gameDelete.ts)');

    // The SQL test: one block that always ends with an error (PASS or FAIL), so nothing it made is kept.
    expect(test.match(/^do \$test\$/gm)).toHaveLength(1);
    expect(test.trimEnd().endsWith('$test$;')).toBe(true);
    expect(test).toContain("raise exception 'PASS: all % creator hide and delete checks held");
    expect(test).not.toMatch(/\bif case when\b/);
    expect(test).not.toMatch(/claim_review\(/);
    expect(test).not.toMatch(/^\s*commit\b/im);
  });

  it('Remix, rethought (20261216020000_remix.sql, NOT APPLIED): a remix credits the original in its own columns, readable by players; the reasons voice and remix; the listing may carry remix, checked as @sap/shared reads it; finish_review keeps every line but the new game’s insert; a like from somebody else brings a remix to the main feed; the face wall and the counts for everyone; the activity’s remix rows from the new columns', () => {
    const file = readFileSync(join(DIR, '20261216020000_remix.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'remix.sql'), 'utf8');
    const before = sql.slice(0, sql.indexOf(file));
    const FN = /^[\s\S]*?\n\$\$;/;
    const body = (text: string, marker: string) => FN.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const lines = (text: string) => text.split('\n').map((line) => line.trim());
    /** The lines of the function as it was before this file that this file's text does not have. */
    const gone = (marker: string) => { const now = new Set(lines(body(file, marker))); return lines(body(before, marker)).filter((line) => !now.has(line)); };
    expect(file).toContain('NOT APPLIED');
    // Written fresh: nothing of the earlier remix is read or re-made.
    expect(file.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n')).not.toMatch(/remix_chain_now|private\.remix_issue|game_remix_counts|my_game_remixes|definition #>>/);
    expect([...file.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['private.review_reasons', 'private.review_remix_issue', 'private.review_game_issue', 'public.finish_review', 'private.remix_liked', 'public.game_remixes', 'public.remix_counts', 'public.my_creator_activity']);
    const later = files.filter((name) => name > '20261216020000_remix.sql').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    // A game's looks (2026-12-22) re-makes the listing's check and finish_review, keeping every line but two (tested with that file below).
    for (const fn of ['private.review_reasons', 'private.review_remix_issue', 'public.my_creator_activity', 'public.game_remixes', 'public.remix_counts']) expect(later).not.toContain(`create or replace function ${fn}(`);
    for (const marker of [...file.matchAll(/^create or replace function ([a-z_.]+\()/gm)].map((m) => `create or replace function ${m[1]}`)) {
      const fn = body(file, marker);
      expect(fn, marker).toContain("set search_path = ''");
    }
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);

    // 1. The columns: a games row's own, readable by players as the rest of a published game's row; deleting a game keeps
    // its remixes (set null).
    expect(file).toContain('alter table public.games add column if not exists remix_of text references public.games (id) on delete set null;');
    expect(file).toContain('alter table public.games add column if not exists remix_root text references public.games (id) on delete set null;');
    expect(file).toContain('alter table public.games add column if not exists remix jsonb;');
    expect(file).toContain('alter table public.games add column if not exists remix_in_feed boolean not null default false;');
    expect(file).toContain('grant select (remix_of, remix_root, remix, remix_in_feed) on table public.games to anon, authenticated;');

    // 2. The reasons: @sap/shared's list, the two new ones last.
    expect(gone('create or replace function private.review_reasons(')).toEqual(["v_known constant text[] := array['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account'];"]);
    const known = /v_known constant text\[\] := array\[([^\]]*)\]/.exec(body(sql, 'create or replace function private.review_reasons('))?.[1] ?? '';
    expect([...known.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...REVIEW_REASONS]);

    // 3. The listing: remix one more field, checked as @sap/shared reads it (the looks but none, the slots, the line).
    expect(gone('create or replace function private.review_game_issue(')).toEqual(["if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode', 'description'])) then"]);
    expect(body(file, 'create or replace function private.review_game_issue(')).toContain("return private.review_remix_issue(p_game -> 'remix');");
    const remixIssue = body(file, 'create or replace function private.review_remix_issue(');
    expect(remixIssue).toContain(`(p_remix ->> 'look') not in (${REMIX_LOOKS.filter((l) => l.id !== 'none').map((l) => `'${l.id}'`).join(', ')})`);
    expect(remixIssue).toContain(`array[${VOICE_SLOTS.map((slot) => `'${slot}'`).join(', ')}]`);
    expect(remixIssue).toContain(`char_length(btrim(p_remix ->> 'line')) not between 1 and ${REMIX_LINE_MAX}`);
    expect(remixIssue).toContain('nothing of the player in it');
    expect(file).toContain('revoke all on function private.review_remix_issue(jsonb) from public, anon, authenticated;');

    // 4. finish_review: game updates' but the new game's insert, which gains the credit; only a remix of a game in the feed;
    // a name ending with the remixer's own handle or none; an update keeps the credit.
    expect(gone('create or replace function public.finish_review(')).toEqual([
      'insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at, readiness, description)',
      "case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end",
    ]);
    const finish = body(file, 'create or replace function public.finish_review(');
    expect(finish).toContain('published_at, created_at, updated_at, readiness, description, remix_of, remix_root, remix)');
    expect(finish).toContain('case when v_remix is null then null when v_of_remix is null then v_of else v_of_root end,');
    expect(finish).toContain("if v_remix is not null and v_of_status is distinct from 'published' then");
    expect(finish).toContain("select case when g.creator_hidden then 'held' else g.status end, g.remix, g.remix_root");
    expect(finish).toContain("substring(v_title from ' with @([a-z0-9_]{3,20})$')) is distinct from v_handle");
    expect(finish).toContain('remix = case when g.remix is not null and v_remix is not null then v_remix else g.remix end,');
    expect(file).toContain('grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;');

    // 5. The main feed: somebody else's like, from a trigger that never runs for the remix's own creator.
    expect(body(file, 'create or replace function private.remix_liked(')).toContain('and g.submitted_by is distinct from new.user_id;');
    expect(file).toContain('create trigger likes_remix_in_feed after insert on public.likes for each row execute function private.remix_liked();');

    // 6. The face wall and the counts: everyone's, by original, never a play count.
    const wall = body(file, 'create or replace function public.game_remixes(');
    expect(wall).toContain('security definer');
    expect(wall).toContain("where r.remix_root = p_game and r.remix is not null and r.status = 'published' and not r.creator_hidden");
    expect(wall).not.toMatch(/'plays'/);
    for (const fn of ['public.game_remixes(text, text, integer, integer)', 'public.remix_counts(text[])']) {
      expect(file).toContain(`revoke all on function ${fn} from public;`);
      expect(file).toContain(`grant execute on function ${fn} to anon, authenticated;`);
    }

    // 7. The activity: milestones' but the remix rows, which read the new columns.
    expect(gone('create or replace function public.my_creator_activity(')).toEqual([
      "'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.updated_at)) as row,",
      'coalesce(r.published_at, r.updated_at) as at',
      "join public.games r on r.definition #>> '{remix,of}' = g.id",
      "and r.status = 'published' and r.source = 'engine' and not r.creator_hidden",
    ]);
    expect(body(sql, 'create or replace function public.my_creator_activity(')).toContain('join public.games r on r.remix_root = g.id and r.remix is not null');
    expect(file).toContain('revoke all on function public.my_creator_activity(integer) from public, anon;');
    expect(file).toContain('grant execute on function public.my_creator_activity(integer) to authenticated;');

    // The SQL test: one block that always ends with an error (PASS or FAIL), so nothing it made is kept.
    expect(test.match(/^do \$test\$/gm)).toHaveLength(1);
    expect(test.trimEnd().endsWith('$test$;')).toBe(true);
    expect(test).toContain("raise exception 'PASS: all % remix checks held");
    expect(test).not.toMatch(/claim_review\(/);
    expect(test).not.toMatch(/^\s*commit\b/im);
  });

  it('a game’s looks (20261222010000_game_looks.sql, NOT APPLIED): its creator’s own screenshot (their own approved picture, 16 and over) and its song (one of ours), readable by players; finish_review and the listing’s check are the last ones with the song added', () => {
    const file = readFileSync(join(DIR, '20261222010000_game_looks.sql'), 'utf8').replace(/\r\n/g, '\n');
    const test = readFileSync(join(DIR, '..', 'tests', 'game_looks.sql'), 'utf8');
    const before = files.filter((name) => name < '20261222010000').map((name) => readFileSync(join(DIR, name), 'utf8').replace(/\r\n/g, '\n')).join('\n');
    const FN = /^[\s\S]*?\n(?:\$\$;|end \$\$;)/;
    const body = (text: string, marker: string) => FN.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const gone = (marker: string) => { const now = new Set(body(file, marker).split('\n').map((line) => line.trim())); return body(before, marker).split('\n').map((line) => line.trim()).filter((line) => !now.has(line)); };
    expect(file).toContain('NOT APPLIED');
    expect([...file.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['private.is_preview_song', 'private.review_game_issue', 'public.finish_review', 'public.set_my_game_cover', 'public.my_game_looks', 'public.photo_in_use', 'private.clear_covers_of_teens', 'private.clear_game_cover']);
    for (const m of file.matchAll(/^create or replace function ([a-z_.]+\()/gm)) expect(body(file, `create or replace function ${m[1]}`), m[1]).toContain("set search_path = ''");
    // The functions made again keep every line of their last version but the ones the song goes into.
    expect(gone('create or replace function private.review_game_issue(')).toEqual(["if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode', 'description', 'remix'])) then"]);
    const lost = gone('create or replace function public.finish_review(');
    expect(lost).toHaveLength(2);
    expect(lost[0]).toMatch(/^insert into public\.games \(/);
    expect(lost[1]).toBe('v_remix');
    expect(gone('create or replace function public.photo_in_use(').filter((line) => line.startsWith('return') || line.startsWith('or '))).toEqual([]);
    // An update keeps the screenshot: finish_review never writes it.
    expect(body(file, 'create or replace function public.finish_review(')).not.toMatch(/\bcover\b/);
    // The songs: @sap/shared's list, in the check and in the column.
    const ids = PREVIEW_MUSIC.map((track) => `'${track.id}'`).join(', ');
    expect(file).toContain(`array[${ids}]`);
    expect(file).toContain(`preview_song in (${ids})`);
    expect(file).toContain('grant select (cover, preview_song) on table public.games to anon, authenticated;');
    // The screenshot: a signed-in account's own game, 16 and over, their own approved picture; the row held while it changes.
    const cover = body(file, 'create or replace function public.set_my_game_cover(');
    for (const line of ["g.source = 'submitted' and g.submitted_by = v_user", 'for update', "p.age_band = 'adult'", "c.user_id = v_user and c.key = p_key and c.verdict = 'approved'"]) expect(cover, line).toContain(line);
    for (const fn of ['public.set_my_game_cover(text, text)', 'public.my_game_looks()', 'public.photo_in_use(text)']) {
      expect(file).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(file).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
    expect(test).toContain("raise exception 'PASS");
  });

  it('stories everywhere (20261216030000_stories_of.sql, NOT APPLIED): stories_of(handles) reads the people asked for by home_teasers()’s own rule (live, visible, never one the caller reported), as its creators, at most 50 sorted handles; callable by anyone; one function, nothing else changed', () => {
    const file = readFileSync(join(DIR, '20261216030000_stories_of.sql'), 'utf8');
    const test = readFileSync(join(DIR, '..', 'tests', 'stories_of.sql'), 'utf8');
    const FN = /^[\s\S]*?\n\$\$;/;
    const body = (text: string, marker: string) => FN.exec(text.slice(text.lastIndexOf(marker)))?.[0] ?? '';
    const code = file.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(file).toContain('NOT APPLIED');
    // One function and its grants: no table, column, trigger or other function is touched.
    expect([...code.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['public.stories_of']);
    expect(code).not.toMatch(/^\s*(alter|drop|create table|create trigger|create index|insert|update|delete)\b/im);
    const fn = body(file, 'create or replace function public.stories_of(');
    expect(fn).toContain('security definer');
    expect(fn).toContain("set search_path = ''");
    expect(fn).toContain('stable');
    expect(file).toContain('revoke all on function public.stories_of(text[]) from public;');
    expect(file).toContain('grant execute on function public.stories_of(text[]) to anon, authenticated;');
    expect(file.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
    // home_teasers()'s live rule, line for line, in its latest version.
    const home = body(sql, 'create or replace function public.home_teasers(');
    for (const line of [
      "where t.status = 'live' and t.removed_at is null and t.swept_at is null and t.ends_at > now()",
      'and private.teaser_visible(t.id)',
      'select 1 from public.reports r',
      "where r.teaser = t.id and r.reporter = (select me.id from me) and r.status <> 'dismissed'",
    ]) {
      expect(home, line).toContain(line);
      expect(fn, line).toContain(line);
    }
    // The handles: trimmed and lower-cased, only a handle's shape, sorted, 50 at most (the app's STORIES_OF_MAX).
    expect(fn).toContain("where a.handle ~ '^[a-z0-9_]{3,20}$'");
    expect(fn).toContain('order by a.handle');
    expect(fn).toContain('limit 50');
    // The answer: home_teasers()'s creators (person, followed, rising, suggested, teasers), each story by teaser_row.
    expect(fn).toContain("'person', private.home_person(pp.handle)");
    expect(fn).toContain("'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id)");
    expect(fn).toContain('where private.home_person(pp.handle) is not null');

    // The SQL test: one block that always ends with an error (PASS or FAIL), so nothing it made is kept.
    expect(test.match(/^do \$test\$/gm)).toHaveLength(1);
    expect(test.trimEnd().endsWith('$test$;')).toBe(true);
    expect(test).toContain("raise exception 'PASS: all % stories_of checks held");
    expect(test).not.toMatch(/^\s*commit\b/im);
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
  it('picture quality (20261215010000_picture_quality.sql, NOT APPLIED): each limit raised to @sap/shared\'s number of today, in the latest version of each function, each change found exactly once; the table checks re-made with them', () => {
    const file = readFileSync(join(DIR, '20261215010000_picture_quality.sql'), 'utf8');
    const unquote = (text: string) => text.replace(/''/g, "'");
    // The migration's own list of changes, in its order: [function, the text as it is, the text it becomes].
    const changes = [...file.matchAll(/\['(public\.[a-z_]+\([^)]*\))',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\]/g)].map((m) => ({ fn: m[1]!, from: unquote(m[2]!), to: unquote(m[3]!) }));
    expect(changes.length).toBe(20);
    const count = (text: string, part: string) => text.split(part).length - 1;
    // What the database does: the latest definition of each function (every migration before this one), each change
    // applied where it is found exactly once and its result is not there yet.
    const earlier = files.filter((name) => name < '20261215010000').map((name) => readFileSync(join(DIR, name), 'utf8')).join('\n');
    const now = new Map<string, string>();
    for (const { fn, from, to } of changes) {
      const name = fn.slice(0, fn.indexOf('('));
      const text = now.get(name) ?? [...earlier.matchAll(new RegExp(`create or replace function ${name.replace('.', '\\.')}\\([\\s\\S]*?\\n\\$\\$;`, 'g'))].at(-1)?.[0] ?? '';
      expect(count(text, from), `${name}: ${from}`).toBe(1);
      expect(count(text, to), `${name}: ${to}`).toBe(0);
      now.set(name, text.replace(from, to));
    }
    const fn = (name: string) => now.get(`public.${name}`) ?? '';
    expect(fn('open_preview')).toContain(`(v_name = 'game' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and ${PREVIEW_MEDIA_RULES.game.maxBytes})`);
    const previewTotal = Number(/v_total not between 1 and (\d+)/.exec(fn('open_preview'))?.[1]);
    expect(previewTotal).toBeGreaterThanOrEqual(PREVIEW_UPLOAD_MAX_BYTES);
    expect(fn('finish_preview')).toContain(`v_video_bytes not between 1 and ${PREVIEW_OUTPUT.maxBytes}`);
    expect(fn('finish_preview')).toContain(`v_poster_bytes not between 1 and ${PREVIEW_OUTPUT.posterMaxBytes}`);
    expect(fn('open_moment')).toContain(`(v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and ${BEFORE_QUALITY.clip2})`);
    expect(fn('open_moment')).toContain(`(v_name = 'face' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and ${MOMENT_MEDIA_RULES.face.maxBytes})`);
    expect(fn('open_moment')).toContain(`v_total not between 1 and ${BEFORE_QUALITY.momentUpload2}`);
    expect(fn('finish_moment')).toContain(`v_video_bytes not between 1 and ${MOMENT_OUTPUT.maxBytes}`);
    expect(fn('finish_moment')).toContain(`v_poster_bytes not between 1 and ${MOMENT_OUTPUT.posterMaxBytes}`);
    expect(fn('finish_moment')).toContain(`v_ms not between 1 and ${MOMENT_OUTPUT.maxMs}`);
    expect(fn('open_teaser')).toContain(`(v_source <> 'photo' and v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and ${BEFORE_QUALITY.clip2})`);
    expect(fn('open_teaser')).toContain(`(v_source = 'photo' and v_name = '${TEASER_PHOTO_PIECE}' and v_type in (${TEASER_PHOTO_RULES.types.map((t) => `'${t}'`).join(', ')}) and v_bytes between 1 and ${TEASER_PHOTO_RULES.maxBytes})`);
    expect(fn('open_teaser')).toContain(`v_total not between 1 and ${BEFORE_QUALITY.teaserUpload2}`);
    expect(fn('finish_teaser')).toContain(`v_poster_bytes not between 1 and ${TEASER_PHOTO_OUTPUT.maxBytes} then`);
    expect(fn('finish_teaser')).toContain(`v_video_bytes not between 1 and ${BEFORE_QUALITY.teaserVideo2}`);
    expect(fn('finish_teaser')).toContain(`v_poster_bytes not between 1 and ${TEASER_OUTPUT.posterMaxBytes}`);
    expect(fn('finish_teaser')).toContain(`v_ms not between 1 and ${BEFORE_QUALITY.teaserMs}`);
    // Nothing of the old numbers is left in the size checks (6 MB stays a story's face and 1.5 MB a photo as sent: their
    // lines are checked above).
    for (const name of now.keys()) expect(now.get(name), name).not.toMatch(/between 1 and (12582912|31457280|2621440|153600|10551296|2097152|12648448)\b/);
    // The table checks, re-made by name with the same numbers.
    const checks = [...file.matchAll(/\['((?:public|private)\.[a-z_]+)', '([a-z_]+)', '(\d+)', '((?:[^']|'')*)', '([a-z_]+)'\]/g)].map((m) => ({ table: m[1]!, column: m[2]!, old: Number(m[3]), check: unquote(m[4]!), name: m[5]! }));
    expect(checks.map((c) => `${c.table}.${c.column}`)).toEqual(['private.preview_jobs.upload_bytes', 'private.preview_jobs.video_bytes', 'private.preview_jobs.poster_bytes', 'public.moments.video_bytes', 'public.moments.poster_bytes', 'private.moment_jobs.upload_bytes', 'public.teasers.video_bytes', 'public.teasers.poster_bytes', 'private.teaser_jobs.upload_bytes']);
    const check = (table: string, column: string) => checks.find((c) => c.table === table && c.column === column)?.check;
    expect(Number(/between 1 and (\d+)/.exec(check('private.preview_jobs', 'upload_bytes') ?? '')?.[1])).toBe(previewTotal);
    expect(check('private.preview_jobs', 'video_bytes')).toBe(`video_bytes is null or video_bytes between 1 and ${PREVIEW_OUTPUT.maxBytes}`);
    expect(check('private.preview_jobs', 'poster_bytes')).toBe(`poster_bytes is null or poster_bytes between 1 and ${PREVIEW_OUTPUT.posterMaxBytes}`);
    expect(check('public.moments', 'video_bytes')).toBe(`video_bytes is null or video_bytes between 1 and ${MOMENT_OUTPUT.maxBytes}`);
    expect(check('public.moments', 'poster_bytes')).toBe(`poster_bytes is null or poster_bytes between 1 and ${MOMENT_OUTPUT.posterMaxBytes}`);
    expect(check('private.moment_jobs', 'upload_bytes')).toBe(`upload_bytes between 1 and ${BEFORE_QUALITY.momentUpload2}`);
    expect(check('public.teasers', 'video_bytes')).toBe(`video_bytes is null or video_bytes between 1 and ${BEFORE_QUALITY.teaserVideo2}`);
    expect(check('public.teasers', 'poster_bytes')).toBe(`poster_bytes is null or poster_bytes between 1 and (case when source = 'photo' then ${TEASER_PHOTO_OUTPUT.maxBytes} else ${TEASER_OUTPUT.posterMaxBytes} end)`);
    expect(check('private.teaser_jobs', 'upload_bytes')).toBe(`upload_bytes between 1 and ${BEFORE_QUALITY.teaserUpload2}`);
    // Each old number is the one the earlier migrations wrote for that column.
    for (const c of checks) expect(earlier, `${c.table}.${c.column}`).toMatch(new RegExp(`${c.column}[^\\n]*between 1 and[^\\n]*\\b${c.old}\\b`));
    // Raises only: every new number at least the old one.
    expect(PREVIEW_MEDIA_RULES.game.maxBytes).toBeGreaterThanOrEqual(BEFORE_QUALITY.previewGame);
    expect(MOMENT_MEDIA_RULES.clip.maxBytes).toBe(TEASER_MEDIA_RULES.clip.maxBytes);
    expect(MOMENT_MEDIA_RULES.clip.maxBytes).toBeGreaterThanOrEqual(BEFORE_QUALITY.clip);
    expect(TEASER_PHOTO_OUTPUT.maxBytes).toBeGreaterThanOrEqual(BEFORE_QUALITY.photo);
  });

  it('first bests (20261228010000_first_bests.sql, live since 2026-12-28): claim_best as weekly crowns left it but for the wild jump, which needs ten other players and the greater reference; its grants', () => {
    const file = readFileSync(join(DIR, FIRST_BESTS), 'utf8');
    const body = (text: string) => /^[\s\S]*?\n\$\$;/.exec(text.slice(text.lastIndexOf('create or replace function public.claim_best(')))?.[0] ?? '';
    expect(file).toContain('APPLIED to production 2026-12-28');
    // Nothing but that one function, its comment and its grants: no table, no other function, no row.
    const code = file.replace(/--[^\n]*/g, '');
    expect([...code.matchAll(/^create or replace function ([a-z_.]+)\(/gm)].map((m) => m[1])).toEqual(['public.claim_best']);
    expect(code.replace(body(code), '')).not.toMatch(/\b(?:alter|drop|insert|update|delete|create)\b/);
    expect(file).toContain('revoke all on function public.claim_best(text, double precision, double precision) from public, anon;');
    expect(file).toContain('grant execute on function public.claim_best(text, double precision, double precision) to authenticated;');
    // Check 5 alone differs: the lines before it and after it are the ones of the claim in force.
    const parts = (text: string) => {
      const start = text.indexOf('  -- 5. No wild jump');
      const end = text.indexOf("    insert into private.record_claims (user_id, game, score, seconds, verdict)\n    values (v_user, p_game, p_score, p_seconds, 'held');");
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      return { before: text.slice(0, start), jump: text.slice(start, end), after: text.slice(end) };
    };
    const now = parts(body(decided));
    const next = parts(body(file));
    expect(next.before).toBe(now.before);
    expect(next.after).toBe(now.after);
    // The 10th-best OTHER player's best above 0, or nobody to compare with; then the greater of it and the shown best.
    expect(next.jump).toContain('where b.game = p_game and b.user_id <> v_user and b.best > 0\n');
    expect(next.jump).toContain("offset (private.best_setting('jump_rank')::integer - 1) limit 1;");
    expect(next.jump).toContain("if v_reference is not null and p_score > greatest(v_reference, v_best) * private.best_setting('jump_factor') then");
    // Its trial claims what the finding asks for: 13 over a first 4 kept, 1,000 over 100 with ten others still held.
    const trial = readFileSync(join(DIR, '..', 'tests', 'first_bests.sql'), 'utf8');
    expect(trial).toContain("v_result := pg_temp.claim(v_admin, b, 'sqlfb-new', 13);");
    expect(trial).toContain("v_result := pg_temp.claim(v_admin, b, 'sqlfb-ten', 1000);");
    expect(trial.trimEnd().endsWith('end;\n$test$;')).toBe(true);
  });

  it('thirty seconds (20261227010000_thirty_seconds.sql): each limit raised from the picture quality\'s number to @sap/shared\'s of today', () => {
    const file = readFileSync(join(DIR, '20261227010000_thirty_seconds.sql'), 'utf8');
    const unquote = (text: string) => text.replace(/''/g, "'");
    const changes = [...file.matchAll(/\['(public\.[a-z_]+\([^)]*\))',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\]/g)].map((m) => ({ fn: m[1]!.slice(7, m[1]!.indexOf('(')), from: unquote(m[2]!), to: unquote(m[3]!) }));
    const video = "v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and";
    expect(changes.filter((c) => !c.to.startsWith('public.') && !c.to.includes('media:') && !c.to.includes('bytes:'))).toEqual([
      { fn: 'open_moment', from: `(v_name = 'clip' and ${video} ${BEFORE_QUALITY.clip2})`, to: `(v_name = 'clip' and ${video} ${MOMENT_MEDIA_RULES.clip.maxBytes})` },
      { fn: 'open_moment', from: `v_total not between 1 and ${BEFORE_QUALITY.momentUpload2}`, to: `v_total not between 1 and ${MOMENT_UPLOAD_MAX_BYTES}` },
      { fn: 'open_teaser', from: `(v_source <> 'photo' and v_name = 'clip' and ${video} ${BEFORE_QUALITY.clip2})`, to: `(v_source <> 'photo' and v_name = 'clip' and ${video} ${TEASER_MEDIA_RULES.clip.maxBytes})` },
      { fn: 'open_teaser', from: `(v_source <> 'photo' and v_name = 'face' and ${video} ${BEFORE_QUALITY.clip})`, to: `(v_source <> 'photo' and v_name = 'face' and ${video} ${TEASER_MEDIA_RULES.face.maxBytes})` },
      { fn: 'open_teaser', from: `v_total not between 1 and ${BEFORE_QUALITY.teaserUpload2}`, to: `v_total not between 1 and ${TEASER_UPLOAD_MAX_BYTES}` },
      { fn: 'finish_teaser', from: `v_video_bytes not between 1 and ${BEFORE_QUALITY.teaserVideo2}`, to: `v_video_bytes not between 1 and ${TEASER_OUTPUT.maxBytes}` },
      { fn: 'finish_teaser', from: `v_ms not between 1 and ${BEFORE_QUALITY.teaserMs}`, to: `v_ms not between 1 and ${TEASER_OUTPUT.maxMs}` },
    ]);
    // Each text is there exactly once in the function as it stands: the last version written whole, with the quality's changes.
    const quality = readFileSync(join(DIR, '20261215010000_picture_quality.sql'), 'utf8');
    const before = [...quality.matchAll(/\['(public\.[a-z_]+\([^)]*\))',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\]/g)].map((m) => ({ fn: m[1]!.slice(7, m[1]!.indexOf('(')), from: unquote(m[2]!), to: unquote(m[3]!) }));
    for (const { fn, from, to } of changes.filter((c) => !c.to.startsWith('public.'))) {
      let text = [...all.matchAll(new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`, 'g'))].at(-1)?.[0] ?? '';
      for (const c of before) if (c.fn === fn) text = text.replace(c.from, c.to);
      expect(text.split(from).length - 1, `${fn}: ${from}`).toBe(1);
      expect(text.split(to).length - 1, `${fn}: ${to}`).toBe(0);
    }
    for (const line of [
      `upload_bytes between 1 and ${MOMENT_UPLOAD_MAX_BYTES}`, `video_bytes between 1 and ${TEASER_OUTPUT.maxBytes}`,
      `duration_ms between 1 and ${TEASER_OUTPUT.maxMs}`, `upload_bytes between 1 and ${TEASER_UPLOAD_MAX_BYTES}`,
    ]) expect(file).toContain(line);
  });
});
