-- Step 25: the scoring job (game quality, player taste, the 5-minute schedule). Run in the SQL editor
-- of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it empties the aggregates and scores (inside the block only), makes fixture games,
-- hourly counts and events, runs the scoring steps and checks what they wrote: Bayesian smoothing (5
-- impressions cannot beat 5,000 with a similar rate), time decay (an old hit fades), the fair-trial
-- flag and the exploration impressions, a taste profile from plays versus skips, the job end to end,
-- the schedule, and that no client reads the scores. The block ALWAYS ends with an error on purpose,
-- so nothing it made or deleted is kept: the message starts with "PASS" when every check held, or
-- "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_t uuid := gen_random_uuid();
  v_hour timestamptz := date_trunc('hour', now(), 'UTC') - interval '2 hours';
  v_old timestamptz := date_trunc('hour', now(), 'UTC') - interval '60 days';
  v_small public.game_scores%rowtype;
  v_big public.game_scores%rowtype;
  v_recent public.game_scores%rowtype;
  v_aged public.game_scores%rowtype;
  v_new public.game_scores%rowtype;
  v_dud public.game_scores%rowtype;
  v_prior private.feed_prior%rowtype;
  v_taste public.player_taste%rowtype;
  v_rows integer;
  n bigint;
  passed text[] := '{}';
