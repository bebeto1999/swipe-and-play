-- Step 27: metrics (time to first play, games per session, D1/D7 retention, holds and quick exits).
-- Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it empties the raw events and the player-days (inside the block only) and writes
-- fixture events over 21 days for 47 players in both arms: a cohort of 40 (20 swipe, 20 grid) 14 days
-- ago with known returns on day 1, 2 and 7, a small cohort of 5 five days ago, a player today, a
-- player whose profile predates the kept raw events, two sessions on one day, a session across
-- midnight. Then it checks: the rollup's rows; the time to first play median and 75th percentile per
-- arm; games per session; the hold and quick-exit shares; D1 and D7 of the known cohort per arm with
-- the cohort sizes and the small-cohort flag; D1 unknown until the day is over; the summary; a re-run
-- and a full recompute change nothing (idempotent); after the rollup, raw events older than 14 days
-- (then everything older than 2 days) are deleted, a late session arrives, and every number stays;
-- retention never deletes an event the rollup has not seen; no client reads the table or the views or
-- runs the job, a signed-in user (only) reads the job's status; delete_my_data takes the caller's
-- player-days. The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept:
-- the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_today date := (now() at time zone 'UTC')::date;
  v_d0 date := (now() at time zone 'UTC')::date - 14;
  v_db date := (now() at time zone 'UTC')::date - 5;
  v_t0 timestamptz;
  v_tb timestamptz;
  v_u1 uuid;
  v_u2 uuid;
  v_u3 uuid;
  v_u46 uuid;
  v_row metrics.player_days%rowtype;
  v_sum metrics.summary%rowtype;
  v_rows integer;
  v_old bigint;
  v_hash text;
  v_hash2 text;
  v_views text;
  v_views2 text;
  v_status jsonb;
  v_del jsonb;
  v_got text;
  n bigint;
  passed text[] := '{}';
