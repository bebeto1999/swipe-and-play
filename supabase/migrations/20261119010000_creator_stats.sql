-- Step 39 (crstats): creator analytics per game. See docs/supabase.md "Creator stats" and docs/metrics.md
-- "Creator stats".
--
-- Idempotent (see the first migration). Needs the migrations of steps 23, 25, 26 and 35.
--
-- If quality is the creator's responsibility, the creator must see why a game sank: how many saw it, how
-- many tapped Play, how many held past 20 s, and the second most people left at. This file gives a
-- signed-in creator those numbers for THEIR OWN games only (games.submitted_by = the caller), counted from
-- the durable per-game aggregates, never from raw events and never per player:
--   1. event_hourly counts the preview watches and the sum of their watched shares (preview-watch ratio).
--   2. public.game_exit_hist: per game, UTC day and exit-second bucket (0-1, 1-2, 2-3, 3-5, 5-10, 10-20,
--      20-30, 30-60, 60+), how many runs the player left before the end ("exits") and how many ended at
--      game over ("overs"), from play-exit's exitSecond. No player ids. Kept for good (raw events go after
--      14 days); at most nine small rows per game and day.
--   3. private.aggregate_events_hourly (replaced): step 26's aggregation plus both of the above, over the
--      same window and watermark, so every event is counted exactly once and retention (which waits for
--      that watermark) can never delete an exit the histogram has not seen.
--   4. A one-time backfill of both from the raw events the aggregation had already counted (guarded by a
--      private.job_state row: re-applying the file adds nothing).
--   5. private.creator_game_stats(user, game, now): the last 7 and 28 UTC days (today included) of each of
--      the user's games: impressions, preview watches and the mean watched share, plays, Play taps (plays
--      minus replays) and the play rate, holds past 20 s and the hold rate, replays, quick exits under
--      5 s, returns of a played game and comebacks, likes and saves (net), the exit histogram. The small
--      numbers rule: a rate is null while the count it is a share of is under 20 (the client then says
--      "Not enough plays yet"). Hours and days before the game row was created never count (an id taken
--      again after a Delete my data cannot read the old game's numbers).
--   6. public.my_game_stats(p_id) and public.my_games_stats(): signed-in users (anonymous creators
--      included); rows only for the caller's own games, never anyone else's.
--
-- Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. Preview watches in the hourly aggregates.
-- ---------------------------------------------------------------------------------------------
alter table public.event_hourly add column if not exists preview_watches integer not null default 0;
alter table public.event_hourly add column if not exists preview_ratio_sum numeric(14, 3) not null default 0;
comment on column public.event_hourly.preview_watches is 'preview-watch events (step 39): a card''s preview ended (left, or Play)';
comment on column public.event_hourly.preview_ratio_sum is 'the sum of preview-watch ratio (0 to 1, the share of the preview watched; step 39): over preview_watches, the mean watched share';

-- ---------------------------------------------------------------------------------------------
-- 2. Where runs ended, per game, day and second bucket.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.game_exit_hist (
  game text not null,
  -- the UTC day of the run's end (the event's own time, clamped like event_hourly's hour)
  day date not null,
  -- the bucket's first whole second: 0, 1, 2, 3, 5, 10, 20, 30 or 60 (60 and over)
  bucket smallint not null check (bucket in (0, 1, 2, 3, 5, 10, 20, 30, 60)),
  -- play-exit with any reason but over: the player left the run before its end
  exits integer not null default 0,
  -- play-exit with reason over: the run reached game over
  overs integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game, day, bucket)
);

comment on table public.game_exit_hist is 'Step 39: how many runs of each game ended in each exit-second bucket per UTC day (left early, or game over), for the creator''s stats. Written by private.aggregate_events_hourly() only; no client reads it (public.my_game_stats does, for the game''s own creator). No player ids.';

alter table public.game_exit_hist enable row level security;
revoke all on table public.game_exit_hist from public, anon, authenticated;

-- The bucket of an exit second (null for none or a negative one).
create or replace function private.exit_bucket(p_second numeric)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select (case
    when p_second is null or p_second < 0 then null
    when p_second < 1 then 0
    when p_second < 2 then 1
    when p_second < 3 then 2
    when p_second < 5 then 3
    when p_second < 10 then 5
    when p_second < 20 then 10
    when p_second < 30 then 20
    when p_second < 60 then 30
    else 60
  end)::smallint
$$;

comment on function private.exit_bucket(numeric) is 'Step 39: the exit-second bucket of game_exit_hist (0, 1, 2, 3, 5, 10, 20, 30, 60).';

