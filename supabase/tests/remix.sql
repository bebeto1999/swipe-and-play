-- Remix, rethought (20261216020000_remix.sql): games.remix_of, remix_root, remix and remix_in_feed; the reasons 'voice'
-- and 'remix'; private.review_remix_issue; finish_review with a remix's credit; private.remix_liked on public.likes;
-- public.game_remixes, public.remix_counts; public.my_creator_activity's remix rows. Run in the SQL editor after the
-- migration, as ONE query: the closing error rolls everything back (a dry run), on any project. Written with the
-- migration; not run yet.
--
-- One DO block, as the editor's admin. It adds TEST secrets (hashes only; the real ones are never needed) and makes four
-- adult accounts, each an established creator (a game out for 30 days): Ana (the original's creator: Ana Run in the
-- feed, Ana Hidden that she hid, Ana Held that a report holds), Bo (remixes Ana Run), Cy (remixes Bo's remix) and Di
-- (follows Cy; a game of her own that is not a remix). Checks:
--   1. a remix is published as a new game crediting the original (remix_of, remix_root, the additions without `of`,
--      not yet in the main feed); players read its remix columns;
--   2. a remix of a remix keeps the original's credit (remix_root is Ana Run, remix_of is Bo's remix);
--   3. refused with calm reasons, nothing published: a name ending with somebody else's @handle (title); a remix of a
--      game its creator hid, of one a report holds, of one that is not there (remix);
--   4. a listing the job should never send is an error (22023), the review still reviewing: an unknown field, a look of
--      none, a line too long, a file outside the build, an unknown sound slot, nothing of the player in it;
--   5. the reasons 'voice' and 'remix' close a refusal;
--   6. an update of a remix keeps what it was made from and takes the new additions; an update of a game that is not a
--      remix never makes it one;
--   7. a like from its own creator leaves a remix out of the main feed; somebody else's brings it in;
--   8. the face wall: both remixes for Ana Run (a remix of a remix counts for the original), none for Bo's remix as an
--      original; 'following' is the people the caller follows (none without a session); an unknown order is 22023; a
--      game not in the feed has none; remix_counts agrees;
--   9. the activity: Ana hears of both remixes; Bo of none (Cy's credits Ana); nobody of their own;
--  10. deleting the original keeps its remixes: Bo's loses remix_of and remix_root, Cy's keeps remix_of (Bo's) and loses
--      remix_root; both stay remixes.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: "PASS" when every check held,
-- or "FAIL" with the first one that did not.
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
  d uuid := gen_random_uuid();
  v_ana text := 'u-a0a0a0a0a0a0';
  v_hidden text := 'u-a1a1a1a1a1a1';
  v_held text := 'u-a2a2a2a2a2a2';
  v_di_game text := 'u-d0d0d0d0d0d0';
  v_bo_remix text;
  v_cy_remix text;
  v_listing jsonb := '{"moods":["silly"],"length":"short","category":"runner","handleMode":false}';
  rb1 uuid;
  rb2 uuid;
  rb3 uuid;
  rc1 uuid;
  rc2 uuid;
  rc3 uuid;
  rd1 uuid;
  rd2 uuid;
  rd3 uuid;
  v_result jsonb;
  v_row record;
  v_case record;
  passed text[] := '{}';
begin
  -- A call as a signed-in player; returns the call's jsonb, or {"code": <SQLSTATE>, "message", "hint"}.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_hint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'hint', v_hint);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- A call without a session (the publishable key alone: the review job's calls).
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
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'c') $f$;
  create function pg_temp.build_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reasons jsonb, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reasons, p_game)) $f$;
  -- A build sent as the upload function does, then as a claim leaves it (reviewing): its review's id.
  create function pg_temp.send(p_admin text, p_user uuid, p_secret text, p_n integer, p_replaces text)
  returns uuid language plpgsql as $f$
  declare v_open jsonb; v_closed jsonb; v_id uuid;
  begin
    v_open := pg_temp.call(p_admin, p_user, format('select public.open_review(%L, %L::jsonb)', p_secret,
      jsonb_build_object('sha256', pg_temp.sha(p_n), 'bytes', 2048) || case when p_replaces is null then '{}'::jsonb else jsonb_build_object('replaces', p_replaces) end));
    if v_open ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL: build % did not open as a new review: %', p_n, v_open;
    end if;
    v_id := (v_open ->> 'id')::uuid;
    v_closed := pg_temp.call(p_admin, p_user, format('select public.close_review(%L, %L::uuid, true)', p_secret, v_id));
    if v_closed ->> 'status' is distinct from 'queued' then
      raise exception 'FAIL: build % was not queued: %', p_n, v_closed;
    end if;
    update public.reviews r set status = 'reviewing', claimed_at = now(), claims = 1 where r.id = v_id and r.status = 'queued';
    return v_id;
  end $f$;
  -- A remix's listing: the title, and the remix block.
  create function pg_temp.remix(p_listing jsonb, p_title text, p_remix jsonb)
  returns jsonb language sql as $f$ select p_listing || jsonb_build_object('title', p_title, 'remix', p_remix) $f$;
  create function pg_temp.review_status(p_id uuid) returns text language sql as $f$ select r.status from public.reviews r where r.id = p_id $f$;
  create function pg_temp.wall(p_admin text, p_user uuid, p_game text, p_order text)
  returns jsonb language sql as $f$
    select case when p_user is null then pg_temp.anon(p_admin, format('select public.game_remixes(%L, %L)', p_game, p_order))
      else pg_temp.call(p_admin, p_user, format('select public.game_remixes(%L, %L)', p_game, p_order)) end
  $f$;
  create function pg_temp.wall_ids(p_wall jsonb) returns text[] language sql as $f$
    select coalesce(array_agg(e ->> 'id' order by e ->> 'id'), '{}') from jsonb_array_elements(p_wall -> 'remixes') e
  $f$;
  create function pg_temp.heard(p_admin text, p_user uuid) returns text[] language sql as $f$
    select coalesce(array_agg(e ->> 'remix' order by e ->> 'remix'), '{}')
    from jsonb_array_elements(pg_temp.call(p_admin, p_user, 'select public.my_creator_activity(100)')) e where e ->> 'kind' = 'remix'
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb),
    (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb),
    (c, 'authenticated', 'authenticated', false, '{"given_name":"Cy"}'::jsonb),
    (d, 'authenticated', 'authenticated', false, '{"given_name":"Di"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestRxA', 'account', 'adult', null, 'sqlrx_ana', 'visible'),
    (b, 'guestRxB', 'account', 'adult', null, 'sqlrx_bo', 'visible'),
    (c, 'guestRxC', 'account', 'adult', null, 'sqlrx_cy', 'visible'),
    (d, 'guestRxD', 'account', 'adult', null, 'sqlrx_di', 'visible');
  -- Everyone is an established creator (a game out for 30 days); Ana's three games; Di's own game.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, false, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.who, now() - interval '30 days', now() - interval '30 days'
  from (values (v_ana, 'Ana Run', 'sqlrx_ana', a, 'published'), (v_hidden, 'Ana Hidden', 'sqlrx_ana', a, 'private'), (v_held, 'Ana Held', 'sqlrx_ana', a, 'review'),
    ('sqlrx-old-b', 'Bo Old', 'sqlrx_bo', b, 'published'), ('sqlrx-old-c', 'Cy Old', 'sqlrx_cy', c, 'published'),
    (v_di_game, 'Di Dash', 'sqlrx_di', d, 'published')) as v(id, title, handle, who, status);
  insert into public.follows (user_id, creator) values (d, 'sqlrx_cy');

  -- 1. Bo's remix of Ana Run.
  rb1 := pg_temp.send(v_admin, b, v_secret, 1, null);
  v_bo_remix := pg_temp.build_of(rb1);
  v_result := pg_temp.finish(v_admin, v_job, rb1, 'published', null,
    pg_temp.remix(v_listing, 'Ana Run with @sqlrx_bo', jsonb_build_object('of', v_ana, 'line', 'Beat me!', 'look', 'night', 'face', 'assets/face.png', 'faceKind', 'photo', 'sounds', jsonb_build_object('jump', 'assets/jump.wav'))));
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_bo_remix then
    raise exception 'FAIL 1: Bo''s remix: %', v_result;
  end if;
  select g.* into v_row from public.games g where g.id = v_bo_remix;
  if v_row.remix_of is distinct from v_ana or v_row.remix_root is distinct from v_ana or v_row.remix_in_feed
    or v_row.remix is distinct from '{"line":"Beat me!","look":"night","face":"assets/face.png","faceKind":"photo","sounds":{"jump":"assets/jump.wav"}}'::jsonb
    or v_row.title is distinct from 'Ana Run with @sqlrx_bo' or v_row.submitted_by is distinct from b or v_row.creator_handle is distinct from 'sqlrx_bo' then
    raise exception 'FAIL 1: Bo''s remix row: %', (select to_jsonb(g) from public.games g where g.id = v_bo_remix);
  end if;
  v_result := pg_temp.anon(v_admin, format('select to_jsonb(g) from (select remix_of, remix_root, remix, remix_in_feed from public.games where id = %L) g', v_bo_remix));
  if v_result ->> 'remix_root' is distinct from v_ana or v_result -> 'remix' ->> 'line' is distinct from 'Beat me!' then
    raise exception 'FAIL 1: a player does not read the remix columns: %', v_result;
  end if;
  passed := passed || 'a remix is a new game crediting the original, its additions kept, readable by players, not yet in the main feed'::text;

  -- 2. Cy's remix of Bo's remix: still Ana's credit.
  rc1 := pg_temp.send(v_admin, c, v_secret, 2, null);
  v_cy_remix := pg_temp.build_of(rc1);
  v_result := pg_temp.finish(v_admin, v_job, rc1, 'published', null, pg_temp.remix(v_listing, 'Ana Run with @sqlrx_cy', jsonb_build_object('of', v_bo_remix, 'line', 'My turn')));
  if v_result ->> 'status' is distinct from 'published' then
    raise exception 'FAIL 2: Cy''s remix: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_cy_remix and g.remix_of = v_bo_remix and g.remix_root = v_ana and g.remix = '{"line":"My turn"}'::jsonb) then
    raise exception 'FAIL 2: Cy''s remix row: %', (select to_jsonb(g) from public.games g where g.id = v_cy_remix);
  end if;
  passed := passed || 'a remix of a remix credits the original'::text;

  -- 3. Refused with calm reasons, nothing published.
  rb2 := pg_temp.send(v_admin, b, v_secret, 3, null);
  v_result := pg_temp.finish(v_admin, v_job, rb2, 'published', null, pg_temp.remix(v_listing, 'Ana Run with @sqlrx_cy', jsonb_build_object('of', v_ana, 'line', 'Hi')));
  if v_result ->> 'status' is distinct from 'refused' or v_result -> 'reasons' is distinct from '[{"reason":"title"}]'::jsonb or v_result ->> 'game' is not null then
    raise exception 'FAIL 3: a name with somebody else''s handle: %', v_result;
  end if;
  for v_case in select * from (values (4, v_hidden, 'hid'), (5, v_held, 'held'), (6, 'u-ffffffffffff', 'gone')) as t(n, game, what) loop
    rc2 := pg_temp.send(v_admin, c, v_secret, v_case.n, null);
    v_result := pg_temp.finish(v_admin, v_job, rc2, 'published', null, pg_temp.remix(v_listing, 'A Remix', jsonb_build_object('of', v_case.game, 'line', 'Hi')));
    if v_result ->> 'status' is distinct from 'refused' or v_result #>> '{reasons,0,reason}' is distinct from 'remix' or v_result ->> 'game' is not null then
      raise exception 'FAIL 3: a remix of a game % was not refused: %', v_case.what, v_result;
    end if;
    if exists (select 1 from public.games g where g.id = pg_temp.build_of(rc2)) then
      raise exception 'FAIL 3: a refused remix (%) was published', v_case.what;
    end if;
  end loop;
  passed := passed || 'refused: a name with somebody else''s handle (title), a remix of a hidden, held or missing game (remix)'::text;

  -- 4. Listings the job never sends: 22023, the review still reviewing.
  rd1 := pg_temp.send(v_admin, d, v_secret, 7, null);
  for v_case in select * from (values
    ('an unknown field', jsonb_build_object('of', v_ana, 'line', 'Hi', 'mood', 'x')),
    ('a look of none', jsonb_build_object('of', v_ana, 'line', 'Hi', 'look', 'none')),
    ('a line too long', jsonb_build_object('of', v_ana, 'line', repeat('a', 61))),
    ('a file outside the build', jsonb_build_object('of', v_ana, 'face', '../face.png')),
    ('an unknown sound slot', jsonb_build_object('of', v_ana, 'sounds', jsonb_build_object('win', 'assets/win.wav'))),
    ('a face kind without a face', jsonb_build_object('of', v_ana, 'line', 'Hi', 'faceKind', 'photo')),
    ('nothing of the player', jsonb_build_object('of', v_ana, 'look', 'night')),
    ('no game it was made from', jsonb_build_object('line', 'Hi'))
  ) as t(what, remix) loop
    v_result := pg_temp.finish(v_admin, v_job, rd1, 'published', null, pg_temp.remix(v_listing, 'A Remix', v_case.remix));
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 4: % was not refused: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.review_status(rd1) is distinct from 'reviewing' then
    raise exception 'FAIL 4: the review is %', pg_temp.review_status(rd1);
  end if;
  passed := passed || 'a remix listing that does not read is an error, the review kept'::text;

  -- 5. The reasons 'voice' and 'remix'.
  v_result := pg_temp.finish(v_admin, v_job, rd1, 'refused', '[{"reason":"voice","text":"the jump sound"},{"reason":"remix","text":"A remix needs something of you."}]'::jsonb, '{"title":"A Remix"}'::jsonb);
  if v_result ->> 'status' is distinct from 'refused' or v_result -> 'reasons' is distinct from '[{"reason":"voice","text":"the jump sound"},{"reason":"remix","text":"A remix needs something of you."}]'::jsonb then
    raise exception 'FAIL 5: the new reasons: %', v_result;
  end if;
  passed := passed || 'the reasons voice and remix close a refusal'::text;

  -- 6. Updates: a remix keeps its credit and takes the new additions; a game that is not a remix never becomes one.
  rb3 := pg_temp.send(v_admin, b, v_secret, 8, v_bo_remix);
  v_result := pg_temp.finish(v_admin, v_job, rb3, 'published', null, pg_temp.remix(v_listing, 'Ana Run with @sqlrx_bo', jsonb_build_object('of', v_ana, 'line', 'Beat me again!')));
  if v_result ->> 'status' is distinct from 'published' or (v_result ->> 'updated')::boolean is distinct from true or v_result ->> 'game' is distinct from v_bo_remix then
    raise exception 'FAIL 6: the remix''s update: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_bo_remix and g.remix_of = v_ana and g.remix_root = v_ana and g.remix = '{"line":"Beat me again!"}'::jsonb and g.build_url = '/u/' || pg_temp.build_of(rb3) || '/') then
    raise exception 'FAIL 6: the updated remix: %', (select to_jsonb(g) from public.games g where g.id = v_bo_remix);
  end if;
  rd2 := pg_temp.send(v_admin, d, v_secret, 9, v_di_game);
  v_result := pg_temp.finish(v_admin, v_job, rd2, 'published', null, pg_temp.remix(v_listing, 'Di Dash', jsonb_build_object('of', v_ana, 'line', 'Hi')));
  if v_result ->> 'status' is distinct from 'published' or (v_result ->> 'updated')::boolean is distinct from true then
    raise exception 'FAIL 6: Di''s update: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_di_game and g.remix is null and g.remix_of is null and g.remix_root is null) then
    raise exception 'FAIL 6: a game that is not a remix became one: %', (select to_jsonb(g) from public.games g where g.id = v_di_game);
  end if;
  passed := passed || 'an update of a remix keeps its credit and takes the new additions; a game that is not a remix stays one'::text;

  -- 7. Likes: its own creator's does nothing; somebody else's brings it to the main feed.
  insert into public.likes (user_id, game) values (b, v_bo_remix), (c, v_cy_remix);
  if exists (select 1 from public.games g where g.id in (v_bo_remix, v_cy_remix) and g.remix_in_feed) then
    raise exception 'FAIL 7: a creator''s own like brought a remix to the main feed';
  end if;
  insert into public.likes (user_id, game) values (a, v_bo_remix), (a, v_di_game);
  if not exists (select 1 from public.games g where g.id = v_bo_remix and g.remix_in_feed)
    or exists (select 1 from public.games g where g.id in (v_cy_remix, v_di_game) and g.remix_in_feed) then
    raise exception 'FAIL 7: after Ana''s likes: %', (select jsonb_object_agg(g.id, g.remix_in_feed) from public.games g where g.id in (v_bo_remix, v_cy_remix, v_di_game));
  end if;
  passed := passed || 'a like from somebody else brings a remix to the main feed, its creator''s own does not'::text;

  -- 8. The face wall and the counts.
  v_result := pg_temp.wall(v_admin, null, v_ana, 'top');
  if (v_result ->> 'total')::integer is distinct from 2 or pg_temp.wall_ids(v_result) is distinct from (select array_agg(x order by x) from unnest(array[v_bo_remix, v_cy_remix]) x)
    or v_result #> '{remixes,0}' ? 'plays' then
    raise exception 'FAIL 8: Ana Run''s wall: %', v_result;
  end if;
  v_result := pg_temp.wall(v_admin, a, v_bo_remix, 'new');
  if (v_result ->> 'total')::integer is distinct from 0 then
    raise exception 'FAIL 8: a remix''s own wall (its remixes credit the original): %', v_result;
  end if;
  v_result := pg_temp.wall(v_admin, d, v_ana, 'following');
  if pg_temp.wall_ids(v_result) is distinct from array[v_cy_remix] or (v_result ->> 'total')::integer is distinct from 2 then
    raise exception 'FAIL 8: Di''s following wall: %', v_result;
  end if;
  v_result := pg_temp.wall(v_admin, null, v_ana, 'following');
  if pg_temp.wall_ids(v_result) is distinct from '{}'::text[] then
    raise exception 'FAIL 8: a following wall without a session: %', v_result;
  end if;
  v_result := pg_temp.wall(v_admin, a, v_ana, 'best');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL 8: an unknown order: %', v_result;
  end if;
  v_result := pg_temp.wall(v_admin, a, v_hidden, 'top');
  if (v_result ->> 'total')::integer is distinct from 0 then
    raise exception 'FAIL 8: a hidden game''s wall: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, format('select jsonb_object_agg(r.game, r.remixes) from public.remix_counts(array[%L, %L, %L]) r', v_ana, v_bo_remix, v_hidden));
  if v_result is distinct from jsonb_build_object(v_ana, 2, v_bo_remix, 0) then
    raise exception 'FAIL 8: remix_counts: %', v_result;
  end if;
  passed := passed || 'the face wall by original (top, new, following), none for a game not in the feed, and the counts'::text;

  -- 9. The activity.
  if pg_temp.heard(v_admin, a) is distinct from (select array_agg(x order by x) from unnest(array[v_bo_remix, v_cy_remix]) x)
    or pg_temp.heard(v_admin, b) is distinct from '{}'::text[] or pg_temp.heard(v_admin, c) is distinct from '{}'::text[] then
    raise exception 'FAIL 9: the activity: Ana %, Bo %, Cy %', pg_temp.heard(v_admin, a), pg_temp.heard(v_admin, b), pg_temp.heard(v_admin, c);
  end if;
  passed := passed || 'the original''s creator hears of every remix of it, nobody else'::text;

  -- 10. Deleting the original keeps its remixes.
  v_result := pg_temp.call(v_admin, a, format('select public.delete_my_game(%L)', v_ana));
  if v_result ->> 'code' is not null then
    raise exception 'FAIL 10: Ana could not delete Ana Run: %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = v_bo_remix and g.status = 'published' and g.remix_of is null and g.remix_root is null and g.remix is not null)
    or not exists (select 1 from public.games g where g.id = v_cy_remix and g.status = 'published' and g.remix_of = v_bo_remix and g.remix_root is null and g.remix is not null) then
    raise exception 'FAIL 10: the remixes after the delete: %', (select jsonb_agg(to_jsonb(g)) from public.games g where g.id in (v_bo_remix, v_cy_remix));
  end if;
  passed := passed || 'deleting the original keeps its remixes, without the credit'::text;

  raise exception 'PASS: all % remix checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
