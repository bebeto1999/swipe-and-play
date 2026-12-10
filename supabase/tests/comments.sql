-- v1.1 step 6: comments between accounts of 16 and over (open_comment, close_comment, delete_comment,
-- report_comment, comment_counts, the comments' row level security, the review, delete_my_data). Run in the
-- SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
-- Since 20261210010000_records_counts.sql (the owner's feedback of 2026-12-09: comment_counts from the first event) check
-- 12's "from 20 plays" holds only as a dry run of the migrations before it; supabase/tests/records_counts.sql checks the
-- counts in force (adults only, as here).
--
-- One DO block: it adds a TEST service secret's hash (the real one is never needed here), makes adult
-- accounts (Ana the author, Ben a reader, Cleo a creator, Dan without a handle, Lou for the limits), an
-- anonymous player who declared 16 and over, a teen account, an account without a band, a deleted adult and
-- a teen creator, games by the house account, Cleo and the teen creator, then calls the functions AS those
-- players (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a
-- session ("anon"), checking: the service secret is required (no comment opened or closed without it);
-- only an account of 16 and over with a handle comments; comments are off on a teen creator's game and an
-- unpublished one; a comment is visible only once the filter passed it, its body stored only then; adults
-- read visible comments, while a guest, a teen, an account without a band and a request without a session
-- get ZERO rows (no error); a teen creator's game returns no comment to anyone (even one already there);
-- the first report hides a comment for everyone pending review, restore and remove; the author and the
-- game's creator delete, nobody else; the daily limits (31st comment, 11th report: 23514); no client
-- writes the tables, reads the reports or reaches the review; comment_counts for adults only, counts from
-- 20 plays; a new handle reaches the comments; delete_my_data takes the author's comments. The block ALWAYS
-- ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when
-- every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  dn uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  tc uuid := gen_random_uuid();
  v_def jsonb := '{"id":"sqltest-cm","template":"runner","version":"1.1.0","title":"Comment Run","creator":"x","source":"engine","tags":["silly"],"length":"short","assets":{},"params":{},"texts":{},"levels":[]}';
  v_result jsonb;
  v_case record;
  v_id bigint;
  v_id2 bigint;
  v_id3 bigint;
  i integer;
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
  create function pg_temp.open(p_admin text, p_user uuid, p_anonymous boolean, p_secret text, p_game text, p_body text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.open_comment(%L, %L, %L)', p_secret, p_game, p_body)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id bigint, p_verdict text, p_body text, p_flags text[] default '{}')
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_comment(%L, %s, %L, %L, %L::text[], %L)', p_secret, p_id, p_verdict, p_body, p_flags, 'sql-test')) $f$;
  -- What a player reads of a game's comments (the app's query: the public columns, newest first).
  create function pg_temp.read(p_admin text, p_user uuid, p_anonymous boolean, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select coalesce(jsonb_agg(jsonb_build_object(''id'', x.id, ''body'', x.body, ''handle'', x.author_handle) order by x.created_at desc, x.id desc), ''[]''::jsonb) from (select id, body, author_handle, created_at from public.comments where game_id = %L) x', p_game)) $f$;
  create function pg_temp.post(p_admin text, p_user uuid, p_secret text, p_game text, p_body text)
  returns bigint language plpgsql as $f$
  declare v_open jsonb; v_close jsonb;
  begin
    v_open := pg_temp.open(p_admin, p_user, false, p_secret, p_game, p_body);
    if v_open ->> 'id' is null then raise exception 'FAIL: open_comment: %', v_open; end if;
    v_close := pg_temp.close(p_admin, p_user, p_secret, (v_open ->> 'id')::bigint, 'passed', p_body);
    if v_close ->> 'status' is distinct from 'visible' then raise exception 'FAIL: close_comment passed: %', v_close; end if;
    return (v_open ->> 'id')::bigint;
  end $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', x.anon
  from (values (a, false), (b, false), (c, false), (dn, false), (l, false), (y, true), (t, false), (n, false), (d, false), (tc, false)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestCmA', 'account', 'adult', null), (b, 'guestCmB', 'account', 'adult', null), (c, 'guestCmC', 'account', 'adult', null),
    (dn, 'guestCmD', 'account', 'adult', null), (l, 'guestCmL', 'account', 'adult', null), (y, 'guestCmY', 'anon', 'adult', null),
    (t, 'guestCmT', 'account', 'teen', null), (n, 'guestCmN', 'account', null, null), (d, null, 'account', null, now()), (tc, 'guestCmTc', 'account', 'teen', null);
  update public.profiles set handle = 'sqlcm_ana', avatar = 'star-pink' where id = a;
  update public.profiles set handle = 'sqlcm_ben', avatar = 'bolt-lime' where id = b;
  update public.profiles set handle = 'sqlcm_cleo', avatar = 'heart-ink' where id = c;
  update public.profiles set handle = 'sqlcm_lou', avatar = 'moon-paper' where id = l;
  update public.profiles set handle = 'sqlcm_tia', avatar = 'leaf-lime' where id = t;
  update public.profiles set handle = 'sqlcm_teo', avatar = 'note-ink' where id = tc;
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, definition, status, submitted_by)
  values ('sqltest-cm-house', 'engine', 'runner', 'House Run', 'Swipe And Play', 'swipeandplay', 'runner', '{}', 'short', v_def, 'published', null),
    ('sqltest-cm-cleo', 'engine', 'runner', 'Cleo Run', 'sqlcm_cleo', 'sqlcm_cleo', 'runner', '{}', 'short', v_def, 'published', c),
    ('sqltest-cm-teen', 'engine', 'runner', 'Teen Run', 'sqlcm_teo', 'sqlcm_teo', 'runner', '{}', 'short', v_def, 'published', tc),
    ('sqltest-cm-review', 'engine', 'runner', 'Review Run', 'sqlcm_cleo', 'sqlcm_cleo', 'runner', '{}', 'short', v_def, 'review', c);

  -- 1. No session: none of the functions; reading the table gives zero rows, never an error.
  perform set_config('role', 'anon', true);
  for v_case in select * from (values ('open_comment', format('select public.open_comment(%L, %L, %L)', v_secret, 'sqltest-cm-house', 'hi')), ('close_comment', format('select public.close_comment(%L, 1, %L)', v_secret, 'error')), ('delete_comment', format('select public.delete_comment(%L, 1)', v_secret)), ('report_comment', 'select public.report_comment(1)'), ('comment_counts', 'select count(*) from public.comment_counts(array[''sqltest-cm-house''])'), ('comment_visible', 'select public.comment_visible(''sqltest-cm-house'')')) as x(fn, stmt) loop
    begin
      execute v_case.stmt;
      raise exception 'FAIL: a request without a session called %', v_case.fn using errcode = 'P0001';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('role', v_admin, true);
  passed := passed || 'a request without a session calls none of the comment functions (42501)'::text;

  -- 2. The service secret: wrong, short, missing or the hash itself opens nothing; closing wants it too.
  for v_case in select * from (values ('a wrong secret', 'sqltest-' || repeat('x', 40)), ('a short secret', 'short'), ('no secret', null::text), ('the hash itself', encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'))) as x(what, secret) loop
    v_result := pg_temp.open(v_admin, a, false, v_case.secret, 'sqltest-cm-house', 'Nice game');
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % opened a comment: %', v_case.what, v_result;
    end if;
  end loop;
  if (select count(*) from public.comments x where x.author = a) <> 0 then
    raise exception 'FAIL: a refused call stored a comment';
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, 'sqltest-cm-house', 'Nice game');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, a, 'sqltest-' || repeat('x', 40), v_id, 'passed', 'Nice game');
  if v_result ->> 'code' is distinct from '42501' or (select x.status from public.comments x where x.id = v_id) <> 'hidden' then
    raise exception 'FAIL: close_comment without the secret: %', v_result;
  end if;
  passed := passed || 'open_comment and close_comment refuse a wrong, short or missing service secret (and its hash) with 42501, nothing stored or shown'::text;

  -- 3. Only an account of 16 and over, with a handle.
  for v_case in select * from (values ('an anonymous player who said 16 and over', y, true), ('a teen account', t, false), ('an account without a band', n, false), ('a deleted account', d, false), ('an adult account with an anonymous token', b, true)) as x(what, who, anon) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_case.anon, v_secret, 'sqltest-cm-house', 'Nice game');
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % opened a comment: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, dn, false, v_secret, 'sqltest-cm-house', 'Nice game');
  if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%handle%' then
    raise exception 'FAIL: an account without a handle opened a comment: %', v_result;
  end if;
  passed := passed || 'only a signed-in account of 16 and over comments: an anonymous adult (or an anonymous token), a teen, no band and a deleted account are refused (42501); no handle, 22023 handle'::text;

  -- 4. Off on a teen creator's game and an unpublished one; bad bodies refused.
  for v_case in select * from (values ('a teen creator''s game', 'sqltest-cm-teen'), ('a game in review', 'sqltest-cm-review'), ('no such game', 'sqltest-cm-none')) as x(what, game) loop
    v_result := pg_temp.open(v_admin, a, false, v_secret, v_case.game, 'Nice game');
    if v_result ->> 'code' is distinct from 'P0002' then
      raise exception 'FAIL: a comment opened on %: %', v_case.what, v_result;
    end if;
  end loop;
  for v_case in select * from (values ('empty', ''), ('untrimmed', ' Nice '), ('301 characters', repeat('a', 301)), ('null', null::text)) as x(what, body) loop
    v_result := pg_temp.open(v_admin, a, false, v_secret, 'sqltest-cm-house', v_case.body);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: a % body opened a comment: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'comments are off on a teen creator''s game, a game in review and an unknown id (P0002); an empty, untrimmed, 301-character or missing body is refused (22023)'::text;

  -- 5. Shown only once passed; the body stored only then.
  if (select x.body from public.comments x where x.id = v_id) is not null or pg_temp.read(v_admin, b, false, 'sqltest-cm-house') <> '[]'::jsonb then
    raise exception 'FAIL: an open comment is readable or holds its body';
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Nice game', array['word']);
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a pass with a flag: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, 'passed', 'Nice game');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: another player closed a comment: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Nice game');
  if v_result ->> 'status' is distinct from 'visible' or (select x.body from public.comments x where x.id = v_id) <> 'Nice game' then
    raise exception 'FAIL: close_comment passed: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed', 'Changed');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a comment closed twice: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, 'sqltest-cm-house', 'You are awful');
  v_id2 := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id2, 'refused', 'You are awful');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a refusal without a flag: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id2, 'refused', null, array['insult']);
  if v_result ->> 'verdict' is distinct from 'refused' or (select x.body is null and x.status = 'hidden' and x.flags = array['insult'] from public.comments x where x.id = v_id2) is not true then
    raise exception 'FAIL: close_comment refused: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, 'sqltest-cm-house', 'Model down');
  v_id3 := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id3, 'error', null);
  if v_result ->> 'verdict' is distinct from 'error' or (select x.body is null and x.status = 'hidden' from public.comments x where x.id = v_id3) is not true then
    raise exception 'FAIL: close_comment error: %', v_result;
  end if;
  passed := passed || 'a comment is shown only once the filter passed it and its body is stored only then; a refusal keeps the flags and no body, an error nothing; a pass with a flag, a refusal without one, another player''s close and a second close are refused'::text;

  -- 6. Who reads: adults see visible comments; a guest, a teen, no band, a deleted account and no session see zero rows.
  v_result := pg_temp.read(v_admin, b, false, 'sqltest-cm-house');
  if v_result <> jsonb_build_array(jsonb_build_object('id', v_id, 'body', 'Nice game', 'handle', 'sqlcm_ana')) then
    raise exception 'FAIL: an adult reads the visible comments: %', v_result;
  end if;
  for v_case in select * from (values ('a guest who said 16 and over', y, true), ('a teen', t, false), ('an account without a band', n, false), ('a deleted account', d, false), ('an adult with an anonymous token', b, true)) as x(what, who, anon) loop
    v_result := pg_temp.read(v_admin, v_case.who, v_case.anon, 'sqltest-cm-house');
    if v_result <> '[]'::jsonb then
      raise exception 'FAIL: % read comments: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.comments');
  if v_result is distinct from '0'::jsonb then
    raise exception 'FAIL: a request without a session read comments: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select to_jsonb(count(*)) from (select author from public.comments) x');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read the author''s id: %', v_result;
  end if;
  passed := passed || 'adults read visible comments (public columns only, no author id); a guest, a teen, no band, a deleted account, an anonymous token and a request without a session get zero rows, no error'::text;

  -- 7. A teen creator's game returns no comment to anyone, even one already there; Cleo's game is open.
  v_id2 := pg_temp.post(v_admin, a, v_secret, 'sqltest-cm-cleo', 'Great levels');
  if pg_temp.read(v_admin, b, false, 'sqltest-cm-cleo') -> 0 ->> 'body' is distinct from 'Great levels' then
    raise exception 'FAIL: an adult creator''s game is open to comments';
  end if;
  update public.profiles set age_band = 'teen' where id = c;
  if pg_temp.read(v_admin, b, false, 'sqltest-cm-cleo') <> '[]'::jsonb or pg_temp.read(v_admin, a, false, 'sqltest-cm-cleo') <> '[]'::jsonb or pg_temp.read(v_admin, c, false, 'sqltest-cm-cleo') <> '[]'::jsonb then
    raise exception 'FAIL: a game by a creator under 16 shows comments';
  end if;
  update public.profiles set age_band = 'adult' where id = c;
  passed := passed || 'a game whose creator is under 16 returns no comment to anyone (its author, a reader, its creator), even comments made before'::text;

  -- 8. Reports: the first hides it for everyone, pending review; restore, then remove.
  v_result := pg_temp.call(v_admin, t, false, format('select public.report_comment(%s)', v_id));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a teen reported a comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.report_comment(%s)', v_id));
  if (v_result ->> 'hidden')::boolean is not true or pg_temp.read(v_admin, l, false, 'sqltest-cm-house') <> '[]'::jsonb or pg_temp.read(v_admin, a, false, 'sqltest-cm-house') <> '[]'::jsonb then
    raise exception 'FAIL: the first report hides the comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, format('select public.report_comment(%s)', v_id));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a hidden comment was reported again: %', v_result;
  end if;
  if (select count(*) from private.comment_review_queue q where q.id = v_id and q.open_reports = 1 and q.body = 'Nice game') <> 1 then
    raise exception 'FAIL: the review queue lists the hidden comment';
  end if;
  v_result := private.restore_comment(v_id, 'fine');
  if pg_temp.read(v_admin, l, false, 'sqltest-cm-house') -> 0 ->> 'body' is distinct from 'Nice game' or (select r.status from public.comment_reports r where r.comment_id = v_id and r.reporter = b) <> 'dismissed' then
    raise exception 'FAIL: restore_comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.report_comment(%s)', v_id));
  if (v_result ->> 'hidden')::boolean is not false or pg_temp.read(v_admin, l, false, 'sqltest-cm-house') = '[]'::jsonb then
    raise exception 'FAIL: a dismissed reporter hid the comment again: %', v_result;
  end if;
  begin
    perform private.remove_comment(v_id, ' ');
    raise exception 'FAIL: remove_comment without a reason' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  v_result := pg_temp.call(v_admin, l, false, format('select public.report_comment(%s)', v_id));
  v_result := private.remove_comment(v_id, 'rude');
  if (select x.status from public.comments x where x.id = v_id) <> 'deleted' or (select r.status from public.comment_reports r where r.comment_id = v_id and r.reporter = l) <> 'upheld'
    or (select string_agg(g.action, ',' order by g.id) from private.comment_log g where g.comment_id = v_id) <> 'hide,restore,hide,remove' then
    raise exception 'FAIL: remove_comment: %', v_result;
  end if;
  passed := passed || 'a teen cannot report; the first report hides a comment for everyone and lists it for review; a hidden one cannot be reported; restore shows it again and dismisses the report (that reporter cannot hide it again); remove wants a reason, deletes it, upholds the reports; every step logged'::text;

  -- 9. Delete: the author and the game's creator, nobody else; the secret is required.
  v_id := pg_temp.post(v_admin, b, v_secret, 'sqltest-cm-cleo', 'Ben was here');
  for v_case in select * from (values ('a reader', l), ('a teen', t)) as x(what, who) loop
    v_result := pg_temp.call(v_admin, v_case.who, false, format('select public.delete_comment(%L, %s)', v_secret, v_id));
    if v_result ->> 'code' is distinct from 'P0002' then
      raise exception 'FAIL: % deleted a comment: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.call(v_admin, c, false, format('select public.delete_comment(%L, %s)', 'sqltest-' || repeat('x', 40), v_id));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: delete_comment without the secret: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, c, false, format('select public.delete_comment(%L, %s)', v_secret, v_id));
  if v_result ->> 'by' is distinct from 'creator' or pg_temp.read(v_admin, l, false, 'sqltest-cm-cleo') @> jsonb_build_array(jsonb_build_object('id', v_id)) then
    raise exception 'FAIL: the game''s creator deletes a comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.delete_comment(%L, %s)', v_secret, v_id2));
  if v_result ->> 'by' is distinct from 'author' or pg_temp.read(v_admin, l, false, 'sqltest-cm-cleo') <> '[]'::jsonb then
    raise exception 'FAIL: the author deletes a comment: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.delete_comment(%L, %s)', v_secret, v_id2));
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a comment deleted twice: %', v_result;
  end if;
  passed := passed || 'the game''s creator and the author delete a comment (kept, readable by nobody); a reader, a teen, a second delete (P0002) and a call without the secret (42501) cannot'::text;

  -- 10. The daily limits: the 31st comment and the 11th report of a day (23514).
  for i in 1 .. 30 loop
    v_result := pg_temp.open(v_admin, l, false, v_secret, 'sqltest-cm-house', 'Comment ' || i);
    if v_result ->> 'id' is null then
      raise exception 'FAIL: comment % of 30: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, l, false, v_secret, 'sqltest-cm-house', 'One too many');
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'comments_daily_limit' then
    raise exception 'FAIL: the 31st comment of a day: %', v_result;
  end if;
  for i in 1 .. 11 loop
    v_id := pg_temp.post(v_admin, a, v_secret, 'sqltest-cm-cleo', 'Report me ' || i);
    v_result := pg_temp.call(v_admin, dn, false, format('select public.report_comment(%s)', v_id));
    if i <= 10 and (v_result ->> 'hidden')::boolean is not true then
      raise exception 'FAIL: report % of 10: %', i, v_result;
    end if;
  end loop;
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'comment_reports_daily_limit' then
    raise exception 'FAIL: the 11th comment report of a day: %', v_result;
  end if;
  passed := passed || 'the 31st comment attempt of a day is refused (23514 comments_daily_limit), every attempt counted; the 11th comment report too (23514 comment_reports_daily_limit)'::text;

  -- 11. No client writes the tables, reads the reports or reaches the review.
  for v_case in select * from (values
      ('insert a comment', format('insert into public.comments (game_id, author, body, status, verdict) values (%L, %L, %L, %L, %L)', 'sqltest-cm-house', b, 'x', 'visible', 'passed')),
      ('update a comment', 'update public.comments set body = ''x'' where id > 0'),
      ('delete a comment', 'delete from public.comments where id > 0'),
      ('read the reports', 'select count(*) from public.comment_reports'),
      ('restore a comment', 'select private.restore_comment(1)'),
      ('read the log', 'select count(*) from private.comment_log')) as x(what, stmt) loop
    v_result := pg_temp.call(v_admin, b, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: a client could %: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'no client inserts, updates or deletes a comment, reads the reports or the log, or calls the review (42501)'::text;

  -- 12. comment_counts: adults only; open per game; counts from 20 plays.
  insert into public.event_hourly (game, hour, plays, shares) values ('sqltest-cm-house', date_trunc('hour', now()), 25, 4), ('sqltest-cm-teen', date_trunc('hour', now()), 25, 9), ('sqltest-cm-cleo', date_trunc('hour', now()), 3, 1);
  v_id := pg_temp.post(v_admin, a, v_secret, 'sqltest-cm-house', 'Counted');
  v_result := pg_temp.call(v_admin, b, false, 'select jsonb_object_agg(x.game, jsonb_build_array(x.open, x.comments, x.shares)) from public.comment_counts(array[''sqltest-cm-house'', ''sqltest-cm-teen'', ''sqltest-cm-cleo'', ''sqltest-cm-review'']) x');
  if v_result <> '{"sqltest-cm-house": [true, 1, 4], "sqltest-cm-teen": [false, null, null], "sqltest-cm-cleo": [true, null, null]}'::jsonb then
    raise exception 'FAIL: comment_counts for an adult: %', v_result;
  end if;
  for v_case in select * from (values ('a guest', y, true), ('a teen', t, false), ('an account without a band', n, false)) as x(what, who, anon) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anon, 'select to_jsonb(count(*)) from public.comment_counts(array[''sqltest-cm-house''])');
    if v_result is distinct from '0'::jsonb then
      raise exception 'FAIL: comment_counts answered %: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'comment_counts answers adults only (a guest, a teen and no band get no rows): open per game (off for a teen creator''s game), visible comments and shares only from 20 plays, never a teen creator''s'::text;

  -- 13. A new handle reaches the comments.
  update public.profiles set handle = 'sqlcm_ana2', avatar = 'drop-pink' where id = a;
  if (select x.author_handle || ' ' || x.author_avatar from public.comments x where x.id = v_id) <> 'sqlcm_ana2 drop-pink' then
    raise exception 'FAIL: a new handle did not reach the comments';
  end if;
  passed := passed || 'a profile''s new handle and avatar reach its comments (a trigger)'::text;

  -- 14. delete_my_data takes the author's comments; its comment reports lose the reporter.
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if (v_result ->> 'comments')::integer < 14 or (select count(*) from public.comments x where x.author = a) <> 0 then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, 'select public.delete_my_data()');
  if (select count(*) from public.comment_reports r where r.reporter = l) <> 0 then
    raise exception 'FAIL: delete_my_data kept the reporter: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s comments (and says how many) and takes the reporter off its comment reports'::text;

  raise exception 'PASS: all % comment checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
