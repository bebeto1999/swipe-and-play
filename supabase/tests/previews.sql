-- Game previews, the server side (20261210070000_previews.sql: games.preview_video and preview_poster, private.preview_jobs,
-- open_preview, close_preview, my_preview, claim_preview, finish_preview, the trigger that drops a preview with its game,
-- private.restore_preview). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, that one
-- last (trial order: ... profiles_social, home, then this one). Never on prod. Written with the migration, NOT RUN yet:
-- paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then, once the owner
-- says go, the migration alone and this file after it.
--
-- One DO block: it adds a TEST service secret's hash and a TEST review job secret's hash (the real ones are never needed
-- here), makes three accounts (Ana, an adult who publishes; Tess, a teen; Bo, an adult who reads), puts reviews straight
-- into 'reviewing' (as a claim leaves them), and checks: an upload opens and closes only with the secret, on the caller's
-- own review, with the band read from the profile (a teen's face or voice refused, "age"; an adult's without consent,
-- "consent"); a review decided long ago takes none; a newer preview of a review replaces the older; the 4th of a day is
-- refused (23514 previews_daily_limit); the job claims a preview only once its review is published, only with its secret;
-- ready puts the keys on the game (the game's own keys only), forgets the seal key and answers the keys it replaced;
-- refused keeps a reason; players read the columns, no client reads the jobs; the columns hold only the worker's keys; a
-- game leaving published drops its preview and restore_preview brings it back; the jobs go with their review; a check of
-- the moment that failed (retry) leaves the job waiting with its key, tried again 10 minutes, 1 hour, then 00:05 UTC later,
-- until a try would fall past 48 hours (error, time, the key forgotten); a newer upload replaces a waiting preview; a claim
-- that went stale 3 times comes back marked to end. The block
-- ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every
-- check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_listing jsonb := '{"title":"Lantern Leap","moods":["chill"],"length":"short","category":"timing","handleMode":false}';
  v_seal text := repeat('ab', 32);
  v_game_only jsonb := '[{"name":"game","type":"video/webm","bytes":900000}]';
  v_with_face jsonb := '[{"name":"game","type":"video/webm","bytes":900000},{"name":"face-0","type":"video/webm","bytes":200000}]';
  v_with_voice jsonb := '[{"name":"game","type":"video/mp4","bytes":900000},{"name":"voice","type":"audio/ogg","bytes":50000}]';
  v_r1 uuid;
  v_r2 uuid;
  v_r3 uuid;
  v_rt uuid;
  v_g1 text;
  v_g2 text;
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_rb uuid;
  v_pb uuid;
  v_p4 uuid;
  v_p5 uuid;
  v_result jsonb;
  v_n integer := 0;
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
  -- A call as a signed-in player.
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
  create function pg_temp.upload(p_pieces jsonb, p_consent boolean, p_seal text)
  returns jsonb language sql as $f$
    select jsonb_build_object('edit', '{"version":1,"layout":"before-after"}'::jsonb, 'pieces', p_pieces, 'bytes', 1200000, 'seal', p_seal, 'consent', p_consent)
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_review uuid, p_upload jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.open_preview(%L, %L::uuid, %L::jsonb)', p_secret, p_review, p_upload)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.close_preview(%L, %L::uuid, %L::boolean)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.mine(p_admin text, p_user uuid, p_review uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.my_preview(%L::uuid)', p_review)) $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_preview(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reason text, p_media jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_preview(%L, %L::uuid, %L, %L, %L::jsonb)', p_secret, p_id, p_verdict, p_reason, p_media)) $f$;
  create function pg_temp.publish(p_admin text, p_secret text, p_id uuid, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, 'published', null, p_game)) $f$;
  -- A review as a claim leaves it: reviewing, claimed now.
  create function pg_temp.reviewing(p_user uuid, p_n integer)
  returns uuid language sql as $f$
    insert into public.reviews (user_id, key, sha256, bytes, status, claimed_at, claims)
    values (p_user, 'reviews/' || p_user::text || '/' || lpad(to_hex(p_n), 64, 'd') || '.zip', lpad(to_hex(p_n), 64, 'd'), 2048, 'reviewing', now(), 1)
    returning id
  $f$;
  create function pg_temp.game_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  create function pg_temp.media(p_game text, p_hash text)
  returns jsonb language sql as $f$
    select jsonb_build_object('video', 'creator/' || p_game || '/preview.' || p_hash || '.mp4', 'poster', 'creator/' || p_game || '/poster.' || p_hash || '.webp',
      'videoBytes', 900000, 'posterBytes', 40000, 'durationMs', 12000)
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb), (t, 'authenticated', 'authenticated', false, '{"given_name":"Tess"}'::jsonb),
    (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestPrevA', 'account', 'adult', null, null, 'visible'), (t, 'guestPrevT', 'account', 'teen', null, null, 'visible'),
    (b, 'guestPrevB', 'account', 'adult', null, null, 'visible');
  v_n := v_n + 1;
  v_r1 := pg_temp.reviewing(a, v_n);
  v_n := v_n + 1;
  v_r2 := pg_temp.reviewing(a, v_n);
  v_n := v_n + 1;
  v_r3 := pg_temp.reviewing(a, v_n);
  v_n := v_n + 1;
  v_rt := pg_temp.reviewing(t, v_n);

  -- 1. The upload opens and closes only with the service secret, on the caller's own review.
  v_result := pg_temp.open(v_admin, a, 'not-the-secret', v_r1, pg_temp.upload(v_game_only, false, v_seal));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a wrong secret opened a preview: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select public.open_preview(%L, %L::uuid, %L::jsonb)', v_secret, v_r1, pg_temp.upload(v_game_only, false, v_seal)));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: anon opened a preview: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, v_r1, pg_temp.upload(v_game_only, false, v_seal));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: Bo opened a preview on Ana''s review: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r1, pg_temp.upload(v_game_only, false, v_seal));
  v_p1 := (v_result ->> 'id')::uuid;
  if v_result ->> 'status' is distinct from 'uploading' or v_result -> 'pieces' -> 0 ->> 'key' is distinct from 'reviews/' || a::text || '/previews/' || v_p1::text || '/game.sealed' then
    raise exception 'FAIL: Ana''s preview did not open: %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r1);
  if v_result is not null and v_result <> 'null'::jsonb then
    raise exception 'FAIL: an upload still uploading showed: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_p1, true);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: Bo closed Ana''s preview: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_p1, true);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL: Ana''s preview did not close: %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r1);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL: my_preview read %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, b, v_r1);
  if v_result is not null and v_result <> 'null'::jsonb then
    raise exception 'FAIL: Bo read Ana''s preview: %', v_result;
  end if;
  passed := passed || 'an upload opens and closes with the service secret only, on the caller''s own review; my_preview is the owner''s'::text;

  -- 2. The age band is read here: a teen sends the game only; an adult's face or voice needs consent; a broken upload is refused.
  v_result := pg_temp.open(v_admin, t, v_secret, v_rt, pg_temp.upload(v_with_face, true, v_seal));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL: a teen''s face was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, t, v_secret, v_rt, pg_temp.upload(v_with_voice, true, v_seal));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL: a teen''s voice was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, t, v_secret, v_rt, pg_temp.upload(v_game_only, false, v_seal));
  if v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL: a teen''s game-only preview was refused: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload(v_with_voice, false, v_seal));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'consent' then
    raise exception 'FAIL: a voice without consent was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload('[{"name":"face-0","type":"video/webm","bytes":1000}]'::jsonb, true, v_seal));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an upload without the game band was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload('[{"name":"game","type":"text/html","bytes":1000}]'::jsonb, false, v_seal));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a piece of another type was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload('[{"name":"game","type":"video/webm","bytes":12582913}]'::jsonb, false, v_seal));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a game band over 12 MB was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload(v_game_only, false, 'short'));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a broken seal key was taken: %', v_result;
  end if;
  passed := passed || 'the band is the profile''s: a teen sends the game only; a face or a voice needs consent; a broken upload is refused (22023)'::text;

  -- 3. A newer preview of a review replaces the older; the 4th of a day is refused before anything is stored.
  v_result := pg_temp.open(v_admin, a, v_secret, v_r1, pg_temp.upload(v_with_face, true, v_seal));
  v_p2 := (v_result ->> 'id')::uuid;
  if v_result -> 'replaced' is distinct from jsonb_build_array(v_p1::text) then
    raise exception 'FAIL: the newer preview did not replace the older: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_p2, true);
  if not exists (select 1 from private.preview_jobs j where j.id = v_p1 and j.status = 'replaced' and j.seal is null)
    or not exists (select 1 from private.preview_jobs j where j.id = v_p2 and j.status = 'queued' and j.consent_at is not null and j.seal = v_seal) then
    raise exception 'FAIL: the replaced and the newer preview: %', (select jsonb_agg(to_jsonb(j) - 'seal') from private.preview_jobs j where j.review_id = v_r1);
  end if;
  v_result := pg_temp.open(v_admin, a, v_secret, v_r2, pg_temp.upload(v_game_only, false, v_seal));
  v_p3 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, a, v_secret, v_p3, true);
  -- One transaction has one now(): the earlier previews are put a little earlier, so the claims below come in order.
  update private.preview_jobs j set created_at = now() - interval '2 minutes' where j.id in (v_p1, v_p2);
  v_result := pg_temp.open(v_admin, a, v_secret, v_r3, pg_temp.upload(v_game_only, false, v_seal));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'previews_daily_limit' then
    raise exception 'FAIL: the 4th preview of a day was not refused: %', v_result;
  end if;
  if (select count(*) from private.preview_jobs j where j.user_id = a) <> 3 then
    raise exception 'FAIL: Ana has % previews (wanted 3)', (select count(*) from private.preview_jobs j where j.user_id = a);
  end if;
  passed := passed || 'a newer preview of a review replaces the older (its key forgotten); the 4th of a day is refused (23514 previews_daily_limit)'::text;

  -- 4. The job claims a preview only once its review is published, only with its secret.
  v_result := pg_temp.claim(v_admin, 'not-the-secret');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a wrong secret claimed a preview: %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result is distinct from '{"none":true}'::jsonb then
    raise exception 'FAIL: a preview was claimed before its review was decided: %', v_result;
  end if;
  v_result := pg_temp.publish(v_admin, v_job, v_r1, v_listing);
  v_g1 := pg_temp.game_of(v_r1);
  v_result := pg_temp.publish(v_admin, v_job, v_r2, v_listing || '{"title":"Lantern Leap Two"}'::jsonb);
  v_g2 := pg_temp.game_of(v_r2);
  if not exists (select 1 from public.games g where g.id = v_g1 and g.status = 'published' and g.preview_video is null) then
    raise exception 'FAIL: the review did not publish its game: %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_p2::text or v_result ->> 'game' is distinct from v_g1 or v_result ->> 'review_status' is distinct from 'published'
    or v_result ->> 'band' is distinct from 'adult' or v_result ->> 'account_ok' is distinct from 'true' or v_result ->> 'seal' is distinct from v_seal
    or v_result -> 'pieces' -> 1 ->> 'name' is distinct from 'face-0' or v_result ->> 'consent_at' is null then
    raise exception 'FAIL: the claim answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r1);
  if v_result ->> 'status' is distinct from 'making' then
    raise exception 'FAIL: a claimed preview read as %', v_result;
  end if;
  passed := passed || 'the job claims a preview only once its review is published, only with its secret: the band now, the pieces, the seal key'::text;

  -- 5. Ready: the game's own keys only, onto the game; the seal key forgotten; players read the columns, no client the jobs.
  v_result := pg_temp.finish(v_admin, 'not-the-secret', v_p2, 'ready', null, pg_temp.media(v_g1, '0a1b2c3d'));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a wrong secret finished a preview: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p2, 'ready', null, pg_temp.media(v_g2, '0a1b2c3d'));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: another game''s keys were taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p2, 'ready', null, pg_temp.media(v_g1, '0a1b2c3d') || '{"videoBytes":2621441}'::jsonb);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a video over 2.5 MB was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p2, 'shown', null, null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an unknown verdict was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p2, 'ready', null, pg_temp.media(v_g1, '0a1b2c3d'));
  if v_result ->> 'status' is distinct from 'ready' or v_result -> 'was' ->> 'video' is not null then
    raise exception 'FAIL: the ready preview answered %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_g1 and g.preview_video = 'creator/' || v_g1 || '/preview.0a1b2c3d.mp4' and g.preview_poster = 'creator/' || v_g1 || '/poster.0a1b2c3d.webp')
    or not exists (select 1 from private.preview_jobs j where j.id = v_p2 and j.status = 'ready' and j.seal is null and j.video_bytes = 900000) then
    raise exception 'FAIL: the ready preview stored %', (select to_jsonb(j) from private.preview_jobs j where j.id = v_p2);
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r1);
  if v_result ->> 'status' is distinct from 'ready' or v_result ->> 'video' is distinct from 'creator/' || v_g1 || '/preview.0a1b2c3d.mp4' then
    raise exception 'FAIL: my_preview read a ready preview as %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(g.preview_video) from public.games g where g.id = %L', v_g1));
  if v_result is distinct from to_jsonb(('creator/' || v_g1 || '/preview.0a1b2c3d.mp4')::text) then
    raise exception 'FAIL: anon read the preview as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, format('select to_jsonb(g.preview_poster) from public.games g where g.id = %L', v_g1));
  if v_result is distinct from to_jsonb(('creator/' || v_g1 || '/poster.0a1b2c3d.webp')::text) then
    raise exception 'FAIL: a signed-in player read the poster as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, 'select to_jsonb(count(*)) from private.preview_jobs');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read private.preview_jobs: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from private.preview_jobs');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: anon read private.preview_jobs: %', v_result;
  end if;
  passed := passed || 'ready puts the game''s own keys on it (2.5 MB at most), forgets the seal key; players read the columns, no client the jobs'::text;

  -- 6. Refused keeps a reason; a finished preview is not finished again.
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_p3::text then
    raise exception 'FAIL: the second claim answered %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p3, 'refused', 'nonsense', null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an unknown reason was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p3, 'refused', 'words', null);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'words' then
    raise exception 'FAIL: the refused preview answered %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r2);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'words' or v_result ->> 'video' is not null then
    raise exception 'FAIL: my_preview read a refused preview as %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p3, 'ready', null, pg_temp.media(v_g2, '0a1b2c3d'));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a refused preview was finished again: %', v_result;
  end if;
  if exists (select 1 from public.games g where g.id = v_g2 and g.preview_video is not null) then
    raise exception 'FAIL: a refused preview reached its game';
  end if;
  passed := passed || 'refused keeps a reason of the list; a finished preview is not finished again'::text;

  -- 7. The columns hold only the worker's keys for that game.
  begin
    update public.games g set preview_video = 'creator/' || v_g2 || '/preview.0a1b2c3d.mp4' where g.id = v_g1;
    raise exception 'FAIL: the column took another game''s key' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  begin
    update public.games g set preview_poster = 'creator/' || v_g1 || '/poster.0a1b2c3d.png' where g.id = v_g1;
    raise exception 'FAIL: the column took a PNG poster' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  begin
    update public.games g set preview_video = 'reviews/' || a::text || '/previews/x/game.sealed' where g.id = v_g1;
    raise exception 'FAIL: the column took a raw piece' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'games.preview_video and preview_poster hold only creator/<the game>/preview.<8 hex>.mp4 and poster.<8 hex>.webp (check constraints)'::text;

  -- 8. A game leaving published drops its preview; the owner's restore_preview brings it back.
  update public.games g set status = 'review' where g.id = v_g1;
  if exists (select 1 from public.games g where g.id = v_g1 and (g.preview_video is not null or g.preview_poster is not null))
    or not exists (select 1 from private.preview_jobs j where j.id = v_p2 and j.status = 'hidden') then
    raise exception 'FAIL: a pulled game kept its preview';
  end if;
  v_result := pg_temp.mine(v_admin, a, v_r1);
  if v_result ->> 'status' is distinct from 'refused' or v_result ->> 'reason' is distinct from 'game' then
    raise exception 'FAIL: my_preview read a hidden preview as %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, format('select private.restore_preview(%L)', v_g1));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client restored a preview: %', v_result;
  end if;
  update public.games g set status = 'published' where g.id = v_g1;
  v_result := private.restore_preview(v_g1);
  if not exists (select 1 from public.games g where g.id = v_g1 and g.preview_video = 'creator/' || v_g1 || '/preview.0a1b2c3d.mp4')
    or not exists (select 1 from private.preview_jobs j where j.id = v_p2 and j.status = 'ready') then
    raise exception 'FAIL: restore_preview did not bring the preview back: %', v_result;
  end if;
  passed := passed || 'a game leaving published drops its preview (the job hidden, read as not used); the owner''s restore_preview brings it back'::text;

  -- 9. A claim for a refused review clears its pieces; the jobs go with their review.
  v_result := pg_temp.close(v_admin, t, v_secret, (select j.id from private.preview_jobs j where j.user_id = t), true);
  update public.reviews r set status = 'refused', reasons = '["build"]'::jsonb, finished_at = now() where r.id = v_rt;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'review_id' is distinct from v_rt::text or v_result ->> 'review_status' is distinct from 'refused' or v_result ->> 'band' is distinct from 'teen' then
    raise exception 'FAIL: the refused review''s preview was not claimed to clear: %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, (v_result ->> 'id')::uuid, 'refused', 'game', null);
  delete from public.reviews r where r.id = v_r1;
  if exists (select 1 from private.preview_jobs j where j.review_id = v_r1) then
    raise exception 'FAIL: the jobs outlived their review';
  end if;
  passed := passed || 'a refused review''s preview is claimed to clear its pieces; the jobs go with their review'::text;

  -- 10. A check of the moment failed (retry): the job waits with its key, its next try 10 minutes, 1 hour, then 00:05 UTC
  --     later; a try that would fall past 48 hours after the 1st failure is not made: error, time, the key forgotten.
  v_n := v_n + 1;
  v_rb := pg_temp.reviewing(b, v_n);
  v_result := pg_temp.open(v_admin, b, v_secret, v_rb, pg_temp.upload(v_game_only, false, v_seal));
  v_pb := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, b, v_secret, v_pb, true);
  v_result := pg_temp.publish(v_admin, v_job, v_rb, v_listing || '{"title":"Lantern Leap Three"}'::jsonb);
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_pb::text or v_result ->> 'ending' is not null then
    raise exception 'FAIL: Bo''s preview was not claimed: %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_pb, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'waiting' or (v_result ->> 'next')::timestamptz is distinct from now() + interval '10 minutes' then
    raise exception 'FAIL: the 1st retry answered %', v_result;
  end if;
  if not exists (select 1 from private.preview_jobs j where j.id = v_pb and j.status = 'waiting' and j.seal = v_seal and j.attempts = 1
      and j.waiting_since = now() and j.claimed_at is null and j.finished_at is null) then
    raise exception 'FAIL: the waiting preview: %', (select to_jsonb(j) - 'seal' from private.preview_jobs j where j.id = v_pb);
  end if;
  v_result := pg_temp.mine(v_admin, b, v_rb);
  if v_result ->> 'status' is distinct from 'waiting' then
    raise exception 'FAIL: my_preview read a waiting preview as %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result is distinct from '{"none":true}'::jsonb then
    raise exception 'FAIL: a waiting preview was claimed before its next try: %', v_result - 'seal';
  end if;
  update private.preview_jobs j set next_try_at = now() - interval '1 second' where j.id = v_pb;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_pb::text or v_result ->> 'seal' is distinct from v_seal then
    raise exception 'FAIL: a waiting preview due was not claimed with its key: %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_pb, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'waiting' or (v_result ->> 'next')::timestamptz is distinct from now() + interval '1 hour' then
    raise exception 'FAIL: the 2nd retry answered %', v_result;
  end if;
  update private.preview_jobs j set next_try_at = now() - interval '1 second' where j.id = v_pb;
  v_result := pg_temp.claim(v_admin, v_job);
  v_result := pg_temp.finish(v_admin, v_job, v_pb, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'waiting'
    or (v_result ->> 'next')::timestamptz is distinct from (date_trunc('day', now() at time zone 'UTC') + interval '1 day 5 minutes') at time zone 'UTC' then
    raise exception 'FAIL: the 3rd retry answered %', v_result;
  end if;
  -- The 4th: its next try (00:05 UTC, at least 5 minutes on) would fall past 48 hours after the 1st failure.
  update private.preview_jobs j set next_try_at = now() - interval '1 second', waiting_since = now() - interval '47 hours 59 minutes' where j.id = v_pb;
  v_result := pg_temp.claim(v_admin, v_job);
  v_result := pg_temp.finish(v_admin, v_job, v_pb, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'time' then
    raise exception 'FAIL: the retry past 48 hours answered %', v_result;
  end if;
  if not exists (select 1 from private.preview_jobs j where j.id = v_pb and j.status = 'error' and j.reason = 'time' and j.seal is null and j.attempts = 4 and j.finished_at = now()) then
    raise exception 'FAIL: the preview past 48 hours: %', (select to_jsonb(j) - 'seal' from private.preview_jobs j where j.id = v_pb);
  end if;
  v_result := pg_temp.mine(v_admin, b, v_rb);
  if v_result ->> 'status' is distinct from 'error' or v_result ->> 'reason' is distinct from 'time' then
    raise exception 'FAIL: my_preview read a preview past 48 hours as %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_pb, 'retry', null, null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an ended preview was retried: %', v_result;
  end if;
  passed := passed || 'retry: the job waits with its key (my_preview: waiting), claimed again only when due, 10 minutes, 1 hour, then 00:05 UTC on; past 48 hours it ends as error, time, its key forgotten'::text;

  -- 11. A newer upload replaces a waiting preview (its key forgotten); a claim gone stale 3 times comes back marked to end.
  v_result := pg_temp.open(v_admin, a, v_secret, v_r3, pg_temp.upload(v_game_only, false, v_seal));
  v_p4 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, a, v_secret, v_p4, true);
  v_result := pg_temp.publish(v_admin, v_job, v_r3, v_listing || '{"title":"Lantern Leap Four"}'::jsonb);
  v_result := pg_temp.claim(v_admin, v_job);
  v_result := pg_temp.finish(v_admin, v_job, v_p4, 'retry', null, null);
  v_result := pg_temp.open(v_admin, a, v_secret, v_r3, pg_temp.upload(v_game_only, false, v_seal));
  v_p5 := (v_result ->> 'id')::uuid;
  if v_result -> 'replaced' is distinct from jsonb_build_array(v_p4::text) then
    raise exception 'FAIL: a newer upload did not replace the waiting preview: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_p5, true);
  if not exists (select 1 from private.preview_jobs j where j.id = v_p4 and j.status = 'replaced' and j.seal is null) then
    raise exception 'FAIL: the replaced waiting preview: %', (select to_jsonb(j) - 'seal' from private.preview_jobs j where j.id = v_p4);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_p5::text or v_result ->> 'ending' is not null then
    raise exception 'FAIL: the newer preview was not claimed: %', v_result - 'seal';
  end if;
  update private.preview_jobs j set claimed_at = now() - interval '16 minutes', lost = 2 where j.id = v_p5;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_p5::text or v_result ->> 'ending' is distinct from 'check' or v_result ->> 'seal' is distinct from v_seal then
    raise exception 'FAIL: a claim gone stale 3 times came back as %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_p5, 'error', 'check', null);
  if not exists (select 1 from private.preview_jobs j where j.id = v_p5 and j.status = 'error' and j.reason = 'check' and j.seal is null and j.lost = 3) then
    raise exception 'FAIL: the preview ended after 3 lost claims: %', (select to_jsonb(j) - 'seal' from private.preview_jobs j where j.id = v_p5);
  end if;
  passed := passed || 'a newer upload replaces a waiting preview (its key forgotten); a claim gone stale 3 times comes back marked to end (ending check), then ends as error'::text;

  raise exception 'PASS: all % preview checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