revoke all on function private.exit_bucket(numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The aggregation: step 26's, plus the preview watches and the exit histogram.
-- ---------------------------------------------------------------------------------------------
create or replace function private.aggregate_events_hourly(p_until timestamptz default now() - interval '2 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_rows integer := 0;
begin
  -- One run at a time.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.aggregate_events_hourly'));

  select s.watermark into v_from from private.job_state s where s.job = 'event_hourly';
  v_from := coalesce(v_from, '-infinity'::timestamptz);
  if p_until <= v_from then
    return 0;
  end if;

  with fresh as (
    select
      e.game,
      pg_catalog.date_trunc('hour', greatest(least(e.at, e.received_at), e.received_at - interval '30 days'), 'UTC') as hour,
      e.name,
      e.data,
      case when e.name = 'play-start' then
        exists (
          select 1 from public.events r
          where r.user_id = e.user_id and r.session = e.session and r.game = e.game
            and r.name = 'return' and r.data ->> 'played' = 'true'
        )
        and not exists (
          select 1 from public.events p
          where p.user_id = e.user_id and p.session = e.session and p.game = e.game
            and p.name = 'play-start' and (p.at, p.id) < (e.at, e.id)
        )
      else false end as comeback
    from public.events e
    where e.received_at > v_from
      and e.received_at <= p_until
      and e.game is not null
  ),
  counted as (
    select
      f.game,
      f.hour,
      count(*) filter (where f.name = 'impression') as impressions,
      count(*) filter (where f.name = 'impression' and f.data ->> 'slot' = 'explore') as explore_impressions,
      count(*) filter (where f.name = 'skip') as skips,
      count(*) filter (where f.name = 'skip' and f.data ->> 'under1s' = 'true') as quick_skips,
      count(*) filter (where f.name = 'play-start') as plays,
      count(*) filter (where f.name = 'hold-20s') as holds,
      count(*) filter (where f.name = 'play-exit' and f.data ->> 'swipeOutUnder5s' = 'true') as quick_exits,
      count(*) filter (where f.name = 'replay') as replays,
      coalesce(sum(
        case when pg_catalog.jsonb_typeof(f.data -> 'secondsPlayed') = 'number'
          then least(greatest((f.data ->> 'secondsPlayed')::numeric, 0), 86400)
        end
      ) filter (where f.name = 'play-exit'), 0) as play_seconds,
      count(*) filter (where f.name = 'return') as returns,
      count(*) filter (where f.name = 'return' and f.data ->> 'played' = 'true') as played_returns,
      count(*) filter (where f.comeback) as return_plays,
      count(*) filter (where f.name = 'like' and f.data ->> 'undo' is distinct from 'true') as likes,
      count(*) filter (where f.name = 'like' and f.data ->> 'undo' = 'true') as unlikes,
      count(*) filter (where f.name = 'save' and f.data ->> 'undo' is distinct from 'true') as saves,
      count(*) filter (where f.name = 'save' and f.data ->> 'undo' = 'true') as unsaves,
      count(*) filter (where f.name = 'share' and f.data ->> 'cancelled' is distinct from 'true') as shares,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'sent' and f.data ->> 'cancelled' is distinct from 'true') as challenges_sent,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'opened') as challenges_opened,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'beat') as challenge_beats,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'tied') as challenge_ties,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'missed') as challenge_misses,
      count(*) filter (where f.name = 'report') as reports,
      -- Step 39: the preview watches and the sum of their watched shares (a malformed ratio is not one).
      count(*) filter (where f.name = 'preview-watch' and pg_catalog.jsonb_typeof(f.data -> 'ratio') = 'number') as preview_watches,
      coalesce(sum(
        case when pg_catalog.jsonb_typeof(f.data -> 'ratio') = 'number'
          then least(greatest((f.data ->> 'ratio')::numeric, 0), 1)
        end
      ) filter (where f.name = 'preview-watch'), 0) as preview_ratio_sum,
      count(*) as events
    from fresh f
    group by f.game, f.hour
  )
  insert into public.event_hourly as h (
    game, hour, impressions, explore_impressions, skips, quick_skips, plays, holds, quick_exits, replays, play_seconds,
    returns, played_returns, return_plays, likes, unlikes, saves, unsaves, shares, challenges_sent, challenges_opened,
    challenge_beats, challenge_ties, challenge_misses, reports, preview_watches, preview_ratio_sum, events, updated_at
  )
  select
    c.game, c.hour, c.impressions, c.explore_impressions, c.skips, c.quick_skips, c.plays, c.holds, c.quick_exits, c.replays, c.play_seconds,
    c.returns, c.played_returns, c.return_plays, c.likes, c.unlikes, c.saves, c.unsaves, c.shares, c.challenges_sent, c.challenges_opened,
    c.challenge_beats, c.challenge_ties, c.challenge_misses, c.reports, c.preview_watches, c.preview_ratio_sum, c.events, pg_catalog.now()
  from counted c
  on conflict (game, hour) do update set
    impressions = h.impressions + excluded.impressions,
    explore_impressions = h.explore_impressions + excluded.explore_impressions,
    skips = h.skips + excluded.skips,
    quick_skips = h.quick_skips + excluded.quick_skips,
    plays = h.plays + excluded.plays,
    holds = h.holds + excluded.holds,
    quick_exits = h.quick_exits + excluded.quick_exits,
    replays = h.replays + excluded.replays,
    play_seconds = h.play_seconds + excluded.play_seconds,
    returns = h.returns + excluded.returns,
    played_returns = h.played_returns + excluded.played_returns,
    return_plays = h.return_plays + excluded.return_plays,
    likes = h.likes + excluded.likes,
    unlikes = h.unlikes + excluded.unlikes,
    saves = h.saves + excluded.saves,
    unsaves = h.unsaves + excluded.unsaves,
    shares = h.shares + excluded.shares,
    challenges_sent = h.challenges_sent + excluded.challenges_sent,
    challenges_opened = h.challenges_opened + excluded.challenges_opened,
    challenge_beats = h.challenge_beats + excluded.challenge_beats,
    challenge_ties = h.challenge_ties + excluded.challenge_ties,
    challenge_misses = h.challenge_misses + excluded.challenge_misses,
    reports = h.reports + excluded.reports,
    preview_watches = h.preview_watches + excluded.preview_watches,
    preview_ratio_sum = h.preview_ratio_sum + excluded.preview_ratio_sum,
    events = h.events + excluded.events,
    updated_at = pg_catalog.now();
  get diagnostics v_rows = row_count;

  -- Step 39: where the runs received in the same window ended (exitSecond; secondsPlayed when it is missing).
  insert into public.game_exit_hist as x (game, day, bucket, exits, overs, updated_at)
  select r.game, r.day, r.bucket, count(*) filter (where not r.over), count(*) filter (where r.over), pg_catalog.now()
  from (
    select
      e.game,
      (greatest(least(e.at, e.received_at), e.received_at - interval '30 days') at time zone 'UTC')::date as day,
      private.exit_bucket(case
        when pg_catalog.jsonb_typeof(e.data -> 'exitSecond') = 'number' then (e.data ->> 'exitSecond')::numeric
        when pg_catalog.jsonb_typeof(e.data -> 'secondsPlayed') = 'number' then (e.data ->> 'secondsPlayed')::numeric
      end) as bucket,
      coalesce(e.data ->> 'reason' = 'over', false) as over
    from public.events e
    where e.received_at > v_from
      and e.received_at <= p_until
      and e.game is not null
      and e.name = 'play-exit'
  ) r
  where r.bucket is not null
  group by r.game, r.day, r.bucket
  on conflict (game, day, bucket) do update set
    exits = x.exits + excluded.exits,
    overs = x.overs + excluded.overs,
    updated_at = pg_catalog.now();

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('event_hourly', p_until, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.aggregate_events_hourly(timestamptz) is 'Adds the events received since the last run to event_hourly and (step 39) game_exit_hist (pg_cron: hourly, and every 5 minutes before the scores); step 26 adds the returns of a played game and the comebacks, step 39 the preview watches. Returns the event_hourly rows written.';

revoke all on function private.aggregate_events_hourly(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The backfill: the raw events the aggregation already counted (up to its watermark), once.
-- ---------------------------------------------------------------------------------------------
do $backfill$
declare
  v_until timestamptz;
  v_exits integer := 0;
  v_previews integer := 0;
begin
  if exists (select 1 from private.job_state s where s.job = 'creator_stats_backfill') then
    return;
  end if;
  -- The aggregation's lock: its watermark cannot move under the backfill.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.aggregate_events_hourly'));
  select s.watermark into v_until from private.job_state s where s.job = 'event_hourly';

  if v_until is not null then
    insert into public.game_exit_hist as x (game, day, bucket, exits, overs, updated_at)
    select r.game, r.day, r.bucket, count(*) filter (where not r.over), count(*) filter (where r.over), pg_catalog.now()
    from (
      select
        e.game,
        (greatest(least(e.at, e.received_at), e.received_at - interval '30 days') at time zone 'UTC')::date as day,
        private.exit_bucket(case
          when pg_catalog.jsonb_typeof(e.data -> 'exitSecond') = 'number' then (e.data ->> 'exitSecond')::numeric
          when pg_catalog.jsonb_typeof(e.data -> 'secondsPlayed') = 'number' then (e.data ->> 'secondsPlayed')::numeric
        end) as bucket,
        coalesce(e.data ->> 'reason' = 'over', false) as over
      from public.events e
      where e.received_at <= v_until
        and e.game is not null
        and e.name = 'play-exit'
    ) r
    where r.bucket is not null
    group by r.game, r.day, r.bucket
    on conflict (game, day, bucket) do update set
      exits = x.exits + excluded.exits,
      overs = x.overs + excluded.overs,
      updated_at = pg_catalog.now();
    get diagnostics v_exits = row_count;

    update public.event_hourly h
    set preview_watches = h.preview_watches + p.watches,
        preview_ratio_sum = h.preview_ratio_sum + p.ratio_sum
    from (
      select
        e.game,
        pg_catalog.date_trunc('hour', greatest(least(e.at, e.received_at), e.received_at - interval '30 days'), 'UTC') as hour,
        count(*) as watches,
        sum(least(greatest((e.data ->> 'ratio')::numeric, 0), 1)) as ratio_sum
      from public.events e
      where e.received_at <= v_until
        and e.game is not null
        and e.name = 'preview-watch'
        and pg_catalog.jsonb_typeof(e.data -> 'ratio') = 'number'
      group by 1, 2
    ) p
    where h.game = p.game and h.hour = p.hour;
    get diagnostics v_previews = row_count;
  end if;

  insert into private.job_state (job, watermark, ran_at, rows)
  values ('creator_stats_backfill', coalesce(v_until, pg_catalog.now()), pg_catalog.now(), v_exits + v_previews);
