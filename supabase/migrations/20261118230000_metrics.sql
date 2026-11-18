-- Step 27 (65346l7): metrics: time to first play, games per session, D1/D7 retention, the hold and
-- quick-exit shares. How to read them: docs/metrics.md. The objects: docs/supabase.md ("Metrics").
--
-- Idempotent (see the first migration). Needs the migrations of steps 23, 25, 33, 24 and 26.
--
-- Raw events are kept 14 days (private.delete_old_events) and D7 by first-seen day needs longer, so:
--   1. metrics.player_days: one small row per player (events.user_id, the verified owner) and UTC day
--      with the day's sessions, the games played in them, plays, the quickest time to first play,
--      holds past 20 s and quick exits, the player's arm of the swipe-versus-grid test and first-seen
--      day. Nothing personal: a random user id, a day, an arm and counts.
--   2. private.rollup_player_days(): recomputes the player-days touched by the events received since
--      its last run from the raw events still there and merges them in (the larger counts, the
--      quicker first play), so a re-run changes nothing and a day whose raw events are gone keeps its
--      numbers. pg_cron "sap-player-days" runs it hourly; this file runs it once (the backfill).
--   3. private.delete_old_events() replaced: it never deletes an event the rollup has not seen.
--   4. Owner-only views in the "metrics" schema (not exposed by the Data API, no client grant):
--      time_to_first_play, games_per_session, retention, engagement and summary.
--   5. public.metrics_status(): the rollup job's last runs, for npm run check:supabase (signed-in
--      users; no numbers of any player or game).
--   6. public.delete_my_data() replaced: it also deletes the caller's player-days.
--
-- Every UPDATE and DELETE below is qualified with WHERE: API requests run under pg_safeupdate.

-- The owner's reading place: not exposed by the Data API, granted to no client.
create schema if not exists metrics;
revoke all on schema metrics from public;
revoke all on schema metrics from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 1. metrics.player_days
-- ---------------------------------------------------------------------------------------------
-- No foreign key on purpose: a cleaned-up auth user (old anonymous users, an owner decision) must not
-- rewrite past cohorts. delete_my_data() deletes the caller's rows (the player asked).
create table if not exists metrics.player_days (
  -- events.user_id: the verified owner of the events (the same id after a Google link).
  user_id uuid not null,
  -- The UTC day a session started on (its first event, by the event's own time clamped like the
  -- hourly aggregation); every event of the session counts on that day.
  day date not null,
  -- The player's first day: the earliest day it has a row, or (for a player whose profile is older
  -- than the raw events this table started from) the profile's day, so it never joins a cohort late.
  first_seen_day date not null,
  -- The arm of the swipe-versus-grid test of the day's first session ("variant", else "app-open").
  arm text check (arm is null or arm in ('swipe', 'grid')),
  -- Sessions (app opens: a session with an app-open event) that started that day.
  sessions integer not null default 0 check (sessions >= 0),
  -- Distinct games with a play-start in each session, summed over the day's sessions, so
  -- games_played / sessions is the results page's "games per session".
  games_played integer not null default 0 check (games_played >= 0),
  -- play-start events (Play and Play again): the denominator of the hold and quick-exit shares.
  plays integer not null default 0 check (plays >= 0),
  -- The day's quickest session from the home showing (the session's welcome-play when the welcome was
  -- up, else its app-open) to its first play-start, in seconds; null without a play.
  first_play_seconds_min numeric(8, 1) check (first_play_seconds_min is null or first_play_seconds_min >= 0),
  -- hold-20s events: runs that reached 20 s of play.
  holds integer not null default 0 check (holds >= 0),
  -- play-exit with swipeOutUnder5s: runs left within 5 s.
  quick_exits integer not null default 0 check (quick_exits >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  constraint player_days_first_seen check (first_seen_day <= day)
);

comment on table metrics.player_days is 'Step 27: one row per player and UTC day, rolled up hourly from raw events before they expire (private.rollup_player_days). Read through the metrics views (docs/metrics.md). Owner only.';

create index if not exists player_days_day_idx on metrics.player_days (day);
create index if not exists player_days_first_seen_idx on metrics.player_days (first_seen_day);

