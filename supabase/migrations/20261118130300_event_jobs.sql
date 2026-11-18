-- Step 23 (b8nb7q2): the hourly aggregation and the 14-day retention of raw events, on pg_cron.
-- See docs/supabase.md.
--
-- Idempotent (see the first migration). Needs 20261118130100_events.sql.
--
-- Both jobs are SQL functions in the "private" schema (not exposed by the Data API), security
-- definer with an empty search_path (every name is schema-qualified), run by pg_cron as postgres.

create extension if not exists pg_cron with schema pg_catalog;

-- Where each job got to.
create table if not exists private.job_state (
  job text primary key,
  -- aggregate: every event received up to this time is counted in event_hourly
  watermark timestamptz not null,
  ran_at timestamptz not null default now(),
  -- rows the last run wrote or deleted
  rows integer not null default 0
);

-- Not exposed by the API anyway; RLS on with no policy keeps every client out all the same.
alter table private.job_state enable row level security;
revoke all on table private.job_state from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Hourly aggregation. Each run counts the events RECEIVED since the last run (up to "p_until", two
-- minutes ago by default, so an insert still committing is not skipped) and ADDS them to their
-- (game, hour) rows: every event is counted exactly once, a late event (a phone that was offline)
-- lands in the hour it happened, and nothing depends on the raw rows still being there. The hour is
-- the event's own time in UTC, never later than when it was received and never more than 30 days
-- before (a wrong device clock). App-level events (no game) are not aggregated. Numbers in "data"
-- are read only when they are numbers, so a malformed payload cannot stop the job.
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
      e.data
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
      count(*) as events
    from fresh f
    group by f.game, f.hour
  )
  insert into public.event_hourly as h (
    game, hour, impressions, skips, quick_skips, plays, holds, quick_exits, replays, play_seconds,
    returns, likes, unlikes, saves, unsaves, shares, challenges_sent, challenges_opened,
    challenge_beats, challenge_ties, challenge_misses, reports, events, updated_at
  )
  select
    c.game, c.hour, c.impressions, c.skips, c.quick_skips, c.plays, c.holds, c.quick_exits, c.replays, c.play_seconds,
    c.returns, c.likes, c.unlikes, c.saves, c.unsaves, c.shares, c.challenges_sent, c.challenges_opened,
    c.challenge_beats, c.challenge_ties, c.challenge_misses, c.reports, c.events, pg_catalog.now()
  from counted c
  on conflict (game, hour) do update set
    impressions = h.impressions + excluded.impressions,
    skips = h.skips + excluded.skips,
    quick_skips = h.quick_skips + excluded.quick_skips,
    plays = h.plays + excluded.plays,
    holds = h.holds + excluded.holds,
    quick_exits = h.quick_exits + excluded.quick_exits,
    replays = h.replays + excluded.replays,
    play_seconds = h.play_seconds + excluded.play_seconds,
    returns = h.returns + excluded.returns,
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
    events = h.events + excluded.events,
    updated_at = pg_catalog.now();
  get diagnostics v_rows = row_count;

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('event_hourly', p_until, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.aggregate_events_hourly(timestamptz) is 'Adds the events received since the last run to event_hourly (pg_cron, hourly). Returns the rows written.';

-- ---------------------------------------------------------------------------------------------
-- Retention: raw events received more than "p_keep" ago (14 days) are deleted, but never one the
-- hourly job has not counted yet. Returns how many were deleted.
-- ---------------------------------------------------------------------------------------------
create or replace function private.delete_old_events(p_keep interval default interval '14 days')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counted timestamptz;
  v_rows integer := 0;
begin
  select s.watermark into v_counted from private.job_state s where s.job = 'event_hourly';
  if v_counted is null then
    return 0;
  end if;

  delete from public.events e
  where e.received_at < pg_catalog.now() - p_keep
    and e.received_at <= v_counted;
  get diagnostics v_rows = row_count;

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('event_retention', pg_catalog.now() - p_keep, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.delete_old_events(interval) is 'Deletes raw events older than p_keep (14 days) that the hourly job has counted (pg_cron, daily).';

revoke all on function private.aggregate_events_hourly(timestamptz) from public, anon, authenticated;
revoke all on function private.delete_old_events(interval) from public, anon, authenticated;

-- The schedules (UTC). cron.schedule with a job name replaces that job, so this is idempotent.
select cron.schedule('sap-event-hourly', '5 * * * *', 'select private.aggregate_events_hourly()');
select cron.schedule('sap-event-retention', '17 3 * * *', 'select private.delete_old_events()');
-- pg_cron keeps a row per run: keep a week of them.
select cron.schedule('sap-cron-history', '27 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
