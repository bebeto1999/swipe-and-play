-- "Share my run", the server side (20261210090000_moments.sql: public.moments, private.moment_jobs, private.moment_opens,
-- public.moment_likes, public.moment_shares, private.moment_claim, open_moment, close_moment, delete_moment, claim_moment,
-- finish_moment, like_moment, unlike_moment, share_moment, player_moments, my_moment_status, home_feed with moments, reports
-- on a moment, private.remove_moment, private.restore_moment, private.moment_review_queue, delete_my_data). Run in the SQL
-- editor of project snlqgkthdmxovzfccoko (live since the cutover: only with the owner's go) after the migrations, that one
-- last (trial order: ... previews, milestones, then this one). Written with the migration, NOT RUN yet (no Postgres on the
-- building PC): paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then,
-- once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: it adds a TEST service secret's hash and a TEST review job secret's hash (the real
-- ones are never needed here), makes adult accounts (Ana, who made the games; Ben, who posts and follows Cy; Cy, whose
-- record Ben beat; Lou, who reports), a teen (Tia), a held player (Hal), an account without a handle (Nia) and a guest
-- (Gus, an anonymous session); records, weekly boards and bests just set; then checks, AS those players (the
-- "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a session ("anon"): only the
-- upload function opens, closes and deletes a moment, for an account of 13 and over with a handle; the shape and caps; a
-- face only 16 and over, with consent and a corner; the claim (record with the holder it beat, crown, top 3, best; never
-- stale, never another score); a run posted once; the 4th of a day refused (23514 moments_daily_limit); the job's claim
-- and finish (this moment's own keys, the seal forgotten; refused; retry, waiting, past 48 hours: error time; an upload
-- left an hour: ending check); my_moment_status; delete_moment; likes (13 and over, the daily cap) and shares (a guest's
-- too), the counts hidden for a teen's moment; player_moments; Home's moments (one at the 3rd post, never two in a row, a
-- followed player's first, a held player's, an unpublished game's, an old one and a teen's face never, a reported one never
-- for its reporter); a report pulling a moment into review, the owner's restore and remove; delete_my_data's counts.
-- The live database's own games stay in the Home scrolls, so those checks look at the test's moments and at positions only.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.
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
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  h uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_seal text := repeat('ab', 32);
  v_week date := private.crown_week(now());
  v_clip jsonb := '[{"name":"clip","type":"video/webm","bytes":900000}]';
  v_face jsonb := '[{"name":"clip","type":"video/webm","bytes":900000},{"name":"face","type":"video/mp4","bytes":300000}]';
  v_claim bigint;
  v_m_rec uuid;
  v_m_crown uuid;
  v_m_top uuid;
  v_m_tia uuid;
  v_m_lou uuid;
  v_m_cy uuid := gen_random_uuid();
  v_m_pull uuid := gen_random_uuid();
  v_m_ana uuid := gen_random_uuid();
  v_m_pop uuid := gen_random_uuid();
  v_m_rep uuid := gen_random_uuid();
  v_m_teen uuid := gen_random_uuid();
  v_m_tface uuid := gen_random_uuid();
  v_m_hal uuid := gen_random_uuid();
  v_m_off uuid := gen_random_uuid();
  v_m_old uuid := gen_random_uuid();
  v_result jsonb;
  v_ben jsonb;
  v_lou jsonb;
  v_gus jsonb;
  v_anon jsonb;
  v_list jsonb;
  v_one jsonb;
  v_n integer;
  v_i integer;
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
  -- The upload function's facts (the app's kind hint is always "record": the database decides).
  create function pg_temp.upload(p_game text, p_score numeric, p_pieces jsonb, p_consent boolean, p_corner text)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'score', p_score, 'kind', 'record', 'corner', p_corner, 'mirror', true,
      'consent', p_consent, 'pieces', p_pieces, 'bytes', 1300000, 'seal', repeat('ab', 32))
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_upload jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_moment(%L, %L::jsonb)', p_secret, p_upload)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_moment(%L, %L::uuid, %L::boolean)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_moment(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reason text, p_media jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_moment(%L, %L::uuid, %L, %L, %L::jsonb)', p_secret, p_id, p_verdict, p_reason, p_media)) $f$;
  create function pg_temp.media(p_user uuid, p_id uuid, p_hash text)
  returns jsonb language sql as $f$
    select jsonb_build_object('video', 'moments/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.mp4',
      'poster', 'moments/' || p_user::text || '/' || p_id::text || '.' || p_hash || '.webp',
      'videoBytes', 900000, 'posterBytes', 40000, 'durationMs', 10000)
  $f$;
  -- A run kept on a game's weekly board (its claim, as claim_best leaves it).
  create function pg_temp.week(p_user uuid, p_game text, p_score double precision, p_at timestamptz)
  returns bigint language plpgsql as $f$
  declare v_id bigint;
  begin
    insert into private.record_claims (user_id, game, score, seconds, verdict, at, closed_at) values (p_user, p_game, p_score, 20, 'week', p_at, p_at) returning id into v_id;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values (p_game, private.crown_week(p_at), p_user, p_score, 20, v_id, p_at);
    return v_id;
  end $f$;
  -- A moment already live (as finish_moment leaves it).
  create function pg_temp.live(p_id uuid, p_user uuid, p_game text, p_face boolean, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.moments (id, user_id, game, kind, score, caption, video, poster, has_face, status, created_at, live_at, video_bytes, poster_bytes, duration_ms)
    values (p_id, p_user, p_game, 'best', 42, 'new best on a test game: 42', 'moments/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'moments/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', p_face, 'live', p_at, p_at, 900000, 40000, 10000)
    returning id
  $f$;
  -- A whole scroll of the Home page as one caller (null: no session), page by page.
  create function pg_temp.scroll(p_admin text, p_user uuid, p_anonymous boolean, p_limit integer)
  returns jsonb language plpgsql as $f$
  declare
    v_cursor text := null;
    v_page jsonb;
    v_all jsonb := '[]'::jsonb;
    v_pages integer := 0;
    v_sql text;
  begin
    loop
      v_sql := format('select public.home_feed(%L, %s)', v_cursor, p_limit);
      v_page := case when p_user is null then pg_temp.anon(p_admin, v_sql) else pg_temp.call(p_admin, p_user, p_anonymous, v_sql) end;
      if v_page ? 'code' then
        return v_page;
      end if;
      if jsonb_array_length(v_page -> 'posts') > p_limit then
        return jsonb_build_object('code', 'SIZE', 'message', v_page::text);
      end if;
      v_all := v_all || (v_page -> 'posts');
      exit when (v_page ->> 'done')::boolean;
      v_cursor := v_page ->> 'cursor';
      v_pages := v_pages + 1;
      exit when v_pages > 400;
    end loop;
    return v_all;
  end $f$;
  -- Where a moment is in a scroll (0 first), or null; its post.
  create function pg_temp.mat(p_list jsonb, p_id uuid)
  returns integer language sql as $f$
    select (min(e.o) - 1)::integer from jsonb_array_elements(p_list) with ordinality as e(p, o) where e.p #>> '{moment,id}' = p_id::text
  $f$;
  create function pg_temp.mpost(p_list jsonb, p_id uuid)
  returns jsonb language sql as $f$
    select e.p from jsonb_array_elements(p_list) as e(p) where e.p #>> '{moment,id}' = p_id::text limit 1
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');

  -- The players.
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (l, false), (t, false), (h, false), (n, false), (g, true)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (a, 'guestMoA', 'account', 'adult', null, 'sqlmo_ana', 'star-pink', 'visible', null, null, false),
    (b, 'guestMoB', 'account', 'adult', null, 'sqlmo_ben', 'wave-pink', 'visible', null, null, false),
    (c, 'guestMoC', 'account', 'adult', null, 'sqlmo_cy', 'bolt-lime', 'visible', null, null, true),
    (l, 'guestMoL', 'account', 'adult', null, 'sqlmo_lou', 'moon-paper', 'visible', null, null, false),
    (t, 'guestMoT', 'account', 'teen', null, 'sqlmo_tia', 'note-ink', 'visible', null, null, false),
    (h, 'guestMoH', 'account', 'adult', null, 'sqlmo_hal', 'leaf-lime', 'review', null, null, false),
    (n, 'guestMoN', 'account', 'adult', null, null, null, 'visible', null, null, false),
    (g, 'guestMoG', 'anon', 'adult', null, null, null, 'visible', null, null, false);

  -- Ana's games (an adult creator: their boards are open), a month old (neither new nor in a trial on Home).
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, 'sqlmo_ana', 'sqlmo_ana', false, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', a,
    now() - interval '30 days', now() - interval '30 days'
  from (values ('sqlmo-rec', 'Moment Record'), ('sqlmo-crown', 'Moment Crown'), ('sqlmo-top', 'Moment Top'), ('sqlmo-best', 'Moment Best'),
    ('sqlmo-tia', 'Moment Teen'), ('sqlmo-stale', 'Moment Stale'), ('sqlmo-solo', 'Moment Solo'), ('sqlmo-more', 'Moment More'),
    ('sqlmo-off', 'Moment Off')) as v(id, title);
  -- And 30 more, so a Home scroll reaches its 6th moment (the 28th post) however few games the database holds.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select 'sqlmo-fill-' || s, 'submitted', 'html5', 'Moment Filler ' || s, 'sqlmo_ana', 'sqlmo_ana', false, 'runner', '{}', 'short', '/u/sqlmo-fill-' || s || '/', 'published', a,
    now() - interval '30 days', now() - interval '30 days'
  from generate_series(1, 30) as s;

  -- What is true now. sqlmo-rec: Ben's record of 900 just set, taken from Cy (the crown alert), and his week there too (the
  -- record is stronger). sqlmo-crown: Ben first this week (500). sqlmo-top: Ben third (600). sqlmo-best: Lou fourth with
  -- 4210, his best (4000 a week before, 4210 folded), Ben third with 7000. sqlmo-tia: Tia first (250). sqlmo-stale: Ben
  -- first, 25 minutes ago. sqlmo-solo: Lou's record of 12.5 with nobody beaten.
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (b, 'sqlmo-rec', 900, 'record', now(), now()) returning id into v_claim;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlmo-rec', b, 900, 20, v_claim, now());
  insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values ('sqlmo-rec', v_week, b, 900, 20, v_claim, now());
  insert into public.crown_alerts (user_id, game, taker, claim, crown, at) values (c, 'sqlmo-rec', b, v_claim, 'both', now());
  perform pg_temp.week(c, 'sqlmo-crown', 300, now() - interval '1 hour');
  perform pg_temp.week(b, 'sqlmo-crown', 500, now());
  perform pg_temp.week(c, 'sqlmo-top', 800, now() - interval '2 hours');
  perform pg_temp.week(a, 'sqlmo-top', 700, now() - interval '2 hours');
  perform pg_temp.week(b, 'sqlmo-top', 600, now());
  perform pg_temp.week(c, 'sqlmo-best', 9000, now() - interval '3 hours');
  perform pg_temp.week(a, 'sqlmo-best', 8000, now() - interval '3 hours');
  perform pg_temp.week(b, 'sqlmo-best', 7000, now());
  perform pg_temp.week(l, 'sqlmo-best', 4210, now());
  perform pg_temp.week(l, 'sqlmo-best', 4000, now() - interval '8 days');
  insert into public.game_bests (game, user_id, best, at) values ('sqlmo-best', l, 4210, now()) on conflict (game, user_id) do update set best = excluded.best;
  perform pg_temp.week(t, 'sqlmo-tia', 250, now());
  perform pg_temp.week(b, 'sqlmo-stale', 100, now() - interval '25 minutes');
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (l, 'sqlmo-solo', 12.5, 'record', now(), now()) returning id into v_claim;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlmo-solo', l, 12.5, 20, v_claim, now());
  insert into public.follows (user_id, creator, created_at) values (b, 'sqlmo_cy', now() - interval '1 day');

  -- 1. Only the upload function opens a moment, for a signed-in account of 13 and over with a handle, not held; no client
  --    reads the tables.
  v_result := pg_temp.anon(v_admin, format('select public.open_moment(%L, %L::jsonb)', v_secret, pg_temp.upload('sqlmo-crown', 500, v_clip, false, null)));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: anon opened a moment: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, 'not-the-secret', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 1: a wrong secret opened a moment: %', v_result;
  end if;
  for v_case in select * from (values (n, false, 'an account without a handle'), (g, true, 'a guest'), (h, false, 'a held player')) as q(who, anonymous, what) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anonymous, format('select public.open_moment(%L, %L::jsonb)', v_secret, pg_temp.upload('sqlmo-crown', 500, v_clip, false, null)));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: % opened a moment: %', v_case.what, v_result;
    end if;
  end loop;
  for v_case in select * from (values ('select to_jsonb(count(*)) from public.moments'), ('select to_jsonb(count(*)) from private.moment_jobs'),
    ('select to_jsonb(count(*)) from public.moment_likes'), ('select to_jsonb(count(*)) from public.moment_shares')) as q(stmt) loop
    v_result := pg_temp.call(v_admin, b, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a player read the moments'' tables (%): %', v_case.stmt, v_result;
    end if;
    v_result := pg_temp.anon(v_admin, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: anon read the moments'' tables (%): %', v_case.stmt, v_result;
    end if;
  end loop;
  passed := passed || 'only the upload function opens a moment, for an account of 13 and over with a handle, not held; no client reads the tables'::text;

  -- 2. The shape and caps (22023); an unknown game (P0002); a face: 16 and over (42501 age), consent (42501 consent), a corner.
  for v_case in select * from (values
    ('the face alone', pg_temp.upload('sqlmo-crown', 500, '[{"name":"face","type":"video/webm","bytes":1000}]'::jsonb, true, 'top-left')),
    ('a clip of another type', pg_temp.upload('sqlmo-crown', 500, '[{"name":"clip","type":"text/html","bytes":1000}]'::jsonb, false, null)),
    ('a clip over 6 MB', pg_temp.upload('sqlmo-crown', 500, '[{"name":"clip","type":"video/webm","bytes":6291457}]'::jsonb, false, null)),
    ('a face over 4 MB', pg_temp.upload('sqlmo-crown', 500, '[{"name":"clip","type":"video/webm","bytes":1000},{"name":"face","type":"video/webm","bytes":4194305}]'::jsonb, true, 'top-left')),
    ('two clips', pg_temp.upload('sqlmo-crown', 500, '[{"name":"clip","type":"video/webm","bytes":1000},{"name":"clip","type":"video/webm","bytes":1000}]'::jsonb, false, null)),
    ('a broken seal', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null) || '{"seal":"short"}'::jsonb),
    ('an unknown key', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null) || '{"caption":"mine"}'::jsonb),
    ('an unknown kind', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null) || '{"kind":"legend"}'::jsonb),
    ('a score as text', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null) || '{"score":"500"}'::jsonb),
    ('a whole upload over the cap', pg_temp.upload('sqlmo-crown', 500, v_clip, false, null) || '{"bytes":10551297}'::jsonb),
    ('a face without a corner', pg_temp.upload('sqlmo-crown', 500, v_face, true, null)),
    ('a face in no corner', pg_temp.upload('sqlmo-crown', 500, v_face, true, 'middle'))
  ) as q(what, upload) loop
    v_result := pg_temp.open(v_admin, b, v_secret, v_case.upload);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 2: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-none', 500, v_clip, false, null));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 2: a moment on no game: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-crown', 500, v_face, false, 'top-left'));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'consent' then
    raise exception 'FAIL 2: a face without consent was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, t, v_secret, pg_temp.upload('sqlmo-tia', 250, v_face, true, 'top-left'));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL 2: a teen''s face was taken: %', v_result;
  end if;
  if exists (select 1 from public.moments m where m.user_id in (b, t)) or exists (select 1 from private.moment_opens o where o.user_id in (b, t)) then
    raise exception 'FAIL 2: a refused upload stored something';
  end if;
  passed := passed || 'a broken upload is refused (22023), a game nobody published (P0002), a face under 16 (age) or without consent; nothing stored'::text;

  -- 3. The claim: never stale, never another score; record (with the holder it beat), crown, top 3, best, written by the
  --    database (the app's hint ignored); a run posted once; the 4th of a day refused before anything is stored.
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-stale', 100, v_clip, false, null));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'claim' then
    raise exception 'FAIL 3: a crown of 25 minutes ago was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-crown', 499, v_clip, false, null));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'claim' then
    raise exception 'FAIL 3: another score was taken: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-rec', 900, v_face, true, 'top-right'));
  v_m_rec := (v_result ->> 'id')::uuid;
  if v_result ->> 'status' is distinct from 'uploading' or v_result ->> 'kind' is distinct from 'record'
    or v_result ->> 'caption' is distinct from 'beat @sqlmo_cy''s record on Moment Record'
    or v_result -> 'pieces' -> 0 ->> 'key' is distinct from 'reviews/' || b::text || '/moments/' || v_m_rec::text || '/clip.sealed'
    or v_result -> 'pieces' -> 1 ->> 'key' is distinct from 'reviews/' || b::text || '/moments/' || v_m_rec::text || '/face.sealed' then
    raise exception 'FAIL 3: Ben''s record opened as %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_rec and m.status = 'uploading' and m.has_face and m.kind = 'record' and m.score = 900 and m.video is null)
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_rec and j.status = 'uploading' and j.seal = v_seal and j.corner = 'top-right' and j.mirror
      and j.consent_at is not null and j.hint = 'record' and jsonb_array_length(j.pieces) = 2 and j.upload_bytes = 1300000) then
    raise exception 'FAIL 3: Ben''s record stored %', (select to_jsonb(j) - 'seal' from private.moment_jobs j where j.id = v_m_rec);
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-rec', 900, v_clip, false, null));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'posted' then
    raise exception 'FAIL 3: the same run was posted twice: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-crown', 500, v_clip, false, 'top-left'));
  v_m_crown := (v_result ->> 'id')::uuid;
  if v_result ->> 'kind' is distinct from 'crown' or v_result ->> 'caption' is distinct from 'took this week''s crown on Moment Crown' then
    raise exception 'FAIL 3: Ben''s crown opened as %', v_result;
  end if;
  if not exists (select 1 from private.moment_jobs j where j.id = v_m_crown and j.corner is null and not j.mirror and j.consent_at is null and j.hint = 'record') then
    raise exception 'FAIL 3: a moment without a face kept a corner, a mirror or a consent: %', (select to_jsonb(j) - 'seal' from private.moment_jobs j where j.id = v_m_crown);
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-top', 600, v_clip, false, null));
  v_m_top := (v_result ->> 'id')::uuid;
  if v_result ->> 'kind' is distinct from 'top3' or v_result ->> 'caption' is distinct from 'made this week''s top 3 on Moment Top' then
    raise exception 'FAIL 3: Ben''s top 3 opened as %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, v_secret, pg_temp.upload('sqlmo-best', 7000, v_clip, false, null));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'moments_daily_limit' then
    raise exception 'FAIL 3: the 4th moment of a day was not refused: %', v_result;
  end if;
  if (select count(*) from public.moments m where m.user_id = b) <> 3 or (select count(*) from private.moment_opens o where o.user_id = b) <> 3 then
    raise exception 'FAIL 3: Ben has % moments and % opens (wanted 3 and 3)', (select count(*) from public.moments m where m.user_id = b), (select count(*) from private.moment_opens o where o.user_id = b);
  end if;
  v_result := pg_temp.open(v_admin, l, v_secret, pg_temp.upload('sqlmo-best', 4210, v_clip, false, null));
  v_m_lou := (v_result ->> 'id')::uuid;
  if v_result ->> 'kind' is distinct from 'best' or v_result ->> 'caption' is distinct from 'new best on Moment Best: 4,210' then
    raise exception 'FAIL 3: Lou''s best opened as %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, t, v_secret, pg_temp.upload('sqlmo-tia', 250, v_clip, false, null));
  v_m_tia := (v_result ->> 'id')::uuid;
  if v_result ->> 'kind' is distinct from 'crown' or v_result ->> 'caption' is distinct from 'took this week''s crown on Moment Teen' then
    raise exception 'FAIL 3: a teen''s gameplay-only moment was refused: %', v_result;
  end if;
  passed := passed || 'the claim is the database''s: record (the holder beaten), crown, top 3, best (4,210), never stale or another score (claim); a run once (posted); the 4th of a day refused (23514 moments_daily_limit); a teen posts the gameplay'::text;

  -- 4. Close: stored -> queued; not stored -> gone, and not counted that day; another player's: P0002.
  v_result := pg_temp.close(v_admin, l, v_secret, v_m_rec, true);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 4: Lou closed Ben''s moment: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, 'not-the-secret', v_m_rec, true);
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 4: a wrong secret closed a moment: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_m_rec, true);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 4: Ben''s record did not close: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_m_crown, false);
  if v_result ->> 'status' is distinct from 'gone' then
    raise exception 'FAIL 4: Ben''s crown that was not stored answered %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, t, v_secret, v_m_tia, true);
  v_result := pg_temp.close(v_admin, l, v_secret, v_m_lou, true);
  if not exists (select 1 from public.moments m where m.id = v_m_rec and m.status = 'queued')
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_rec and j.status = 'queued')
    or exists (select 1 from public.moments m where m.id = v_m_crown) or exists (select 1 from private.moment_jobs j where j.id = v_m_crown)
    or (select count(*) from private.moment_opens o where o.user_id = b) <> 2 then
    raise exception 'FAIL 4: after the closes: %', (select jsonb_agg(jsonb_build_object('id', m.id, 'status', m.status)) from public.moments m where m.user_id = b);
  end if;
  passed := passed || 'close: stored -> queued, not stored -> gone (not counted that day), only the caller''s, only with the secret'::text;

  -- 5. The job claims with its secret only: the band now, the face, its corner and mirror, the pieces, the seal; live takes
  --    this moment's own keys only and forgets the seal.
  update private.moment_jobs j set created_at = now() - interval '3 days' where j.id = v_m_rec;
  update private.moment_jobs j set created_at = now() - interval '2 days' where j.id = v_m_tia;
  update private.moment_jobs j set created_at = now() - interval '1 day' where j.id = v_m_lou;
  v_result := pg_temp.claim(v_admin, 'not-the-secret');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 5: a wrong secret claimed a moment: %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_m_rec::text or v_result ->> 'user_id' is distinct from b::text or v_result ->> 'game' is distinct from 'sqlmo-rec'
    or v_result ->> 'band' is distinct from 'adult' or v_result ->> 'account_ok' is distinct from 'true' or v_result ->> 'kind' is distinct from 'record'
    or v_result ->> 'has_face' is distinct from 'true' or v_result ->> 'corner' is distinct from 'top-right' or v_result ->> 'mirror' is distinct from 'true'
    or v_result -> 'pieces' -> 1 ->> 'name' is distinct from 'face' or v_result ->> 'seal' is distinct from v_seal
    or v_result ->> 'consent_at' is null or v_result ->> 'ending' is not null then
    raise exception 'FAIL 5: the claim answered %', v_result - 'seal';
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_rec and m.status = 'making') then
    raise exception 'FAIL 5: a claimed moment is not making';
  end if;
  for v_case in select * from (values
    ('another player''s keys', pg_temp.media(l, v_m_rec, '0a1b2c3d')),
    ('another moment''s keys', pg_temp.media(b, v_m_top, '0a1b2c3d')),
    ('a key without its hash', pg_temp.media(b, v_m_rec, 'xyz')),
    ('a video over 1.5 MB', pg_temp.media(b, v_m_rec, '0a1b2c3d') || '{"videoBytes":1572865}'::jsonb),
    ('a poster over 150 KB', pg_temp.media(b, v_m_rec, '0a1b2c3d') || '{"posterBytes":153601}'::jsonb),
    ('a video over 12 s', pg_temp.media(b, v_m_rec, '0a1b2c3d') || '{"durationMs":12001}'::jsonb),
    ('an unknown key', pg_temp.media(b, v_m_rec, '0a1b2c3d') || '{"face":true}'::jsonb)
  ) as q(what, media) loop
    v_result := pg_temp.finish(v_admin, v_job, v_m_rec, 'live', null, v_case.media);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 5: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.finish(v_admin, v_job, v_m_rec, 'shown', null, null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: an unknown verdict was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, 'not-the-secret', v_m_rec, 'live', null, pg_temp.media(b, v_m_rec, '0a1b2c3d'));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 5: a wrong secret finished a moment: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_rec, 'live', null, pg_temp.media(b, v_m_rec, '0a1b2c3d'));
  if v_result is distinct from jsonb_build_object('id', v_m_rec::text, 'status', 'live') then
    raise exception 'FAIL 5: the live moment answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_rec and m.status = 'live' and m.live_at = now() and m.reason is null
      and m.video = 'moments/' || b::text || '/' || v_m_rec::text || '.0a1b2c3d.mp4' and m.poster = 'moments/' || b::text || '/' || v_m_rec::text || '.0a1b2c3d.webp'
      and m.video_bytes = 900000 and m.poster_bytes = 40000 and m.duration_ms = 10000)
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_rec and j.status = 'live' and j.seal is null and j.finished_at = now()) then
    raise exception 'FAIL 5: the live moment stored %', (select to_jsonb(m) from public.moments m where m.id = v_m_rec);
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_rec, 'live', null, pg_temp.media(b, v_m_rec, '0a1b2c3d'));
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 5: a live moment was finished again: %', v_result;
  end if;
  begin
    update public.moments m set video = 'moments/' || l::text || '/' || v_m_rec::text || '.0a1b2c3d.mp4' where m.id = v_m_rec;
    raise exception 'FAIL 5: the column took another player''s key' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'the job claims with its secret only (the band now, the face, corner, mirror, pieces, seal); live takes this moment''s own keys (1.5 MB, 150 KB, 12 s at most) and forgets the seal'::text;

  -- 6. Refused keeps a reason; retry waits (10 minutes) and past 48 hours ends as error, time; an upload left for an hour
  --    comes back marked to end (ending check).
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_m_tia::text or v_result ->> 'band' is distinct from 'teen' or v_result ->> 'has_face' is distinct from 'false' then
    raise exception 'FAIL 6: the teen''s moment was claimed as %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_tia, 'refused', 'nonsense', null);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 6: an unknown reason was taken: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_tia, 'refused', 'words', null);
  if v_result is distinct from jsonb_build_object('id', v_m_tia::text, 'status', 'refused', 'reason', 'words') then
    raise exception 'FAIL 6: the refused moment answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_tia and m.status = 'refused' and m.reason = 'words' and m.video is null)
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_tia and j.status = 'refused' and j.seal is null) then
    raise exception 'FAIL 6: the refused moment stored %', (select to_jsonb(m) from public.moments m where m.id = v_m_tia);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_m_lou::text then
    raise exception 'FAIL 6: Lou''s moment was not claimed: %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_lou, 'retry', null, null);
  if v_result ->> 'status' is distinct from 'waiting' or (v_result ->> 'next')::timestamptz is distinct from now() + interval '10 minutes' or v_result ->> 'attempts' is distinct from '1' then
    raise exception 'FAIL 6: the 1st retry answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_lou and m.status = 'waiting')
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_lou and j.status = 'waiting' and j.seal = v_seal and j.attempts = 1 and j.waiting_since = now() and j.claimed_at is null) then
    raise exception 'FAIL 6: the waiting moment: %', (select to_jsonb(j) - 'seal' from private.moment_jobs j where j.id = v_m_lou);
  end if;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result is distinct from '{"none":true}'::jsonb then
    raise exception 'FAIL 6: a waiting moment was claimed before its next try (or the job took another): %', v_result - 'seal';
  end if;
  update private.moment_jobs j set next_try_at = now() - interval '1 second', waiting_since = now() - interval '47 hours 59 minutes' where j.id = v_m_lou;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_m_lou::text or v_result ->> 'seal' is distinct from v_seal then
    raise exception 'FAIL 6: a waiting moment due was not claimed with its key: %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_lou, 'retry', null, null);
  if v_result is distinct from jsonb_build_object('id', v_m_lou::text, 'status', 'error', 'reason', 'time') then
    raise exception 'FAIL 6: the retry past 48 hours answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_lou and m.status = 'error' and m.reason = 'time')
    or not exists (select 1 from private.moment_jobs j where j.id = v_m_lou and j.status = 'error' and j.seal is null and j.attempts = 2) then
    raise exception 'FAIL 6: the moment past 48 hours: %', (select to_jsonb(j) - 'seal' from private.moment_jobs j where j.id = v_m_lou);
  end if;
  update private.moment_jobs j set created_at = now() - interval '4 days' where j.id = v_m_top;
  v_result := pg_temp.claim(v_admin, v_job);
  if v_result ->> 'id' is distinct from v_m_top::text or v_result ->> 'ending' is distinct from 'check' then
    raise exception 'FAIL 6: an upload left for an hour came back as %', v_result - 'seal';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_m_top, 'error', null, null);
  if v_result is distinct from jsonb_build_object('id', v_m_top::text, 'status', 'error', 'reason', 'check') then
    raise exception 'FAIL 6: the error answered %', v_result;
  end if;
  passed := passed || 'refused keeps a reason; retry waits with its key (10 minutes), past 48 hours ends as error, time; an upload left for an hour comes back marked to end, error check'::text;

  -- 7. my_moment_status: today's count, the limit, the claim as open_moment writes it, the recent moments (not uploading).
  v_result := pg_temp.call(v_admin, b, false, format('select public.my_moment_status(%L, %L::double precision)', 'sqlmo-crown', 500));
  if (v_result ->> 'today')::integer is distinct from 2 or (v_result ->> 'limit')::integer is distinct from 3
    or v_result -> 'claim' is distinct from '{"kind":"crown","caption":"took this week''s crown on Moment Crown"}'::jsonb
    or jsonb_array_length(v_result -> 'recent') <> 2
    or not exists (select 1 from jsonb_array_elements(v_result -> 'recent') e(r) where e.r ->> 'id' = v_m_rec::text and e.r ->> 'status' = 'live' and e.r ->> 'title' = 'Moment Record')
    or not exists (select 1 from jsonb_array_elements(v_result -> 'recent') e(r) where e.r ->> 'id' = v_m_top::text and e.r ->> 'status' = 'error' and e.r ->> 'reason' = 'check') then
    raise exception 'FAIL 7: Ben''s status read %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.my_moment_status()');
  if jsonb_typeof(v_result -> 'claim') is distinct from 'null' then
    raise exception 'FAIL 7: a claim without a game and a score: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.my_moment_status(%L, %L::double precision)', 'sqlmo-solo', 12.5));
  if v_result -> 'claim' is distinct from '{"kind":"record","caption":"set the record on Moment Solo: 12.5"}'::jsonb
    or v_result #>> '{recent,0,status}' is distinct from 'error' or v_result #>> '{recent,0,reason}' is distinct from 'time' then
    raise exception 'FAIL 7: Lou''s status read %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, t, false, 'select public.my_moment_status()');
  if v_result #>> '{recent,0,status}' is distinct from 'refused' or v_result #>> '{recent,0,reason}' is distinct from 'words' then
    raise exception 'FAIL 7: Tia''s status read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.my_moment_status()');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 7: anon read a status: %', v_result;
  end if;
  passed := passed || 'my_moment_status: today''s count, the limit, the claim (a record with nobody beaten: 12.5), the recent moments and their reasons'::text;

  -- 8. delete_moment: the caller's own, with the secret; the made keys answered; still counted that day.
  v_result := pg_temp.call(v_admin, l, false, format('select public.delete_moment(%L, %L::uuid)', v_secret, v_m_rec));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 8: Lou deleted Ben''s moment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.delete_moment(%L, %L::uuid)', 'not-the-secret', v_m_rec));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 8: a wrong secret deleted a moment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.delete_moment(%L, %L::uuid)', v_secret, v_m_rec));
  if v_result is distinct from jsonb_build_object('id', v_m_rec::text, 'user', b::text, 'video', 'moments/' || b::text || '/' || v_m_rec::text || '.0a1b2c3d.mp4',
      'poster', 'moments/' || b::text || '/' || v_m_rec::text || '.0a1b2c3d.webp') then
    raise exception 'FAIL 8: delete_moment answered %', v_result;
  end if;
  if exists (select 1 from public.moments m where m.id = v_m_rec) or exists (select 1 from private.moment_jobs j where j.id = v_m_rec)
    or (select count(*) from private.moment_opens o where o.user_id = b) <> 2 then
    raise exception 'FAIL 8: the deleted moment stayed, or left the day''s count';
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.delete_moment(%L, %L::uuid)', v_secret, v_m_rec));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 8: a moment was deleted twice: %', v_result;
  end if;
  passed := passed || 'delete_moment: the caller''s own, with the secret, its keys answered, its job gone, still counted that day'::text;

  -- 9. Likes (accounts of 13 and over, the daily cap) and shares (any session, once); the counts null for a teen's moment.
  --    Moments already live: Cy's (followed by Ben; and one 5 hours old, later reported; one 8 days old), Ana's (one
  --    liked a lot, one Lou reported, one on a game that leaves published), Tia's (gameplay; and one with a face), Hal's.
  perform pg_temp.live(v_m_cy, c, 'sqlmo-more', false, now() - interval '2 hours');
  perform pg_temp.live(v_m_pull, c, 'sqlmo-more', false, now() - interval '5 hours');
  perform pg_temp.live(v_m_old, c, 'sqlmo-more', false, now() - interval '8 days');
  perform pg_temp.live(v_m_ana, a, 'sqlmo-more', false, now() - interval '1 hour');
  perform pg_temp.live(v_m_pop, a, 'sqlmo-crown', true, now() - interval '3 hours');
  perform pg_temp.live(v_m_rep, a, 'sqlmo-top', false, now() - interval '30 minutes');
  perform pg_temp.live(v_m_off, a, 'sqlmo-off', false, now() - interval '1 hour');
  perform pg_temp.live(v_m_teen, t, 'sqlmo-tia', false, now() - interval '4 hours');
  perform pg_temp.live(v_m_tface, t, 'sqlmo-tia', true, now() - interval '4 hours');
  perform pg_temp.live(v_m_hal, h, 'sqlmo-more', false, now() - interval '1 hour');
  insert into public.moment_likes (moment, user_id) select v_m_pop, v.id from (values (a), (b), (c), (t), (n)) as v(id);
  update public.games x set status = 'review' where x.id = 'sqlmo-off';
  insert into public.reports (id, reporter, moment, reason, status) values ('sqlmoRep1', l, v_m_rep, 'other', 'upheld');
  v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_m_cy));
  if v_result is distinct from jsonb_build_object('id', v_m_cy::text, 'liked', true, 'likes', 1) then
    raise exception 'FAIL 9: Lou''s like answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_m_cy));
  if v_result ->> 'likes' is distinct from '1' then
    raise exception 'FAIL 9: a like counted twice: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.unlike_moment(%L::uuid)', v_m_cy));
  if v_result is distinct from jsonb_build_object('id', v_m_cy::text, 'liked', false, 'likes', 0) then
    raise exception 'FAIL 9: Lou''s unlike answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, t, false, format('select public.like_moment(%L::uuid)', v_m_cy));
  if v_result ->> 'liked' is distinct from 'true' or v_result ->> 'likes' is distinct from '1' then
    raise exception 'FAIL 9: a teen''s like answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_m_teen));
  if v_result ->> 'liked' is distinct from 'true' or jsonb_typeof(v_result -> 'likes') is distinct from 'null' then
    raise exception 'FAIL 9: a teen''s moment showed a count: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, g, true, format('select public.like_moment(%L::uuid)', v_m_cy));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 9: a guest liked a moment: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select public.like_moment(%L::uuid)', v_m_cy));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 9: anon liked a moment: %', v_result;
  end if;
  for v_case in select * from (values (v_m_hal, 'a held player''s'), (v_m_tface, 'a teen''s face'), (v_m_off, 'an unpublished game''s'), (v_m_lou, 'one not live')) as q(id, what) loop
    v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_case.id));
    if v_result ->> 'code' is distinct from 'P0002' then
      raise exception 'FAIL 9: % moment was liked: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.call(v_admin, g, true, format('select public.share_moment(%L::uuid)', v_m_cy));
  if v_result is distinct from jsonb_build_object('id', v_m_cy::text, 'shares', 1) then
    raise exception 'FAIL 9: a guest''s share answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, g, true, format('select public.share_moment(%L::uuid)', v_m_cy));
  if v_result is distinct from jsonb_build_object('id', v_m_cy::text, 'shares', 1) then
    raise exception 'FAIL 9: a share again answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.share_moment(%L::uuid)', v_m_teen));
  if v_result ->> 'id' is distinct from v_m_teen::text or jsonb_typeof(v_result -> 'shares') is distinct from 'null' then
    raise exception 'FAIL 9: a teen''s moment showed its shares: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select public.share_moment(%L::uuid)', v_m_cy));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 9: anon shared a moment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.share_moment(%L::uuid)', v_m_hal));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 9: a held player''s moment was shared: %', v_result;
  end if;
  -- The daily cap: Lou has given 300 likes today (and the teen's moment's) when he likes another.
  insert into public.moments (user_id, game, kind, score, caption)
  select a, 'sqlmo-more', 'best', s, 'sqlmo filler' from generate_series(1, 300) as s;
  insert into public.moment_likes (moment, user_id) select m.id, l from public.moments m where m.user_id = a and m.caption = 'sqlmo filler';
  v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_m_ana));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'moment_likes_daily_limit' then
    raise exception 'FAIL 9: the like past the day''s cap answered %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.like_moment(%L::uuid)', v_m_teen));
  if v_result ->> 'liked' is distinct from 'true' then
    raise exception 'FAIL 9: a like already given was refused at the cap: %', v_result;
  end if;
  delete from public.moments m where m.user_id = a and m.caption = 'sqlmo filler';
  passed := passed || 'likes for accounts of 13 and over, once, 300 a day (23514 moment_likes_daily_limit); shares for any session, once, never an error; a teen''s moment shows no counts; a hidden one cannot be liked or shared (P0002)'::text;

  -- 10. player_moments: newest first, a page and a before; only visible ones; never one the caller reported; the teen rule.
  v_result := pg_temp.anon(v_admin, 'select public.player_moments(''sqlmo_cy'')');
  if jsonb_array_length(v_result) <> 3 or v_result -> 0 ->> 'id' is distinct from v_m_cy::text or v_result -> 1 ->> 'id' is distinct from v_m_pull::text
    or v_result -> 2 ->> 'id' is distinct from v_m_old::text then
    raise exception 'FAIL 10: Cy''s moments read %', v_result;
  end if;
  v_one := v_result -> 0;
  if v_one ->> 'title' is distinct from 'Moment More' or v_one ->> 'kind' is distinct from 'best' or (v_one ->> 'score')::numeric <> 42
    or v_one ->> 'video' is distinct from 'moments/' || c::text || '/' || v_m_cy::text || '.0a1b2c3d.mp4' or v_one -> 'face' is distinct from 'false'::jsonb
    or v_one -> 'likes' is distinct from '1'::jsonb or v_one -> 'shares' is distinct from '1'::jsonb or v_one -> 'liked' is distinct from 'false'::jsonb
    or v_one -> 'mine' is distinct from 'false'::jsonb or (v_one ->> 'at')::timestamptz is distinct from now() - interval '2 hours'
    or v_one #>> '{player,handle}' is distinct from 'sqlmo_cy' or v_one #> '{player,verified}' is distinct from 'true'::jsonb then
    raise exception 'FAIL 10: a moment row reads %', v_one;
  end if;
  v_result := pg_temp.call(v_admin, c, false, 'select public.player_moments(''sqlmo_cy'', 1)');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 -> 'mine' is distinct from 'true'::jsonb then
    raise exception 'FAIL 10: Cy''s own first page reads %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, t, false, format('select public.player_moments(%L, 30, %L::timestamptz)', 'sqlmo_cy', now() - interval '2 hours'));
  if jsonb_array_length(v_result) <> 2 or v_result -> 0 ->> 'id' is distinct from v_m_pull::text then
    raise exception 'FAIL 10: the page before a time reads %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, t, false, 'select public.player_moments(''sqlmo_cy'')');
  if v_result -> 0 -> 'liked' is distinct from 'true'::jsonb then
    raise exception 'FAIL 10: Tia''s like did not read: %', v_result -> 0;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.player_moments(''sqlmo_tia'')');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'id' is distinct from v_m_teen::text
    or jsonb_typeof(v_result -> 0 -> 'likes') is distinct from 'null' or jsonb_typeof(v_result -> 0 -> 'shares') is distinct from 'null'
    or v_result #> '{0,player,adult}' is distinct from 'false'::jsonb or jsonb_typeof(v_result #> '{0,player,photo}') is distinct from 'null' then
    raise exception 'FAIL 10: Tia''s moments read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.player_moments(''sqlmo_hal'')');
  if v_result is distinct from '[]'::jsonb then
    raise exception 'FAIL 10: a held player''s moments read %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, 'select public.player_moments(''sqlmo_ana'')');
  if exists (select 1 from jsonb_array_elements(v_result) e(r) where e.r ->> 'id' in (v_m_rep::text, v_m_off::text))
    or not exists (select 1 from jsonb_array_elements(v_result) e(r) where e.r ->> 'id' = v_m_pop::text) then
    raise exception 'FAIL 10: Ana''s moments for Lou read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.player_moments(''sqlmo_ana'')');
  if not exists (select 1 from jsonb_array_elements(v_result) e(r) where e.r ->> 'id' = v_m_rep::text) then
    raise exception 'FAIL 10: Lou''s report took Ana''s moment from everyone: %', v_result;
  end if;
  passed := passed || 'player_moments: newest first, a page and a before; held players, unpublished games and a teen''s face never; never one the caller reported; a teen''s with no counts and no photo'::text;

  -- 11. Home: a moment at the 3rd post, the next at the 8th, never two in a row, never twice; a followed player's first;
  --     the safety filters; the order of the rest by likes and shares; the teen rule.
  v_ben := pg_temp.scroll(v_admin, b, false, 7);
  v_lou := pg_temp.scroll(v_admin, l, false, 30);
  v_gus := pg_temp.scroll(v_admin, g, true, 30);
  v_anon := pg_temp.scroll(v_admin, null, false, 30);
  if jsonb_typeof(v_ben) <> 'array' or jsonb_typeof(v_lou) <> 'array' or jsonb_typeof(v_gus) <> 'array' or jsonb_typeof(v_anon) <> 'array' then
    raise exception 'FAIL 11: a scroll did not read: % / % / % / %', left(v_ben::text, 300), left(v_lou::text, 300), left(v_gus::text, 300), left(v_anon::text, 300);
  end if;
  for v_list in select x from unnest(array[v_ben, v_lou, v_gus, v_anon]) as x loop
    if exists (select 1 from jsonb_array_elements(v_list) as e(p)
        where coalesce(e.p ->> 'kind', '') not in ('game', 'moment')
          or (e.p ->> 'kind' = 'game' and (e.p ->> 'game' is null or e.p ->> 'why' not in ('followed', 'hot', 'trial', 'recent')))
          or (e.p ->> 'kind' = 'moment' and (e.p #>> '{moment,id}' is null or e.p ->> 'why' not in ('followed', 'popular') or e.p -> 'at' is distinct from e.p #> '{moment,at}'))) then
      raise exception 'FAIL 11: a post does not read: %', left(v_list::text, 600);
    end if;
    if exists (select 1 from jsonb_array_elements(v_list) with ordinality as e(p, o)
        join jsonb_array_elements(v_list) with ordinality as f(p, o) on f.o = e.o + 1
        where e.p ->> 'kind' = 'moment' and f.p ->> 'kind' = 'moment') then
      raise exception 'FAIL 11: two moments in a row';
    end if;
    select count(*), count(distinct coalesce(e.p ->> 'game', 'm.' || (e.p #>> '{moment,id}'))) into v_n, v_i from jsonb_array_elements(v_list) as e(p);
    if v_n <> v_i then
      raise exception 'FAIL 11: a post came twice in one scroll (% posts, % distinct)', v_n, v_i;
    end if;
    if v_list -> 2 ->> 'kind' is distinct from 'moment' or v_list -> 7 ->> 'kind' is distinct from 'moment' then
      raise exception 'FAIL 11: posts 3 and 8 are % and %', v_list -> 2, v_list -> 7;
    end if;
    for v_case in select * from (values (v_m_hal, 'a held player''s'), (v_m_off, 'an unpublished game''s'), (v_m_old, 'an 8 days old'), (v_m_tface, 'a teen''s face')) as q(id, what) loop
      if pg_temp.mat(v_list, v_case.id) is not null then
        raise exception 'FAIL 11: % moment is on Home', v_case.what;
      end if;
    end loop;
  end loop;
  if v_ben #>> '{2,moment,id}' is distinct from v_m_cy::text or v_ben -> 2 ->> 'why' is distinct from 'followed'
    or v_ben #>> '{7,moment,id}' is distinct from v_m_pull::text or v_ben -> 7 ->> 'why' is distinct from 'followed'
    or v_ben #>> '{2,moment,player,handle}' is distinct from 'sqlmo_cy' then
    raise exception 'FAIL 11: Ben''s first moments are % and %', v_ben -> 2, v_ben -> 7;
  end if;
  if pg_temp.mat(v_lou, v_m_rep) is not null or pg_temp.mat(v_ben, v_m_rep) is null or pg_temp.mat(v_gus, v_m_rep) is null then
    raise exception 'FAIL 11: the reported moment: for Lou at %, Ben at %, Gus at %', pg_temp.mat(v_lou, v_m_rep), pg_temp.mat(v_ben, v_m_rep), pg_temp.mat(v_gus, v_m_rep);
  end if;
  if exists (select 1 from jsonb_array_elements(v_gus) as e(p) where e.p ->> 'kind' = 'moment' and e.p ->> 'why' = 'followed')
    or exists (select 1 from jsonb_array_elements(v_anon) as e(p) where e.p ->> 'kind' = 'moment' and e.p ->> 'why' = 'followed') then
    raise exception 'FAIL 11: a guest or a caller without a session has a followed moment';
  end if;
  if pg_temp.mat(v_gus, v_m_pop) is null or pg_temp.mat(v_gus, v_m_ana) is null or pg_temp.mat(v_gus, v_m_pop) > pg_temp.mat(v_gus, v_m_ana) then
    raise exception 'FAIL 11: the liked moment is not before the newer one (% then %)', pg_temp.mat(v_gus, v_m_pop), pg_temp.mat(v_gus, v_m_ana);
  end if;
  if (select array_agg(coalesce(e.p ->> 'game', e.p #>> '{moment,id}') order by e.o) from jsonb_array_elements(v_gus) with ordinality as e(p, o))
    is distinct from (select array_agg(coalesce(e.p ->> 'game', e.p #>> '{moment,id}') order by e.o) from jsonb_array_elements(v_anon) with ordinality as e(p, o)) then
    raise exception 'FAIL 11: a guest and a caller without a session get different orders';
  end if;
  v_one := pg_temp.mpost(v_anon, v_m_teen) -> 'moment';
  if v_one is null or jsonb_typeof(v_one -> 'likes') is distinct from 'null' or jsonb_typeof(v_one -> 'shares') is distinct from 'null'
    or v_one #> '{player,adult}' is distinct from 'false'::jsonb or v_one -> 'liked' is distinct from 'false'::jsonb then
    raise exception 'FAIL 11: a teen''s moment on Home reads %', v_one;
  end if;
  if pg_temp.mpost(v_gus, v_m_cy) #> '{moment,shares}' is distinct from '1'::jsonb or pg_temp.mpost(v_lou, v_m_teen) #> '{moment,liked}' is distinct from 'true'::jsonb then
    raise exception 'FAIL 11: the counts and the caller''s like on Home: % / %', pg_temp.mpost(v_gus, v_m_cy), pg_temp.mpost(v_lou, v_m_teen);
  end if;
  passed := passed || 'Home: a moment at the 3rd and 8th posts, never two in a row nor twice; a followed player''s first; the rest by likes and shares; never a held player''s, an unpublished game''s, an old one or a teen''s face, nor one the caller reported; a guest''s order is anon''s'::text;

  -- 12. Reports on a moment: one target only; the first open one pulls a live moment into review (logged); the owner's
  --     queue, restore (reports dismissed) and remove (reports upheld, shown nowhere); no client reaches the owner's tools.
  begin
    insert into public.reports (id, reporter, game, moment, reason, status) values ('sqlmoRep3', l, 'sqlmo-more', v_m_cy, 'other', 'upheld');
    raise exception 'FAIL 12: a report took two targets' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'reports_one_target' then
      raise exception 'FAIL 12: two targets were refused by % (wanted reports_one_target)', v_text;
    end if;
  end;
  v_result := pg_temp.call(v_admin, l, false, format('insert into public.reports (id, moment, reason) values (%L, %L::uuid, %L) returning to_jsonb(id)', 'sqlmoRep2', v_m_pull, 'scary'));
  if v_result is distinct from to_jsonb('sqlmoRep2'::text) then
    raise exception 'FAIL 12: Lou could not report a moment: %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_pull and m.status = 'review')
    or not exists (select 1 from private.moderation_log x where x.game = 'moment:' || v_m_pull::text and x.action = 'pull' and x.report = 'sqlmoRep2' and x.to_status = 'review')
    or not exists (select 1 from private.moment_review_queue q where q.id = v_m_pull and q.open_reports = 1 and q.reporters = 1) then
    raise exception 'FAIL 12: the report did not pull the moment: %', (select to_jsonb(m) from public.moments m where m.id = v_m_pull);
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.player_moments(''sqlmo_cy'')');
  if exists (select 1 from jsonb_array_elements(v_result) e(r) where e.r ->> 'id' = v_m_pull::text) then
    raise exception 'FAIL 12: a moment in review is shown: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select private.restore_moment(%L::uuid)', v_m_pull));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 12: a client restored a moment: %', v_result;
  end if;
  v_result := private.restore_moment(v_m_pull);
  if v_result ->> 'reports_dismissed' is distinct from '1' then
    raise exception 'FAIL 12: restore_moment answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_pull and m.status = 'live' and m.removed_at is null)
    or not exists (select 1 from public.reports r where r.id = 'sqlmoRep2' and r.status = 'dismissed') or not private.moment_visible(v_m_pull)
    or exists (select 1 from private.moment_review_queue q where q.id = v_m_pull) then
    raise exception 'FAIL 12: the restored moment: %', (select to_jsonb(m) from public.moments m where m.id = v_m_pull);
  end if;
  begin
    perform private.remove_moment(v_m_pull, ' ');
    raise exception 'FAIL 12: a moment was removed without a reason' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  v_result := private.remove_moment(v_m_pull, 'sql test: not fine');
  if v_result ->> 'to' is distinct from 'removed' then
    raise exception 'FAIL 12: remove_moment answered %', v_result;
  end if;
  if not exists (select 1 from public.moments m where m.id = v_m_pull and m.removed_at is not null and m.removed_why = 'sql test: not fine')
    or private.moment_visible(v_m_pull)
    or not exists (select 1 from private.moderation_log x where x.game = 'moment:' || v_m_pull::text and x.action = 'remove') then
    raise exception 'FAIL 12: the removed moment: %', (select to_jsonb(m) from public.moments m where m.id = v_m_pull);
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.like_moment(%L::uuid)', v_m_pull));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 12: a removed moment was liked: %', v_result;
  end if;
  passed := passed || 'a report has one target; the first open one pulls a live moment into review (logged, in the queue); restore dismisses the reports; remove needs a reason and hides it for good; no client calls them'::text;

  -- 13. delete_my_data: the caller's likes and shares on moments, its moments (with their jobs) and its opens, counted.
  v_result := pg_temp.call(v_admin, b, false, 'select public.delete_my_data()');
  if (v_result ->> 'moments')::integer is distinct from 1 or (v_result ->> 'moment_likes')::integer is distinct from 1 or v_result ->> 'milestones' is null then
    raise exception 'FAIL 13: delete_my_data answered %', v_result;
  end if;
  if exists (select 1 from public.moments m where m.user_id = b) or exists (select 1 from private.moment_jobs j where j.user_id = b)
    or exists (select 1 from public.moment_likes x where x.user_id = b) or exists (select 1 from public.moment_shares x where x.user_id = b)
    or exists (select 1 from private.moment_opens o where o.user_id = b) then
    raise exception 'FAIL 13: Ben''s moments, likes, shares or opens outlived delete_my_data';
  end if;
  passed := passed || 'delete_my_data takes the caller''s moments (jobs with them), its likes and shares on moments and its opens, and counts them'::text;

  raise exception 'PASS: all % moment checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
