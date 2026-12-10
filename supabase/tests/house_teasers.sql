-- House teasers (20261210130000_house_teasers.sql: private.house_teaser_posters, private.teaser_may_tease, and the five
-- functions re-made with it). Run in the SQL editor of project snlqgkthdmxovzfccoko after the teaser migrations: first the
-- migration and this file as ONE query (the closing error rolls both back, a dry run), then, with the owner's word, the
-- migration alone.
--
-- One DO block, as the editor's admin: a TEST service secret's hash and a TEST review job secret's hash; Ana (adult, no
-- game of her own, put on the list in check 2), Ben (adult, no game, never on the list), Cat (adult creator with her own
-- game, never on the list); a house game (no owner, the house handle swipeandplay), a game with no owner and a handle that
-- is not the house's, and Cat's game. Checks, AS those players (the "authenticated" role with their JWT claims): off the
-- list nobody may tease a house game; on it, Ana may post and her games are the house games only; open_teaser takes a
-- house game for her and nothing else, and Cat's own game for Cat as before; the job finishes Ana's teaser live and it is
-- shown in her circle; taken off the list, her teaser is no longer shown and a queued one is refused (reason game). The
-- block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: "PASS" when every check held, or
-- "FAIL" with the first one that did not.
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

  -- 1. Off the list: nobody may tease a house game; Cat may tease her own as before.
  if private.teaser_can_post(u_ana) or private.teaser_can_post(u_ben) or not private.teaser_can_post(u_cat) then
    raise exception 'FAIL 1: may post: ana %, ben %, cat %', private.teaser_can_post(u_ana), private.teaser_can_post(u_ben), private.teaser_can_post(u_cat);
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.my_teaser_status()');
  if (v_result ->> 'can')::boolean or cardinality(pg_temp.game_ids(v_result)) <> 0 then
    raise exception 'FAIL 1: Ana off the list: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-house');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 1: Ana off the list opened on a house game: %', v_result;
  end if;
  passed := passed || 'off the list nobody may tease a house game, a creator her own as before'::text;

  -- 2. On the list: Ana may post, and her games are the house games only.
  insert into private.house_teaser_posters (user_id, note) values (u_ana, 'sql test');
  if not private.teaser_can_post(u_ana) or private.teaser_can_post(u_ben) then
    raise exception 'FAIL 2: may post: ana %, ben %', private.teaser_can_post(u_ana), private.teaser_can_post(u_ben);
  end if;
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
  passed := passed || 'on the list: may post, on the house games only; a creator off it: her own games only'::text;

  -- 3. open_teaser: a house game for Ana, nothing else; Cat's own game for Cat; nobody else on the house game.
  for v_case in select * from (values (u_ana, 'sqlht-cat', 'Ana on Cat''s game'), (u_ana, 'sqlht-ghost', 'Ana on a game with no owner that is not the house''s'),
    (u_ben, 'sqlht-house', 'Ben on the house game'), (u_cat, 'sqlht-house', 'Cat on the house game')) as q(who, game, what) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_secret, v_case.game);
    if v_result ->> 'code' is distinct from 'P0002' then
      raise exception 'FAIL 3: % was not refused: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, u_cat, v_secret, 'sqlht-cat');
  v_tc := (v_result ->> 'id')::uuid;
  if v_tc is null then
    raise exception 'FAIL 3: Cat on her own game: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-house');
  v_t1 := (v_result ->> 'id')::uuid;
  if v_t1 is null or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 3: Ana on the house game: %', v_result;
  end if;
  passed := passed || 'open_teaser: the house game for the poster only; a creator''s own game as before'::text;

  -- 4. The job finishes Ana's teaser live; it is shown, in her circle ("mine").
  v_result := pg_temp.call(v_admin, u_cat, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_tc));
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t1);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 4: close answered %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t1::text or v_result ->> 'game' is distinct from 'sqlht-house' then
    raise exception 'FAIL 4: the claim answered % (another job first?)', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, u_ana, v_t1);
  if v_result ->> 'status' is distinct from 'live' then
    raise exception 'FAIL 4: finish answered %', v_result;
  end if;
  if not private.teaser_visible(v_t1) then
    raise exception 'FAIL 4: Ana''s live house teaser is not shown';
  end if;
  v_result := pg_temp.call(v_admin, u_ana, 'select public.home_teasers()');
  if not exists (select 1 from jsonb_array_elements(coalesce(v_result -> 'mine', '[]'::jsonb)) e where e ->> 'id' = v_t1::text) then
    raise exception 'FAIL 4: Ana''s circle: %', v_result -> 'mine';
  end if;
  passed := passed || 'the job finishes the poster''s house teaser live, shown in her circle'::text;

  -- 5. Taken off the list: her live teaser is no longer shown, she may not post, and a queued one is refused (game).
  v_result := pg_temp.open(v_admin, u_ana, v_secret, 'sqlht-house');
  v_t2 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t2);
  delete from private.house_teaser_posters a where a.user_id = u_ana;
  if private.teaser_visible(v_t1) or private.teaser_can_post(u_ana) then
    raise exception 'FAIL 5: off the list again: shown %, may post %', private.teaser_visible(v_t1), private.teaser_can_post(u_ana);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t2::text then
    raise exception 'FAIL 5: the claim answered % (another job first?)', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, u_ana, v_t2);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'game' then
    raise exception 'FAIL 5: finish after the right was taken away answered %', v_result;
  end if;
  passed := passed || 'taken off the list: not shown, may not post, a queued one refused (game)'::text;

  raise exception 'PASS: all % checks of house teasers held (this error rolls the test back on purpose): %', cardinality(passed), array_to_string(passed, '; ');
end
$test$;
