-- Step 33: pull on first report, the abuse guard and the review. Run in the SQL editor of the DEV
-- project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it makes fixture games (published, hidden, proven) and five anonymous players, files
-- reports AS those players (the "authenticated" role with their JWT claims, as PostgREST does), and
-- runs the review as the owner, checking: the first report pulls a published game into review for
-- everyone and logs it; a hidden game stays hidden; a game already in review is not pulled twice; the
-- review queue; the daily limit (the 11th report is refused with 23514, a batch crossing it as a whole,
-- a report sent again is not counted); restore_game and remove_game change the status, settle the open
-- reports and log; a player whose report was dismissed cannot pull the game again alone; no client can
-- read the queue or the log or run the review; the reserved check ids and clear_check_reports(); and
-- the knob for proven games. The block ALWAYS ends with an error on purpose, so nothing it made or
-- changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one
-- that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  s uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  v_state text;
  v_result jsonb;
  v_row record;
  n bigint;
  i integer;
  passed text[] := '{}';
begin
  -- A report as a player (insert ... on conflict (id) do nothing, as the app's reports sync sends it);
  -- returns null when stored or skipped, else the SQLSTATE.
  create function pg_temp.report(p_admin text, p_user uuid, p_id text, p_game text, p_reason text default 'broken')
  returns text language plpgsql as $f$
  declare v_code text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', true)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      insert into public.reports (id, game, reason) values (p_id, p_game, p_reason) on conflict (id) do nothing;
    exception when others then
      v_code := sqlstate;
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_code;
  end $f$;
  -- A statement as a player; returns null when it ran, else the SQLSTATE.
  create function pg_temp.as_player(p_admin text, p_user uuid, p_sql text)
  returns text language plpgsql as $f$
  declare v_code text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', true)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql;
    exception when others then
      v_code := sqlstate;
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_code;
  end $f$;
  create function pg_temp.status(p_game text) returns text language sql as $f$ select g.status from public.games g where g.id = p_game $f$;
  create function pg_temp.logged(p_game text, p_action text) returns bigint language sql as $f$
    select count(*) from private.moderation_log l where l.game = p_game and l.action = p_action $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select u, 'authenticated', 'authenticated', true from unnest(array[a, b, c, s, t]) as u;
  insert into public.profiles (id, former_guest_id, kind)
  select x.u, 'guestMod' || x.k, 'anon' from unnest(array[a, b, c, s, t]) with ordinality as x(u, k);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  select x.id, 'engine', 'tap-timing', x.id, 'SQL test', 'timing', '{chill}', 'short', jsonb_build_object('id', x.id), x.status
  from (values ('sqltest-m1', 'published'), ('sqltest-m2', 'hidden'), ('sqltest-m3', 'published'), ('sqltest-m4', 'published')) as x(id, status);
  -- sqltest-m3 is proven (its trial is over, its quality above the prior's); the others have no data.
  insert into private.feed_prior (id, play_rate, hold_rate, replay_rate, quality) values (true, 0.35, 0.40, 0.10, 0.10)
  on conflict (id) do update set quality = excluded.quality;
  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  values ('sqltest-m3', 1000, 0.5, 0.5, 0.1, 0.30, false)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;

  -- 1. The first report pulls a published game into review for everyone, logged.
  v_state := pg_temp.report(v_admin, a, 'sqltestMod01', 'sqltest-m1', 'broken');
  if v_state is not null then raise exception 'FAIL: the first report was refused (%)', v_state; end if;
  if pg_temp.status('sqltest-m1') <> 'review' or pg_temp.logged('sqltest-m1', 'pull') <> 1 then
    raise exception 'FAIL: the first report left sqltest-m1 % (pulls logged %)', pg_temp.status('sqltest-m1'), pg_temp.logged('sqltest-m1', 'pull');
  end if;
  select * into v_row from private.moderation_log l where l.game = 'sqltest-m1' and l.action = 'pull';
  if v_row.report <> 'sqltestMod01' or v_row.actor <> 'first report' or v_row.from_status <> 'published' or v_row.to_status <> 'review' or v_row.reports <> 1 then
    raise exception 'FAIL: the pull was logged as %', row_to_json(v_row);
  end if;
  if pg_temp.as_player(v_admin, b, 'do $x$ begin if (select count(*) from public.games where id = ''sqltest-m1'') <> 0 then raise exception ''visible''; end if; end $x$') is not null then
    raise exception 'FAIL: another player still reads the pulled game';
  end if;
  passed := passed || 'the first report pulls a published game into review for everyone, logged with its report'::text;

  -- 2. A hidden game stays hidden; a game in review is not pulled twice.
  v_state := pg_temp.report(v_admin, a, 'sqltestMod02', 'sqltest-m2', 'scary');
  if v_state is not null or pg_temp.status('sqltest-m2') <> 'hidden' or pg_temp.logged('sqltest-m2', 'pull') <> 0 then
    raise exception 'FAIL: a report changed the hidden game (% %, %)', v_state, pg_temp.status('sqltest-m2'), pg_temp.logged('sqltest-m2', 'pull');
  end if;
  v_state := pg_temp.report(v_admin, b, 'sqltestMod03', 'sqltest-m1', 'scary');
  if v_state is not null or pg_temp.status('sqltest-m1') <> 'review' or pg_temp.logged('sqltest-m1', 'pull') <> 1 then
    raise exception 'FAIL: a second report on a game in review: % % %', v_state, pg_temp.status('sqltest-m1'), pg_temp.logged('sqltest-m1', 'pull');
  end if;
  passed := passed || 'a hidden game stays hidden; a game already in review is not pulled again'::text;

  -- 3. The review queue: the pulled game first, with its open reports, players, reasons and times.
  select * into v_row from private.review_queue q where q.game = 'sqltest-m1';
  if v_row is null or v_row.status <> 'review' or v_row.open_reports <> 2 or v_row.reporters <> 2
     or v_row.reasons <> '{"broken": 1, "scary": 1}'::jsonb or v_row.first_report > v_row.last_report or v_row.pulled_at is null then
    raise exception 'FAIL: the queue shows sqltest-m1 as %', row_to_json(v_row);
  end if;
  if not exists (select 1 from private.review_queue q where q.game = 'sqltest-m2' and q.status = 'hidden' and q.open_reports = 1)
     or exists (select 1 from private.review_queue q where q.game = 'sqltest-m4') then
    raise exception 'FAIL: the queue lists the wrong games';
  end if;
  passed := passed || 'the review queue lists the pulled game with 2 open reports from 2 players, reasons {broken 1, scary 1}, first and last report and when it was pulled'::text;

  -- 4. The daily limit: 10 reports a day per player; the 11th is refused with 23514 (the app drops it
  --    for good), a batch crossing the limit as a whole; a report sent again is not counted; another
  --    player is not affected.
  v_state := pg_temp.as_player(v_admin, s, 'insert into public.reports (id, game, reason) select ''sqltestSpam'' || lpad(g::text, 2, ''0''), ''sqltest-none-'' || g, ''other'' from generate_series(1, 11) g on conflict (id) do nothing');
  if v_state is distinct from '23514' or exists (select 1 from public.reports r where r.reporter = s) then
    raise exception 'FAIL: a batch of 11 reports gave % and stored some', v_state;
  end if;
  for i in 1 .. 10 loop
    v_state := pg_temp.report(v_admin, s, 'sqltestSpam' || lpad(i::text, 2, '0'), 'sqltest-none-' || i, 'other');
    if v_state is not null then raise exception 'FAIL: report % of 10 was refused (%)', i, v_state; end if;
  end loop;
  v_state := pg_temp.report(v_admin, s, 'sqltestSpam11', 'sqltest-m4', 'other');
  if v_state is distinct from '23514' or pg_temp.status('sqltest-m4') <> 'published' then
    raise exception 'FAIL: the 11th report gave % (sqltest-m4 %)', v_state, pg_temp.status('sqltest-m4');
  end if;
  v_state := pg_temp.report(v_admin, s, 'sqltestSpam03', 'sqltest-none-3', 'other');
  if v_state is not null then raise exception 'FAIL: a report sent again after the limit was refused (%)', v_state; end if;
  select count(*) into n from public.reports r where r.reporter = s;
  if n <> 10 then raise exception 'FAIL: the player has % reports stored', n; end if;
  v_state := pg_temp.report(v_admin, t, 'sqltestMod04', 'sqltest-none-x', 'other');
  if v_state is not null then raise exception 'FAIL: another player''s report was refused (%)', v_state; end if;
  passed := passed || 'at most 10 reports a day per player: the 11th is refused (23514) and pulls nothing, a batch crossing the limit is refused whole, a resend is not counted, other players are not affected'::text;

  -- 5. Restore: published again, its open reports dismissed, logged.
  v_result := private.restore_game('sqltest-m1', 'Reviewed: fine');
  if pg_temp.status('sqltest-m1') <> 'published' or (v_result ->> 'reports_dismissed')::integer <> 2 or v_result ->> 'from' <> 'review'
     or exists (select 1 from public.reports r where r.game = 'sqltest-m1' and r.status <> 'dismissed')
     or not exists (select 1 from private.moderation_log l where l.game = 'sqltest-m1' and l.action = 'restore' and l.from_status = 'review' and l.to_status = 'published' and l.reports = 2 and l.reason = 'Reviewed: fine') then
    raise exception 'FAIL: restore_game gave % (status %)', v_result, pg_temp.status('sqltest-m1');
  end if;
  passed := passed || 'restore_game publishes the game again, dismisses its open reports and logs it'::text;

  -- 6. A player whose report was dismissed cannot pull the game again alone; a new player can.
  v_state := pg_temp.report(v_admin, a, 'sqltestMod05', 'sqltest-m1', 'broken');
  if v_state is not null or pg_temp.status('sqltest-m1') <> 'published' then
    raise exception 'FAIL: the dismissed reporter pulled the game again (% %)', v_state, pg_temp.status('sqltest-m1');
  end if;
  v_state := pg_temp.report(v_admin, c, 'sqltestMod06', 'sqltest-m1', 'hateful');
  if v_state is not null or pg_temp.status('sqltest-m1') <> 'review' or pg_temp.logged('sqltest-m1', 'pull') <> 2 then
    raise exception 'FAIL: a new player''s report did not pull the restored game (% %)', v_state, pg_temp.status('sqltest-m1');
  end if;
  passed := passed || 'after a restore, a player whose report was dismissed cannot pull the game again alone; another player''s first report does'::text;

  -- 7. Remove: hidden, its open reports upheld, logged with the reason (required).
  begin
    perform private.remove_game('sqltest-m1', '  ');
    raise exception 'FAIL: remove_game without a reason ran' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform private.restore_game('sqltest-nothing');
    raise exception 'FAIL: restore_game of a missing game ran' using errcode = 'P0001';
  exception when no_data_found then null;
  end;
  v_result := private.remove_game('sqltest-m1', 'Copies another game''s art');
  if pg_temp.status('sqltest-m1') <> 'hidden' or (v_result ->> 'reports_upheld')::integer <> 2
     or not exists (select 1 from public.reports r where r.id = 'sqltestMod06' and r.status = 'upheld')
     or not exists (select 1 from private.moderation_log l where l.game = 'sqltest-m1' and l.action = 'remove' and l.from_status = 'review' and l.to_status = 'hidden' and l.reason = 'Copies another game''s art') then
    raise exception 'FAIL: remove_game gave % (status %)', v_result, pg_temp.status('sqltest-m1');
  end if;
  v_state := pg_temp.report(v_admin, b, 'sqltestMod07', 'sqltest-m1', 'broken');
  if pg_temp.status('sqltest-m1') <> 'hidden' then raise exception 'FAIL: a report after the removal changed the game'; end if;
  passed := passed || 'remove_game hides the game, upholds its open reports and logs the reason (required); a missing game is an error'::text;

  -- 8. No client reads the queue or the log, or runs the review.
  for v_row in
    select * from (values
      ('select count(*) from private.review_queue'),
      ('select count(*) from private.moderation_log'),
      ('select private.restore_game(''sqltest-m1'')'),
      ('select private.remove_game(''sqltest-m4'', ''x'')'),
      ('update public.games set status = ''published'' where id = ''sqltest-m1''')
    ) as x(stmt)
  loop
    v_state := pg_temp.as_player(v_admin, a, v_row.stmt);
    if v_state is distinct from '42501' then raise exception 'FAIL: a player ran "%" (%)', v_row.stmt, coalesce(v_state, 'allowed'); end if;
  end loop;
  if pg_temp.status('sqltest-m1') <> 'hidden' or pg_temp.status('sqltest-m4') <> 'published' then raise exception 'FAIL: a player changed a game'; end if;
  passed := passed || 'a player cannot read the review queue or the moderation log, run restore_game or remove_game, or change a game'::text;

  -- 9. The reserved check ids: no game may use one; clear_check_reports() deletes the caller's own
  --    reports on them, nothing else; a request without a session cannot call it.
  begin
    insert into public.games (id, source, template, title, creator, category, length, definition, status)
    values ('sap-check-x', 'engine', 'tap-timing', 'x', 'x', 'timing', 'short', '{}', 'published');
    raise exception 'FAIL: a game took a reserved check id' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  v_state := pg_temp.report(v_admin, t, 'sqltestChk01', 'sap-check-abc', 'other');
  v_state := coalesce(v_state, pg_temp.report(v_admin, b, 'sqltestChk02', 'sap-check-abc', 'other'));
  if v_state is not null then raise exception 'FAIL: a report on a check id was refused (%)', v_state; end if;
  v_state := pg_temp.as_player(v_admin, t, 'do $x$ begin if public.clear_check_reports() <> 1 then raise exception ''count''; end if; end $x$');
  if v_state is not null or exists (select 1 from public.reports r where r.id = 'sqltestChk01')
     or not exists (select 1 from public.reports r where r.id = 'sqltestChk02') or not exists (select 1 from public.reports r where r.id = 'sqltestMod04') then
    raise exception 'FAIL: clear_check_reports (%)', v_state;
  end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.clear_check_reports();
    raise exception 'FAIL: a request without a session called clear_check_reports' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  passed := passed || 'no game may take a reserved sap-check- id; clear_check_reports() deletes only the caller''s own reports on them'::text;

  -- 10. The knob for proven games: by default a proven game is pulled by its first report too; raised
  --     to 2 (an owner decision, private.moderation_setting), one report pulls an untested game but not
  --     a proven one, a second player's does.
  if not private.game_is_proven('sqltest-m3') or private.game_is_proven('sqltest-m4') or private.pull_threshold('sqltest-m3') <> 1 or private.pull_threshold('sqltest-m4') <> 1 then
    raise exception 'FAIL: proven %/%, thresholds %/%', private.game_is_proven('sqltest-m3'), private.game_is_proven('sqltest-m4'), private.pull_threshold('sqltest-m3'), private.pull_threshold('sqltest-m4');
  end if;
  create or replace function private.moderation_setting(p_name text) returns double precision language sql immutable set search_path = ''
  as $f$ select case p_name when 'pull_threshold' then 1 when 'pull_threshold_proven' then 2 when 'reports_per_day' then 10 end::double precision $f$;
  v_state := coalesce(pg_temp.report(v_admin, a, 'sqltestMod08', 'sqltest-m3', 'other'), pg_temp.report(v_admin, a, 'sqltestMod09', 'sqltest-m4', 'other'));
  if v_state is not null or pg_temp.status('sqltest-m3') <> 'published' or pg_temp.status('sqltest-m4') <> 'review' then
    raise exception 'FAIL: with the knob at 2: % (proven %, untested %)', v_state, pg_temp.status('sqltest-m3'), pg_temp.status('sqltest-m4');
  end if;
  v_state := pg_temp.report(v_admin, c, 'sqltestMod10', 'sqltest-m3', 'other');
  if v_state is not null or pg_temp.status('sqltest-m3') <> 'review' then
    raise exception 'FAIL: two players did not pull the proven game (% %)', v_state, pg_temp.status('sqltest-m3');
  end if;
  passed := passed || 'the knob for proven games: 1 by default; raised to 2, a proven game needs two players'' reports while an untested one goes at the first'::text;

  raise exception 'PASS: all % moderation checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
