-- Game descriptions (2026-12-09): one or two lines under the title on the feed card, stored with a published Studio game
-- (20261210040000_game_descriptions.sql: public.games.description, private.review_game_issue and public.finish_review
-- redefined). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, that one last (trial
-- order: records_counts, comments_social, weekly_crowns, then this one). Never on prod. Written with the migration, NOT RUN
-- yet: the owner runs it once the migration is applied.
--
-- One DO block: it adds a TEST review job secret's hash (the real one is never needed here), makes two adult accounts
-- (Ana, who publishes, and Bo, who reads), puts reviews straight into 'reviewing' (as a claim leaves them) and finishes
-- them as the review job does (the "anon" role, the publishable key alone), checking: a published game stores its
-- description (one line or two, 120 characters counted as Postgres counts them, an emoji one), its readiness as before; a
-- listing without one, or with JSON null, stores null; a description that breaks the rule (empty, 121 characters, three
-- lines, a tab or another control character, a space at either end of a line, a blank line, a run of spaces, not text) is
-- refused (22023, "description: ...") and leaves the review reviewing with no game; another unknown field is still
-- refused; players (anon and signed in) read the column; no client calls private.review_game_issue; the column holds only
-- 1 to 120 characters on at most two lines (check constraint). The block ALWAYS ends with an error on purpose, so nothing
-- it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that
-- did not.

do $test$
declare
  v_admin text := current_user;
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_listing jsonb := '{"title":"Lantern Leap","moods":["chill"],"length":"short","category":"timing","handleMode":false}';
  v_ready jsonb := '{"score":86,"passed":true,"checks":[{"id":"light","ok":true},{"id":"cover","ok":false}]}';
  v_two text := E'Hop from lantern to lantern.\nDon''t look down!';
  v_result jsonb;
  v_case record;
  v_id uuid;
  v_game text;
  v_stored text;
  v_n integer := 0;
  passed text[] := '{}';
