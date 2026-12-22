-- A game's looks (20261222010000_game_looks.sql): games.cover (the creator's own screenshot) and games.preview_song; the
-- listing's `song`; finish_review with it; set_my_game_cover, my_game_looks, photo_in_use, private.clear_covers_of_teens,
-- private.clear_game_cover. Run in the SQL editor after the migration, as ONE query: the closing error rolls everything
-- back (a dry run), on any project. Written with the migration; not run yet.
--
-- One DO block, as the editor's admin. It adds TEST secrets (hashes only; the real ones are never needed) and makes three
-- accounts: Ana (16 and over: Ana Run in the feed, Ana Hidden that she hid, Ana Held that a report holds; two approved
-- pictures and a refused one), Bo (16 and over, a picture of his own) and Tia (under 16, with a game). Checks:
--   1. a new game takes the listing's song; an update takes the new song and keeps the screenshot; without a song: null;
--   2. a song that is not ours is an error (22023), the review still reviewing;
--   3. a screenshot: Ana's approved picture on Ana Run (nothing replaced), then another (was: the first), also on a game
--      she hid; players read it;
--   4. refused, nothing changed: no session and Tia (42501), Bo on Ana's game and a game that is not there (P0002), a held
--      game (55000), a picture of somebody else, a refused one, and a path that is not a picture (22023);
--   5. my_game_looks reads the caller's own games alone; photo_in_use says yes for a screenshot and no once it is off;
--   6. taking it off (null) works on a held game too, and answers what it was;
--   7. a profile that stops being 16 and over keeps no screenshot; the owner's clear_game_cover takes one off.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: "PASS" when every check held,
-- or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  v_ana text := 'u-a0a0a0a0a0b0';
  v_hidden text := 'u-a1a1a1a1a1b1';
  v_held text := 'u-a2a2a2a2a2b2';
  v_tia text := 'u-d0d0d0d0d0b0';
  v_listing jsonb := '{"title":"Song Run","moods":["silly"],"length":"short","category":"runner","handleMode":false}';
  v_one text;
  v_two text;
  v_bad text;
  v_bo text;
  v_game text;
  r1 uuid;
  r2 uuid;
  r3 uuid;
  v_result jsonb;
  v_row record;
  v_case record;
  passed text[] := '{}';