begin
  -- A clean slate for the block (everything is rolled back at the end).
  delete from public.game_scores;
  delete from private.feed_prior;
  delete from public.event_hourly;

  insert into auth.users (id, aud, role, is_anonymous) values (v_t, 'authenticated', 'authenticated', true);
  insert into public.profiles (id, former_guest_id, kind) values (v_t, 'guestScore', 'anon');

  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status) values
    ('sqltest-small', 'engine', 'tap-timing', 'Small', 'SQL test', 'timing', '{rhythm}', 'short', '{"id": "sqltest-small"}', 'published'),
    ('sqltest-big', 'engine', 'tap-timing', 'Big', 'SQL test', 'timing', '{rhythm}', 'short', '{"id": "sqltest-big"}', 'published'),
    ('sqltest-recent', 'engine', 'runner', 'Recent', 'SQL test', 'runner', '{chill}', 'short', '{"id": "sqltest-recent"}', 'published'),
    ('sqltest-aged', 'engine', 'runner', 'Aged', 'SQL test', 'runner', '{chill}', 'short', '{"id": "sqltest-aged"}', 'published'),
    ('sqltest-new', 'engine', 'flick', 'New', 'SQL test', 'physics', '{aim}', 'short', '{"id": "sqltest-new"}', 'published'),
    ('sqltest-dud', 'engine', 'flick', 'Dud', 'SQL test', 'physics', '{aim}', 'short', '{"id": "sqltest-dud"}', 'published');

  -- The aggregation counts the impressions an exploration slot dealt (impression.slot = explore).
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestSc001', v_t, 1, v_hour, now() - interval '1 minute', 'guestScore', 'sessSc01', 'sqltest-new', 'flick', 'impression', '{"position": 5, "slot": "explore", "score": 0.1}'),
    ('sqltestSc002', v_t, 1, v_hour, now() - interval '1 minute', 'guestScore', 'sessSc01', 'sqltest-new', 'flick', 'impression', '{"position": 6, "slot": "ranked", "score": 0.1}');
  perform private.aggregate_events_hourly(now());
  select coalesce(sum(impressions), 0), coalesce(sum(explore_impressions), 0) into n, v_rows from public.event_hourly where game = 'sqltest-new';
  if n <> 2 or v_rows <> 1 then raise exception 'FAIL: explore impressions counted % of %, expected 1 of 2', v_rows, n; end if;
  passed := passed || 'the hourly aggregation counts the impressions of exploration slots'::text;
  -- Only the fixtures' counts from here on (the run above also added whatever the project received).
  delete from public.event_hourly where game not like 'sqltest-%';

  -- Hourly counts: big (5,000 impressions) and small (5, higher raw rates); recent and aged (the same
  -- counts, two hours and 60 days old); dud (a known poor game); new has the two impressions above.
  insert into public.event_hourly (game, hour, impressions, plays, holds, replays) values
    ('sqltest-big', v_hour, 5000, 3000, 1800, 600),
    ('sqltest-small', v_hour, 5, 4, 3, 1),
    ('sqltest-recent', v_hour, 400, 200, 120, 40),
    ('sqltest-aged', v_old, 400, 200, 120, 40),
    ('sqltest-dud', v_hour, 4000, 400, 40, 0);

  v_rows := private.score_games(now());
  select * into v_small from public.game_scores where game = 'sqltest-small';
  select * into v_big from public.game_scores where game = 'sqltest-big';
  select * into v_recent from public.game_scores where game = 'sqltest-recent';
  select * into v_aged from public.game_scores where game = 'sqltest-aged';
  select * into v_new from public.game_scores where game = 'sqltest-new';
  select * into v_dud from public.game_scores where game = 'sqltest-dud';
  select * into v_prior from private.feed_prior where id;
  if v_small.game is null or v_big.game is null or v_new.game is null or v_prior.id is null then
    raise exception 'FAIL: score_games wrote no row for a fixture (% rows)', v_rows;
  end if;
  if (select count(*) from public.games g where not exists (select 1 from public.game_scores s where s.game = g.id)) <> 0 then
    raise exception 'FAIL: a game of the mirror has no score';
  end if;
  passed := passed || format('every game of the mirror is scored (%s rows)', v_rows);

  -- Smoothing: small's raw rates (0.8 played, 0.75 held) beat big's (0.6, 0.6), its smoothed ones do not.
  if not (v_small.play_rate < v_big.play_rate and v_small.hold_rate < v_big.hold_rate and v_small.quality < v_big.quality) then
    raise exception 'FAIL: 5 impressions outrank 5,000 (small %, big %)', row_to_json(v_small), row_to_json(v_big);
  end if;
  passed := passed || format('5 impressions cannot outrank 5,000 with a similar rate (quality %s < %s)', round(v_small.quality::numeric, 4), round(v_big.quality::numeric, 4));

  -- A game without data sits at the prior; a known poor game below it. (Step 26: the formula takes the
  -- return and quick-exit rates too, so the prior's quality is checked with all five.)
  if v_dud.quality >= v_new.quality or abs(v_prior.quality - private.quality_score(
      private.smoothed(0, 0, v_prior.play_rate, private.rank_setting('strength_impressions'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, v_prior.hold_rate, private.rank_setting('strength_plays'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, v_prior.replay_rate, private.rank_setting('strength_plays'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, v_prior.return_rate, private.rank_setting('strength_returns'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, v_prior.quick_exit_rate, private.rank_setting('strength_plays'), private.rank_setting('confidence_z')))) > 1e-9 then
    raise exception 'FAIL: the prior (new %, dud %, prior %)', row_to_json(v_new), row_to_json(v_dud), row_to_json(v_prior);
  end if;
  passed := passed || 'a known poor game ranks below one without data, which sits at the catalog prior'::text;

  -- Decay: the same counts 60 days old weigh about 5 % and score lower.
  if not (v_aged.weighted_impressions < 0.1 * v_aged.impressions and v_recent.weighted_impressions > 0.99 * v_recent.impressions and v_aged.quality < v_recent.quality) then
    raise exception 'FAIL: decay (recent %, aged %)', row_to_json(v_recent), row_to_json(v_aged);
  end if;
  passed := passed || format('time decay: the same counts 60 days old weigh %s and score lower', round((v_aged.weighted_impressions / v_aged.impressions)::numeric, 3));

  -- The fair trial: under 300 impressions; the exploration impressions are carried over.
  if not (v_new.in_trial and v_small.in_trial and not v_big.in_trial and not v_recent.in_trial and v_new.trial_impressions = 1 and v_new.impressions = 2) then
    raise exception 'FAIL: the trial (new %, big %)', row_to_json(v_new), row_to_json(v_big);
  end if;
  passed := passed || 'games under 300 impressions are in their trial, with their exploration impressions counted'::text;

  -- Taste: the player played and held runners, flicked past tap-timing games.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestSc101', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-recent', 'runner', 'play-start', '{}'),
    ('sqltestSc102', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-recent', 'runner', 'hold-20s', '{}'),
    ('sqltestSc103', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-aged', 'runner', 'play-start', '{}'),
    ('sqltestSc104', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-aged', 'runner', 'like', '{}'),
    ('sqltestSc105', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-big', 'tap-timing', 'skip', '{"seconds": 0.4, "under1s": true}'),
    ('sqltestSc106', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-small', 'tap-timing', 'skip', '{"seconds": 0.6, "under1s": true}'),
    ('sqltestSc107', v_t, 1, now(), now(), 'guestScore', 'sessSc01', 'sqltest-small', 'tap-timing', 'impression', '{"position": 1}');
  perform private.score_players(now() - interval '1 minute', now());
  select * into v_taste from public.player_taste where user_id = v_t;
  if v_taste.user_id is null then raise exception 'FAIL: no taste profile for the player'; end if;
  if not ((v_taste.templates ->> 'runner')::float8 > 0.4 and (v_taste.templates ->> 'tap-timing')::float8 < -0.2
      and (v_taste.categories ->> 'runner')::float8 > 0 and (v_taste.moods ->> 'chill')::float8 > 0 and (v_taste.moods ->> 'rhythm')::float8 < 0
      and not (v_taste.templates ? 'flick') and v_taste.signals = 6) then
    raise exception 'FAIL: the taste profile is %', row_to_json(v_taste);
  end if;
  passed := passed || format('a taste profile from played versus skipped (runner %s, tap-timing %s)', v_taste.templates ->> 'runner', v_taste.templates ->> 'tap-timing');

  -- The job end to end, its watermark and its schedule.
  v_rows := private.refresh_feed_scores();
  if v_rows < 6 or not exists (select 1 from private.job_state where job = 'feed_scores' and watermark = now()) then
    raise exception 'FAIL: refresh_feed_scores wrote % rows', v_rows;
  end if;
  passed := passed || format('the job aggregates, scores and profiles in one run (%s rows)', v_rows);
  select count(*) into n from cron.job where jobname = 'sap-feed-scores' and schedule = '*/5 * * * *' and active;
  if n <> 1 then raise exception 'FAIL: the sap-feed-scores job is not scheduled every 5 minutes'; end if;
  passed := passed || 'pg_cron runs it every 5 minutes'::text;

  -- No client reads the scores or the profiles, or runs the job.
  perform set_config('request.jwt.claims', json_build_object('sub', v_t, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform count(*) from public.game_scores;
    raise exception 'FAIL: a client read game_scores' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.player_taste;
    raise exception 'FAIL: a client read player_taste' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.refresh_feed_scores();
    raise exception 'FAIL: a client ran the job' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  passed := passed || 'a client can neither read the scores and profiles nor run the job'::text;

  raise exception 'PASS: all % scoring checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