begin
  -- A call without a session (the publishable key alone: the review job's calls).
  create function pg_temp.anon(p_admin text, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('role', 'anon', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
    end;
    perform set_config('role', p_admin, true);
    return v_out;
  end $f$;
  -- A call as a signed-in player.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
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
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reasons jsonb, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reasons, p_game)) $f$;
  -- A review as a claim leaves it: reviewing, claimed now.
  create function pg_temp.reviewing(p_user uuid, p_n integer)
  returns uuid language sql as $f$
    insert into public.reviews (user_id, key, sha256, bytes, status, claimed_at, claims)
    values (p_user, 'reviews/' || p_user::text || '/' || lpad(to_hex(p_n), 64, 'e') || '.zip', lpad(to_hex(p_n), 64, 'e'), 2048, 'reviewing', now(), 1)
    returning id
  $f$;
  create function pg_temp.game_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  create function pg_temp.description_of(p_id uuid) returns text language sql as $f$ select g.description from public.games g where g.id = pg_temp.game_of(p_id) $f$;

  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb), (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestDescA', 'account', 'adult', null, null, 'visible'), (b, 'guestDescB', 'account', 'adult', null, null, 'visible');

  -- 1. Published with a description (two lines, then one line of 120 emoji): stored as sent; the readiness as before.
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing || jsonb_build_object('description', v_two, 'readiness', v_ready));
  v_game := pg_temp.game_of(v_id);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game then
    raise exception 'FAIL: a game with a description was not published: %', v_result;
  end if;
  v_stored := pg_temp.description_of(v_id);
  if v_stored is distinct from v_two then
    raise exception 'FAIL: the description stored: % (wanted %)', v_stored, v_two;
  end if;
  if not exists (select 1 from public.games g where g.id = v_game and g.title = 'Lantern Leap' and g.category = 'timing' and g.readiness = v_ready
    and g.source = 'submitted' and g.build_url = '/u/' || v_game || '/' and g.status = 'published' and g.submitted_by = a) then
    raise exception 'FAIL: the published game: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing || jsonb_build_object('description', repeat('🔥', 120)));
  if v_result ->> 'status' is distinct from 'published' then
    raise exception 'FAIL: 120 emoji were not published: %', v_result;
  end if;
  v_stored := pg_temp.description_of(v_id);
  if v_stored is distinct from repeat('🔥', 120) then
    raise exception 'FAIL: 120 emoji stored as %', v_stored;
  end if;
  passed := passed || 'a published game stores its description (two lines; 120 characters, an emoji one) and its readiness'::text;

  -- 2. A listing without a description (a job older than the migration, a game with none), or JSON null: published, null.
  for v_case in select * from (values ('none', v_listing), ('JSON null', v_listing || '{"description":null}'::jsonb)) as c(what, game) loop
    v_n := v_n + 1;
    v_id := pg_temp.reviewing(a, v_n);
    v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_case.game);
    if v_result ->> 'status' is distinct from 'published' then
      raise exception 'FAIL: a listing with % description was not published: %', v_case.what, v_result;
    end if;
    if pg_temp.description_of(v_id) is not null then
      raise exception 'FAIL: a listing with % description stored %', v_case.what, pg_temp.description_of(v_id);
    end if;
  end loop;
  passed := passed || 'a listing without a description, or with JSON null, publishes as before with null'::text;

  -- 3. A description that breaks the rule: refused (22023), the review still reviewing, no game.
  for v_case in select * from (values
    ('empty', '""'::jsonb),
    ('121 characters', to_jsonb(repeat('x', 121))),
    ('121 emoji', to_jsonb(repeat('🔥', 121))),
    ('three lines', to_jsonb(E'One\ntwo\nthree'::text)),
    ('a blank line', to_jsonb(E'One\n\ntwo'::text)),
    ('a line break at the end', to_jsonb(E'One line\n'::text)),
    ('a line break first', to_jsonb(E'\nOne line'::text)),
    ('a tab', to_jsonb(E'Hop\tthe logs'::text)),
    ('a carriage return', to_jsonb(E'Hop\r\nthe logs'::text)),
    ('a bell', to_jsonb(E'Hop\u0007'::text)),
    ('a C1 control', to_jsonb(E'Hop \u0085 logs'::text)),
    ('a space first', to_jsonb(' Hop the logs'::text)),
    ('a space last', to_jsonb('Hop the logs '::text)),
    ('a space before the break', to_jsonb(E'Hop \nthe logs'::text)),
    ('a space after the break', to_jsonb(E'Hop\n the logs'::text)),
    ('a run of spaces', to_jsonb('Hop  the logs'::text)),
    ('a number', '42'::jsonb),
    ('a list', '["Hop"]'::jsonb),
    ('an object', '{"text":"Hop"}'::jsonb)
  ) as c(what, description) loop
    v_n := v_n + 1;
    v_id := pg_temp.reviewing(a, v_n);
    v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing || jsonb_build_object('description', v_case.description));
    if v_result ->> 'code' is distinct from '22023' or position('description' in coalesce(v_result ->> 'message', '')) = 0 then
      raise exception 'FAIL: a description with % was not refused: %', v_case.what, v_result;
    end if;
    if (select r.status from public.reviews r where r.id = v_id) is distinct from 'reviewing' then
      raise exception 'FAIL: a description with % finished the review', v_case.what;
    end if;
    if exists (select 1 from public.games g where g.id = pg_temp.game_of(v_id)) then
      raise exception 'FAIL: a description with % added a game', v_case.what;
    end if;
  end loop;
  passed := passed || 'a description that breaks the rule is refused (22023) and adds no game (19 shapes)'::text;

  -- 4. The rest of the listing's check is as before: another unknown field is refused; the job's secret is needed.
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing || jsonb_build_object('description', 'Hop.', 'caption', 'Hop.'));
  if v_result ->> 'code' is distinct from '22023' or position('caption' in coalesce(v_result ->> 'message', '')) = 0 then
    raise exception 'FAIL: a listing with an unknown field: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, 'sqljob-' || repeat('x', 40), pg_temp.reviewing(a, 900), 'published', null, v_listing || jsonb_build_object('description', 'Hop.'));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: finish_review took a wrong secret: %', v_result;
  end if;
  passed := passed || 'another unknown field and a wrong secret are refused as before'::text;

  -- 5. Players read the column (anon and signed in); no client calls private.review_game_issue.
  v_id := (select r.id from public.reviews r where r.user_id = a and r.status = 'published' and r.game = v_game);
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(g.description) from public.games g where g.id = %L', pg_temp.game_of(v_id)));
  if v_result is distinct from to_jsonb(v_two) then
    raise exception 'FAIL: anon read the description as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, format('select to_jsonb(g.description) from public.games g where g.id = %L', pg_temp.game_of(v_id)));
  if v_result is distinct from to_jsonb(v_two) then
    raise exception 'FAIL: a signed-in player read the description as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, format('select to_jsonb(private.review_game_issue(%L::jsonb))', v_listing));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a player called private.review_game_issue: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(private.review_game_issue(%L::jsonb))', v_listing));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: anon called private.review_game_issue: %', v_result;
  end if;
  passed := passed || 'players read games.description; no client calls private.review_game_issue'::text;

  -- 6. The column holds only 1 to 120 characters on at most two lines (even from the owner of the database).
  for v_case in select * from (values ('empty', ''), ('121 characters', repeat('x', 121)), ('three lines', E'One\ntwo\nthree')) as c(what, description) loop
    begin
      update public.games g set description = v_case.description where g.id = v_game;
      raise exception 'FAIL: the column took %', v_case.what using errcode = 'P0001';
    exception when check_violation then null;
    end;
  end loop;
  update public.games g set description = null where g.id = v_game;
  if pg_temp.description_of(v_id) is not null then
    raise exception 'FAIL: the description could not be cleared';
  end if;
  passed := passed || 'games.description holds 1 to 120 characters on at most two lines, or null (games_description_shape)'::text;

  raise exception 'PASS: all % game description checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
