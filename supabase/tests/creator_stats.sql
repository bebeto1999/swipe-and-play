-- Step 39: creator stats per game (my_game_stats, my_games_stats, game_exit_hist). Run in the SQL editor of
-- the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it makes three players (two anonymous creators and an account with no game), their games
-- (published, in review, one created three days ago) and a catalog game, writes durable aggregates for
-- them (event_hourly rows and game_exit_hist rows two, ten and forty days ago) and raw events for the
-- hourly job, then calls the functions AS those players (the "authenticated" role with their JWT claims,
-- as PostgREST does), checking: a request without a session calls neither function; a creator gets rows
-- for its own games only (never another creator's, never a catalog game's); the funnel numbers and rates
-- of the last 7 and 28 days from the fixture aggregates (nothing older, nothing before the game's row was
-- made); the exit histogram's nine buckets; the small numbers rule (a rate is null under 20 of its base);
-- a game with no data comes back well formed (zeros, nine empty buckets, no rates); the hourly job fills
-- game_exit_hist and the preview watches from play-exit and preview-watch events, and a second run adds
-- nothing; no client reads game_exit_hist or calls the private functions; the backfill ran once. The block
-- ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with
-- "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  v_now timestamptz := now();
  v_today date := (now() at time zone 'UTC')::date;
  v_hour timestamptz := date_trunc('hour', now(), 'UTC');
  v_recv timestamptz := now() - interval '1 minute';
  v_result jsonb;
  v_week jsonb;
  v_month jsonb;
  v_before jsonb;
  v_rows integer;
  v_day date;
  n bigint;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- The rows of one stats call, as a jsonb array.
  create function pg_temp.stats(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$
    select pg_temp.call(p_admin, p_user, true, case when p_game is null
      then 'select coalesce(jsonb_agg(to_jsonb(s)), ''[]'') from public.my_games_stats() s'
      else format('select coalesce(jsonb_agg(to_jsonb(s)), ''[]'') from public.my_game_stats(%L) s', p_game) end)
  $f$;
  -- One window's row of a game in such an array.
  create function pg_temp.pick(p_rows jsonb, p_game text, p_days integer)
  returns jsonb language sql as $f$
    select r from jsonb_array_elements(p_rows) r where r ->> 'game' = p_game and (r ->> 'days')::integer = p_days
  $f$;
  -- A bucket of a row's histogram: [left, over].
  create function pg_temp.bucket(p_row jsonb, p_from integer)
  returns text language sql as $f$
    select concat_ws('/', b ->> 'left', b ->> 'over') from jsonb_array_elements(p_row -> 'exits') b where (b ->> 'from')::integer = p_from
  $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', x.anon from (values (a, true), (b, true), (c, false)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind)
  values (a, 'guestStatsA', 'anon'), (b, 'guestStatsB', 'anon'), (c, 'guestStatsC', 'account');

  -- The games: a's published s1 and in-review s2, a's s4 made three days ago, b's published s3, a catalog game.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status, submitted_by, created_at)
  values
    ('sqltest-s1', 'engine', 'runner', 'Stats Run', 'a guest', 'runner', '{}', 'short', '{"id": "sqltest-s1"}', 'published', a, now() - interval '60 days'),
    ('sqltest-s2', 'engine', 'runner', 'Stats Draft', 'a guest', 'runner', '{}', 'short', '{"id": "sqltest-s2"}', 'review', a, now() - interval '60 days'),
    ('sqltest-s3', 'engine', 'flick', 'Other Puck', 'a guest', 'physics', '{}', 'short', '{"id": "sqltest-s3"}', 'published', b, now() - interval '60 days'),
    ('sqltest-s4', 'engine', 'runner', 'New Run', 'a guest', 'runner', '{}', 'short', '{"id": "sqltest-s4"}', 'published', a, now() - interval '3 days'),
    ('sqltest-scat', 'engine', 'runner', 'Catalog', 'SQL test', 'runner', '{}', 'short', '{"id": "sqltest-scat"}', 'published', null, now() - interval '60 days');

  -- Durable aggregates: two days ago (both windows), ten days ago (28 only), forty days ago (neither).
  insert into public.event_hourly (game, hour, impressions, plays, replays, holds, quick_exits, played_returns, return_plays, likes, unlikes, saves, unsaves, preview_watches, preview_ratio_sum)
  values
    ('sqltest-s1', v_hour - interval '2 days', 30, 18, 3, 6, 4, 5, 2, 4, 1, 2, 0, 25, 15.0),
    ('sqltest-s1', v_hour - interval '10 days', 50, 30, 5, 15, 2, 20, 8, 1, 0, 1, 3, 15, 4.5),
    ('sqltest-s1', v_hour - interval '40 days', 1000, 900, 0, 900, 0, 900, 900, 900, 0, 900, 0, 900, 900),
    ('sqltest-s2', v_hour - interval '2 days', 5, 3, 0, 1, 1, 0, 0, 0, 0, 0, 0, 5, 2.0),
    ('sqltest-s3', v_hour - interval '2 days', 70, 40, 0, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ('sqltest-s4', v_hour - interval '10 days', 500, 500, 0, 500, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ('sqltest-s4', v_hour - interval '1 day', 21, 4, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ('sqltest-scat', v_hour - interval '2 days', 999, 999, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  insert into public.game_exit_hist (game, day, bucket, exits, overs)
  values
    ('sqltest-s1', v_today - 2, 0, 9, 1),
    ('sqltest-s1', v_today - 2, 2, 3, 0),
    ('sqltest-s1', v_today - 10, 0, 5, 0),
    ('sqltest-s1', v_today - 10, 60, 0, 2),
    ('sqltest-s1', v_today - 40, 1, 100, 100),
    ('sqltest-s3', v_today - 2, 5, 7, 0);

  -- 1. No session: neither function.
  perform set_config('role', 'anon', true);
  begin
    perform public.my_game_stats('sqltest-s1');
    raise exception 'FAIL: a request without a session called my_game_stats' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.my_games_stats();
    raise exception 'FAIL: a request without a session called my_games_stats' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  passed := passed || 'a request without a session can call neither my_game_stats nor my_games_stats'::text;

  -- 2. Own games only.
  v_result := pg_temp.stats(v_admin, a, null);
  if jsonb_typeof(v_result) <> 'array' or jsonb_array_length(v_result) <> 6
    or (select array_agg(distinct r ->> 'game' order by r ->> 'game') from jsonb_array_elements(v_result) r) <> array['sqltest-s1', 'sqltest-s2', 'sqltest-s4'] then
    raise exception 'FAIL: my_games_stats for the creator: %', v_result;
  end if;
  v_result := pg_temp.stats(v_admin, b, 'sqltest-s1');
  if v_result <> '[]'::jsonb then
    raise exception 'FAIL: another creator read a game''s numbers: %', v_result;
  end if;
  v_result := pg_temp.stats(v_admin, a, 'sqltest-s3');
  if v_result <> '[]'::jsonb then
    raise exception 'FAIL: a creator read another creator''s game: %', v_result;
  end if;
  v_result := pg_temp.stats(v_admin, a, 'sqltest-scat');
  if v_result <> '[]'::jsonb then
    raise exception 'FAIL: a creator read a catalog game''s numbers: %', v_result;
  end if;
  v_result := pg_temp.stats(v_admin, b, null);
  if jsonb_array_length(v_result) <> 2 or exists (select 1 from jsonb_array_elements(v_result) r where r ->> 'game' <> 'sqltest-s3') then
    raise exception 'FAIL: the second creator''s games: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, c, false, 'select coalesce(jsonb_agg(to_jsonb(s)), ''[]'') from public.my_games_stats() s');
  if v_result <> '[]'::jsonb then
    raise exception 'FAIL: a player with no game got rows: %', v_result;
  end if;
  v_result := pg_temp.stats(v_admin, a, null);
  if (select count(*) from jsonb_array_elements(v_result) r where r ->> 'game' = 'sqltest-s1' and (r ->> 'days')::integer in (7, 28)) <> 2 then
    raise exception 'FAIL: one row per window: %', v_result;
  end if;
  passed := passed || 'a creator gets one row per window (7 and 28 days) for each of its own games and none for another creator''s, a catalog game or a player with no game'::text;

  -- 3. The funnel of the last 7 days (the aggregates two days ago only).
  v_result := pg_temp.stats(v_admin, a, 'sqltest-s1');
  v_week := pg_temp.pick(v_result, 'sqltest-s1', 7);
  v_month := pg_temp.pick(v_result, 'sqltest-s1', 28);
  if (v_week ->> 'title', v_week ->> 'status', (v_week ->> 'since')::date, (v_week ->> 'impressions')::integer, (v_week ->> 'plays')::integer, (v_week ->> 'play_taps')::integer,
      (v_week ->> 'play_rate')::numeric, (v_week ->> 'holds')::integer, (v_week ->> 'replays')::integer, (v_week ->> 'quick_exits')::integer,
      (v_week ->> 'played_returns')::integer, (v_week ->> 'comebacks')::integer, (v_week ->> 'likes')::integer, (v_week ->> 'saves')::integer,
      (v_week ->> 'preview_watches')::integer, (v_week ->> 'preview_ratio')::numeric, (v_week ->> 'small_sample')::boolean, (v_week ->> 'min_sample')::integer)
    is distinct from ('Stats Run', 'published', v_today - 6, 30, 18, 15, 0.5, 6, 3, 4, 5, 2, 3, 2, 25, 0.6, false, 20) then
    raise exception 'FAIL: the 7-day numbers: %', v_week;
  end if;
  passed := passed || 'the last 7 days: 30 impressions, 15 Play taps (plays minus replays) at a play rate of 0.5, 6 holds, 3 replays, 4 quick exits, likes and saves net of take-backs, a mean preview share of 0.6 over 25 watches; nothing older'::text;

  -- 4. The last 28 days (two and ten days ago; forty days ago never counts).
  if ((v_month ->> 'since')::date, (v_month ->> 'impressions')::integer, (v_month ->> 'plays')::integer, (v_month ->> 'play_taps')::integer, (v_month ->> 'play_rate')::numeric,
      (v_month ->> 'holds')::integer, (v_month ->> 'hold_rate')::numeric, (v_month ->> 'replay_rate')::numeric, (v_month ->> 'quick_exit_rate')::numeric,
      (v_month ->> 'played_returns')::integer, (v_month ->> 'comebacks')::integer, (v_month ->> 'comeback_rate')::numeric,
      (v_month ->> 'likes')::integer, (v_month ->> 'saves')::integer, (v_month ->> 'preview_watches')::integer, (v_month ->> 'preview_ratio')::numeric)
    is distinct from (v_today - 27, 80, 48, 40, 0.5, 21, 0.438, 0.167, 0.125, 25, 10, 0.4, 4, 0, 40, 0.488) then
    raise exception 'FAIL: the 28-day numbers: %', v_month;
  end if;
  passed := passed || 'the last 28 days: 80 impressions, 40 taps (0.5), holds 21 of 48 plays (0.438), replays 0.167, quick exits 0.125, comebacks 10 of 25 returns (0.4), saves never below 0, preview share 0.488; the hit forty days ago is left out'::text;

  -- 5. The small numbers rule: a rate is null while its base is under 20.
  if v_week -> 'hold_rate' <> 'null'::jsonb or v_week -> 'replay_rate' <> 'null'::jsonb or v_week -> 'quick_exit_rate' <> 'null'::jsonb or v_week -> 'comeback_rate' <> 'null'::jsonb then
    raise exception 'FAIL: rates over 18 plays or 5 returns were given: %', v_week;
  end if;
  v_result := pg_temp.pick(pg_temp.stats(v_admin, a, 'sqltest-s2'), 'sqltest-s2', 28);
  if (v_result ->> 'status', (v_result ->> 'impressions')::integer, (v_result ->> 'small_sample')::boolean) is distinct from ('review', 5, true)
    or v_result -> 'play_rate' <> 'null'::jsonb or v_result -> 'hold_rate' <> 'null'::jsonb or v_result -> 'preview_ratio' <> 'null'::jsonb then
    raise exception 'FAIL: 5 impressions gave rates: %', v_result;
  end if;
  passed := passed || 'the small numbers rule: under 20 impressions, plays, returns or watches the rate over them is null (and under 20 impressions small_sample is true), the counts still given'::text;

  -- 6. The exit histogram: nine buckets in order, each window its own days.
  if jsonb_array_length(v_week -> 'exits') <> 9
    or (select string_agg(concat_ws('-', q.v ->> 'from', coalesce(q.v ->> 'to', '')), ',' order by q.i) from jsonb_array_elements(v_week -> 'exits') with ordinality as q(v, i))
      <> '0-1,1-2,2-3,3-5,5-10,10-20,20-30,30-60,60-' then
    raise exception 'FAIL: the buckets: %', v_week -> 'exits';
  end if;
  if (pg_temp.bucket(v_week, 0), pg_temp.bucket(v_week, 1), pg_temp.bucket(v_week, 2), pg_temp.bucket(v_week, 60)) is distinct from ('9/1', '0/0', '3/0', '0/0')
    or (pg_temp.bucket(v_month, 0), pg_temp.bucket(v_month, 1), pg_temp.bucket(v_month, 2), pg_temp.bucket(v_month, 60)) is distinct from ('14/1', '0/0', '3/0', '0/2') then
    raise exception 'FAIL: the histogram: % / %', v_week -> 'exits', v_month -> 'exits';
  end if;
  passed := passed || 'the exit histogram: nine buckets 0-1 to 60+, runs left early and game overs per bucket, 7 days 9 + 3 left, 28 days 14 + 3 left and 3 game overs; forty days ago left out'::text;

  -- 7. A game counts from the day its row was made; a game with no data is well formed.
  v_result := pg_temp.stats(v_admin, a, 'sqltest-s4');
  v_week := pg_temp.pick(v_result, 'sqltest-s4', 28);
  if ((v_week ->> 'since')::date, (v_week ->> 'impressions')::integer, (v_week ->> 'plays')::integer, (v_week ->> 'play_rate')::numeric)
    is distinct from (((now() - interval '3 days') at time zone 'UTC')::date, 21, 4, 0.19) then
    raise exception 'FAIL: a game made three days ago: %', v_week;
  end if;
  delete from public.event_hourly where game = 'sqltest-s4';
  v_week := pg_temp.pick(pg_temp.stats(v_admin, a, 'sqltest-s4'), 'sqltest-s4', 7);
  if (v_week ->> 'impressions')::integer <> 0 or (v_week ->> 'plays')::integer <> 0 or (v_week ->> 'likes')::integer <> 0 or v_week -> 'play_rate' <> 'null'::jsonb
    or not (v_week ->> 'small_sample')::boolean or jsonb_array_length(v_week -> 'exits') <> 9
    or exists (select 1 from jsonb_array_elements(v_week -> 'exits') q where (q ->> 'left')::integer <> 0 or (q ->> 'over')::integer <> 0) then
    raise exception 'FAIL: a game with no data: %', v_week;
  end if;
  passed := passed || 'a game counts only from the day its row was made (a reused id cannot read the old numbers); a game with no data comes back with zeros, nine empty buckets and no rates'::text;

  -- 8. The hourly job fills game_exit_hist and the preview watches from raw events, once.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestSt01', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "swipe", "secondsPlayed": 1.4, "exitSecond": 1, "swipeOutUnder5s": true}'),
    ('sqltestSt02', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "over", "secondsPlayed": 4.2, "exitSecond": 4}'),
    ('sqltestSt03', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "handle", "secondsPlayed": 12.3}'),
    ('sqltestSt04', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "next", "secondsPlayed": "x", "exitSecond": "y"}'),
    ('sqltestSt05', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "escape", "secondsPlayed": 75, "exitSecond": 75}'),
    ('sqltestSt06', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'preview-watch', '{"kind": "live", "seconds": 4, "ratio": 0.5, "ended": "play"}'),
    ('sqltestSt07', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'preview-watch', '{"kind": "live", "seconds": 12, "ratio": 1.4, "ended": "left"}'),
    ('sqltestSt08', a, 1, v_recv - interval '1 hour', v_recv, 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'preview-watch', '{"kind": "live", "seconds": 2, "ratio": "bad", "ended": "left"}');
  v_day := ((v_recv - interval '1 hour') at time zone 'UTC')::date;
  -- A bucket already counted that day (an earlier run): the job adds to it, never replaces it.
  insert into public.game_exit_hist (game, day, bucket, exits, overs) values ('sqltest-s1', v_day, 1, 2, 0);
  perform private.aggregate_events_hourly(v_now);
  select jsonb_object_agg(x.bucket::text, concat_ws('/', x.exits, x.overs)) into v_before from public.game_exit_hist x where x.game = 'sqltest-s1' and x.day = v_day;
  if v_before <> '{"1": "3/0", "3": "0/1", "10": "1/0", "60": "1/0"}'::jsonb then
    raise exception 'FAIL: the job''s histogram rows: %', v_before;
  end if;
  select count(*) into n from public.event_hourly h
  where h.game = 'sqltest-s1' and h.hour = date_trunc('hour', v_recv - interval '1 hour', 'UTC') and h.preview_watches = 2 and h.preview_ratio_sum = 1.5;
  if n <> 1 then
    raise exception 'FAIL: the job''s preview watches: %', (select jsonb_agg(to_jsonb(h)) from public.event_hourly h where h.game = 'sqltest-s1' and h.hour = date_trunc('hour', v_recv - interval '1 hour', 'UTC'));
  end if;
  v_rows := private.aggregate_events_hourly(now());
  if v_rows <> 0 or (select jsonb_object_agg(x.bucket::text, concat_ws('/', x.exits, x.overs)) from public.game_exit_hist x where x.game = 'sqltest-s1' and x.day = v_day) <> v_before then
    raise exception 'FAIL: a second run changed the histogram (% rows)', v_rows;
  end if;
  -- A later run counts only what arrived since: one more exit, nothing counted twice.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestSt09', a, 1, v_recv - interval '1 hour', v_now + interval '1 second', 'guestStatsA', 'sessSt01', 'sqltest-s1', 'runner', 'play-exit', '{"reason": "swipe", "secondsPlayed": 0.4, "exitSecond": 0, "swipeOutUnder5s": true}');
  perform private.aggregate_events_hourly(v_now + interval '2 seconds');
  if (select jsonb_object_agg(x.bucket::text, concat_ws('/', x.exits, x.overs)) from public.game_exit_hist x where x.game = 'sqltest-s1' and x.day = v_day) <> v_before || '{"0": "1/0"}'::jsonb then
    raise exception 'FAIL: a later run: %', (select jsonb_object_agg(x.bucket::text, concat_ws('/', x.exits, x.overs)) from public.game_exit_hist x where x.game = 'sqltest-s1' and x.day = v_day);
  end if;
  v_week := pg_temp.pick(pg_temp.stats(v_admin, a, 'sqltest-s1'), 'sqltest-s1', 7);
  if pg_temp.bucket(v_week, 1) <> '3/0' or pg_temp.bucket(v_week, 3) <> '0/1' or pg_temp.bucket(v_week, 10) <> '1/0' or pg_temp.bucket(v_week, 60) <> '1/0'
    or pg_temp.bucket(v_week, 0) <> '10/1' then
    raise exception 'FAIL: the stats after the job: %', v_week -> 'exits';
  end if;
  passed := passed || 'the hourly job adds each play-exit to its bucket (exitSecond, else secondsPlayed; game over apart; a malformed one skipped) and the preview watches (ratio clamped to 1, a malformed one skipped); a second run adds nothing, a later run only what arrived since; the stats read them'::text;

  -- 9. No client reads the histogram or calls the private functions; the backfill ran once.
  v_result := pg_temp.call(v_admin, a, true, 'select count(*)::text::jsonb from public.game_exit_hist');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read game_exit_hist: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, true, format('select to_jsonb(count(*)) from private.creator_game_stats(%L::uuid)', b));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client called private.creator_game_stats: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, true, 'select to_jsonb(private.exit_bucket(3))');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client called private.exit_bucket: %', v_result;
  end if;
  if not exists (select 1 from private.job_state s where s.job = 'creator_stats_backfill') then
    raise exception 'FAIL: the backfill left no mark';
  end if;
  passed := passed || 'no client reads game_exit_hist or calls private.creator_game_stats or exit_bucket; the backfill left its mark (a re-applied migration adds nothing)'::text;

  raise exception 'PASS: all % creator stats checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