end
$backfill$;

-- ---------------------------------------------------------------------------------------------
-- 5. The numbers of a user's games, the last 7 and 28 UTC days (today included).
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_game_stats(p_user uuid, p_game text default null, p_now timestamptz default now())
returns table (
  game text, title text, status text, days integer, since date,
  impressions integer, preview_watches integer, preview_ratio double precision,
  plays integer, play_taps integer, play_rate double precision,
  holds integer, hold_rate double precision,
  replays integer, replay_rate double precision,
  quick_exits integer, quick_exit_rate double precision,
  played_returns integer, comebacks integer, comeback_rate double precision,
  likes integer, saves integer,
  exits jsonb, small_sample boolean, min_sample integer, counted_until timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with k as (
    -- The small numbers rule: a rate shows only once the count it is a share of reaches this.
    select 20 as min_sample, (p_now at time zone 'UTC')::date as today
  ),
  mine as (
    select g.id, g.title, g.status, g.created_at, g.updated_at
    from public.games g
    where p_user is not null
      and g.submitted_by = p_user
      and (p_game is null or g.id = p_game)
  ),
  spans as (
    select m.id, m.title, m.status, m.updated_at, w.days,
      greatest(k.today - (w.days - 1), (m.created_at at time zone 'UTC')::date) as since
    from mine m cross join k cross join (values (7), (28)) as w(days)
  ),
  hourly as (
    select s.id, s.days,
      coalesce(sum(h.impressions), 0) as impressions,
      coalesce(sum(h.preview_watches), 0) as preview_watches,
      coalesce(sum(h.preview_ratio_sum), 0) as preview_ratio_sum,
      coalesce(sum(h.plays), 0) as plays,
      coalesce(sum(h.holds), 0) as holds,
      coalesce(sum(h.replays), 0) as replays,
      coalesce(sum(h.quick_exits), 0) as quick_exits,
      coalesce(sum(h.played_returns), 0) as played_returns,
      coalesce(sum(h.return_plays), 0) as comebacks,
      coalesce(sum(h.likes), 0) - coalesce(sum(h.unlikes), 0) as likes,
      coalesce(sum(h.saves), 0) - coalesce(sum(h.unsaves), 0) as saves
    from spans s
    left join public.event_hourly h
      on h.game = s.id
      and h.hour >= (s.since::timestamp at time zone 'UTC')
      and h.hour <= p_now
    group by s.id, s.days
  ),
  buckets as (
    select s.id, s.days, b.bucket, b.upto,
      coalesce(sum(x.exits), 0) as left_runs,
      coalesce(sum(x.overs), 0) as over_runs
    from spans s
    cross join k
    cross join (values (0, 1), (1, 2), (2, 3), (3, 5), (5, 10), (10, 20), (20, 30), (30, 60), (60, null)) as b(bucket, upto)
    left join public.game_exit_hist x
      on x.game = s.id
      and x.bucket = b.bucket
      and x.day >= s.since
      and x.day <= k.today
    group by s.id, s.days, b.bucket, b.upto
  ),
  hist as (
    select b.id, b.days,
      pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('from', b.bucket, 'to', b.upto, 'left', b.left_runs, 'over', b.over_runs) order by b.bucket) as exits
    from buckets b
    group by b.id, b.days
  )
  select
    s.id, s.title, s.status, s.days, s.since,
    h.impressions::integer,
    h.preview_watches::integer,
    case when h.preview_watches >= k.min_sample then round(h.preview_ratio_sum / h.preview_watches, 3)::double precision end,
    h.plays::integer,
    greatest(h.plays - h.replays, 0)::integer,
    case when h.impressions >= k.min_sample then round(least(greatest(h.plays - h.replays, 0)::numeric / h.impressions, 1), 3)::double precision end,
    h.holds::integer,
    case when h.plays >= k.min_sample then round(least(h.holds::numeric / h.plays, 1), 3)::double precision end,
    h.replays::integer,
    case when h.plays >= k.min_sample then round(least(h.replays::numeric / h.plays, 1), 3)::double precision end,
    h.quick_exits::integer,
    case when h.plays >= k.min_sample then round(least(h.quick_exits::numeric / h.plays, 1), 3)::double precision end,
    h.played_returns::integer,
    h.comebacks::integer,
    case when h.played_returns >= k.min_sample then round(least(h.comebacks::numeric / h.played_returns, 1), 3)::double precision end,
    greatest(h.likes, 0)::integer,
    greatest(h.saves, 0)::integer,
    x.exits,
    h.impressions < k.min_sample,
    k.min_sample,
    (select s2.watermark from private.job_state s2 where s2.job = 'event_hourly')
  from spans s
  cross join k
  join hourly h on h.id = s.id and h.days = s.days
  join hist x on x.id = s.id and x.days = s.days
  order by s.updated_at desc, s.id, s.days
