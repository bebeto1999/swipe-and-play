-- Teasers, more (20261210120000_teasers_more.sql, Part 3 of docs/home-b-and-teasers.md): suggested teasers for new players
-- in public.home_teasers, and teasers made from a video imported from the phone (public.open_teaser's source and sound,
-- public.teasers.source and clip_sound, public.claim_teaser's answer). Run in the SQL editor of project snlqgkthdmxovzfccoko
-- (live: only with the owner's go) AFTER the migration, where Parts 1 and 2 (20261210100000_home_shelves.sql and
-- 20261210110000_teasers.sql) are already applied. Written with the migration, NOT RUN yet (no Postgres on the building
-- PC): paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then, once the
-- owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin. The live tables hold real rows (follows, teasers, plays, Rising creators): every
-- check reads only this test's own creators (fresh ids, handles sqltm_*), never a count of the whole table. For the length
-- of the block (rolled back with it) private.rank_config says rising_max 1, so Rio (100,000,000 plays this hour, far above
-- any real creator's week) is the only Rising creator, and teaser_suggest_max 1000 so every suggestion is listed.
--
-- The creators, each with one live teaser on a published game of their own: Ada (adult, 5,000 plays this week), Eli
-- (adult, 3,000), Kim (adult, no plays this week: their other game, in review, has 50,000 that do not count; the newest
-- teaser), Ned (adult, 1,000,000 plays 10 days ago: outside the 7 days; an older teaser), Rio (adult, Rising), Tia (a
-- teen, 9,000 plays), Una (no band known, 8,000 plays) and Hal (held). The players: Gus (a guest), Zoe (an account
-- following nobody), Bo (follows 4: Ada, Una and two others), Max (follows 5), Lou (follows nobody; reported Kim's
-- teaser) and Ted (a teen following nobody). Checks: who is a new player (no session, a guest, an account following fewer
-- than teaser_suggest_until_follows, read from the table), the order (Rising, then by the week's plays, then the newest
-- teaser), never a teen's, an unknown band's, a held creator's or a reported teaser, never one's own, never a followed or
-- Rising creator twice, `suggested` true only on the suggested ones, the cap; then the upload's source and sound
-- (stored on the row, a run without its sound refused, an imported video's sound under 16 refused with hint "age", a teen's
-- import without its sound taken), the table's checks, and claim_teaser's two new answers. The block ALWAYS ends with an
-- error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL"
-- with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  u_ada uuid := gen_random_uuid();
  u_eli uuid := gen_random_uuid();
  u_kim uuid := gen_random_uuid();
  u_ned uuid := gen_random_uuid();
  u_rio uuid := gen_random_uuid();
  u_tia uuid := gen_random_uuid();
  u_una uuid := gen_random_uuid();
  u_hal uuid := gen_random_uuid();
  u_gus uuid := gen_random_uuid();
  u_zoe uuid := gen_random_uuid();
  u_bo uuid := gen_random_uuid();
  u_max uuid := gen_random_uuid();
  u_lou uuid := gen_random_uuid();
  u_ted uuid := gen_random_uuid();
  v_t_ada uuid := gen_random_uuid();
  v_t_eli uuid := gen_random_uuid();
  v_t_kim uuid := gen_random_uuid();
  v_t_ned uuid := gen_random_uuid();
  v_t_rio uuid := gen_random_uuid();
  v_t_tia uuid := gen_random_uuid();
  v_t_una uuid := gen_random_uuid();
  v_t_hal uuid := gen_random_uuid();
  v_ti_sound uuid;
  v_ti_quiet uuid;
  v_ti_run uuid;
  v_ti_teen uuid;
  v_ti_teen_run uuid;
  v_result jsonb;
  v_home jsonb;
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
  -- The upload function's facts, as Part 2 sends them, with p_extra on top (Part 3's source and sound).
  create function pg_temp.upload(p_game text, p_extra jsonb)
  returns jsonb language sql as $f$
    select jsonb_build_object('game', p_game, 'sticker', null, 'music', 'chill', 'corner', null, 'mirror', false,
      'consent', false, 'pieces', '[{"name":"clip","type":"video/mp4","bytes":900000}]'::jsonb, 'bytes', 1000000,
      'seal', repeat('ab', 32)) || coalesce(p_extra, '{}'::jsonb)
  $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_upload jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_teaser(%L, %L::jsonb)', p_secret, p_upload)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_teaser(%L, %L::uuid, %L::boolean)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce((select to_jsonb(c) from public.claim_teaser(%L) c), ''{"none":true}''::jsonb)', p_secret)) $f$;
  -- A teaser already live (as finish_teaser leaves it), passed at p_at.
  create function pg_temp.live(p_id uuid, p_user uuid, p_game text, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.teasers (id, user_id, game, sticker, music, video, poster, has_face, status, created_at, live_at, ends_at, video_bytes, poster_bytes, duration_ms)
    values (p_id, p_user, p_game, null, null, 'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', false, 'live', p_at - interval '5 minutes', p_at, p_at + interval '24 hours',
      900000, 40000, 12000)
    returning id
  $f$;
  -- The circles' read as one caller (null: no session); this test's creators in it (sqltm_*), in order; one creator; the
  -- handles of this test's creators marked suggested; the ids of a teaser list.
  create function pg_temp.home(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language sql as $f$
    select case when p_user is null then pg_temp.anon(p_admin, 'select public.home_teasers()') else pg_temp.call(p_admin, p_user, p_anonymous, 'select public.home_teasers()') end
  $f$;
  create function pg_temp.handles(p_home jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v #>> '{person,handle}' order by e.o), '{}'::text[])
    from jsonb_array_elements(p_home -> 'creators') with ordinality as e(v, o)
    where e.v #>> '{person,handle}' like 'sqltm\_%'
  $f$;
  create function pg_temp.suggested(p_home jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v #>> '{person,handle}' order by e.o), '{}'::text[])
    from jsonb_array_elements(p_home -> 'creators') with ordinality as e(v, o)
    where e.v #>> '{person,handle}' like 'sqltm\_%' and e.v ->> 'suggested' = 'true'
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
  -- Only Rio rises; every suggestion is listed (both rolled back with the block).
  update private.rank_config c set value = 1 where c.name = 'rising_max';
  update private.rank_config c set value = 1000 where c.name = 'teaser_suggest_max';
  if (select count(*) from private.rank_config c where c.name in ('teaser_suggest_until_follows', 'teaser_suggest_max', 'teaser_suggest_days')) <> 3
    or private.rank_setting('teaser_suggest_until_follows') <> 5 or private.rank_setting('teaser_suggest_days') <> 7 then
    raise exception 'FAIL 0: the three numbers of Part 3 are not in private.rank_config (5 and 7)';
  end if;
  passed := passed || 'the numbers are rows of private.rank_config'::text;

  -- The creators and players (no photo anywhere: profiles_adult_face forbids one on a teen's profile).
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (u_ada, false), (u_eli, false), (u_kim, false), (u_ned, false), (u_rio, false), (u_tia, false), (u_una, false),
    (u_hal, false), (u_gus, true), (u_zoe, false), (u_bo, false), (u_max, false), (u_lou, false), (u_ted, false)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ada, 'guestTmAda', 'account', 'adult', null, 'sqltm_ada', 'star-pink', 'visible', null, null, false),
    (u_eli, 'guestTmEli', 'account', 'adult', null, 'sqltm_eli', 'wave-pink', 'visible', null, null, false),
    (u_kim, 'guestTmKim', 'account', 'adult', null, 'sqltm_kim', 'note-ink', 'visible', null, null, false),
    (u_ned, 'guestTmNed', 'account', 'adult', null, 'sqltm_ned', 'bolt-lime', 'visible', null, null, false),
    (u_rio, 'guestTmRio', 'account', 'adult', null, 'sqltm_rio', 'moon-paper', 'visible', null, null, false),
    (u_tia, 'guestTmTia', 'account', 'teen', null, 'sqltm_tia', 'leaf-lime', 'visible', null, null, false),
    (u_una, 'guestTmUna', 'account', null, null, 'sqltm_una', 'star-pink', 'visible', null, null, false),
    (u_hal, 'guestTmHal', 'account', 'adult', null, 'sqltm_hal', 'wave-pink', 'review', null, null, false),
    (u_gus, 'guestTmGus', 'anon', 'adult', null, null, null, 'visible', null, null, false),
    (u_zoe, 'guestTmZoe', 'account', 'adult', null, 'sqltm_zoe', 'note-ink', 'visible', null, null, false),
    (u_bo, 'guestTmBo', 'account', 'adult', null, 'sqltm_bo', 'bolt-lime', 'visible', null, null, false),
    (u_max, 'guestTmMax', 'account', 'adult', null, 'sqltm_max', 'moon-paper', 'visible', null, null, false),
    (u_lou, 'guestTmLou', 'account', 'adult', null, 'sqltm_lou', 'leaf-lime', 'visible', null, null, false),
    (u_ted, 'guestTmTed', 'account', 'teen', null, 'sqltm_ted', 'star-pink', 'visible', null, null, false);

  -- The games, a month old, each published by its creator (Hal's hidden with them; Kim's second one in review).
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, v.hidden, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.who,
    now() - interval '30 days', now() - interval '30 days'
  from (values ('sqltm-ada', 'More Ada', 'sqltm_ada', u_ada, false), ('sqltm-eli', 'More Eli', 'sqltm_eli', u_eli, false),
    ('sqltm-kim', 'More Kim', 'sqltm_kim', u_kim, false), ('sqltm-kim2', 'More Kim Two', 'sqltm_kim', u_kim, false),
    ('sqltm-ned', 'More Ned', 'sqltm_ned', u_ned, false), ('sqltm-rio', 'More Rio', 'sqltm_rio', u_rio, false),
    ('sqltm-tia', 'More Tia', 'sqltm_tia', u_tia, false), ('sqltm-una', 'More Una', 'sqltm_una', u_una, false),
    ('sqltm-hal', 'More Hal', 'sqltm_hal', u_hal, true)) as v(id, title, handle, who, hidden);
  update public.games x set status = 'review' where x.id = 'sqltm-kim2';
  -- The plays (event_hourly, one row per game and hour).
  insert into public.event_hourly (game, hour, plays, events)
  values ('sqltm-rio', date_trunc('hour', now()), 100000000, 100000000),
    ('sqltm-ada', date_trunc('hour', now()) - interval '1 day', 5000, 5000),
    ('sqltm-eli', date_trunc('hour', now()) - interval '2 days', 3000, 3000),
    ('sqltm-kim2', date_trunc('hour', now()), 50000, 50000),
    ('sqltm-ned', date_trunc('hour', now()) - interval '10 days', 1000000, 1000000),
    ('sqltm-tia', date_trunc('hour', now()), 9000, 9000),
    ('sqltm-una', date_trunc('hour', now()), 8000, 8000),
    ('sqltm-hal', date_trunc('hour', now()), 7000, 7000);
  -- The follows, a month ago (no follow of the test is a "new follower" of the Rising list).
  insert into public.follows (user_id, creator, created_at)
  values (u_bo, 'sqltm_ada', now() - interval '30 days'), (u_bo, 'sqltm_una', now() - interval '30 days'),
    (u_bo, 'sqltm_x1', now() - interval '30 days'), (u_bo, 'sqltm_x2', now() - interval '30 days'),
    (u_max, 'sqltm_x1', now() - interval '30 days'), (u_max, 'sqltm_x2', now() - interval '30 days'),
    (u_max, 'sqltm_x3', now() - interval '30 days'), (u_max, 'sqltm_x4', now() - interval '30 days'),
    (u_max, 'sqltm_x5', now() - interval '30 days');
  -- The live teasers.
  perform pg_temp.live(v_t_ada, u_ada, 'sqltm-ada', now() - interval '3 hours');
  perform pg_temp.live(v_t_eli, u_eli, 'sqltm-eli', now() - interval '2 hours');
  perform pg_temp.live(v_t_kim, u_kim, 'sqltm-kim', now() - interval '1 hour');
  perform pg_temp.live(v_t_ned, u_ned, 'sqltm-ned', now() - interval '5 hours');
  perform pg_temp.live(v_t_rio, u_rio, 'sqltm-rio', now() - interval '4 hours');
  perform pg_temp.live(v_t_tia, u_tia, 'sqltm-tia', now() - interval '20 minutes');
  perform pg_temp.live(v_t_una, u_una, 'sqltm-una', now() - interval '30 minutes');
  perform pg_temp.live(v_t_hal, u_hal, 'sqltm-hal', now() - interval '10 minutes');
  -- Lou reported Kim's teaser before (the review upheld it): never suggested to Lou, still to others.
  insert into public.reports (id, reporter, teaser, reason, status) values ('sqltmRep0', u_lou, v_t_kim, 'other', 'upheld');

  -- 1. No session and a guest are new players: Rio (Rising) first, then the suggested creators by the week's plays (Ada,
  --    Eli), then the newest teaser (Kim, then Ned, whose plays are older than the week); never Tia (a teen), Una (no band
  --    known) or Hal (held), whatever their plays.
  for v_case in select * from (values ('no session', null::uuid, false), ('a guest', u_gus, true)) as q(who, id, anonymous) loop
    v_home := pg_temp.home(v_admin, v_case.id, v_case.anonymous);
    if v_home ? 'code' then
      raise exception 'FAIL 1: % could not read the circles: %', v_case.who, v_home;
    end if;
    if pg_temp.handles(v_home) is distinct from array['sqltm_rio', 'sqltm_ada', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
      raise exception 'FAIL 1: % sees % (wanted Rio, then Ada, Eli, Kim, Ned)', v_case.who, pg_temp.handles(v_home);
    end if;
    if pg_temp.suggested(v_home) is distinct from array['sqltm_ada', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
      raise exception 'FAIL 1: % has % marked suggested', v_case.who, pg_temp.suggested(v_home);
    end if;
    v_one := pg_temp.creator(v_home, 'sqltm_ada');
    if v_one ->> 'followed' is distinct from 'false' or v_one ->> 'rising' is distinct from 'false' or v_one ->> 'suggested' is distinct from 'true'
      or v_one #>> '{person,adult}' is distinct from 'true' or pg_temp.ids(v_one -> 'teasers') is distinct from array[v_t_ada::text] then
      raise exception 'FAIL 1: Ada suggested to %: %', v_case.who, v_one;
    end if;
    v_one := pg_temp.creator(v_home, 'sqltm_rio');
    if v_one ->> 'rising' is distinct from 'true' or v_one ->> 'suggested' is distinct from 'false' then
      raise exception 'FAIL 1: Rio (Rising) for %: %', v_case.who, v_one;
    end if;
    for v_text in select unnest(array[v_t_tia::text, v_t_una::text, v_t_hal::text]) loop
      if v_home::text like '%' || v_text || '%' then
        raise exception 'FAIL 1: % sees a teen''s, an unknown band''s or a held creator''s teaser (%)', v_case.who, v_text;
      end if;
    end loop;
  end loop;
  passed := passed || 'no session and a guest: Rising first, then suggested by the week''s plays, then the newest teaser; never a teen, an unknown band or a held creator'::text;

  -- 2. An account following nobody, and one following 4 (Ada and Una among them): new players. Bo's followed creators come
  --    first (Una's newer teaser, then Ada's: Una shows to their followers, as before), then Rio, then the suggested ones
  --    without Ada; nobody is listed twice. A teen following nobody is a new player too (suggestions are 16 and over).
  v_home := pg_temp.home(v_admin, u_zoe, false);
  if v_home ? 'code' or pg_temp.handles(v_home) is distinct from array['sqltm_rio', 'sqltm_ada', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned']
    or pg_temp.suggested(v_home) is distinct from array['sqltm_ada', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
    raise exception 'FAIL 2: Zoe (following nobody) sees %: %', pg_temp.handles(v_home), v_home;
  end if;
  v_home := pg_temp.home(v_admin, u_ted, false);
  if v_home ? 'code' or pg_temp.suggested(v_home) is distinct from array['sqltm_ada', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
    raise exception 'FAIL 2: Ted (a teen following nobody) has % suggested: %', pg_temp.suggested(v_home), v_home;
  end if;
  v_home := pg_temp.home(v_admin, u_bo, false);
  if v_home ? 'code' or pg_temp.handles(v_home) is distinct from array['sqltm_una', 'sqltm_ada', 'sqltm_rio', 'sqltm_eli', 'sqltm_kim', 'sqltm_ned']
    or pg_temp.suggested(v_home) is distinct from array['sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
    raise exception 'FAIL 2: Bo (following 4) sees % with % suggested', pg_temp.handles(v_home), pg_temp.suggested(v_home);
  end if;
  v_one := pg_temp.creator(v_home, 'sqltm_ada');
  if v_one ->> 'followed' is distinct from 'true' or v_one ->> 'suggested' is distinct from 'false' then
    raise exception 'FAIL 2: Ada, followed by Bo: %', v_one;
  end if;
  v_one := pg_temp.creator(v_home, 'sqltm_una');
  if v_one ->> 'followed' is distinct from 'true' or v_one ->> 'suggested' is distinct from 'false' or v_one #>> '{person,adult}' is distinct from 'false' then
    raise exception 'FAIL 2: Una, followed by Bo: %', v_one;
  end if;
  if (select count(*) from jsonb_array_elements(v_home -> 'creators') e(v) group by e.v #>> '{person,handle}' order by count(*) desc limit 1) > 1 then
    raise exception 'FAIL 2: a creator is listed twice for Bo: %', pg_temp.handles(v_home);
  end if;
  passed := passed || 'an account following fewer than 5 (a teen too): suggestions after its followed and Rising creators, nobody twice'::text;

  -- 3. An account following 5 is not new: no suggestion at all (Rio still Rising). The number is read from the table: at
  --    4, Bo (following 4) gets none either; back at 5 Bo does.
  v_home := pg_temp.home(v_admin, u_max, false);
  if v_home ? 'code' or pg_temp.handles(v_home) is distinct from array['sqltm_rio']
    or exists (select 1 from jsonb_array_elements(v_home -> 'creators') e(v) where e.v ->> 'suggested' = 'true') then
    raise exception 'FAIL 3: Max (following 5) sees % with suggestions: %', pg_temp.handles(v_home), v_home;
  end if;
  update private.rank_config c set value = 4 where c.name = 'teaser_suggest_until_follows';
  v_home := pg_temp.home(v_admin, u_bo, false);
  if v_home ? 'code' or pg_temp.handles(v_home) is distinct from array['sqltm_una', 'sqltm_ada', 'sqltm_rio']
    or exists (select 1 from jsonb_array_elements(v_home -> 'creators') e(v) where e.v ->> 'suggested' = 'true') then
    raise exception 'FAIL 3: Bo (following 4, the line at 4) sees %', pg_temp.handles(v_home);
  end if;
  update private.rank_config c set value = 5 where c.name = 'teaser_suggest_until_follows';
  v_home := pg_temp.home(v_admin, u_bo, false);
  if pg_temp.suggested(v_home) is distinct from array['sqltm_eli', 'sqltm_kim', 'sqltm_ned'] then
    raise exception 'FAIL 3: Bo (following 4, the line back at 5) has % suggested', pg_temp.suggested(v_home);
  end if;
  passed := passed || 'following 5 or more: no suggestions; the line is teaser_suggest_until_follows'::text;

  -- 4. Never a teaser the caller reported (Kim's, to Lou; still suggested to others), never one's own (Ada's are Ada's own).
  v_home := pg_temp.home(v_admin, u_lou, false);
  if v_home ? 'code' or pg_temp.suggested(v_home) is distinct from array['sqltm_ada', 'sqltm_eli', 'sqltm_ned'] or v_home::text like '%' || v_t_kim::text || '%' then
    raise exception 'FAIL 4: Lou (reported Kim''s teaser) has % suggested', pg_temp.suggested(v_home);
  end if;
  v_home := pg_temp.home(v_admin, u_ada, false);
  if v_home ? 'code' or pg_temp.suggested(v_home) is distinct from array['sqltm_eli', 'sqltm_kim', 'sqltm_ned']
    or pg_temp.ids(v_home -> 'mine') is distinct from array[v_t_ada::text] then
    raise exception 'FAIL 4: Ada''s own read: mine % and suggested %', pg_temp.ids(v_home -> 'mine'), pg_temp.suggested(v_home);
  end if;
  passed := passed || 'never a teaser the caller reported, never the caller''s own'::text;

  -- 5. At most teaser_suggest_max suggested creators (counted over the whole list: real creators may be among them); 0: none.
  update private.rank_config c set value = 2 where c.name = 'teaser_suggest_max';
  v_home := pg_temp.home(v_admin, null, false);
  select count(*) into v_n from jsonb_array_elements(v_home -> 'creators') e(v) where e.v ->> 'suggested' = 'true';
  if v_home ? 'code' or v_n <> 2 then
    raise exception 'FAIL 5: % suggested creators at teaser_suggest_max 2', v_n;
  end if;
  update private.rank_config c set value = 0 where c.name = 'teaser_suggest_max';
  v_home := pg_temp.home(v_admin, null, false);
  select count(*) into v_n from jsonb_array_elements(v_home -> 'creators') e(v) where e.v ->> 'suggested' = 'true';
  if v_home ? 'code' or v_n <> 0 or pg_temp.handles(v_home) is distinct from array['sqltm_rio'] then
    raise exception 'FAIL 5: % suggested creators at teaser_suggest_max 0 (%)', v_n, pg_temp.handles(v_home);
  end if;
  update private.rank_config c set value = 1000 where c.name = 'teaser_suggest_max';
  passed := passed || 'at most teaser_suggest_max'::text;

  -- 6. The upload's source and sound. Ada (16 and over): an import with its sound, one without (none said: taken out), a
  --    run as Part 2 sends it (none said: a run with its sound); refused before anything is stored: a run without its sound,
  --    a source not ours, a sound not a boolean.
  v_result := pg_temp.open(v_admin, u_ada, v_secret, pg_temp.upload('sqltm-ada', '{"source":"import","sound":true}'::jsonb));
  if v_result ? 'code' or v_result ->> 'status' is distinct from 'uploading' then
    raise exception 'FAIL 6: Ada could not open an import with its sound: %', v_result;
  end if;
  v_ti_sound := (v_result ->> 'id')::uuid;
  v_result := pg_temp.open(v_admin, u_ada, v_secret, pg_temp.upload('sqltm-ada', '{"source":"import"}'::jsonb));
  if v_result ? 'code' then
    raise exception 'FAIL 6: Ada could not open an import without its sound: %', v_result;
  end if;
  v_ti_quiet := (v_result ->> 'id')::uuid;
  v_result := pg_temp.open(v_admin, u_ada, v_secret, pg_temp.upload('sqltm-ada', null));
  if v_result ? 'code' then
    raise exception 'FAIL 6: Ada could not open a run as Part 2 sends it: %', v_result;
  end if;
  v_ti_run := (v_result ->> 'id')::uuid;
  if not exists (select 1 from public.teasers t where t.id = v_ti_sound and t.source = 'import' and t.clip_sound and t.status = 'uploading')
    or not exists (select 1 from public.teasers t where t.id = v_ti_quiet and t.source = 'import' and not t.clip_sound)
    or not exists (select 1 from public.teasers t where t.id = v_ti_run and t.source = 'run' and t.clip_sound) then
    raise exception 'FAIL 6: the rows read %', (select jsonb_agg(jsonb_build_object('id', t.id, 'source', t.source, 'sound', t.clip_sound)) from public.teasers t where t.id in (v_ti_sound, v_ti_quiet, v_ti_run));
  end if;
  for v_case in select * from (values ('a run without its sound', '{"source":"run","sound":false}'),
      ('a run without its sound, none said', '{"sound":false}'), ('a source not ours', '{"source":"camera"}'),
      ('a source not a string', '{"source":1}'), ('a sound not a boolean', '{"source":"import","sound":"yes"}')) as q(what, extra) loop
    v_result := pg_temp.open(v_admin, u_eli, v_secret, pg_temp.upload('sqltm-eli', v_case.extra::jsonb));
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 6: % was not refused as a broken upload: %', v_case.what, v_result;
    end if;
  end loop;
  if exists (select 1 from public.teasers t where t.user_id = u_eli and t.status = 'uploading') then
    raise exception 'FAIL 6: a refused upload left a teaser';
  end if;
  passed := passed || 'an import with or without its sound and a run as before are stored with their source and sound; a run without its sound, a source not ours, a sound not a boolean refused'::text;

  -- 7. Under 16: an imported video's own sound refused (42501, hint "age"; nothing stored, nothing counted), the same video
  --    without its sound taken; a run as before.
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload('sqltm-tia', '{"source":"import","sound":true}'::jsonb));
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'hint' is distinct from 'age' then
    raise exception 'FAIL 7: a teen''s import with its sound was not refused for age: %', v_result;
  end if;
  if exists (select 1 from public.teasers t where t.user_id = u_tia and t.status = 'uploading')
    or exists (select 1 from private.teaser_opens o where o.user_id = u_tia) then
    raise exception 'FAIL 7: the refused import left a teaser or an open';
  end if;
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload('sqltm-tia', '{"source":"import","sound":false}'::jsonb));
  if v_result ? 'code' then
    raise exception 'FAIL 7: a teen''s import without its sound was refused: %', v_result;
  end if;
  v_ti_teen := (v_result ->> 'id')::uuid;
  v_result := pg_temp.open(v_admin, u_tia, v_secret, pg_temp.upload('sqltm-tia', null));
  if v_result ? 'code' then
    raise exception 'FAIL 7: a teen''s run was refused: %', v_result;
  end if;
  v_ti_teen_run := (v_result ->> 'id')::uuid;
  if not exists (select 1 from public.teasers t where t.id = v_ti_teen and t.source = 'import' and not t.clip_sound)
    or not exists (select 1 from public.teasers t where t.id = v_ti_teen_run and t.source = 'run' and t.clip_sound) then
    raise exception 'FAIL 7: the teen''s rows read %', (select jsonb_agg(jsonb_build_object('id', t.id, 'source', t.source, 'sound', t.clip_sound)) from public.teasers t where t.user_id = u_tia);
  end if;
  passed := passed || 'under 16: an imported video''s sound refused for age, the video without it taken, a run as before'::text;

  -- 8. The table's checks, whoever writes: a source from the list; a run keeps its sound.
  begin
    update public.teasers t set source = 'camera' where t.id = v_ti_sound;
    raise exception 'FAIL 8: a source not in the list was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_source_known' then
      raise exception 'FAIL 8: a source not in the list was refused by % (wanted teasers_source_known)', v_text;
    end if;
  end;
  begin
    update public.teasers t set clip_sound = false where t.id = v_ti_run;
    raise exception 'FAIL 8: a run without its sound was stored' using errcode = 'P0001';
  exception when check_violation then
    get stacked diagnostics v_text = constraint_name;
    if v_text is distinct from 'teasers_run_keeps_sound' then
      raise exception 'FAIL 8: a run without its sound was refused by % (wanted teasers_run_keeps_sound)', v_text;
    end if;
  end;
  if not exists (select 1 from public.teasers t where t.id = v_t_ada and t.source = 'run' and t.clip_sound) then
    raise exception 'FAIL 8: a teaser written without the two facts is not a run with its sound';
  end if;
  passed := passed || 'the table keeps the source in the list and a run''s sound; a row without them is a run with its sound'::text;

  -- 9. The review job's claim answers the source and the sound (the queue may hold real jobs ahead of this one: claimed in
  --    turn, all rolled back).
  v_result := pg_temp.close(v_admin, u_tia, v_secret, v_ti_teen, true);
  if v_result ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL 9: the teen''s import was not queued: %', v_result;
  end if;
  v_n := 0;
  loop
    v_n := v_n + 1;
    v_result := pg_temp.claim(v_admin, v_job);
    exit when v_result ? 'code' or v_result ? 'none' or v_result ->> 'id' = v_ti_teen::text or v_n >= 500;
  end loop;
  if v_result ->> 'id' is distinct from v_ti_teen::text or v_result ->> 'source' is distinct from 'import'
    or v_result ->> 'clip_sound' is distinct from 'false' or v_result ->> 'band' is distinct from 'teen' then
    raise exception 'FAIL 9: the claim answered % (after % claims)', v_result, v_n;
  end if;
  passed := passed || 'the review job''s claim answers source and clip_sound'::text;

  raise exception 'PASS: all % checks of suggested and imported teasers held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
