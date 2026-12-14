-- House teasers after STORIES (20261210130000_house_teasers.sql made private.house_teaser_posters and
-- private.teaser_may_tease; 20261211010000_stories.sql took their gate away). REWRITTEN on 2026-12-11 with the stories
-- migration, because the rule changed on purpose: the list no longer decides who may post or about which game (every
-- account with a handle may post, about any published, visible game). This file now checks exactly that, and the two
-- things the list is still read for. It passes on top of 20261211010000_stories.sql, and no longer without it. Run in the
-- SQL editor of project snlqgkthdmxovzfccoko after the migrations: first the migration and this file as ONE query (the
-- closing error rolls both back, a dry run), then, with the owner's word, the migration alone.
--
-- One DO block, as the editor's admin: a TEST service secret's hash and a TEST review job secret's hash; Ana (adult, no
-- game of their own, put on the list in check 2), Ben (adult, no game, never on the list), Cat (adult creator with a game
-- of their own, never on the list); a house game (no owner, the house handle swipeandplay), a game with no owner and a
-- handle that is not the house's, and Cat's game. Checks, AS those players (the "authenticated" role with their JWT
-- claims): off the list all three may post, about the house game, another creator's game or a game with no owner, never
-- about a game that is not published; on the list, Ana's games shortlist is the house games (Cat's: their own; Ben's:
-- empty); the job finishes Ana's story about the house game live and it is shown in their circle; taken off the list,
-- nothing changes (still shown, may still post, a queued one goes live); and the suggestions for new players: Cat (a
-- game of their own) is suggested, Ben (no game) never, Ana only while on the list. The block ALWAYS ends with an error
-- on purpose, so nothing it made or changed is kept: "PASS" when every check held, or "FAIL" with the first one that did
-- not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  u_ana uuid := gen_random_uuid();
  u_ben uuid := gen_random_uuid();
  u_cat uuid := gen_random_uuid();
  v_clip jsonb := '[{"name":"clip","type":"video/webm","bytes":900000}]';
  v_result jsonb;
  v_games text[];
  v_t1 uuid;
  v_t2 uuid;
  v_tc uuid;
  v_t_ben uuid := gen_random_uuid();
  v_t_cat uuid := gen_random_uuid();
  v_home jsonb;
  v_case record;
  passed text[] := '{}';
