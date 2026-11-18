-- Step 23: row level security checks. Run in the SQL editor of the DEV project
-- (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it makes two anonymous auth users (A and B) and three games, then acts as A, as B
-- and as a request without a session ("anon"), exactly as PostgREST does ("role" plus the JWT
-- claims in "request.jwt.claims"), and checks every rule of docs/supabase.md "Who can do what".
-- The block ALWAYS ends with an error on purpose, so nothing it made is kept: the message starts
-- with "PASS" when every check held, or "FAIL" with the first check that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  passed text[] := '{}';
  n bigint;
  r record;
  ev text := 'insert into public.events (id, v, at, who, session, game, template, name, data) values (%L, 1, now(), %L, %L, %L, %L, %L, %L::jsonb)';
begin
  -- Fixtures, as the admin (the SQL editor's role).
  insert into auth.users (id, aud, role, is_anonymous)
  values (a, 'authenticated', 'authenticated', true), (b, 'authenticated', 'authenticated', true);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status) values
    ('sqltest-pub', 'engine', 'tap-timing', 'SQL test published', 'SQL test', 'timing', '{chill}', 'short', '{"id": "sqltest-pub"}', 'published'),
    ('sqltest-hidden', 'engine', 'tap-timing', 'SQL test hidden', 'SQL test', 'timing', '{}', 'short', '{"id": "sqltest-hidden"}', 'hidden'),
    -- Step 33: a report pulls its game into review, so the report checks use a game of their own.
    ('sqltest-rep', 'engine', 'tap-timing', 'SQL test reported', 'SQL test', 'timing', '{}', 'short', '{"id": "sqltest-rep"}', 'published');

  for r in
    select * from (values
      -- actor, check, statement, expected SQLSTATE (null: must succeed), expected count (for a select count)
      ('a'::text, 'an anonymous user creates its own anon profile'::text, format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', a, 'guestA', 'anon'), null::text, null::bigint),
      ('a', 'a user cannot create a profile for another user', format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', b, 'guestB', 'anon'), '42501', null),
      ('a', 'an anonymous user inserts its own event', format(ev, 'sqltestA0001', 'guestA', 'sessA001', 'sqltest-pub', 'tap-timing', 'play-start', '{}'), null, null),
      ('a', 'a retried event (same id) is ignored', format(ev, 'sqltestA0001', 'guestA', 'sessA001', 'sqltest-pub', 'tap-timing', 'play-start', '{}') || ' on conflict (id) do nothing', null, null),
      ('a', 'the user reads its event back, once', 'select count(*) from public.events where id = ''sqltestA0001''', null, 1),
      ('a', 'a user cannot set the owner of an event', format('insert into public.events (id, user_id, v, at, who, session, name, data) values (%L, %L, 1, now(), %L, %L, %L, %L)', 'sqltestA0002', b, 'guestA', 'sessA001', 'app-open', '{"visit": "first"}'), '42501', null),
      ('a', 'the payload size check rejects an oversize payload', format(ev, 'sqltestA0003', 'guestA', 'sessA001', 'sqltest-pub', 'tap-timing', 'score', json_build_object('score', 1, 'pad', repeat('x', 400))), '23514', null),
      ('a', 'an unknown event name is rejected', format(ev, 'sqltestA0004', 'guestA', 'sessA001', 'sqltest-pub', 'tap-timing', 'made-up', '{}'), '23514', null),
      ('a', 'a user likes a game', 'insert into public.likes (game) values (''sqltest-pub'')', null, null),
      ('a', 'a user saves a game', 'insert into public.saves (game) values (''sqltest-pub'')', null, null),
      ('a', 'a user reports a game with a note', 'insert into public.reports (id, game, reason, note) values (''sqltestRep01'', ''sqltest-rep'', ''broken'', ''a test note'')', null, null),
      ('a', 'a user cannot report as someone else', format('insert into public.reports (id, reporter, game, reason) values (%L, %L, %L, %L)', 'sqltestRep02', b, 'sqltest-rep', 'other'), '42501', null),
      ('a', 'a user cannot write games', 'insert into public.games (id, source, template, title, creator, category, length, build_url) values (''sqltest-x'', ''submitted'', ''html5'', ''X'', ''X'', ''timing'', ''short'', ''/builds/x/'')', '42501', null),
      ('a', 'a user cannot change games', 'update public.games set status = ''published'' where id = ''sqltest-hidden''', '42501', null),
      ('a', 'a user cannot write aggregates', 'insert into public.event_hourly (game, hour) values (''sqltest-pub'', now())', '42501', null),
      ('a', 'a user cannot read aggregates', 'select count(*) from public.event_hourly', '42501', null),
      ('a', 'a user cannot run the jobs', 'select private.aggregate_events_hourly()', '42501', null),
      ('a', 'a user cannot change events', 'update public.events set who = ''x''', '42501', null),
      ('a', 'a user cannot delete events', 'delete from public.events', '42501', null),
      ('b', 'an anonymous user cannot claim an account profile', format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', b, 'guestB', 'account'), '42501', null),
      ('b', 'a second anonymous user creates its own profile', format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', b, 'guestB', 'anon'), null, null),
      ('b', 'a second anonymous user inserts its own event', format(ev, 'sqltestB0001', 'guestB', 'sessB001', 'sqltest-pub', 'tap-timing', 'impression', '{"position": 0}'), null, null),
      ('b', 'a user reading events without a filter gets only its own', 'select count(*) from public.events', null, 1),
      ('b', 'a user cannot read another user''s events by owner', format('select count(*) from public.events where user_id = %L', a), null, 0),
      ('b', 'a user cannot read another user''s event by id', 'select count(*) from public.events where id = ''sqltestA0001''', null, 0),
      ('b', 'a user cannot read another user''s reports', 'select count(*) from public.reports', null, 0),
      ('b', 'a user cannot read another user''s likes', 'select count(*) from public.likes', null, 0),
      ('b', 'a user cannot read another user''s saves', 'select count(*) from public.saves', null, 0),
      ('b', 'a user reads only its own profile', 'select count(*) from public.profiles', null, 1),
      ('b', 'a user cannot delete another user''s like', format('with d as (delete from public.likes where user_id = %L returning 1) select count(*) from d', a), null, 0),
      ('b', 'a user reads published games only', 'select count(*) from public.games where id like ''sqltest-%''', null, 1),
      ('anon', 'a request without a session reads published games only', 'select count(*) from public.games where id like ''sqltest-%''', null, 1),
      ('anon', 'a request without a session cannot insert events', format(ev, 'sqltestN0001', 'guestN', 'sessN001', 'sqltest-pub', 'tap-timing', 'play-start', '{}'), '42501', null),
      ('anon', 'a request without a session cannot read events', 'select count(*) from public.events', '42501', null),
      ('anon', 'a request without a session cannot read profiles', 'select count(*) from public.profiles', '42501', null),
      ('anon', 'a request without a session cannot read reports', 'select count(*) from public.reports', '42501', null),
      ('admin', 'the like is still there', format('select count(*) from public.likes where user_id = %L', a), null, 1),
      ('admin', 'the retried event was stored once, owned by its session user', format('select count(*) from public.events where id = ''sqltestA0001'' and user_id = %L', a), null, 1),
      ('admin', 'the report is stored open, with its reporter', format('select count(*) from public.reports where id = ''sqltestRep01'' and reporter = %L and status = ''open''', a), null, 1),
      ('admin', 'step 33: that first report pulled its game into review for everyone', 'select count(*) from public.games where id = ''sqltest-rep'' and status = ''review''', null, 1)
    ) as t(actor, label, stmt, code, expect)
  loop
    -- Become the actor, as PostgREST would for its request.
    if r.actor = 'admin' then
      perform set_config('role', v_admin, true);
      perform set_config('request.jwt.claims', '', true);
    elsif r.actor = 'anon' then
      perform set_config('role', v_admin, true);
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      perform set_config('role', 'anon', true);
    else
      perform set_config('role', v_admin, true);
      perform set_config('request.jwt.claims', json_build_object('sub', case r.actor when 'a' then a else b end, 'role', 'authenticated', 'is_anonymous', true)::text, true);
      perform set_config('role', 'authenticated', true);
    end if;

    begin
      if r.expect is not null then
        execute r.stmt into n;
        if n is distinct from r.expect then
          raise exception 'FAIL: % (got %, expected %)', r.label, n, r.expect using errcode = 'P0001';
        end if;
      else
        execute r.stmt;
      end if;
      if r.code is not null then
        raise exception 'FAIL: % (it was allowed, expected SQLSTATE %)', r.label, r.code using errcode = 'P0001';
      end if;
      passed := passed || r.label;
    exception when others then
      if r.code is not null and sqlstate = r.code then
        passed := passed || r.label;
      elsif sqlstate = 'P0001' then
        raise;
      else
        raise exception 'FAIL: % (SQLSTATE %: %)', r.label, sqlstate, sqlerrm;
      end if;
    end;
  end loop;

  perform set_config('role', v_admin, true);
  raise exception 'PASS: all % RLS checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