alter table metrics.player_days enable row level security;
revoke all on table metrics.player_days from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The rollup. Each run takes the sessions with events RECEIVED since its last run (up to
-- "p_until", two minutes ago by default, like the hourly job), finds the days they started on,
-- recomputes those player-days from every raw event of the player still kept, and merges them:
-- the larger count, the quicker first play, the earlier first-seen day, the first arm. From the same
-- events a re-run writes the same numbers (idempotent); when some of a day's raw events are already
-- gone (14 days), the row keeps what it had (a session arriving more than 14 days late is merged as
-- a maximum, not added: docs/metrics.md).
-- ---------------------------------------------------------------------------------------------
create or replace function private.rollup_player_days(p_until timestamptz default now() - interval '2 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_since date;
  v_rows integer := 0;
begin
  -- One run at a time.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.rollup_player_days'));

  select s.watermark into v_from from private.job_state s where s.job = 'player_days';
  v_from := coalesce(v_from, '-infinity'::timestamptz);
  if p_until <= v_from then
    return 0;
  end if;
  -- The first day whose raw events were all still there when the rollup began (set by this file).
  select (s.watermark at time zone 'UTC')::date into v_since from private.job_state s where s.job = 'player_days_since';
  v_since := coalesce(v_since, '-infinity'::date);

  with touched as (
    select distinct e.user_id, e.session
    from public.events e
    where e.received_at > v_from
      and e.received_at <= p_until
  ),
  ev as (
    select e.user_id, e.session, e.name, e.game, e.data, e.at,
      greatest(least(e.at, e.received_at), e.received_at - interval '30 days') as clamped
    from public.events e
    where e.received_at <= p_until
      and e.user_id in (select t.user_id from touched t)
  ),
  sessions as (
    select v.user_id, v.session,
      (min(v.clamped) at time zone 'UTC')::date as day,
      min(v.clamped) as started,
      min(v.at) filter (where v.name = 'app-open') as opened_at,
      min(v.at) filter (where v.name = 'welcome-play') as welcome_at,
      min(v.at) filter (where v.name = 'play-start') as played_at,
      (array_agg(v.data ->> 'arm' order by v.at) filter (where v.name = 'variant' and v.data ->> 'arm' in ('swipe', 'grid')))[1] as variant_arm,
      (array_agg(v.data ->> 'arm' order by v.at) filter (where v.name = 'app-open' and v.data ->> 'arm' in ('swipe', 'grid')))[1] as open_arm,
      count(distinct v.game) filter (where v.name = 'play-start' and v.game is not null) as games,
      count(*) filter (where v.name = 'play-start') as plays,
      count(*) filter (where v.name = 'hold-20s') as holds,
      count(*) filter (where v.name = 'play-exit' and v.data ->> 'swipeOutUnder5s' = 'true') as quick_exits
    from ev v
    group by v.user_id, v.session
  ),
  per_session as (
    -- Only app opens count (the dev and tool routes log no app-open). Durations use the device's own
    -- clock within the session; the day uses the clamped time.
    select s.user_id, s.session, s.day, s.started,
      coalesce(s.variant_arm, s.open_arm) as arm,
      case when s.played_at is not null then
        round(least(greatest(extract(epoch from s.played_at - case when s.welcome_at <= s.played_at then s.welcome_at else s.opened_at end), 0), 86400)::numeric, 1)
      end as first_play_s,
      s.games, s.plays, s.holds, s.quick_exits
    from sessions s
    where s.opened_at is not null
  ),
  days as (
    select distinct p.user_id, p.day
    from per_session p
    join touched t on t.user_id = p.user_id and t.session = p.session
  ),
  per_day as (
    select p.user_id, p.day,
      (array_agg(p.arm order by p.started) filter (where p.arm is not null))[1] as arm,
      count(*)::integer as sessions,
      sum(p.games)::integer as games_played,
      sum(p.plays)::integer as plays,
      min(p.first_play_s) as first_play_seconds_min,
      sum(p.holds)::integer as holds,
      sum(p.quick_exits)::integer as quick_exits
    from per_session p
    join days d on d.user_id = p.user_id and d.day = p.day
    group by p.user_id, p.day
  ),
  firsts as (
    select d.user_id,
      least(
        min(d.day),
        (select min(x.first_seen_day) from metrics.player_days x where x.user_id = d.user_id),
        (select (pr.created_at at time zone 'UTC')::date from public.profiles pr
          where pr.id = d.user_id and (pr.created_at at time zone 'UTC')::date < v_since)
      ) as first_seen_day
    from per_day d
    group by d.user_id
  )
  insert into metrics.player_days as p (
    user_id, day, first_seen_day, arm, sessions, games_played, plays, first_play_seconds_min, holds, quick_exits, updated_at
  )
  select d.user_id, d.day, f.first_seen_day, d.arm, d.sessions, d.games_played, d.plays, d.first_play_seconds_min,
    d.holds, d.quick_exits, pg_catalog.now()
  from per_day d
  join firsts f on f.user_id = d.user_id
  on conflict (user_id, day) do update set
    first_seen_day = least(p.first_seen_day, excluded.first_seen_day),
    arm = coalesce(p.arm, excluded.arm),
    sessions = greatest(p.sessions, excluded.sessions),
    games_played = greatest(p.games_played, excluded.games_played),
    plays = greatest(p.plays, excluded.plays),
    first_play_seconds_min = least(p.first_play_seconds_min, excluded.first_play_seconds_min),
    holds = greatest(p.holds, excluded.holds),
    quick_exits = greatest(p.quick_exits, excluded.quick_exits),
    updated_at = pg_catalog.now();
  get diagnostics v_rows = row_count;

  -- A player seen on an earlier day than its other rows say (a late session): every row agrees.
  update metrics.player_days as p
  set first_seen_day = f.first_seen_day
  from (
    select x.user_id, min(x.first_seen_day) as first_seen_day
    from metrics.player_days x
    where x.user_id in (select y.user_id from metrics.player_days y where y.updated_at = pg_catalog.now())
    group by x.user_id
  ) f
  where p.user_id = f.user_id
    and p.first_seen_day > f.first_seen_day;

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('player_days', p_until, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.rollup_player_days(timestamptz) is 'Step 27: recomputes the player-days touched by the events received since the last run and merges them into metrics.player_days (pg_cron, hourly). Returns the rows written.';

-- ---------------------------------------------------------------------------------------------
-- 3. Retention: as before (older than p_keep, counted by the hourly job), and never an event the
-- rollup has not seen. Without a rollup run, nothing is deleted.
-- ---------------------------------------------------------------------------------------------
create or replace function private.delete_old_events(p_keep interval default interval '14 days')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counted timestamptz;
  v_rolled timestamptz;
  v_rows integer := 0;
begin
  select s.watermark into v_counted from private.job_state s where s.job = 'event_hourly';
  select s.watermark into v_rolled from private.job_state s where s.job = 'player_days';
  if v_counted is null or v_rolled is null then
    return 0;
  end if;

  delete from public.events e
  where e.received_at < pg_catalog.now() - p_keep
    and e.received_at <= v_counted
    and e.received_at <= v_rolled;
  get diagnostics v_rows = row_count;

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('event_retention', pg_catalog.now() - p_keep, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.delete_old_events(interval) is 'Deletes raw events older than p_keep (14 days) that the hourly job counted and the player-days rollup saw (pg_cron, daily).';

revoke all on function private.rollup_player_days(timestamptz) from public, anon, authenticated;
revoke all on function private.delete_old_events(interval) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The views (owner only; docs/metrics.md has the queries and how to read them). Days are UTC.
-- Every view has a row per day (or cohort day) and arm ("swipe", "grid", "unknown") plus one with
-- arm "all"; a "small_*" flag marks fewer than 30 players (or plays): do not read those numbers.
-- security_invoker: a view never shows more than its reader may read.
-- ---------------------------------------------------------------------------------------------
create or replace view metrics.time_to_first_play with (security_invoker = true) as
select
  p.day,
  case when grouping(p.arm) = 1 then 'all' else p.arm end as arm,
  count(*)::integer as players,
  count(p.first_play_seconds_min)::integer as players_with_play,
  round((percentile_cont(0.5) within group (order by p.first_play_seconds_min))::numeric, 1) as median_seconds,
  round((percentile_cont(0.75) within group (order by p.first_play_seconds_min))::numeric, 1) as p75_seconds,
  (count(p.first_play_seconds_min) filter (where p.day = p.first_seen_day))::integer as new_players_with_play,
  round((percentile_cont(0.5) within group (order by p.first_play_seconds_min) filter (where p.day = p.first_seen_day))::numeric, 1) as new_players_median_seconds,
  count(p.first_play_seconds_min) < 30 as small_sample
from (
  select x.day, x.first_seen_day, coalesce(x.arm, 'unknown') as arm, x.first_play_seconds_min
  from metrics.player_days x
) p
group by grouping sets ((p.day, p.arm), (p.day));

comment on view metrics.time_to_first_play is 'Step 27: per UTC day and arm, the median and 75th percentile of each player''s quickest time from the home showing to the first Play that day (seconds). docs/metrics.md.';

create or replace view metrics.games_per_session with (security_invoker = true) as
select
  p.day,
  case when grouping(p.arm) = 1 then 'all' else p.arm end as arm,
  count(*)::integer as players,
  sum(p.sessions)::integer as sessions,
  sum(p.games_played)::integer as games_played,
  round(sum(p.games_played)::numeric / nullif(sum(p.sessions), 0), 2) as games_per_session,
  coalesce(sum(p.sessions) filter (where p.day = p.first_seen_day), 0)::integer as new_player_sessions,
  round((sum(p.games_played) filter (where p.day = p.first_seen_day))::numeric / nullif(sum(p.sessions) filter (where p.day = p.first_seen_day), 0), 2) as new_players_games_per_session,
  sum(p.sessions) < 30 as small_sample
from (
  select x.day, x.first_seen_day, coalesce(x.arm, 'unknown') as arm, x.sessions, x.games_played
  from metrics.player_days x
) p
group by grouping sets ((p.day, p.arm), (p.day));

comment on view metrics.games_per_session is 'Step 27: per UTC day and arm, distinct games played per session (every app open, a visit that never played counts as 0). docs/metrics.md.';

create or replace view metrics.engagement with (security_invoker = true) as
select
  p.day,
  case when grouping(p.arm) = 1 then 'all' else p.arm end as arm,
  sum(p.plays)::integer as plays,
  sum(p.holds)::integer as holds,
  round(sum(p.holds)::numeric / nullif(sum(p.plays), 0), 3) as held_share,
  sum(p.quick_exits)::integer as quick_exits,
  round(sum(p.quick_exits)::numeric / nullif(sum(p.plays), 0), 3) as quick_exit_share,
  sum(p.plays) < 30 as small_sample
from (
  select x.day, coalesce(x.arm, 'unknown') as arm, x.plays, x.holds, x.quick_exits
  from metrics.player_days x
) p
group by grouping sets ((p.day, p.arm), (p.day));

comment on view metrics.engagement is 'Step 27: per UTC day and arm, the share of plays held past 20 s and the share left within 5 s. docs/metrics.md.';

create or replace view metrics.retention with (security_invoker = true) as
with bounds as (
  select
    -- Cohorts before this day are left out: their first days may predate the raw events kept.
    coalesce((select (s.watermark at time zone 'UTC')::date from private.job_state s where s.job = 'player_days_since'), '-infinity'::date) as since,
    -- The last UTC day the rollup has seen to its end.
    (select (s.watermark at time zone 'UTC')::date - 1 from private.job_state s where s.job = 'player_days') as complete
),
players as (
  select x.user_id, min(x.first_seen_day) as cohort_day,
    coalesce((array_agg(x.arm order by x.day) filter (where x.arm is not null))[1], 'unknown') as arm
  from metrics.player_days x
  group by x.user_id
),
flagged as (
  select c.cohort_day, c.arm,
    exists (select 1 from metrics.player_days r where r.user_id = c.user_id and r.day = c.cohort_day + 1) as d1,
    exists (select 1 from metrics.player_days r where r.user_id = c.user_id and r.day = c.cohort_day + 7) as d7
  from players c
  cross join bounds b
  where c.cohort_day >= b.since
)
select
  f.cohort_day,
  case when grouping(f.arm) = 1 then 'all' else f.arm end as arm,
  count(*)::integer as cohort_size,
  count(*) < 30 as small_cohort,
  case when f.cohort_day + 1 <= max(b.complete) then (count(*) filter (where f.d1))::integer end as d1_players,
  case when f.cohort_day + 1 <= max(b.complete) then round((count(*) filter (where f.d1))::numeric / count(*), 3) end as d1,
  case when f.cohort_day + 7 <= max(b.complete) then (count(*) filter (where f.d7))::integer end as d7_players,
  case when f.cohort_day + 7 <= max(b.complete) then round((count(*) filter (where f.d7))::numeric / count(*), 3) end as d7
from flagged f
cross join bounds b
group by grouping sets ((f.cohort_day, f.arm), (f.cohort_day));

comment on view metrics.retention is 'Step 27: per first-seen UTC day (cohort) and arm, the cohort size and the share back exactly 1 and 7 days later (null until that day is over and rolled up). docs/metrics.md.';

create or replace view metrics.summary with (security_invoker = true) as
with bounds as (
  select (pg_catalog.now() at time zone 'UTC')::date - 7 as from_day, (pg_catalog.now() at time zone 'UTC')::date - 1 as to_day
),
week as (
  select x.* from metrics.player_days x cross join bounds b where x.day between b.from_day and b.to_day
),
r1 as (
  select sum(r.d1_players)::integer as back, sum(r.cohort_size)::integer as cohort
  from metrics.retention r cross join bounds b
  where r.arm = 'all' and r.d1 is not null and r.cohort_day + 1 between b.from_day and b.to_day
),
r7 as (
  select sum(r.d7_players)::integer as back, sum(r.cohort_size)::integer as cohort
  from metrics.retention r cross join bounds b
  where r.arm = 'all' and r.d7 is not null and r.cohort_day + 7 between b.from_day and b.to_day
)
select
  b.from_day,
  b.to_day,
  (select count(distinct w.user_id) from week w)::integer as players,
  (select count(distinct w.user_id) from week w where w.day = w.first_seen_day)::integer as new_players,
  (select round((percentile_cont(0.5) within group (order by w.first_play_seconds_min))::numeric, 1) from week w) as first_play_median_seconds,
  (select round((percentile_cont(0.75) within group (order by w.first_play_seconds_min))::numeric, 1) from week w) as first_play_p75_seconds,
  (select round((percentile_cont(0.5) within group (order by w.first_play_seconds_min))::numeric, 1) from week w where w.day = w.first_seen_day) as new_players_first_play_median_seconds,
  (select coalesce(sum(w.sessions), 0)::integer from week w) as sessions,
  (select round(sum(w.games_played)::numeric / nullif(sum(w.sessions), 0), 2) from week w) as games_per_session,
  (select round(sum(w.games_played)::numeric / nullif(sum(w.sessions), 0), 2) from week w where w.day = w.first_seen_day) as new_players_games_per_session,
  (select round(sum(w.holds)::numeric / nullif(sum(w.plays), 0), 3) from week w) as held_share,
  (select round(sum(w.quick_exits)::numeric / nullif(sum(w.plays), 0), 3) from week w) as quick_exit_share,
  (select round(r1.back::numeric / nullif(r1.cohort, 0), 3) from r1) as d1,
  (select coalesce(r1.cohort, 0) from r1) as d1_cohort,
  (select coalesce(r1.cohort, 0) < 30 from r1) as d1_small_cohort,
  (select round(r7.back::numeric / nullif(r7.cohort, 0), 3) from r7) as d7,
  (select coalesce(r7.cohort, 0) from r7) as d7_cohort,
  (select coalesce(r7.cohort, 0) < 30 from r7) as d7_small_cohort,
  (select s.watermark from private.job_state s where s.job = 'player_days') as rolled_until
from bounds b;

comment on view metrics.summary is 'Step 27: one row, the headline numbers of the last 7 complete UTC days (D1 and D7 of the cohorts whose day 1 or day 7 fell in them). docs/metrics.md.';

revoke all on table metrics.time_to_first_play from public, anon, authenticated;
revoke all on table metrics.games_per_session from public, anon, authenticated;
revoke all on table metrics.engagement from public, anon, authenticated;
revoke all on table metrics.retention from public, anon, authenticated;
revoke all on table metrics.summary from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The rollup's health, for the live check: statuses and times only.
-- ---------------------------------------------------------------------------------------------
create or replace function public.metrics_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_runs jsonb;
begin
  if auth.uid() is null then
    raise exception 'metrics_status needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('status', r.status, 'start', r.start_time, 'end', r.end_time) order by r.start_time desc), '[]'::jsonb)
    into v_runs
  from (
    select d.status, d.start_time, d.end_time
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname = 'sap-player-days' and d.status in ('succeeded', 'failed')
    order by d.start_time desc
    limit 3
  ) r;
  return jsonb_build_object(
    'v', 1,
    'now', pg_catalog.now(),
    'scheduled', exists (select 1 from cron.job j where j.jobname = 'sap-player-days' and j.active),
    'runs', v_runs,
    'rolled_until', (select s.watermark from private.job_state s where s.job = 'player_days')
  );
end;
$$;

comment on function public.metrics_status() is 'The player-days rollup''s last finished runs and how far it has rolled (step 27), for npm run check:supabase. Signed-in users only; no numbers.';

revoke all on function public.metrics_status() from public, anon;
grant execute on function public.metrics_status() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Delete my data: step 24's, plus the caller's player-days.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_reports integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Where the rollup starts, the schedule and the backfill.
-- ---------------------------------------------------------------------------------------------
-- The first UTC day whose raw events are all still kept: the day after the last retention cutoff
-- (any day, when retention never ran). Kept on a re-apply.
insert into private.job_state (job, watermark, ran_at, rows)
select 'player_days_since',
  coalesce(
    (select pg_catalog.date_trunc('day', s.watermark, 'UTC') + interval '1 day' from private.job_state s where s.job = 'event_retention'),
    '-infinity'::timestamptz
  ),
  now(), 0
on conflict (job) do nothing;

-- Hourly (UTC), after the hourly aggregation at :05. cron.schedule with a job name replaces that job.
select cron.schedule('sap-player-days', '12 * * * *', 'select private.rollup_player_days()');

-- The backfill: every raw event still kept (and, on a re-apply, whatever came since the last run).
select private.rollup_player_days() as player_days_written;