begin
  -- A call without a session (the review job's calls).
  create function pg_temp.anon(p_admin text, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text; v_hint text;
  begin
    perform set_config('role', 'anon', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name, v_hint = pg_exception_hint;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint, 'hint', v_hint);
    end;
    perform set_config('role', p_admin, true);
    return v_out;
  end $f$;
  -- A call as a player.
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
  create function pg_temp.upload(p_game text)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'sticker', null, 'music', null, 'corner', null, 'mirror', true,
      'consent', false, 'pieces', '[{"name":"clip","type":"video/webm","bytes":900000}]'::jsonb, 'bytes', 1000000, 'seal', repeat('ab', 32))
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.open_teaser(%L, %L::jsonb)', p_secret, pg_temp.upload(p_game))) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.close_teaser(%L, %L::uuid, true)', p_secret, p_id)) $f$;
  -- An upload whose store failed: dropped, nothing counted.
  create function pg_temp.dropped(p_admin text, p_user uuid, p_secret text, p_id uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.close_teaser(%L, %L::uuid, false)', p_secret, p_id)) $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_teaser(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_user uuid, p_id uuid)
  returns jsonb language sql as $f$
    select pg_temp.anon(p_admin, format('select public.finish_teaser(%L, %L::uuid, %L, %L, %L::jsonb)', p_secret, p_id, 'live', null,
      jsonb_build_object('video', 'teasers/' || p_user::text || '/' || p_id::text || '.0123abcd.mp4',
        'poster', 'teasers/' || p_user::text || '/' || p_id::text || '.0123abcd.webp',
        'videoBytes', 1500000, 'posterBytes', 40000, 'durationMs', 15000)))
  $f$;
  create function pg_temp.game_ids(p_status jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v ->> 'id' order by e.o), '{}'::text[]) from jsonb_array_elements(coalesce(p_status -> 'games', '[]'::jsonb)) with ordinality as e(v, o)
  $f$;

  -- A story already live (as finish_teaser leaves it), passed at p_at.
  create function pg_temp.live(p_id uuid, p_user uuid, p_game text, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.teasers (id, user_id, game, video, poster, status, created_at, live_at, ends_at, video_bytes, poster_bytes, duration_ms)
    values (p_id, p_user, p_game, 'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', 'live', p_at - interval '5 minutes', p_at, p_at + interval '24 hours',
      900000, 40000, 12000)
    returning id
  $f$;
  -- This test's own creators marked suggested in a circles read, by handle.
  create function pg_temp.suggested(p_home jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v #>> '{person,handle}' order by e.v #>> '{person,handle}'), '{}'::text[])
    from jsonb_array_elements(coalesce(p_home -> 'creators', '[]'::jsonb)) as e(v)
    where e.v ->> 'suggested' = 'true' and left(e.v #>> '{person,handle}', 6) = 'sqlht_'
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');

  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', false from (values (u_ana), (u_ben), (u_cat)) as v(id);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ana, 'guestHtA', 'account', 'adult', null, 'sqlht_ana', 'star-pink', 'visible', null, null, false),
    (u_ben, 'guestHtB', 'account', 'adult', null, 'sqlht_ben', 'wave-pink', 'visible', null, null, false),
    (u_cat, 'guestHtC', 'account', 'adult', null, 'sqlht_cat', 'bolt-lime', 'visible', null, null, false);

  -- The games: a house game (no owner, the house's handle), a game with no owner under another handle, Cat's own.
  if not exists (select 1 from private.house_creators h where h.handle = 'swipeandplay') then
    raise exception 'FAIL 0: no house creator swipeandplay';
  end if;
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, false, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.who,
    now() - interval '30 days', now() - interval '30 days'
  from (values ('sqlht-house', 'House Teaser Game', 'swipeandplay', null::uuid), ('sqlht-ghost', 'Ghost Teaser Game', 'sqlht_ghost', null::uuid),
    ('sqlht-cat', 'Cat Teaser Game', 'sqlht_cat', u_cat)) as v(id, title, handle, who);

  -- 1. Off the list: all three may post (no game of one's own is needed), about any published, visible game: the house
  --    game, another creator's game, a game with no owner; never about a game that is not published.
  if not private.teaser_can_post(u_ana) or not private.teaser_can_post(u_ben) or not private.teaser_can_post(u_cat) then
    raise exception 'FAIL 1: may post: ana %, ben %, cat %', private.teaser_can_post(u_ana), private.teaser_can_post(u_ben), private.teaser_can_post(u_cat);
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.my_teaser_status()');
  if not (v_result ->> 'can')::boolean or cardinality(pg_temp.game_ids(v_result)) <> 0 then
    raise exception 'FAIL 1: Ana off the list (may post, no game in the shortlist): %', v_result;
  end if;
  for v_case in select * from (values (u_ana, 'sqlht-house', 'Ana on the house game'), (u_ben, 'sqlht-cat', 'Ben on Cat''s game'),
    (u_cat, 'sqlht-ghost', 'Cat on a game with no owner'), (u_cat, 'sqlht-house', 'Cat on the house game')) as q(who, game, what) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_secret, v_case.game);
    v_tc := (v_result ->> 'id')::uuid;
    if v_tc is null or v_result ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL 1: % was refused: %', v_case.what, v_result;
    end if;
    v_result := pg_temp.dropped(v_admin, v_case.who, v_secret, v_tc);
    if v_result ->> 'status' is distinct from 'gone' then
      raise exception 'FAIL 1: % could not be dropped: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-none');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 1: Ana opened on a game that is not there: %', v_result;
  end if;
  passed := passed || 'off the list everyone with a handle may post, about the house game, another creator''s or a game with no owner; never a game that is not published'::text;

  -- 2. On the list: the games shortlist only. Ana's is the house games; Cat's their own game; Ben's is empty.
  insert into private.house_teaser_posters (user_id, note) values (u_ana, 'sql test');
  v_result := pg_temp.call(v_admin, u_ana, 'select public.my_teaser_status()');
  v_games := pg_temp.game_ids(v_result);
  if not (v_result ->> 'can')::boolean or not ('sqlht-house' = any (v_games)) or 'sqlht-ghost' = any (v_games) or 'sqlht-cat' = any (v_games)
    or exists (select 1 from public.games g where g.id = any (v_games)
      and (g.submitted_by is not null or not exists (select 1 from private.house_creators h where h.handle = g.creator_handle)
        or g.status <> 'published' or g.creator_hidden)) then
    raise exception 'FAIL 2: Ana on the list: can %, games %', v_result ->> 'can', v_games;
  end if;
  v_result := pg_temp.call(v_admin, u_cat, 'select public.my_teaser_status()');
  if pg_temp.game_ids(v_result) is distinct from array['sqlht-cat'] then
    raise exception 'FAIL 2: Cat''s games: %', pg_temp.game_ids(v_result);
  end if;
  v_result := pg_temp.call(v_admin, u_ben, 'select public.my_teaser_status()');
  if not (v_result ->> 'can')::boolean or cardinality(pg_temp.game_ids(v_result)) <> 0 then
    raise exception 'FAIL 2: Ben (no game, off the list): %', v_result;
  end if;
  passed := passed || 'on the list: the house games in the shortlist; a creator off it: their own games; an account without a game: none, and may post all the same'::text;

  -- 3. The job finishes Ana's story about the house game live; it is shown, in their circle ("mine").
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-house');
  v_t1 := (v_result ->> 'id')::uuid;
  if v_t1 is null or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 3: Ana on the house game: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t1);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 3: close answered %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t1::text or v_result ->> 'game' is distinct from 'sqlht-house' then
    raise exception 'FAIL 3: the claim answered % (another job first?)', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, u_ana, v_t1);
  if v_result ->> 'status' is distinct from 'live' then
    raise exception 'FAIL 3: finish answered %', v_result;
  end if;
  if not private.teaser_visible(v_t1) then
    raise exception 'FAIL 3: Ana''s live story about the house game is not shown';
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.home_teasers()');
  if not exists (select 1 from jsonb_array_elements(coalesce(v_result -> 'mine', '[]'::jsonb)) e where e ->> 'id' = v_t1::text and e ->> 'title' = 'House Teaser Game') then
    raise exception 'FAIL 3: Ana''s circle: %', v_result -> 'mine';
  end if;
  passed := passed || 'the job finishes a story about the house game live, shown in the poster''s circle'::text;

  -- 4. Taken off the list: nothing changes. The live story is still shown, Ana may still post, a queued one goes live.
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-house');
  v_t2 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t2);
  delete from private.house_teaser_posters a where a.user_id = u_ana;
  if not private.teaser_visible(v_t1) or not private.teaser_can_post(u_ana) then
    raise exception 'FAIL 4: off the list again: shown %, may post %', private.teaser_visible(v_t1), private.teaser_can_post(u_ana);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t2::text then
    raise exception 'FAIL 4: the claim answered % (another job first?)', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, u_ana, v_t2);
  if v_result ->> 'status' is distinct from 'live' or not private.teaser_visible(v_t2) then
    raise exception 'FAIL 4: finish off the list answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.my_teaser_status()');
  if not (v_result ->> 'can')::boolean or cardinality(pg_temp.game_ids(v_result)) <> 0 or (v_result ->> 'today')::integer is distinct from 2 then
    raise exception 'FAIL 4: Ana''s status off the list: %', v_result;
  end if;
  passed := passed || 'taken off the list: still shown, may still post, a queued one goes live; only the shortlist is empty again'::text;

  -- 5. The suggestions for new players (no session): only creators with games. Cat (a game of their own) is suggested;
  --    Ben (no game, a live story about Cat's game) never; Ana (no game of their own) only while on the list.
  update private.rank_config c set value = 1000 where c.name = 'teaser_suggest_max';
  perform pg_temp.live(v_t_ben, u_ben, 'sqlht-cat', now() - interval '1 hour');
  perform pg_temp.live(v_t_cat, u_cat, 'sqlht-cat', now() - interval '2 hours');
  if not private.teaser_visible(v_t_ben) or not private.teaser_visible(v_t_cat) then
    raise exception 'FAIL 5: the live stories of Ben and Cat are not shown';
  end if;
  v_home := pg_temp.anon(v_admin, 'select public.home_teasers()');
  if v_home ? 'code' or pg_temp.suggested(v_home) is distinct from array['sqlht_cat'] then
    raise exception 'FAIL 5: off the list, suggested to a new player: % (wanted Cat only): %', pg_temp.suggested(v_home), v_home -> 'code';
  end if;
  insert into private.house_teaser_posters (user_id, note) values (u_ana, 'sql test');
  v_home := pg_temp.anon(v_admin, 'select public.home_teasers()');
  if v_home ? 'code' or pg_temp.suggested(v_home) is distinct from array['sqlht_ana', 'sqlht_cat'] then
    raise exception 'FAIL 5: on the list, suggested to a new player: % (wanted Ana and Cat): %', pg_temp.suggested(v_home), v_home -> 'code';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_home -> 'creators') as e(v), jsonb_array_elements(e.v -> 'teasers') as s(v)
      where e.v #>> '{person,handle}' = 'sqlht_ana' and s.v ->> 'id' = v_t1::text and s.v ->> 'game' = 'sqlht-house') then
    raise exception 'FAIL 5: Ana''s story about the house game is not in the suggestions';
  end if;
  passed := passed || 'suggested to new players: a creator with a game of their own, and an account on the list; never an account without a game'::text;

  raise exception 'PASS: all % checks of house teasers held (this error rolls the test back on purpose): %', cardinality(passed), array_to_string(passed, '; ');
end
$test$;
