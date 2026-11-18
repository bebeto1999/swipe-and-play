-- Step 24: accounts. Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the
-- migrations (20261118210000_accounts.sql last). Never on prod.
--
-- One DO block, like rls.sql: an anonymous auth user A (a guest) and a non-anonymous user C (a guest
-- whose Google identity is linked: the JWT says is_anonymous false), a game, then every rule of the
-- accounts migration, acting as A, as C, as a request without a session and as the admin, exactly as
-- PostgREST does ("role" plus the JWT claims). The block ALWAYS ends with an error on purpose, so
-- nothing it made is kept: the message starts with "PASS" when every check held, or "FAIL" with the
-- first check that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  passed text[] := '{}';
  n bigint;
  r record;
  history text := '[{"game": "sqltest-acct", "first_ms": 1700000000000, "last_ms": 1700000500000, "plays": 3, "seconds": 42.5, "best_score": 10, "best_ms": 1700000400000, "best_held": true, "scored": true}, {"game": "sqltest-two", "first_ms": 1700000000000, "last_ms": 1700000100000, "plays": 1, "seconds": 4}]';
  older text := '[{"game": "sqltest-acct", "first_ms": 1690000000000, "last_ms": 1700000000000, "plays": 1, "seconds": 3, "best_score": 5, "best_ms": 1700000000000}]';
  better text := '[{"game": "sqltest-acct", "first_ms": 1700000000000, "last_ms": 1700000600000, "plays": 2, "seconds": 9, "best_score": 12, "best_ms": 1700000600000}]';
  dares text := '[{"kind": "sent", "id": "sqlSent01", "game": "sqltest-acct", "target": 120, "at_ms": 1700000000000}, {"kind": "received", "id": "sqlRecv01", "game": "sqltest-acct", "target": 100, "at_ms": 1700000100000, "issued_ms": 1700000000000, "tries": 3, "best": 120, "last_ms": 1700000200000}]';
  fewer text := '[{"kind": "received", "id": "sqlRecv01", "game": "sqltest-acct", "target": 100, "at_ms": 1700000050000, "issued_ms": 1700000000000, "tries": 1, "best": 90, "last_ms": 1700000060000}]';
