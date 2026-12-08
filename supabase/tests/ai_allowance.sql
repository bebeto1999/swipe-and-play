-- The merge (2026-12-08): the AI game maker's daily allowance (20261208020000_ai_allowance.sql: private.ai_usage,
-- private.ai_open, private.ai_setting, public.take_ai_tokens, public.settle_ai_tokens, public.ai_tokens_left). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the
-- migrations, that one last. Never on prod. Written by the merge, NOT RUN yet: the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: a teen account (Ada), a second account (Bo), a guest (Gus) and the service secret;
-- then the function AS those players (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller
-- without a session ("anon"), checking: without the secret, without a session and for a guest nothing is taken; a request
-- of 0 or over 100,000 tokens is refused with 22023; a teen account takes its share and the answer counts it; the fourth
-- build of a day (300,000 per account) is refused with 23514 and takes nothing; the whole app's day (3,000,000) refuses
-- the next take of any account; ai_tokens_left reads the caller's own day and nothing for a guest; no client reads the
-- tables; a settle needs the secret, replaces the reservation with what was used, once, and needs no session; an account
-- has at most 4 requests open, and one never settled stops counting after an hour. The block ALWAYS ends with an error on purpose, so nothing it
-- made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sql-test-ai-secret-0123456789abcdef';
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_day date := (now() at time zone 'utc')::date;
  v_result jsonb;
  v_take text;
  v_settle text;
  v_ticket uuid;
begin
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

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', x.anon from (values (a, false), (b, false), (g, true)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestAiA', 'account', 'teen', null), (b, 'guestAiB', 'account', 'adult', null), (g, 'guestAiG', 'anon', null, null);
  -- Today's tokens of everyone else stay out of the counts below.
  delete from private.ai_usage where day = v_day;
  v_take := format('select public.take_ai_tokens(%L, %%s)', v_secret);
  v_settle := format('select public.settle_ai_tokens(%L, %%L, %%s)', v_secret);

  -- 1. Without the secret, without a session, for a guest: nothing is taken.
  v_result := pg_temp.call(v_admin, a, false, 'select public.take_ai_tokens(''wrong-secret'', 1000)');
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 1: no secret gave %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format(v_take, 1000));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 1: no session gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, g, true, format(v_take, 1000));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 1: a guest gave %', v_result; end if;
  if exists (select 1 from private.ai_usage where day = v_day) then raise exception 'FAIL 1: something was taken'; end if;

  -- 2. A request's tokens: 1 to 100,000.
  for v_result in select pg_temp.call(v_admin, a, false, format(v_take, n)) from unnest(array[0, 100001]) n loop
    if v_result ->> 'code' is distinct from '22023' then raise exception 'FAIL 2: a request out of range gave %', v_result; end if;
  end loop;

  -- 3. A teen account takes its share; the answer counts it.
  v_result := pg_temp.call(v_admin, a, false, format(v_take, 100000));
  if v_result - 'ticket' is distinct from jsonb_build_object('tokens', 100000, 'left', 200000, 'day', v_day) or v_result ->> 'ticket' is null then
    raise exception 'FAIL 3: the first take gave %', v_result;
  end if;
  perform pg_temp.call(v_admin, a, false, format(v_take, 100000));
  v_result := pg_temp.call(v_admin, a, false, format(v_take, 100000));
  if v_result - 'ticket' - 'day' is distinct from '{"tokens": 300000, "left": 0}'::jsonb then raise exception 'FAIL 3: the third take gave %', v_result; end if;
  if (select count(*) from private.ai_open o where o.user_id = a) <> 3 then raise exception 'FAIL 3: Ada''s open requests are not 3'; end if;
  if (select (u.calls, u.tokens) from private.ai_usage u where u.user_id = a and u.day = v_day) is distinct from (3, 300000::bigint) then
    raise exception 'FAIL 3: the day reads %', (select row(u.calls, u.tokens) from private.ai_usage u where u.user_id = a and u.day = v_day);
  end if;

  -- 4. The account's day is used up: refused with 23514, nothing more taken.
  v_result := pg_temp.call(v_admin, a, false, format(v_take, 1));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'message' not like '%per account%' then raise exception 'FAIL 4: over the day gave %', v_result; end if;
  if (select u.tokens from private.ai_usage u where u.user_id = a and u.day = v_day) <> 300000 then raise exception 'FAIL 4: a refused take was counted'; end if;

  -- 5. The whole app's day: with 2,950,000 taken by others, Bo's build is refused, a small request still fits.
  update private.ai_usage set tokens = 2950000 where user_id = a and day = v_day;
  v_result := pg_temp.call(v_admin, b, false, format(v_take, 100000));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'message' not like '%for the day are used up%' then raise exception 'FAIL 5: over the app''s day gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, b, false, format(v_take, 50000));
  if v_result ->> 'tokens' is distinct from '50000' then raise exception 'FAIL 5: a take that fits gave %', v_result; end if;
  v_ticket := (v_result ->> 'ticket')::uuid;

  -- 6. What is left: Ada's day is spent (2,950,000 is over her 300,000), Bo has 250,000, a guest reads nothing.
  v_result := pg_temp.call(v_admin, a, false, 'select public.ai_tokens_left()');
  if v_result ->> 'left' is distinct from '0' then raise exception 'FAIL 6: Ada''s left gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.ai_tokens_left()');
  if v_result ->> 'left' is distinct from '250000' then raise exception 'FAIL 6: Bo''s left gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, g, true, 'select public.ai_tokens_left()');
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 6: a guest''s left gave %', v_result; end if;

  -- 7. No client reads the tables.
  v_result := pg_temp.call(v_admin, b, false, 'select to_jsonb(count(*)) from private.ai_usage');
  if v_result ->> 'code' is null then raise exception 'FAIL 7: a client read private.ai_usage: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from private.ai_open');
  if v_result ->> 'code' is null then raise exception 'FAIL 7: a client read private.ai_open: %', v_result; end if;

  -- 8. Settling Bo's request (no session, as the function does it): the secret; what was used replaces the reservation, once.
  v_result := pg_temp.anon(v_admin, format('select public.settle_ai_tokens(''wrong-secret'', %L, 12000)', v_ticket));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 8: no secret gave %', v_result; end if;
  for v_result in select pg_temp.anon(v_admin, format(v_settle, v_ticket, n)) from unnest(array[-1, 1000001]) n loop
    if v_result ->> 'code' is distinct from '22023' then raise exception 'FAIL 8: tokens used out of range gave %', v_result; end if;
  end loop;
  v_result := pg_temp.anon(v_admin, format(v_settle, v_ticket, 12000));
  if v_result is distinct from '{"settled": true, "reserved": 50000, "used": 12000, "tokens": 12000}'::jsonb then raise exception 'FAIL 8: the settle gave %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format(v_settle, v_ticket, 0));
  if v_result is distinct from '{"settled": false}'::jsonb then raise exception 'FAIL 8: a second settle gave %', v_result; end if;
  if (select u.tokens from private.ai_usage u where u.user_id = b and u.day = v_day) <> 12000 then raise exception 'FAIL 8: Bo''s day is not 12,000'; end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.ai_tokens_left()');
  if v_result ->> 'left' is distinct from '288000' then raise exception 'FAIL 8: Bo''s left after the settle gave %', v_result; end if;

  -- 9. At most 4 requests open per account; one never settled stops counting after an hour, its reservation stays.
  for n in 1..4 loop
    v_result := pg_temp.call(v_admin, b, false, format(v_take, 1000));
    if v_result ->> 'ticket' is null then raise exception 'FAIL 9: open request % gave %', n, v_result; end if;
  end loop;
  v_result := pg_temp.call(v_admin, b, false, format(v_take, 1000));
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'message' not like 'ai busy:%' then raise exception 'FAIL 9: a fifth open request gave %', v_result; end if;
  update private.ai_open set at = now() - interval '61 minutes' where user_id = b;
  v_result := pg_temp.call(v_admin, b, false, format(v_take, 1000));
  if v_result ->> 'tokens' is distinct from '17000' then raise exception 'FAIL 9: after an hour the take gave %', v_result; end if;
  if (select count(*) from private.ai_open o where o.user_id = b) <> 1 then raise exception 'FAIL 9: the stale requests still count'; end if;

  raise exception 'PASS: the AI allowance holds (the secret, accounts only, 1 to 100,000 a request, 300,000 an account and 3,000,000 the app a day, settled once to what was used, 4 open at once)';
end;
$test$;