begin
  -- A call as a signed-in player; returns the call's jsonb, or {"code": <SQLSTATE>, "message", "hint"}.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_hint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'hint', v_hint);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- A call without a session (the publishable key alone: the review job's calls).
  create function pg_temp.anon(p_admin text, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('role', 'anon', true);
    begin
      execute p_sql into v_out;
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    perform set_config('role', p_admin, true);
    return v_out;
  end $f$;
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'c') $f$;
  create function pg_temp.build_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reasons jsonb, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reasons, p_game)) $f$;
  -- A build sent as the upload function does, then as a claim leaves it (reviewing): its review's id.
  create function pg_temp.send(p_admin text, p_user uuid, p_secret text, p_n integer, p_replaces text)
  returns uuid language plpgsql as $f$
  declare v_open jsonb; v_closed jsonb; v_id uuid;
  begin
    v_open := pg_temp.call(p_admin, p_user, format('select public.open_review(%L, %L::jsonb)', p_secret,
      jsonb_build_object('sha256', pg_temp.sha(p_n), 'bytes', 2048) || case when p_replaces is null then '{}'::jsonb else jsonb_build_object('replaces', p_replaces) end));
    if v_open ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL: build % did not open as a new review: %', p_n, v_open;
    end if;
    v_id := (v_open ->> 'id')::uuid;
    v_closed := pg_temp.call(p_admin, p_user, format('select public.close_review(%L, %L::uuid, true)', p_secret, v_id));
    if v_closed ->> 'status' is distinct from 'queued' then
      raise exception 'FAIL: build % was not queued: %', p_n, v_closed;
    end if;
    update public.reviews r set status = 'reviewing', claimed_at = now(), claims = 1 where r.id = v_id and r.status = 'queued';
    return v_id;
  end $f$;

  create function pg_temp.key_of(p_user uuid, p_n integer) returns text language sql as $f$ select 'photos/' || p_user::text || '/' || lpad(to_hex(p_n), 64, 'e') || '.webp' $f$;
  create function pg_temp.put(p_admin text, p_user uuid, p_game text, p_key text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.set_my_game_cover(%L, %L)', p_game, p_key)) $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb),
    (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb),
    (t, 'authenticated', 'authenticated', false, '{"given_name":"Tia"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestGlA', 'account', 'adult', null, 'sqlgl_ana', 'visible'),
    (b, 'guestGlB', 'account', 'adult', null, 'sqlgl_bo', 'visible'),
    (t, 'guestGlT', 'account', 'teen', null, 'sqlgl_tia', 'visible');
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, false, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.who, now() - interval '30 days', now() - interval '30 days'
  from (values (v_ana, 'Ana Run', 'sqlgl_ana', a, 'published'), (v_hidden, 'Ana Hidden', 'sqlgl_ana', a, 'private'), (v_held, 'Ana Held', 'sqlgl_ana', a, 'review'),
    (v_tia, 'Tia Tap', 'sqlgl_tia', t, 'published')) as v(id, title, handle, who, status);
  v_one := pg_temp.key_of(a, 1);
  v_two := pg_temp.key_of(a, 2);
  v_bad := pg_temp.key_of(a, 3);
  v_bo := pg_temp.key_of(b, 4);
  insert into public.photo_checks (user_id, key, sha256, verdict) values
    (a, v_one, lpad(to_hex(1), 64, 'e'), 'approved'), (a, v_two, lpad(to_hex(2), 64, 'e'), 'approved'),
    (a, v_bad, lpad(to_hex(3), 64, 'e'), 'refused'), (b, v_bo, lpad(to_hex(4), 64, 'e'), 'approved');

  -- 1. The song: with a new game, with its update, and none.
  r1 := pg_temp.send(v_admin, a, v_secret, 1, null);
  v_result := pg_temp.finish(v_admin, v_job, r1, 'published', null, v_listing || '{"song":"funky"}'::jsonb);
  v_game := v_result ->> 'game';
  select g.preview_song, g.cover into v_row from public.games g where g.id = v_game;
  if v_row.preview_song is distinct from 'funky' or v_row.cover is not null then
    raise exception 'FAIL 1: a new game should take its song: % %', v_result, v_row;
  end if;
  v_result := pg_temp.put(v_admin, a, v_game, v_one);
  r2 := pg_temp.send(v_admin, a, v_secret, 2, v_game);
  v_result := pg_temp.finish(v_admin, v_job, r2, 'published', null, v_listing || '{"song":"calm"}'::jsonb);
  select g.preview_song, g.cover into v_row from public.games g where g.id = v_game;
  if v_row.preview_song is distinct from 'calm' or v_row.cover is distinct from v_one then
    raise exception 'FAIL 1: an update takes the new song and keeps the screenshot: % %', v_result, v_row;
  end if;
  passed := passed || 'a new game and an update take the listing''s song; the screenshot stays'::text;

  -- 2. A song that is not ours.
  r3 := pg_temp.send(v_admin, a, v_secret, 3, v_game);
  v_result := pg_temp.finish(v_admin, v_job, r3, 'published', null, v_listing || '{"song":"my-own.mp3"}'::jsonb);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 2: a song that is not ours should be an error: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, r3, 'published', null, v_listing);
  select g.preview_song into v_row from public.games g where g.id = v_game;
  if v_row.preview_song is not null then
    raise exception 'FAIL 2: an update without a song leaves none: % %', v_result, v_row;
  end if;
  passed := passed || 'a song that is not ours is an error; no song is null'::text;

  -- 3. The screenshot.
  v_result := pg_temp.put(v_admin, a, v_ana, v_one);
  if v_result is distinct from jsonb_build_object('game', v_ana, 'cover', v_one, 'was', null) then
    raise exception 'FAIL 3: a first screenshot: %', v_result;
  end if;
  v_result := pg_temp.put(v_admin, a, v_ana, v_two);
  if v_result ->> 'was' is distinct from v_one or v_result ->> 'cover' is distinct from v_two then
    raise exception 'FAIL 3: another one answers the first: %', v_result;
  end if;
  v_result := pg_temp.put(v_admin, a, v_hidden, v_two);
  if v_result ->> 'cover' is distinct from v_two then
    raise exception 'FAIL 3: a game its creator hid takes one too: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(g) from (select g.id, g.cover, g.preview_song from public.games g where g.id = %L) g', v_ana));
  if v_result ->> 'cover' is distinct from v_two then
    raise exception 'FAIL 3: players read it: %', v_result;
  end if;
  passed := passed || 'a screenshot goes on, is replaced, and is read by players'::text;

  -- 4. Refused, nothing changed.
  for v_case in select * from (values
    ('under 16', t, v_tia, v_one, '42501'), ('somebody else''s game', b, v_ana, v_bo, 'P0002'), ('no such game', a, 'u-ffffffffffff', v_one, 'P0002'),
    ('a held game', a, v_held, v_one, '55000'), ('somebody else''s picture', a, v_ana, v_bo, '22023'), ('a refused picture', a, v_ana, v_bad, '22023'),
    ('not a picture', a, v_ana, 'games/x/index.html', '22023')) as v(what, who, game, key, code)
  loop
    v_result := pg_temp.put(v_admin, v_case.who, v_case.game, v_case.key);
    if v_result ->> 'code' is distinct from v_case.code then
      raise exception 'FAIL 4: % should be refused with %: %', v_case.what, v_case.code, v_result;
    end if;
  end loop;
  v_result := pg_temp.anon(v_admin, format('select public.set_my_game_cover(%L, null)', v_ana));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 4: no session: %', v_result;
  end if;
  select g.cover into v_row from public.games g where g.id = v_ana;
  if v_row.cover is distinct from v_two then
    raise exception 'FAIL 4: a refusal changed the screenshot: %', v_row;
  end if;
  passed := passed || 'refused without a session, under 16, on a game or with a picture that is not theirs, on a held game'::text;

  -- 5. The caller's own looks, and a picture in use.
  v_result := pg_temp.call(v_admin, a, 'select public.my_game_looks()');
  if jsonb_array_length(v_result) <> 4 or v_result @> jsonb_build_array(jsonb_build_object('game', v_tia)) or not v_result @> jsonb_build_array(jsonb_build_object('game', v_ana, 'cover', v_two)) then
    raise exception 'FAIL 5: Ana reads her own four games: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, format('select to_jsonb(public.photo_in_use(%L))', v_two));
  if v_result is distinct from 'true'::jsonb then
    raise exception 'FAIL 5: a screenshot is in use: %', v_result;
  end if;

  -- 6. Taken off, on a held game too.
  update public.games g set cover = v_one where g.id = v_held;
  v_result := pg_temp.put(v_admin, a, v_held, null);
  if v_result ->> 'was' is distinct from v_one or v_result ->> 'cover' is not null then
    raise exception 'FAIL 6: taken off a held game: %', v_result;
  end if;
  v_result := pg_temp.put(v_admin, a, v_ana, null);
  v_result := pg_temp.put(v_admin, a, v_hidden, null);
  v_result := pg_temp.call(v_admin, a, format('select to_jsonb(public.photo_in_use(%L))', v_two));
  if v_result is distinct from 'false'::jsonb then
    raise exception 'FAIL 6: a screenshot that is off is not in use: %', v_result;
  end if;
  passed := passed || 'the creator reads their own looks; a screenshot is in use until it is off'::text;

  -- 7. No longer 16 and over; the owner's own hand.
  v_result := pg_temp.put(v_admin, a, v_ana, v_two);
  if private.clear_game_cover(v_ana) is distinct from v_two then
    raise exception 'FAIL 7: clear_game_cover answers what it was';
  end if;
  v_result := pg_temp.put(v_admin, a, v_ana, v_two);
  update public.profiles p set age_band = 'teen' where p.id = a;
  if exists (select 1 from public.games g where g.submitted_by = a and g.cover is not null) then
    raise exception 'FAIL 7: a player who is not 16 and over keeps no screenshot';
  end if;
  passed := passed || 'the owner takes one off; a corrected age band takes them all off'::text;

  raise exception 'PASS: all % game_looks checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