$$;

comment on function private.creator_game_stats(uuid, text, timestamptz) is 'Step 39: the last 7 and 28 UTC days of each of p_user''s games (all, or p_game), from event_hourly and game_exit_hist; rates null under 20 of their base. Server only: public.my_game_stats and my_games_stats call it for the caller.';

revoke all on function private.creator_game_stats(uuid, text, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The caller's own games, nobody else's.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_game_stats(p_id text)
returns table (
  game text, title text, status text, days integer, since date,
  impressions integer, preview_watches integer, preview_ratio double precision,
  plays integer, play_taps integer, play_rate double precision,
  holds integer, hold_rate double precision,
  replays integer, replay_rate double precision,
  quick_exits integer, quick_exit_rate double precision,
  played_returns integer, comebacks integer, comeback_rate double precision,
  likes integer, saves integer,
  exits jsonb, small_sample boolean, min_sample integer, counted_until timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'my_game_stats needs a signed-in user' using errcode = '42501';
  end if;
  if p_id is null then
    return;
  end if;
  return query select * from private.creator_game_stats(v_user, p_id, pg_catalog.now());
end;
$$;

comment on function public.my_game_stats(text) is 'Step 39: the caller''s numbers for one of its own games (two rows: the last 7 and 28 days); no rows for a game it did not send.';

revoke all on function public.my_game_stats(text) from public, anon;
grant execute on function public.my_game_stats(text) to authenticated;

create or replace function public.my_games_stats()
returns table (
  game text, title text, status text, days integer, since date,
  impressions integer, preview_watches integer, preview_ratio double precision,
  plays integer, play_taps integer, play_rate double precision,
  holds integer, hold_rate double precision,
  replays integer, replay_rate double precision,
  quick_exits integer, quick_exit_rate double precision,
  played_returns integer, comebacks integer, comeback_rate double precision,
  likes integer, saves integer,
  exits jsonb, small_sample boolean, min_sample integer, counted_until timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'my_games_stats needs a signed-in user' using errcode = '42501';
  end if;
  return query select * from private.creator_game_stats(v_user, null, pg_catalog.now());
end;
$$;

comment on function public.my_games_stats() is 'Step 39: the caller''s numbers for each of its own games (two rows each: the last 7 and 28 days).';

revoke all on function public.my_games_stats() from public, anon;
grant execute on function public.my_games_stats() to authenticated;
