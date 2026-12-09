-- The owner's polish plan, point 4 (2026-12-09): creator numbers with plain advice (20261209020000_creator_advice.sql:
-- public.my_games_reactions()). Run in the SQL editor of the DEV project after the migration, or paste the migration and
-- this file as ONE query first: the closing error rolls both back, a dry run. Never on prod.
--
-- One DO block, as the editor's admin. It empties public.game_scores (inside the block: rolled back with everything else)
-- so the typical numbers are the fixture's alone, then makes two creators with build games (one published long enough to
-- have numbers, one with too few players, one the scoring job has not met yet, one pulled back into review), an account
-- with no game, a guest, and catalog games (four with enough players, one hidden, one with too few impressions), writes
-- their game_scores rows and calls the function AS those players (the "authenticated" role with their JWT claims, as
-- PostgREST does), checking: a request without a session cannot call it, and a session without a user gets 42501; a
-- creator gets its own games only, newest first (never another creator's or a catalog game), a player with no game none;
-- the counts and rates of a game from its game_scores row (started = plays minus replays; rates over seen and plays,
-- rounded to 3 places); the advice's minimum (a rate is null under 30 of its base; a game without a scores row reads
-- zeros); the typical rates are the medians over the published games with 30 impressions and 30 plays (a hidden game, a
-- game in review and games with too few players left out); under 5 such games the typical numbers are the ranking's
-- priors; the window and the minimum in the answer; no client reads game_scores; security definer with an empty
-- search_path. The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts
-- with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_out jsonb;
  v_game jsonb;
  v_def record;
  passed text[] := '{}';
