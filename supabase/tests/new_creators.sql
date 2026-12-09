-- The polish plan, point 5 (2026-12-09): a new creator's daily review limit (20261209040000_new_creators.sql:
-- private.moderation_setting's two new knobs, private.creator_is_new, public.open_review). Run in the SQL editor after the
-- migrations, that one last. Written with the migration, NOT RUN yet: the owner runs it once the migration is applied (or
-- as the dry run: the migration and this file as one query, which rolls everything back).
--
-- One DO block: it adds a TEST service secret's hash, makes four adult accounts (one with no game, one whose only
-- published game is 2 days old, one whose game 30 days old is not published, one whose published game is 8 days old), then
-- calls open_review AS them (the "authenticated" role with their JWT claims, as PostgREST does), checking: the knobs (2 and
-- 7, the earlier ones unchanged); who is new; a new creator's 3rd build of a day is refused with 23514
-- reviews_daily_limit naming 2, an established creator's 6th naming 5; the same zip past the limit still answers; a client
-- cannot call private.creator_is_new; open_review keeps security definer and an empty search_path. The block ALWAYS ends
-- with an error on purpose, so nothing it made is kept: the message starts with "PASS" when every check held, or "FAIL".

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  n uuid := gen_random_uuid(); -- no game at all
  r uuid := gen_random_uuid(); -- a published game 2 days old
  u uuid := gen_random_uuid(); -- a game 30 days old, not published
  o uuid := gen_random_uuid(); -- a published game 8 days old
  v_build jsonb := '{"sha256":"1111111111111111111111111111111111111111111111111111111111111111","bytes":2048}';
  v_result jsonb;
  v_case record;
  v_proc record;
  i integer;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ..., "constraint": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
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
  create function pg_temp.open(p_admin text, p_user uuid, p_secret text, p_n integer)
  returns jsonb language sql as $f$
    select pg_temp.call(p_admin, p_user, format('select public.open_review(%L, %L::jsonb)', p_secret,
      jsonb_build_object('sha256', lpad(to_hex(p_n), 64, 'd'), 'bytes', 2048)))
  $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', false, '{}'::jsonb from (values (n), (r), (u), (o)) as x(u);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (n, 'guestNewN', 'account', 'adult', null, null, 'visible'), (r, 'guestNewR', 'account', 'adult', null, null, 'visible'),
    (u, 'guestNewU', 'account', 'adult', null, null, 'visible'), (o, 'guestNewO', 'account', 'adult', null, null, 'visible');
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by, created_at)
  select v.id, 'submitted', 'html5', v.title, 'a player', null, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.owner, now() - v.age
  from (values
    ('u-5eed00000001', 'Fresh Hop', 'published', r, interval '2 days'),
    ('u-5eed00000002', 'Old Draft', 'review', u, interval '30 days'),
    ('u-5eed00000003', 'Week Hop', 'published', o, interval '8 days')
  ) as v(id, title, status, owner, age);

  -- 1. The knobs: the two new ones, the earlier ones unchanged.
  for v_case in select * from (values ('reviews_per_day_new', 2), ('new_creator_days', 7), ('reviews_per_day', 5), ('publishes_per_day', 10),
    ('build_submits_per_day', 3), ('comments_per_day', 30), ('photo_checks_per_day', 20), ('submits_per_day', 10), ('reports_per_day', 10),
    ('comment_reports_per_day', 10), ('pull_threshold', 1), ('pull_threshold_proven', 1)) as k(name, value) loop
    if private.moderation_setting(v_case.name) is distinct from v_case.value::double precision then
      raise exception 'FAIL: the knob % is % (expected %)', v_case.name, private.moderation_setting(v_case.name), v_case.value;
    end if;
  end loop;
  passed := passed || 'the knobs: reviews_per_day_new 2, new_creator_days 7, the earlier ones unchanged'::text;

  -- 2. Who is new.
  if not private.creator_is_new(n) or not private.creator_is_new(r) or not private.creator_is_new(u) or private.creator_is_new(o) then
    raise exception 'FAIL: who is new: none %, 2 days %, not published %, 8 days %', private.creator_is_new(n), private.creator_is_new(r), private.creator_is_new(u), private.creator_is_new(o);
  end if;
  passed := passed || 'new: no game, a game out 2 days, a game not published; established: a published game out 8 days'::text;

  -- 3. A new creator: 2 a day, the 3rd refused with the limit named; the same zip still answers.
  for v_case in select * from (values (n), (r), (u)) as x(who) loop
    for i in 1..2 loop
      v_result := pg_temp.open(v_admin, v_case.who, v_secret, i);
      if v_result ->> 'status' is distinct from 'uploading' then
        raise exception 'FAIL: a new creator''s build %: %', i, v_result;
      end if;
    end loop;
    v_result := pg_temp.open(v_admin, v_case.who, v_secret, 3);
    if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'reviews_daily_limit' or v_result ->> 'message' not like '%at most 2 builds%' then
      raise exception 'FAIL: a new creator''s 3rd build: %', v_result;
    end if;
    v_result := pg_temp.open(v_admin, v_case.who, v_secret, 1);
    if not coalesce((v_result ->> 'reused')::boolean, false) then
      raise exception 'FAIL: a new creator''s same zip past the limit: %', v_result;
    end if;
  end loop;
  passed := passed || 'a new creator: the 3rd build of a day refused with 23514 reviews_daily_limit (at most 2); the same zip still answers'::text;

  -- 4. An established creator: 5 a day, the 6th refused with the limit named.
  for i in 1..5 loop
    v_result := pg_temp.open(v_admin, o, v_secret, 10 + i);
    if v_result ->> 'status' is distinct from 'uploading' then
      raise exception 'FAIL: an established creator''s build %: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.open(v_admin, o, v_secret, 16);
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'reviews_daily_limit' or v_result ->> 'message' not like '%at most 5 builds%' then
    raise exception 'FAIL: an established creator''s 6th build: %', v_result;
  end if;
  passed := passed || 'an established creator: 5 a day, the 6th refused (at most 5)'::text;

  -- 5. No client calls private.creator_is_new; open_review keeps its definer rights and empty search_path.
  v_result := pg_temp.call(v_admin, n, format('select to_jsonb(private.creator_is_new(%L::uuid))', n));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client called private.creator_is_new: %', v_result;
  end if;
  select p.prosecdef, p.proconfig into v_proc from pg_proc p where p.oid = 'public.open_review(text, jsonb)'::regprocedure;
  if not v_proc.prosecdef or not ('search_path=""' = any(v_proc.proconfig)) then
    raise exception 'FAIL: open_review lost security definer or its search_path: %', v_proc;
  end if;
  if has_function_privilege('anon', 'public.open_review(text, jsonb)', 'execute') then
    raise exception 'FAIL: anon may call open_review';
  end if;
  passed := passed || 'no client calls private.creator_is_new; open_review keeps security definer, search_path "" and no anon grant'::text;

  raise exception 'PASS: % checks: %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
