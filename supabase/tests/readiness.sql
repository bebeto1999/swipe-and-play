-- The owner's polish plan, point 3 (2026-12-09): "Ready to publish?" stored with a published Studio game
-- (20261209030000_readiness.sql: public.games.readiness, private.review_readiness, public.finish_review redefined). Run in
-- the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, that one last. Never on prod. Written
-- with the migration, NOT RUN yet: the owner runs it once the migration is applied.
--
-- One DO block: it adds a TEST review job secret's hash (the real one is never needed here), makes two adult accounts
-- (Ana, who publishes, and Bo, who reads), puts reviews straight into 'reviewing' (as a claim leaves them) and finishes
-- them as the review job does (the "anon" role, the publishable key alone), checking: a published game stores its
-- readiness made tidy (score, passed and each check's id and ok; any other field left out); a job that sends none stores
-- null; a readiness that does not read (a score off 0 to 100 or not whole, passed not a boolean, no checks, 17 checks, a
-- check without ok, a bad or repeated id, not an object) is null and the game is published all the same; the listing's
-- own check still refuses a listing with another unknown field (22023), with or without readiness; a refusal is as before
-- and adds no game; players (anon and signed in) read the column; no client calls private.review_readiness; the column
-- holds only an object with score, passed and checks (check constraint). The block ALWAYS ends with an error on purpose,
-- so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first
-- one that did not.

do $test$
declare
  v_admin text := current_user;
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_listing jsonb := '{"title":"Lantern Leap","moods":["chill"],"length":"short","category":"timing","handleMode":false}';
  v_ready jsonb := '{"score":86,"passed":true,"checks":[{"id":"light","ok":true},{"id":"portrait","ok":true},{"id":"sound","ok":true},{"id":"ending","ok":true},{"id":"instructions","ok":true},{"id":"title","ok":true},{"id":"cover","ok":false}]}';
  v_result jsonb;
  v_case record;
  v_id uuid;
  v_game text;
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
    values (p_user, 'reviews/' || p_user::text || '/' || lpad(to_hex(p_n), 64, 'd') || '.zip', lpad(to_hex(p_n), 64, 'd'), 2048, 'reviewing', now(), 1)
    returning id
  $f$;
  create function pg_temp.game_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  create function pg_temp.readiness_of(p_id uuid) returns jsonb language sql as $f$ select g.readiness from public.games g where g.id = pg_temp.game_of(p_id) $f$;

  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb), (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestReadyA', 'account', 'adult', null, null, 'visible'), (b, 'guestReadyB', 'account', 'adult', null, null, 'visible');

  -- 1. Published with readiness: stored made tidy (the extra fields left out), the rest of the row as before.
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null,
    v_listing || jsonb_build_object('readiness', jsonb_set(v_ready, '{checks,0,label}', '"Loads light"') || '{"words":"not stored"}'::jsonb));
  v_game := pg_temp.game_of(v_id);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game then
    raise exception 'FAIL: a game with its readiness was not published: %', v_result;
  end if;
  if pg_temp.readiness_of(v_id) is distinct from v_ready then
    raise exception 'FAIL: the readiness stored: % (wanted %)', pg_temp.readiness_of(v_id), v_ready;
  end if;
  if not exists (select 1 from public.games g where g.id = v_game and g.title = 'Lantern Leap' and g.category = 'timing' and g.moods = array['chill'] and g.length = 'short'
    and g.source = 'submitted' and g.template = 'html5' and g.build_url = '/u/' || v_game || '/' and g.status = 'published' and g.submitted_by = a) then
    raise exception 'FAIL: the published game: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  v_result := pg_temp.finish(v_admin, v_job, pg_temp.reviewing(a, 900), 'published', null, v_listing || jsonb_build_object('readiness', jsonb_set(v_ready, '{checks,0,ok}', 'false') || '{"score":86.0}'::jsonb));
  if v_result ->> 'status' is distinct from 'published' or (select g.readiness from public.games g where g.id = v_result ->> 'game') is distinct from jsonb_set(v_ready, '{checks,0,ok}', 'false') then
    raise exception 'FAIL: a whole score written 86.0: % %', v_result, (select g.readiness from public.games g where g.id = v_result ->> 'game');
  end if;
  passed := passed || 'a published game stores its readiness made tidy ({score, passed, checks: [{id, ok}]}, nothing else)'::text;

  -- 2. A job that sends no readiness (older than the migration): published, null.
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing);
  if v_result ->> 'status' is distinct from 'published' or pg_temp.readiness_of(v_id) is not null then
    raise exception 'FAIL: a game without readiness: % %', v_result, pg_temp.readiness_of(v_id);
  end if;
  passed := passed || 'a job that sends no readiness publishes as before, readiness null'::text;

  -- 3. A readiness that does not read: null, and the game published all the same.
  for v_case in select * from (values
    ('a score over 100', jsonb_set(v_ready, '{score}', '101')),
    ('a score under 0', jsonb_set(v_ready, '{score}', '-1')),
    ('a score not whole', jsonb_set(v_ready, '{score}', '85.5')),
    ('a score as text', jsonb_set(v_ready, '{score}', '"86"')),
    ('passed as text', jsonb_set(v_ready, '{passed}', '"yes"')),
    ('no passed', v_ready - 'passed'),
    ('no checks', jsonb_set(v_ready, '{checks}', '[]')),
    ('checks not a list', jsonb_set(v_ready, '{checks}', '{"light":true}')),
    ('17 checks', jsonb_set(v_ready, '{checks}', (select jsonb_agg(jsonb_build_object('id', 'c' || i, 'ok', true)) from generate_series(1, 17) i))),
    ('a check without ok', jsonb_set(v_ready, '{checks,1}', '{"id":"portrait"}')),
    ('a check with ok as text', jsonb_set(v_ready, '{checks,1,ok}', '"true"')),
    ('an id in capitals', jsonb_set(v_ready, '{checks,1,id}', '"Portrait"')),
    ('an id too long', jsonb_set(v_ready, '{checks,1,id}', to_jsonb(repeat('a', 33)))),
    ('an id twice', jsonb_set(v_ready, '{checks,1,id}', '"light"')),
    ('a check not an object', jsonb_set(v_ready, '{checks,1}', '"portrait"')),
    ('a list', '[1, 2]'::jsonb),
    ('a number', '86'::jsonb),
    ('JSON null', 'null'::jsonb)
  ) as c(what, readiness) loop
    v_n := v_n + 1;
    v_id := pg_temp.reviewing(a, v_n);
    v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing || jsonb_build_object('readiness', v_case.readiness));
    if v_result ->> 'status' is distinct from 'published' then
      raise exception 'FAIL: a readiness with % held a game up: %', v_case.what, v_result;
    end if;
    if pg_temp.readiness_of(v_id) is not null then
      raise exception 'FAIL: a readiness with % was stored: %', v_case.what, pg_temp.readiness_of(v_id);
    end if;
    if private.review_readiness(v_case.readiness) is not null then
      raise exception 'FAIL: review_readiness read % as %', v_case.what, private.review_readiness(v_case.readiness);
    end if;
  end loop;
  if private.review_readiness(null) is not null or private.review_readiness(v_ready) is distinct from v_ready then
    raise exception 'FAIL: review_readiness of null or of a tidy readiness';
  end if;
  passed := passed || 'a readiness that does not read is stored as null and never holds a game up (18 shapes)'::text;

  -- 4. The listing's own check is unchanged: another unknown field is refused, with or without readiness; a refusal is as before.
  for v_case in select * from (values ('with readiness', v_listing || jsonb_build_object('readiness', v_ready, 'colour', 'red')), ('without', v_listing || '{"colour":"red"}'::jsonb)) as c(what, game) loop
    v_n := v_n + 1;
    v_id := pg_temp.reviewing(a, v_n);
    v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_case.game);
    if v_result ->> 'code' is distinct from '22023' or position('colour' in v_result ->> 'message') = 0
      or (select r.status from public.reviews r where r.id = v_id) <> 'reviewing' or exists (select 1 from public.games g where g.id = pg_temp.game_of(v_id)) then
      raise exception 'FAIL: a listing with an unknown field (%): %', v_case.what, v_result;
    end if;
  end loop;
  v_n := v_n + 1;
  v_id := pg_temp.reviewing(a, v_n);
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'refused', '[{"reason":"words","text":"ui text"}]', '{"title":"Lantern Leap"}');
  if v_result ->> 'status' is distinct from 'refused' or v_result -> 'reasons' <> '[{"reason":"words","text":"ui text"}]'::jsonb or exists (select 1 from public.games g where g.id = pg_temp.game_of(v_id)) then
    raise exception 'FAIL: a refusal: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, 'sqljob-' || repeat('x', 40), pg_temp.reviewing(a, 901), 'published', null, v_listing || jsonb_build_object('readiness', v_ready));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: finish_review took a wrong secret: %', v_result;
  end if;
  passed := passed || 'the listing''s check, a refusal and the job''s secret are as before (22023 for an unknown field, readiness or not)'::text;

  -- 5. Players read the column (anon and signed in); no client calls private.review_readiness.
  v_id := (select r.id from public.reviews r where r.user_id = a and r.status = 'published' and pg_temp.readiness_of(r.id) = v_ready limit 1);
  v_result := pg_temp.anon(v_admin, format('select g.readiness from public.games g where g.id = %L', pg_temp.game_of(v_id)));
  if v_result is distinct from v_ready then
    raise exception 'FAIL: anon read the readiness as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, format('select g.readiness from public.games g where g.id = %L', pg_temp.game_of(v_id)));
  if v_result is distinct from v_ready then
    raise exception 'FAIL: a signed-in player read the readiness as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, format('select private.review_readiness(%L::jsonb)', v_ready));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a player called private.review_readiness: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select private.review_readiness(%L::jsonb)', v_ready));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: anon called private.review_readiness: %', v_result;
  end if;
  passed := passed || 'players read games.readiness; no client calls private.review_readiness'::text;

  -- 6. The column holds only an object with score, passed and checks (even from the owner of the database).
  for v_case in select * from (values ('a list', '[1]'::jsonb), ('no checks', '{"score":86,"passed":true}'::jsonb), ('passed as text', '{"score":86,"passed":"yes","checks":[]}'::jsonb)) as c(what, readiness) loop
    begin
      update public.games g set readiness = v_case.readiness where g.id = pg_temp.game_of(v_id);
      raise exception 'FAIL: the column took %', v_case.what using errcode = 'P0001';
    exception when check_violation then null;
    end;
  end loop;
  passed := passed || 'games.readiness holds an object with score, passed and checks only (games_readiness_shape)'::text;

  raise exception 'PASS: all % readiness checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
