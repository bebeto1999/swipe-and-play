-- Game updates (20261214010000_game_updates.sql): publishing a game again from the Studio UPDATES the game in the feed
-- instead of adding a second one (the owner, 2026-12-14). public.reviews.replaces, public.open_review, public.my_reviews
-- and public.finish_review re-made. Run in the SQL editor after the migration, as ONE query: the closing error rolls
-- everything back (a dry run), on any project. Written with the migration.
-- TRIAL-RUN on production on 2026-12-14 (the migration and this test as ONE query, rolled back by the closing error):
-- PASS, all 10 checks, on the first run; a read afterwards found nothing left behind.
--
-- One DO block, as the editor's admin. It adds a TEST service secret and a TEST review job secret (hashes only; the real
-- ones are never needed), and makes three adult accounts: Ana (an established creator: a game of hers has been out 30
-- days, so 5 builds a day), Bo and Cy (new creators: 2 builds a day). Reviews are opened and closed as the upload function
-- does (as the player, with the service secret), put into 'reviewing' by hand (claim_review would take the oldest queued
-- review of the whole project, which may be a real one) and finished as the review job does (the "anon" role with the
-- job secret). Checks:
--   1. a first publish is a new game as before (u-<12 hex of its review>, /u/<id>/), `updated` false, nothing stale;
--   2. `replaces` is refused out loud, nothing stored: not an id (22023), no such game or somebody else's (P0002, hint
--      gone), her own game while it is not in the feed (55000, hint held); an unknown field still 22023; a wrong secret 42501;
--   3. an update changes the SAME game: no second row, the id, published_at, created_at, creator, a like and a save kept;
--      the title, category, moods, length, handle mode, description, readiness and build_url (/u/<the update's build>/)
--      new; reviews.game is the game; my_reviews says what each review replaces; players read the row;
--   4. the same zip again: the live build answers its review (reused); the FIRST build, replaced since, is refused
--      (55000, hint older) when sent as an update, and answers its review as before when sent plain;
--   5. the stale builds: a third build names only the first one (replaced more than an hour ago), never the build that
--      was live until now;
--   6. the daily limit counts an update (a new creator's third build of the day, an update, is refused with 23514);
--   7. a game held between the upload and the finish: the update is refused (reason build), the game unchanged, no second
--      game;
--   8. a game gone between the upload and the finish: published as a new game, as before;
--   9. a review in error sent again takes what the creator asks for now (replaces cleared), and is not counted twice;
--  10. the table: reviews.game must be the review's own game or the one it replaces; replaces must be a Studio game's id;
--      no client calls my_reviews without a session.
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
  c uuid := gen_random_uuid();
  v_then timestamptz := now() - interval '3 days';
  v_one jsonb := '{"title":"Lantern Leap","moods":["chill"],"length":"short","category":"timing","handleMode":false}';
  v_two jsonb := '{"title":"Lantern Leap 2","moods":["aim","silly"],"length":"medium","category":"runner","handleMode":true,"description":"Now with wind!","readiness":{"score":86,"passed":true,"checks":[{"id":"light","ok":true},{"id":"cover","ok":false}]}}';
  v_three jsonb := '{"title":"Lantern Leap 3","moods":[],"length":"short","category":"physics"}';
  v_ready jsonb := '{"score":86,"passed":true,"checks":[{"id":"light","ok":true},{"id":"cover","ok":false}]}';
  v_bo_game text := 'u-b0b0b0b0b0b0';
  r1 uuid;
  r2 uuid;
  r3 uuid;
  r5 uuid;
  r6 uuid;
  rb1 uuid;
  rb2 uuid;
  rc1 uuid;
  rc2 uuid;
  v_game text;
  v_game_b text;
  v_game_c text;
  v_result jsonb;
  v_row jsonb;
  v_case record;
  v_n bigint;
  passed text[] := '{}';
begin
  -- A call as a signed-in player; returns the call's jsonb, or {"code": <SQLSTATE>, "message", "constraint", "hint"}.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text; v_hint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name, v_hint = pg_exception_hint;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint, 'hint', v_hint);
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
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'd') $f$;
  create function pg_temp.build_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  -- The build the upload function sends: the zip's facts and, for an update, the game it replaces.
  create function pg_temp.build(p_n integer, p_replaces text)
  returns jsonb language sql as $f$
    select jsonb_build_object('sha256', pg_temp.sha(p_n), 'bytes', 2048) || case when p_replaces is null then '{}'::jsonb else jsonb_build_object('replaces', p_replaces) end
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_build jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.open_review(%L, %L::jsonb)', p_secret, p_build)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.close_review(%L, %L::uuid, true)', p_secret, p_id)) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reasons jsonb, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reasons, p_game)) $f$;
  -- One of the caller's reviews as my_reviews answers it (null: not listed).
  create function pg_temp.mine(p_admin text, p_user uuid, p_id uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select to_jsonb(m) from public.my_reviews() m where m.id = %L::uuid', p_id)) $f$;
  -- A build sent as the upload function does, then as a claim leaves it (reviewing): its review's id.
  create function pg_temp.send(p_admin text, p_user uuid, p_secret text, p_n integer, p_replaces text)
  returns uuid language plpgsql as $f$
  declare v_open jsonb; v_closed jsonb; v_id uuid;
  begin
    v_open := pg_temp.open(p_admin, p_user, p_secret, pg_temp.build(p_n, p_replaces));
    if v_open ->> 'status' is distinct from 'uploading' or (v_open ->> 'reused')::boolean then
      raise exception 'FAIL: build % did not open as a new review: %', p_n, v_open;
    end if;
    v_id := (v_open ->> 'id')::uuid;
    v_closed := pg_temp.close(p_admin, p_user, p_secret, v_id);
    if v_closed ->> 'status' is distinct from 'queued' then
      raise exception 'FAIL: build % was not queued: %', p_n, v_closed;
    end if;
    update public.reviews r set status = 'reviewing', claimed_at = now(), claims = 1 where r.id = v_id and r.status = 'queued';
    return v_id;
  end $f$;
  create function pg_temp.rows(p_user uuid) returns bigint language sql as $f$ select count(*) from public.reviews r where r.user_id = p_user $f$;
  create function pg_temp.games(p_user uuid) returns bigint language sql as $f$ select count(*) from public.games g where g.submitted_by = p_user and g.id like 'u-%' $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb),
    (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb),
    (c, 'authenticated', 'authenticated', false, '{"given_name":"Cy"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestUpdA', 'account', 'adult', null, 'sqlgu_ana', 'visible'),
    (b, 'guestUpdB', 'account', 'adult', null, 'sqlgu_bo', 'visible'),
    (c, 'guestUpdC', 'account', 'adult', null, 'sqlgu_cy', 'visible');
  -- Ana is an established creator (a game out for 30 days: 5 builds a day); Bo has a game of his own.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  values ('sqlgu-old', 'submitted', 'html5', 'An Old Game', 'sqlgu_ana', 'sqlgu_ana', false, 'runner', '{}', 'short', '/u/sqlgu-old/', 'published', a, now() - interval '30 days', now() - interval '30 days'),
    (v_bo_game, 'submitted', 'html5', 'Bo''s Game', 'sqlgu_bo', 'sqlgu_bo', false, 'runner', '{}', 'short', '/u/' || v_bo_game || '/', 'published', b, now() - interval '1 day', now() - interval '1 day');

  -- 1. A first publish is a new game, as before.
  r1 := pg_temp.send(v_admin, a, v_secret, 1, null);
  v_game := pg_temp.build_of(r1);
  v_result := pg_temp.finish(v_admin, v_job, r1, 'published', null, v_one);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game
    or (v_result ->> 'updated')::boolean is distinct from false or v_result -> 'stale' is distinct from '[]'::jsonb then
    raise exception 'FAIL 1: the first publish: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_game and g.title = 'Lantern Leap' and g.category = 'timing' and g.source = 'submitted'
    and g.build_url = '/u/' || v_game || '/' and g.status = 'published' and g.submitted_by = a and g.creator = 'sqlgu_ana') then
    raise exception 'FAIL 1: the first game: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  if (select r.replaces from public.reviews r where r.id = r1) is not null then
    raise exception 'FAIL 1: a new game''s review replaces something';
  end if;
  -- The game has been out for 3 days, with a like and a save of Bo's.
  update public.games g set published_at = v_then, created_at = v_then, updated_at = v_then where g.id = v_game;
  insert into public.likes (user_id, game) values (b, v_game);
  insert into public.saves (user_id, game) values (b, v_game);
  passed := passed || 'a first publish is a new game (u-<12 hex of its review>, /u/<id>/), not an update, nothing stale'::text;

  -- 2. `replaces` refused out loud, nothing stored.
  v_n := pg_temp.rows(a);
  for v_case in select * from (values
    ('not an id', jsonb_build_object('sha256', pg_temp.sha(2), 'bytes', 2048, 'replaces', 'lantern-leap'), '22023', null),
    ('a number', jsonb_build_object('sha256', pg_temp.sha(2), 'bytes', 2048, 'replaces', 7), '22023', null),
    ('an upper-case id', jsonb_build_object('sha256', pg_temp.sha(2), 'bytes', 2048, 'replaces', 'u-B0B0B0B0B0B0'), '22023', null),
    ('no such game', pg_temp.build(2, 'u-000000000000'), 'P0002', 'gone'),
    ('somebody else''s game', pg_temp.build(2, v_bo_game), 'P0002', 'gone'),
    ('an unknown field', pg_temp.build(2, null) || '{"game":"x"}'::jsonb, '22023', null)
  ) as t(what, build, code, hint) loop
    v_result := pg_temp.open(v_admin, a, v_secret, v_case.build);
    if v_result ->> 'code' is distinct from v_case.code or (v_case.hint is not null and v_result ->> 'hint' is distinct from v_case.hint) then
      raise exception 'FAIL 2: % was not refused with % %: %', v_case.what, v_case.code, v_case.hint, v_result;
    end if;
  end loop;
  -- Her own game while a report holds it.
  update public.games g set status = 'review' where g.id = v_game;
  v_result := pg_temp.open(v_admin, a, v_secret, pg_temp.build(2, v_game));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'held' then
    raise exception 'FAIL 2: an update of a held game was not refused with 55000 held: %', v_result;
  end if;
  update public.games g set status = 'published' where g.id = v_game;
  -- A wrong secret, with a good update.
  v_result := pg_temp.open(v_admin, a, 'sqlwrong-' || repeat('y', 40), pg_temp.build(2, v_game));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 2: a wrong service secret: %', v_result;
  end if;
  if pg_temp.rows(a) <> v_n then
    raise exception 'FAIL 2: a refused update stored a review (% rows, were %)', pg_temp.rows(a), v_n;
  end if;
  passed := passed || 'replaces is refused out loud and nothing is stored: not an id (22023), no such game or somebody else''s (P0002 gone), a held game (55000 held), an unknown field (22023), a wrong secret (42501)'::text;

  -- 3. An update changes the same game.
  r2 := pg_temp.send(v_admin, a, v_secret, 2, v_game);
  if (select r.replaces from public.reviews r where r.id = r2) is distinct from v_game then
    raise exception 'FAIL 3: the update''s review does not say what it replaces';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, r2, 'published', null, v_two);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game
    or (v_result ->> 'updated')::boolean is distinct from true or v_result -> 'stale' is distinct from '[]'::jsonb then
    raise exception 'FAIL 3: the update''s finish: %', v_result;
  end if;
  if pg_temp.games(a) <> 1 or exists (select 1 from public.games g where g.id = pg_temp.build_of(r2)) then
    raise exception 'FAIL 3: the update made a second game (% Studio games of Ana)', pg_temp.games(a);
  end if;
  if not exists (
    select 1 from public.games g
    where g.id = v_game and g.title = 'Lantern Leap 2' and g.category = 'runner' and g.moods = array['aim', 'silly'] and g.length = 'medium'
      and g.handle_mode and g.description = 'Now with wind!' and g.readiness = v_ready
      and g.build_url = '/u/' || pg_temp.build_of(r2) || '/'
      and g.published_at = v_then and g.created_at = v_then and g.updated_at > v_then
      and g.status = 'published' and g.source = 'submitted' and g.template = 'html5' and g.submitted_by = a
      and g.creator = 'sqlgu_ana' and g.creator_handle = 'sqlgu_ana'
  ) then
    raise exception 'FAIL 3: the updated game: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  if not exists (select 1 from public.likes l where l.user_id = b and l.game = v_game) or not exists (select 1 from public.saves s where s.user_id = b and s.game = v_game) then
    raise exception 'FAIL 3: the like or the save is gone';
  end if;
  v_row := pg_temp.mine(v_admin, a, r2);
  if v_row ->> 'status' is distinct from 'published' or v_row ->> 'game' is distinct from v_game or v_row ->> 'replaces' is distinct from v_game or v_row ->> 'title' is distinct from 'Lantern Leap 2' then
    raise exception 'FAIL 3: my_reviews, the update: %', v_row;
  end if;
  v_row := pg_temp.mine(v_admin, a, r1);
  if v_row ->> 'game' is distinct from v_game or v_row ->> 'replaces' is not null then
    raise exception 'FAIL 3: my_reviews, the first review: %', v_row;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(count(*)) from public.games g where g.id = %L and g.build_url = %L and g.title = %L', v_game, '/u/' || pg_temp.build_of(r2) || '/', 'Lantern Leap 2'));
  if v_result is distinct from '1'::jsonb then
    raise exception 'FAIL 3: a player does not read the updated game: %', v_result;
  end if;
  passed := passed || 'an update changes the same game: one row, its id, dates, creator, like and save kept; the listing and the build address new; reviews.game is the game; my_reviews says what a review replaces; players read it'::text;

  -- 4. The same zip again.
  v_n := pg_temp.rows(a);
  v_result := pg_temp.open(v_admin, a, v_secret, pg_temp.build(2, v_game));
  if v_result ->> 'status' is distinct from 'published' or (v_result ->> 'reused')::boolean is distinct from true or (v_result ->> 'id')::uuid is distinct from r2 then
    raise exception 'FAIL 4: the live build sent again as an update: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, pg_temp.build(1, v_game));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'older' then
    raise exception 'FAIL 4: the first build sent again as an update was not refused with 55000 older: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, pg_temp.build(1, null));
  if v_result ->> 'status' is distinct from 'published' or (v_result ->> 'reused')::boolean is distinct from true or (v_result ->> 'id')::uuid is distinct from r1 then
    raise exception 'FAIL 4: the first build sent again plain: %', v_result;
  end if;
  if pg_temp.rows(a) <> v_n or (select r.status from public.reviews r where r.id = r1) <> 'published' then
    raise exception 'FAIL 4: the same zip again changed the reviews';
  end if;
  passed := passed || 'the same zip again answers its review; an earlier build of the game, replaced since, is refused as an update (55000 older)'::text;

  -- 5. The stale builds: the first build was replaced 2 hours ago, the second is live until the third.
  update public.reviews r set finished_at = now() - interval '3 hours' where r.id = r1;
  update public.reviews r set finished_at = now() - interval '2 hours' where r.id = r2;
  r3 := pg_temp.send(v_admin, a, v_secret, 3, v_game);
  v_result := pg_temp.finish(v_admin, v_job, r3, 'published', null, v_three);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game or (v_result ->> 'updated')::boolean is distinct from true
    or v_result -> 'stale' is distinct from jsonb_build_array(pg_temp.build_of(r1)) then
    raise exception 'FAIL 5: the third build: % (wanted stale %)', v_result, jsonb_build_array(pg_temp.build_of(r1));
  end if;
  if pg_temp.games(a) <> 1 or not exists (
    select 1 from public.games g
    where g.id = v_game and g.title = 'Lantern Leap 3' and g.category = 'physics' and g.moods = '{}'::text[] and g.length = 'short'
      and not g.handle_mode and g.description is null and g.readiness is null and g.build_url = '/u/' || pg_temp.build_of(r3) || '/'
  ) then
    raise exception 'FAIL 5: the game after the third build: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  passed := passed || 'a later update names the builds replaced more than an hour ago as stale, never the one that was live until now; a listing without a description or a readiness clears them'::text;

  -- 6. The daily limit counts an update: Cy is new (2 builds a day).
  rc1 := pg_temp.send(v_admin, c, v_secret, 1, null);
  v_game_c := pg_temp.build_of(rc1);
  v_result := pg_temp.finish(v_admin, v_job, rc1, 'published', null, v_one);
  if v_result ->> 'status' is distinct from 'published' then
    raise exception 'FAIL 6: Cy''s first game: %', v_result;
  end if;
  rc2 := pg_temp.send(v_admin, c, v_secret, 2, v_game_c);
  v_result := pg_temp.finish(v_admin, v_job, rc2, 'published', null, v_two);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game_c then
    raise exception 'FAIL 6: Cy''s update: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, c, v_secret, pg_temp.build(3, v_game_c));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'reviews_daily_limit' or pg_temp.rows(c) <> 2 then
    raise exception 'FAIL 6: a new creator''s third build of the day, an update: % (% rows)', v_result, pg_temp.rows(c);
  end if;
  passed := passed || 'the daily limit counts an update (a new creator''s third build of the day is refused with 23514 reviews_daily_limit)'::text;

  -- 7. A game held between the upload and the finish: refused, the game unchanged, no second game.
  r5 := pg_temp.send(v_admin, a, v_secret, 5, v_game);
  update public.games g set status = 'review' where g.id = v_game;
  v_result := pg_temp.finish(v_admin, v_job, r5, 'published', null, v_one);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'game' is not null or v_result -> 'reasons' -> 0 ->> 'reason' is distinct from 'build'
    or coalesce(v_result -> 'reasons' -> 0 ->> 'text', '') not like '%not in the feed%' or (v_result ->> 'updated')::boolean is distinct from false then
    raise exception 'FAIL 7: an update of a game held since: %', v_result;
  end if;
  if pg_temp.games(a) <> 1 or not exists (select 1 from public.games g where g.id = v_game and g.title = 'Lantern Leap 3' and g.status = 'review' and g.build_url = '/u/' || pg_temp.build_of(r3) || '/') then
    raise exception 'FAIL 7: the held game changed, or a second game was made: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  update public.games g set status = 'published' where g.id = v_game;
  passed := passed || 'an update of a game held since the upload is refused with calm words (reason build): the game unchanged, no second game'::text;

  -- 8. A game gone between the upload and the finish: published as a new game.
  rb1 := pg_temp.send(v_admin, b, v_secret, 1, null);
  v_game_b := pg_temp.build_of(rb1);
  v_result := pg_temp.finish(v_admin, v_job, rb1, 'published', null, v_one);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game_b then
    raise exception 'FAIL 8: Bo''s first game: %', v_result;
  end if;
  rb2 := pg_temp.send(v_admin, b, v_secret, 2, v_game_b);
  delete from public.games g where g.id = v_game_b;
  v_result := pg_temp.finish(v_admin, v_job, rb2, 'published', null, v_two);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from pg_temp.build_of(rb2) or (v_result ->> 'updated')::boolean is distinct from false then
    raise exception 'FAIL 8: an update of a game that is gone: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = pg_temp.build_of(rb2) and g.title = 'Lantern Leap 2' and g.build_url = '/u/' || pg_temp.build_of(rb2) || '/' and g.submitted_by = b and g.status = 'published')
    or exists (select 1 from public.games g where g.id = v_game_b) then
    raise exception 'FAIL 8: the new game of an update whose game is gone: %', (select to_jsonb(g) from public.games g where g.id = pg_temp.build_of(rb2));
  end if;
  passed := passed || 'an update whose game is gone by the finish is published as a new game, as before'::text;

  -- 9. A review in error sent again takes what the creator asks for now, and is not counted twice.
  update public.reviews r set created_at = now() - interval '2 days' where r.id in (r1, r2, r3, r5);
  r6 := pg_temp.send(v_admin, a, v_secret, 6, v_game);
  v_result := pg_temp.finish(v_admin, v_job, r6, 'error', null, null);
  if v_result ->> 'status' is distinct from 'error' then
    raise exception 'FAIL 9: the error: %', v_result;
  end if;
  v_n := pg_temp.rows(a);
  v_result := pg_temp.open(v_admin, a, v_secret, pg_temp.build(6, null));
  if v_result ->> 'status' is distinct from 'uploading' or (v_result ->> 'reused')::boolean is distinct from true or (v_result ->> 'id')::uuid is distinct from r6 then
    raise exception 'FAIL 9: a review in error sent again: %', v_result;
  end if;
  if pg_temp.rows(a) <> v_n or (select r.replaces from public.reviews r where r.id = r6) is not null then
    raise exception 'FAIL 9: the review sent again plain still replaces %', (select r.replaces from public.reviews r where r.id = r6);
  end if;
  passed := passed || 'a review in error sent again goes back to uploading with what the creator asks for now, not counted twice'::text;

  -- 10. The table's own guards, and the list's grant.
  begin
    update public.reviews r set game = 'u-ffffffffffff' where r.id = r1;
    raise exception 'FAIL 10: a review took a game that is neither its own nor the one it replaces' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  begin
    update public.reviews r set replaces = 'lantern-leap' where r.id = r6;
    raise exception 'FAIL 10: replaces took something that is not a Studio game''s id' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.my_reviews()');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 10: my_reviews without a session: %', v_result;
  end if;
  passed := passed || 'reviews.game is the review''s own game or the one it replaces; replaces is a Studio game''s id; my_reviews is for signed-in players'::text;

  raise exception 'PASS: all % game update checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
