-- Step 41: developer submissions (open_submission, close_submission, my_submissions, review_submissions,
-- review_submission, delete_my_data). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko)
-- after the migrations. Never on prod.
--
-- One DO block: it adds a TEST service secret's hash and a TEST review secret's hash (the real ones are
-- never needed here), makes an adult account (Ana), a second adult account, an anonymous player who
-- declared 16 and over, a teen account, an account without a band, a deleted adult and an adult for the
-- daily limit, then calls the functions AS those players (the "authenticated" role with their JWT
-- claims, as PostgREST does) and as a caller without a session ("anon"), checking: a request without a
-- session calls none of the sender's functions and the owner's refuse it without the secret; a wrong,
-- short or missing service secret opens nothing; only a signed-in account of 16 and over submits (the
-- anonymous adult, the teen, the account without a band and the deleted one are refused); the fields are
-- checked (22023, nothing stored); a submission opens 'uploading' keyed submissions/<user>/<sha256>.zip,
-- closes into review, the same zip again answers the same submission (nothing counted), a failed store
-- drops it; the 4th upload of a day is refused with 23514 build_submissions_daily_limit; a caller sees its
-- own builds and its own creator games (a removed one as rejected with the review's reason) and nothing
-- of anyone else's; no client reads or writes the table; statuses move only through review_submission
-- with the owner's secret (report -> checked, publish only a checked build that passed, reject with a
-- reason, nothing after a decision); the key must be its owner's and hash's; delete_my_data takes the
-- submissions. The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the
-- message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  v_review text := 'sqlreview-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  v_build jsonb := '{"sha256":"1111111111111111111111111111111111111111111111111111111111111111","bytes":2048,"files":3,"entry":"index.html","title":"Lantern Leap","moods":["quick-reflex","silly"],"length":"short","category":"runner","note":"  My first game  ","rights":true,"rules":true}';
  v_game jsonb := '{"id":"sqltest-s1","template":"runner","version":"1.1.0","title":"Editor Dash","creator":"x","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{},"texts":{"title":"Editor Dash"},"levels":[{"pattern":"flat","seed":1}]}';
  v_report jsonb := '{"tool":"sap-check","version":"1.0.0","verdict":"pass","checks":[{"id":"sandbox","status":"pass"}],"handleMode":false}';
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
  create function pg_temp.open(p_admin text, p_user uuid, p_anonymous boolean, p_secret text, p_build jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.open_submission(%L, %L::jsonb)', p_secret, p_build)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id bigint, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_submission(%L, %s, %L)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.mine(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, 'select coalesce(jsonb_agg(to_jsonb(m) order by m.kind, m.id), ''[]''::jsonb) from public.my_submissions() m') $f$;
  create function pg_temp.review(p_admin text, p_secret text, p_id bigint, p_action text, p_report jsonb default null, p_text text default null)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, '00000000-0000-0000-0000-000000000000', true, format('select public.review_submission(%L, %s, %L, %L::jsonb, %L)', p_secret, p_id, p_action, p_report, p_text)) $f$;
  create function pg_temp.rows(p_user uuid) returns bigint language sql as $f$ select count(*) from public.submissions s where s.user_id = p_user $f$;
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'c') $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_secrets (hash, note) values (encode(sha256(convert_to(v_review, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', x.anon, x.meta
  from (values (a, false, '{"given_name":"Ana"}'::jsonb), (b, false, '{}'::jsonb), (y, true, '{}'::jsonb), (t, false, '{}'::jsonb), (n, false, '{}'::jsonb), (d, false, '{}'::jsonb), (l, false, '{}'::jsonb)) as x(u, anon, meta);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestSubA', 'account', 'adult', null), (b, 'guestSubB', 'account', 'adult', null), (y, 'guestSubY', 'anon', 'adult', null),
    (t, 'guestSubT', 'account', 'teen', null), (n, 'guestSubN', 'account', null, null), (d, null, 'account', null, now()), (l, 'guestSubL', 'account', 'adult', null);

  -- 1. No session: none of the sender's functions; the owner's refuse without the secret.
  perform set_config('role', 'anon', true);
  for v_case in select * from (values ('open_submission', format('select public.open_submission(%L, %L::jsonb)', v_secret, v_build)), ('close_submission', format('select public.close_submission(%L, 1, true)', v_secret)), ('my_submissions', 'select count(*) from public.my_submissions()')) as c(fn, stmt) loop
    begin
      execute v_case.stmt;
      raise exception 'FAIL: a request without a session called %', v_case.fn using errcode = 'P0001';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.review_submissions('sqlreview-' || repeat('x', 40));
    raise exception 'FAIL: review_submissions answered a wrong secret' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  passed := passed || 'a request without a session calls none of the sender''s functions; the owner''s refuse a wrong secret (42501)'::text;

  -- 2. The service secret: wrong, short, missing or the hash itself opens nothing.
  for v_case in select * from (values ('a wrong secret', 'sqltest-' || repeat('x', 40)), ('a short secret', 'short'), ('no secret', null::text), ('the hash itself', encode(sha256(convert_to(v_secret, 'UTF8')), 'hex')), ('the review secret', v_review)) as c(what, secret) loop
    v_result := pg_temp.open(v_admin, a, false, v_case.secret, v_build);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % opened a submission: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.rows(a) <> 0 then
    raise exception 'FAIL: a refused call stored a submission';
  end if;
  passed := passed || 'open_submission refuses a wrong, short or missing service secret (and its hash, and the review secret) with 42501, nothing stored'::text;

  -- 3. Only a signed-in account of 16 and over: an anonymous adult, a teen, no band, a deleted account are refused.
  for v_case in select * from (values ('an anonymous player who said 16 and over', y, true), ('a teen account', t, false), ('an account without a band', n, false), ('a deleted account', d, false)) as c(what, who, anon) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_case.anon, v_secret, v_build);
    if v_result ->> 'code' is distinct from '42501' or pg_temp.rows(v_case.who) <> 0 then
      raise exception 'FAIL: % opened a submission: %', v_case.what, v_result;
    end if;
  end loop;
  -- The JWT decides too: an account's profile with an anonymous token is refused.
  v_result := pg_temp.open(v_admin, a, true, v_secret, v_build);
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: an anonymous token opened a submission: %', v_result;
  end if;
  passed := passed || 'only a signed-in account of 16 and over submits: an anonymous adult (or an anonymous token), a teen, no band and a deleted account are refused (42501)'::text;

  -- 4. The fields: each wrong one refused with 22023, nothing stored.
  for v_case in select * from (values
      ('no hash', v_build - 'sha256'), ('an upper-case hash', jsonb_set(v_build, '{sha256}', to_jsonb(repeat('A', 64)))),
      ('a zip over 15 MB', jsonb_set(v_build, '{bytes}', '15728641')), ('no files', jsonb_set(v_build, '{files}', '0')),
      ('a page that is not index.html', jsonb_set(v_build, '{entry}', '"game.html"')), ('an entry that climbs out', jsonb_set(v_build, '{entry}', '"../index.html"')),
      ('an entry two folders down', jsonb_set(v_build, '{entry}', '"a/b/index.html"')),
      ('an empty title', jsonb_set(v_build, '{title}', '"   "')), ('a title of 61', jsonb_set(v_build, '{title}', to_jsonb(repeat('t', 61)))),
      ('no mood', jsonb_set(v_build, '{moods}', '[]')), ('four moods', jsonb_set(v_build, '{moods}', '["chill","aim","silly","rhythm"]')),
      ('an unknown mood', jsonb_set(v_build, '{moods}', '["spooky"]')), ('a mood twice', jsonb_set(v_build, '{moods}', '["aim","aim"]')),
      ('a length', jsonb_set(v_build, '{length}', '"long"')), ('a category', jsonb_set(v_build, '{category}', '"shooter"')),
      ('a note of 501', jsonb_set(v_build, '{note}', to_jsonb(repeat('n', 501)))), ('no rights tick', jsonb_set(v_build, '{rights}', 'false')),
      ('no rules tick', v_build - 'rules'), ('a field of its own', v_build || '{"key":"submissions/x"}'::jsonb)) as c(what, build) loop
    v_result := pg_temp.open(v_admin, a, false, v_secret, v_case.build);
    if v_result ->> 'code' is distinct from '22023' or pg_temp.rows(a) <> 0 then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || '19 wrong fields (hash, size, files, entry page, title, moods, length, category, note, the two ticks, an extra field) refused with 22023, nothing stored'::text;

  -- 5. Open, then close into review; the same zip again is the same submission; a failed store drops it.
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_build);
  v_id := (v_result ->> 'id')::bigint;
  if v_result ->> 'status' is distinct from 'uploading' or (v_result ->> 'reused')::boolean or v_result ->> 'key' is distinct from 'submissions/' || a::text || '/' || repeat('1', 64) || '.zip' then
    raise exception 'FAIL: the opening: %', v_result;
  end if;
  if (select s.creator || '|' || s.title || '|' || coalesce(s.note, '') || '|' || array_to_string(s.moods, ',') from public.submissions s where s.id = v_id) <> 'Ana|Lantern Leap|My first game|quick-reflex,silly' then
    raise exception 'FAIL: the stored fields: %', (select to_jsonb(s) from public.submissions s where s.id = v_id);
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, true);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: another player closed the submission: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, 'sqltest-' || repeat('y', 40), v_id, true);
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a close without the secret: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, true);
  if v_result ->> 'status' is distinct from 'review' or (select s.status from public.submissions s where s.id = v_id) <> 'review' then
    raise exception 'FAIL: the close: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_build, '{title}', '"Another title"'));
  if (v_result ->> 'id')::bigint is distinct from v_id or not (v_result ->> 'reused')::boolean or v_result ->> 'status' <> 'review' or pg_temp.rows(a) <> 1 then
    raise exception 'FAIL: the same zip again: % (rows %)', v_result, pg_temp.rows(a);
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(repeat('2', 64))));
  v_id2 := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id2, false);
  if v_result ->> 'status' is distinct from 'gone' or exists (select 1 from public.submissions s where s.id = v_id2) then
    raise exception 'FAIL: a failed store kept its submission: %', v_result;
  end if;
  passed := passed || 'a submission opens uploading (keyed submissions/<user>/<sha256>.zip, the server''s creator name, the trimmed note), closes into review with the secret (another player P0002); the same zip again is the same submission; a failed store drops it'::text;

  -- 6. The daily limit: 3 a day; the 4th refused with 23514 build_submissions_daily_limit; the same zip still answers.
  for i in 1..3 loop
    v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(i))));
    if v_result ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL: upload % of the day: %', i, v_result;
    end if;
    perform pg_temp.close(v_admin, l, v_secret, (v_result ->> 'id')::bigint, true);
  end loop;
  v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(4))));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'build_submissions_daily_limit' or pg_temp.rows(l) <> 3 then
    raise exception 'FAIL: the 4th upload of the day: % (rows %)', v_result, pg_temp.rows(l);
  end if;
  v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(2))));
  if not coalesce((v_result ->> 'reused')::boolean, false) then
    raise exception 'FAIL: the same zip past the limit: %', v_result;
  end if;
  passed := passed || 'the 4th upload of a day is refused with 23514 build_submissions_daily_limit (a zip already sent still answers)'::text;

  -- 7. One list per sender: its builds and its creator games; a removed creator game reads rejected with the reason; nothing of anyone else's.
  v_result := pg_temp.call(v_admin, a, false, format('select public.submit_game(%L::jsonb)', v_game));
  if v_result ->> 'status' is distinct from 'review' then
    raise exception 'FAIL: the creator game: %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a, false);
  if jsonb_array_length(v_result) <> 2
    or v_result -> 0 ->> 'kind' <> 'build' or v_result -> 0 ->> 'id' <> v_id::text or v_result -> 0 ->> 'status' <> 'review' or v_result -> 0 ->> 'title' <> 'Lantern Leap'
    or v_result -> 1 ->> 'kind' <> 'game' or v_result -> 1 ->> 'id' <> 'sqltest-s1' or v_result -> 1 ->> 'status' <> 'review' then
    raise exception 'FAIL: the sender''s list: %', v_result;
  end if;
  perform private.remove_game('sqltest-s1', 'Copied art from a film');
  v_result := pg_temp.mine(v_admin, a, false);
  if v_result -> 1 ->> 'status' <> 'rejected' or v_result -> 1 ->> 'reason' <> 'Copied art from a film' then
    raise exception 'FAIL: a removed creator game in the list: %', v_result;
  end if;
  for v_case in select * from (values ('another account', b, false), ('the anonymous player', y, true)) as c(what, who, anon) loop
    v_result := pg_temp.mine(v_admin, v_case.who, v_case.anon);
    if jsonb_array_length(v_result) <> 0 then
      raise exception 'FAIL: % sees: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'my_submissions lists the caller''s builds and creator games (a removed one as rejected with the review''s reason) and nothing of anyone else''s'::text;

  -- 8. No client reads or writes the table: statuses move through the owner's function only.
  for v_case in select * from (values
      ('a read', 'select count(*)::text::jsonb from public.submissions'),
      ('an insert', format('insert into public.submissions (user_id, key, sha256, bytes, files, entry, title, moods, length, category, creator, rights_confirmed, rules_confirmed) values (%L, %L, %L, 100, 1, ''index.html'', ''x'', ''{aim}'', ''short'', ''runner'', ''x'', true, true) returning 1', a, 'submissions/' || a::text || '/' || repeat('9', 64) || '.zip', repeat('9', 64))),
      ('an update', 'update public.submissions set status = ''published'', game = ''x'' where status = ''review'' returning 1'),
      ('a delete', 'delete from public.submissions where status = ''review'' returning 1'),
      ('a read of the review secrets', 'select count(*)::text::jsonb from private.review_secrets'),
      ('review_submission without the owner''s secret', format('select public.review_submission(%L, %s, ''publish'', null, ''lantern-leap'')', v_secret, v_id))) as c(what, stmt) loop
    v_result := pg_temp.call(v_admin, a, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % by a client: %', v_case.what, v_result;
    end if;
  end loop;
  if (select s.status from public.submissions s where s.id = v_id) <> 'review' then
    raise exception 'FAIL: a client moved the status';
  end if;
  passed := passed || 'no client reads, inserts, updates or deletes a submission or reads the review secrets; review_submission with the service secret is refused (42501)'::text;

  -- 9. The owner's review: report -> checked; publish only a checked build that passed, with its id; reject with a reason; nothing after a decision.
  v_result := pg_temp.review(v_admin, v_review, v_id, 'publish', null, 'lantern-leap');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an unchecked build was published: %', v_result;
  end if;
  for v_case in select * from (values ('not a report', '{"verdict":"pass"}'::jsonb), ('an unknown verdict', jsonb_set(v_report, '{verdict}', '"great"')), ('no checks', v_report - 'checks')) as c(what, report) loop
    v_result := pg_temp.review(v_admin, v_review, v_id, 'report', v_case.report);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: % was recorded: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.review(v_admin, v_review, v_id, 'report', v_report);
  if v_result ->> 'status' is distinct from 'checked' or v_result ->> 'verdict' is distinct from 'pass' or (select s.report ->> 'tool' from public.submissions s where s.id = v_id) <> 'sap-check' then
    raise exception 'FAIL: the report: %', v_result;
  end if;
  v_result := pg_temp.review(v_admin, v_review, v_id, 'publish', null, 'Not An Id');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: published under a bad id: %', v_result;
  end if;
  v_result := pg_temp.review(v_admin, v_review, v_id, 'publish', null, 'lantern-leap');
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from 'lantern-leap' then
    raise exception 'FAIL: the publish: %', v_result;
  end if;
  for v_case in select * from (values ('reject', null::jsonb), ('report', v_report)) as c(action, report) loop
    v_result := pg_temp.review(v_admin, v_review, v_id, v_case.action, v_case.report, 'too late');
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: % after the publish: %', v_case.action, v_result;
    end if;
  end loop;
  -- A failing build: checked, never published; rejected with a reason (none, or over 200 characters, is refused).
  v_id3 := (pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(1)))) ->> 'id')::bigint;
  perform pg_temp.review(v_admin, v_review, v_id3, 'report', jsonb_set(v_report, '{verdict}', '"fail"'));
  v_result := pg_temp.review(v_admin, v_review, v_id3, 'publish', null, 'failing-game');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a build that failed the checker was published: %', v_result;
  end if;
  for v_case in select * from (values ('no reason', null::text), ('a blank reason', '   '), ('a reason of 201', repeat('r', 201))) as c(what, reason) loop
    v_result := pg_temp.review(v_admin, v_review, v_id3, 'reject', null, v_case.reason);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: a rejection with % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.review(v_admin, v_review, v_id3, 'reject', null, 'Sandbox: it loads a script from another site.');
  if v_result ->> 'status' is distinct from 'rejected' or v_result ->> 'reason' is distinct from 'Sandbox: it loads a script from another site.' then
    raise exception 'FAIL: the rejection: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, l, false, 'select jsonb_agg(m.status || '':'' || coalesce(m.reason, '''')) from public.my_submissions() m where m.kind = ''build''');
  if not v_result @> to_jsonb(array['rejected:Sandbox: it loads a script from another site.']) then
    raise exception 'FAIL: the sender does not read its rejection: %', v_result;
  end if;
  v_result := pg_temp.review(v_admin, v_review, 999999999, 'reject', null, 'x');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a decision on no submission: %', v_result;
  end if;
  v_result := pg_temp.review(v_admin, v_review, v_id3, 'approve', null, 'x');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an unknown action: %', v_result;
  end if;
  passed := passed || 'with the owner''s secret: a sap-check report checks a build (anything else refused), only a checked build that passed is published under a catalog id, a rejection needs a reason of 1 to 200 characters and the sender reads it; nothing moves after a decision'::text;

  -- 10. The owner's list: every build but the open uploads, newest first, or one by id; anon may call it with the secret.
  perform set_config('role', 'anon', true);
  if (select count(*) from public.review_submissions(v_review) r where r.user_id in (a, l)) <> 4 or (select r.status from public.review_submissions(v_review, v_id) r) <> 'published' then
    perform set_config('role', v_admin, true);
    raise exception 'FAIL: the owner''s list';
  end if;
  perform set_config('role', v_admin, true);
  passed := passed || 'review_submissions lists the uploaded builds (one by id) for the review secret alone, from the CLI''s publishable key'::text;

  -- 11. The key must be its owner's and its hash's, even from the owner of the database.
  begin
    insert into public.submissions (user_id, key, sha256, bytes, files, entry, title, moods, length, category, creator, rights_confirmed, rules_confirmed)
    values (a, 'submissions/' || b::text || '/' || repeat('8', 64) || '.zip', repeat('8', 64), 100, 1, 'index.html', 'x', '{aim}', 'short', 'runner', 'x', true, true);
    raise exception 'FAIL: a key of another player was stored' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'a submission''s key must be submissions/<its user>/<its sha256>.zip (a check constraint)'::text;

  -- 12. delete_my_data takes the submissions.
  v_result := pg_temp.call(v_admin, l, false, 'select public.delete_my_data()');
  if (v_result ->> 'submissions')::integer <> 3 or pg_temp.rows(l) <> 0 then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s submissions (and says how many)'::text;

  raise exception 'PASS: all % submission checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
