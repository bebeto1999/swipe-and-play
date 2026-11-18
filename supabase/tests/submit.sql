-- Step 35: creator games sent for review (submit_game). Run in the SQL editor of the DEV project
-- (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it makes an anonymous player, a second anonymous player, a signed-in account with a
-- Google first name and a fourth player for the daily limit, then calls the creator functions AS those
-- players (the "authenticated" role with their JWT claims, as PostgREST does) and the review as the
-- owner, checking: a request without a session can call none of them; a valid game lands in review
-- under its sender with the server's own creator name (a guest's "a guest", an account's first name,
-- never what the game said); nobody reads a game in review through the table, the sender sees it in
-- my_games(); the shape checks refuse what the editor never makes (a clip, handle mode, an R2 URL,
-- another slot's picture, a missing slot or text, a param off its range or step, an unknown param or
-- pattern, too many levels or moods, a length the levels do not run, an unknown template, another
-- major, a bad id, over 64 KB), each with 22023 and nothing stored; another player cannot take or
-- overwrite the game, nor a catalog game's id; the daily limit (the 11th refused with 23514 and the
-- constraint games_daily_limit); withdraw_game (own games in review only); publish_game (the owner;
-- catalog games refused; no client can run it or read the submission log); a resubmission of a
-- published game goes back to review; delete_my_data takes the sender's games. The block ALWAYS ends
-- with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when
-- every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  v_game jsonb := '{"id":"sqltest-c1","template":"runner","version":"1.1.0","title":"SQL Run","creator":"Mallory","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{"speed":6.5,"coins":true,"theme":"dusk"},"texts":{"title":"SQL Run"},"levels":[{"pattern":"flat","seed":1}]}';
  v_result jsonb;
  v_row record;
  v_case record;
  n bigint;
  i integer;
  passed text[] := '{}';
