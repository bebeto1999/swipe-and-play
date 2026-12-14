-- The owner's feedback of 2026-12-09, the comments part (20261210020000_comments_social.sql: replies one level deep, likes on
-- a comment, the creator's likes, one pinned comment per game, the thread as the sheet reads it, a hidden comment hiding its
-- replies, delete_my_data). Run in the SQL editor after the migrations, that one last (it needs
-- 20261210010000_records_counts.sql and everything before it). Written with the migration, NOT RUN yet: paste the migration
-- and this file as ONE query first (the closing error rolls both back, a dry run), then, once the owner says go, the
-- migration alone and this file after it.
--
-- One DO block, as the editor's admin: it adds a TEST service secret's hash (the real one is never needed here), makes adult
-- accounts (Ana, the creator of a game; Ben; Cy, the creator of another game; Lou, for the daily likes), a teen (Tia, with a
-- game of her own), an account of unknown band (Una) and a guest who declared 16 and over (Gus, an anonymous session), house
-- games with no player creator, then calls the functions AS those players (the "authenticated" role with their JWT claims,
-- as PostgREST does) and as a caller without a session ("anon"), checking: no session reaches the new functions; a reply is
-- stored under a visible comment of the same game, a reply to a reply under its comment, never a reply on another game, a
-- missing or a hidden comment; "@handle " names a mention only when the handle is in that thread; the three-argument call
-- still works; a trigger keeps replies one level deep on one game; the thread answers adults only (a guest, a teen, an
-- unknown band: no rows; a teen's game: none), with likes, the caller's likes, the creator's likes and the creator's avatar,
-- the pin; likes once per player, adults only, never on a hidden comment, at most 300 a day; pins only by the game's
-- creator, one per game, never a reply, never on a house game; a reported comment hides its replies in the thread, the
-- table and the counts until it is restored; no client reads the likes, the pins or the private helpers; delete_my_data
-- takes the caller's likes, pins and comments (with the replies under them). The block ALWAYS ends with an error on
-- purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the
-- first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  u uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  c1 bigint;
  c3 bigint;
  c4 bigint;
  r1 bigint;
  r2 bigint;
  h1 bigint;
  cyh bigint;
  br bigint;
  cb bigint;
  v_id bigint;
  v_result jsonb;
  v_case record;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ..., "constraint": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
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
  -- The comment function's two calls, as it makes them (the caller's token and the service secret).
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_game text, p_body text, p_parent bigint)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.open_comment(%L, %L, %L, %s)', p_secret, p_game, p_body, coalesce(p_parent::text, 'null'))) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id bigint, p_verdict text, p_body text, p_flags text[])
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_comment(%L, %s, %L, %L, %L::text[], %L)', p_secret, p_id, p_verdict, p_body, p_flags, 'sql-test')) $f$;
  -- A comment (or a reply) that passed the filter: opened, then closed as passed.
  create function pg_temp.post(p_admin text, p_user uuid, p_secret text, p_game text, p_body text, p_parent bigint)
  returns bigint language plpgsql as $f$
  declare v_open jsonb; v_close jsonb;
  begin
    v_open := pg_temp.open(p_admin, p_user, p_secret, p_game, p_body, p_parent);
    if v_open ->> 'id' is null then raise exception 'FAIL: open_comment: %', v_open; end if;
    v_close := pg_temp.close(p_admin, p_user, p_secret, (v_open ->> 'id')::bigint, 'passed', p_body, '{}');
    if v_close ->> 'status' is distinct from 'visible' then raise exception 'FAIL: close_comment passed: %', v_close; end if;
    return (v_open ->> 'id')::bigint;
  end $f$;
  -- What a player reads: one row of the thread (without its time), the comments' ids in the sheet's order, the row count.
  create function pg_temp.one(p_admin text, p_user uuid, p_game text, p_id bigint)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select to_jsonb(t) - ''created_at'' from public.comment_thread(%L) t where t.id = %s', p_game, p_id)) $f$;
  create function pg_temp.tops(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select coalesce(jsonb_agg(t.id order by t.pinned desc, t.likes desc, t.created_at desc, t.id desc), ''[]''::jsonb) from public.comment_thread(%L) t where t.parent is null', p_game)) $f$;
  create function pg_temp.ids(p_admin text, p_user uuid, p_anonymous boolean, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select coalesce(jsonb_agg(t.id order by t.id), ''[]''::jsonb) from public.comment_thread(%L) t', p_game)) $f$;
  create function pg_temp.act(p_admin text, p_user uuid, p_fn text, p_id bigint)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.%s(%s)', p_fn, p_id)) $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (l, false), (t, false), (u, false), (g, true)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status)
  values (a, 'guestCsA', 'account', 'adult', null, 'sqlcs_ana', 'star-pink', 'visible'),
    (b, 'guestCsB', 'account', 'adult', null, 'sqlcs_ben', 'wave-pink', 'visible'),
    (c, 'guestCsC', 'account', 'adult', null, 'sqlcs_cy', 'leaf-lime', 'visible'),
    (l, 'guestCsL', 'account', 'adult', null, 'sqlcs_lou', 'moon-paper', 'visible'),
    (t, 'guestCsT', 'account', 'teen', null, 'sqlcs_tia', 'note-ink', 'visible'),
    (u, 'guestCsU', 'account', null, null, 'sqlcs_una', 'bolt-lime', 'visible'),
    (g, 'guestCsG', 'anon', 'adult', null, null, null, 'visible');
  -- Build games: Ana's, Cy's, Tia's, and two of the house's (no player creator).
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, coalesce(v.handle, 'Swipe And Play'), v.handle, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.owner
  from (values
    ('sqlcs-ana', 'Ana Talk', 'sqlcs_ana', a), ('sqlcs-cy', 'Cy Talk', 'sqlcs_cy', c), ('sqlcs-teen', 'Tia Talk', 'sqlcs_tia', t),
    ('sqlcs-house', 'House Talk', null::text, null::uuid), ('sqlcs-other', 'Other Talk', null, null)) as v(id, title, handle, owner);

  -- 1. No session reaches any of the new functions (42501).
  for v_case in select * from (values
    ('comment_thread', 'select to_jsonb(count(*)) from public.comment_thread(''sqlcs-ana'')'), ('like_comment', 'select public.like_comment(1)'),
    ('unlike_comment', 'select public.unlike_comment(1)'), ('pin_comment', 'select public.pin_comment(1)'), ('unpin_comment', 'select public.unpin_comment(1)'),
    ('comment_parent_visible', 'select to_jsonb(public.comment_parent_visible(1))'), ('open_comment', format('select public.open_comment(%L, %L, %L, null)', v_secret, 'sqlcs-ana', 'hi'))) as q(fn, stmt) loop
    if pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 1: a request without a session called %: %', v_case.fn, pg_temp.anon(v_admin, v_case.stmt);
    end if;
  end loop;
  passed := passed || 'no session reaches comment_thread, like_comment, unlike_comment, pin_comment, unpin_comment, comment_parent_visible or open_comment (42501)'::text;

  -- 2. Replies: under a visible comment of the same game; a reply to a reply under its comment; a mention only when the
  --    handle is in that thread; the old three-argument call; never on another game, a missing or a hidden comment.
  c1 := pg_temp.post(v_admin, a, v_secret, 'sqlcs-ana', 'First one here', null);
  v_result := pg_temp.open(v_admin, b, v_secret, 'sqlcs-ana', 'Same, so good', c1);
  if (v_result ->> 'parent')::bigint is distinct from c1 or v_result -> 'mention' is distinct from 'null'::jsonb then
    raise exception 'FAIL 2: a reply opened as %', v_result;
  end if;
  r1 := (v_result ->> 'id')::bigint;
  if pg_temp.close(v_admin, b, v_secret, r1, 'passed', 'Same, so good', '{}') ->> 'status' is distinct from 'visible' then
    raise exception 'FAIL 2: the reply did not show';
  end if;
  v_result := pg_temp.open(v_admin, c, v_secret, 'sqlcs-ana', '@sqlcs_ben agreed', r1);
  if (v_result ->> 'parent')::bigint is distinct from c1 or v_result ->> 'mention' is distinct from 'sqlcs_ben' then
    raise exception 'FAIL 2: a reply to a reply opened as %', v_result;
  end if;
  r2 := (v_result ->> 'id')::bigint;
  perform pg_temp.close(v_admin, c, v_secret, r2, 'passed', '@sqlcs_ben agreed', '{}');
  if (select x.parent_id from public.comments x where x.id = r1) is distinct from c1 or (select x.parent_id from public.comments x where x.id = r2) is distinct from c1 then
    raise exception 'FAIL 2: the replies are not under the comment';
  end if;
  -- The comment's own author is in the thread too; a handle that is not, or a mention on a comment (no parent), is none.
  v_result := pg_temp.open(v_admin, b, v_secret, 'sqlcs-ana', '@sqlcs_ana thanks', c1);
  if v_result ->> 'mention' is distinct from 'sqlcs_ana' then
    raise exception 'FAIL 2: the comment''s author as a mention: %', v_result;
  end if;
  perform pg_temp.close(v_admin, b, v_secret, (v_result ->> 'id')::bigint, 'error', null, '{}');
  v_result := pg_temp.open(v_admin, c, v_secret, 'sqlcs-ana', '@sqlcs_lou look', c1);
  if v_result -> 'mention' is distinct from 'null'::jsonb or v_result ->> 'id' is null then
    raise exception 'FAIL 2: a handle outside the thread: %', v_result;
  end if;
  perform pg_temp.close(v_admin, c, v_secret, (v_result ->> 'id')::bigint, 'refused', null, '{handle}');
  v_result := pg_temp.open(v_admin, b, v_secret, 'sqlcs-ana', '@sqlcs_ana hi', null);
  if v_result -> 'mention' is distinct from 'null'::jsonb or v_result -> 'parent' is distinct from 'null'::jsonb then
    raise exception 'FAIL 2: a comment (no parent) named a mention: %', v_result;
  end if;
  perform pg_temp.close(v_admin, b, v_secret, (v_result ->> 'id')::bigint, 'refused', null, '{handle}');
  v_result := pg_temp.call(v_admin, b, false, format('select public.open_comment(%L, %L, %L)', v_secret, 'sqlcs-ana', 'Old call'));
  if v_result ->> 'id' is null or v_result -> 'parent' is distinct from 'null'::jsonb then
    raise exception 'FAIL 2: the three-argument call gave %', v_result;
  end if;
  perform pg_temp.close(v_admin, b, v_secret, (v_result ->> 'id')::bigint, 'error', null, '{}');
  h1 := pg_temp.post(v_admin, b, v_secret, 'sqlcs-house', 'House words', null);
  for v_case in select * from (values ('a comment on another game', h1), ('no comment at all', -1::bigint)) as q(what, parent) loop
    v_result := pg_temp.open(v_admin, c, v_secret, 'sqlcs-ana', 'Wrong place', v_case.parent);
    if v_result ->> 'code' is distinct from 'P0002' then
      raise exception 'FAIL 2: a reply to % gave %', v_case.what, v_result;
    end if;
  end loop;
  -- The trigger holds the rule for any writer: never a reply to a reply, never across games (23503).
  for v_case in select * from (values ('a reply to a reply', 'sqlcs-ana', r1), ('a reply across games', 'sqlcs-house', c1)) as q(what, game, parent) loop
    begin
      insert into public.comments (game_id, author, parent_id) values (v_case.game, b, v_case.parent);
      raise exception 'FAIL 2: % was stored', v_case.what;
    exception when foreign_key_violation then null;
    end;
  end loop;
  passed := passed || 'a reply goes under a visible comment of the same game and a reply to a reply under its comment; "@handle " is a mention only for a handle in that thread (the comment''s author or a reply''s), never on a comment; the three-argument call still opens a comment; never a reply on another game''s comment or to none (P0002); the trigger refuses a reply to a reply and one across games (23503)'::text;

  -- 3. The thread: adults only (a guest, a teen, an unknown band: no rows; a teen's game: none), public columns only.
  v_result := pg_temp.one(v_admin, b, 'sqlcs-ana', r2);
  if v_result is distinct from jsonb_build_object('id', r2, 'parent', c1, 'handle', 'sqlcs_cy', 'avatar', 'leaf-lime', 'body', '@sqlcs_ben agreed', 'likes', 0, 'liked', false, 'by_creator', false, 'creator_avatar', null, 'pinned', false,
      -- (the faces of 20261210080000_milestones.sql: the author's photo and badge, the creator's photo beside a like)
      'photo', null, 'verified', false, 'creator_photo', null) then
    raise exception 'FAIL 3: Ben read the reply as %', v_result;
  end if;
  if pg_temp.ids(v_admin, b, false, 'sqlcs-ana') is distinct from jsonb_build_array(c1, r1, r2) then
    raise exception 'FAIL 3: Ben read %', pg_temp.ids(v_admin, b, false, 'sqlcs-ana');
  end if;
  for v_case in select * from (values ('a guest', g, true), ('a teen', t, false), ('an account of unknown band', u, false)) as q(what, who, anon) loop
    if pg_temp.ids(v_admin, v_case.who, v_case.anon, 'sqlcs-ana') is distinct from '[]'::jsonb then
      raise exception 'FAIL 3: % read %', v_case.what, pg_temp.ids(v_admin, v_case.who, v_case.anon, 'sqlcs-ana');
    end if;
  end loop;
  insert into public.comments (game_id, author, author_handle, body, status, verdict) values ('sqlcs-teen', b, 'sqlcs_ben', 'Before the band changed', 'visible', 'passed');
  if pg_temp.ids(v_admin, b, false, 'sqlcs-teen') is distinct from '[]'::jsonb then
    raise exception 'FAIL 3: a teen''s game gave a thread';
  end if;
  passed := passed || 'the thread answers adult accounts with each row''s id, parent, handle, avatar, words, likes, own like, creator''s like and pin; a guest, a teen and an unknown band read no rows, and a teen''s game has none'::text;

  -- 4. Likes: adults only, once per player per comment, taken back, never on a comment that is not there.
  if pg_temp.act(v_admin, b, 'like_comment', c1) is distinct from jsonb_build_object('id', c1, 'liked', true, 'likes', 1)
    or pg_temp.act(v_admin, b, 'like_comment', c1) is distinct from jsonb_build_object('id', c1, 'liked', true, 'likes', 1) then
    raise exception 'FAIL 4: Ben''s like (twice) on Ana''s comment';
  end if;
  if pg_temp.act(v_admin, c, 'like_comment', c1) ->> 'likes' is distinct from '2'
    or pg_temp.act(v_admin, b, 'unlike_comment', c1) is distinct from jsonb_build_object('id', c1, 'liked', false, 'likes', 1)
    or pg_temp.act(v_admin, b, 'unlike_comment', c1) ->> 'likes' is distinct from '1'
    or pg_temp.act(v_admin, b, 'like_comment', c1) ->> 'likes' is distinct from '2' then
    raise exception 'FAIL 4: Cy''s like, Ben''s unlike (twice) and like again';
  end if;
  for v_case in select * from (values ('a guest', g, true), ('a teen', t, false), ('an account of unknown band', u, false)) as q(what, who, anon) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anon, format('select public.like_comment(%s)', c1));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 4: % liked: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.act(v_admin, b, 'like_comment', -1) ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 4: a like on no comment';
  end if;
  if pg_temp.one(v_admin, b, 'sqlcs-ana', c1) ->> 'liked' is distinct from 'true' or pg_temp.one(v_admin, l, 'sqlcs-ana', c1) ->> 'liked' is distinct from 'false'
    or pg_temp.one(v_admin, l, 'sqlcs-ana', c1) ->> 'likes' is distinct from '2' then
    raise exception 'FAIL 4: the thread''s likes: % / %', pg_temp.one(v_admin, b, 'sqlcs-ana', c1), pg_temp.one(v_admin, l, 'sqlcs-ana', c1);
  end if;
  passed := passed || 'an adult likes a comment once (a second like answers the same), takes it back (twice the same), the thread counts every like and says whose is the caller''s; a guest, a teen and an unknown band cannot like (42501); no comment: P0002'::text;

  -- 5. The creator's like: Ana (her game's creator) likes Ben's reply; Ben's like on a house game's comment is no creator's.
  perform pg_temp.act(v_admin, a, 'like_comment', r1);
  v_result := pg_temp.one(v_admin, c, 'sqlcs-ana', r1);
  if v_result ->> 'by_creator' is distinct from 'true' or v_result ->> 'creator_avatar' is distinct from 'star-pink' or v_result ->> 'likes' is distinct from '1' then
    raise exception 'FAIL 5: the creator''s like reads %', v_result;
  end if;
  if pg_temp.one(v_admin, c, 'sqlcs-ana', c1) ->> 'by_creator' is distinct from 'false' or pg_temp.one(v_admin, c, 'sqlcs-ana', c1) -> 'creator_avatar' is distinct from 'null'::jsonb then
    raise exception 'FAIL 5: a comment the creator did not like reads %', pg_temp.one(v_admin, c, 'sqlcs-ana', c1);
  end if;
  perform pg_temp.act(v_admin, b, 'like_comment', h1);
  v_result := pg_temp.one(v_admin, c, 'sqlcs-house', h1);
  if v_result ->> 'by_creator' is distinct from 'false' or v_result -> 'creator_avatar' is distinct from 'null'::jsonb or v_result ->> 'likes' is distinct from '1' then
    raise exception 'FAIL 5: a house game''s comment reads %', v_result;
  end if;
  passed := passed || 'a like from the game''s creator reads "by creator" with the creator''s library avatar; other likes do not; a house game has no player creator'::text;

  -- 6. The order and the pin: pinned first, then most liked, then newest; one pin per game, by its creator only, never a reply,
  --    never on a house game.
  c3 := pg_temp.post(v_admin, b, v_secret, 'sqlcs-ana', 'Ben on top', null);
  c4 := pg_temp.post(v_admin, c, v_secret, 'sqlcs-ana', 'Cy on top', null);
  update public.comments set created_at = now() - interval '3 hours' where id = c1;
  update public.comments set created_at = now() - interval '2 hours' where id = c3;
  update public.comments set created_at = now() - interval '1 hour' where id = c4;
  if pg_temp.tops(v_admin, b, 'sqlcs-ana') is distinct from jsonb_build_array(c1, c4, c3) then
    raise exception 'FAIL 6: the order without a pin: %', pg_temp.tops(v_admin, b, 'sqlcs-ana');
  end if;
  if pg_temp.act(v_admin, a, 'pin_comment', c3) is distinct from jsonb_build_object('game', 'sqlcs-ana', 'pinned', c3)
    or pg_temp.tops(v_admin, b, 'sqlcs-ana') is distinct from jsonb_build_array(c3, c1, c4) or pg_temp.one(v_admin, b, 'sqlcs-ana', c3) ->> 'pinned' is distinct from 'true' then
    raise exception 'FAIL 6: Ana''s pin: %', pg_temp.tops(v_admin, b, 'sqlcs-ana');
  end if;
  if pg_temp.act(v_admin, a, 'pin_comment', c4) ->> 'pinned' is distinct from c4::text or pg_temp.tops(v_admin, b, 'sqlcs-ana') is distinct from jsonb_build_array(c4, c1, c3)
    or (select count(*) from public.comment_pins p where p.game_id = 'sqlcs-ana') <> 1 then
    raise exception 'FAIL 6: a second pin did not replace the first: %', pg_temp.tops(v_admin, b, 'sqlcs-ana');
  end if;
  for v_case in select * from (values ('Ben pins on Ana''s game', b, 'pin_comment', c1, 'P0002'), ('Ana pins a reply', a, 'pin_comment', r1, '22023'),
    ('Ben pins on a house game', b, 'pin_comment', h1, 'P0002'), ('Ana pins on a house game', a, 'pin_comment', h1, 'P0002'),
    ('Ben unpins on Ana''s game', b, 'unpin_comment', c4, 'P0002'), ('a teen pins', t, 'pin_comment', c1, '42501')) as q(what, who, fn, id, code) loop
    v_result := pg_temp.act(v_admin, v_case.who, v_case.fn, v_case.id);
    if v_result ->> 'code' is distinct from v_case.code then
      raise exception 'FAIL 6: % gave %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.act(v_admin, a, 'unpin_comment', c4);
  if v_result is distinct from jsonb_build_object('game', 'sqlcs-ana', 'pinned', null)
    or pg_temp.tops(v_admin, b, 'sqlcs-ana') is distinct from jsonb_build_array(c1, c4, c3) or exists (select 1 from public.comment_pins p where p.game_id = 'sqlcs-ana') then
    raise exception 'FAIL 6: Ana''s unpin: % (pins %, order % for %)', v_result, (select jsonb_agg(p.comment_id) from public.comment_pins p where p.game_id = 'sqlcs-ana'),
      pg_temp.tops(v_admin, b, 'sqlcs-ana'), jsonb_build_array(c1, c4, c3);
  end if;
  passed := passed || 'the thread orders the pinned comment first, then the most liked, then the newest; the creator pins one comment per game (a new pin replaces the old) and unpins it; nobody else pins or unpins (P0002), a reply is never pinned (22023), a house game has no pins, a teen cannot (42501)'::text;

  -- 7. A reported comment hides its replies (the thread, the table, the counts, likes and replies) until it is restored.
  if pg_temp.act(v_admin, l, 'report_comment', c1) is distinct from '{"reported": true, "hidden": true}'::jsonb then
    raise exception 'FAIL 7: Lou''s report did not hide Ana''s comment';
  end if;
  if pg_temp.ids(v_admin, b, false, 'sqlcs-ana') is distinct from jsonb_build_array(c3, c4) then
    raise exception 'FAIL 7: the thread under a hidden comment: %', pg_temp.ids(v_admin, b, false, 'sqlcs-ana');
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select coalesce(jsonb_agg(x.id order by x.id), ''[]''::jsonb) from public.comments x where x.game_id = ''sqlcs-ana''');
  if v_result is distinct from jsonb_build_array(c3, c4) then
    raise exception 'FAIL 7: the table under a hidden comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select to_jsonb(k.comments) from public.comment_counts(array[''sqlcs-ana'']) k');
  if v_result is distinct from '2'::jsonb then
    raise exception 'FAIL 7: comment_counts under a hidden comment: %', v_result;
  end if;
  if pg_temp.act(v_admin, b, 'like_comment', r1) ->> 'code' is distinct from 'P0002' or pg_temp.open(v_admin, b, v_secret, 'sqlcs-ana', 'Still here?', c1) ->> 'code' is distinct from 'P0002'
    or pg_temp.call(v_admin, b, false, format('select to_jsonb(public.comment_parent_visible(%s))', c1)) is distinct from 'false'::jsonb then
    raise exception 'FAIL 7: a like or a reply under a hidden comment';
  end if;
  perform private.restore_comment(c1, 'sql test');
  if pg_temp.ids(v_admin, b, false, 'sqlcs-ana') is distinct from jsonb_build_array(c1, r1, r2, c3, c4)
    or pg_temp.call(v_admin, b, false, 'select to_jsonb(k.comments) from public.comment_counts(array[''sqlcs-ana'']) k') is distinct from '5'::jsonb
    or pg_temp.call(v_admin, b, false, format('select to_jsonb(public.comment_parent_visible(%s))', c1)) is distinct from 'true'::jsonb
    or pg_temp.call(v_admin, t, false, format('select to_jsonb(public.comment_parent_visible(%s))', c1)) is distinct from 'false'::jsonb then
    raise exception 'FAIL 7: after the restore: %', pg_temp.ids(v_admin, b, false, 'sqlcs-ana');
  end if;
  passed := passed || 'a reported comment hides its replies from the thread, the table and comment_counts, and takes no like or reply (P0002) until it is restored; comment_parent_visible is false for a teen'::text;

  -- 8. At most 300 comment likes a day (likes older than a day do not count). The 300 comments liked are Una's (written
  --    here as the admin), so nobody who posts later is near the daily comment limit.
  insert into public.comments (game_id, author, author_handle, body, status, verdict)
  select 'sqlcs-other', u, 'sqlcs_una', 'Filler ' || s, 'visible', 'passed' from generate_series(1, 300) as s;
  insert into public.comment_likes (comment_id, user_id) select x.id, l from public.comments x where x.game_id = 'sqlcs-other';
  v_result := pg_temp.act(v_admin, l, 'like_comment', c4);
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'comment_likes_daily_limit' then
    raise exception 'FAIL 8: the 301st like of a day gave %', v_result;
  end if;
  update public.comment_likes set created_at = now() - interval '2 days' where user_id = l;
  if pg_temp.act(v_admin, l, 'like_comment', c4) ->> 'liked' is distinct from 'true' then
    raise exception 'FAIL 8: a like the next day';
  end if;
  passed := passed || 'the 301st comment like of a day is refused (23514, comment_likes_daily_limit); older likes do not count'::text;

  -- 9. No client reads the likes or the pins, or calls the private helpers.
  for v_case in select * from (values ('select to_jsonb(count(*)) from public.comment_likes'), ('select to_jsonb(count(*)) from public.comment_pins'),
    ('select to_jsonb(private.comment_readable(1))'), ('select to_jsonb(private.moderation_setting(''comment_likes_per_day''))')) as q(stmt) loop
    if pg_temp.call(v_admin, b, false, v_case.stmt) ->> 'code' is distinct from '42501' or pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 9: a client ran %', v_case.stmt;
    end if;
  end loop;
  if private.moderation_setting('comment_likes_per_day') <> 300 or private.moderation_setting('comments_per_day') <> 30 or private.moderation_setting('new_creator_days') <> 7 then
    raise exception 'FAIL 9: the knobs';
  end if;
  passed := passed || 'no client reads comment_likes or comment_pins or calls comment_readable and moderation_setting (42501); the knobs keep every earlier value'::text;

  -- 10. Delete my data: Cy's likes, Cy's pin on Cy's game, Cy's comments and the reply under one go; others' stay.
  cyh := pg_temp.post(v_admin, c, v_secret, 'sqlcs-house', 'Cy on the house', null);
  br := pg_temp.post(v_admin, b, v_secret, 'sqlcs-house', 'Ben answers Cy', cyh);
  cb := pg_temp.post(v_admin, b, v_secret, 'sqlcs-cy', 'Ben on Cy''s game', null);
  if pg_temp.act(v_admin, c, 'pin_comment', cb) ->> 'pinned' is distinct from cb::text or pg_temp.act(v_admin, c, 'like_comment', br) ->> 'liked' is distinct from 'true' then
    raise exception 'FAIL 10: Cy''s pin and like';
  end if;
  v_result := pg_temp.call(v_admin, c, false, 'select public.delete_my_data()');
  if (v_result ->> 'comment_likes')::integer is distinct from 2 or (v_result ->> 'pins')::integer is distinct from 1
    or exists (select 1 from public.comment_likes x where x.user_id = c) or exists (select 1 from public.comment_pins x where x.pinned_by = c)
    or exists (select 1 from public.comments x where x.id in (cyh, br, r2, c4)) then
    raise exception 'FAIL 10: delete_my_data gave %', v_result;
  end if;
  if not exists (select 1 from public.comments x where x.id = r1) or not exists (select 1 from public.comment_likes x where x.comment_id = c1 and x.user_id = b) then
    raise exception 'FAIL 10: delete_my_data took other players'' comments or likes';
  end if;
  passed := passed || 'delete_my_data takes the caller''s comment likes and pins (counted), its comments and the replies under them, and leaves other players'' comments and likes'::text;

  raise exception 'PASS: all % comments social checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
