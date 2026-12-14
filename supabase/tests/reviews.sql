-- The merge, step 7: the automated review of games made in mMiner Studio (20261208030000_reviews.sql:
-- private.review_job_secrets, public.reviews, open_review, close_review, my_reviews, claim_review, finish_review,
-- delete_my_data). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, that one last.
-- Never on prod. Written with the migration, NOT RUN yet: the owner runs it once the migration is applied.
-- 2026-12-14: my_reviews also answers `replaces` (20261214010000_game_updates.sql), so check 7 reads that column and this
-- test needs that migration. Trial-run with it on production as one query, rolled back: PASS, all 14 checks.
--
-- One DO block: it adds a TEST service secret's hash, a TEST review job secret's hash and a TEST owner's review secret's
-- hash (the real ones are never needed here), makes an adult account (Ana), a second adult (Bo), a teen account with a
-- handle, an anonymous player who declared 16 and over, an account without a band, a deleted account, an adult for the
-- daily limit and an adult whose creator page a report holds, then calls the upload functions AS those players (the
-- "authenticated" role with their JWT claims, as PostgREST does) and the job's functions as a caller without a session
-- ("anon", the publishable key alone, as the review job does), checking: a request without a session calls none of the
-- upload functions and the job's refuse every secret but the job's (the service secret, the owner's review secret, a
-- hash); a wrong, short or missing service secret (or the job's) opens nothing; only a signed-in account of 13 and over
-- sends a build (the anonymous adult, an anonymous token, no band and a deleted account are refused; a teen is taken);
-- the build's facts are checked (22023, nothing stored); a review opens 'uploading' keyed reviews/<user>/<sha256>.zip,
-- closes into the queue (another player cannot), the same zip again answers the same review (nothing counted), a failed
-- store drops it; the 6th upload of a day is refused with 23514 reviews_daily_limit; a caller sees its own reviews (never
-- one uploading) and nothing of anyone else's; no client reads or writes the table or the job secrets; the job claims the
-- oldest queued review with its band and whether the account may publish (a held creator may not), one at a time; a
-- finish is checked (verdicts, reasons, the listing) and published adds the games row (u-<12 hex>, submitted, html5,
-- /u/<id>/, the publisher's name or handle, submitted_by, published) in the same transaction, clients read it, a teen's
-- carries the handle, a held creator's is refused with account; reasons are cut to 20 and their texts to 200; a review
-- left reviewing for 15 minutes goes back to the queue and after 3 claims ends in error; one in error sent again goes
-- back to the queue, not counted; the queue answers no row when empty; the key and the game must be the review's own;
-- delete_my_data takes the reviews and the published game. The block ALWAYS ends with an error on purpose, so nothing it
-- made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  v_job text := 'sqljob-' || md5(random()::text) || md5(random()::text);
  v_review text := 'sqlreview-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  h uuid := gen_random_uuid();
  v_build jsonb := '{"sha256":"1111111111111111111111111111111111111111111111111111111111111111","bytes":2048}';
  v_listing jsonb := '{"title":"  Lantern Leap  ","moods":["silly","chill"],"length":"short","category":"physics","handleMode":true}';
  v_result jsonb;
  v_reasons jsonb;
  v_case record;
  v_id uuid;
  v_id2 uuid;
  v_teen uuid;
  v_teen2 uuid;
  v_held uuid;
  v_stale uuid;
  v_game text;
  v_game2 text;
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
  -- A call without a session (the publishable key alone: the review job's calls).
  create function pg_temp.anon(p_admin text, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('role', 'anon', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
    end;
    perform set_config('role', p_admin, true);
    return v_out;
  end $f$;
  create function pg_temp.open(p_admin text, p_user uuid, p_anonymous boolean, p_secret text, p_build jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.open_review(%L, %L::jsonb)', p_secret, p_build)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id uuid, p_stored boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_review(%L, %L::uuid, %L)', p_secret, p_id, p_stored)) $f$;
  create function pg_temp.mine(p_admin text, p_user uuid, p_anonymous boolean)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, 'select coalesce(jsonb_agg(to_jsonb(m) - ''i'' order by m.i), ''[]''::jsonb) from public.my_reviews() with ordinality as m(id, title, status, reasons, game, created_at, replaces, i)') $f$;
  create function pg_temp.claim(p_admin text, p_secret text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce(jsonb_agg(to_jsonb(c)), ''[]''::jsonb) from public.claim_review(%L) c', p_secret)) $f$;
  -- The one review a claim gave (a FAIL when it gave none or a refusal).
  create function pg_temp.claimed(p_admin text, p_secret text)
  returns jsonb language plpgsql as $f$
  declare v jsonb := pg_temp.claim(p_admin, p_secret);
  begin
    if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v) <> 1 then
      raise exception 'FAIL: claim_review gave %', v;
    end if;
    return v -> 0;
  end $f$;
  create function pg_temp.finish(p_admin text, p_secret text, p_id uuid, p_verdict text, p_reasons jsonb, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.finish_review(%L, %L::uuid, %L, %L::jsonb, %L::jsonb)', p_secret, p_id, p_verdict, p_reasons, p_game)) $f$;
  create function pg_temp.rows(p_user uuid) returns bigint language sql as $f$ select count(*) from public.reviews r where r.user_id = p_user $f$;
  create function pg_temp.status(p_id uuid) returns text language sql as $f$ select r.status from public.reviews r where r.id = p_id $f$;
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'c') $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_job_secrets (hash, note) values (encode(sha256(convert_to(v_job, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_secrets (hash, note) values (encode(sha256(convert_to(v_review, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', x.anon, x.meta
  from (values (a, false, '{"given_name":"Ana"}'::jsonb), (b, false, '{"given_name":"Bo"}'::jsonb), (t, false, '{"given_name":"Tina"}'::jsonb), (y, true, '{}'::jsonb),
    (n, false, '{}'::jsonb), (d, false, '{}'::jsonb), (l, false, '{}'::jsonb), (h, false, '{}'::jsonb)) as x(u, anon, meta);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestRevA', 'account', 'adult', null, null, 'visible'), (b, 'guestRevB', 'account', 'adult', null, null, 'visible'),
    (t, 'guestRevT', 'account', 'teen', null, 'sqltest_tina', 'visible'), (y, 'guestRevY', 'anon', 'adult', null, null, 'visible'),
    (n, 'guestRevN', 'account', null, null, null, 'visible'), (d, null, 'account', null, now(), null, 'visible'),
    (l, 'guestRevL', 'account', 'adult', null, null, 'visible'), (h, 'guestRevH', 'account', 'adult', null, 'sqltest_held', 'review');

  -- 1. No session: none of the upload functions; the job's refuse every secret but the job's.
  perform set_config('role', 'anon', true);
  for v_case in select * from (values ('open_review', format('select public.open_review(%L, %L::jsonb)', v_secret, v_build)), ('close_review', format('select public.close_review(%L, %L::uuid, true)', v_secret, gen_random_uuid())), ('my_reviews', 'select count(*) from public.my_reviews()')) as c(fn, stmt) loop
    begin
      execute v_case.stmt;
      raise exception 'FAIL: a request without a session called %', v_case.fn using errcode = 'P0001';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('role', v_admin, true);
  for v_case in select * from (values ('a wrong secret', 'sqljob-' || repeat('x', 40)), ('no secret', null::text), ('the service secret', v_secret), ('the owner''s review secret', v_review), ('the job secret''s hash', encode(sha256(convert_to(v_job, 'UTF8')), 'hex'))) as c(what, secret) loop
    v_result := pg_temp.claim(v_admin, v_case.secret);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: claim_review took %: %', v_case.what, v_result;
    end if;
    v_result := pg_temp.finish(v_admin, v_case.secret, gen_random_uuid(), 'error', null, null);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: finish_review took %: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'a request without a session calls none of the upload functions; claim_review and finish_review refuse a wrong secret, the service secret, the owner''s review secret and the job secret''s hash (42501)'::text;

  -- 2. The service secret: wrong, short, missing, its hash, the job's or the owner's opens nothing.
  for v_case in select * from (values ('a wrong secret', 'sqltest-' || repeat('x', 40)), ('a short secret', 'short'), ('no secret', null::text), ('the hash itself', encode(sha256(convert_to(v_secret, 'UTF8')), 'hex')), ('the job secret', v_job), ('the owner''s review secret', v_review)) as c(what, secret) loop
    v_result := pg_temp.open(v_admin, a, false, v_case.secret, v_build);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % opened a review: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.rows(a) <> 0 then
    raise exception 'FAIL: a refused call stored a review';
  end if;
  passed := passed || 'open_review refuses a wrong, short or missing service secret (and its hash, the job''s and the owner''s) with 42501, nothing stored'::text;

  -- 3. Only a signed-in account of 13 and over: an anonymous adult, an anonymous token, no band, a deleted account are refused; a teen is taken.
  for v_case in select * from (values ('an anonymous player who said 16 and over', y, true), ('an account''s profile with an anonymous token', a, true), ('an account without a band', n, false), ('a deleted account', d, false)) as c(what, who, anon) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_case.anon, v_secret, v_build);
    if v_result ->> 'code' is distinct from '42501' or pg_temp.rows(v_case.who) <> 0 then
      raise exception 'FAIL: % opened a review: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, t, false, v_secret, v_build);
  v_teen := (v_result ->> 'id')::uuid;
  if v_result ->> 'status' is distinct from 'uploading' or pg_temp.close(v_admin, t, v_secret, v_teen, true) ->> 'status' is distinct from 'queued' then
    raise exception 'FAIL: a teen account: %', v_result;
  end if;
  passed := passed || 'only a signed-in account of 13 and over sends a build: an anonymous adult (or an anonymous token), no band and a deleted account are refused (42501); a teen is taken'::text;

  -- 4. The build's facts: each wrong one refused with 22023, nothing stored.
  for v_case in select * from (values
      ('no build', null::jsonb), ('a list', '[]'::jsonb), ('no hash', v_build - 'sha256'), ('an upper-case hash', jsonb_set(v_build, '{sha256}', to_jsonb(repeat('A', 64)))),
      ('a short hash', jsonb_set(v_build, '{sha256}', '"abc"')), ('a hash as a number', jsonb_set(v_build, '{sha256}', '1')),
      ('no size', v_build - 'bytes'), ('a size as text', jsonb_set(v_build, '{bytes}', '"2048"')), ('a size of 21', jsonb_set(v_build, '{bytes}', '21')),
      ('a zip over 15 MB', jsonb_set(v_build, '{bytes}', '15728641')), ('a size with a fraction', jsonb_set(v_build, '{bytes}', '2048.5')),
      ('a field of its own', v_build || '{"title":"Lantern Leap"}'::jsonb)) as c(what, build) loop
    v_result := pg_temp.open(v_admin, a, false, v_secret, v_case.build);
    if v_result ->> 'code' is distinct from '22023' or pg_temp.rows(a) <> 0 then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || '12 wrong builds (none, a list, the hash, the size, a field of its own) refused with 22023, nothing stored'::text;

  -- 5. Open, then close into the queue; the same zip again is the same review; a failed store drops it.
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_build);
  v_id := (v_result ->> 'id')::uuid;
  if v_result ->> 'status' is distinct from 'uploading' or (v_result ->> 'reused')::boolean or v_result ->> 'key' is distinct from 'reviews/' || a::text || '/' || repeat('1', 64) || '.zip'
    or (select r.bytes from public.reviews r where r.id = v_id) <> 2048 then
    raise exception 'FAIL: the opening: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, true);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: another player closed the review: %', v_result;
  end if;
  perform pg_temp.close(v_admin, b, v_secret, v_id, false);
  if pg_temp.status(v_id) is distinct from 'uploading' then
    raise exception 'FAIL: another player dropped the review';
  end if;
  v_result := pg_temp.close(v_admin, a, 'sqltest-' || repeat('y', 40), v_id, true);
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a close without the secret: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, true);
  if v_result ->> 'status' is distinct from 'queued' or pg_temp.status(v_id) is distinct from 'queued' then
    raise exception 'FAIL: the close: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_build);
  if (v_result ->> 'id')::uuid is distinct from v_id or not (v_result ->> 'reused')::boolean or v_result ->> 'status' <> 'queued' or pg_temp.rows(a) <> 1 then
    raise exception 'FAIL: the same zip again: % (rows %)', v_result, pg_temp.rows(a);
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(repeat('2', 64))));
  v_id2 := (v_result ->> 'id')::uuid;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id2, false);
  if v_result ->> 'status' is distinct from 'gone' or exists (select 1 from public.reviews r where r.id = v_id2) then
    raise exception 'FAIL: a failed store kept its review: %', v_result;
  end if;
  passed := passed || 'a review opens uploading (keyed reviews/<user>/<sha256>.zip, its size), closes into the queue with the secret (another player P0002 and drops nothing); the same zip again is the same review; a failed store drops it'::text;

  -- 6. The daily limit: 5 a day; the 6th refused with 23514 reviews_daily_limit; the same zip still answers. Since
  -- 20261209040000_new_creators.sql a creator is new (2 a day: supabase/tests/new_creators.sql) until a published game of
  -- theirs is a week old, so this player gets one first.
  insert into public.games (id, source, template, title, creator, category, moods, length, build_url, status, submitted_by, created_at)
  values ('u-11a170000011', 'submitted', 'html5', 'Limit Hop', 'a player', 'runner', '{}', 'short', '/u/u-11a170000011/', 'published', l, now() - interval '8 days');
  for i in 1..5 loop
    v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(i))));
    if v_result ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL: build % of the day: %', i, v_result;
    end if;
    perform pg_temp.close(v_admin, l, v_secret, (v_result ->> 'id')::uuid, true);
  end loop;
  v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(6))));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'reviews_daily_limit' or pg_temp.rows(l) <> 5 then
    raise exception 'FAIL: the 6th build of the day: % (rows %)', v_result, pg_temp.rows(l);
  end if;
  v_result := pg_temp.open(v_admin, l, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(pg_temp.sha(2))));
  if not coalesce((v_result ->> 'reused')::boolean, false) then
    raise exception 'FAIL: the same zip past the limit: %', v_result;
  end if;
  passed := passed || 'the 6th build of a day is refused with 23514 reviews_daily_limit (a zip already sent still answers)'::text;

  -- 7. Each creator's list: its own reviews, never one still uploading; nothing of anyone else's.
  v_id2 := (pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(repeat('3', 64)))) ->> 'id')::uuid;
  v_result := pg_temp.mine(v_admin, a, false);
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'id' <> v_id::text or v_result -> 0 ->> 'status' <> 'queued' or v_result -> 0 -> 'reasons' <> '[]'::jsonb
    or v_result -> 0 ->> 'game' is not null or v_result -> 0 ->> 'title' is not null
    or (select array_agg(k order by k) from jsonb_object_keys(v_result -> 0) k) <> array['created_at', 'game', 'id', 'reasons', 'replaces', 'status', 'title']
    or v_result -> 0 ->> 'replaces' is not null then
    raise exception 'FAIL: the creator''s list: %', v_result;
  end if;
  perform pg_temp.close(v_admin, a, v_secret, v_id2, false);
  for v_case in select * from (values ('another account', b, false), ('the anonymous player', y, true)) as c(what, who, anon) loop
    v_result := pg_temp.mine(v_admin, v_case.who, v_case.anon);
    if jsonb_array_length(v_result) <> 0 then
      raise exception 'FAIL: % sees: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'my_reviews lists the caller''s reviews (id, title, status, reasons, game, created_at, replaces; never one uploading) and nothing of anyone else''s'::text;

  -- 8. No client reads or writes the table or the job secrets; the job's calls refuse the service secret from a session too.
  for v_case in select * from (values
      ('a read', 'select count(*)::text::jsonb from public.reviews'),
      ('an insert', format('insert into public.reviews (user_id, key, sha256, bytes) values (%L, %L, %L, 100) returning 1', a, 'reviews/' || a::text || '/' || repeat('9', 64) || '.zip', repeat('9', 64))),
      ('an update', 'update public.reviews set status = ''published'' where status = ''queued'' returning 1'),
      ('a delete', 'delete from public.reviews where status = ''queued'' returning 1'),
      ('a read of the job secrets', 'select count(*)::text::jsonb from private.review_job_secrets'),
      ('claim_review with the service secret', format('select coalesce(jsonb_agg(to_jsonb(c)), ''[]''::jsonb) from public.claim_review(%L) c', v_secret)),
      ('finish_review with the service secret', format('select public.finish_review(%L, %L::uuid, ''published'', null, %L::jsonb)', v_secret, v_id, v_listing))) as c(what, stmt) loop
    v_result := pg_temp.call(v_admin, a, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % by a client: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.status(v_id) <> 'queued' then
    raise exception 'FAIL: a client moved the status';
  end if;
  passed := passed || 'no client reads, inserts, updates or deletes a review or reads the job secrets; claim_review and finish_review with the service secret are refused (42501)'::text;

  -- 9. The claim: the oldest queued review first (this test's reviews made the oldest), with the publisher's band and whether
  --    the account may publish now; one at a time.
  v_teen2 := (pg_temp.open(v_admin, t, false, v_secret, jsonb_set(v_build, '{sha256}', to_jsonb(repeat('4', 64)))) ->> 'id')::uuid;
  perform pg_temp.close(v_admin, t, v_secret, v_teen2, true);
  v_held := (pg_temp.open(v_admin, h, false, v_secret, v_build) ->> 'id')::uuid;
  perform pg_temp.close(v_admin, h, v_secret, v_held, true);
  update public.reviews r set created_at = now() - interval '3650 days' where r.id = v_id;
  update public.reviews r set created_at = now() - interval '3650 days' + interval '1 minute' where r.id = v_teen;
  update public.reviews r set created_at = now() - interval '3650 days' + interval '2 minutes' where r.id = v_teen2;
  update public.reviews r set created_at = now() - interval '3650 days' + interval '3 minutes' where r.id = v_held;
  update public.reviews r set created_at = now() - interval '3650 days' + interval '1 hour' where r.user_id = l;
  v_result := pg_temp.claimed(v_admin, v_job);
  if v_result ->> 'id' <> v_id::text or v_result ->> 'user_id' <> a::text or v_result ->> 'key' <> 'reviews/' || a::text || '/' || repeat('1', 64) || '.zip'
    or v_result ->> 'sha256' <> repeat('1', 64) or v_result ->> 'band' <> 'adult' or not (v_result ->> 'account_ok')::boolean
    or (select r.status || ':' || r.claims from public.reviews r where r.id = v_id) <> 'reviewing:1' or (select r.claimed_at from public.reviews r where r.id = v_id) is null then
    raise exception 'FAIL: the first claim: %', v_result;
  end if;
  for v_case in select * from (values (v_teen, 'teen', true), (v_teen2, 'teen', true), (v_held, 'adult', false)) as c(id, band, ok) loop
    v_result := pg_temp.claimed(v_admin, v_job);
    if v_result ->> 'id' <> v_case.id::text or v_result ->> 'band' <> v_case.band or (v_result ->> 'account_ok')::boolean <> v_case.ok or pg_temp.status(v_case.id) <> 'reviewing' then
      raise exception 'FAIL: a claim (expected %, %, %): %', v_case.id, v_case.band, v_case.ok, v_result;
    end if;
  end loop;
  passed := passed || 'claim_review hands out the oldest queued review once (reviewing, claimed_at, claims 1) with its key, hash, the band read now and account_ok (false for a creator a report holds)'::text;

  -- 10. The finish: the verdict, the reasons and the listing checked; published adds the games row in the same transaction.
  for v_case in select * from (values
      ('an unknown verdict', 'approved', null::jsonb, v_listing),
      ('no verdict', null, null, v_listing),
      ('a refusal without a reason', 'refused', null, null),
      ('a refusal with an empty list', 'refused', '[]', null),
      ('an unknown reason', 'refused', '[{"reason":"flag"}]', null),
      ('a reason with a score', 'refused', '[{"reason":"words","score":0.9}]', null),
      ('a reason as a word', 'refused', '["words"]', null),
      ('reasons that are not a list', 'refused', '{"reason":"words"}', null),
      ('a text that is not text', 'refused', '[{"reason":"build","text":5}]', null),
      ('reasons on a publish', 'published', '[{"reason":"words"}]', v_listing),
      ('reasons on an error', 'error', '[{"reason":"build"}]', null),
      ('a publish without a game', 'published', null, null),
      ('a game field of its own', 'published', null, v_listing || '{"id":"lantern-leap"}'),
      ('an empty title', 'published', null, jsonb_set(v_listing, '{title}', '"   "')),
      ('a title of 61', 'published', null, jsonb_set(v_listing, '{title}', to_jsonb(repeat('t', 61)))),
      ('a title with a control character', 'published', null, jsonb_set(v_listing, '{title}', to_jsonb(e'Lantern\nLeap'::text))),
      ('four moods', 'published', null, jsonb_set(v_listing, '{moods}', '["chill","aim","silly","rhythm"]')),
      ('an unknown mood', 'published', null, jsonb_set(v_listing, '{moods}', '["spooky"]')),
      ('a mood twice', 'published', null, jsonb_set(v_listing, '{moods}', '["aim","aim"]')),
      ('no moods', 'published', null, v_listing - 'moods'),
      ('a length', 'published', null, jsonb_set(v_listing, '{length}', '"long"')),
      ('no category', 'published', null, v_listing - 'category'),
      ('a category', 'published', null, jsonb_set(v_listing, '{category}', '"shooter"')),
      ('handleMode as a word', 'published', null, jsonb_set(v_listing, '{handleMode}', '"yes"'))) as c(what, verdict, reasons, game) loop
    v_result := pg_temp.finish(v_admin, v_job, v_id, v_case.verdict, v_case.reasons, v_case.game);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.status(v_id) <> 'reviewing' or exists (select 1 from public.games g where g.submitted_by = a) then
    raise exception 'FAIL: a refused finish changed something';
  end if;
  v_result := pg_temp.finish(v_admin, v_job, gen_random_uuid(), 'error', null, null);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a finish of no review: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'published', null, v_listing);
  v_game := 'u-' || left(replace(v_id::text, '-', ''), 12);
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'game' is distinct from v_game or v_result ->> 'title' is distinct from 'Lantern Leap' or v_result -> 'reasons' <> '[]'::jsonb
    or (select r.finished_at from public.reviews r where r.id = v_id) is null then
    raise exception 'FAIL: the publish: %', v_result;
  end if;
  if not exists (
    select 1 from public.games g
    where g.id = v_game and g.source = 'submitted' and g.template = 'html5' and g.title = 'Lantern Leap' and g.creator = 'Ana' and g.creator_handle is null
      and not g.creator_hidden and g.category = 'physics' and g.moods = array['silly', 'chill'] and g.length = 'short' and g.definition is null
      and g.build_url = '/u/' || v_game || '/' and g.preview is null and g.handle_mode and g.status = 'published' and g.submitted_by = a and g.published_at is not null
  ) then
    raise exception 'FAIL: the published game: %', (select to_jsonb(g) from public.games g where g.id = v_game);
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select to_jsonb(count(g.id)) from public.games g where g.id = %L', v_game));
  if v_result is distinct from '1'::jsonb then
    raise exception 'FAIL: a player does not read the published game: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_id, 'refused', '[{"reason":"words"}]', null);
  if v_result ->> 'code' is distinct from '22023' or pg_temp.status(v_id) <> 'published' then
    raise exception 'FAIL: a second finish: %', v_result;
  end if;
  v_result := pg_temp.mine(v_admin, a, false);
  if v_result -> 0 ->> 'status' <> 'published' or v_result -> 0 ->> 'game' <> v_game or v_result -> 0 ->> 'title' <> 'Lantern Leap' then
    raise exception 'FAIL: the creator does not read its published game: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_build);
  if v_result ->> 'status' is distinct from 'published' or not (v_result ->> 'reused')::boolean then
    raise exception 'FAIL: the published zip sent again: %', v_result;
  end if;
  -- A teen's refusal: the reasons kept to 20, each text without control characters, cut to 200; the title kept anyway.
  v_reasons := (select jsonb_agg(jsonb_build_object('reason', 'build', 'text', e'A\tproblem ' || repeat('x', 250))) from generate_series(1, 25));
  v_result := pg_temp.finish(v_admin, v_job, v_teen, 'refused', v_reasons || '[{"reason":"face","text":null}]'::jsonb, '{"title":"  Tina''s first  "}');
  if v_result ->> 'status' is distinct from 'refused' or jsonb_array_length(v_result -> 'reasons') <> 20 or char_length(v_result -> 'reasons' -> 0 ->> 'text') <> 200
    or (v_result -> 'reasons' -> 0 ->> 'text') ~ '[[:cntrl:]]' or left(v_result -> 'reasons' -> 0 ->> 'text', 10) <> 'A problem ' or v_result ->> 'title' is distinct from 'Tina''s first' or v_result ->> 'game' is not null then
    raise exception 'FAIL: the teen''s refusal: %', v_result;
  end if;
  -- A teen's game: its handle on the card.
  v_result := pg_temp.finish(v_admin, v_job, v_teen2, 'published', null, jsonb_set(v_listing, '{title}', '"Tina Jumps"') - 'handleMode');
  v_game2 := 'u-' || left(replace(v_teen2::text, '-', ''), 12);
  if v_result ->> 'status' is distinct from 'published'
    or not exists (select 1 from public.games g where g.id = v_game2 and g.creator = 'sqltest_tina' and g.creator_handle = 'sqltest_tina' and g.submitted_by = t and not g.handle_mode and g.title = 'Tina Jumps') then
    raise exception 'FAIL: the teen''s game: % %', v_result, (select to_jsonb(g) from public.games g where g.id = v_game2);
  end if;
  -- A creator a report holds: the publish becomes a refusal with the reason account, no game.
  v_result := pg_temp.finish(v_admin, v_job, v_held, 'published', null, v_listing);
  if v_result ->> 'status' is distinct from 'refused' or v_result -> 'reasons' <> '[{"reason":"account"}]'::jsonb or v_result ->> 'game' is not null
    or exists (select 1 from public.games g where g.id = 'u-' || left(replace(v_held::text, '-', ''), 12)) then
    raise exception 'FAIL: a held creator''s publish: %', v_result;
  end if;
  passed := passed || 'finish_review checks the verdict, the reasons and the listing (24 wrong ones refused with 22023, nothing changed; no review P0002); published adds the games row (u-<12 hex>, submitted, html5, /u/<id>/, Ana, the listing, submitted_by, published) that players read, once; a refusal keeps 20 reasons cut to 200 and the title; a teen''s game carries its handle; a held creator''s publish is refused with account'::text;

  -- 11. A review left reviewing 15 minutes goes back to the queue; after 3 claims it ends in error; sent again, it is queued, not counted.
  v_stale := (pg_temp.open(v_admin, b, false, v_secret, v_build) ->> 'id')::uuid;
  perform pg_temp.close(v_admin, b, v_secret, v_stale, true);
  update public.reviews r set created_at = now() - interval '7300 days' where r.id = v_stale;
  v_result := pg_temp.claimed(v_admin, v_job);
  if v_result ->> 'id' <> v_stale::text then
    raise exception 'FAIL: the oldest review was not claimed first: %', v_result;
  end if;
  for v_case in select * from (values (interval '0 minutes'), (interval '14 minutes')) as c(ago) loop
    update public.reviews r set claimed_at = now() - v_case.ago where r.id = v_stale;
    v_result := pg_temp.claimed(v_admin, v_job);
    if v_result ->> 'id' = v_stale::text or pg_temp.status(v_stale) <> 'reviewing' then
      raise exception 'FAIL: a review claimed % ago was taken back: %', v_case.ago, v_result;
    end if;
  end loop;
  for i in 2..3 loop
    update public.reviews r set claimed_at = now() - interval '16 minutes' where r.id = v_stale;
    v_result := pg_temp.claimed(v_admin, v_job);
    if v_result ->> 'id' <> v_stale::text or (select r.claims from public.reviews r where r.id = v_stale) <> i then
      raise exception 'FAIL: claim % of a stale review: %', i, v_result;
    end if;
  end loop;
  update public.reviews r set claimed_at = now() - interval '16 minutes' where r.id = v_stale;
  v_result := pg_temp.claimed(v_admin, v_job);
  if v_result ->> 'id' = v_stale::text or pg_temp.status(v_stale) <> 'error' or (select r.finished_at from public.reviews r where r.id = v_stale) is null then
    raise exception 'FAIL: a review that stopped the job 3 times: % (%)', pg_temp.status(v_stale), v_result;
  end if;
  if pg_temp.mine(v_admin, b, false) -> 0 ->> 'status' <> 'error' then
    raise exception 'FAIL: the creator does not read the error';
  end if;
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_build);
  if (v_result ->> 'id')::uuid is distinct from v_stale or v_result ->> 'status' <> 'uploading' or not (v_result ->> 'reused')::boolean or pg_temp.rows(b) <> 1 then
    raise exception 'FAIL: a review in error sent again: %', v_result;
  end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_stale, true);
  if v_result ->> 'status' is distinct from 'queued' or (select r.claims::text || ':' || coalesce(r.finished_at::text, '-') from public.reviews r where r.id = v_stale) <> '0:-' then
    raise exception 'FAIL: a review in error queued again: %', v_result;
  end if;
  v_result := pg_temp.claimed(v_admin, v_job);
  if v_result ->> 'id' <> v_stale::text then
    raise exception 'FAIL: the review queued again was not claimed: %', v_result;
  end if;
  v_result := pg_temp.finish(v_admin, v_job, v_stale, 'error', null, '{"title":"Bo''s game"}');
  if v_result ->> 'status' is distinct from 'error' or v_result -> 'reasons' <> '[]'::jsonb or v_result ->> 'title' is distinct from 'Bo''s game' then
    raise exception 'FAIL: the job''s error: %', v_result;
  end if;
  passed := passed || 'a review left reviewing 15 minutes goes back to the queue (not at 0 or 14), after 3 claims it ends in error; sent again it is queued with no claims, not counted; the job''s error keeps the title and no reason'::text;

  -- 12. An empty queue answers no row.
  for i in 1..1000 loop
    v_result := pg_temp.claim(v_admin, v_job);
    if jsonb_typeof(v_result) is distinct from 'array' then
      raise exception 'FAIL: emptying the queue: %', v_result;
    end if;
    exit when jsonb_array_length(v_result) = 0;
  end loop;
  if jsonb_array_length(pg_temp.claim(v_admin, v_job)) <> 0 then
    raise exception 'FAIL: an empty queue answered a review';
  end if;
  passed := passed || 'claim_review answers no row when the queue is empty'::text;

  -- 13. The key and the game must be the review's own, even from the owner of the database.
  begin
    insert into public.reviews (user_id, key, sha256, bytes) values (a, 'reviews/' || b::text || '/' || repeat('8', 64) || '.zip', repeat('8', 64), 100);
    raise exception 'FAIL: a key of another player was stored' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  begin
    update public.reviews r set game = 'u-000000000000' where r.id = v_id;
    raise exception 'FAIL: a review took another game' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  begin
    update public.reviews r set game = null where r.id = v_id;
    raise exception 'FAIL: a published review lost its game' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'a review''s key must be reviews/<its user>/<its sha256>.zip, its game u-<its own 12 hex>, and a published one has one (check constraints)'::text;

  -- 14. delete_my_data takes the reviews and the published game.
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if (v_result ->> 'reviews')::integer <> 1 or pg_temp.rows(a) <> 0 or (v_result ->> 'games')::integer <> 1 or exists (select 1 from public.games g where g.id = v_game) then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s reviews (and says how many) and its published studio game'::text;

  raise exception 'PASS: all % review checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
