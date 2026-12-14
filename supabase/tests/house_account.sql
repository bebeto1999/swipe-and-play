-- The house account (20261211020000_house_account.sql): an account the owner chose takes the house's handle
-- 'swipeandplay' (private.give_house_handle), and from then on its stories show as the house, the house's followers see
-- them, it is found once, and it is never Rising nor the Player of the week. It runs on top of 20261211010000_stories.sql.
-- Run in the SQL editor of project snlqgkthdmxovzfccoko: first the migrations and this file as ONE query (the closing
-- error rolls everything back, a dry run), then, with the owner's word, the migrations alone.
--
-- One DO block, as the editor's admin. Ana (adult, a game of her own, 120 weekly crowns on this test's own games and
-- 50 million plays on her game this hour: first on both lists before she is the house), Ben (adult, follows Ana), Cat
-- (adult, follows Ana AND the house), Dan (adult, follows nobody), Tee (13 to 15). If an account already holds the house
-- handle (after the owner's own give), it is put aside first, inside this block, so the test can run again later.
-- Checks: before, Ana leads Rising and is the Player of the week; the give is refused for a handle that is not the
-- house's, for a teen, for nobody, and to a player's own call; given to Ana, her profile, her game's credit and her
-- followers move to the handle (Cat's second follow dropped, her own follow of the house gone), she is on the house
-- (her photo, shown beside her crown before, is no longer answered for her crowns and best scores)
-- posters' list, a second account is refused, and giving again changes nothing; the handle is one row in public.creators
-- and one find in search_players, the house's (no photo, no name of the account); she is in neither Rising nor the weekly
-- title; her live story shows to Ben (a follower of her old handle) and to Cat as the house's circle, to a new player as a
-- suggestion, and in her own "mine"; the house's page lists her game and says Ben follows it; and with another handle
-- again (the undo by hand) she is a player like any other. The block ALWAYS ends with an error on purpose, so nothing it
-- made or changed is kept: "PASS" when every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  u_ana uuid := gen_random_uuid();
  u_ben uuid := gen_random_uuid();
  u_cat uuid := gen_random_uuid();
  u_dan uuid := gen_random_uuid();
  u_tee uuid := gen_random_uuid();
  v_story uuid := gen_random_uuid();
  v_sha text := encode(sha256(convert_to('sqlha photo', 'UTF8')), 'hex');
  v_photo text;
  v_week date := private.crown_week(now());
  v_hour timestamptz := date_trunc('hour', now());
  v_claim bigint;
  v_i integer;
  v_n integer;
  v_code text;
  v_result jsonb;
  v_home jsonb;
  v_circle jsonb;
  passed text[] := '{}';
begin
  -- A call without a session.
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
  -- A call as a player.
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
  -- The give as the admin, its error (if any) as its code.
  create function pg_temp.give(p_user uuid, p_handle text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    begin
      v_out := private.give_house_handle(p_user, p_handle);
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    return v_out;
  end $f$;
  -- The circle of one handle in a circles read (null: not there).
  create function pg_temp.circle(p_home jsonb, p_handle text)
  returns jsonb language sql as $f$
    select e.v from jsonb_array_elements(coalesce(p_home -> 'creators', '[]'::jsonb)) as e(v) where e.v #>> '{person,handle}' = p_handle limit 1
  $f$;
  create function pg_temp.handles(p_list jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v ->> 'handle'), '{}'::text[]) from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) as e(v)
  $f$;

  if not exists (select 1 from private.house_creators h where h.handle = 'swipeandplay') then
    raise exception 'FAIL 0: no house creator swipeandplay';
  end if;
  -- After the owner's own give an account holds the handle: aside for this test (rolled back with the rest).
  update public.profiles p set handle = 'sqlha_was_house' where p.handle = 'swipeandplay';

  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', false from (values (u_ana), (u_ben), (u_cat), (u_dan), (u_tee)) as v(id);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ana, 'guestHaA', 'account', 'adult', null, 'sqlha_ana', 'star-pink', 'visible', null, 'Ana Test', false),
    (u_ben, 'guestHaB', 'account', 'adult', null, 'sqlha_ben', 'wave-pink', 'visible', null, null, false),
    (u_cat, 'guestHaC', 'account', 'adult', null, 'sqlha_cat', 'bolt-lime', 'visible', null, null, false),
    (u_dan, 'guestHaD', 'account', 'adult', null, 'sqlha_dan', 'star-pink', 'visible', null, null, false),
    (u_tee, 'guestHaT', 'account', 'teen', null, 'sqlha_tee', 'wave-pink', 'visible', null, null, false);

  -- Ana's photo: screened and approved, as the profile's guard asks.
  v_photo := 'photos/' || u_ana::text || '/' || v_sha || '.webp';
  insert into public.photo_checks (user_id, key, sha256, verdict) values (u_ana, v_photo, v_sha, 'approved');
  update public.profiles p set photo = v_photo where p.id = u_ana;

  -- Ana's own game, and 120 games of nobody for the weekly boards.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  values ('sqlha-own', 'submitted', 'html5', 'House Account Game', 'sqlha_ana', 'sqlha_ana', false, 'runner', '{}', 'short', '/u/sqlha-own/', 'published', u_ana,
    now() - interval '30 days', now() - interval '30 days');
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select 'sqlha-crown' || n, 'submitted', 'html5', 'Crown Game ' || n, 'sqlha_ghost', 'sqlha_ghost', false, 'runner', '{}', 'short', '/u/sqlha-crown' || n || '/', 'published', null,
    now() - interval '30 days', now() - interval '30 days'
  from generate_series(1, 120) as n;
  insert into public.event_hourly (game, hour, plays, likes, shares) values ('sqlha-own', v_hour, 50000000, 0, 0)
  on conflict (game, hour) do update set plays = excluded.plays;
  for v_i in 1 .. 120 loop
    insert into private.record_claims (user_id, game, score, verdict, at, closed_at)
    values (u_ana, 'sqlha-crown' || v_i, 900, 'week', now(), now()) returning id into v_claim;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at)
    values ('sqlha-crown' || v_i, v_week, u_ana, 900, 30, v_claim, now());
  end loop;
  -- Follows: Ben and Cat follow Ana; Cat and Ana already follow the house.
  insert into public.follows (user_id, creator, created_at)
  values (u_ben, 'sqlha_ana', now() - interval '1 hour'), (u_cat, 'sqlha_ana', now() - interval '1 hour'),
    (u_cat, 'swipeandplay', now() - interval '2 hours'), (u_ana, 'swipeandplay', now() - interval '2 hours');

  -- 1. Before: Ana, a player like any other, leads Rising and holds the weekly title; the house is one row.
  v_result := pg_temp.anon(v_admin, 'select public.rising_creators()');
  if jsonb_typeof(v_result) <> 'array' or v_result #>> '{0,handle}' is distinct from 'sqlha_ana' then
    raise exception 'FAIL 1: before the give, Rising starts with % (wanted sqlha_ana): %', v_result #>> '{0,handle}', left(v_result::text, 300);
  end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(public.player_of_week(), ''{}''::jsonb)');
  if v_result ->> 'handle' is distinct from 'sqlha_ana' or (v_result -> 'crowns') <> '120'::jsonb then
    raise exception 'FAIL 1: before the give, the player of the week reads %', v_result;
  end if;
  select count(*) into v_n from public.creators c where c.handle in ('swipeandplay', 'sqlha_ana');
  if v_n <> 2 then
    raise exception 'FAIL 1: before the give, public.creators has % rows for the house and Ana (wanted 2)', v_n;
  end if;
  -- Her photo beside her weekly crown, as any player's of 16 and over.
  v_result := private.crown_week_json('sqlha-crown1', null);
  if v_result #>> '{top,0,handle}' is distinct from 'sqlha_ana' or v_result #>> '{top,0,photo}' is distinct from v_photo then
    raise exception 'FAIL 1: before the give, her crown reads %', v_result -> 'top';
  end if;
  passed := passed || 'before: Ana leads Rising and is the player of the week, her photo beside her crown, a player like any other'::text;

  -- 2. Who may not have it: a handle that is not the house's, a teen, nobody; and never by a player's own call.
  v_result := pg_temp.give(u_ana, 'sqlha_ben');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 2: a handle that is not the house''s was given: %', v_result;
  end if;
  v_result := pg_temp.give(u_tee, 'swipeandplay');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 2: a teen was given the house handle: %', v_result;
  end if;
  v_result := pg_temp.give(gen_random_uuid(), 'swipeandplay');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 2: nobody was given the house handle: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, format('select private.give_house_handle(%L::uuid)', u_ana));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 2: a player called the give: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select to_jsonb(public.check_handle(''swipeandplay''))');
  if coalesce(jsonb_typeof(v_result), 'null') <> 'string' then
    raise exception 'FAIL 2: check_handle lets a player take the house handle: %', v_result;
  end if;
  if exists (select 1 from public.profiles p where p.handle = 'swipeandplay') then
    raise exception 'FAIL 2: a refused give left the handle on a profile';
  end if;
  passed := passed || 'refused: a handle that is not the house''s, a teen, nobody, a player''s own call; check_handle still says no'::text;

  -- 3. Given to Ana: the profile, her game's credit, her followers; a second account is refused; again changes nothing.
  v_result := pg_temp.give(u_ana, 'swipeandplay');
  if v_result ? 'code' or v_result ->> 'handle' is distinct from 'swipeandplay' or v_result ->> 'was' is distinct from 'sqlha_ana'
    or (v_result -> 'follows_moved') <> '1'::jsonb or (v_result -> 'follows_dropped') <> '1'::jsonb then
    raise exception 'FAIL 3: the give answered %', v_result;
  end if;
  if not exists (select 1 from public.profiles p where p.id = u_ana and p.handle = 'swipeandplay')
    or not exists (select 1 from public.games g where g.id = 'sqlha-own' and g.creator_handle = 'swipeandplay')
    or exists (select 1 from public.follows f where f.creator = 'sqlha_ana')
    or (select count(*) from public.follows f where f.creator = 'swipeandplay' and f.user_id in (u_ben, u_cat)) <> 2
    or exists (select 1 from public.follows f where f.user_id = u_ana and f.creator = 'swipeandplay')
    or not exists (select 1 from private.house_teaser_posters a where a.user_id = u_ana) then
    raise exception 'FAIL 3: after the give: handle %, game credit %, follows of the old handle %, Ben and Cat on the house %, her own follow %, on the list %',
      (select p.handle from public.profiles p where p.id = u_ana), (select g.creator_handle from public.games g where g.id = 'sqlha-own'),
      (select count(*) from public.follows f where f.creator = 'sqlha_ana'),
      (select count(*) from public.follows f where f.creator = 'swipeandplay' and f.user_id in (u_ben, u_cat)),
      exists (select 1 from public.follows f where f.user_id = u_ana and f.creator = 'swipeandplay'),
      exists (select 1 from private.house_teaser_posters a where a.user_id = u_ana);
  end if;
  v_result := pg_temp.give(u_dan, 'swipeandplay');
  if v_result ->> 'code' is distinct from '23505' then
    raise exception 'FAIL 3: a second account was given the house handle: %', v_result;
  end if;
  v_result := pg_temp.give(u_ana, 'swipeandplay');
  if v_result ? 'code' or v_result ->> 'was' is distinct from 'swipeandplay' or (v_result -> 'follows_moved') <> '0'::jsonb then
    raise exception 'FAIL 3: the give, again: %', v_result;
  end if;
  -- Her own "change handle and avatar" keeps working with the handle she holds (a new avatar); nobody else takes a
  -- reserved word, the house's or another.
  v_result := pg_temp.call(v_admin, u_ana, 'select public.set_creator_identity(''swipeandplay'', ''wave-pink'')');
  if v_result ? 'code' or v_result ->> 'handle' is distinct from 'swipeandplay' or v_result ->> 'avatar' is distinct from 'wave-pink' then
    raise exception 'FAIL 3: as the house, a new avatar with her own handle: %', v_result;
  end if;
  if not exists (select 1 from public.profiles p where p.id = u_ana and p.handle = 'swipeandplay' and p.avatar = 'wave-pink') then
    raise exception 'FAIL 3: the new avatar was not kept';
  end if;
  v_result := pg_temp.call(v_admin, u_ben, 'select public.set_creator_identity(''swipeandplay'', ''wave-pink'')');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 3: Ben took the house handle: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ben, 'select public.set_creator_identity(''admin'', ''wave-pink'')');
  if v_result ->> 'code' is distinct from '22023' or not exists (select 1 from public.profiles p where p.id = u_ben and p.handle = 'sqlha_ben') then
    raise exception 'FAIL 3: Ben took a reserved word: %', v_result;
  end if;
  passed := passed || 'given: the profile''s handle, her game''s credit, her followers moved (a double dropped, her own follow of the house gone), on the posters'' list; a second account refused; again changes nothing; she can still change her avatar, and nobody else takes a reserved word'::text;

  -- 4. One row per handle, the house's: the view, the search, the person.
  select count(*) into v_n from public.creators c where c.handle = 'swipeandplay';
  if v_n <> 1 or not exists (select 1 from public.creators c where c.handle = 'swipeandplay' and c.house and c.photo is null and c.display_name is null and c.name = 'Swipe And Play') then
    raise exception 'FAIL 4: public.creators has % rows for the house handle, or not the house''s', v_n;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.search_players(''swipeandplay'')');
  select count(*) into v_n from jsonb_array_elements(v_result) as e(v) where e.v ->> 'handle' = 'swipeandplay';
  if v_n <> 1 or not exists (select 1 from jsonb_array_elements(v_result) as e(v) where e.v ->> 'handle' = 'swipeandplay' and (e.v -> 'house') = 'true'::jsonb and e.v ->> 'name' = 'Swipe And Play') then
    raise exception 'FAIL 4: the search finds the house handle % times: %', v_n, left(v_result::text, 300);
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.search_players(''ana test'')');
  if 'swipeandplay' = any (pg_temp.handles(v_result)) then
    raise exception 'FAIL 4: the search finds the house by the account''s own name: %', left(v_result::text, 300);
  end if;
  v_result := private.home_person('swipeandplay');
  if (v_result -> 'house') <> 'true'::jsonb or v_result ->> 'name' is distinct from 'Swipe And Play' or v_result ->> 'avatar' is distinct from 'mark' or (v_result -> 'photo') <> 'null'::jsonb then
    raise exception 'FAIL 4: the person of the house handle reads %', v_result;
  end if;
  -- Her crown carries the handle, and no longer her own photo.
  v_result := private.crown_week_json('sqlha-crown1', null);
  if v_result #>> '{top,0,handle}' is distinct from 'swipeandplay' or (v_result #> '{top,0,photo}') <> 'null'::jsonb then
    raise exception 'FAIL 4: as the house, her crown reads %', v_result -> 'top';
  end if;
  if exists (select 1 from private.record_holder(u_ana) h where h.photo is not null or h.handle is distinct from 'swipeandplay') then
    raise exception 'FAIL 4: as the house, the holder of her scores reads %', (select to_jsonb(h) from private.record_holder(u_ana) h);
  end if;
  passed := passed || 'one row for the handle in public.creators and one find in the search, the house''s (its name and mark, never the account''s photo or name); no photo beside her crowns and best scores'::text;

  -- 5. Never Rising, never the Player of the week (her 50 million plays and 120 crowns stand).
  v_result := pg_temp.anon(v_admin, 'select public.rising_creators()');
  if jsonb_typeof(v_result) <> 'array' or 'swipeandplay' = any (pg_temp.handles(v_result)) or 'sqlha_ana' = any (pg_temp.handles(v_result)) then
    raise exception 'FAIL 5: Rising lists the house account: %', left(v_result::text, 300);
  end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(public.player_of_week(), ''{}''::jsonb)');
  if v_result ? 'code' or v_result ->> 'handle' in ('swipeandplay', 'sqlha_ana') then
    raise exception 'FAIL 5: the player of the week is the house account: %', v_result;
  end if;
  passed := passed || 'the house account is never Rising and never the player of the week'::text;

  -- 6. Her story: the house's circle for its followers, a suggestion for a new player, her own in "mine".
  insert into public.teasers (id, user_id, game, video, poster, status, created_at, live_at, ends_at, video_bytes, poster_bytes, duration_ms)
  values (v_story, u_ana, 'sqlha-own', 'teasers/' || u_ana::text || '/' || v_story::text || '.0a1b2c3d.mp4',
    'teasers/' || u_ana::text || '/' || v_story::text || '.0a1b2c3d.webp', 'live', now() - interval '65 minutes', now() - interval '1 hour', now() + interval '23 hours',
    900000, 40000, 12000);
  if not private.teaser_visible(v_story) then
    raise exception 'FAIL 6: the house account''s live story is not shown';
  end if;
  v_home := pg_temp.call(v_admin, u_ben, 'select public.home_teasers()');
  v_circle := pg_temp.circle(v_home, 'swipeandplay');
  if v_home ? 'code' or v_circle is null or (v_circle #> '{person,house}') <> 'true'::jsonb or v_circle #>> '{person,name}' is distinct from 'Swipe And Play'
    or (v_circle -> 'followed') <> 'true'::jsonb or (v_circle -> 'rising') <> 'false'::jsonb or v_circle #>> '{teasers,0,id}' is distinct from v_story::text then
    raise exception 'FAIL 6: Ben (a follower of her old handle) reads the circle %; %', v_circle, v_home -> 'code';
  end if;
  v_home := pg_temp.call(v_admin, u_cat, 'select public.home_teasers()');
  v_circle := pg_temp.circle(v_home, 'swipeandplay');
  if v_circle is null or (v_circle -> 'followed') <> 'true'::jsonb then
    raise exception 'FAIL 6: Cat (a follower of the house) reads the circle %', v_circle;
  end if;
  v_home := pg_temp.call(v_admin, u_dan, 'select public.home_teasers()');
  v_circle := pg_temp.circle(v_home, 'swipeandplay');
  if v_circle is null or (v_circle -> 'followed') <> 'false'::jsonb or (v_circle -> 'suggested') <> 'true'::jsonb or (v_circle #> '{person,house}') <> 'true'::jsonb then
    raise exception 'FAIL 6: Dan (a new player) reads the circle %', v_circle;
  end if;
  v_home := pg_temp.call(v_admin, u_ana, 'select public.home_teasers()');
  if v_home #>> '{mine,0,id}' is distinct from v_story::text or pg_temp.circle(v_home, 'swipeandplay') is not null then
    raise exception 'FAIL 6: her own read: mine %, her circle among the others %', v_home -> 'mine', pg_temp.circle(v_home, 'swipeandplay') is not null;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.my_teaser_status()');
  if v_result ? 'code' or not (v_result ->> 'can')::boolean or v_result #>> '{games,0,id}' is distinct from 'sqlha-own' or jsonb_array_length(v_result -> 'games') < 2 then
    raise exception 'FAIL 6: her story maker: can %, games %', v_result ->> 'can', left((v_result -> 'games')::text, 300);
  end if;
  passed := passed || 'her story is the house''s circle for its followers (her old ones too), a suggestion for a new player, and her own in "mine"; her maker lists her game, then the house games'::text;

  -- 7. The house's page: her game is on it, and Ben is told he follows it.
  v_result := pg_temp.call(v_admin, u_ben, 'select public.creator_page(''swipeandplay'')');
  if v_result ? 'code' or (v_result -> 'house') <> 'true'::jsonb or v_result ->> 'name' is distinct from 'Swipe And Play' or (v_result -> 'following') <> 'true'::jsonb
    or (v_result -> 'photo') <> 'null'::jsonb
    or not exists (select 1 from jsonb_array_elements(v_result -> 'games') as e(v) where e.v ->> 'id' = 'sqlha-own') then
    raise exception 'FAIL 7: the house''s page reads: house %, name %, following %, photo %, her game listed %', v_result -> 'house', v_result ->> 'name', v_result -> 'following',
      v_result -> 'photo', exists (select 1 from jsonb_array_elements(v_result -> 'games') as e(v) where e.v ->> 'id' = 'sqlha-own');
  end if;
  passed := passed || 'the house''s page lists her game and knows its followers'::text;

  -- 8. The undo by hand: with another handle she is a player again (two rows: the house, and her).
  update public.profiles p set handle = 'sqlha_ana2' where p.id = u_ana;
  select count(*) into v_n from public.creators c where c.handle in ('swipeandplay', 'sqlha_ana2');
  if v_n <> 2 or not exists (select 1 from public.creators c where c.handle = 'sqlha_ana2' and not c.house and c.display_name = 'Ana Test') then
    raise exception 'FAIL 8: with another handle, public.creators has % rows for the house and her (wanted 2)', v_n;
  end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(public.player_of_week(), ''{}''::jsonb)');
  if v_result ->> 'handle' is distinct from 'sqlha_ana2' or v_result ->> 'photo' is distinct from v_photo then
    raise exception 'FAIL 8: with another handle, the player of the week reads %', v_result;
  end if;
  if private.crown_week_json('sqlha-crown1', null) #>> '{top,0,photo}' is distinct from v_photo then
    raise exception 'FAIL 8: with another handle, her crown has no photo again';
  end if;
  passed := passed || 'with another handle again she is a player like any other'::text;

  raise exception 'PASS: all % checks of the house account held (this error rolls the test back on purpose): %', cardinality(passed), array_to_string(passed, '; ');
end
$test$;
