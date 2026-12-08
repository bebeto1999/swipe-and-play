-- The merge (2026-12-08, the owner's decision 4): the old engine's games leave the database (20261208010000_remove_engine_
-- games.sql, private.remove_engine_games). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the
-- migrations, that one last. Never on prod. Written by the merge, NOT RUN yet: the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: a player (Pia), an engine game (sqlrm-old, source engine) and a build game (sqlrm-keep,
-- source submitted), each with a row in every table keyed by game, and a report on each; then the function, checking: no
-- client may run it; every row of the engine game is gone (and no engine game is left at all); every row of the build game is
-- kept; the reports (the moderation trail) are kept for both; the answer counts at least the rows made here; a second run
-- finds nothing. The block ALWAYS ends with an error on purpose, so nothing it made or removed is kept (the DEV project's own
-- engine games come back too): the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  p uuid := gen_random_uuid();
  v_def jsonb := '{"v":2,"id":"sqlrm-old","title":"Old Hop","creator":"Swipe And Play","tags":[],"length":"short","counts":[],"things":[],"cards":[]}';
  v_games text[] := array['sqlrm-old', 'sqlrm-keep'];
  v_game text;
  v_result jsonb;
  v_again jsonb;
  v_left integer;
begin
  if has_function_privilege('anon', 'private.remove_engine_games()', 'execute')
    or has_function_privilege('authenticated', 'private.remove_engine_games()', 'execute') then
    raise exception 'FAIL 1: a client may run private.remove_engine_games()';
  end if;

  insert into auth.users (id, aud, role, is_anonymous) values (p, 'authenticated', 'authenticated', false);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at) values (p, 'guestRmP', 'account', 'adult', null);
  update public.profiles set handle = 'sqlrm_pia', avatar = 'star-pink' where id = p;

  insert into public.games (id, source, template, title, creator, category, moods, length, definition, build_url, status)
  values ('sqlrm-old', 'engine', 'deck-run', 'Old Hop', 'Swipe And Play', 'runner', '{}', 'short', v_def, null, 'published'),
    ('sqlrm-keep', 'submitted', 'html5', 'Kept Hop', 'Swipe And Play', 'physics', '{}', 'short', null, '/builds/sqlrm-keep/', 'published');

  foreach v_game in array v_games loop
    insert into public.comments (game_id, author) values (v_game, p);
    insert into public.game_records (game, user_id, score, seconds, run, claim) values (v_game, p, 100, 30, '{}', 1);
    insert into public.likes (user_id, game) values (p, v_game);
    insert into public.saves (user_id, game) values (p, v_game);
    insert into public.play_history (user_id, game, first_at, last_at, plays, seconds) values (p, v_game, now(), now(), 1, 30);
    insert into public.challenges (user_id, kind, id, game, target, at) values (p, 'sent', 'sqlrm-' || v_game, v_game, 100, now());
    insert into public.game_bests (game, user_id, best, at) values (v_game, p, 100, now());
    insert into public.events (id, user_id, v, at, who, session, game, name) values ('sqlrmev-' || v_game, p, 1, now(), 'sqlrmPia', 'sqlrmS1', v_game, 'play-start');
    insert into public.event_hourly (game, hour, plays) values (v_game, date_trunc('hour', now()) - interval '1 day', 1);
    insert into public.game_scores (game, play_rate, hold_rate, replay_rate, quality) values (v_game, 0.5, 0.5, 0.1, 0.5)
      on conflict (game) do nothing;
    insert into public.game_exit_hist (game, day, bucket, exits) values (v_game, current_date - 1, 10, 1);
    insert into public.reports (id, reporter, game, reason, status) values ('sqlrmrp-' || v_game, p, v_game, 'broken', 'dismissed');
  end loop;

  v_result := private.remove_engine_games();

  -- 2. The engine game's rows are gone, and no engine game is left.
  if exists (select 1 from public.games g where g.source = 'engine') then raise exception 'FAIL 2: an engine game is left'; end if;
  select (select count(*) from public.games where id = 'sqlrm-old')
    + (select count(*) from public.comments where game_id = 'sqlrm-old')
    + (select count(*) from public.game_records where game = 'sqlrm-old')
    + (select count(*) from public.likes where game = 'sqlrm-old')
    + (select count(*) from public.saves where game = 'sqlrm-old')
    + (select count(*) from public.play_history where game = 'sqlrm-old')
    + (select count(*) from public.challenges where game = 'sqlrm-old')
    + (select count(*) from public.game_bests where game = 'sqlrm-old')
    + (select count(*) from public.events where game = 'sqlrm-old')
    + (select count(*) from public.event_hourly where game = 'sqlrm-old')
    + (select count(*) from public.game_scores where game = 'sqlrm-old')
    + (select count(*) from public.game_exit_hist where game = 'sqlrm-old')
    into v_left;
  if v_left <> 0 then raise exception 'FAIL 2: % rows of the engine game are left', v_left; end if;

  -- 3. Every row of the build game is kept.
  select (select count(*) from public.games where id = 'sqlrm-keep')
    + (select count(*) from public.comments where game_id = 'sqlrm-keep')
    + (select count(*) from public.game_records where game = 'sqlrm-keep')
    + (select count(*) from public.likes where game = 'sqlrm-keep')
    + (select count(*) from public.saves where game = 'sqlrm-keep')
    + (select count(*) from public.play_history where game = 'sqlrm-keep')
    + (select count(*) from public.challenges where game = 'sqlrm-keep')
    + (select count(*) from public.game_bests where game = 'sqlrm-keep')
    + (select count(*) from public.events where game = 'sqlrm-keep')
    + (select count(*) from public.event_hourly where game = 'sqlrm-keep')
    + (select count(*) from public.game_scores where game = 'sqlrm-keep')
    + (select count(*) from public.game_exit_hist where game = 'sqlrm-keep')
    into v_left;
  if v_left <> 12 then raise exception 'FAIL 3: the build game kept % of its 12 rows', v_left; end if;

  -- 4. The moderation trail stays for both.
  if (select count(*) from public.reports where id in ('sqlrmrp-sqlrm-old', 'sqlrmrp-sqlrm-keep')) <> 2 then
    raise exception 'FAIL 4: a report went with its game';
  end if;

  -- 5. The answer counts at least what was made here, one key per table.
  if (select count(*) from jsonb_object_keys(v_result)) <> 12 then raise exception 'FAIL 5: the answer has the keys %', v_result; end if;
  if exists (select 1 from jsonb_each(v_result) e where (e.value)::bigint < 1) then raise exception 'FAIL 5: the answer was %', v_result; end if;

  -- 6. A second run finds nothing.
  v_again := private.remove_engine_games();
  if exists (select 1 from jsonb_each(v_again) e where (e.value)::bigint <> 0) then raise exception 'FAIL 6: a second run gave %', v_again; end if;

  raise exception 'PASS: the old engine''s games leave with their rows, build games and reports stay (this DEV project: %)', v_result;
end;
$test$;
