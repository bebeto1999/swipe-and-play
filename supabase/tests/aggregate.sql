-- Step 23: the hourly aggregation and the 14-day retention. Run in the SQL editor of the DEV project
-- (snlqgkthdmxovzfccoko) after the four migrations. Never on prod.
--
-- One DO block: it makes a user and fixture events, runs private.aggregate_events_hourly() and
-- checks the hourly rows it wrote, runs it again (nothing is counted twice), then checks
-- private.delete_old_events(). The block ALWAYS ends with an error on purpose, so nothing it made
-- (fixtures, aggregates, the jobs' watermarks, deleted rows) is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_user uuid := gen_random_uuid();
  v_now timestamptz := now();
  v_hour timestamptz := date_trunc('hour', now(), 'UTC') - interval '3 hours';
  v_recv timestamptz := now() - interval '1 minute';
  v_row public.event_hourly%rowtype;
  v_rows integer;
  n bigint;
  passed text[] := '{}';
  ev constant text := 'sqltest-agg';
begin
  insert into auth.users (id, aud, role, is_anonymous) values (v_user, 'authenticated', 'authenticated', true);
  insert into public.profiles (id, former_guest_id, kind) values (v_user, 'guestAgg', 'anon');

  -- Fixture events for one game in one hour (the hour three hours ago), received a minute ago.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestAg' || lpad(i::text, 3, '0'), v_user, 1, v_hour + make_interval(mins => i), v_recv, 'guestAgg', 'sessAgg1', ev, 'tap-timing', x.name, x.data::jsonb
  from (values
    (1, 'impression', '{"position": 0}'),
    (2, 'impression', '{"position": 3, "warm": true}'),
    (3, 'impression', '{"position": 7}'),
    (4, 'skip', '{"seconds": 0.4, "under1s": true}'),
    (5, 'skip', '{"seconds": 6.2}'),
    (6, 'play-start', '{}'),
    (7, 'play-start', '{}'),
    (8, 'hold-20s', '{}'),
    (9, 'play-exit', '{"reason": "swipe", "secondsPlayed": 3.5, "exitSecond": 3, "swipeOutUnder5s": true}'),
    (10, 'play-exit', '{"reason": "over", "secondsPlayed": 25.2, "exitSecond": 25, "score": 12, "heldPast20s": true}'),
    (11, 'play-exit', '{"reason": "over", "secondsPlayed": "not a number", "exitSecond": 1}'),
    (12, 'replay', '{}'),
    (13, 'return', '{"daysSince": 2}'),
    (14, 'like', '{}'),
    (15, 'like', '{"undo": true}'),
    (16, 'save', '{}'),
    (17, 'share', '{"via": "link"}'),
    (18, 'share', '{"via": "native", "cancelled": true}'),
    (19, 'challenge', '{"act": "sent", "target": 10, "via": "link"}'),
    (20, 'challenge', '{"act": "opened", "target": 10}'),
    (21, 'challenge', '{"act": "beat", "target": 10, "score": 12}'),
    (22, 'challenge', '{"act": "missed", "target": 10, "score": 3}'),
    (23, 'report', '{"reason": "broken"}'),
    (24, 'score', '{"score": 12}')
  ) as x(i, name, data);

  -- The same game in the next hour; an app-level event (no game, never aggregated); a device clock
  -- a day ahead (lands in the hour it was received); a clock 90 days behind (clamped to 30 days).
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestAg101', v_user, 1, v_hour + interval '70 minutes', v_recv, 'guestAgg', 'sessAgg1', ev, 'tap-timing', 'impression', '{"position": 1}'),
    ('sqltestAg102', v_user, 1, v_hour + interval '5 minutes', v_recv, 'guestAgg', 'sessAgg1', null, null, 'app-open', '{"visit": "first"}'),
    ('sqltestAg103', v_user, 1, v_now + interval '1 day', v_recv, 'guestAgg', 'sessAgg1', 'sqltest-agg-ahead', 'tap-timing', 'impression', '{"position": 0}'),
    ('sqltestAg104', v_user, 1, v_now - interval '90 days', v_recv, 'guestAgg', 'sessAgg1', 'sqltest-agg-behind', 'tap-timing', 'impression', '{"position": 0}');

  -- Run 1: everything received up to now is counted.
  perform private.aggregate_events_hourly(v_now);

  select * into v_row from public.event_hourly where game = ev and hour = v_hour;
  if not found then
    raise exception 'FAIL: no event_hourly row for % at %', ev, v_hour;
  end if;
  if (v_row.impressions, v_row.skips, v_row.quick_skips, v_row.plays, v_row.holds, v_row.quick_exits, v_row.replays, v_row.play_seconds,
      v_row.returns, v_row.likes, v_row.unlikes, v_row.saves, v_row.unsaves, v_row.shares, v_row.challenges_sent, v_row.challenges_opened,
      v_row.challenge_beats, v_row.challenge_ties, v_row.challenge_misses, v_row.reports, v_row.events)
     is distinct from (3, 2, 1, 2, 1, 1, 1, 28.7::numeric, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 24) then
    raise exception 'FAIL: the hourly row is %', row_to_json(v_row);
  end if;
  passed := passed || 'the hourly row counts every signal of the fixture events'::text;

  select count(*) into n from public.event_hourly where game = ev and hour = v_hour + interval '1 hour' and impressions = 1 and events = 1;
  if n <> 1 then raise exception 'FAIL: the next hour''s row is missing or wrong'; end if;
  passed := passed || 'an event in the next hour gets its own row'::text;

  select count(*) into n from public.event_hourly where game = 'sqltest-agg-ahead' and hour = date_trunc('hour', v_recv, 'UTC');
  if n <> 1 then raise exception 'FAIL: an event from a clock ahead is not in the hour it was received'; end if;
  passed := passed || 'a clock ahead lands in the hour the event was received'::text;

  select count(*) into n from public.event_hourly where game = 'sqltest-agg-behind' and hour = date_trunc('hour', v_recv - interval '30 days', 'UTC');
  if n <> 1 then raise exception 'FAIL: an event from a clock far behind is not clamped to 30 days'; end if;
  passed := passed || 'a clock far behind is clamped to 30 days'::text;

  select watermark into v_now from private.job_state where job = 'event_hourly';
  if v_now is distinct from now() then raise exception 'FAIL: the watermark is %', v_now; end if;
  passed := passed || 'the watermark moved to the end of the run'::text;

  -- Run 2: nothing new, nothing counted twice.
  v_rows := private.aggregate_events_hourly(now());
  select events into n from public.event_hourly where game = ev and hour = v_hour;
  if v_rows <> 0 or n <> 24 then raise exception 'FAIL: a second run changed the counts (% rows, % events)', v_rows, n; end if;
  passed := passed || 'a second run counts nothing twice'::text;

  -- Retention: 15 days old goes, 13 days old stays, a fixture from a minute ago stays.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestOld15', v_user, 1, now() - interval '15 days', now() - interval '15 days', 'guestAgg', 'sessAgg1', ev, 'tap-timing', 'impression', '{"position": 0}'),
    ('sqltestOld13', v_user, 1, now() - interval '13 days', now() - interval '13 days', 'guestAgg', 'sessAgg1', ev, 'tap-timing', 'impression', '{"position": 0}');
  v_rows := private.delete_old_events();
  if exists (select 1 from public.events where id = 'sqltestOld15') then raise exception 'FAIL: a 15-day-old event was kept'; end if;
  if not exists (select 1 from public.events where id = 'sqltestOld13') then raise exception 'FAIL: a 13-day-old event was deleted'; end if;
  if not exists (select 1 from public.events where id = 'sqltestAg001') then raise exception 'FAIL: a fresh event was deleted'; end if;
  passed := passed || format('retention deletes events older than 14 days only (%s deleted in this run)', v_rows);

  -- The schedules exist.
  select count(*) into n from cron.job where jobname in ('sap-event-hourly', 'sap-event-retention', 'sap-cron-history') and active;
  if n <> 3 then raise exception 'FAIL: % of the 3 cron jobs are scheduled and active', n; end if;
  passed := passed || 'the three pg_cron jobs are scheduled'::text;

  raise exception 'PASS: all % aggregation checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