begin
  -- A call as a player (anonymous or not); returns the call's jsonb, or {"code": <SQLSTATE>, "message": ...}.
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
      if sqlstate = '23514' then
        v_out := v_out || jsonb_build_object('limit', sqlerrm like 'submit limit:%');
      end if;
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  create function pg_temp.submit(p_admin text, p_user uuid, p_anonymous boolean, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.submit_game(%L::jsonb)', p_game)) $f$;
  create function pg_temp.status(p_game text) returns text language sql as $f$ select g.status from public.games g where g.id = p_game $f$;

  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', x.anon, x.meta
  from (values (a, true, '{}'::jsonb), (b, true, '{}'::jsonb), (c, false, '{"full_name": "Ana Lopez", "email": "ana@example.com"}'::jsonb), (d, true, '{}'::jsonb)) as x(u, anon, meta);
  insert into public.profiles (id, former_guest_id, kind)
  select x.u, 'guestSub' || x.k, case when x.u = c then 'account' else 'anon' end from unnest(array[a, b, c, d]) with ordinality as x(u, k);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  values ('sqltest-cat', 'engine', 'runner', 'Catalog game', 'SQL test', 'runner', '{}', 'short', '{"id": "sqltest-cat"}', 'published');

  -- 1. No session: none of the creator's calls.
  perform set_config('role', 'anon', true);
  begin
    perform public.submit_game(v_game);
    raise exception 'FAIL: a request without a session called submit_game' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.my_games();
    raise exception 'FAIL: a request without a session called my_games' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_game('sqltest-c1');
    raise exception 'FAIL: a request without a session called withdraw_game' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  passed := passed || 'a request without a session can call none of submit_game, my_games, withdraw_game'::text;

  -- 2. A guest's valid game lands in review, under the guest, named "a guest" by the server.
  v_result := pg_temp.submit(v_admin, a, true, v_game);
  if v_result ->> 'status' is distinct from 'review' or v_result ->> 'creator' is distinct from 'a guest' then
    raise exception 'FAIL: a valid game: %', v_result;
  end if;
  select g.* into v_row from public.games g where g.id = 'sqltest-c1';
  if v_row.status <> 'review' or v_row.submitted_by <> a or v_row.source <> 'engine' or v_row.category <> 'runner' or v_row.creator <> 'a guest'
    or v_row.moods <> '{silly}' or v_row.length <> 'short' or v_row.definition ->> 'creator' <> 'a guest' or v_row.definition -> 'params' ->> 'speed' <> '6.5' or v_row.preview is not null then
    raise exception 'FAIL: the stored game: % % % % % %', v_row.status, v_row.submitted_by = a, v_row.category, v_row.creator, v_row.moods, v_row.definition;
  end if;
  passed := passed || 'a guest''s valid game is stored in review under the guest, the name on the card "a guest" (the server''s, not the game''s "Mallory")'::text;

  -- 3. Nobody reads it through the table (published only); the sender sees it in my_games().
  v_result := pg_temp.call(v_admin, a, true, 'select count(*)::text::jsonb from public.games where id = ''sqltest-c1''');
  if v_result::text <> '0' then
    raise exception 'FAIL: the sender read its game in review through the table: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, true, 'select count(*)::text::jsonb from public.games where id = ''sqltest-c1''');
  if v_result::text <> '0' then
    raise exception 'FAIL: another player read a game in review: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, true, 'select coalesce(jsonb_agg(to_jsonb(m)), ''[]'') from public.my_games() m');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'id' <> 'sqltest-c1' or v_result -> 0 ->> 'status' <> 'review' then
    raise exception 'FAIL: my_games for the sender: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, true, 'select coalesce(jsonb_agg(to_jsonb(m)), ''[]'') from public.my_games() m');
  if jsonb_array_length(v_result) <> 0 then
    raise exception 'FAIL: my_games for another player: %', v_result;
  end if;
  passed := passed || 'nobody reads a game in review through the table (RLS: published only); my_games() shows the sender its own and no one else''s'::text;

  -- 4. An account's game carries its first name (never the email).
  v_result := pg_temp.submit(v_admin, c, false, jsonb_set(v_game, '{id}', '"sqltest-c2"'));
  if v_result ->> 'creator' is distinct from 'Ana' or pg_temp.status('sqltest-c2') <> 'review' then
    raise exception 'FAIL: an account''s game: %', v_result;
  end if;
  passed := passed || 'an account''s game carries its first name from the sign-in (Ana), never the email'::text;

  -- 5. The shape checks: each refused with 22023, nothing stored.
  for v_case in
    select * from (values
      ('a clip', v_game || '{"preview": {"clip": "/x.mp4"}}'),
      ('handle mode', v_game || '{"handleMode": true}'),
      ('an R2 URL', jsonb_set(v_game, '{assets,runner}', '"https://pub-x.r2.dev/library/runner/runner/neon.1234abcd.svg"')),
      ('another slot''s picture', jsonb_set(v_game, '{assets,runner}', '"/library/runner/coin/neon.svg"')),
      ('a picture as a sound', jsonb_set(v_game, '{assets,jump}', '"/library/runner/jump/chip.svg"')),
      ('a missing slot', v_game #- '{assets,crash}'),
      ('an unknown slot', jsonb_set(v_game, '{assets,hat}', '"/library/runner/hat/neon.svg"')),
      ('a param over its range', jsonb_set(v_game, '{params,speed}', '99')),
      ('a param off its step', jsonb_set(v_game, '{params,speed}', '6.3')),
      ('a boolean as a string', jsonb_set(v_game, '{params,coins}', '"yes"')),
      ('an unknown choice', jsonb_set(v_game, '{params,theme}', '"noon"')),
      ('an unknown param', jsonb_set(v_game, '{params,lava}', '1')),
      ('a long card text', jsonb_set(v_game, '{texts,title}', to_jsonb(repeat('x', 25)))),
      ('a missing title text', jsonb_set(v_game, '{texts}', '{}')),
      ('an unknown pattern', jsonb_set(v_game, '{levels}', '[{"pattern": "lava"}]')),
      ('too many levels', jsonb_set(v_game, '{levels}', (select jsonb_agg('{"pattern": "flat"}'::jsonb) from generate_series(1, 9)))),
      ('no levels', jsonb_set(v_game, '{levels}', '[]')),
      ('a level speed off its range', jsonb_set(v_game, '{levels}', '[{"pattern": "flat", "speed": 3}]')),
      ('four moods', jsonb_set(v_game, '{tags}', '["chill", "aim", "silly", "brainy"]')),
      ('an unknown mood', jsonb_set(v_game, '{tags}', '["scary"]')),
      ('a length the levels do not run', jsonb_set(v_game, '{levels}', '[{"pattern": "gaps"}, {"pattern": "gaps"}, {"pattern": "gaps"}]')),
      ('an unknown template', jsonb_set(v_game, '{template}', '"chess"')),
      ('a third-party source', jsonb_set(v_game, '{source}', '"submitted"')),
      ('another major version', jsonb_set(v_game, '{version}', '"2.0.0"')),
      ('a bad id', jsonb_set(v_game, '{id}', '"Bad Id"')),
      ('an empty title', jsonb_set(v_game, '{title}', '""')),
      ('over 64 KB', jsonb_set(v_game, '{title}', to_jsonb(repeat('x', 70000))))
    ) as x(what, game)
  loop
    v_result := pg_temp.submit(v_admin, b, true, jsonb_set(v_case.game::jsonb, '{id}', (case when v_case.what = 'a bad id' then '"Bad Id"' else '"sqltest-bad"' end)::jsonb));
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: % was not refused with 22023: %', v_case.what, v_result;
    end if;
  end loop;
  if exists (select 1 from public.games g where g.id in ('sqltest-bad', 'Bad Id')) then
    raise exception 'FAIL: a refused game was stored';
  end if;
  passed := passed || 'the shape checks refuse a clip, handle mode, an R2 URL, another slot''s or kind''s file, a missing or unknown slot, params off range, step, type or choices, an unknown param, card text over its max or missing, an unknown pattern, too many or no levels, a speed off range, four or unknown moods, a length the levels do not run, an unknown template, a third-party source, another major, a bad id, an empty title, over 64 KB (22023, nothing stored)'::text;

  -- 6. Another player cannot take or overwrite the game, nor a catalog game's id.
  v_result := pg_temp.submit(v_admin, b, true, jsonb_set(v_game, '{title}', '"Taken"'));
  if v_result ->> 'code' is distinct from '42501' or (select g.title from public.games g where g.id = 'sqltest-c1') <> 'SQL Run' then
    raise exception 'FAIL: another player overwrote the game: %', v_result;
  end if;
  v_result := pg_temp.submit(v_admin, b, true, jsonb_set(v_game, '{id}', '"sqltest-cat"'));
  if v_result ->> 'code' is distinct from '42501' or pg_temp.status('sqltest-cat') <> 'published' then
    raise exception 'FAIL: a catalog game''s id was taken: %', v_result;
  end if;
  passed := passed || 'another player cannot overwrite a sender''s game, nor take a catalog game''s id (42501)'::text;

  -- 7. The daily limit: 10 a day, the 11th refused for good (23514, games_daily_limit), not stored.
  for i in 1 .. 10 loop
    v_result := pg_temp.submit(v_admin, d, true, jsonb_set(v_game, '{id}', to_jsonb('sqltest-l' || i)));
    if v_result ->> 'status' is distinct from 'review' then
      raise exception 'FAIL: submission % of the day refused: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.submit(v_admin, d, true, jsonb_set(v_game, '{id}', '"sqltest-l11"'));
  if v_result ->> 'code' is distinct from '23514' or (v_result ->> 'limit')::boolean is not true or pg_temp.status('sqltest-l11') is not null then
    raise exception 'FAIL: the 11th submission of the day: %', v_result;
  end if;
  select count(*) into n from private.game_submissions s where s.user_id = d;
  if n <> 10 then
    raise exception 'FAIL: % submissions logged for the limit player', n;
  end if;
  passed := passed || 'at most 10 submissions a day per player: the 11th is refused with 23514 (games_daily_limit) and not stored'::text;

  -- 8. withdraw_game: one's own games in review only.
  v_result := pg_temp.call(v_admin, b, true, 'select to_jsonb(public.withdraw_game(''sqltest-l1''))');
  if v_result::text <> 'false' or pg_temp.status('sqltest-l1') <> 'review' then
    raise exception 'FAIL: another player withdrew a game: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, d, true, 'select to_jsonb(public.withdraw_game(''sqltest-l1''))');
  if v_result::text <> 'true' or pg_temp.status('sqltest-l1') is not null then
    raise exception 'FAIL: the sender could not withdraw its game: %', v_result;
  end if;
  passed := passed || 'withdraw_game takes back the caller''s own game in review, never another player''s'::text;

  -- 9. The owner publishes a submitted game (logged); catalog games are refused; no client can run it or read the log.
  v_result := private.publish_game('sqltest-c1', 'SQL test');
  if pg_temp.status('sqltest-c1') <> 'published' or (select count(*) from private.moderation_log l where l.game = 'sqltest-c1' and l.action = 'publish') <> 1 then
    raise exception 'FAIL: publish_game: % %', v_result, pg_temp.status('sqltest-c1');
  end if;
  begin
    perform private.publish_game('sqltest-cat');
    raise exception 'FAIL: publish_game took a catalog game' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  v_result := pg_temp.call(v_admin, a, true, 'select private.publish_game(''sqltest-c2'')');
  if v_result ->> 'code' is distinct from '42501' or pg_temp.status('sqltest-c2') <> 'review' then
    raise exception 'FAIL: a client ran publish_game: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, true, 'select count(*)::text::jsonb from private.game_submissions');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read the submission log: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, true, 'select count(*)::text::jsonb from public.games where id = ''sqltest-c1''');
  if v_result::text <> '1' then
    raise exception 'FAIL: a published creator game is not readable: %', v_result;
  end if;
  passed := passed || 'publish_game (the owner) publishes a submitted game and logs it, refuses a catalog game; no client runs it or reads the submission log; a published game is readable by all'::text;

  -- 10. An edit of a published game goes back to review; a withdraw cannot take a published game.
  v_result := pg_temp.call(v_admin, a, true, 'select to_jsonb(public.withdraw_game(''sqltest-c1''))');
  if v_result::text <> 'false' or pg_temp.status('sqltest-c1') <> 'published' then
    raise exception 'FAIL: a published game was withdrawn: %', v_result;
  end if;
  v_result := pg_temp.submit(v_admin, a, true, jsonb_set(v_game, '{title}', '"SQL Run 2"'));
  if v_result ->> 'status' is distinct from 'review' or pg_temp.status('sqltest-c1') <> 'review' or (select g.title from public.games g where g.id = 'sqltest-c1') <> 'SQL Run 2' then
    raise exception 'FAIL: the resubmission: % %', v_result, pg_temp.status('sqltest-c1');
  end if;
  passed := passed || 'a published game sent again with an edit goes back to review; withdraw_game leaves a published game alone'::text;

  -- 11. delete_my_data takes the sender's games and submission rows.
  v_result := pg_temp.call(v_admin, d, true, 'select public.delete_my_data()');
  if (v_result ->> 'games')::integer <> 9 or exists (select 1 from public.games g where g.submitted_by = d) or exists (select 1 from private.game_submissions s where s.user_id = d) then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s submitted games and submission rows (and says how many games)'::text;

  raise exception 'PASS: all % submit_game checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
