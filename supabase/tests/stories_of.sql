-- Stories everywhere (20261216030000_stories_of.sql): public.stories_of(handles), the live stories of the people asked
-- for, for a face anywhere in the app. Run in the SQL editor of project snlqgkthdmxovzfccoko (live: only with the owner's
-- go): paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then, once the
-- owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin. The live tables hold real rows: every check reads only this test's own accounts
-- (fresh ids, handles sqlso_*), never a count of a whole table.
--
-- The accounts: Ana (16 and over: two live stories, one past its 24 hours, one removed), Tia (under 16: a live story,
-- and a live story with her face, which nobody may see), Hal (held: a live story nobody may see), Zed (16 and over,
-- follows Ana; his report on Ana's second story is one the owner already upheld, so the story stays live for the others),
-- Ben (16 and over, no story; in check 7 the first report on Ana's first story, which takes it out for everyone until
-- the owner looks), Zoe (16 and over, a live story; her handle sorts after fifty others in check 6). No photo on any
-- profile (profiles_adult_face forbids one under 16).
--
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  u_ana uuid := gen_random_uuid();
  u_tia uuid := gen_random_uuid();
  u_hal uuid := gen_random_uuid();
  u_zed uuid := gen_random_uuid();
  u_ben uuid := gen_random_uuid();
  u_zoe uuid := gen_random_uuid();
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_a_old uuid := gen_random_uuid();
  v_a_gone uuid := gen_random_uuid();
  v_t1 uuid := gen_random_uuid();
  v_t_face uuid := gen_random_uuid();
  v_h1 uuid := gen_random_uuid();
  v_z1 uuid := gen_random_uuid();
  v_result jsonb;
  v_one jsonb;
  v_many text[];
  passed text[] := '{}';
begin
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
  -- The read for some handles, as nobody (p_user null) or as a player.
  create function pg_temp.of(p_admin text, p_user uuid, p_handles text[])
  returns jsonb language sql as $f$
    select case when p_user is null then pg_temp.anon(p_admin, format('select public.stories_of(%L::text[])', p_handles))
      else pg_temp.call(p_admin, p_user, format('select public.stories_of(%L::text[])', p_handles)) end
  $f$;
  create function pg_temp.creator(p_read jsonb, p_handle text)
  returns jsonb language sql as $f$
    select e.v from jsonb_array_elements(p_read -> 'creators') as e(v) where e.v #>> '{person,handle}' = p_handle limit 1
  $f$;
  create function pg_temp.ids(p_creator jsonb)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.v ->> 'id' order by e.n), '{}') from jsonb_array_elements(coalesce(p_creator -> 'teasers', '[]'::jsonb)) with ordinality as e(v, n)
  $f$;
  -- A video story from the gallery (no game), live since p_at.
  create function pg_temp.live(p_id uuid, p_user uuid, p_at timestamptz)
  returns uuid language sql as $f$
    insert into public.teasers (id, user_id, game, sticker, music, video, poster, has_face, status, created_at, live_at, ends_at,
      video_bytes, poster_bytes, duration_ms, source, clip_sound, caption)
    values (p_id, p_user, null, null, null, 'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.mp4',
      'teasers/' || p_user::text || '/' || p_id::text || '.0a1b2c3d.webp', false, 'live', p_at - interval '5 minutes', p_at, p_at + interval '24 hours',
      900000, 40000, 12000, 'import', false, null)
    returning id
  $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', false
  from (values (u_ana), (u_tia), (u_hal), (u_zed), (u_ben), (u_zoe)) as v(id);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (u_ana, 'guestSoAna', 'account', 'adult', null, 'sqlso_ana', 'star-pink', 'visible', null, null, false),
    (u_tia, 'guestSoTia', 'account', 'teen', null, 'sqlso_tia', 'note-ink', 'visible', null, null, false),
    (u_hal, 'guestSoHal', 'account', 'adult', null, 'sqlso_hal', 'bolt-lime', 'review', null, null, false),
    (u_zed, 'guestSoZed', 'account', 'adult', null, 'sqlso_zed', 'moon-paper', 'visible', null, null, false),
    (u_ben, 'guestSoBen', 'account', 'adult', null, 'sqlso_ben', 'wave-pink', 'visible', null, null, false),
    (u_zoe, 'guestSoZoe', 'account', 'adult', null, 'sqlso_zzz_zoe', 'leaf-lime', 'visible', null, null, false);

  -- The stories: Ana's two live ones (an hour and ten minutes ago), one of yesterday's past its 24 hours, one removed.
  perform pg_temp.live(v_a1, u_ana, now() - interval '1 hour');
  perform pg_temp.live(v_a2, u_ana, now() - interval '10 minutes');
  perform pg_temp.live(v_a_old, u_ana, now() - interval '30 hours');
  perform pg_temp.live(v_a_gone, u_ana, now() - interval '20 minutes');
  update public.teasers t set removed_at = now() where t.id = v_a_gone;
  perform pg_temp.live(v_t1, u_tia, now() - interval '15 minutes');
  perform pg_temp.live(v_t_face, u_tia, now() - interval '5 minutes');
  update public.teasers t set has_face = true where t.id = v_t_face;
  perform pg_temp.live(v_h1, u_hal, now() - interval '15 minutes');
  perform pg_temp.live(v_z1, u_zoe, now() - interval '15 minutes');
  -- Zed follows Ana, and reported Ana's second story: a report the owner already upheld (an open report is the first
  -- report of check 7, which takes the story out for everyone), so the story is still live for everyone but Zed.
  insert into public.follows (user_id, creator, created_at) values (u_zed, 'sqlso_ana', now() - interval '30 days');
  insert into public.reports (id, reporter, teaser, reason, status) values ('sqlsoRep1', u_zed, v_a2, 'other', 'upheld');

  -- 1. Anybody may read it (no session too), and nothing else is granted.
  if not has_function_privilege('anon', 'public.stories_of(text[])', 'execute') or not has_function_privilege('authenticated', 'public.stories_of(text[])', 'execute') then
    raise exception 'FAIL 1: stories_of is not callable by anon and authenticated';
  end if;
  v_result := pg_temp.of(v_admin, null, array['sqlso_ana', 'sqlso_ben']);
  if v_result ? 'code' then
    raise exception 'FAIL 1: no session could not read: %', v_result;
  end if;
  passed := passed || 'anybody may read it, no session too'::text;

  -- 2. Only the people asked for with a live story; each live one, oldest first; never one past its 24 hours or removed.
  v_one := pg_temp.creator(v_result, 'sqlso_ana');
  if jsonb_array_length(v_result -> 'creators') <> 1 or v_one is null then
    raise exception 'FAIL 2: Ana alone was expected (Ben has no story): %', v_result;
  end if;
  if pg_temp.ids(v_one) is distinct from array[v_a1::text, v_a2::text] then
    raise exception 'FAIL 2: Ana''s two live stories, oldest first, were expected: %', pg_temp.ids(v_one);
  end if;
  if (v_one ->> 'followed')::boolean or (v_one ->> 'rising')::boolean or (v_one ->> 'suggested')::boolean
    or v_one #>> '{person,handle}' <> 'sqlso_ana' or (v_one #>> '{person,adult}')::boolean is distinct from true then
    raise exception 'FAIL 2: Ana''s entry is not read as home_teasers'' creators are: %', v_one;
  end if;
  if (v_one #>> '{teasers,0,mine}')::boolean then
    raise exception 'FAIL 2: a story is mine for nobody: %', v_one;
  end if;
  passed := passed || 'only the people asked for with a live story, each live story oldest first, never an ended or removed one'::text;

  -- 3. As Zed: Ana followed, and never the story Zed reported (Ben still reads it).
  v_result := pg_temp.of(v_admin, u_zed, array['sqlso_ana']);
  v_one := pg_temp.creator(v_result, 'sqlso_ana');
  if v_one is null or (v_one ->> 'followed')::boolean is distinct from true or pg_temp.ids(v_one) is distinct from array[v_a1::text] then
    raise exception 'FAIL 3: Zed should see Ana followed, without the story Zed reported: %', v_result;
  end if;
  if pg_temp.ids(pg_temp.creator(pg_temp.of(v_admin, u_ben, array['sqlso_ana']), 'sqlso_ana')) is distinct from array[v_a1::text, v_a2::text] then
    raise exception 'FAIL 3: Ben should still read both of Ana''s stories';
  end if;
  update public.reports r set status = 'dismissed' where r.id = 'sqlsoRep1';
  v_result := pg_temp.of(v_admin, u_zed, array['sqlso_ana']);
  if pg_temp.ids(pg_temp.creator(v_result, 'sqlso_ana')) is distinct from array[v_a1::text, v_a2::text] then
    raise exception 'FAIL 3: a dismissed report should hide nothing: %', v_result;
  end if;
  passed := passed || 'the caller''s follow is said, and a story the caller reported is left out until the report is dismissed'::text;

  -- 4. The visibility rule: a teen's story without a face shows, her face story never; a held creator's never; a handle
  -- nobody holds, a bad one and nulls are skipped without an error; a handle in capitals is found.
  v_result := pg_temp.of(v_admin, u_ben, array['SQLSO_TIA', 'sqlso_hal', 'sqlso_nobody', 'Robert''); drop table x; --', '', null]);
  if v_result ? 'code' then
    raise exception 'FAIL 4: odd handles should be skipped, not an error: %', v_result;
  end if;
  v_one := pg_temp.creator(v_result, 'sqlso_tia');
  if jsonb_array_length(v_result -> 'creators') <> 1 or pg_temp.ids(v_one) is distinct from array[v_t1::text] then
    raise exception 'FAIL 4: Tia''s story without her face alone was expected: %', v_result;
  end if;
  if (v_one #>> '{person,adult}')::boolean or v_one #>> '{person,photo}' is not null then
    raise exception 'FAIL 4: a teen is read as a teen (no photo): %', v_one;
  end if;
  passed := passed || 'the visibility rule: never a teen''s face or a held creator''s story; odd handles skipped, capitals found'::text;

  -- 5. One's own stories, marked mine.
  v_result := pg_temp.of(v_admin, u_ana, array['sqlso_ana']);
  v_one := pg_temp.creator(v_result, 'sqlso_ana');
  if pg_temp.ids(v_one) is distinct from array[v_a1::text, v_a2::text] or (v_one #>> '{teasers,0,mine}')::boolean is distinct from true then
    raise exception 'FAIL 5: Ana should read her own two stories, mine: %', v_result;
  end if;
  passed := passed || 'the caller''s own stories, marked mine'::text;

  -- 6. At most 50 handles a call, in handle order: Zoe's handle sorts after fifty others and is not read.
  select array_agg('sqlso_a' || lpad(i::text, 3, '0')) into v_many from generate_series(1, 50) as i;
  v_result := pg_temp.of(v_admin, u_ben, v_many || array['sqlso_zzz_zoe']);
  if pg_temp.creator(v_result, 'sqlso_zzz_zoe') is not null then
    raise exception 'FAIL 6: a 51st handle was read: %', v_result;
  end if;
  v_result := pg_temp.of(v_admin, u_ben, v_many[1:49] || array['sqlso_zzz_zoe']);
  if pg_temp.ids(pg_temp.creator(v_result, 'sqlso_zzz_zoe')) is distinct from array[v_z1::text] then
    raise exception 'FAIL 6: the 50th handle should be read: %', v_result;
  end if;
  v_result := pg_temp.of(v_admin, u_ben, '{}'::text[]);
  if v_result -> 'creators' is distinct from '[]'::jsonb then
    raise exception 'FAIL 6: no handle reads no one: %', v_result;
  end if;
  passed := passed || 'at most 50 handles a call, none reads no one'::text;

  -- 7. The first report on a story takes it out for everyone until the owner looks (private.pull_reported_game): not
  -- read for anybody, Ana herself included.
  insert into public.reports (id, reporter, teaser, reason, status) values ('sqlsoRep2', u_ben, v_a1, 'other', 'open');
  v_result := pg_temp.of(v_admin, null, array['sqlso_ana']);
  if pg_temp.ids(pg_temp.creator(v_result, 'sqlso_ana')) is distinct from array[v_a2::text] then
    raise exception 'FAIL 7: a story under its first report should be read by nobody: %', v_result;
  end if;
  v_result := pg_temp.of(v_admin, u_ana, array['sqlso_ana']);
  if pg_temp.ids(pg_temp.creator(v_result, 'sqlso_ana')) is distinct from array[v_a2::text] then
    raise exception 'FAIL 7: not by its author either: %', v_result;
  end if;
  passed := passed || 'a story under its first report is read by nobody'::text;

  raise exception 'PASS: all % stories_of checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