begin
  -- Fixtures, as the admin (the SQL editor's role).
  insert into auth.users (id, aud, role, is_anonymous)
  values (a, 'authenticated', 'authenticated', true), (c, 'authenticated', 'authenticated', false);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status) values
    ('sqltest-acct', 'engine', 'tap-timing', 'SQL test accounts', 'SQL test', 'timing', '{}', 'short', '{"id": "sqltest-acct"}', 'published');

  for r in
    select * from (values
      -- actor, check, statement, expected SQLSTATE (null: must succeed), expected count (for a select count)
      ('a'::text, 'a guest (anonymous) creates its own anon profile'::text, format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', a, 'guestA', 'anon'), null::text, null::bigint),
      ('a', 'a guest stores the age band it gave before linking', format('with u as (update public.profiles set age_band = %L where id = %L returning 1) select count(*) from u', 'teen', a), null, 1),
      ('a', 'an anonymous session cannot claim the account kind', format('update public.profiles set kind = %L where id = %L', 'account', a), '42501', null),
      ('a', 'only teen or adult is a band (no birthdate, no under-13 band)', format('update public.profiles set age_band = %L where id = %L', 'child', a), '23514', null),
      ('a', 'a client cannot lift a teen band', format('update public.profiles set age_band = %L where id = %L', 'adult', a), '23514', null),
      ('a', 'a client cannot change its former guest id', format('update public.profiles set former_guest_id = %L where id = %L', 'other', a), '42501', null),
      ('a', 'a client cannot mark its profile deleted', format('update public.profiles set deleted_at = now() where id = %L', a), '42501', null),
      ('a', 'a guest cannot write play history (it stays on the device)', format('select public.push_history(%L::jsonb)', history), '42501', null),
      ('a', 'a guest cannot write challenges', format('select public.push_challenges(%L::jsonb)', dares), '42501', null),
      ('c', 'an account creates its own account profile', format('insert into public.profiles (id, former_guest_id, kind) values (%L, %L, %L)', c, 'guestC', 'account'), null, null),
      ('c', 'an account sets its kind and band', format('with u as (update public.profiles set kind = %L, age_band = %L where id = %L returning 1) select count(*) from u', 'account', 'adult', c), null, 1),
      ('c', 'an account pushes two history records', format('select public.push_history(%L::jsonb)', history), null, 2),
      ('c', 'a resend with smaller numbers keeps the larger ones', format('select public.push_history(%L::jsonb)', older), null, 1),
      ('c', 'the record kept the earlier first play, the larger counts and the higher best', 'select count(*) from public.play_history where game = ''sqltest-acct'' and plays = 3 and seconds = 42.5 and best_score = 10 and best_held and scored and first_at = to_timestamp(1690000000) and last_at = to_timestamp(1700000500)', null, 1),
      ('c', 'a higher best from another device wins, with its time', format('select public.push_history(%L::jsonb)', better), null, 1),
      ('c', 'the new best is kept (not held), the counts stay the larger', 'select count(*) from public.play_history where game = ''sqltest-acct'' and best_score = 12 and not best_held and plays = 3 and last_at = to_timestamp(1700000600)', null, 1),
      ('c', 'an account pushes a sent and a received challenge', format('select public.push_challenges(%L::jsonb)', dares), null, 2),
      ('c', 'a resend with fewer tries keeps the more, the higher best, the earlier opening', format('select public.push_challenges(%L::jsonb)', fewer), null, 1),
      ('c', 'the received challenge kept 3 tries and its best of 120', 'select count(*) from public.challenges where id = ''sqlRecv01'' and tries = 3 and best = 120 and at = to_timestamp(1700000050)', null, 1),
      ('c', 'an account adds an event, a like, a save and a report', format('insert into public.events (id, v, at, who, session, game, template, name, data) values (%L, 1, now(), %L, %L, %L, %L, %L, %L::jsonb)', 'sqltestC0001', 'guestC', 'sessC001', 'sqltest-acct', 'tap-timing', 'play-start', '{}'), null, null),
      ('c', 'the like', 'insert into public.likes (game) values (''sqltest-acct'')', null, null),
      ('c', 'the save', 'insert into public.saves (game) values (''sqltest-acct'')', null, null),
      ('c', 'the report, with a note', 'insert into public.reports (id, game, reason, note) values (''sqltestAcR1'', ''sqltest-acct'', ''broken'', ''a test note'')', null, null),
      ('a', 'a user cannot read another user''s history', 'select count(*) from public.play_history', null, 0),
      ('a', 'a user cannot read another user''s challenges', 'select count(*) from public.challenges', null, 0),
      ('a', 'a user cannot update another user''s profile', format('with u as (update public.profiles set age_band = %L where id = %L returning 1) select count(*) from u', 'teen', c), null, 0),
      ('a', 'a user cannot delete another user''s history', format('with d as (delete from public.play_history where user_id = %L returning 1) select count(*) from d', c), null, 0),
      ('anon', 'a request without a session cannot delete data', 'select public.delete_my_data()', '42501', null),
      ('anon', 'a request without a session cannot push history', format('select public.push_history(%L::jsonb)', history), '42501', null),
      ('c', 'delete_my_data deletes the caller''s history (2), challenges (2), like (1) and save (1)', 'select ((d ->> ''history'')::int * 1000 + (d ->> ''challenges'')::int * 100 + (d ->> ''likes'')::int * 10 + (d ->> ''saves'')::int) from (select public.delete_my_data() as d) s', null, 2211),
      ('admin', 'none of the caller''s rows are left in any user table', format('select (select count(*) from public.events where user_id = %1$L) + (select count(*) from public.likes where user_id = %1$L) + (select count(*) from public.saves where user_id = %1$L) + (select count(*) from public.play_history where user_id = %1$L) + (select count(*) from public.challenges where user_id = %1$L) + (select count(*) from public.reports where reporter = %1$L)', c), null, 0),
      ('admin', 'the report stays for the review, without a reporter or the note', 'select count(*) from public.reports where id = ''sqltestAcR1'' and reporter is null and note is null', null, 1),
      ('admin', 'the profile is marked deleted, with no guest id and no band, still an account', format('select count(*) from public.profiles where id = %L and deleted_at is not null and former_guest_id is null and age_band is null and kind = %L', c, 'account'), null, 1),
      ('admin', 'the other user''s rows are untouched', format('select count(*) from public.profiles where id = %L and age_band = %L and deleted_at is null', a, 'teen'), null, 1),
      ('c', 'signing in again clears the mark and gives the band again', format('with u as (update public.profiles set deleted_at = null, age_band = %L where id = %L returning 1) select count(*) from u', 'teen', c), null, 1),
      ('admin', 'the owner can lift a teen band in the SQL editor', format('with u as (update public.profiles set age_band = %L where id = %L returning 1) select count(*) from u', 'adult', a), null, 1)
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
      perform set_config('request.jwt.claims', json_build_object('sub', case r.actor when 'a' then a else c end, 'role', 'authenticated', 'is_anonymous', r.actor = 'a')::text, true);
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
  raise exception 'PASS: all % account checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
