-- Stories (20261211010000_stories.sql; the rules and the app's contract are docs/stories.md): who may post, a story
-- without a game or about anybody's game, the two new stickers, the caption, the photo story (its piece, the job's finish,
-- the table's checks), the reads (kind, source, caption, picture; game and title may be null), who is suggested, the two
-- daily limits (5 that count, 15 uploads), why a story or a moment was refused (rule, at_ms, score), a report and the
-- owner's queue, the daily sweep of a photo, and a game that is deleted. Run in the SQL editor of project
-- snlqgkthdmxovzfccoko (live: only with the owner's go). Written with the migration, NOT RUN yet (no Postgres on the
-- building PC): paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then,
-- once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin. The live tables hold real rows: every check reads only this test's own accounts
-- (fresh ids, handles sqlst_*), never a count of a whole table. For the length of the block (rolled back with it)
-- private.rank_config says teaser_suggest_max 1000, so every suggestion is listed. The review job's queue may hold real
-- jobs: this test keeps at most ONE of its own jobs queued at a time and claims in turn until it gets that one.
--
-- The accounts: Ana (16 and over, a creator with published games), Ben (16 and over, no game), Tia (under 16, no game),
-- Hal (held), Nia (no handle), Gus (a guest), Zed (16 and over, follows Ben and Tia), Cam and Dan (16 and over, no game:
-- the two limits). No photo on any profile (profiles_adult_face forbids one under 16). The games: sqlst-ana (Ana's,
-- published), sqlst-off (Ana's, in review), sqlst-gone (Ana's, published, deleted in the last check).
--
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  u_ana uuid := gen_random_uuid();
  u_ben uuid := gen_random_uuid();
  u_tia uuid := gen_random_uuid();
  u_hal uuid := gen_random_uuid();
  u_nia uuid := gen_random_uuid();
  u_gus uuid := gen_random_uuid();
  u_zed uuid := gen_random_uuid();
  u_cam uuid := gen_random_uuid();
  u_dan uuid := gen_random_uuid();
  v_video uuid;
  v_run uuid;
  v_devlog uuid;
  v_bts uuid;
  v_cap uuid;
  v_photo uuid;
  v_tphoto uuid;
  v_c1 uuid;
  v_c2 uuid;
  v_c3 uuid;
  v_c4 uuid;
  v_d1 uuid;
  v_id uuid;
  v_t_teen uuid := gen_random_uuid();
  v_t_old uuid := gen_random_uuid();
  v_g_run uuid := gen_random_uuid();
  v_g_vid uuid := gen_random_uuid();
  v_m1 uuid := gen_random_uuid();
  v_m2 uuid := gen_random_uuid();
  v_result jsonb;
  v_home jsonb;
  v_anon jsonb;
  v_one jsonb;
  v_row jsonb;
  v_text text;
  v_case record;
  passed text[] := '{}';
begin
  -- A call without a session (the publishable key alone: the review job's calls).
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
  -- A call as a player (p_anonymous: a guest's session).
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text; v_hint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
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
  -- The upload function's facts for a video story (a run unless p_extra says source import), with p_extra on top.
  create function pg_temp.upload(p_game text, p_extra jsonb)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'sticker', null, 'music', null, 'corner', null, 'mirror', false,
      'consent', false, 'pieces', '[{"name":"clip","type":"video/mp4","bytes":900000}]'::jsonb, 'bytes', 1000000,
      'seal', repeat('ab', 32)) || coalesce(p_extra, '{}'::jsonb)
  $f$;
  -- The upload function's facts for a photo story, with p_extra on top.
  create function pg_temp.photo(p_game text, p_extra jsonb)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'sticker', null, 'music', null, 'corner', null, 'mirror', false,
      'consent', false, 'source', 'photo', 'sound', false, 'pieces', '[{"name":"photo","type":"image/jpeg","bytes":800000}]'::jsonb,
      'bytes', 810000, 'seal', repeat('ab', 32)) || coalesce(p_extra, '{}'::jsonb)
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_upload jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_teaser(%L, %L::jsonb)', p_secret, p_upload)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_teaser(%L, %L::uuid, %L::boolean)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.refuse_caption(p_admin text, p_user uuid, p_secret text, p_id uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.refuse_teaser_caption(%L, %L::uuid)', p_secret, p_id)) $f$;
  create function pg_temp.status(p_admin text, p_user uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, 'select public.my_teaser_status()') $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_teaser(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  -- Claims in turn until the job p_id comes (real jobs may wait ahead of it: all rolled back with the block).
  create function pg_temp.claim_one(p_admin text, p_secret text, p_id uuid)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_tries integer := 0;
  begin
    loop
      v_tries := v_tries + 1;
      v_out := pg_temp.claim(p_admin, p_secret);
      exit when v_out ? 'code' or v_out ? 'none' or v_out ->> 'id' = p_id::text or v_tries >= 500;
    end loop;
    return v_out;
  end $f$;
  -- The job's finish with its six arguments (p_detail last), and with the five the job sent before stories.
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reason text, p_media jsonb, p_detail jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_teaser(%L, %L::uuid, %L, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reason, p_media, p_detail)) $f$;
  create function pg_temp.finish5(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reason text, p_media jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_teaser(%L, %L::uuid, %L, %L, %L::jsonb)', p_secret, p_id, p_verdict, p_reason, p_media)) $f$;
  -- A video story's made files, and a photo story's one picture.
  create function pg_temp.media(p_user uuid, p_id uuid, p_hash text)
  returns jsonb language sql as $f$
    select jsonb_build_object('video', 'teasers/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.mp4',
      'poster', 'teasers/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.webp',
      'videoBytes', 1500000, 'posterBytes', 40000, 'durationMs', 15000)
  $f$;
  create function pg_temp.picture(p_user uuid, p_id uuid, p_hash text, p_bytes integer)
  returns jsonb language sql as $f$
    select jsonb_build_object('poster', 'teasers/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.webp', 'posterBytes', p_bytes)
  $f$;
  -- A video story already live (as finish_teaser leaves it), passed at p_at.
  create function pg_temp.live(p_id uuid, p_user uuid, p_game text, p_source text, p_caption text, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.teasers (id, user_id, game, sticker, music, video, poster, has_face, status, created_at, live_at, ends_at,
      video_bytes, poster_bytes, duration_ms, source, clip_sound, caption)
    values (p_id, p_user, p_game, null, null, 'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', false, 'live', p_at - interval '5 minutes', p_at, p_at + interval '24 hours',
      900000, 40000, 12000, p_source, p_source = 'run', p_caption)
    returning id
  $f$;
  -- The circles' read as one caller (null: no session); one creator of it; one story of a list, by id.
  create function pg_temp.home(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language sql as $f$
    select case when p_user is null then pg_temp.anon(p_admin, 'select public.home_teasers()') else pg_temp.call(p_admin, p_user, p_anonymous, 'select public.home_teasers()') end
  $f$;
  create function pg_temp.creator(p_home jsonb, p_handle text)
  returns jsonb language sql as $f$
    select e.v from jsonb_array_elements(p_home -> 'creators') as e(v) where e.v #>> '{person,handle}' = p_handle limit 1
  $f$;
  create function pg_temp.story(p_list jsonb, p_id uuid)
  returns jsonb language sql as $f$
    select e.v from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) as e(v) where e.v ->> 'id' = p_id::text limit 1
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  -- Every suggestion is listed (rolled back with the block).
  update private.rank_config c set value = 1000 where c.name = 'teaser_suggest_max';

  -- The accounts (no photo anywhere: profiles_adult_face forbids one on a profile under 16).
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (u_ana, false), (u_ben, false), (u_tia, false), (u_hal, false), (u_nia, false), (u_gus, true), (u_zed, false),
    (u_cam, false), (u_dan, false)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ana, 'guestStAna', 'account', 'adult', null, 'sqlst_ana', 'star-pink', 'visible', null, null, false),
    (u_ben, 'guestStBen', 'account', 'adult', null, 'sqlst_ben', 'wave-pink', 'visible', null, null, false),
    (u_tia, 'guestStTia', 'account', 'teen', null, 'sqlst_tia', 'note-ink', 'visible', null, null, false),
    (u_hal, 'guestStHal', 'account', 'adult', null, 'sqlst_hal', 'bolt-lime', 'review', null, null, false),
    (u_nia, 'guestStNia', 'account', 'adult', null, null, null, 'visible', null, null, false),
    (u_gus, 'guestStGus', 'anon', 'adult', null, null, null, 'visible', null, null, false),
    (u_zed, 'guestStZed', 'account', 'adult', null, 'sqlst_zed', 'moon-paper', 'visible', null, null, false),
    (u_cam, 'guestStCam', 'account', 'adult', null, 'sqlst_cam', 'leaf-lime', 'visible', null, null, false),
    (u_dan, 'guestStDan', 'account', 'adult', null, 'sqlst_dan', 'star-pink', 'visible', null, null, false);

  -- The games, a month old, published by Ana (sqlst-off then moved to review).
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, 'sqlst_ana', 'sqlst_ana', false, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', u_ana,
    now() - interval '30 days', now() - interval '30 days'
  from (values ('sqlst-ana', 'Story Ana'), ('sqlst-off', 'Story Off'), ('sqlst-gone', 'Story Gone')) as v(id, title);
  update public.games x set status = 'review' where x.id = 'sqlst-off';
  -- Zed follows Ben and Tia (a month ago: no follow of the test is a "new follower" of the Rising list).
  insert into public.follows (user_id, creator, created_at)
  values (u_zed, 'sqlst_ben', now() - interval '30 days'), (u_zed, 'sqlst_tia', now() - interval '30 days');

  -- 1. Who may post: every signed-in account of 13 and over with a handle that is not held, with or without a game. Never
  --    a caller without a session, a wrong secret, an account without a handle, a guest or a held account.
  v_result := pg_temp.anon(v_admin, format('select public.open_teaser(%L, %L::jsonb)', v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb)));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: anon opened a story: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ben, 'not-the-secret', pg_temp.upload(null, '{"source":"import"}'::jsonb));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: a wrong secret opened a story: %', v_result;
  end if;
  for v_case in select * from (values (u_nia, false, 'an account without a handle'), (u_gus, true, 'a guest'), (u_hal, false, 'a held account')) as q(who, anonymous, what) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anonymous, format('select public.open_teaser(%L, %L::jsonb)', v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb)));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: % opened a story: %', v_case.what, v_result;
    end if;
  end loop;
  for v_case in select * from (values (u_ben, 'Ben', true, true), (u_tia, 'Tia', true, false), (u_ana, 'Ana', true, true), (u_hal, 'Hal', false, true),
    (u_nia, 'Nia', false, true)) as q(who, what, can, adult) loop
    v_result := pg_temp.status(v_admin, v_case.who);
    if (v_result ->> 'can')::boolean is distinct from v_case.can or (v_result ->> 'adult')::boolean is distinct from v_case.adult
      or (v_result ->> 'limit')::integer is distinct from 5 or (v_result ->> 'opens_limit')::integer is distinct from 15
      or (v_result ->> 'today')::integer is distinct from 0 or (v_result ->> 'opens')::integer is distinct from 0
      or jsonb_typeof(v_result -> 'games') is distinct from 'array' or jsonb_typeof(v_result -> 'recent') is distinct from 'array' then
      raise exception 'FAIL 1: the status of % (wanted can %, adult %): %', v_case.what, v_case.can, v_case.adult, v_result;
    end if;
  end loop;
  v_result := pg_temp.status(v_admin, u_ben);
  if jsonb_array_length(v_result -> 'games') <> 0 then
    raise exception 'FAIL 1: Ben has games in the shortlist: %', v_result -> 'games';
  end if;
  v_result := pg_temp.status(v_admin, u_ana);
  if (select array_agg(e.v ->> 'id' order by e.v ->> 'id') from jsonb_array_elements(v_result -> 'games') as e(v)) is distinct from array['sqlst-ana', 'sqlst-gone'] then
    raise exception 'FAIL 1: Ana''s shortlist: %', v_result -> 'games';
  end if;
  if exists (select 1 from public.teasers t where t.user_id in (u_ben, u_nia, u_gus, u_hal)) then
    raise exception 'FAIL 1: a refused upload left a row';
  end if;
  passed := passed || 'every account of 13 and over with a handle that is not held may post, with or without a game; never anon, a wrong secret, no handle, a guest or a held account; the status says limit 5 and opens_limit 15'::text;

  -- 2. The game is optional for a video from the phone; a tagged game is any published, visible game; a run is always of a
  --    game (anybody's); "Beat my score" needs a game.
  v_result := pg_temp.open(v_admin, u_ben, v_secret, pg_temp.upload(null, '{"source":"import","sound":true}'::jsonb));
  v_video := (v_result ->> 'id')::uuid;
  if v_video is null or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 2: Ben could not open a video without a game: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ben, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb) - 'game');
  v_id := (v_result ->> 'id')::uuid;
  if v_id is null then
    raise exception 'FAIL 2: Ben could not open a video with no game key at all: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_ben, v_secret, v_id, false);
  if v_result ->> 'status' is distinct from 'gone' then
    raise exception 'FAIL 2: the dropped upload answered %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ben, v_secret, pg_temp.upload('sqlst-ana', null));
  v_run := (v_result ->> 'id')::uuid;
  if v_run is null then
    raise exception 'FAIL 2: Ben could not open a run of Ana''s game: %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_video and t.game is null and t.source = 'import' and t.clip_sound and t.caption is null)
    or not exists (select 1 from public.teasers t where t.id = v_run and t.game = 'sqlst-ana' and t.source = 'run' and t.clip_sound) then
    raise exception 'FAIL 2: the rows read %', (select jsonb_agg(to_jsonb(t)) from public.teasers t where t.id in (v_video, v_run));
  end if;
  for v_case in select * from (values
      (pg_temp.upload(null, null), '22023', 'a run without a game'),
      (pg_temp.upload(null, '{"source":"run"}'::jsonb), '22023', 'a run without a game, said'),
      (pg_temp.upload(null, '{"source":"import","sticker":"beat-my-score"}'::jsonb), '22023', 'Beat my score without a game'),
      (pg_temp.upload(null, '{"source":"import","game":7}'::jsonb), '22023', 'a game that is not text'),
      (pg_temp.upload('sqlst-off', '{"source":"import"}'::jsonb), 'P0002', 'a game in review'),
      (pg_temp.upload('sqlst-none', null), 'P0002', 'a game that is not there')) as q(upload, code, what) loop
    v_result := pg_temp.open(v_admin, u_ben, v_secret, v_case.upload);
    if v_result ->> 'code' is distinct from v_case.code then
      raise exception 'FAIL 2: % was not refused with %: %', v_case.what, v_case.code, v_result;
    end if;
  end loop;
  if (select count(*) from public.teasers t where t.user_id = u_ben) <> 2 or (select count(*) from private.teaser_opens o where o.user_id = u_ben) <> 2 then
    raise exception 'FAIL 2: Ben has % stories and % opens (wanted 2 and 2)', (select count(*) from public.teasers t where t.user_id = u_ben),
      (select count(*) from private.teaser_opens o where o.user_id = u_ben);
  end if;
  passed := passed || 'a video without a game, a run of another creator''s game; refused: a run without a game, Beat my score without a game, a game that is not published'::text;

  -- 3. The two new stickers, and the table's check.
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload(null, '{"source":"import","sticker":"devlog"}'::jsonb));
  v_devlog := (v_result ->> 'id')::uuid;
  if v_devlog is null then
    raise exception 'FAIL 3: the devlog sticker was refused: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqlst-ana', '{"sticker":"behind-the-scenes"}'::jsonb));
  v_bts := (v_result ->> 'id')::uuid;
  if v_bts is null then
    raise exception 'FAIL 3: the behind-the-scenes sticker was refused: %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_devlog and t.sticker = 'devlog' and t.game is null)
    or not exists (select 1 from public.teasers t where t.id = v_bts and t.sticker = 'behind-the-scenes' and t.game = 'sqlst-ana') then
    raise exception 'FAIL 3: the stickers were not stored';
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload(null, '{"source":"import","sticker":"party"}'::jsonb));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 3: a sticker not ours was not refused: %', v_result;
  end if;
  begin
    update public.teasers t set sticker = 'party' where t.id = v_devlog;
    raise exception 'FAIL 3: a sticker not in the list was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_sticker_known' then
      raise exception 'FAIL 3: a sticker not in the list was refused by % (wanted teasers_sticker_known)', v_text;
    end if;
  end;
  passed := passed || 'the devlog and behind-the-scenes stickers; a sticker not ours refused, by the table too'::text;

  -- 4. The caption: 1 to 80 characters, 16 and over only; a caption the word check refuses takes the story away, and its
  --    upload no longer counts toward the 5 (it stays in the 15).
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqlst-ana', '{"source":"import","caption":"Level 3 is done"}'::jsonb));
  v_cap := (v_result ->> 'id')::uuid;
  if v_cap is null or not exists (select 1 from public.teasers t where t.id = v_cap and t.caption = 'Level 3 is done') then
    raise exception 'FAIL 4: a caption was not stored: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload(null, jsonb_build_object('source', 'import', 'caption', repeat('é', 80))));
  v_id := (v_result ->> 'id')::uuid;
  if v_id is null then
    raise exception 'FAIL 4: a caption of 80 characters was refused: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_id, false);
  for v_case in select * from (values
      (jsonb_build_object('source', 'import', 'caption', repeat('a', 81)), 'a caption of 81 characters'),
      ('{"source":"import","caption":5}'::jsonb, 'a caption that is not text'),
      ('{"source":"import","caption":""}'::jsonb, 'an empty caption'),
      ('{"source":"import","caption":" hi"}'::jsonb, 'a caption not trimmed')) as q(extra, what) loop
    v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload(null, v_case.extra));
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 4: % was not refused as a broken upload: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload(null, '{"source":"import","sound":false,"caption":"hi"}'::jsonb));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL 4: a caption under 16 was not refused for age: %', v_result;
  end if;
  if exists (select 1 from public.teasers t where t.user_id = u_tia) or exists (select 1 from private.teaser_opens o where o.user_id = u_tia) then
    raise exception 'FAIL 4: the refused caption left a story or an open';
  end if;
  begin
    update public.teasers t set caption = repeat('a', 81) where t.id = v_cap;
    raise exception 'FAIL 4: a caption of 81 characters was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_caption_shape' then
      raise exception 'FAIL 4: a long caption was refused by % (wanted teasers_caption_shape)', v_text;
    end if;
  end;
  v_result := pg_temp.anon(v_admin, format('select public.refuse_teaser_caption(%L, %L::uuid)', v_secret, v_cap));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 4: anon refused a caption: %', v_result;
  end if;
  v_result := pg_temp.refuse_caption(v_admin, u_ana, 'not-the-secret', v_cap);
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 4: a caption was refused without the service''s secret: %', v_result;
  end if;
  v_result := pg_temp.refuse_caption(v_admin, u_ben, v_secret, v_cap);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 4: Ben refused the caption of Ana''s story: %', v_result;
  end if;
  v_result := pg_temp.refuse_caption(v_admin, u_ana, v_secret, v_devlog);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 4: a story without a caption was dropped: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload(null, '{"source":"import","caption":"not fine"}'::jsonb));
  v_id := (v_result ->> 'id')::uuid;
  v_result := pg_temp.refuse_caption(v_admin, u_ana, v_secret, v_id);
  if v_id is null or v_result ->> 'status' is distinct from 'gone' or v_result ->> 'id' is distinct from v_id::text then
    raise exception 'FAIL 4: refuse_teaser_caption answered %', v_result;
  end if;
  if exists (select 1 from public.teasers t where t.id = v_id) or exists (select 1 from private.teaser_jobs j where j.id = v_id)
    or not exists (select 1 from private.teaser_opens o where o.teaser = v_id and not o.counted)
    or not exists (select 1 from public.teasers t where t.id = v_cap and t.status = 'uploading') then
    raise exception 'FAIL 4: the story of a refused caption was kept, or its open went, or another story went';
  end if;
  v_result := pg_temp.status(v_admin, u_ana);
  if (v_result ->> 'today')::integer is distinct from 3 or (v_result ->> 'opens')::integer is distinct from 4 then
    raise exception 'FAIL 4: Ana''s day reads today % and opens % (wanted 3 and 4)', v_result ->> 'today', v_result ->> 'opens';
  end if;
  passed := passed || 'a caption of 1 to 80 characters from 16, refused under 16 (age) and by the table when long; a caption the word check refuses takes the story away, counted in the 15 and not in the 5'::text;

  -- 5. A photo story: one piece named photo, no sound, no track, no face; the job finishes it with its one picture (at
  --    most 300 KB) at the poster's key; the table's checks.
  v_result := pg_temp.open(v_admin, u_ben, v_secret, pg_temp.photo(null, null));
  v_photo := (v_result ->> 'id')::uuid;
  if v_photo is null or v_result ->> 'status' is distinct from 'uploading' or jsonb_array_length(v_result -> 'pieces') <> 1
    or v_result #>> '{pieces,0,key}' is distinct from 'reviews/' || u_ben::text || '/teasers/' || v_photo::text || '/photo.sealed'
    or v_result #>> '{pieces,0,type}' is distinct from 'image/jpeg' then
    raise exception 'FAIL 5: open_teaser answered % for a photo', v_result;
  end if;
  -- Under 16: a photo, about a game, with a sticker; no sound said (none: a photo has none).
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.photo('sqlst-ana', '{"sticker":"new-game"}'::jsonb) - 'sound');
  v_tphoto := (v_result ->> 'id')::uuid;
  if v_tphoto is null then
    raise exception 'FAIL 5: a photo under 16 was refused: %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_photo and t.source = 'photo' and not t.clip_sound and t.game is null and t.music is null and not t.has_face)
    or not exists (select 1 from public.teasers t where t.id = v_tphoto and t.source = 'photo' and not t.clip_sound and t.game = 'sqlst-ana' and t.sticker = 'new-game')
    or not exists (select 1 from private.teaser_jobs j where j.id = v_photo and j.pieces @> '[{"name":"photo","type":"image/jpeg","bytes":800000}]'::jsonb and j.corner is null and j.consent_at is null) then
    raise exception 'FAIL 5: the photo rows read % / %', (select to_jsonb(t) from public.teasers t where t.id = v_photo), (select to_jsonb(t) from public.teasers t where t.id = v_tphoto);
  end if;
  for v_case in select * from (values
      (pg_temp.photo(null, '{"music":"chill"}'::jsonb), 'a photo with a track'),
      (pg_temp.photo(null, '{"sound":true}'::jsonb), 'a photo with a sound'),
      (pg_temp.photo(null, '{"pieces":[{"name":"clip","type":"video/mp4","bytes":900000}]}'::jsonb), 'a photo story with a clip'),
      (pg_temp.photo(null, '{"pieces":[{"name":"photo","type":"image/png","bytes":1000},{"name":"face","type":"video/mp4","bytes":1000}],"consent":true,"corner":"top-left"}'::jsonb), 'a photo with a face'),
      (pg_temp.photo(null, '{"pieces":[{"name":"photo","type":"image/webp","bytes":1572865}]}'::jsonb), 'a photo over 1.5 MB'),
      (pg_temp.photo(null, '{"pieces":[{"name":"photo","type":"image/gif","bytes":1000}]}'::jsonb), 'a GIF'),
      (pg_temp.upload(null, '{"source":"import","pieces":[{"name":"photo","type":"image/jpeg","bytes":1000}]}'::jsonb), 'a video story with a photo piece'),
      (pg_temp.upload('sqlst-ana', '{"pieces":[{"name":"clip","type":"video/mp4","bytes":900000},{"name":"photo","type":"image/jpeg","bytes":1000}]}'::jsonb), 'a run with a photo beside its clip')) as q(upload, what) loop
    v_result := pg_temp.open(v_admin, u_ben, v_secret, v_case.upload);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 5: % was not refused as a broken upload: %', v_case.what, v_result;
    end if;
  end loop;
  -- The job: the claim says photo and no game; only this story's own picture is taken, at most 300 KB.
  v_result := pg_temp.close(v_admin, u_ben, v_secret, v_photo, true);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 5: the photo was not queued: %', v_result;
  end if;
  v_result := pg_temp.claim_one(v_admin, v_job, v_photo);
  if v_result ->> 'id' is distinct from v_photo::text or v_result ->> 'source' is distinct from 'photo' or v_result ->> 'game' is not null
    or v_result ->> 'clip_sound' is distinct from 'false' or v_result #>> '{pieces,0,name}' is distinct from 'photo' or v_result ->> 'band' is distinct from 'adult' then
    raise exception 'FAIL 5: the claim of the photo answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_photo, 'live', null, pg_temp.media(u_ben, v_photo, '0123abcd'), null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: a video''s files were taken for a photo: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_photo, 'live', null, pg_temp.picture(u_ben, v_video, '0123abcd', 200000), null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: another story''s key was taken for a photo: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_photo, 'live', null, pg_temp.picture(u_ben, v_photo, '0123abcd', 307201), null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: a picture over 300 KB was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_photo, 'live', null, pg_temp.picture(u_ben, v_photo, '0123abcd', 300000), null);
  if v_result ->> 'status' is distinct from 'live' or (v_result ->> 'until')::timestamptz is distinct from now() + interval '24 hours' then
    raise exception 'FAIL 5: the photo''s finish answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_photo and t.status = 'live' and t.video is null and t.video_bytes is null and t.duration_ms is null
      and t.poster = 'teasers/' || u_ben::text || '/' || v_photo::text || '.0123abcd.webp' and t.poster_bytes = 300000 and t.live_at = now()
      and t.ends_at = now() + interval '24 hours')
    or not exists (select 1 from private.teaser_jobs j where j.id = v_photo and j.status = 'live' and j.seal is null) or not private.teaser_visible(v_photo) then
    raise exception 'FAIL 5: the live photo: %', (select to_jsonb(t) from public.teasers t where t.id = v_photo);
  end if;
  -- A video story is never finished with a picture alone, nor with a poster over 150 KB; then it goes live (the caption on it).
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_cap, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_cap);
  if v_result ->> 'id' is distinct from v_cap::text or v_result ->> 'source' is distinct from 'import' or v_result ->> 'game' is distinct from 'sqlst-ana' then
    raise exception 'FAIL 5: the claim of the captioned video answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_cap, 'live', null, pg_temp.picture(u_ana, v_cap, '0123abcd', 40000), null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: a video story was finished with a picture alone: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_cap, 'live', null, pg_temp.media(u_ana, v_cap, '0123abcd') || jsonb_build_object('posterBytes', 200000), null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: a video''s poster over 150 KB was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_cap, 'live', null, pg_temp.media(u_ana, v_cap, '0123abcd'), null);
  if v_result ->> 'status' is distinct from 'live' then
    raise exception 'FAIL 5: the captioned video''s finish answered %', v_result;
  end if;
  begin
    update public.teasers t set music = 'chill' where t.id = v_photo;
    raise exception 'FAIL 5: a photo with a track was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_photo_is_a_picture' then
      raise exception 'FAIL 5: a photo with a track was refused by % (wanted teasers_photo_is_a_picture)', v_text;
    end if;
  end;
  begin
    update public.teasers t set poster_bytes = 200000 where t.id = v_cap;
    raise exception 'FAIL 5: a video''s poster over 150 KB was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_poster_bytes_fit' then
      raise exception 'FAIL 5: a big poster was refused by % (wanted teasers_poster_bytes_fit)', v_text;
    end if;
  end;
  begin
    update public.teasers t set video = null where t.id = v_cap;
    raise exception 'FAIL 5: a live video story without its video was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_live_has_media' then
      raise exception 'FAIL 5: a live video without its video was refused by % (wanted teasers_live_has_media)', v_text;
    end if;
  end;
  passed := passed || 'a photo story: one photo piece, no sound, track or face; under 16 too; the job''s claim says photo and no game; live with its one picture of at most 300 KB; a video story never with a picture alone; the table''s checks'::text;

  -- 6. The reads. The video without a game goes live as the job of before stories finishes it (five arguments). A
  --    follower reads both of Ben's stories with the new fields, every earlier field kept; the caption only from an
  --    author of 16 and over; the status says what each story is.
  v_result := pg_temp.close(v_admin, u_ben, v_secret, v_video, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_video);
  if v_result ->> 'id' is distinct from v_video::text or v_result ->> 'game' is not null or v_result ->> 'source' is distinct from 'import' then
    raise exception 'FAIL 6: the claim of the video without a game answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish5(v_admin, v_job, v_video, 'live', null, pg_temp.media(u_ben, v_video, '0123abcd'));
  if v_result ->> 'status' is distinct from 'live' or not private.teaser_visible(v_video) then
    raise exception 'FAIL 6: the video without a game did not go live with five arguments: %', v_result;
  end if;
  -- A row under 16 with a caption (written past the door, which refuses it): the caption is never read out.
  perform pg_temp.live(v_t_teen, u_tia, null, 'import', 'past the door', now() - interval '1 hour');
  v_home := pg_temp.home(v_admin, u_zed, false);
  if v_home ? 'code' then
    raise exception 'FAIL 6: Zed could not read the circles: %', v_home;
  end if;
  v_one := pg_temp.creator(v_home, 'sqlst_ben');
  if v_one is null or v_one ->> 'followed' is distinct from 'true' or v_one ->> 'suggested' is distinct from 'false' or jsonb_array_length(v_one -> 'teasers') <> 2 then
    raise exception 'FAIL 6: Ben (no game, followed by Zed) in Zed''s circles: %', v_one;
  end if;
  v_row := pg_temp.story(v_one -> 'teasers', v_photo);
  if v_row is null or not (v_row ?& array['id', 'game', 'title', 'sticker', 'best', 'video', 'poster', 'face', 'at', 'until', 'mine', 'kind', 'source', 'caption', 'picture'])
    or v_row ->> 'kind' is distinct from 'photo' or v_row ->> 'source' is distinct from 'photo'
    or v_row ->> 'picture' is distinct from 'teasers/' || u_ben::text || '/' || v_photo::text || '.0123abcd.webp'
    or v_row ->> 'poster' is distinct from v_row ->> 'picture' or jsonb_typeof(v_row -> 'video') is distinct from 'null'
    or jsonb_typeof(v_row -> 'game') is distinct from 'null' or jsonb_typeof(v_row -> 'title') is distinct from 'null'
    or jsonb_typeof(v_row -> 'caption') is distinct from 'null' or jsonb_typeof(v_row -> 'best') is distinct from 'null'
    or v_row ->> 'face' is distinct from 'false' or v_row ->> 'mine' is distinct from 'false'
    or (v_row ->> 'until')::timestamptz is distinct from now() + interval '24 hours' then
    raise exception 'FAIL 6: Ben''s photo reads %', v_row;
  end if;
  v_row := pg_temp.story(v_one -> 'teasers', v_video);
  if v_row is null or v_row ->> 'kind' is distinct from 'video' or v_row ->> 'source' is distinct from 'import'
    or jsonb_typeof(v_row -> 'picture') is distinct from 'null' or jsonb_typeof(v_row -> 'game') is distinct from 'null'
    or v_row ->> 'video' is distinct from 'teasers/' || u_ben::text || '/' || v_video::text || '.0123abcd.mp4' then
    raise exception 'FAIL 6: Ben''s video without a game reads %', v_row;
  end if;
  v_one := pg_temp.creator(v_home, 'sqlst_tia');
  v_row := pg_temp.story(v_one -> 'teasers', v_t_teen);
  if v_row is null or jsonb_typeof(v_row -> 'caption') is distinct from 'null' or v_home::text like '%past the door%' then
    raise exception 'FAIL 6: a caption under 16 is read out: %', v_one;
  end if;
  v_home := pg_temp.home(v_admin, u_ana, false);
  v_row := pg_temp.story(v_home -> 'mine', v_cap);
  if v_row is null or v_row ->> 'caption' is distinct from 'Level 3 is done' or v_row ->> 'kind' is distinct from 'video' or v_row ->> 'game' is distinct from 'sqlst-ana'
    or v_row ->> 'title' is distinct from 'Story Ana' or v_row ->> 'mine' is distinct from 'true' or jsonb_typeof(v_row -> 'picture') is distinct from 'null' then
    raise exception 'FAIL 6: Ana''s captioned video reads % in their own circle', v_row;
  end if;
  v_home := pg_temp.home(v_admin, u_ben, false);
  if pg_temp.story(v_home -> 'mine', v_photo) is null or pg_temp.story(v_home -> 'mine', v_video) is null
    or pg_temp.story(v_home -> 'mine', v_photo) ->> 'mine' is distinct from 'true' then
    raise exception 'FAIL 6: Ben''s own circle: %', v_home -> 'mine';
  end if;
  v_result := pg_temp.status(v_admin, u_ben);
  v_row := pg_temp.story(v_result -> 'recent', v_photo);
  if v_row is null or v_row ->> 'kind' is distinct from 'photo' or v_row ->> 'status' is distinct from 'live' or jsonb_typeof(v_row -> 'game') is distinct from 'null'
    or jsonb_typeof(v_row -> 'title') is distinct from 'null' or not (v_row ?& array['id', 'game', 'title', 'status', 'reason', 'at', 'kind', 'caption', 'rule', 'at_ms', 'score']) then
    raise exception 'FAIL 6: Ben''s photo in the status reads %', v_row;
  end if;
  v_row := pg_temp.story(v_result -> 'recent', v_run);
  if v_row is not null then
    raise exception 'FAIL 6: an upload still open is in the status: %', v_row;
  end if;
  v_result := pg_temp.status(v_admin, u_ana);
  v_row := pg_temp.story(v_result -> 'recent', v_cap);
  if v_row is null or v_row ->> 'caption' is distinct from 'Level 3 is done' or v_row ->> 'kind' is distinct from 'video' or v_row ->> 'title' is distinct from 'Story Ana'
    or jsonb_typeof(v_row -> 'rule') is distinct from 'null' then
    raise exception 'FAIL 6: Ana''s captioned video in the status reads %', v_row;
  end if;
  passed := passed || 'the reads: kind, source, caption and picture beside every earlier field; game and title null without a game; a photo has no video; a caption only from an author of 16 and over; the job''s five arguments still finish a story'::text;

  -- 7. Who sees them: an account without a game reaches its followers and is never suggested to a new player; a creator
  --    with a published game is.
  v_home := pg_temp.home(v_admin, u_zed, false);
  v_one := pg_temp.creator(v_home, 'sqlst_ana');
  if v_one is null or v_one ->> 'suggested' is distinct from 'true' or v_one ->> 'followed' is distinct from 'false'
    or pg_temp.story(v_one -> 'teasers', v_cap) ->> 'caption' is distinct from 'Level 3 is done' then
    raise exception 'FAIL 7: Ana (a creator with a game) is not suggested to Zed (following 2): %', v_one;
  end if;
  for v_case in select * from (values ('no session', null::uuid, false), ('a guest', u_gus, true), ('Cam, following nobody', u_cam, false)) as q(who, id, anonymous) loop
    v_anon := pg_temp.home(v_admin, v_case.id, v_case.anonymous);
    if v_anon ? 'code' then
      raise exception 'FAIL 7: % could not read the circles: %', v_case.who, v_anon;
    end if;
    if pg_temp.creator(v_anon, 'sqlst_ana') ->> 'suggested' is distinct from 'true' then
      raise exception 'FAIL 7: Ana is not suggested to %', v_case.who;
    end if;
    if pg_temp.creator(v_anon, 'sqlst_ben') is not null or pg_temp.creator(v_anon, 'sqlst_tia') is not null
      or v_anon::text like '%' || v_photo::text || '%' or v_anon::text like '%' || v_video::text || '%' then
      raise exception 'FAIL 7: % sees the stories of an account without a game that it does not follow', v_case.who;
    end if;
  end loop;
  passed := passed || 'an account without a game reaches its followers only; a creator with a published game is suggested to new players'::text;

  -- 8. Why a story was refused, and what counts. Cam: a refused story with its rule, where and the number; one ended in an
  --    error; a detail that reads in part; a rule that does not read; none of them counts toward the 5, all toward the 15.
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_c1 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_cam, v_secret, v_c1, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_c1);
  if v_result ->> 'id' is distinct from v_c1::text then
    raise exception 'FAIL 8: the claim of Cam''s first story answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_c1, 'refused', 'picture', null, '{"rule":"violence","at_ms":4200,"score":0.62}'::jsonb);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'picture' then
    raise exception 'FAIL 8: finish refused with a detail answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_c1 and t.status = 'refused' and t.refusal_rule = 'violence' and t.refusal_at_ms = 4200 and t.refusal_score = 0.62)
    or not exists (select 1 from private.teaser_opens o where o.teaser = v_c1 and not o.counted) then
    raise exception 'FAIL 8: the refused story: % (counted %)', (select to_jsonb(t) from public.teasers t where t.id = v_c1), (select o.counted from private.teaser_opens o where o.teaser = v_c1);
  end if;
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_c2 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_cam, v_secret, v_c2, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_c2);
  v_result := pg_temp.finish(v_admin, v_job, v_c2, 'error', null, null, '{"rule":"violence","at_ms":1,"score":0.9}'::jsonb);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'check' then
    raise exception 'FAIL 8: finish error answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_c2 and t.status = 'error' and t.refusal_rule is null and t.refusal_at_ms is null and t.refusal_score is null)
    or not exists (select 1 from private.teaser_opens o where o.teaser = v_c2 and not o.counted) then
    raise exception 'FAIL 8: the story ended in an error: %', (select to_jsonb(t) from public.teasers t where t.id = v_c2);
  end if;
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_c3 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_cam, v_secret, v_c3, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_c3);
  v_result := pg_temp.finish(v_admin, v_job, v_c3, 'refused', 'words', null, '{"rule":"word, email","at_ms":"soon","score":2}'::jsonb);
  if v_result ->> 'status' is distinct from 'refused'
    or not exists (select 1 from public.teasers t where t.id = v_c3 and t.reason = 'words' and t.refusal_rule = 'word, email' and t.refusal_at_ms is null and t.refusal_score is null) then
    raise exception 'FAIL 8: a detail that reads in part: % / %', v_result, (select to_jsonb(t) from public.teasers t where t.id = v_c3);
  end if;
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_c4 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_cam, v_secret, v_c4, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_c4);
  v_result := pg_temp.finish(v_admin, v_job, v_c4, 'refused', 'picture', null, '{"rule":"NOT A RULE!","at_ms":10,"score":0.5}'::jsonb);
  if v_result ->> 'status' is distinct from 'refused'
    or not exists (select 1 from public.teasers t where t.id = v_c4 and t.reason = 'picture' and t.refusal_rule is null and t.refusal_at_ms is null and t.refusal_score is null) then
    raise exception 'FAIL 8: a rule that does not read: % / %', v_result, (select to_jsonb(t) from public.teasers t where t.id = v_c4);
  end if;
  v_result := pg_temp.status(v_admin, u_cam);
  v_row := pg_temp.story(v_result -> 'recent', v_c1);
  if (v_result ->> 'today')::integer is distinct from 0 or (v_result ->> 'opens')::integer is distinct from 4
    or v_row ->> 'status' is distinct from 'refused' or v_row ->> 'reason' is distinct from 'picture' or v_row ->> 'rule' is distinct from 'violence'
    or (v_row ->> 'at_ms')::integer is distinct from 4200 or (v_row ->> 'score')::numeric is distinct from 0.62
    or pg_temp.story(v_result -> 'recent', v_c3) ->> 'rule' is distinct from 'word, email'
    or jsonb_typeof(pg_temp.story(v_result -> 'recent', v_c3) -> 'at_ms') is distinct from 'null'
    or jsonb_typeof(pg_temp.story(v_result -> 'recent', v_c2) -> 'rule') is distinct from 'null' then
    raise exception 'FAIL 8: Cam''s status: %', v_result;
  end if;
  passed := passed || 'a refusal keeps its rule, where in the video and the number, and the status says them; a detail that does not read is left out; a refused story or one ended in an error does not count toward the 5'::text;

  -- 9. The 15 uploads a day, whatever became of them. Cam: 4 so far; a deleted one (it counts toward the 5); then 10 whose
  --    caption is refused; the 16th is refused with hint "tries", though only 1 counts toward the 5.
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_id := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_cam, v_secret, v_id, true);
  v_result := pg_temp.call(v_admin, u_cam, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_id));
  if v_id is null or v_result ->> 'id' is distinct from v_id::text then
    raise exception 'FAIL 9: Cam could not delete a story: %', v_result;
  end if;
  for i in 1..10 loop
    v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import","caption":"no"}'::jsonb));
    v_id := (v_result ->> 'id')::uuid;
    v_result := pg_temp.refuse_caption(v_admin, u_cam, v_secret, v_id);
    if v_id is null or v_result ->> 'status' is distinct from 'gone' then
      raise exception 'FAIL 9: try % of Cam: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.status(v_admin, u_cam);
  if (v_result ->> 'today')::integer is distinct from 1 or (v_result ->> 'opens')::integer is distinct from 15 or v_result ->> 'can' is distinct from 'true' then
    raise exception 'FAIL 9: Cam''s day reads today % and opens % (wanted 1 and 15)', v_result ->> 'today', v_result ->> 'opens';
  end if;
  v_result := pg_temp.open(v_admin, u_cam, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'teasers_daily_opens' or v_result ->> 'hint' is distinct from 'tries' then
    raise exception 'FAIL 9: the 16th upload of the day was not refused as tries: %', v_result;
  end if;
  passed := passed || 'at most 15 uploads a day whatever became of them (23514 teasers_daily_opens, hint tries); a deleted story still counts'::text;

  -- 10. The 5 a day that count. Dan: 5 opened; the 6th is refused (teasers_daily_limit, not "tries"); once one of the 5 is
  --     refused by the job, the next is taken again.
  v_result := pg_temp.open(v_admin, u_dan, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  v_d1 := (v_result ->> 'id')::uuid;
  for i in 2..5 loop
    v_result := pg_temp.open(v_admin, u_dan, v_secret, pg_temp.photo(null, null));
    if v_result ? 'code' then
      raise exception 'FAIL 10: story % of Dan''s day was refused: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, u_dan, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'teasers_daily_limit' or v_result ->> 'hint' is not distinct from 'tries' then
    raise exception 'FAIL 10: the 6th story of the day was not refused by the daily limit: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_dan, v_secret, v_d1, true);
  v_result := pg_temp.claim_one(v_admin, v_job, v_d1);
  v_result := pg_temp.finish5(v_admin, v_job, v_d1, 'refused', 'media', null);
  if v_result ->> 'status' is distinct from 'refused' then
    raise exception 'FAIL 10: Dan''s first story was not refused: %', v_result;
  end if;
  v_result := pg_temp.status(v_admin, u_dan);
  if (v_result ->> 'today')::integer is distinct from 4 or (v_result ->> 'opens')::integer is distinct from 5 then
    raise exception 'FAIL 10: Dan''s day reads today % and opens % (wanted 4 and 5)', v_result ->> 'today', v_result ->> 'opens';
  end if;
  v_result := pg_temp.open(v_admin, u_dan, v_secret, pg_temp.upload(null, '{"source":"import"}'::jsonb));
  if v_result ? 'code' or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 10: after a refusal the next story was not taken: %', v_result;
  end if;
  passed := passed || 'at most 5 stories a day that count (23514 teasers_daily_limit); a refused one gives its place back'::text;

  -- 11. Moments: a refusal keeps its rule, where and the number too; the job's five arguments still work.
  insert into public.moments (id, user_id, game, kind, score, caption, status)
  values (v_m1, u_ana, 'sqlst-ana', 'best', 1234, 'A best of 1234', 'making'), (v_m2, u_ana, 'sqlst-ana', 'best', 1235, 'A best of 1235', 'making');
  insert into private.moment_jobs (id, user_id, status, pieces, upload_bytes, seal, claimed_at)
  values (v_m1, u_ana, 'making', '[{"name":"clip","type":"video/webm","bytes":900000}]'::jsonb, 1000000, repeat('ab', 32), now()),
    (v_m2, u_ana, 'making', '[{"name":"clip","type":"video/webm","bytes":900000}]'::jsonb, 1000000, repeat('ab', 32), now());
  v_result := pg_temp.anon(v_admin, format('select public.finish_moment(%L, %L::uuid, %L, %L, %L::jsonb, %L::jsonb)', v_job, v_m1, 'refused', 'picture', null,
    '{"rule":"sexual","at_ms":2500,"score":0.71}'::jsonb));
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'picture' then
    raise exception 'FAIL 11: finish_moment with a detail answered %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select public.finish_moment(%L, %L::uuid, %L, %L, %L::jsonb)', v_job, v_m2, 'refused', 'words', null));
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'words' then
    raise exception 'FAIL 11: finish_moment with five arguments answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m1 and m.status = 'refused' and m.refusal_rule = 'sexual' and m.refusal_at_ms = 2500 and m.refusal_score = 0.71)
    or not exists (select 1 from public.moments m where m.id = v_m2 and m.status = 'refused' and m.refusal_rule is null and m.refusal_at_ms is null and m.refusal_score is null) then
    raise exception 'FAIL 11: the refused moments: % / %', (select to_jsonb(m) from public.moments m where m.id = v_m1), (select to_jsonb(m) from public.moments m where m.id = v_m2);
  end if;
  v_result := pg_temp.call(v_admin, u_ana, false, 'select public.my_moment_status()');
  v_row := pg_temp.story(v_result -> 'recent', v_m1);
  if v_result ? 'code' or v_row ->> 'rule' is distinct from 'sexual' or (v_row ->> 'at_ms')::integer is distinct from 2500 or (v_row ->> 'score')::numeric is distinct from 0.71
    or v_row ->> 'reason' is distinct from 'picture' or v_row ->> 'title' is distinct from 'Story Ana'
    or jsonb_typeof(pg_temp.story(v_result -> 'recent', v_m2) -> 'rule') is distinct from 'null' then
    raise exception 'FAIL 11: Ana''s moments in the status: %', v_result;
  end if;
  begin
    update public.moments m set refusal_at_ms = 5 where m.id = v_m2;
    raise exception 'FAIL 11: a place without a rule was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'moments_refusal_detail' then
      raise exception 'FAIL 11: a place without a rule was refused by % (wanted moments_refusal_detail)', v_text;
    end if;
  end;
  passed := passed || 'a refused moment keeps its rule, where and the number, and my_moment_status says them; the five arguments of before still finish a moment'::text;

  -- 12. A report and the owner's tools, as before: a reported photo is pulled into review at once and is in the queue
  --     with its source; removed, it is shown nowhere. A reported captioned video shows its caption in the queue; restored,
  --     it is shown again.
  v_result := pg_temp.call(v_admin, u_zed, false, format('insert into public.reports (id, teaser, reason) values (%L, %L::uuid, %L) returning to_jsonb(id)', 'sqlstRep1', v_photo, 'scary'));
  if v_result is distinct from to_jsonb('sqlstRep1'::text) then
    raise exception 'FAIL 12: Zed could not report a photo story: %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_photo and t.status = 'review')
    or not exists (select 1 from private.teaser_review_queue q where q.id = v_photo and q.source = 'photo' and q.caption is null and q.video is null
      and q.poster is not null and q.open_reports = 1 and q.handle = 'sqlst_ben' and q.game is null)
    or private.teaser_visible(v_photo) then
    raise exception 'FAIL 12: the report did not pull the photo: %', (select to_jsonb(t) from public.teasers t where t.id = v_photo);
  end if;
  v_result := private.remove_teaser(v_photo, 'sql test: not fine');
  if v_result ->> 'to' is distinct from 'removed' then
    raise exception 'FAIL 12: remove_teaser answered %', v_result;
  end if;
  if private.teaser_visible(v_photo) or not exists (select 1 from public.teasers t where t.id = v_photo and t.removed_at is not null) then
    raise exception 'FAIL 12: the removed photo is still shown';
  end if;
  v_result := pg_temp.call(v_admin, u_zed, false, format('insert into public.reports (id, teaser, reason) values (%L, %L::uuid, %L) returning to_jsonb(id)', 'sqlstRep2', v_cap, 'scary'));
  if v_result is distinct from to_jsonb('sqlstRep2'::text) then
    raise exception 'FAIL 12: Zed could not report a captioned story: %', v_result;
  end if;
  if not exists (select 1 from private.teaser_review_queue q where q.id = v_cap and q.caption = 'Level 3 is done' and q.source = 'import' and q.status = 'review') then
    raise exception 'FAIL 12: the queue does not show the caption: %', (select to_jsonb(q) from private.teaser_review_queue q where q.id = v_cap);
  end if;
  v_result := private.restore_teaser(v_cap);
  if v_result ->> 'reports_dismissed' is distinct from '1' then
    raise exception 'FAIL 12: restore_teaser answered %', v_result;
  end if;
  if not private.teaser_visible(v_cap) or exists (select 1 from private.teaser_review_queue q where q.id = v_cap) then
    raise exception 'FAIL 12: the restored story is not shown again';
  end if;
  passed := passed || 'a report pulls a photo story into review, the queue shows its source and a caption; remove hides it, restore shows it again'::text;

  -- 13. The daily sweep takes a photo story's picture too (it has no video).
  insert into public.teasers (id, user_id, game, poster, status, created_at, live_at, ends_at, poster_bytes, source, clip_sound)
  values (v_t_old, u_ben, null, 'teasers/' || u_ben::text || '/' || v_t_old::text || '.0a1b2c3d.webp', 'live', now() - interval '50 hours 5 minutes',
    now() - interval '50 hours', now() - interval '26 hours', 250000, 'photo', false);
  v_result := pg_temp.anon(v_admin, format('select coalesce(jsonb_agg(to_jsonb(e)), ''[]''::jsonb) from public.expired_teasers(%L, 500) e', v_job));
  if not exists (select 1 from jsonb_array_elements(v_result) as e(v) where e.v ->> 'id' = v_t_old::text and jsonb_typeof(e.v -> 'video') = 'null'
      and e.v ->> 'poster' = 'teasers/' || u_ben::text || '/' || v_t_old::text || '.0a1b2c3d.webp') then
    raise exception 'FAIL 13: the ended photo is not listed for the sweep: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(public.swept_teasers(%L, %L::uuid[]))', v_job, array[v_t_old]));
  if v_result is distinct from to_jsonb(1) then
    raise exception 'FAIL 13: swept_teasers answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_t_old and t.poster is null and t.video is null and t.swept_at is not null and t.status = 'live') then
    raise exception 'FAIL 13: the swept photo: %', (select to_jsonb(t) from public.teasers t where t.id = v_t_old);
  end if;
  passed := passed || 'the daily sweep lists an ended photo story and forgets its picture'::text;

  -- 14. A game that is deleted leaves the stories about it: the game becomes null; a run of it is shown nowhere, a video
  --     that tagged it is shown without a game.
  perform pg_temp.live(v_g_run, u_ben, 'sqlst-gone', 'run', null, now() - interval '1 hour');
  perform pg_temp.live(v_g_vid, u_ben, 'sqlst-gone', 'import', null, now() - interval '1 hour');
  if not private.teaser_visible(v_g_run) or not private.teaser_visible(v_g_vid) or private.teaser_row(v_g_vid, null) ->> 'title' is distinct from 'Story Gone' then
    raise exception 'FAIL 14: the stories about the game are not shown before it is deleted';
  end if;
  delete from public.games g where g.id = 'sqlst-gone';
  if not exists (select 1 from public.teasers t where t.id = v_g_run and t.game is null) or not exists (select 1 from public.teasers t where t.id = v_g_vid and t.game is null) then
    raise exception 'FAIL 14: the stories went with the game, or kept its id';
  end if;
  v_row := private.teaser_row(v_g_vid, null);
  if private.teaser_visible(v_g_run) or private.teaser_row(v_g_run, null) is not null or not private.teaser_visible(v_g_vid)
    or v_row is null or jsonb_typeof(v_row -> 'game') is distinct from 'null' or jsonb_typeof(v_row -> 'title') is distinct from 'null' then
    raise exception 'FAIL 14: after the game was deleted: the run shown %, the video %', private.teaser_visible(v_g_run), v_row;
  end if;
  passed := passed || 'a deleted game leaves the stories: a run of it is shown nowhere, a video that tagged it is shown without a game'::text;

  raise exception 'PASS: all % checks of stories held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