begin
  v_t0 := v_d0::timestamp at time zone 'UTC';
  v_tb := v_db::timestamp at time zone 'UTC';

  -- Helpers (temporary, rolled back with the rest).
  create function pg_temp.ev(p_user uuid, p_sess text, p_at timestamptz, p_name text, p_game text default null, p_data jsonb default '{}'::jsonb, p_received timestamptz default null)
  returns void language sql as $f$
    insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
    values ('sqlM' || substr(md5(random()::text || clock_timestamp()::text || p_name), 1, 24), p_user, 1, p_at,
      coalesce(p_received, least(p_at + interval '1 second', now())), 'guestMx', p_sess, p_game,
      case when p_game is null then null else 'tap-timing' end, p_name, p_data)
  $f$;
  -- An app open (with its variant when the arm is known), nothing else.
  create function pg_temp.open(p_user uuid, p_sess text, p_at timestamptz, p_arm text, p_received timestamptz default null)
  returns void language plpgsql as $f$
  begin
    perform pg_temp.ev(p_user, p_sess, p_at, 'app-open', null,
      case when p_arm is null then '{"visit": "return"}'::jsonb else jsonb_build_object('visit', 'return', 'arm', p_arm) end, p_received);
    if p_arm is not null then
      perform pg_temp.ev(p_user, p_sess, p_at + interval '100 milliseconds', 'variant', null, jsonb_build_object('arm', p_arm, 'how', 'assigned'), p_received);
    end if;
  end $f$;
  -- A first visit: the app open, Play as guest 3 s later, the first play p_first s after that, then
  -- one play a minute per further game, holds and quick exits on the first game.
  create function pg_temp.visit(p_user uuid, p_sess text, p_at timestamptz, p_arm text, p_first numeric, p_games text[], p_holds integer, p_quick integer)
  returns void language plpgsql as $f$
  declare
    v_play timestamptz := p_at + interval '3 seconds' + make_interval(secs => p_first);
  begin
    perform pg_temp.open(p_user, p_sess, p_at, p_arm);
    perform pg_temp.ev(p_user, p_sess, p_at + interval '3 seconds', 'welcome-play');
    for j in 1 .. cardinality(p_games) loop
      perform pg_temp.ev(p_user, p_sess, v_play + make_interval(mins => j - 1), 'play-start', p_games[j]);
    end loop;
    for j in 1 .. p_holds loop
      perform pg_temp.ev(p_user, p_sess, v_play + make_interval(secs => 20 + j), 'hold-20s', p_games[1]);
    end loop;
    for j in 1 .. p_quick loop
      perform pg_temp.ev(p_user, p_sess, v_play + make_interval(secs => 4), 'play-exit', p_games[1],
        '{"reason": "swipe", "secondsPlayed": 3.5, "exitSecond": 3, "swipeOutUnder5s": true}'::jsonb);
    end loop;
  end $f$;
  -- Every row of a view or the table, as one text (to compare before and after).
  create function pg_temp.views() returns text language sql as $f$
    select concat_ws(' # ',
      (select string_agg(t::text, ' | ' order by t::text) from metrics.time_to_first_play t),
      (select string_agg(t::text, ' | ' order by t::text) from metrics.games_per_session t),
      (select string_agg(t::text, ' | ' order by t::text) from metrics.engagement t),
      (select string_agg(t::text, ' | ' order by t::text) from metrics.retention t),
      (select string_agg(t::text, ' | ' order by t::text) from metrics.summary t)) $f$;
  create function pg_temp.days() returns text language sql as $f$
    select md5(coalesce(string_agg(concat_ws(',', p.user_id, p.day, p.first_seen_day, p.arm, p.sessions, p.games_played, p.plays,
      p.first_play_seconds_min, p.holds, p.quick_exits), ';' order by p.user_id, p.day), '')) from metrics.player_days p $f$;

  -- A clean slate for the block: no raw events, no player-days, the rollup never ran, and the kept
  -- raw events begin 15 days ago.
  delete from public.events where true;
  delete from metrics.player_days where true;
  delete from private.job_state where job in ('player_days', 'player_days_since');
  insert into private.job_state (job, watermark, ran_at, rows) values ('player_days_since', (v_today - 15)::timestamp at time zone 'UTC', now(), 0);

  -- 47 players: 1-20 swipe and 21-40 grid (the cohort, 14 days ago), 41-45 swipe (5 days ago),
  -- 46 grid (today), 47 without an arm and with a profile from 30 days ago.
  create temporary table fx as
  select i, gen_random_uuid() as uid,
    case when i <= 20 or i between 41 and 45 then 'swipe' when i <= 40 or i = 46 then 'grid' end as arm,
    case when i <= 20 then i when i <= 40 then i - 20 else i - 40 end as k
  from generate_series(1, 47) as i;
  insert into auth.users (id, aud, role, is_anonymous) select f.uid, 'authenticated', 'authenticated', true from fx f;
  insert into public.profiles (id, former_guest_id, kind, created_at)
  select f.uid, 'guestMx' || f.i, 'anon', case when f.i = 47 then now() - interval '30 days' else now() end from fx f;
  select uid into v_u1 from fx where i = 1;
  select uid into v_u2 from fx where i = 2;
  select uid into v_u3 from fx where i = 3;
  select uid into v_u46 from fx where i = 46;

  -- The cohort's first day. Swipe: first play k s after Play as guest (1 to 20), three games, one hold
  -- and one quick exit each. Grid: 2k s (2 to 40), one game, a hold for k <= 10. Player 1 also had
  -- an earlier session that day (first play after 50 s, one game). Player 47: a visit, no play.
  perform pg_temp.visit(f.uid, 'mxA' || f.i, v_t0 + make_interval(mins => f.i), 'swipe', f.k, array['sqltest-g1', 'sqltest-g2', 'sqltest-g3'], 1, 1)
  from fx f where f.i <= 20;
  perform pg_temp.visit(v_u1, 'mxA0', v_t0 + interval '5 seconds', 'swipe', 50, array['sqltest-g4'], 0, 0);
  perform pg_temp.visit(f.uid, 'mxA' || f.i, v_t0 + make_interval(mins => f.i), 'grid', 2 * f.k, array['sqltest-g1'], (f.k <= 10)::integer, 0)
  from fx f where f.i between 21 and 40;
  perform pg_temp.open(f.uid, 'mxA47', v_t0 + interval '50 minutes', null) from fx f where f.i = 47;
  perform pg_temp.open(f.uid, 'mxZ47', v_t0 - interval '6 days', null) from fx f where f.i = 47;

  -- Returns: day 1 (swipe k <= 10, grid k <= 5), day 2 only (swipe 11 and 12), day 7 (swipe k <= 4,
  -- grid k <= 2). Player 3: a session that starts at 23:59:50 on day 3 and plays after midnight.
  perform pg_temp.open(f.uid, 'mxB' || f.i, v_t0 + interval '1 day 6 hours' + make_interval(mins => f.i), f.arm)
  from fx f where (f.i <= 20 and f.k <= 10) or (f.i between 21 and 40 and f.k <= 5);
  perform pg_temp.open(f.uid, 'mxD' || f.i, v_t0 + interval '2 days 6 hours' + make_interval(mins => f.i), f.arm) from fx f where f.i in (11, 12);
  perform pg_temp.open(f.uid, 'mxG' || f.i, v_t0 + interval '7 days 6 hours' + make_interval(mins => f.i), f.arm)
  from fx f where (f.i <= 20 and f.k <= 4) or (f.i between 21 and 40 and f.k <= 2);
  perform pg_temp.visit(v_u3, 'mxX3', v_t0 + interval '4 days' - interval '10 seconds', 'swipe', 17, array['sqltest-g5'], 0, 0);

  -- The small cohort (5 days ago): first play after 4, 6, 8, 10, 12 s, two games, a hold each; 41
  -- and 42 back the next day. Player 46 today: first play after 3 s.
  perform pg_temp.visit(f.uid, 'mxC' || f.i, v_tb + interval '12 hours' + make_interval(mins => f.i), 'swipe', 2 * f.k + 2, array['sqltest-g1', 'sqltest-g2'], 1, 0)
  from fx f where f.i between 41 and 45;
  perform pg_temp.open(f.uid, 'mxE' || f.i, v_tb + interval '1 day 12 hours' + make_interval(mins => f.i), f.arm) from fx f where f.i in (41, 42);
  perform pg_temp.visit(v_u46, 'mxF46', greatest(now() - interval '2 minutes', v_today::timestamp at time zone 'UTC'), 'grid', 3, array['sqltest-g1'], 0, 0);

  -- 1. The rollup: one row per player and day a session started on.
  v_rows := private.rollup_player_days(now());
  select count(*) into n from metrics.player_days;
  if v_rows <> n or n <> 40 + 1 + 15 + 2 + 6 + 1 + 5 + 2 + 1 + 1 then
    raise exception 'FAIL: the rollup wrote % rows, the table has %', v_rows, n;
  end if;
  select * into v_row from metrics.player_days where user_id = v_u1 and day = v_d0;
  if (v_row.sessions, v_row.games_played, v_row.plays, v_row.first_play_seconds_min, v_row.holds, v_row.quick_exits, v_row.arm, v_row.first_seen_day)
     is distinct from (2, 4, 4, 1.0::numeric, 1, 1, 'swipe', v_d0) then
    raise exception 'FAIL: player 1''s first day is %', row_to_json(v_row);
  end if;
  if not exists (select 1 from metrics.player_days where user_id = v_u3 and day = v_d0 + 3 and first_play_seconds_min = 17 and games_played = 1)
     or exists (select 1 from metrics.player_days where user_id = v_u3 and day = v_d0 + 4) then
    raise exception 'FAIL: a session across midnight does not count on the day it started';
  end if;
  if exists (select 1 from metrics.player_days p join fx f on f.uid = p.user_id where f.i = 47 and p.first_seen_day <> v_today - 30)
     or exists (select 1 from metrics.player_days p join fx f on f.uid = p.user_id where f.i between 2 and 40 and p.first_seen_day <> v_d0) then
    raise exception 'FAIL: a first-seen day is wrong';
  end if;
  passed := passed || format('the rollup writes one row per player and day (%s): two sessions sum their games and keep the quicker first play, a session across midnight counts on its first day, a profile older than the kept events sets the first-seen day', n);

  -- 2. Time to first play per day and arm (each player's quickest that day).
  select concat_ws(' ', s.players, s.players_with_play, s.median_seconds, s.p75_seconds, s.new_players_median_seconds, s.small_sample,
      g.players, g.median_seconds, g.p75_seconds, u.players, u.players_with_play, u.median_seconds)
    into v_got
  from metrics.time_to_first_play s, metrics.time_to_first_play g, metrics.time_to_first_play u
  where s.day = v_d0 and s.arm = 'swipe' and g.day = v_d0 and g.arm = 'grid' and u.day = v_d0 and u.arm = 'unknown';
  if v_got is distinct from '20 20 10.5 15.3 10.5 t 20 21.0 30.5 1 0' then
    raise exception 'FAIL: time to first play on the first day reads "%"', v_got;
  end if;
  passed := passed || 'time to first play: swipe median 10.5 s and 75th percentile 15.3 s, grid 21.0 s and 30.5 s (each player''s quickest first play that day; a visit without a play has none)'::text;

  -- 3. Games per session (every app open, a visit without a play counts 0) and the shares.
  select concat_ws(' ', s.sessions, s.games_played, s.games_per_session, g.games_per_session, a.sessions, a.games_per_session, a.small_sample, r.games_per_session)
    into v_got
  from metrics.games_per_session s, metrics.games_per_session g, metrics.games_per_session a, metrics.games_per_session r
  where s.day = v_d0 and s.arm = 'swipe' and g.day = v_d0 and g.arm = 'grid' and a.day = v_d0 and a.arm = 'all' and r.day = v_d0 + 1 and r.arm = 'all';
  if v_got is distinct from '21 61 2.90 1.00 42 1.93 f 0.00' then
    raise exception 'FAIL: games per session reads "%"', v_got;
  end if;
  select concat_ws(' ', s.plays, s.holds, s.held_share, s.quick_exits, s.quick_exit_share, g.plays, g.held_share, g.quick_exit_share)
    into v_got
  from metrics.engagement s, metrics.engagement g
  where s.day = v_d0 and s.arm = 'swipe' and g.day = v_d0 and g.arm = 'grid';
  if v_got is distinct from '61 20 0.328 20 0.328 20 0.500 0.000' then
    raise exception 'FAIL: the engagement shares read "%"', v_got;
  end if;
  passed := passed || 'games per session: swipe 2.90 (61 games, 21 sessions), grid 1.00, all 1.93; held past 20 s 0.328 and 0.500 of plays, quick exits 0.328 and 0.000'::text;

  -- 4. D1 and D7 of the known cohort, per arm, with the cohort sizes and the small-cohort flag; the
  --    player whose profile predates the kept events is in no cohort.
  select concat_ws(' ', a.cohort_size, a.small_cohort, a.d1_players, a.d1, a.d7_players, a.d7,
      s.cohort_size, s.small_cohort, s.d1, s.d7, g.cohort_size, g.d1, g.d7)
    into v_got
  from metrics.retention a, metrics.retention s, metrics.retention g
  where a.cohort_day = v_d0 and a.arm = 'all' and s.cohort_day = v_d0 and s.arm = 'swipe' and g.cohort_day = v_d0 and g.arm = 'grid';
  if v_got is distinct from '40 f 15 0.375 6 0.150 20 t 0.500 0.200 20 0.250 0.100' then
    raise exception 'FAIL: the cohort''s retention reads "%"', v_got;
  end if;
  if exists (select 1 from metrics.retention where cohort_day < v_today - 15) then
    raise exception 'FAIL: a cohort before the kept events is listed';
  end if;
  passed := passed || 'retention of the cohort of 40: D1 0.375 (swipe 0.500, grid 0.250), D7 0.150 (swipe 0.200, grid 0.100); a return on day 2 only is not D1; arms of 20 are flagged small, 40 is not; no cohort before the kept raw events'::text;

  -- 5. A small cohort is flagged; D1 and D7 stay unknown until that day is over and rolled up.
  select concat_ws(' ', b.cohort_size, b.small_cohort, b.d1, b.d7 is null, t.d1 is null, t.d1_players is null)
    into v_got
  from metrics.retention b, metrics.retention t
  where b.cohort_day = v_db and b.arm = 'all'
    and t.arm = 'all' and t.cohort_day = (select p.first_seen_day from metrics.player_days p where p.user_id = v_u46);
  if v_got is distinct from '5 t 0.400 t t t' then
    raise exception 'FAIL: the small and the new cohorts read "%"', v_got;
  end if;
  passed := passed || 'a cohort of 5 is flagged small (D1 0.400, its D7 not known yet); today''s cohort has no D1 yet'::text;

  -- 6. The summary: one row, the last 7 complete days (the small cohort's days, the cohort's day 7).
  select count(*) into n from metrics.summary;
  select * into v_sum from metrics.summary;
  v_got := concat_ws(' ', v_sum.from_day = v_today - 7, v_sum.to_day = v_today - 1, v_sum.players, v_sum.new_players, v_sum.first_play_median_seconds,
    v_sum.first_play_p75_seconds, v_sum.new_players_first_play_median_seconds, v_sum.sessions, v_sum.games_per_session, v_sum.new_players_games_per_session,
    v_sum.held_share, v_sum.quick_exit_share, v_sum.d1, v_sum.d1_cohort, v_sum.d1_small_cohort, v_sum.d7, v_sum.d7_cohort, v_sum.d7_small_cohort, v_sum.rolled_until = now());
  if n <> 1 or v_got is distinct from 't t 11 5 8.0 10.0 8.0 13 0.77 2.00 0.500 0.000 0.400 5 t 0.150 40 f t' then
    raise exception 'FAIL: the summary (% rows) reads "%"', n, v_got;
  end if;
  passed := passed || 'the summary is one row over the last 7 complete days: first play median 8.0 s, 0.77 games per session, D1 0.400 (a cohort of 5, flagged), D7 0.150 (40)'::text;

  -- 7. Idempotent: a second run writes nothing; a full recompute from the same events (the watermark
  --    forgotten) writes every row again with the same numbers.
  v_hash := pg_temp.days();
  v_views := pg_temp.views();
  v_rows := private.rollup_player_days(now());
  if v_rows <> 0 or pg_temp.days() <> v_hash then raise exception 'FAIL: a second run wrote % rows', v_rows; end if;
  delete from private.job_state where job = 'player_days';
  v_rows := private.rollup_player_days(now());
  select count(*) into n from metrics.player_days;
  if v_rows <> n or pg_temp.days() <> v_hash or pg_temp.views() <> v_views then
    raise exception 'FAIL: a full recompute changed the numbers (% rows)', v_rows;
  end if;
  passed := passed || format('idempotent: a second run writes nothing, a full recompute rewrites all %s rows with the same numbers', n);

  -- 8. Nothing lost: after the rollup, the hourly job counts and retention deletes the raw events
  --    older than 14 days, then (harder) everything older than 2 days; a late session of a day whose
  --    raw events are gone arrives; every player-day and every view reads the same.
  perform private.aggregate_events_hourly(now());
  select count(*) into v_old from public.events where received_at < now() - interval '14 days';
  v_rows := private.delete_old_events();
  if v_old < 1 or v_rows <> v_old or exists (select 1 from public.events where received_at < now() - interval '14 days') then
    raise exception 'FAIL: retention deleted % of % events older than 14 days', v_rows, v_old;
  end if;
  v_rows := v_rows + private.delete_old_events(interval '2 days');
  select count(*) into n from public.events;
  if exists (select 1 from public.events where received_at < now() - interval '2 days') or n > 20 then
    raise exception 'FAIL: % raw events are left', n;
  end if;
  update private.job_state set watermark = now() - interval '1 minute' where job = 'player_days';
  perform pg_temp.open(v_u2, 'mxL2', v_t0 + interval '15 hours', 'swipe', now());
  v_rows := private.rollup_player_days(now());
  select * into v_row from metrics.player_days where user_id = v_u2 and day = v_d0;
  if v_rows <> 1 or (v_row.games_played, v_row.plays, v_row.first_play_seconds_min, v_row.holds, v_row.quick_exits) is distinct from (3, 3, 2.0::numeric, 1, 1) then
    raise exception 'FAIL: a late session on a day whose raw events are gone changed it: %', row_to_json(v_row);
  end if;
  if pg_temp.days() <> v_hash or pg_temp.views() <> v_views then
    raise exception 'FAIL: the numbers changed after the raw events were deleted';
  end if;
  passed := passed || format('nothing lost: after the rollup, the %s raw events older than 14 days and then all older than 2 days were deleted and a late session arrived; every player-day and every view reads the same', v_old);

  -- 9. Retention never deletes an event the rollup has not seen (the rollup stopped 25 days ago).
  perform pg_temp.open(v_u2, 'mxO2', now() - interval '20 days', 'swipe');
  update private.job_state set watermark = now() - interval '25 days' where job = 'player_days';
  perform private.delete_old_events();
  if not exists (select 1 from public.events where session = 'mxO2') then
    raise exception 'FAIL: retention deleted an event the rollup had not seen';
  end if;
  update private.job_state set watermark = now() where job = 'player_days';
  perform private.delete_old_events();
  if exists (select 1 from public.events where session = 'mxO2') then
    raise exception 'FAIL: retention kept a rolled-up event older than 14 days';
  end if;
  passed := passed || 'retention keeps an event older than 14 days until the rollup has seen it'::text;

  -- 10. The schedule.
  select count(*) into n from cron.job where jobname in ('sap-player-days', 'sap-event-retention') and active;
  if n <> 2 then raise exception 'FAIL: % of the 2 cron jobs are scheduled and active', n; end if;
  passed := passed || 'the rollup is scheduled (sap-player-days)'::text;

  -- 11. Who may read what: no client reads the table or a view or runs the rollup; a signed-in user
  --     (anonymous included) reads the job's status, a request without a session does not; then
  --     delete_my_data takes the caller's player-days.
  perform set_config('request.jwt.claims', json_build_object('sub', v_u2, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform count(*) from metrics.player_days;
    raise exception 'FAIL: a client read metrics.player_days' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from metrics.summary;
    raise exception 'FAIL: a client read metrics.summary' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from metrics.retention;
    raise exception 'FAIL: a client read metrics.retention' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.rollup_player_days(now());
    raise exception 'FAIL: a client ran the rollup' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  v_status := public.metrics_status();
  v_del := public.delete_my_data();
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.metrics_status();
    raise exception 'FAIL: a request without a session read the metrics status' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  if jsonb_typeof(v_status -> 'runs') <> 'array' or (v_status ->> 'scheduled')::boolean is not true or (v_status ->> 'rolled_until')::timestamptz <> now() then
    raise exception 'FAIL: the metrics status is %', v_status;
  end if;
  if (v_del ->> 'days')::integer <> 3 or exists (select 1 from metrics.player_days where user_id = v_u2) then
    raise exception 'FAIL: delete_my_data left player-days (%)', v_del;
  end if;
  passed := passed || format('no client reads metrics.player_days or a view or runs the rollup; a signed-in user reads the job''s status (%s runs listed), a request without a session cannot; delete_my_data took the caller''s %s player-days',
    jsonb_array_length(v_status -> 'runs'), v_del ->> 'days');

  raise exception 'PASS: all % metrics checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