begin
  -- A call as a player (p_user null: a session without a user); returns the answer, or {"code": <SQLSTATE>, "message": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      v_out := public.my_games_reactions();
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- One game of an answer.
  create function pg_temp.game(p_out jsonb, p_id text)
  returns jsonb language sql as $f$
    select x from jsonb_array_elements(p_out -> 'games') x where x ->> 'game' = p_id
  $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select u.id, 'authenticated', 'authenticated', u.anon from (values (a, false), (b, false), (c, false), (g, true)) as u(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, creator_status)
  values (a, 'guestAdviceA', 'account', 'adult', 'visible'), (b, 'guestAdviceB', 'account', 'adult', 'visible'),
    (c, 'guestAdviceC', 'account', 'adult', 'visible'), (g, 'guestAdviceG', 'anon', null, 'visible');

  -- The games, as the review job publishes them (build games, /u/<id>/).
  insert into public.games (id, source, template, title, creator, category, moods, length, build_url, status, submitted_by, published_at)
  select v.id, 'submitted', 'html5', v.title, 'Advice Test', 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.owner, now() - v.age
  from (values
    ('sqladvice-a1', 'Long Hop', 'published', a, interval '1 day'),
    ('sqladvice-a2', 'Few Hop', 'published', a, interval '2 hours'),
    ('sqladvice-a3', 'New Hop', 'published', a, interval '0 seconds'),
    ('sqladvice-a4', 'Pulled Hop', 'review', a, interval '3 days'),
    ('sqladvice-b1', 'Other Hop', 'published', b, interval '1 day'),
    ('sqladvice-t1', 'Cat One', 'published', null::uuid, interval '10 days'),
    ('sqladvice-t2', 'Cat Two', 'published', null, interval '10 days'),
    ('sqladvice-t3', 'Cat Three', 'published', null, interval '10 days'),
    ('sqladvice-t4', 'Cat Four', 'published', null, interval '10 days'),
    ('sqladvice-hid', 'Cat Hidden', 'hidden', null, interval '10 days'),
    ('sqladvice-few', 'Cat Few', 'published', null, interval '10 days')) as v(id, title, status, owner, age);

  -- Only the fixture's scores (rolled back at the end). Rates (started/seen, held, quick exits, replays over plays):
  -- a1 .4 .6 .1 .2, b1 .45 .2 .4 .1, t1 .4 .4 .2 0, t2 .18 .5 .1 .1, t3 .54 .3 .4 .1, t4 .3 .3 .1 .25; the hidden game, the
  -- one with 29 impressions, a2 (25 seen) and a4 (in review, 12 plays) would each move a median if they counted.
  delete from public.game_scores where true;
  insert into public.game_scores (game, impressions, plays, replays, holds, quick_exits, play_rate, hold_rate, replay_rate, quality)
  select v.id, v.seen, v.plays, v.replays, v.held, v.quick, 0.35, 0.4, 0.1, 0.2
  from (values
    ('sqladvice-a1', 200, 100, 20, 60, 10),
    ('sqladvice-a2', 25, 10, 1, 3, 2),
    ('sqladvice-a4', 40, 12, 2, 4, 6),
    ('sqladvice-b1', 100, 50, 5, 10, 20),
    ('sqladvice-t1', 100, 40, 0, 16, 8),
    ('sqladvice-t2', 300, 60, 6, 30, 6),
    ('sqladvice-t3', 50, 30, 3, 9, 12),
    ('sqladvice-t4', 1000, 400, 100, 120, 40),
    ('sqladvice-hid', 1000, 1000, 0, 1000, 0),
    ('sqladvice-few', 29, 100, 0, 100, 0)) as v(id, seen, plays, replays, held, quick);

  -- 1. No session: no call; a session without a user: 42501.
  perform set_config('role', 'anon', true);
  begin
    perform public.my_games_reactions();
    raise exception 'FAIL 1: a request without a session called my_games_reactions';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  v_out := pg_temp.call(v_admin, null, false);
  if v_out ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: a session without a user got %', v_out;
  end if;
  passed := passed || 'no session cannot call it; a session without a user gets 42501'::text;

  -- 2. Own games only, newest first.
  v_out := pg_temp.call(v_admin, a, false);
  if (select array_agg(x ->> 'game' order by i) from jsonb_array_elements(v_out -> 'games') with ordinality as q(x, i))
    is distinct from array['sqladvice-a3', 'sqladvice-a2', 'sqladvice-a1', 'sqladvice-a4'] then
    raise exception 'FAIL 2: the creator''s games: %', v_out -> 'games';
  end if;
  if (select array_agg(x ->> 'game') from jsonb_array_elements(pg_temp.call(v_admin, b, false) -> 'games') x) is distinct from array['sqladvice-b1'] then
    raise exception 'FAIL 2: the other creator''s games: %', pg_temp.call(v_admin, b, false);
  end if;
  if pg_temp.call(v_admin, c, false) -> 'games' is distinct from '[]'::jsonb or pg_temp.call(v_admin, c, false) -> 'typical' is null
    or pg_temp.call(v_admin, g, true) -> 'games' is distinct from '[]'::jsonb then
    raise exception 'FAIL 2: a player with no game: % / a guest: %', pg_temp.call(v_admin, c, false), pg_temp.call(v_admin, g, true);
  end if;
  passed := passed || 'a creator gets its own games only, newest first (any status); a player with no game and a guest none, with the typical numbers'::text;

  -- 3. A game's counts and rates.
  v_game := pg_temp.game(v_out, 'sqladvice-a1');
  if (v_game ->> 'title', v_game ->> 'status', (v_game ->> 'seen')::integer, (v_game ->> 'started')::integer, (v_game ->> 'plays')::integer,
      (v_game ->> 'held')::integer, (v_game ->> 'quick_exits')::integer, (v_game ->> 'replays')::integer,
      (v_game ->> 'start_rate')::numeric, (v_game ->> 'hold_rate')::numeric, (v_game ->> 'quick_exit_rate')::numeric, (v_game ->> 'replay_rate')::numeric)
    is distinct from ('Long Hop', 'published', 200, 80, 100, 60, 10, 20, 0.4, 0.6, 0.1, 0.2) or v_game ->> 'published_at' is null then
    raise exception 'FAIL 3: the numbers of a game: %', v_game;
  end if;
  passed := passed || 'a game: 200 seen, 80 started (plays minus replays) at 0.4, 60 of 100 runs past 20 s (0.6), 10 left within 5 s (0.1), 20 played again (0.2)'::text;

  -- 4. The advice's minimum.
  v_game := pg_temp.game(v_out, 'sqladvice-a2');
  if ((v_game ->> 'seen')::integer, (v_game ->> 'started')::integer, (v_game ->> 'plays')::integer) is distinct from (25, 9, 10)
    or v_game -> 'start_rate' <> 'null'::jsonb or v_game -> 'hold_rate' <> 'null'::jsonb or v_game -> 'quick_exit_rate' <> 'null'::jsonb or v_game -> 'replay_rate' <> 'null'::jsonb then
    raise exception 'FAIL 4: 25 seen gave rates: %', v_game;
  end if;
  v_game := pg_temp.game(v_out, 'sqladvice-a4');
  if (v_game ->> 'status', (v_game ->> 'start_rate')::numeric) is distinct from ('review', 0.25)
    or v_game -> 'hold_rate' <> 'null'::jsonb or v_game -> 'replay_rate' <> 'null'::jsonb then
    raise exception 'FAIL 4: 40 seen and 12 plays: %', v_game;
  end if;
  v_game := pg_temp.game(v_out, 'sqladvice-a3');
  if ((v_game ->> 'seen')::integer, (v_game ->> 'started')::integer, (v_game ->> 'plays')::integer, (v_game ->> 'held')::integer) is distinct from (0, 0, 0, 0)
    or v_game -> 'start_rate' <> 'null'::jsonb then
    raise exception 'FAIL 4: a game without a scores row: %', v_game;
  end if;
  if ((v_out ->> 'min_players')::integer, (v_out ->> 'days')::integer) is distinct from (30, private.rank_setting('score_window_days')::integer)
    or (v_out ->> 'at')::timestamptz is distinct from now() then
    raise exception 'FAIL 4: the window, the minimum or the time: %', v_out - 'games' - 'typical';
  end if;
  passed := passed || 'a rate is null under 30 of its base (the counts still given; 40 seen and 12 plays give the start rate only); a game without a scores row reads zeros; the answer names the window, the minimum and the scores'' time'::text;

  -- 5. Typical: the medians over the published games with enough players.
  if (v_out -> 'typical' ->> 'from', (v_out -> 'typical' ->> 'games')::integer, (v_out -> 'typical' ->> 'start_rate')::numeric, (v_out -> 'typical' ->> 'hold_rate')::numeric,
      (v_out -> 'typical' ->> 'quick_exit_rate')::numeric, (v_out -> 'typical' ->> 'replay_rate')::numeric)
    is distinct from ('games', 6, 0.4, 0.35, 0.15, 0.1) then
    raise exception 'FAIL 5: the typical numbers: %', v_out -> 'typical';
  end if;
  passed := passed || 'typical: the medians over the 6 published games with 30 impressions and 30 plays (0.4, 0.35, 0.15, 0.1); a hidden game, a game in review and games with too few players left out'::text;

  -- 6. Under 5 such games: the ranking's priors.
  update public.games set status = 'hidden' where id in ('sqladvice-t3', 'sqladvice-t4');
  v_out := pg_temp.call(v_admin, b, false);
  if (v_out -> 'typical' ->> 'from', (v_out -> 'typical' ->> 'games')::integer, (v_out -> 'typical' ->> 'start_rate')::numeric, (v_out -> 'typical' ->> 'hold_rate')::numeric,
      (v_out -> 'typical' ->> 'quick_exit_rate')::numeric, (v_out -> 'typical' ->> 'replay_rate')::numeric)
    is distinct from ('defaults', 4, round(private.rank_setting('prior_play_rate')::numeric, 3), round(private.rank_setting('prior_hold_rate')::numeric, 3),
      round(private.rank_setting('prior_quick_exit_rate')::numeric, 3), round(private.rank_setting('prior_replay_rate')::numeric, 3)) then
    raise exception 'FAIL 6: the typical numbers from 4 games: %', v_out -> 'typical';
  end if;
  passed := passed || 'under 5 games with enough players the typical numbers are the ranking''s priors (from: defaults)'::text;

  -- 7. No client reads the scores themselves; the function's settings.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform 1 from public.game_scores limit 1;
    raise exception 'FAIL 7: a creator reads public.game_scores';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  select p.prosecdef, p.proconfig into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'my_games_reactions';
  if not coalesce(v_def.prosecdef, false) or not coalesce(v_def.proconfig @> array['search_path=""'], false) then
    raise exception 'FAIL 7: my_games_reactions is not security definer with an empty search_path (%, %)', v_def.prosecdef, v_def.proconfig;
  end if;
  passed := passed || 'no client reads game_scores; security definer, empty search_path'::text;

  raise exception 'PASS: all % creator-advice checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
