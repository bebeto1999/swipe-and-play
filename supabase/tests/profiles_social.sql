-- The Instagram-style profile (20261210050000_profiles_social.sql: the photo, the name and the bio, the badge, the guard, the
-- public fields, the creator page, my_profile, delete_my_data). Run in the SQL editor after the migrations, that one last (it
-- needs 20261210030000_weekly_crowns.sql and everything before it; 20261210040000_game_descriptions.sql may go before or
-- not). Written with the migration, NOT RUN yet: paste the migration and this file as ONE query first (the closing error
-- rolls both back, a dry run), then, once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: it adds a TEST service secret's hash (the real one is never needed here), makes adult
-- accounts (Ana, the creator of a game who holds a best; Ben, who follows her and has no game but a handle, so a page; Lou, for
-- the daily limit, then held by creator reports), a
-- teen (Tia, with a game of her own) and a guest who declared 16 and over (Gus, an anonymous session), then calls the
-- functions AS those players (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a
-- session ("anon"), checking: no session reaches the new functions; no client writes the new columns or reads the private
-- parts; a photo only from an approved screening of the caller's own picture, 16 and over; the name and bio only through the
-- secret's two calls, the shapes, the teen rule and the daily limit; the badge the owner's alone; the guard clears a photo
-- and a name when the band is not adult; the public fields and the creator page by the teen rule; my_profile; delete_my_data.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when
-- every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement (v := f(...);) before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_sha text := encode(sha256(convert_to('sqlps-ana-photo', 'UTF8')), 'hex');
  v_sha2 text := encode(sha256(convert_to('sqlps-ana-pending', 'UTF8')), 'hex');
  v_key text;
  v_key2 text;
  v_house text;
  v_claim bigint;
  v_id bigint;
  v_result jsonb;
  v_page jsonb;
  v_case record;
  v_i integer;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ...}.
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
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- A call without a session (the publishable key alone).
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
  -- The profile function's two calls, as it makes them (the caller's token and the service secret).
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_name text, p_bio text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_profile_text(%L, %L, %L)', p_secret, p_name, p_bio)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id bigint, p_verdict text, p_name text, p_bio text, p_flags text[])
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_profile_text(%L, %s, %L, %L, %L, %L::text[], %L)', p_secret, p_id, p_verdict, p_name, p_bio, p_flags, 'sql-test')) $f$;
  create function pg_temp.mine(p_admin text, p_user uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, 'select public.my_profile()') $f$;
  create function pg_temp.page(p_admin text, p_handle text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.creator_page(%L)', p_handle)) $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (l, false), (t, false), (g, true)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status)
  values (a, 'guestPsA', 'account', 'adult', null, 'sqlps_ana', 'star-pink', 'visible'),
    (b, 'guestPsB', 'account', 'adult', null, 'sqlps_ben', 'wave-pink', 'visible'),
    (l, 'guestPsL', 'account', 'adult', null, 'sqlps_lou', 'moon-paper', 'visible'),
    (t, 'guestPsT', 'account', 'teen', null, 'sqlps_tia', 'note-ink', 'visible'),
    (g, 'guestPsG', 'anon', 'adult', null, null, null, 'visible');
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.owner
  from (values ('sqlps-ana', 'Ana Hop', 'sqlps_ana', a), ('sqlps-tia', 'Tia Hop', 'sqlps_tia', t)) as v(id, title, handle, owner);
  insert into public.follows (user_id, creator) values (b, 'sqlps_ana'), (a, 'sqlps_tia');
  -- Ana holds the best on her own game.
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (a, 'sqlps-ana', 420, 'record', now(), now()) returning id into v_claim;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlps-ana', a, 420, 20, v_claim, now());
  -- Ana's screenings: one approved, one still pending.
  v_key := 'photos/' || a::text || '/' || v_sha || '.webp';
  v_key2 := 'photos/' || a::text || '/' || v_sha2 || '.webp';
  insert into public.photo_checks (user_id, key, sha256, verdict) values (a, v_key, v_sha, 'approved'), (a, v_key2, v_sha2, 'pending');
  select h.handle into v_house from private.house_creators h order by h.handle limit 1;

  -- 1. No session reaches the new functions; no client calls the private ones or reads the text checks.
  for v_case in select * from (values
    ('set_profile_photo', format('select public.set_profile_photo(%L)', v_key)), ('clear_profile_photo', 'select public.clear_profile_photo()'),
    ('open_profile_text', format('select public.open_profile_text(%L, null, %L)', v_secret, 'hi')),
    ('close_profile_text', format('select public.close_profile_text(%L, 1, %L)', v_secret, 'error')), ('my_profile', 'select public.my_profile()')) as q(fn, stmt) loop
    if pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a request without a session called %: %', v_case.fn, pg_temp.anon(v_admin, v_case.stmt);
    end if;
  end loop;
  for v_case in select * from (values ('select private.set_verified(''sqlps_ana'', true)'), ('select to_jsonb(count(*)) from private.profile_text_checks'),
    ('select to_jsonb(private.profile_texts_ok(''a'', ''b''))')) as q(stmt) loop
    if pg_temp.call(v_admin, a, false, v_case.stmt) ->> 'code' is distinct from '42501' or pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a client ran %', v_case.stmt;
    end if;
  end loop;
  passed := passed || 'no session reaches set_profile_photo, clear_profile_photo, open_profile_text, close_profile_text or my_profile; no client calls set_verified or profile_texts_ok or reads the text checks (42501)'::text;

  -- 2. No client writes the new columns straight (the column grants), not even its own row.
  for v_case in select * from (values ('photo', format('%L', v_key)), ('display_name', '''Ana'''), ('bio', '''hi'''), ('verified', 'true')) as q(col, val) loop
    v_result := pg_temp.call(v_admin, a, false, format('update public.profiles set %s = %s where id = %L returning to_jsonb(id)', v_case.col, v_case.val, a));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 2: a client wrote profiles.%: %', v_case.col, v_result;
    end if;
  end loop;
  passed := passed || 'no client writes profiles.photo, display_name, bio or verified straight (42501)'::text;

  -- 3. The photo: an approved screening of the caller's own picture, 16 and over; removed by the caller.
  if pg_temp.call(v_admin, t, false, format('select public.set_profile_photo(%L)', 'photos/' || t::text || '/' || v_sha || '.webp')) ->> 'code' is distinct from '42501'
    or pg_temp.call(v_admin, g, true, format('select public.set_profile_photo(%L)', 'photos/' || g::text || '/' || v_sha || '.webp')) ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 3: a teen or a guest set a photo';
  end if;
  if pg_temp.call(v_admin, b, false, format('select public.set_profile_photo(%L)', v_key)) ->> 'code' is distinct from '22023'
    or pg_temp.call(v_admin, a, false, format('select public.set_profile_photo(%L)', 'photos/' || a::text || '/nothex.webp')) ->> 'code' is distinct from '22023'
    or pg_temp.call(v_admin, a, false, format('select public.set_profile_photo(%L)', v_key2)) ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 3: another player''s key, a bad key or a pending screening went through';
  end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.set_profile_photo(%L)', v_key));
  if v_result ->> 'photo' is distinct from v_key or v_result -> 'was' is distinct from 'null'::jsonb or (select p.photo from public.profiles p where p.id = a) is distinct from v_key
    or pg_temp.call(v_admin, a, false, format('select to_jsonb(public.photo_in_use(%L))', v_key)) is distinct from 'true'::jsonb
    or pg_temp.call(v_admin, a, false, format('select to_jsonb(public.photo_in_use(%L))', v_key2)) is distinct from 'false'::jsonb then
    raise exception 'FAIL 3: the approved photo gave %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, false, 'select public.clear_profile_photo()');
  if (select p.photo from public.profiles p where p.id = a) is not null or v_result ->> 'was' is distinct from v_key
    or pg_temp.call(v_admin, a, false, format('select to_jsonb(public.photo_in_use(%L))', v_key)) is distinct from 'false'::jsonb then
    raise exception 'FAIL 3: clear_profile_photo gave %', v_result;
  end if;
  -- photo_in_use: the caller's own keys only, a session only.
  if pg_temp.call(v_admin, b, false, format('select to_jsonb(public.photo_in_use(%L))', v_key)) ->> 'code' is distinct from '22023'
    or pg_temp.anon(v_admin, format('select to_jsonb(public.photo_in_use(%L))', v_key)) ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 3: photo_in_use answered for another player''s key or without a session';
  end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.set_profile_photo(%L)', v_key));
  -- The owner in the editor cannot set a picture without its approved screening either (the guard).
  begin
    update public.profiles set photo = v_key2 where id = a;
    raise exception 'FAIL 3: a photo without an approved screening was kept';
  exception when check_violation then
    null;
  end;
  passed := passed || 'a photo comes only from an approved screening of the caller''s own picture, for an adult account (teen and guest 42501, another''s or a bad key 22023, a pending one P0002, the guard 23514); clear_profile_photo removes it; both answer the key replaced (was); photo_in_use says whether the caller''s own picture is its photo (another''s key 22023, no session 42501)'::text;

  -- 4. The name and the bio: the secret, the shapes, the teen rule; passed writes, refused and error keep nothing.
  if pg_temp.open(v_admin, a, 'wrong-secret', 'Ana', 'hi') ->> 'code' is distinct from '42501'
    or pg_temp.call(v_admin, g, true, format('select public.open_profile_text(%L, null, %L)', v_secret, 'hi')) ->> 'code' is distinct from '42501'
    or pg_temp.open(v_admin, t, v_secret, 'Tia', 'hi') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 4: a wrong secret, a guest or a teen''s name opened a save';
  end if;
  for v_case in select * from (values (repeat('n', 31), 'ok'), ('two  spaces', 'ok'), (' Ana', 'ok'), ('Ana', repeat('b', 151)), ('Ana', E'1\n2\n3\n4\n5'), ('Ana', E'blank\n\nline'), ('Ana', E'tab\there')) as q(name, bio) loop
    if pg_temp.open(v_admin, a, v_secret, v_case.name, v_case.bio) ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 4: the shape of % / % went through', v_case.name, v_case.bio;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, a, v_secret, 'Ana Silva', E'Speedrunner.\nTap games all day');
  v_id := (v_result ->> 'id')::bigint;
  if v_id is null or pg_temp.close(v_admin, b, v_secret, v_id, 'passed', 'Ben', 'hi', '{}') ->> 'code' is distinct from 'P0002'
    or pg_temp.close(v_admin, a, v_secret, v_id, 'refused', null, null, '{}') ->> 'code' is distinct from '22023'
    or pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Ana', 'hi', '{word}') ->> 'code' is distinct from '22023'
    or pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Ana', 'hi', '{nope}') ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 4: the open save % closed wrongly', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Ana Silva', E'Speedrunner.\nTap games all day', '{}');
  if v_result ->> 'verdict' is distinct from 'passed' or (select p.display_name from public.profiles p where p.id = a) is distinct from 'Ana Silva'
    or (select p.bio from public.profiles p where p.id = a) is distinct from E'Speedrunner.\nTap games all day' then
    raise exception 'FAIL 4: the passed save gave %', v_result;
  end if;
  if pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Again', 'x', '{}') ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 4: a save closed twice';
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, 'Bad Name', 'bad bio');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'refused', null, null, '{word,link}');
  if v_result ->> 'verdict' is distinct from 'refused' or (select p.display_name from public.profiles p where p.id = a) is distinct from 'Ana Silva'
    or (select x.flags from private.profile_text_checks x where x.id = v_id) is distinct from '{word,link}'::text[] then
    raise exception 'FAIL 4: the refused save gave %', v_result;
  end if;
  -- No names check on a name (a person's name, the owner of 2026-12-09): its flag is not one the save knows.
  v_result := pg_temp.open(v_admin, a, v_secret, 'Mario Rossi', 'hi');
  v_id := (v_result ->> 'id')::bigint;
  if v_id is null or pg_temp.close(v_admin, a, v_secret, v_id, 'refused', null, null, '{name}') ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 4: a person''s name did not open, or the names flag is still known: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'error', null, null, '{}');
  -- A teen saves a bio (no name); an empty name and bio clear them.
  v_result := pg_temp.open(v_admin, t, v_secret, null, 'I make hop games');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, t, v_secret, v_id, 'passed', null, 'I make hop games', '{}');
  if (select p.bio from public.profiles p where p.id = t) is distinct from 'I make hop games' or (select p.display_name from public.profiles p where p.id = t) is not null then
    raise exception 'FAIL 4: the teen''s bio gave %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, 'Ben', 'Hello');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, 'passed', 'Ben', 'Hello', '{}');
  v_result := pg_temp.open(v_admin, b, v_secret, '', '');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, 'passed', '', '', '{}');
  if (select p.display_name from public.profiles p where p.id = b) is not null or (select p.bio from public.profiles p where p.id = b) is not null then
    raise exception 'FAIL 4: an empty save did not clear: %', v_result;
  end if;
  passed := passed || 'the name and bio go in only through the secret''s two calls: the shapes (22023), a name 16 and over only, a teen''s bio, passed writes, refused keeps the flags only, a closed save stays closed (P0002), an empty save clears'::text;

  -- 5. The daily limit: the 21st save of a day is refused before anything else (23514); older ones do not count.
  insert into private.profile_text_checks (user_id, verdict, created_at) select l, 'passed', now() - interval '2 days' from generate_series(1, 5);
  for v_i in 1 .. 20 loop
    v_result := pg_temp.open(v_admin, l, v_secret, null, 'hi');
    if v_result ->> 'id' is null then
      raise exception 'FAIL 5: save % of the day was refused: %', v_i, v_result;
    end if;
  end loop;
  if pg_temp.open(v_admin, l, v_secret, null, 'hi') ->> 'code' is distinct from '23514' then
    raise exception 'FAIL 5: the 21st save of a day went through';
  end if;
  if private.moderation_setting('profile_texts_per_day') <> 20 or private.moderation_setting('comment_likes_per_day') <> 300 or private.moderation_setting('comments_per_day') <> 30
    or private.moderation_setting('photo_checks_per_day') <> 20 or private.moderation_setting('reviews_per_day') <> 5 then
    raise exception 'FAIL 5: the knobs';
  end if;
  passed := passed || 'the 21st save of the name and bio in a day is refused (23514); older saves do not count; the knobs keep every earlier value'::text;

  -- 6. The badge: the owner's, by handle; an unknown handle is said.
  v_result := private.set_verified('sqlps_ana', true);
  if v_result ->> 'verified' is distinct from 'true' or not (select p.verified from public.profiles p where p.id = a) then
    raise exception 'FAIL 6: set_verified gave %', v_result;
  end if;
  begin
    perform private.set_verified('sqlps_nobody', true);
    raise exception 'FAIL 6: an unknown handle was verified';
  exception when no_data_found then
    null;
  end;
  passed := passed || 'private.set_verified gives the badge by handle, and says P0002 for a handle nobody holds'::text;

  -- 7. The public fields and the creator page: a photo and a name only at 16 and over, the bio for everyone, the badge;
  --    real follower and following numbers for an adult, the best held, the trophies; none of the counts for a teen.
  if (select to_jsonb(c) from public.creators c where c.handle = 'sqlps_ana') is distinct from jsonb_build_object('handle', 'sqlps_ana', 'name', 'sqlps_ana', 'avatar', 'star-pink', 'house', false,
      'photo', v_key, 'display_name', 'Ana Silva', 'bio', E'Speedrunner.\nTap games all day', 'verified', true)
    or (select to_jsonb(c) - 'avatar' from public.creators c where c.handle = 'sqlps_tia') is distinct from jsonb_build_object('handle', 'sqlps_tia', 'name', 'sqlps_tia', 'house', false,
      'photo', null, 'display_name', null, 'bio', 'I make hop games', 'verified', false)
    or (select to_jsonb(c) from public.creators c where c.handle = 'sqlps_ben') is distinct from jsonb_build_object('handle', 'sqlps_ben', 'name', 'sqlps_ben', 'avatar', 'wave-pink', 'house', false,
      'photo', null, 'display_name', null, 'bio', null, 'verified', false) then
    raise exception 'FAIL 7: the creators view reads %', (select jsonb_agg(to_jsonb(c)) from public.creators c where c.handle like 'sqlps_%');
  end if;
  v_page := pg_temp.page(v_admin, 'sqlps_ana');
  if v_page ->> 'photo' is distinct from v_key or v_page ->> 'display_name' is distinct from 'Ana Silva' or (v_page ->> 'verified')::boolean is distinct from true
    or (v_page ->> 'follower_count')::integer is distinct from 1 or v_page -> 'followers' is distinct from 'null'::jsonb
    or (v_page ->> 'following_count')::integer is distinct from 1 or (v_page ->> 'games_count')::integer is distinct from 1
    or v_page -> 'records' is distinct from '[{"game": "sqlps-ana", "title": "Ana Hop", "score": 420}]'::jsonb
    or (v_page #>> '{trophies,bests}')::integer is distinct from 1 or v_page ->> 'handle' is distinct from 'sqlps_ana' or v_page -> 'games' -> 0 ->> 'id' is distinct from 'sqlps-ana' then
    raise exception 'FAIL 7: Ana''s page reads %', v_page;
  end if;
  v_page := pg_temp.page(v_admin, 'sqlps_tia');
  if v_page -> 'photo' is distinct from 'null'::jsonb or v_page -> 'display_name' is distinct from 'null'::jsonb or v_page ->> 'bio' is distinct from 'I make hop games'
    or v_page -> 'follower_count' is distinct from 'null'::jsonb or v_page -> 'following_count' is distinct from 'null'::jsonb or (v_page ->> 'games_count')::integer is distinct from 1
    or v_page #> '{trophies,streak}' is distinct from 'null'::jsonb or v_page -> 'records' is distinct from 'null'::jsonb then
    raise exception 'FAIL 7: Tia''s page reads %', v_page;
  end if;
  v_page := pg_temp.page(v_admin, v_house);
  if v_house is not null and (v_page is null or (v_page ->> 'verified')::boolean or v_page -> 'trophies' is distinct from 'null'::jsonb or v_page -> 'photo' is distinct from 'null'::jsonb) then
    raise exception 'FAIL 7: the house page reads %', v_page;
  end if;
  -- A player with a handle and no game (the owner's player-fame decision): listed above, a page, and the holder's page flag.
  v_page := pg_temp.page(v_admin, 'sqlps_ben');
  if v_page is null or v_page ->> 'handle' is distinct from 'sqlps_ben' or v_page -> 'games' is distinct from '[]'::jsonb or (v_page ->> 'games_count')::integer is distinct from 0
    or (v_page ->> 'follower_count')::integer is distinct from 0 or (v_page ->> 'following_count')::integer is distinct from 1 or v_page -> 'records' is distinct from '[]'::jsonb
    or v_page -> 'trophies' is null or v_page -> 'trophies' = 'null'::jsonb or (v_page ->> 'house')::boolean then
    raise exception 'FAIL 7: Ben''s page (a handle, no game) reads %', v_page;
  end if;
  if (select h.page from private.record_holder(b) h) is distinct from true or (select h.page from private.record_holder(a) h) is distinct from true
    or exists (select 1 from private.record_holder(g) h) then
    raise exception 'FAIL 7: the holders'' page flags read % / %', (select to_jsonb(h) from private.record_holder(b) h), (select to_jsonb(h) from private.record_holder(g) h);
  end if;
  -- Held by creator reports: off the list, no page, no holder row.
  update public.profiles set creator_status = 'review' where id = l;
  if pg_temp.page(v_admin, 'sqlps_lou') is not null or exists (select 1 from public.creators c where c.handle = 'sqlps_lou') or exists (select 1 from private.record_holder(l) h) then
    raise exception 'FAIL 7: a held player is still listed or has a page';
  end if;
  update public.profiles set creator_status = 'visible' where id = l;
  passed := passed || 'the creators view and creator_page show photo and name for adults only, the bio for everyone, the badge, follower and following counts from 0 for adults only (followers still from counts_min), the games count, the bests held (adults) and the trophies; the house page none of the player''s; a handle without a game is listed and has a page (and the holder''s page flag is true); a held player has none'::text;

  -- 8. my_profile: the caller's own page, with or without a game.
  v_result := pg_temp.mine(v_admin, b);
  if v_result ->> 'handle' is distinct from 'sqlps_ben' or (v_result ->> 'adult')::boolean is distinct from true or not (v_result ->> 'page')::boolean
    or (v_result ->> 'games_count')::integer <> 0 or (v_result ->> 'following_count')::integer is distinct from 1 or (v_result ->> 'follower_count')::integer is distinct from 0
    or v_result -> 'trophies' is null then
    raise exception 'FAIL 8: Ben''s own page reads %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, t);
  if (v_result ->> 'adult')::boolean or v_result -> 'follower_count' is distinct from 'null'::jsonb or v_result -> 'following_count' is distinct from 'null'::jsonb
    or not (v_result ->> 'page')::boolean or v_result ->> 'bio' is distinct from 'I make hop games' then
    raise exception 'FAIL 8: Tia''s own page reads %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a);
  if v_result ->> 'photo' is distinct from v_key or v_result ->> 'display_name' is distinct from 'Ana Silva' or not (v_result ->> 'verified')::boolean or not (v_result ->> 'page')::boolean then
    raise exception 'FAIL 8: Ana''s own page reads %', v_result;
  end if;
  passed := passed || 'my_profile answers the caller''s own page (handle, whether adult, photo and name for adults, bio, badge, games, counts for adults, whether the page shows, trophies)'::text;

  -- 9. The guard: a band that becomes teen clears the photo and the name (the owner in the editor); a client still cannot
  --    lift a teen band.
  update public.profiles set age_band = 'teen' where id = a;
  if (select p.photo from public.profiles p where p.id = a) is not null or (select p.display_name from public.profiles p where p.id = a) is not null
    or (select p.bio from public.profiles p where p.id = a) is null then
    raise exception 'FAIL 9: a teen band kept the photo or the name';
  end if;
  if pg_temp.call(v_admin, t, false, format('update public.profiles set age_band = %L where id = %L returning to_jsonb(id)', 'adult', t)) ->> 'code' is distinct from '23514' then
    raise exception 'FAIL 9: a client lifted a teen band';
  end if;
  update public.profiles set age_band = 'adult' where id = a;
  passed := passed || 'a band that becomes teen clears the photo and the name and keeps the bio; a client cannot lift a teen band (23514)'::text;

  -- 10. Delete my data: the photo, the name, the bio, the badge and the text checks go.
  v_result := pg_temp.call(v_admin, a, false, format('select public.set_profile_photo(%L)', v_key));
  v_result := private.set_verified('sqlps_ana', true);
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if v_result ? 'code' or exists (select 1 from public.profiles p where p.id = a and (p.photo is not null or p.display_name is not null or p.bio is not null or p.verified))
    or exists (select 1 from private.profile_text_checks x where x.user_id = a) or exists (select 1 from public.photo_checks x where x.user_id = a) then
    raise exception 'FAIL 10: delete_my_data gave %', v_result;
  end if;
  if not exists (select 1 from private.profile_text_checks x where x.user_id = t) then
    raise exception 'FAIL 10: delete_my_data took another player''s checks';
  end if;
  passed := passed || 'delete_my_data takes the photo, the name, the bio, the badge, the text checks and the screenings, and leaves other players'''::text;

  raise exception 'PASS: all % profile checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
