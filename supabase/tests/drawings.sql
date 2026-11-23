-- v1.2 step 6 (crdraw0): drawings (record_photo_check's p_drawing, photo_checks.drawing, publish_issue's
-- drawing rule). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never
-- on prod.
--
-- One DO block: it adds a TEST service secret's hash, makes a teen account (Tia), an adult account (Ana) and
-- an account without a band (Nel), then calls the functions AS those players (the "authenticated" role with
-- their JWT claims, as PostgREST does), checking: a teen records a screening of a DRAWING (a PNG) and the row
-- says drawing; a teen's photo (no p_drawing), a "drawing" that is a WebP and a player without a band are
-- refused (42501) and nothing is stored; an adult's screenings say whether each was a drawing, and a call with
-- the six arguments of step 37 still works (a photo); the table refuses a drawing row that is not a PNG; a
-- teen publishes a game with an approved drawing (open then close: published), and is refused (22023
-- picture) a picture whose approved screening was not a drawing's, a drawing whose screening was refused, and
-- an account without a band its drawing. The block ALWAYS ends with an error on purpose, so nothing it made or
-- changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that did
-- not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  t uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  v_sha1 text := repeat('d1', 32);
  v_sha2 text := repeat('d2', 32);
  v_sha3 text := repeat('d3', 32);
  v_sha4 text := repeat('d4', 32);
  v_game jsonb := '{"id":"sqltest-draw1","template":"runner","version":"1.1.0","title":"Pixel Run","creator":"x","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{},"texts":{"title":"Pixel Run"},"levels":[{"pattern":"flat","seed":1}]}';
  v_key text;
  v_result jsonb;
  v_case record;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ..., "constraint": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- record_photo_check as the function calls it since v1.2 step 6 (p_drawing named), or with step 37's six arguments.
  create function pg_temp.record(p_admin text, p_user uuid, p_secret text, p_sha text, p_type text, p_verdict text, p_drawing boolean)
  returns jsonb language sql as $f$
    select pg_temp.call(p_admin, p_user, false, case when p_drawing is null
      then format('select public.record_photo_check(%L, %L, %L, %L, %L::text[], %L)', p_secret, p_sha, p_type, p_verdict, '{}', '@cf/test/model')
      else format('select public.record_photo_check(p_secret => %L, p_sha256 => %L, p_type => %L, p_verdict => %L, p_categories => %L::text[], p_model => %L, p_drawing => %L)', p_secret, p_sha, p_type, p_verdict, '{}', '@cf/test/model', p_drawing) end)
  $f$;
  create function pg_temp.publish(p_admin text, p_user uuid, p_secret text, p_game jsonb)
  returns jsonb language plpgsql as $f$
  declare v_open jsonb;
  begin
    v_open := pg_temp.call(p_admin, p_user, false, format('select public.open_publish(%L, %L::jsonb)', p_secret, p_game));
    if v_open ->> 'id' is null then return v_open; end if;
    return pg_temp.call(p_admin, p_user, false, format('select public.close_publish(%L, %s, %L, %L, %L)', p_secret, v_open ->> 'id', 'passed', null, null));
  end $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', false from (values (t), (a), (n)) as x(u);
  insert into public.profiles (id, former_guest_id, kind, age_band)
  values (t, 'guestDrawT', 'account', 'teen'), (a, 'guestDrawA', 'account', 'adult'), (n, 'guestDrawN', 'account', null);

  -- 1. A teen records a screening of a drawing; the row says drawing.
  v_result := pg_temp.record(v_admin, t, v_secret, v_sha1, 'image/png', 'pending', true);
  if v_result ->> 'verdict' is distinct from 'pending' then raise exception 'FAIL: a teen''s drawing did not open: %', v_result; end if;
  v_key := v_result ->> 'key';
  v_result := pg_temp.record(v_admin, t, v_secret, v_sha1, 'image/png', 'approved', true);
  if v_result ->> 'verdict' is distinct from 'approved' or not (select c.drawing from public.photo_checks c where c.user_id = t and c.key = v_key) then
    raise exception 'FAIL: a teen''s approved drawing: % %', v_result, (select to_jsonb(c) from public.photo_checks c where c.user_id = t);
  end if;
  passed := passed || 'a teen records a screening of a drawing (a PNG), and the row says drawing'::text;

  -- 2. A teen's photo, a "drawing" that is a WebP, a player without a band: refused, nothing stored.
  for v_case in select * from (values
      ('a teen''s photo (no p_drawing)', t, v_sha2, 'image/png', null::boolean),
      ('a teen''s photo (p_drawing false)', t, v_sha2, 'image/png', false),
      ('a teen''s WebP called a drawing', t, v_sha2, 'image/webp', true),
      ('a drawing from a player without a band', n, v_sha2, 'image/png', true)) as c(what, who, sha, type, drawing) loop
    v_result := pg_temp.record(v_admin, v_case.who, v_secret, v_case.sha, v_case.type, 'pending', v_case.drawing);
    if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL: % was recorded: %', v_case.what, v_result; end if;
  end loop;
  if exists (select 1 from public.photo_checks c where c.user_id in (t, n) and c.sha256 = v_sha2) then raise exception 'FAIL: a refused call stored a screening'; end if;
  passed := passed || 'a teen''s photo, a WebP called a drawing and a player without a band are refused (42501), nothing stored'::text;

  -- 3. An adult: drawings and photos, step 37's six-argument call still works.
  v_result := pg_temp.record(v_admin, a, v_secret, v_sha3, 'image/png', 'pending', null);
  if v_result ->> 'verdict' is distinct from 'pending' or (select c.drawing from public.photo_checks c where c.user_id = a and c.sha256 = v_sha3) then
    raise exception 'FAIL: an adult''s photo with step 37''s call: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, a, v_secret, v_sha4, 'image/png', 'pending', true);
  if v_result ->> 'verdict' is distinct from 'pending' or not (select c.drawing from public.photo_checks c where c.user_id = a and c.sha256 = v_sha4) then
    raise exception 'FAIL: an adult''s drawing: %', v_result;
  end if;
  begin
    insert into public.photo_checks (user_id, key, sha256, verdict, drawing) values (a, 'photos/' || a::text || '/' || v_sha2 || '.webp', v_sha2, 'approved', true);
    raise exception 'FAIL: a drawing row that is not a PNG was stored' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'an adult''s screenings say whether each was a drawing; step 37''s six-argument call still records a photo; a drawing row must be a PNG'::text;

  -- 4. Publishing: a teen's approved drawing goes live; a photo's screening, a refused drawing and a player without a band do not.
  v_result := pg_temp.publish(v_admin, t, v_secret, jsonb_set(v_game, '{assets,runner}', to_jsonb(v_key)));
  if v_result ->> 'status' is distinct from 'published' or (select g.definition -> 'assets' ->> 'runner' from public.games g where g.id = 'sqltest-draw1') is distinct from v_key then
    raise exception 'FAIL: a teen''s game with an approved drawing: %', v_result;
  end if;
  insert into public.photo_checks (user_id, key, sha256, verdict, drawing) values
    (t, 'photos/' || t::text || '/' || v_sha2 || '.png', v_sha2, 'approved', false),
    (t, 'photos/' || t::text || '/' || v_sha3 || '.png', v_sha3, 'refused', true),
    (n, 'photos/' || n::text || '/' || v_sha4 || '.png', v_sha4, 'approved', true);
  for v_case in select * from (values
      ('a teen''s picture whose approved screening was a photo''s', t, 'photos/' || t::text || '/' || v_sha2 || '.png', '16 and over'),
      ('a teen''s drawing whose screening was refused', t, 'photos/' || t::text || '/' || v_sha3 || '.png', '16 and over'),
      ('a drawing from an account without a band', n, 'photos/' || n::text || '/' || v_sha4 || '.png', '16 and over')) as c(what, who, path, says) loop
    v_result := pg_temp.call(v_admin, v_case.who, false, format('select public.open_publish(%L, %L::jsonb)', v_secret, jsonb_set(v_game || '{"id": "sqltest-draw2"}', '{assets,runner}', to_jsonb(v_case.path))));
    if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%picture:%' || v_case.says || '%' then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  if exists (select 1 from private.game_publishes x where x.user_id in (t, n) and x.verdict = 'pending') then raise exception 'FAIL: a refused game opened an attempt'; end if;
  passed := passed || 'a teen publishes a game with an approved drawing; a photo''s screening, a refused drawing and an account without a band are refused (22023 picture) before an attempt opens'::text;

  raise exception 'PASS: all % drawing checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
