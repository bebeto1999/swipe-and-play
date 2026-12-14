-- Teasers, the server side (20261210110000_teasers.sql: public.teasers, private.teaser_jobs, private.teaser_opens,
-- private.teaser_can_post, private.teaser_visible, private.teaser_best, private.teaser_row, open_teaser, close_teaser,
-- delete_teaser, claim_teaser, finish_teaser, expired_teasers, swept_teasers, home_teasers, my_teaser_status, reports on a
-- teaser, private.remove_teaser, private.restore_teaser, private.teaser_review_queue, delete_my_data). Run in the SQL editor
-- of project snlqgkthdmxovzfccoko (live since the cutover: only with the owner's go) after the migrations, that one last
-- (trial order: ... moments, home_shelves when it goes first, then this one). Written with the migration, NOT RUN yet (no
-- Postgres on the building PC): paste the migration and this file as ONE query first (the closing error rolls both back, a
-- dry run), then, once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: it adds a TEST service secret's hash and a TEST review job secret's hash (the real
-- ones are never needed here), makes adult creators with published games (Ana, followed by Ben; Rio, a Rising creator by
-- his game's plays; Oz, neither followed nor rising), a teen creator (Tia), an adult whose only game is in review (Fay), a
-- held creator (Hal), adult players (Ben, who follows Ana, Tia and Hal; Lou, who reports), an account without a handle (Nia)
-- and a guest (Gus, an anonymous session); then checks, AS those players (the "authenticated" role with their JWT claims,
-- as PostgREST does) and as a caller without a session ("anon"): only the upload function opens, closes and deletes a
-- teaser, for an account with a handle that is not held, on a published, visible game; the shape (the fixed stickers and
-- tracks, no key that is not ours) and caps; a face only 16 and over, with consent and a corner; the 6th of a day refused
-- (23514 teasers_daily_limit), a deleted one still counted, a never-stored one not; the job's claim and finish (this teaser's own
-- keys, 24 hours from passing, the seal forgotten; refused; retry and the 48 hours from the posting: dropped, reason time;
-- past 48 hours queued: ending time; left uploading an hour: ending check); my_teaser_status; home_teasers (followed
-- creators first, newest first, then Rising ones; the teen rule on the face; never a held creator's, an unpublished game's,
-- an ended one, a teen's face, a removed one, one of a creator neither followed nor rising, nor one the caller reported;
-- "Beat my score" with the creator's best); a report pulling a teaser into review at once, the owner's restore and remove;
-- the daily sweep; delete_teaser; delete_my_data's count. The block ALWAYS ends with an error on purpose, so nothing it made
-- or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.
--
-- STORIES (20261211010000_stories.sql) changed four rules on purpose, and this test with them (it passes on top of that
-- migration; it no longer passes without it): (1) an account without a game of its own may post, about any published,
-- visible game (check 1: Ben posts about Ana's game; check 5: Fay and Ben may post, with no game of their own in the
-- shortlist); (2) a caption is a field of its own now (check 2: refused are a key that is not ours and a caption over 80
-- characters); (3) 5 stories a day count, not 3 (check 4: the 6th is refused; check 5: limit 5); (4) a refused story no
-- longer counts toward the day (check 10: today is 4, not 5: Ana's refused one is out). A deleted one still counts, as before.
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
  u_fay uuid := gen_random_uuid();
  u_lou uuid := gen_random_uuid();
  u_hal uuid := gen_random_uuid();
  u_nia uuid := gen_random_uuid();
  u_gus uuid := gen_random_uuid();
  u_rio uuid := gen_random_uuid();
  u_oz uuid := gen_random_uuid();
  v_seal text := repeat('ab', 32);
  v_clip jsonb := '[{"name":"clip","type":"video/webm","bytes":900000}]';
  v_face jsonb := '[{"name":"clip","type":"video/webm","bytes":900000},{"name":"face","type":"video/mp4","bytes":300000}]';
  v_t1 uuid;
  v_t2 uuid;
  v_t3 uuid;
  v_tt uuid;
  v_tr1 uuid;
  v_tr2 uuid;
  v_gone uuid;
  v_t_ana_old uuid := gen_random_uuid();
  v_t_tia uuid := gen_random_uuid();
  v_t_tface uuid := gen_random_uuid();
  v_t_rio uuid := gen_random_uuid();
  v_t_oz uuid := gen_random_uuid();
  v_t_hal uuid := gen_random_uuid();
  v_t_ended uuid := gen_random_uuid();
  v_t_off uuid := gen_random_uuid();
  v_t_removed uuid := gen_random_uuid();
  v_t_exp uuid := gen_random_uuid();
  v_result jsonb;
  v_ben jsonb;
  v_ana jsonb;
  v_lou jsonb;
  v_gus jsonb;
  v_anon jsonb;
  v_one jsonb;
  v_n integer;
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
  -- The upload function's facts.
  create function pg_temp.upload(p_game text, p_sticker text, p_music text, p_pieces jsonb, p_consent boolean, p_corner text)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'sticker', p_sticker, 'music', p_music, 'corner', p_corner, 'mirror', true,
      'consent', p_consent, 'pieces', p_pieces, 'bytes', 1300000, 'seal', repeat('ab', 32))
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_upload jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_teaser(%L, %L::jsonb)', p_secret, p_upload)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_teaser(%L, %L::uuid, %L::boolean)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_teaser(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reason text, p_media jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_teaser(%L, %L::uuid, %L, %L, %L::jsonb)', p_secret, p_id, p_verdict, p_reason, p_media)) $f$;
  create function pg_temp.media(p_user uuid, p_id uuid, p_hash text)
  returns jsonb language sql as $f$
    select jsonb_build_object('video', 'teasers/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.mp4',
      'poster', 'teasers/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.webp',
      'videoBytes', 1500000, 'posterBytes', 40000, 'durationMs', 15000)
  $f$;
  -- A teaser already live (as finish_teaser leaves it), passed at p_at.
  create function pg_temp.live(p_id uuid, p_user uuid, p_game text, p_face boolean, p_sticker text, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.teasers (id, user_id, game, sticker, music, video, poster, has_face, status, created_at, live_at, ends_at, video_bytes, poster_bytes, duration_ms)
    values (p_id, p_user, p_game, p_sticker, null, 'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', p_face, 'live', p_at - interval '5 minutes', p_at, p_at + interval '24 hours',
      900000, 40000, 12000)
    returning id
  $f$;
  -- The circles' read as one caller (null: no session); its creators' handles, one creator, the ids of a teaser list.
  create function pg_temp.home(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language sql as $f$
    select case when p_user is null then pg_temp.anon(p_admin, 'select public.home_teasers()') else pg_temp.call(p_admin, p_user, p_anonymous, 'select public.home_teasers()') end
  $f$;
  create function pg_temp.handles(p_home jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v #>> '{person,handle}' order by e.o), '{}'::text[]) from jsonb_array_elements(p_home -> 'creators') with ordinality as e(v, o)
  $f$;
  create function pg_temp.creator(p_home jsonb, p_handle text)
  returns jsonb language sql as $f$
    select e.v from jsonb_array_elements(p_home -> 'creators') as e(v) where e.v #>> '{person,handle}' = p_handle limit 1
  $f$;
  create function pg_temp.ids(p_list jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v ->> 'id' order by e.o), '{}'::text[]) from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) with ordinality as e(v, o)
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  -- Part 3 (20261210120000_teasers_more.sql) suggests creators to new players (Ben follows 3); its own test,
  -- teasers_more.sql, checks them. Here none (rolled back with the block; no row before Part 3: nothing changes).
  update private.rank_config c set value = 0 where c.name = 'teaser_suggest_max';

  -- The players (no photo anywhere: profiles_adult_face forbids one on a teen's profile).
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (u_ana, false), (u_ben, false), (u_tia, false), (u_fay, false), (u_lou, false), (u_hal, false), (u_nia, false), (u_gus, true), (u_rio, false), (u_oz, false)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ana, 'guestTzA', 'account', 'adult', null, 'sqltz_ana', 'star-pink', 'visible', null, null, false),
    (u_ben, 'guestTzB', 'account', 'adult', null, 'sqltz_ben', 'wave-pink', 'visible', null, null, false),
    (u_tia, 'guestTzT', 'account', 'teen', null, 'sqltz_tia', 'note-ink', 'visible', null, null, false),
    (u_fay, 'guestTzF', 'account', 'adult', null, 'sqltz_fay', 'bolt-lime', 'visible', null, null, false),
    (u_lou, 'guestTzL', 'account', 'adult', null, 'sqltz_lou', 'moon-paper', 'visible', null, null, false),
    (u_hal, 'guestTzH', 'account', 'adult', null, 'sqltz_hal', 'leaf-lime', 'review', null, null, false),
    (u_nia, 'guestTzN', 'account', 'adult', null, null, null, 'visible', null, null, false),
    (u_gus, 'guestTzG', 'anon', 'adult', null, null, null, 'visible', null, null, false),
    (u_rio, 'guestTzR', 'account', 'adult', null, 'sqltz_rio', 'star-pink', 'visible', null, null, false),
    (u_oz, 'guestTzO', 'account', 'adult', null, 'sqltz_oz', 'wave-pink', 'visible', null, null, false);

  -- The games, a month old, each published by its creator (Hal's hidden with him; Fay's only game in review; Ana's
  -- sqltz-off published for now, moved to review further down).
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, v.hidden, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.who,
    now() - interval '30 days', now() - interval '30 days'
  from (values ('sqltz-ana', 'Teaser Ana', 'sqltz_ana', u_ana, false), ('sqltz-ana2', 'Teaser Ana Two', 'sqltz_ana', u_ana, false),
    ('sqltz-off', 'Teaser Off', 'sqltz_ana', u_ana, false), ('sqltz-tia', 'Teaser Tia', 'sqltz_tia', u_tia, false),
    ('sqltz-fay', 'Teaser Fay', 'sqltz_fay', u_fay, false), ('sqltz-hal', 'Teaser Hal', 'sqltz_hal', u_hal, true),
    ('sqltz-rio', 'Teaser Rio', 'sqltz_rio', u_rio, false), ('sqltz-oz', 'Teaser Oz', 'sqltz_oz', u_oz, false)) as v(id, title, handle, who, hidden);
  update public.games x set status = 'review' where x.id = 'sqltz-fay';
  -- Ben follows Ana, Tia and Hal (a month ago: no follow of the test is a "new follower" of the Rising list).
  insert into public.follows (user_id, creator, created_at) values (u_ben, 'sqltz_ana', now() - interval '30 days'), (u_ben, 'sqltz_tia', now() - interval '30 days'),
    (u_ben, 'sqltz_hal', now() - interval '30 days');
  -- Rio rises by his game's plays this hour (far above any real creator's week).
  insert into public.event_hourly (game, hour, plays, events) values ('sqltz-rio', date_trunc('hour', now()), 100000000, 100000000);
  -- Ana's best on sqltz-ana (the "Beat my score" sticker).
  insert into public.game_bests (game, user_id, best, at) values ('sqltz-ana', u_ana, 1535, now()) on conflict (game, user_id) do update set best = excluded.best;

  -- 1. Only the upload function opens a teaser, for a signed-in account of 13 and over with a handle that is not held, on a
  --    published, visible game (stories: the caller's own or not; Ben has no game and posts about Ana's); no client reads
  --    the tables.
  v_result := pg_temp.anon(v_admin, format('select public.open_teaser(%L, %L::jsonb)', v_secret, pg_temp.upload('sqltz-ana', null, null, v_clip, false, null)));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: anon opened a teaser: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, 'not-the-secret', pg_temp.upload('sqltz-ana', null, null, v_clip, false, null));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: a wrong secret opened a teaser: %', v_result;
  end if;
  for v_case in select * from (values (u_nia, false, 'an account without a handle'), (u_gus, true, 'a guest'), (u_hal, false, 'a held creator')) as q(who, anonymous, what) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anonymous, format('select public.open_teaser(%L, %L::jsonb)', v_secret, pg_temp.upload('sqltz-ana', null, null, v_clip, false, null)));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: % opened a teaser: %', v_case.what, v_result;
    end if;
  end loop;
  for v_case in select * from (values (u_fay, 'sqltz-fay', 'Fay on her game in review'),
    (u_hal, 'sqltz-hal', 'Hal on his hidden game'), (u_ana, 'sqltz-none', 'Ana on no game')) as q(who, game, what) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_secret, pg_temp.upload(v_case.game, null, null, v_clip, false, null));
    if coalesce(v_result ->> 'code', '') not in ('P0002', '42501') or (v_case.who <> u_hal and v_result ->> 'code' is distinct from 'P0002') then
      raise exception 'FAIL 1: % was not refused: %', v_case.what, v_result;
    end if;
  end loop;
  -- Stories: Ben, who has no game, opens a story about Ana's game (its store then fails: dropped, nothing counted).
  v_result := pg_temp.open(v_admin, u_ben, v_secret, pg_temp.upload('sqltz-ana', null, null, v_clip, false, null));
  v_gone := (v_result ->> 'id')::uuid;
  if v_gone is null or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 1: Ben could not open a story about Ana''s game: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_ben, v_secret, v_gone, false);
  if v_result ->> 'status' is distinct from 'gone' then
    raise exception 'FAIL 1: Ben''s dropped upload answered %', v_result;
  end if;
  for v_case in select * from (values ('select to_jsonb(count(*)) from public.teasers'), ('select to_jsonb(count(*)) from private.teaser_jobs'),
    ('select to_jsonb(count(*)) from private.teaser_opens')) as q(stmt) loop
    v_result := pg_temp.call(v_admin, u_ben, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a player read the teasers'' tables (%): %', v_case.stmt, v_result;
    end if;
    v_result := pg_temp.anon(v_admin, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: anon read the teasers'' tables (%): %', v_case.stmt, v_result;
    end if;
  end loop;
  if exists (select 1 from public.teasers x where x.user_id in (u_ana, u_ben, u_fay, u_hal, u_nia, u_gus))
    or exists (select 1 from private.teaser_opens o where o.user_id in (u_ana, u_ben, u_fay, u_hal, u_nia, u_gus)) then
    raise exception 'FAIL 1: a refused or dropped upload left a row or an open';
  end if;
  passed := passed || 'only the upload function opens a teaser, for an account with a handle that is not held, on a published visible game (its own or not); no client reads the tables'::text;

  -- 2. The shape: the fixed stickers and tracks, no key that is not ours, a caption of at most 80 characters (stories), the
  --    pieces and their caps.
  for v_case in select * from (values
      (pg_temp.upload('sqltz-ana', 'Play my game!', null, v_clip, false, null), 'a free-text sticker'),
      (pg_temp.upload('sqltz-ana', null, 'my-song', v_clip, false, null), 'a track not ours'),
      (pg_temp.upload('sqltz-ana', null, null, v_clip, false, null) || jsonb_build_object('title', 'hi'::text), 'a key that is not ours'),
      (pg_temp.upload('sqltz-ana', null, null, v_clip, false, null) || jsonb_build_object('caption', repeat('a', 81)), 'a caption over 80 characters'),
      (pg_temp.upload('sqltz-ana', null, null, v_clip, false, null) || jsonb_build_object('caption', ' hi'::text), 'a caption not trimmed'),
      (pg_temp.upload('sqltz-ana', null, null, '[{"name":"clip","type":"video/webm","bytes":6291457}]'::jsonb, false, null), 'a clip over 6 MB'),
      (pg_temp.upload('sqltz-ana', null, null, '[{"name":"face","type":"video/webm","bytes":1000}]'::jsonb, true, 'top-left'), 'no clip'),
      (pg_temp.upload('sqltz-ana', null, null, '[{"name":"clip","type":"image/png","bytes":1000}]'::jsonb, false, null), 'a picture'),
      (pg_temp.upload('sqltz-ana', null, null, v_clip, false, null) || jsonb_build_object('bytes', 12648449), 'over the whole cap')) as q(upload, what) loop
    v_result := pg_temp.open(v_admin, u_ana, v_secret, v_case.upload);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 2: % was not refused as a shape: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'the stickers and tracks from the fixed lists only, no key that is not ours, a caption of at most 80 characters, the pieces and their caps'::text;

  -- 3. The age rule: a face (and its voice) only 16 and over, with consent, in a corner.
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload('sqltz-tia', null, null, v_face, true, 'top-left'));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL 3: a teen''s face was not refused for age: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana', null, null, v_face, false, 'top-left'));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'consent' then
    raise exception 'FAIL 3: a face without consent was not refused: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana', null, null, v_face, true, null));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 3: a face without a corner was not refused: %', v_result;
  end if;
  if exists (select 1 from public.teasers x where x.user_id in (u_ana, u_tia)) or exists (select 1 from private.teaser_opens o where o.user_id in (u_ana, u_tia)) then
    raise exception 'FAIL 3: a refused face left a row or an open';
  end if;
  passed := passed || 'a face only from 16 and over, with consent and a corner'::text;

  -- 4. Opened and closed: the pieces' keys, the seal kept, the corner and consent with the face; a store that failed drops
  --    the upload and does not count; a deleted one still counts; the 6th of the day is refused (stories: 5 a day, was 3).
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana', 'beat-my-score', 'chill', v_face, true, 'top-right'));
  v_t1 := (v_result ->> 'id')::uuid;
  if v_t1 is null or v_result ->> 'status' is distinct from 'uploading'
    or v_result #>> '{pieces,0,key}' is distinct from 'reviews/' || u_ana::text || '/teasers/' || v_t1::text || '/clip.sealed'
    or v_result #>> '{pieces,1,key}' is distinct from 'reviews/' || u_ana::text || '/teasers/' || v_t1::text || '/face.sealed' then
    raise exception 'FAIL 4: open_teaser answered %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t1, true);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 4: close_teaser answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t1 and x.status = 'queued' and x.has_face and x.sticker = 'beat-my-score' and x.music = 'chill' and x.video is null)
    or not exists (select 1 from private.teaser_jobs j where j.id = v_t1 and j.status = 'queued' and j.seal = v_seal and j.corner = 'top-right' and j.mirror and j.consent_at is not null) then
    raise exception 'FAIL 4: the opened teaser: % / %', (select to_jsonb(x) from public.teasers x where x.id = v_t1), (select to_jsonb(j) - 'seal' from private.teaser_jobs j where j.id = v_t1);
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana2', null, null, v_clip, false, null));
  v_gone := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_gone, false);
  if v_result ->> 'status' is distinct from 'gone' or exists (select 1 from public.teasers x where x.id = v_gone) or exists (select 1 from private.teaser_opens o where o.teaser = v_gone) then
    raise exception 'FAIL 4: a store that failed was kept or counted: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana2', null, null, v_clip, false, null));
  v_t2 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t2, true);
  v_result := pg_temp.call(v_admin, u_ana, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_t2));
  if v_result ->> 'id' is distinct from v_t2::text or exists (select 1 from public.teasers x where x.id = v_t2) or exists (select 1 from private.teaser_jobs j where j.id = v_t2) then
    raise exception 'FAIL 4: delete_teaser answered % (or left the row)', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana2', 'update', null, v_clip, false, null));
  v_t3 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_t3, true);
  -- Stories: the 4th and the 5th of the day, each deleted at once (they still count).
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana2', null, null, v_clip, false, null));
  v_gone := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_gone, true);
  v_result := pg_temp.call(v_admin, u_ana, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_gone));
  if v_gone is null or v_result ->> 'id' is distinct from v_gone::text then
    raise exception 'FAIL 4: the 4th story of the day could not be opened and deleted: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana2', null, null, v_clip, false, null));
  v_gone := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_ana, v_secret, v_gone, true);
  v_result := pg_temp.call(v_admin, u_ana, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_gone));
  if v_gone is null or v_result ->> 'id' is distinct from v_gone::text then
    raise exception 'FAIL 4: the 5th story of the day could not be opened and deleted: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_ana, v_secret, pg_temp.upload('sqltz-ana', 'new-game', null, v_clip, false, null));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'teasers_daily_limit' then
    raise exception 'FAIL 4: the 6th story of the day was not refused (the deleted ones count): %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload('sqltz-tia', null, 'retro', v_clip, false, null));
  v_tt := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_tia, v_secret, v_tt, true);
  if v_tt is null or not exists (select 1 from public.teasers x where x.id = v_tt and x.status = 'queued' and not x.has_face and x.music = 'retro' and x.sticker is null) then
    raise exception 'FAIL 4: Tia''s game-and-music teaser: %', v_result;
  end if;
  passed := passed || 'opened with its pieces'' keys and the seal, the face with its corner and consent; a failed store not kept nor counted; a deleted one counted; the 6th of a day refused (teasers_daily_limit); a teen''s game and music'::text;

  -- 5. my_teaser_status: may post, the caller's own games (a shortlist), today's count. Stories: 5 a day; an account
  --    without a published game of its own may post (Fay, Ben), a held one or one without a handle may not (Hal, Nia).
  v_result := pg_temp.call(v_admin, u_ana, false, 'select public.my_teaser_status()');
  if v_result ->> 'can' is distinct from 'true' or v_result ->> 'adult' is distinct from 'true' or (v_result ->> 'today')::integer is distinct from 5
    or (v_result ->> 'limit')::integer is distinct from 5
    or (select array_agg(e.v ->> 'id' order by e.v ->> 'id') from jsonb_array_elements(v_result -> 'games') as e(v)) is distinct from array['sqltz-ana', 'sqltz-ana2', 'sqltz-off'] then
    raise exception 'FAIL 5: Ana''s status: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_tia, false, 'select public.my_teaser_status()');
  if v_result ->> 'can' is distinct from 'true' or v_result ->> 'adult' is distinct from 'false' or (v_result ->> 'today')::integer is distinct from 1 then
    raise exception 'FAIL 5: Tia''s status: %', v_result;
  end if;
  for v_case in select * from (values (u_fay, 'Fay', true), (u_ben, 'Ben', true), (u_hal, 'Hal', false), (u_nia, 'Nia', false)) as q(who, what, can) loop
    v_result := pg_temp.call(v_admin, v_case.who, false, 'select public.my_teaser_status()');
    if (v_result ->> 'can')::boolean is distinct from v_case.can or jsonb_array_length(v_result -> 'games') <> 0 then
      raise exception 'FAIL 5: % may post (wanted %): %', v_case.what, v_case.can, v_result;
    end if;
  end loop;
  v_result := pg_temp.anon(v_admin, 'select public.my_teaser_status()');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 5: anon read a status: %', v_result;
  end if;
  passed := passed || 'my_teaser_status: an account with a handle may post, with or without a game of its own; a held one or one without a handle may not; the caller''s own games; today''s count of 5'::text;

  -- 6. The job: only with its secret; live with this teaser's own keys, 24 hours from passing, the seal forgotten; refused;
  --    retry and the 48 hours from the posting (dropped: time); queued past 48 hours: ending time; left uploading: check.
  update private.teaser_jobs j set created_at = now() - interval '30 minutes' where j.id = v_t1;
  update private.teaser_jobs j set created_at = now() - interval '20 minutes' where j.id = v_t3;
  update private.teaser_jobs j set created_at = now() - interval '10 minutes' where j.id = v_tt;
  v_result := pg_temp.claim(v_admin, 'not-the-job');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 6: a wrong secret claimed a teaser: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ben, false, format('select public.finish_teaser(%L, %L::uuid, %L)', v_secret, v_t1, 'live'));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 6: a player finished a teaser: %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t1::text or v_result ->> 'band' is distinct from 'adult' or v_result ->> 'account_ok' is distinct from 'true'
    or v_result ->> 'has_face' is distinct from 'true' or v_result ->> 'corner' is distinct from 'top-right' or v_result ->> 'music' is distinct from 'chill'
    or v_result ->> 'seal' is distinct from v_seal or jsonb_array_length(v_result -> 'pieces') <> 2 or v_result ->> 'ending' is not null then
    raise exception 'FAIL 6: the first claim answered %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_t1, 'live', null, pg_temp.media(u_ana, v_t2, '0123abcd'));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 6: another teaser''s keys were taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_t1, 'live', null, pg_temp.media(u_ana, v_t1, '0123abcd') || jsonb_build_object('videoBytes', 2097153));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 6: a video over 2 MB was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_t1, 'live', null, pg_temp.media(u_ana, v_t1, '0123abcd'));
  if v_result ->> 'status' is distinct from 'live' or (v_result ->> 'until')::timestamptz is distinct from now() + interval '24 hours' then
    raise exception 'FAIL 6: finish live answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t1 and x.status = 'live' and x.live_at = now() and x.ends_at = now() + interval '24 hours'
      and x.video = 'teasers/' || u_ana::text || '/' || v_t1::text || '.0123abcd.mp4' and x.duration_ms = 15000)
    or not exists (select 1 from private.teaser_jobs j where j.id = v_t1 and j.status = 'live' and j.seal is null) or not private.teaser_visible(v_t1) then
    raise exception 'FAIL 6: the live teaser: %', (select to_jsonb(x) from public.teasers x where x.id = v_t1);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_t3::text then
    raise exception 'FAIL 6: the second claim answered %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_t3, 'refused', 'picture', null);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'picture'
    or not exists (select 1 from private.teaser_jobs j where j.id = v_t3 and j.status = 'refused' and j.seal is null) then
    raise exception 'FAIL 6: finish refused answered %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_tt::text or v_result ->> 'band' is distinct from 'teen' or v_result ->> 'music' is distinct from 'retro' then
    raise exception 'FAIL 6: the third claim answered %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_tt, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'waiting' or (v_result ->> 'attempts')::integer is distinct from 1
    or (v_result ->> 'next')::timestamptz is distinct from now() + interval '10 minutes' then
    raise exception 'FAIL 6: the first retry answered %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'none' is distinct from 'true' then
    raise exception 'FAIL 6: a waiting teaser was claimed before its next try: %', v_result;
  end if;
  -- Tia's teaser was posted 47 hours 55 minutes ago and its next try is due: the 2nd retry's next try (an hour) would fall
  -- past the 48 hours from the posting: dropped.
  update private.teaser_jobs j set created_at = now() - interval '47 hours 55 minutes', next_try_at = now() - interval '1 minute' where j.id = v_tt;
  update public.teasers x set created_at = now() - interval '47 hours 55 minutes' where x.id = v_tt;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_tt::text or v_result ->> 'ending' is not null then
    raise exception 'FAIL 6: the due retry was not claimed: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_tt, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'time'
    or not exists (select 1 from public.teasers x where x.id = v_tt and x.status = 'error' and x.reason = 'time')
    or not exists (select 1 from private.teaser_jobs j where j.id = v_tt and j.status = 'error' and j.seal is null) then
    raise exception 'FAIL 6: a retry past the 48 hours answered %', v_result;
  end if;
  -- Rio's teaser waited in the queue 49 hours (the job was down): claimed only to end, ending time.
  v_result := pg_temp.open(v_admin, u_rio, v_secret, pg_temp.upload('sqltz-rio', 'coming-soon', null, v_clip, false, null));
  v_tr1 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, u_rio, v_secret, v_tr1, true);
  update private.teaser_jobs j set created_at = now() - interval '49 hours' where j.id = v_tr1;
  update public.teasers x set created_at = now() - interval '49 hours' where x.id = v_tr1;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_tr1::text or v_result ->> 'ending' is distinct from 'time' then
    raise exception 'FAIL 6: a teaser queued 49 hours was not handed over to end (time): %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_tr1, 'error', 'time', null);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'time' then
    raise exception 'FAIL 6: the dropped teaser answered %', v_result;
  end if;
  -- Rio's next upload stopped before closing, an hour ago: claimed only to end, ending check.
  v_result := pg_temp.open(v_admin, u_rio, v_secret, pg_temp.upload('sqltz-rio', null, null, v_clip, false, null));
  v_tr2 := (v_result ->> 'id')::uuid;
  update private.teaser_jobs j set created_at = now() - interval '2 hours' where j.id = v_tr2;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_tr2::text or v_result ->> 'ending' is distinct from 'check' then
    raise exception 'FAIL 6: an upload left an hour was not handed over to end (check): %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_tr2, 'error', null, null);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'check' then
    raise exception 'FAIL 6: the never-closed teaser answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_tia, false, 'select public.my_teaser_status()');
  if not exists (select 1 from jsonb_array_elements(v_result -> 'recent') as e(v) where e.v ->> 'id' = v_tt::text and e.v ->> 'status' = 'error' and e.v ->> 'reason' = 'time') then
    raise exception 'FAIL 6: Tia''s Activity does not say the teaser was dropped: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, false, 'select public.my_teaser_status()');
  if not exists (select 1 from jsonb_array_elements(v_result -> 'recent') as e(v) where e.v ->> 'id' = v_t3::text and e.v ->> 'status' = 'refused' and e.v ->> 'reason' = 'picture')
    or not exists (select 1 from jsonb_array_elements(v_result -> 'recent') as e(v) where e.v ->> 'id' = v_t1::text and e.v ->> 'status' = 'live') then
    raise exception 'FAIL 6: Ana''s Activity: %', v_result;
  end if;
  passed := passed || 'the job''s calls with its secret only; live on this teaser''s own keys for 24 hours from passing, the seal forgotten; refused; retry; past 48 hours from the posting dropped (time); left uploading ended (check); Activity''s lines'::text;

  -- 7. The circles: followed creators first (newest teaser first), then Rising ones; each creator's teasers oldest first;
  --    the teen rule; never a held creator's, an unpublished game's, an ended one, a teen's face, a removed one, one of a
  --    creator neither followed nor rising, nor one the caller reported; "Beat my score" with the creator's best.
  perform pg_temp.live(v_t_ana_old, u_ana, 'sqltz-ana2', false, 'new-game', now() - interval '2 hours');
  perform pg_temp.live(v_t_tia, u_tia, 'sqltz-tia', false, null, now() - interval '1 hour');
  perform pg_temp.live(v_t_tface, u_tia, 'sqltz-tia', true, null, now() - interval '1 hour');
  perform pg_temp.live(v_t_rio, u_rio, 'sqltz-rio', false, 'update', now() - interval '3 hours');
  perform pg_temp.live(v_t_oz, u_oz, 'sqltz-oz', false, null, now() - interval '1 hour');
  perform pg_temp.live(v_t_hal, u_hal, 'sqltz-hal', false, null, now() - interval '1 hour');
  perform pg_temp.live(v_t_ended, u_ana, 'sqltz-ana', false, null, now() - interval '25 hours');
  perform pg_temp.live(v_t_off, u_ana, 'sqltz-off', false, null, now() - interval '1 hour');
  perform pg_temp.live(v_t_removed, u_ana, 'sqltz-ana', false, null, now() - interval '1 hour');
  update public.teasers x set removed_at = now(), removed_why = 'sql test' where x.id = v_t_removed;
  update public.games x set status = 'review' where x.id = 'sqltz-off';
  -- Lou reported Rio's teaser before (the review upheld it): never shown to Lou, still to others.
  insert into public.reports (id, reporter, teaser, reason, status) values ('sqltzRep0', u_lou, v_t_rio, 'other', 'upheld');
  v_ben := pg_temp.home(v_admin, u_ben, false);
  v_ana := pg_temp.home(v_admin, u_ana, false);
  v_lou := pg_temp.home(v_admin, u_lou, false);
  v_gus := pg_temp.home(v_admin, u_gus, true);
  v_anon := pg_temp.home(v_admin, null, false);
  if v_ben ? 'code' or v_ana ? 'code' or v_lou ? 'code' or v_gus ? 'code' or v_anon ? 'code' then
    raise exception 'FAIL 7: a read failed: % / % / % / % / %', v_ben, v_ana, v_lou, v_gus, v_anon;
  end if;
  if pg_temp.handles(v_ben) is distinct from array['sqltz_ana', 'sqltz_tia', 'sqltz_rio'] then
    raise exception 'FAIL 7: Ben''s circles are %', pg_temp.handles(v_ben);
  end if;
  v_one := pg_temp.creator(v_ben, 'sqltz_ana');
  if v_one ->> 'followed' is distinct from 'true' or v_one ->> 'rising' is distinct from 'false'
    or pg_temp.ids(v_one -> 'teasers') is distinct from array[v_t_ana_old::text, v_t1::text] then
    raise exception 'FAIL 7: Ana in Ben''s circles: %', v_one;
  end if;
  if v_one #>> '{teasers,1,sticker}' is distinct from 'beat-my-score' or (v_one #>> '{teasers,1,best}')::numeric is distinct from 1535
    or v_one #>> '{teasers,1,face}' is distinct from 'true' or v_one #>> '{teasers,1,mine}' is distinct from 'false'
    or v_one #>> '{teasers,1,title}' is distinct from 'Teaser Ana' or (v_one #>> '{teasers,1,until}')::timestamptz is distinct from now() + interval '24 hours'
    or jsonb_typeof(v_one #> '{teasers,0,best}') is distinct from 'null' or v_one #>> '{teasers,0,sticker}' is distinct from 'new-game' then
    raise exception 'FAIL 7: Ana''s teasers read %', v_one -> 'teasers';
  end if;
  v_one := pg_temp.creator(v_ben, 'sqltz_tia');
  if v_one #>> '{person,adult}' is distinct from 'false' or jsonb_typeof(v_one #> '{person,photo}') is distinct from 'null'
    or pg_temp.ids(v_one -> 'teasers') is distinct from array[v_t_tia::text] then
    raise exception 'FAIL 7: Tia in Ben''s circles (a teen; never her face teaser): %', v_one;
  end if;
  v_one := pg_temp.creator(v_ben, 'sqltz_rio');
  if v_one ->> 'followed' is distinct from 'false' or v_one ->> 'rising' is distinct from 'true' or pg_temp.ids(v_one -> 'teasers') is distinct from array[v_t_rio::text] then
    raise exception 'FAIL 7: Rio in Ben''s circles: %', v_one;
  end if;
  if jsonb_array_length(v_ben -> 'mine') <> 0 then
    raise exception 'FAIL 7: Ben has teasers of his own: %', v_ben -> 'mine';
  end if;
  if pg_temp.ids(v_ana -> 'mine') is distinct from array[v_t_ana_old::text, v_t1::text] or v_ana #>> '{mine,0,mine}' is distinct from 'true'
    or pg_temp.handles(v_ana) is distinct from array['sqltz_rio'] then
    raise exception 'FAIL 7: Ana''s own read: mine % and circles %', pg_temp.ids(v_ana -> 'mine'), pg_temp.handles(v_ana);
  end if;
  if pg_temp.handles(v_gus) is distinct from array['sqltz_rio'] or pg_temp.handles(v_anon) is distinct from array['sqltz_rio']
    or jsonb_array_length(v_gus -> 'mine') <> 0 or jsonb_array_length(v_anon -> 'mine') <> 0 then
    raise exception 'FAIL 7: a guest''s or no session''s circles: % / %', pg_temp.handles(v_gus), pg_temp.handles(v_anon);
  end if;
  if pg_temp.handles(v_lou) is distinct from '{}'::text[] then
    raise exception 'FAIL 7: Lou sees a teaser she reported: %', pg_temp.handles(v_lou);
  end if;
  for v_case in select * from (values (v_t_oz, 'one of a creator neither followed nor rising'), (v_t_hal, 'a held creator''s'), (v_t_ended, 'an ended'),
    (v_t_off, 'an unpublished game''s'), (v_t_removed, 'a removed'), (v_t_tface, 'a teen''s face')) as q(id, what) loop
    if v_ben::text like '%' || v_case.id::text || '%' or v_anon::text like '%' || v_case.id::text || '%' or v_ana::text like '%' || v_case.id::text || '%' then
      raise exception 'FAIL 7: % teaser is in the circles', v_case.what;
    end if;
  end loop;
  passed := passed || 'the circles: followed creators first, newest first, then Rising ones; teasers oldest first; the teen rule; Beat my score with the best; never a held creator''s, an unpublished game''s, an ended, removed or teen''s face teaser, one of a creator neither followed nor rising, nor one the caller reported; a guest''s read is anon''s'::text;

  -- 8. Reports on a teaser: one target only; the first open one pulls it into review at once (logged, in the owner's
  --    queue, shown nowhere); restore (reports dismissed) and remove (reports upheld); no client reaches the owner's tools.
  begin
    insert into public.reports (id, reporter, game, teaser, reason, status) values ('sqltzRep2', u_lou, 'sqltz-ana', v_t_ana_old, 'other', 'upheld');
    raise exception 'FAIL 8: a report took two targets' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'reports_one_target' then
      raise exception 'FAIL 8: two targets were refused by % (wanted reports_one_target)', v_text;
    end if;
  end;
  v_result := pg_temp.call(v_admin, u_lou, false, format('insert into public.reports (id, teaser, reason) values (%L, %L::uuid, %L) returning to_jsonb(id)', 'sqltzRep1', v_t_ana_old, 'scary'));
  if v_result is distinct from to_jsonb('sqltzRep1'::text) then
    raise exception 'FAIL 8: Lou could not report a teaser: %', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t_ana_old and x.status = 'review')
    or not exists (select 1 from private.moderation_log m where m.game = 'teaser:' || v_t_ana_old::text and m.action = 'pull' and m.report = 'sqltzRep1' and m.to_status = 'review')
    or not exists (select 1 from private.teaser_review_queue q where q.id = v_t_ana_old and q.open_reports = 1 and q.reporters = 1) then
    raise exception 'FAIL 8: the report did not pull the teaser: %', (select to_jsonb(x) from public.teasers x where x.id = v_t_ana_old);
  end if;
  v_ben := pg_temp.home(v_admin, u_ben, false);
  if pg_temp.ids(pg_temp.creator(v_ben, 'sqltz_ana') -> 'teasers') is distinct from array[v_t1::text] then
    raise exception 'FAIL 8: a teaser in review is shown: %', pg_temp.creator(v_ben, 'sqltz_ana');
  end if;
  v_result := pg_temp.call(v_admin, u_ben, false, format('select private.restore_teaser(%L::uuid)', v_t_ana_old));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 8: a client restored a teaser: %', v_result;
  end if;
  v_result := private.restore_teaser(v_t_ana_old);
  if v_result ->> 'reports_dismissed' is distinct from '1' then
    raise exception 'FAIL 8: restore_teaser answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t_ana_old and x.status = 'live' and x.removed_at is null)
    or not exists (select 1 from public.reports p where p.id = 'sqltzRep1' and p.status = 'dismissed') or not private.teaser_visible(v_t_ana_old)
    or exists (select 1 from private.teaser_review_queue q where q.id = v_t_ana_old) then
    raise exception 'FAIL 8: the restored teaser: %', (select to_jsonb(x) from public.teasers x where x.id = v_t_ana_old);
  end if;
  begin
    perform private.remove_teaser(v_t_ana_old, ' ');
    raise exception 'FAIL 8: a teaser was removed without a reason' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  v_result := private.remove_teaser(v_t_ana_old, 'sql test: not fine');
  if v_result ->> 'to' is distinct from 'removed' then
    raise exception 'FAIL 8: remove_teaser answered %', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t_ana_old and x.removed_at is not null and x.removed_why = 'sql test: not fine')
    or private.teaser_visible(v_t_ana_old)
    or not exists (select 1 from private.moderation_log m where m.game = 'teaser:' || v_t_ana_old::text and m.action = 'remove') then
    raise exception 'FAIL 8: the removed teaser: %', (select to_jsonb(x) from public.teasers x where x.id = v_t_ana_old);
  end if;
  passed := passed || 'a report has one target; the first open one pulls a live teaser into review at once (logged, in the queue, shown nowhere); restore dismisses the reports; remove needs a reason and hides it for good; no client calls them'::text;

  -- 9. The daily sweep: the teasers that ended more than a day ago, with the job's secret only; their keys forgotten.
  perform pg_temp.live(v_t_exp, u_ana, 'sqltz-ana', false, null, now() - interval '50 hours');
  v_result := pg_temp.anon(v_admin, format('select coalesce(jsonb_agg(to_jsonb(e)), ''[]''::jsonb) from public.expired_teasers(%L) e', 'not-the-job'));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 9: a wrong secret listed the expired teasers: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select coalesce(jsonb_agg(to_jsonb(e)), ''[]''::jsonb) from public.expired_teasers(%L, 500) e', v_job));
  if not exists (select 1 from jsonb_array_elements(v_result) as e(v) where e.v ->> 'id' = v_t_exp::text and e.v ->> 'video' = 'teasers/' || u_ana::text || '/' || v_t_exp::text || '.0a1b2c3d.mp4')
    or exists (select 1 from jsonb_array_elements(v_result) as e(v) where e.v ->> 'id' in (v_t_ended::text, v_t1::text)) then
    raise exception 'FAIL 9: expired_teasers answered %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(public.swept_teasers(%L, %L::uuid[]))', v_job, array[v_t_exp, v_t_ended]));
  if v_result is distinct from to_jsonb(1) then
    raise exception 'FAIL 9: swept_teasers answered % (only the teaser past the sweep''s day)', v_result;
  end if;
  if not exists (select 1 from public.teasers x where x.id = v_t_exp and x.video is null and x.poster is null and x.swept_at is not null and x.status = 'live')
    or not exists (select 1 from public.teasers x where x.id = v_t_ended and x.video is not null and x.swept_at is null) then
    raise exception 'FAIL 9: the swept rows: % / %', (select to_jsonb(x) from public.teasers x where x.id = v_t_exp), (select to_jsonb(x) from public.teasers x where x.id = v_t_ended);
  end if;
  v_result := pg_temp.anon(v_admin, format('select coalesce(jsonb_agg(to_jsonb(e)), ''[]''::jsonb) from public.expired_teasers(%L, 500) e', v_job));
  if exists (select 1 from jsonb_array_elements(v_result) as e(v) where e.v ->> 'id' = v_t_exp::text) then
    raise exception 'FAIL 9: a swept teaser is listed again: %', v_result;
  end if;
  passed := passed || 'the daily sweep lists the teasers ended more than a day ago (the job''s secret only) and forgets their keys'::text;

  -- 10. delete_teaser: only the creator's own; answers the made keys; the open still counts (stories: today is 4 of the 5
  --     Ana opened: the refused one of check 6 no longer counts, the three deleted ones and this one do).
  v_result := pg_temp.call(v_admin, u_ben, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_t1));
  if v_result ->> 'code' is distinct from 'P0002' or not exists (select 1 from public.teasers x where x.id = v_t1) then
    raise exception 'FAIL 10: Ben deleted Ana''s teaser: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, false, format('select public.delete_teaser(%L, %L::uuid)', 'not-the-secret', v_t1));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 10: a teaser was deleted without the service''s secret: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, false, format('select public.delete_teaser(%L, %L::uuid)', v_secret, v_t1));
  if v_result ->> 'id' is distinct from v_t1::text or v_result ->> 'user' is distinct from u_ana::text
    or v_result ->> 'video' is distinct from 'teasers/' || u_ana::text || '/' || v_t1::text || '.0123abcd.mp4'
    or v_result ->> 'poster' is distinct from 'teasers/' || u_ana::text || '/' || v_t1::text || '.0123abcd.webp' then
    raise exception 'FAIL 10: delete_teaser answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, u_ana, false, 'select public.my_teaser_status()');
  if exists (select 1 from public.teasers x where x.id = v_t1) or exists (select 1 from private.teaser_jobs j where j.id = v_t1) or (v_result ->> 'today')::integer is distinct from 4 then
    raise exception 'FAIL 10: the deleted teaser: % (today %)', (select to_jsonb(x) from public.teasers x where x.id = v_t1), v_result ->> 'today';
  end if;
  passed := passed || 'delete_teaser: the creator''s own only, with the service''s secret; it answers the made keys; the open still counts'::text;

  -- 11. delete_my_data: the caller's teasers (jobs with them) and its opens, counted.
  select count(*) into v_n from public.teasers x where x.user_id = u_ana;
  v_result := pg_temp.call(v_admin, u_ana, false, 'select public.delete_my_data()');
  if (v_result ->> 'teasers')::integer is distinct from v_n or v_n < 1 or v_result ->> 'moments' is null then
    raise exception 'FAIL 11: delete_my_data answered % (Ana had % teasers)', v_result, v_n;
  end if;
  if exists (select 1 from public.teasers x where x.user_id = u_ana) or exists (select 1 from private.teaser_jobs j where j.user_id = u_ana)
    or exists (select 1 from private.teaser_opens o where o.user_id = u_ana) then
    raise exception 'FAIL 11: Ana''s teasers, jobs or opens outlived delete_my_data';
  end if;
  passed := passed || 'delete_my_data takes the caller''s teasers (jobs with them) and its opens, and counts them'::text;

  raise exception 'PASS: all % teaser checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
