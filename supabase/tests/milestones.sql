-- Faces and creator milestones (20261210080000_milestones.sql, part 4b: the holder's, the week's and the comment authors'
-- photo by the teen rule and the owner's badge; private.creator_milestones, recorded by the triggers on event_hourly and
-- follows; my_creator_activity's milestone rows; delete_my_data). Run in the SQL editor after the migrations, that one last
-- (it needs every 20261210 file before it). Written with the migration, NOT RUN yet: paste the migration and this file as
-- ONE query first (the closing error rolls both back, a dry run), then, once the owner says go, the migration alone and
-- this file after it.
--
-- One DO block, as the editor's admin: it makes adult accounts (Ana, with a screened photo and the badge, the creator of
-- three games; Ben, with a photo, the creator of a game; Cy, no photo, the creator of a game and a reader of comments), a
-- teen (Tia, with a game of her own, the badge, and no photo, which the teen rule refuses on her row), a guest who
-- declared 16 and over (Gus, an anonymous session), 101 followers' accounts and a house game with no player creator; then
-- writes the hourly counts and the follows as the aggregation job and the players do, and calls the functions AS those
-- players (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a session ("anon"),
-- checking: no client reads the milestones or calls their helpers; a game's plays crossing 100, 1,000 and 10,000 are
-- recorded once each, on an insert, the job's upsert and an update, for a teen's game too, never for a house game or a
-- held one; followers crossing 100 recorded once, accounts only, a house handle or a handle nobody holds changing
-- nothing; my_creator_activity's milestone rows (a held game's left out); the faces of records_for, the week's places,
-- the comment thread and the activity's record and crown rows (a photo only for an adult, the badge for everyone);
-- delete_my_data takes the caller's milestones and leaves others'. The block ALWAYS ends with an error on purpose, so
-- nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one
-- that did not.
--
-- Mind the order: a call that writes is its own statement (v := f(...); or an insert) before any IF that reads the tables
-- it wrote.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  gu uuid := gen_random_uuid();
  v_fans uuid[] := array(select gen_random_uuid() from generate_series(1, 101));
  v_pa text;
  v_pb text;
  v_hour timestamptz := date_trunc('hour', now());
  v_week date := private.crown_week(now());
  v_house text;
  v_claim bigint;
  v_claim2 bigint;
  v_comment bigint;
  v_comment2 bigint;
  v_result jsonb;
  v_rows jsonb;
  v_case record;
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
  -- One creator's steps of one kind (and game: null for followers), in order.
  create function pg_temp.steps(p_user uuid, p_kind text, p_game text)
  returns integer[] language sql as $f$
    select coalesce(array_agg(m.step order by m.step), '{}'::integer[]) from private.creator_milestones m
    where m.user_id = p_user and m.kind = p_kind and m.game is not distinct from p_game
  $f$;
  -- The milestone rows of an activity answer, as {m, s, g, t}, in order.
  create function pg_temp.milestones(p_activity jsonb)
  returns jsonb language sql as $f$
    select coalesce(jsonb_agg(jsonb_build_object('m', e ->> 'milestone', 's', (e ->> 'step')::integer, 'g', e ->> 'game', 't', e ->> 'title')
      order by e ->> 'milestone', e ->> 'game', (e ->> 'step')::integer), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_activity) = 'array' then p_activity else '[]'::jsonb end) e
    where e ->> 'kind' = 'milestone'
  $f$;

  -- The players.
  v_pa := 'photos/' || a::text || '/' || encode(sha256(convert_to('sqlms-ana-photo', 'UTF8')), 'hex') || '.webp';
  v_pb := 'photos/' || b::text || '/' || encode(sha256(convert_to('sqlms-ben-photo', 'UTF8')), 'hex') || '.webp';
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (t, false), (gu, true)) as v(id, anon);
  insert into auth.users (id, aud, role, is_anonymous) select f, 'authenticated', 'authenticated', false from unnest(v_fans) as f;
  -- Tia has no photo: the profiles_adult_face check (profiles_social) refuses a photo on a teen's row, so the reads
  -- below prove a teen's photo field comes back null and her badge still shows.
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (a, 'guestMsA', 'account', 'adult', null, 'sqlms_ana', 'star-pink', 'visible', v_pa, 'Ana Sqlms', true),
    (b, 'guestMsB', 'account', 'adult', null, 'sqlms_ben', 'wave-pink', 'visible', v_pb, null, false),
    (c, 'guestMsC', 'account', 'adult', null, 'sqlms_cy', 'bolt-lime', 'visible', null, null, false),
    (t, 'guestMsT', 'account', 'teen', null, 'sqlms_tia', 'note-ink', 'visible', null, null, true),
    (gu, 'guestMsG', 'anon', 'adult', null, null, null, 'visible', null, null, false);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, creator_status)
  select f, 'guestMsF' || o, 'account', 'adult', null, 'visible' from unnest(v_fans) with ordinality as x(f, o);
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, v.hidden, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.owner
  from (values ('sqlms-ana', 'Ana Hop', 'sqlms_ana', a, false), ('sqlms-ana2', 'Ana Two', 'sqlms_ana', a, false), ('sqlms-hid', 'Ana Held', 'sqlms_ana', a, true),
    ('sqlms-ben', 'Ben Hop', 'sqlms_ben', b, false), ('sqlms-cy', 'Cy Hop', 'sqlms_cy', c, false), ('sqlms-tia', 'Tia Hop', 'sqlms_tia', t, false)) as v(id, title, handle, owner, hidden);
  select h.handle into v_house from private.house_creators h order by h.handle limit 1;
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status)
  values ('sqlms-house', 'submitted', 'html5', 'House Hop', 'Swipe And Play', v_house, 'runner', '{}', 'short', '/builds/sqlms-house/', 'published');

  -- 1. No client reads the milestones or calls their helpers (the private schema: 42501).
  for v_case in select * from (values ('select to_jsonb(count(*)) from private.creator_milestones'),
    (format('select to_jsonb(private.record_milestones(%L, %L, %L, 500))', a, 'plays', 'sqlms-ana')),
    ('select to_jsonb(private.milestones_from_plays())'), ('select to_jsonb(private.milestones_from_follow())')) as q(stmt) loop
    if pg_temp.call(v_admin, a, false, v_case.stmt) ->> 'code' is distinct from '42501' or pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a client ran %: %', v_case.stmt, pg_temp.call(v_admin, a, false, v_case.stmt);
    end if;
  end loop;
  passed := passed || 'no client reads private.creator_milestones or calls record_milestones or the trigger functions (42501)'::text;

  -- 2. Plays, as the hourly job writes them: an insert of new hours.
  insert into public.event_hourly (game, hour, plays)
  values ('sqlms-ana', v_hour, 150), ('sqlms-ana2', v_hour, 100), ('sqlms-tia', v_hour, 120), ('sqlms-hid', v_hour, 5000), ('sqlms-house', v_hour, 5000), ('sqlms-ben', v_hour, 99);
  if pg_temp.steps(a, 'plays', 'sqlms-ana') <> '{100}' or pg_temp.steps(a, 'plays', 'sqlms-ana2') <> '{100}' or pg_temp.steps(t, 'plays', 'sqlms-tia') <> '{100}'
    or pg_temp.steps(b, 'plays', 'sqlms-ben') <> '{}' or pg_temp.steps(a, 'plays', 'sqlms-hid') <> '{}'
    or exists (select 1 from private.creator_milestones m where m.game = 'sqlms-house') then
    raise exception 'FAIL 2: after the insert the plays steps read ana %, ana2 %, tia %, ben %, held %, house %', pg_temp.steps(a, 'plays', 'sqlms-ana'),
      pg_temp.steps(a, 'plays', 'sqlms-ana2'), pg_temp.steps(t, 'plays', 'sqlms-tia'), pg_temp.steps(b, 'plays', 'sqlms-ben'), pg_temp.steps(a, 'plays', 'sqlms-hid'),
      (select array_agg(m.step) from private.creator_milestones m where m.game = 'sqlms-house');
  end if;
  passed := passed || 'an insert into event_hourly records 100 plays for a player''s game (a teen''s too) once its total reaches it, nothing under 100, nothing for a held game or a house game'::text;

  -- 3. The job's own form (insert ... on conflict do update: the update trigger), then a plain update and a new hour.
  insert into public.event_hourly as h (game, hour, plays) values ('sqlms-ana', v_hour, 900), ('sqlms-ben', v_hour, 1)
  on conflict (game, hour) do update set plays = h.plays + excluded.plays;
  if pg_temp.steps(a, 'plays', 'sqlms-ana') <> '{100,1000}' or pg_temp.steps(b, 'plays', 'sqlms-ben') <> '{100}' then
    raise exception 'FAIL 3: after the upsert the plays steps read ana %, ben %', pg_temp.steps(a, 'plays', 'sqlms-ana'), pg_temp.steps(b, 'plays', 'sqlms-ben');
  end if;
  update public.event_hourly set plays = plays + 9000 where game = 'sqlms-ana' and hour = v_hour;
  insert into public.event_hourly (game, hour, plays) values ('sqlms-ana', v_hour - interval '1 hour', 5);
  if pg_temp.steps(a, 'plays', 'sqlms-ana') <> '{100,1000,10000}'
    or (select count(*) from private.creator_milestones m where m.user_id = a and m.game = 'sqlms-ana') <> 3 then
    raise exception 'FAIL 3: after the update the plays steps read %', pg_temp.steps(a, 'plays', 'sqlms-ana');
  end if;
  passed := passed || 'the job''s upsert and an update cross 1,000 and 10,000 (the game''s total over every hour), each step once'::text;

  -- 4. Followers: 99 accounts and a guest are not 100 followers; the 100th account is; the 101st adds nothing.
  insert into public.follows (user_id, creator) select f, 'sqlms_ana' from unnest(v_fans[1:99]) as f;
  insert into public.follows (user_id, creator) values (gu, 'sqlms_ana');
  if pg_temp.steps(a, 'followers', null) <> '{}' then
    raise exception 'FAIL 4: 99 accounts and a guest made %', pg_temp.steps(a, 'followers', null);
  end if;
  insert into public.follows (user_id, creator) values (v_fans[100], 'sqlms_ana');
  if pg_temp.steps(a, 'followers', null) <> '{100}' then
    raise exception 'FAIL 4: the 100th account made %', pg_temp.steps(a, 'followers', null);
  end if;
  insert into public.follows (user_id, creator) values (v_fans[101], 'sqlms_ana');
  insert into public.follows (user_id, creator) values (v_fans[1], v_house);
  insert into public.follows (user_id, creator) values (v_fans[1], 'sqlms_nobody');
  if (select count(*) from private.creator_milestones m where m.user_id = a and m.kind = 'followers') <> 1
    or exists (select 1 from private.creator_milestones m where m.user_id = a and m.kind = 'followers' and m.game is not null)
    or not exists (select 1 from public.follows f where f.user_id = v_fans[1] and f.creator = 'sqlms_nobody') then
    raise exception 'FAIL 4: after the 101st follow the followers rows read %', (select jsonb_agg(to_jsonb(m)) from private.creator_milestones m where m.user_id = a and m.kind = 'followers');
  end if;
  passed := passed || 'followers reaching 100 are recorded once (accounts only, no game); the 101st, a house handle and a handle nobody holds change nothing and the follows stay'::text;

  -- 5. The activity: Ana's milestones (her held game's left out), Tia's own, none without a session.
  update public.games set creator_hidden = true where id = 'sqlms-ana2';
  v_result := pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(100)');
  if pg_temp.milestones(v_result) <> jsonb_build_array(
      jsonb_build_object('m', 'followers'::text, 's', 100, 'g', null::text, 't', null::text),
      jsonb_build_object('m', 'plays'::text, 's', 100, 'g', 'sqlms-ana'::text, 't', 'Ana Hop'::text),
      jsonb_build_object('m', 'plays'::text, 's', 1000, 'g', 'sqlms-ana'::text, 't', 'Ana Hop'::text),
      jsonb_build_object('m', 'plays'::text, 's', 10000, 'g', 'sqlms-ana'::text, 't', 'Ana Hop'::text))
    or exists (select 1 from jsonb_array_elements(v_result) e where e ->> 'kind' = 'milestone' and not (e ? 'at')) then
    raise exception 'FAIL 5: Ana''s activity read %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, t, false, 'select public.my_creator_activity(100)');
  if pg_temp.milestones(v_result) <> jsonb_build_array(jsonb_build_object('m', 'plays'::text, 's', 100, 'g', 'sqlms-tia'::text, 't', 'Tia Hop'::text)) then
    raise exception 'FAIL 5: Tia''s activity read %', v_result;
  end if;
  if pg_temp.anon(v_admin, 'select public.my_creator_activity(100)') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 5: a request without a session read an activity';
  end if;
  passed := passed || 'my_creator_activity lists the caller''s milestones (kind milestone: milestone, step, game and title for plays, null for followers, at), a teen''s too, never a held game''s; no session 42501'::text;

  -- 6. The faces: Ana (adult, photo, badge) holds the best on Ben's game and this week's crown there; Tia (teen, badge, no
  --    photo) holds the best on Cy's game and second place on Ben's week; Ana took the crown from Ben.
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (a, 'sqlms-ben', 420, 'record', now(), now()) returning id into v_claim;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlms-ben', a, 420, 20, v_claim, now());
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (t, 'sqlms-cy', 300, 'record', now(), now()) returning id into v_claim2;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlms-cy', t, 300, 20, v_claim2, now());
  insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values ('sqlms-ben', v_week, a, 420, 20, v_claim, now());
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (t, 'sqlms-ben', 200, 'week', now(), now()) returning id into v_claim2;
  insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values ('sqlms-ben', v_week, t, 200, 20, v_claim2, now());
  insert into public.crown_alerts (user_id, game, taker, claim, crown, at) values (b, 'sqlms-ben', a, v_claim, 'both', now());
  v_rows := pg_temp.anon(v_admin, 'select jsonb_agg(to_jsonb(r) order by r.game) from public.records_for(array[''sqlms-ben'', ''sqlms-cy'']::text[]) r');
  if v_rows -> 0 ->> 'game' is distinct from 'sqlms-ben' or v_rows -> 0 ->> 'handle' is distinct from 'sqlms_ana' or v_rows -> 0 ->> 'photo' is distinct from v_pa
    or v_rows -> 0 -> 'verified' is distinct from 'true'::jsonb
    or v_rows -> 1 ->> 'handle' is distinct from 'sqlms_tia' or v_rows -> 1 -> 'photo' is distinct from 'null'::jsonb or v_rows -> 1 -> 'verified' is distinct from 'true'::jsonb then
    raise exception 'FAIL 6: records_for read %', v_rows;
  end if;
  if v_rows -> 0 -> 'week' -> 'top' -> 0 ->> 'handle' is distinct from 'sqlms_ana' or v_rows -> 0 -> 'week' -> 'top' -> 0 ->> 'photo' is distinct from v_pa
    or v_rows -> 0 -> 'week' -> 'top' -> 0 -> 'verified' is distinct from 'true'::jsonb
    or v_rows -> 0 -> 'week' -> 'top' -> 1 ->> 'handle' is distinct from 'sqlms_tia' or v_rows -> 0 -> 'week' -> 'top' -> 1 -> 'photo' is distinct from 'null'::jsonb
    or v_rows -> 0 -> 'week' -> 'top' -> 1 -> 'verified' is distinct from 'true'::jsonb then
    raise exception 'FAIL 6: the week read %', v_rows -> 0 -> 'week';
  end if;
  if (select to_jsonb(h) from private.record_holder(t) h) -> 'photo' is distinct from 'null'::jsonb or (select h.photo from private.record_holder(a) h) is distinct from v_pa
    or (select h.verified from private.record_holder(c) h) is distinct from false or exists (select 1 from private.record_holder(gu) h) then
    raise exception 'FAIL 6: record_holder read Ana %, Tia %, Cy %', (select to_jsonb(h) from private.record_holder(a) h), (select to_jsonb(h) from private.record_holder(t) h), (select to_jsonb(h) from private.record_holder(c) h);
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.my_creator_activity(100)');
  if not exists (select 1 from jsonb_array_elements(v_result) e where e ->> 'kind' = 'record' and e ->> 'by_handle' = 'sqlms_ana' and e ->> 'by_avatar' = 'star-pink'
      and e ->> 'by_photo' = v_pa and e -> 'by_verified' = 'true'::jsonb)
    or not exists (select 1 from jsonb_array_elements(v_result) e where e ->> 'kind' = 'crown' and e ->> 'by_handle' = 'sqlms_ana' and e ->> 'by_photo' = v_pa
      and e -> 'by_verified' = 'true'::jsonb) then
    raise exception 'FAIL 6: Ben''s activity read %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, c, false, 'select public.my_creator_activity(100)');
  if not exists (select 1 from jsonb_array_elements(v_result) e where e ->> 'kind' = 'record' and e ->> 'by_handle' = 'sqlms_tia' and e -> 'by_photo' = 'null'::jsonb
      and e -> 'by_verified' = 'true'::jsonb) then
    raise exception 'FAIL 6: Cy''s activity read %', v_result;
  end if;
  passed := passed || 'records_for, the week''s places and the activity''s record and crown rows carry the holder''s photo for an adult only (a teen''s key never) and the badge for everyone'::text;

  -- 7. The comment thread: Ana's comment (Ben, the game's creator, liked it) and Tia's, as Cy reads them.
  insert into public.comments (game_id, author, author_handle, author_avatar, body, status, verdict)
  values ('sqlms-ben', a, 'sqlms_ana', 'star-pink', 'So good', 'visible', 'passed') returning id into v_comment;
  insert into public.comments (game_id, author, author_handle, author_avatar, body, status, verdict)
  values ('sqlms-ben', t, 'sqlms_tia', 'note-ink', 'Fun', 'visible', 'passed') returning id into v_comment2;
  insert into public.comment_likes (comment_id, user_id) values (v_comment, b);
  v_rows := pg_temp.call(v_admin, c, false, 'select jsonb_agg(to_jsonb(x) order by x.id) from public.comment_thread(''sqlms-ben'') x');
  if jsonb_typeof(v_rows) is distinct from 'array' or jsonb_array_length(v_rows) <> 2
    or v_rows -> 0 ->> 'handle' is distinct from 'sqlms_ana' or v_rows -> 0 ->> 'photo' is distinct from v_pa or v_rows -> 0 -> 'verified' is distinct from 'true'::jsonb
    or v_rows -> 0 -> 'by_creator' is distinct from 'true'::jsonb or v_rows -> 0 ->> 'creator_avatar' is distinct from 'wave-pink' or v_rows -> 0 ->> 'creator_photo' is distinct from v_pb
    or v_rows -> 1 ->> 'handle' is distinct from 'sqlms_tia' or v_rows -> 1 -> 'photo' is distinct from 'null'::jsonb or v_rows -> 1 -> 'verified' is distinct from 'true'::jsonb
    or v_rows -> 1 -> 'creator_photo' is distinct from 'null'::jsonb then
    raise exception 'FAIL 7: the thread read %', v_rows;
  end if;
  -- The thread's own rules stand: a teen, a guest and no session read nothing.
  if pg_temp.call(v_admin, t, false, 'select to_jsonb(count(*)) from public.comment_thread(''sqlms-ben'')') is distinct from '0'::jsonb
    or pg_temp.call(v_admin, gu, true, 'select to_jsonb(count(*)) from public.comment_thread(''sqlms-ben'')') is distinct from '0'::jsonb
    or pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.comment_thread(''sqlms-ben'')') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 7: the thread answered a teen, a guest or no session';
  end if;
  passed := passed || 'comment_thread carries each author''s photo (adults only), badge, and the creator''s photo beside a creator''s like; a teen and a guest read no rows, no session 42501'::text;

  -- 8. Delete my data: Ana's milestones (plays and followers) go; Tia's stay.
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if v_result ? 'code' or (v_result ->> 'milestones')::integer is distinct from 5 or exists (select 1 from private.creator_milestones m where m.user_id = a)
    or not exists (select 1 from private.creator_milestones m where m.user_id = t) then
    raise exception 'FAIL 8: delete_my_data gave %', v_result;
  end if;
  passed := passed || 'delete_my_data takes the caller''s milestones (its games'' and its followers'') and leaves other players'''::text;

  raise exception 'PASS: all % milestone and face checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
