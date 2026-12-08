-- Global best scores with sensible checks (docs/global-best-scores.md, the owner's decision of 2026-12-08: "sensible checks
-- first"). v2.0 step 23's records (20261127030000_records.sql) kept a score only after the web origin's function replayed the
-- run on the old engine; a PlayCanvas build cannot be replayed that way and the free plan has no CPU for it. The player's
-- score is now TRUSTED BUT CHECKED FOR SENSE, here, on the free plan, with the player's own session: no web function, no
-- service secret (POST /api/records stays deleted). The shared names are in packages/shared/src/records.ts; the app calls
-- claim_best and report_best from apps/web/src/records/source.ts. The display says "best score", never "verified".
--
-- A claim is kept (shown) only when:
--   1. the caller is a signed-in ACCOUNT (the JWT not anonymous, kind = 'account', not deleted): a guest's score still
--      counts for its own best and for score_rank, unchanged;
--   2. the game has a board: private.record_gate, the old gate minus its old-engine conditions (published, not held, from
--      counts_min plays, never a game whose creator is under 16), and its shown best not hidden by reports;
--   3. a run happened: a play-start event of that game from the caller RECEIVED within the run's window (30 minutes, or the
--      claim's seconds plus 10 minutes when that is longer, at most 3 hours), and the claim's seconds played at least 3 (the
--      app sends the seconds it measured itself, the play-exit's secondsPlayed);
--   4. it beats the shown best (above 0 when there is none);
--   5. no wild jump: a score more than 3 times the shown best, or, with no best yet, more than 3 times the 10th-best OTHER
--      player's best in public.game_bests (the best other player's when fewer than 10), is HELD: kept for the owner, never
--      shown; with no best yet and no other player's best above 0 to compare (none, or 0 or less), the claim is HELD too;
--   6. not too many: at most 20 claims a day per account (private.record_claims_per_day; refusals count), one at a time.
-- After a score is shown: any account may report it once (public.report_best), at most 20 reports a day; 3 reports from
-- different accounts hide it until the owner looks (private.release_best shows it again, private.remove_record takes it
-- down). Who holds it is the old rule (private.record_handle): the handle only with a public creator page, else "a player".
--
--   1. private.best_setting(name): the numbers (30 minutes, 10 more than the run, 3 hours at most, 3 seconds, 3 times, the
--      10th best, 3 reports, 20 reports a day).
--   2. public.game_records: no recording any more (run nullable, never written), a run's seconds up to a day, hidden_at.
--      private.record_claims: the new verdicts (held, dropped, removed) and refusal words, the run's seconds, the owner's note.
--      private.best_reports: one report per account per shown best.
--   3. private.record_gate re-made without source = 'engine' and a definition.
--   4. public.records_for re-made: a hidden best is not in the answer (no tag, no claim).
--   5. public.claim_best(game, score, seconds): the checks above; answers {verdict: 'best', best} (the best as every player
--      now reads it), {verdict: 'held'} or {verdict: 'refused', reason} (account, limit, gate, no-run, too-short, not-better).
--      public.open_record_claim and public.close_record_claim (the replay's two calls) are dropped.
--   6. public.report_best(game): reported, hidden (this report hid it, or it was hidden already), already, own, none, account,
--      limit (20 reports a day per account).
--   7. public.score_rank re-made: the rungs only at or under the SHOWN best (none while it is hidden).
--   8. public.my_creator_activity re-made: never a hidden best.
--   9. The owner's tools (SQL editor): private.best_review() (held claims and reported bests), private.release_best(claim)
--      (a held claim shown if it still beats the best; a reported best shown again, its reports closed),
--      private.drop_held(claim, why), private.remove_record(game, why) re-made (the claim marked removed, its reports closed).
--  10. public.delete_my_data re-made (reviews.sql's): also the caller's reports and the reports on its bests.
--
-- NOT APPLIED: it goes up at the deploy, in name order AFTER 20261127030000_records.sql, 20261127040000_creator_activity.sql
-- and 20261208030000_reviews.sql (which holds the delete_my_data this one replaces); then supabase/tests/best_scores.sql must
-- end in PASS. supabase/tests/records.sql calls the dropped replay functions: it is records.sql's own dry run only.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers (the owner may change them: replace the function). @sap/shared holds the same ones.
-- ---------------------------------------------------------------------------------------------
create or replace function private.best_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'run_window_minutes' then 30       -- a play-start of the game by the claimer received at least this recently (BEST_RUN_WINDOW_MINUTES)
    when 'run_window_slack_minutes' then 10 -- or within the claim's seconds plus this, when longer (BEST_RUN_SLACK_MINUTES)
    when 'run_window_max_minutes' then 180  -- but never further back than this (BEST_RUN_WINDOW_MAX_MINUTES)
    when 'min_seconds' then 3               -- the claim's seconds played at least this (BEST_MIN_SECONDS)
    when 'jump_factor' then 3               -- a score above this many times the reference is held (BEST_JUMP_FACTOR)
    when 'jump_rank' then 10                -- with no best yet, the reference is this rank among the other players' bests (BEST_JUMP_RANK)
    when 'reports_to_hide' then 3           -- reports from different accounts that hide a shown best (BEST_REPORTS_TO_HIDE)
    when 'reports_per_day' then 20          -- reports one account may send in 24 hours (BEST_REPORTS_PER_DAY)
  end;
  if v is null then
    raise exception 'private.best_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.best_setting(text) is 'Global best scores (2026-12-08): the sensible checks'' numbers: run_window_minutes 30, run_window_slack_minutes 10, run_window_max_minutes 180 (a run''s play-start within max(30 minutes, its seconds + 10 minutes), at most 3 hours), min_seconds 3, jump_factor 3, jump_rank 10, reports_to_hide 3, reports_per_day 20. Replace the function to change one.';

revoke all on function private.best_setting(text) from public, anon, authenticated;

comment on function private.record_claims_per_day() is 'Claims one account may send in 24 hours (refused and held ones count; the limit itself is not a claim): @sap/shared RECORD_CLAIMS_PER_DAY.';

-- ---------------------------------------------------------------------------------------------
-- 2. The tables.
-- ---------------------------------------------------------------------------------------------

-- The shown best per game: no recording (the column stays for rows of the replay era, never written), the run's seconds
-- as the app measured them, and hidden_at while reports hide it.
alter table public.game_records alter column run drop not null;
alter table public.game_records drop constraint if exists game_records_seconds_check;
alter table public.game_records add constraint game_records_seconds_check check (seconds >= 0 and seconds <= 86400);
alter table public.game_records add column if not exists hidden_at timestamptz;

comment on table public.game_records is 'Global best scores (2026-12-08): the best score per game, kept by public.claim_best after its sensible checks (an account, the gate, a recent play-start, 3 seconds, no wild jump). No client reads it: public.records_for() answers with the public fields.';
comment on column public.game_records.run is 'v2.0 step 23''s replay recording; no longer written (the claim carries no run).';
comment on column public.game_records.hidden_at is 'When reports from 3 different accounts hid this best (records_for leaves the game out) until the owner looks: private.release_best shows it again, private.remove_record takes it down.';

-- Every claim and how it ended. The replay era's words stay allowed for any row it left (none: it was never applied).
alter table private.record_claims add column if not exists seconds double precision check (seconds is null or (seconds >= 0 and seconds <= 86400));
alter table private.record_claims add column if not exists note text check (note is null or char_length(note) <= 500);
alter table private.record_claims drop constraint if exists record_claims_verdict_check;
alter table private.record_claims add constraint record_claims_verdict_check
  check (verdict in ('record', 'beaten', 'refused', 'held', 'dropped', 'removed', 'pending', 'error'));
alter table private.record_claims drop constraint if exists record_claims_reason_check;
alter table private.record_claims add constraint record_claims_reason_check
  check (reason is null or reason in ('gate', 'no-run', 'too-short', 'not-better', 'run', 'replay', 'game'));

create index if not exists record_claims_held_idx on private.record_claims (game, at) where verdict = 'held';

comment on table private.record_claims is 'Global best scores (2026-12-08): every claim past the daily limit and how it ended: record (shown), refused (gate, no-run, too-short, not-better), held (a wild jump, for the owner), dropped (the owner did not show a held one), beaten (released after a higher best), removed (the owner took the shown best down; note says why). The daily limit counts them. Server only.';

-- The reports on a shown best: one per account and best (the claim that set it).
create table if not exists private.best_reports (
  id bigint generated always as identity primary key,
  game text not null references public.games (id) on delete cascade,
  claim bigint not null,
  reporter uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  -- The owner looked (released or removed the best): the report no longer counts.
  closed_at timestamptz,
  constraint best_reports_once unique (claim, reporter)
);

comment on table private.best_reports is 'Global best scores (2026-12-08): a report on the best shown on a game (claim: the claim that set it), one per account and best, 20 a day per account; 3 open reports from different accounts hide it. Written by public.report_best only. Server only.';

create index if not exists best_reports_open_idx on private.best_reports (claim) where closed_at is null;
create index if not exists best_reports_reporter_at_idx on private.best_reports (reporter, at desc);

alter table private.best_reports enable row level security;
revoke all on table private.best_reports from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The gate: a game whose best players may see (the old gate minus its old-engine conditions).
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_gate(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g
    where g.id = p_game and g.status = 'published' and not g.creator_hidden
      and (select coalesce(sum(h.plays), 0) from public.event_hourly h where h.game = g.id) >= private.counts_min()
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
  )
$$;

comment on function private.record_gate(text) is 'Global best scores (2026-12-08): a game keeps a best players may see: published, not held, from counts_min plays, never a game by a creator under 16 (the counts'' gate). Any source: v2.0 step 23''s engine-only conditions are gone.';

revoke all on function private.record_gate(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The bests as every player reads them (a hidden one is left out: no tag, so no claim).
-- ---------------------------------------------------------------------------------------------
create or replace function public.records_for(p_games text[])
returns table (game text, score double precision, handle text, house boolean, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, r.score, case when r.user_id is null then null else private.record_handle(r.user_id) end, false,
    coalesce(r.user_id = auth.uid(), false)
  from (select distinct x.id from unnest((coalesce(p_games, '{}'::text[]))[1:50]) as x(id)) g
  left join public.game_records r on r.game = g.id
  where private.record_gate(g.id) and r.hidden_at is null
$$;

comment on function public.records_for(text[]) is 'Global best scores (2026-12-08): the best scores of up to 50 games past the gate: the score (null: none yet), the holder''s handle only when they have a public creator page, and whether the caller holds it. A best hidden by reports leaves its game out.';

revoke all on function public.records_for(text[]) from public;
grant execute on function public.records_for(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The claim: a run that beat the best, with the player's own session.
-- ---------------------------------------------------------------------------------------------
create or replace function public.claim_best(p_game text, p_score double precision, p_seconds double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_window interval;
  v_best double precision;
  v_hidden timestamptz;
  v_reference double precision;
  v_reason text;
  v_count integer;
  v_id bigint;
begin
  -- 1. An account, never a guest (nothing is recorded for one).
  if v_user is null or v_anonymous
    or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    return jsonb_build_object('verdict', 'refused', 'reason', 'account');
  end if;
  -- The app never sends these (NaN sorts above every number in Postgres, so it fails the bounds too).
  if p_game is null or p_game !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' or p_score is null or abs(p_score) > 1000000000
    or p_seconds is null or p_seconds < 0 or p_seconds > 86400 then
    raise exception 'claim_best: a game id, a score of at most 1e9 either way and the run''s seconds (0 to 86400)' using errcode = '22023';
  end if;
  -- The run's window: 30 minutes, or the run's own seconds plus 10 minutes when that is longer (a long run), at most 3 hours.
  v_window := least(
    greatest(
      pg_catalog.make_interval(mins => private.best_setting('run_window_minutes')::integer),
      pg_catalog.make_interval(secs => p_seconds) + pg_catalog.make_interval(mins => private.best_setting('run_window_slack_minutes')::integer)),
    pg_catalog.make_interval(mins => private.best_setting('run_window_max_minutes')::integer));
  -- 6. One claim at a time per player (two at once cannot both slip under the limit), at most 20 a day.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:' || v_user::text, 0));
  select count(*) into v_count from private.record_claims c where c.user_id = v_user and c.at > pg_catalog.now() - interval '1 day';
  if v_count >= private.record_claims_per_day() then
    return jsonb_build_object('verdict', 'refused', 'reason', 'limit');
  end if;
  -- One game's best at a time: two claims (or a claim and a report) on the same game never read a best the other changes.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || p_game, 0));
  select r.score, r.hidden_at into v_best, v_hidden from public.game_records r where r.game = p_game;
  -- 2 to 4, the first that fails is the word (each refusal is recorded: it counts for the limit and the owner's review).
  if not private.record_gate(p_game) or v_hidden is not null then
    v_reason := 'gate';
  elsif not exists (
    select 1 from public.events e
    where e.user_id = v_user and e.game = p_game and e.name = 'play-start' and e.received_at > pg_catalog.now() - v_window
  ) then
    v_reason := 'no-run';
  elsif p_seconds < private.best_setting('min_seconds') then
    v_reason := 'too-short';
  elsif (v_best is null and p_score <= 0) or (v_best is not null and p_score <= v_best) then
    v_reason := 'not-better';
  end if;
  if v_reason is not null then
    insert into private.record_claims (user_id, game, score, seconds, verdict, reason, closed_at)
    values (v_user, p_game, p_score, p_seconds, 'refused', v_reason, pg_catalog.now());
    return jsonb_build_object('verdict', 'refused', 'reason', v_reason);
  end if;
  -- 5. No wild jump: the reference is the shown best, else the 10th-best other player's best (the best one's when fewer);
  --    nothing above 0 to compare with (no other player's best, or one of 0 or less) holds the claim as well.
  if v_best is not null then
    v_reference := v_best;
  else
    select b.best into v_reference from public.game_bests b
    where b.game = p_game and b.user_id <> v_user
    order by b.best desc
    offset (private.best_setting('jump_rank')::integer - 1) limit 1;
    if v_reference is null then
      select max(b.best) into v_reference from public.game_bests b where b.game = p_game and b.user_id <> v_user;
    end if;
  end if;
  if v_reference is null or v_reference <= 0 or p_score > v_reference * private.best_setting('jump_factor') then
    insert into private.record_claims (user_id, game, score, seconds, verdict)
    values (v_user, p_game, p_score, p_seconds, 'held');
    return jsonb_build_object('verdict', 'held');
  end if;
  -- Kept: the game's best, shown.
  insert into private.record_claims (user_id, game, score, seconds, verdict, closed_at)
  values (v_user, p_game, p_score, p_seconds, 'record', pg_catalog.now())
  returning id into v_id;
  insert into public.game_records as r (game, user_id, score, seconds, claim, at)
  values (p_game, v_user, p_score, p_seconds, v_id, pg_catalog.now())
  on conflict (game) do update
    set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = null, claim = excluded.claim, at = excluded.at, hidden_at = null
    where r.score < excluded.score;
  return jsonb_build_object('verdict', 'best', 'best', jsonb_build_object(
    'game', p_game, 'score', p_score, 'handle', private.record_handle(v_user), 'house', false, 'mine', true));
end;
$$;

comment on function public.claim_best(text, double precision, double precision) is 'Global best scores (2026-12-08): the caller''s run beat the best on a game (its score and the seconds played as the app measured them). Kept for a signed-in account, past the gate, with a play-start of the game received within max(30 minutes, the seconds + 10 minutes), at most 3 hours, 3 seconds or more, above the shown best; a wild jump (over 3 times the shown best, or the 10th-best other player''s; or nothing above 0 to compare with) is held for the owner; 20 claims a day (refusals count), one at a time. Answers {verdict: best, best} as every player now reads it, {verdict: held} or {verdict: refused, reason}: account, limit, gate, no-run, too-short, not-better.';

revoke all on function public.claim_best(text, double precision, double precision) from public, anon;
grant execute on function public.claim_best(text, double precision, double precision) to authenticated;

-- The replay's two calls (the records function's service secret) are gone with it.
drop function if exists public.open_record_claim(text, text, double precision);
drop function if exists public.close_record_claim(text, bigint, text, text, jsonb, double precision);

-- ---------------------------------------------------------------------------------------------
-- 6. A report on the best shown on a game.
-- ---------------------------------------------------------------------------------------------
create or replace function public.report_best(p_game text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_claim bigint;
  v_holder uuid;
  v_hidden timestamptz;
  v_rows integer;
  v_count integer;
begin
  if v_user is null or v_anonymous
    or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    return 'account';
  end if;
  if p_game is null or p_game !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' then
    return 'none';
  end if;
  -- One report at a time per account (two at once cannot both slip under the limit), at most 20 a rolling day.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.report_best:' || v_user::text, 0));
  select count(*) into v_count from private.best_reports b where b.reporter = v_user and b.at > pg_catalog.now() - interval '1 day';
  if v_count >= private.best_setting('reports_per_day') then
    return 'limit';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || p_game, 0));
  select r.claim, r.user_id, r.hidden_at into v_claim, v_holder, v_hidden from public.game_records r where r.game = p_game;
  if v_claim is null or not private.record_gate(p_game) then
    return 'none';
  end if;
  if v_hidden is not null then
    return 'hidden';
  end if;
  if v_holder = v_user then
    return 'own';
  end if;
  insert into private.best_reports (game, claim, reporter) values (p_game, v_claim, v_user)
  on conflict on constraint best_reports_once do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return 'already';
  end if;
  select count(distinct b.reporter) into v_count from private.best_reports b where b.claim = v_claim and b.closed_at is null;
  if v_count >= private.best_setting('reports_to_hide') then
    update public.game_records r set hidden_at = pg_catalog.now() where r.game = p_game and r.claim = v_claim and r.hidden_at is null;
    return 'hidden';
  end if;
  return 'reported';
end;
$$;

comment on function public.report_best(text) is 'Global best scores (2026-12-08): a signed-in account reports the best shown on a game, once per best, at most 20 reports a day: reported, hidden (3 open reports from different accounts hide it until the owner looks; or it is hidden already), already, own (the caller holds it), none (no best shown there), account (a guest or no account), limit (the day''s reports spent).';

revoke all on function public.report_best(text) from public, anon;
grant execute on function public.report_best(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. score_rank re-made: the rungs only at or under the shown best.
-- ---------------------------------------------------------------------------------------------
create or replace function public.score_rank(p_game text, p_score double precision)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_players bigint;
  v_beaten bigint;
  v_record double precision;
  v_top3 double precision;
  v_top10 double precision;
begin
  if v_user is null then
    raise exception 'score_rank needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  if p_game is null or p_score is null
    or not exists (select 1 from public.games g where g.id = p_game and g.status = 'published' and not g.creator_hidden) then
    return null;
  end if;
  select count(*), count(*) filter (where b.best > p_score) into v_players, v_beaten
  from public.game_bests b
  where b.game = p_game and b.user_id <> v_user;
  if v_players < private.counts_min() then
    return null;
  end if;
  -- The rungs, only under the best players see (a personal best above it is a device's word the claim's checks never saw,
  -- or a held one); none while reports hide it.
  if private.record_gate(p_game) then
    select r.score into v_record from public.game_records r where r.game = p_game and r.hidden_at is null;
  end if;
  if v_record is not null then
    select b.best into v_top3 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best <= v_record order by b.best desc offset 2 limit 1;
    select b.best into v_top10 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best <= v_record order by b.best desc offset 9 limit 1;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('players', v_players, 'beaten', v_beaten, 'record', v_record, 'top3', v_top3, 'top10', v_top10));
end;
$$;

comment on function public.score_rank(text, double precision) is 'v1.1 step 3: how many other players beat a score on a published game (their bests), from counts_min players; counts only. Global best scores (2026-12-08): plus the shown best (record) and the 3rd and 10th best at or under it (the rungs); none while reports hide it.';

revoke all on function public.score_rank(text, double precision) from public, anon;
grant execute on function public.score_rank(text, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. The creator's activity re-made (v2.0 step 30's): never a hidden best.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_creator_activity(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows jsonb;
begin
  if v_user is null then
    raise exception 'my_creator_activity needs a signed-in user' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(s.row order by s.at desc), '[]'::jsonb) into v_rows
  from (
    (
      select jsonb_build_object(
          'kind', 'remix', 'game', g.id, 'title', g.title, 'remix', r.id, 'remix_title', r.title,
          'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.updated_at)) as row,
        coalesce(r.published_at, r.updated_at) as at
      from public.games g
      join public.games r on r.definition #>> '{remix,of}' = g.id
      where g.submitted_by = v_user and g.status = 'published'
        and r.status = 'published' and r.source = 'engine' and not r.creator_hidden
        and r.submitted_by is distinct from v_user
    )
    union all
    (
      select jsonb_build_object(
          'kind', 'record', 'game', g.id, 'title', g.title,
          'by_handle', private.record_handle(gr.user_id), 'score', gr.score, 'at', gr.at) as row,
        gr.at as at
      from public.game_records gr
      join public.games g on g.id = gr.game
      where g.submitted_by = v_user and gr.user_id <> v_user and gr.hidden_at is null and private.record_gate(g.id)
    )
    order by at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s;
  return v_rows;
end;
$$;

comment on function public.my_creator_activity(integer) is 'v2.0 step 30: for the signed-in caller''s published games, newest first: each published remix of one of them (the remixer as the remix''s card names them) and each best score taken on one of them by someone else (the holder named only with a public creator page; a teen''s game keeps none; never one hidden by reports). At most 100.';

revoke all on function public.my_creator_activity(integer) from public, anon;
grant execute on function public.my_creator_activity(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. The owner's tools, in the SQL editor:
--      select * from private.best_review();                 -- held claims and reported bests
--      select private.release_best(<claim>);                -- show a held claim, or a reported best again
--      select private.drop_held(<claim>, 'why');            -- a held claim is never shown
--      select private.remove_record('<game>', 'why');       -- take the shown best down (the next claim sets it again)
-- ---------------------------------------------------------------------------------------------
create or replace function private.best_review()
returns table (kind text, claim bigint, game text, title text, player uuid, handle text, score double precision, seconds double precision, at timestamptz, shown double precision, reports bigint, hidden boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select q.kind, q.claim, q.game, q.title, q.player, q.handle, q.score, q.seconds, q.at, q.shown, q.reports, q.hidden
  from (
    select 'held'::text as kind, c.id as claim, c.game as game, g.title as title, c.user_id as player, p.handle as handle,
      c.score as score, c.seconds as seconds, c.at as at, r.score as shown, 0::bigint as reports, false as hidden
    from private.record_claims c
    left join public.games g on g.id = c.game
    left join public.profiles p on p.id = c.user_id
    left join public.game_records r on r.game = c.game
    where c.verdict = 'held'
    union all
    select 'reported'::text, r.claim, r.game, g.title, r.user_id, p.handle, r.score, r.seconds, r.at, r.score,
      (select count(distinct b.reporter) from private.best_reports b where b.claim = r.claim and b.closed_at is null),
      r.hidden_at is not null
    from public.game_records r
    left join public.games g on g.id = r.game
    left join public.profiles p on p.id = r.user_id
    where r.hidden_at is not null or exists (select 1 from private.best_reports b where b.claim = r.claim and b.closed_at is null)
  ) q
  order by q.hidden desc, q.kind, q.at
$$;

comment on function private.best_review() is 'Global best scores (2026-12-08): what waits for the owner: every held claim (kind held: the claim, the game, the player and its handle, the score, the seconds, when, the best shown now) and every shown best with open reports (kind reported: its claim, the open reports from different accounts, whether they hid it). Hidden ones first.';

revoke all on function private.best_review() from public, anon, authenticated;

create or replace function private.release_best(p_claim bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim private.record_claims%rowtype;
  v_best double precision;
  v_shown bigint;
begin
  select * into v_claim from private.record_claims c where c.id = p_claim for update;
  if not found then
    raise exception 'release_best: no claim %', p_claim using errcode = 'P0002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || v_claim.game, 0));
  if v_claim.verdict = 'held' then
    if not exists (select 1 from public.games g where g.id = v_claim.game)
      or not exists (select 1 from public.profiles p where p.id = v_claim.user_id and p.deleted_at is null) then
      update private.record_claims c set verdict = 'dropped', note = 'the game or the player is gone', closed_at = pg_catalog.now() where c.id = v_claim.id;
      return 'gone';
    end if;
    select r.score into v_best from public.game_records r where r.game = v_claim.game;
    if v_best is not null and v_claim.score <= v_best then
      update private.record_claims c set verdict = 'beaten', closed_at = pg_catalog.now() where c.id = v_claim.id;
      return 'beaten';
    end if;
    insert into public.game_records as r (game, user_id, score, seconds, claim, at)
    values (v_claim.game, v_claim.user_id, v_claim.score, coalesce(v_claim.seconds, 0), v_claim.id, v_claim.at)
    on conflict (game) do update
      set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = null, claim = excluded.claim, at = excluded.at, hidden_at = null;
    update private.record_claims c set verdict = 'record', closed_at = pg_catalog.now() where c.id = v_claim.id;
    return 'best';
  end if;
  select r.claim into v_shown from public.game_records r where r.game = v_claim.game;
  if v_shown is not distinct from v_claim.id then
    update private.best_reports b set closed_at = pg_catalog.now() where b.claim = v_claim.id and b.closed_at is null;
    update public.game_records r set hidden_at = null where r.game = v_claim.game and r.claim = v_claim.id;
    return 'shown';
  end if;
  raise exception 'release_best: claim % is neither held nor the best shown on its game (it is %)', p_claim, v_claim.verdict using errcode = '22023';
end;
$$;

comment on function private.release_best(bigint) is 'Global best scores (2026-12-08): the owner looked. A held claim: shown (best) when it still beats the game''s best, else beaten (gone: its game or player is gone). The best shown on its game: its open reports closed and, if they hid it, shown again (shown). Anything else: 22023.';

revoke all on function private.release_best(bigint) from public, anon, authenticated;

create or replace function private.drop_held(p_claim bigint, p_why text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_why is null or char_length(trim(p_why)) = 0 then
    raise exception 'drop_held: say why' using errcode = '22023';
  end if;
  update private.record_claims c set verdict = 'dropped', note = left(trim(p_why), 500), closed_at = pg_catalog.now()
  where c.id = p_claim and c.verdict = 'held'
  returning c.id into v_id;
  if v_id is null then
    raise exception 'drop_held: claim % is not held', p_claim using errcode = 'P0002';
  end if;
  return 'dropped';
end;
$$;

comment on function private.drop_held(bigint, text) is 'Global best scores (2026-12-08): the owner looked at a held claim and it is never shown (dropped, the reason kept in note).';

revoke all on function private.drop_held(bigint, text) from public, anon, authenticated;

create or replace function private.remove_record(p_game text, p_why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim bigint;
  v_rows integer;
begin
  if p_why is null or char_length(trim(p_why)) = 0 then
    raise exception 'remove_record: say why' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || coalesce(p_game, ''), 0));
  delete from public.game_records r where r.game = p_game returning r.claim into v_claim;
  get diagnostics v_rows = row_count;
  if v_claim is not null then
    update private.record_claims c set verdict = 'removed', note = left(trim(p_why), 500) where c.id = v_claim;
    update private.best_reports b set closed_at = pg_catalog.now() where b.claim = v_claim and b.closed_at is null;
  end if;
  return v_rows;
end;
$$;

comment on function private.remove_record(text, text) is 'v2.0 step 23, re-made for global best scores (2026-12-08): the owner takes a game''s shown best down (the reason required, kept on its claim, now removed; its open reports closed); the next claim sets the best again.';

revoke all on function private.remove_record(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 10. Delete my data: the merge's step 7 (20261208030000_reviews.sql), plus the caller's best-score reports.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_handle text;
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_followers integer := 0;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_submissions integer;
  v_reviews integer;
  v_bests integer;
  v_comments integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  if v_handle is not null then
    -- The handle is freed: nobody may follow whoever takes it next by accident.
    delete from public.follows where creator = v_handle;
    get diagnostics v_followers = row_count;
  end if;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  -- Global best scores (2026-12-08): the caller's reports on other players' bests, and the reports on the caller's own
  -- bests (before its claims go).
  delete from private.best_reports where reporter = v_user;
  delete from private.best_reports b where b.claim in (select c.id from private.record_claims c where c.user_id = v_user);
  -- v2.0 step 23: the caller's records (each game's best is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  -- v1.2 step 1: the caller's publish attempts (the app first deletes its games' posters and clips).
  delete from private.game_publishes where user_id = v_user;
  get diagnostics v_publishes = row_count;
  -- v2.0 step 16: the caller's reports on other players' bricks keep no reporter (the reports stay for the review).
  update public.brick_reports set reporter = null where reporter = v_user;
  -- v2.0 step 15: the caller's bricks on the shelf (their reports go with them) and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  -- The merge, step 7: the caller's reviews (the app first deletes the zips through DELETE /api/reviews; its published
  -- studio games went with its games above).
  delete from public.reviews where user_id = v_user;
  get diagnostics v_reviews = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reviews', v_reviews, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
