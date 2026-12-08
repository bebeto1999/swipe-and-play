-- SUPERSEDED (the merge's step 9, 2026-12-08): 20261208040000_best_scores.sql drops open_record_claim and
-- close_record_claim, which this file calls, so it FAILS on any database that has the best-scores migration. It is valid
-- only as the dry run of 20261127030000_records.sql BEFORE best_scores.sql goes up (paste the migrations up to records.sql
-- and this file as ONE query: the closing error rolls them all back). Once best_scores.sql is in, the test of the records
-- is supabase/tests/best_scores.sql (docs/supabase.md, "Global best scores").
--
-- v2.0 step 23 (`srp0dt9`): the replay-verified record per game (20261127030000_records.sql: game_records, record_claims,
-- record_gate, record_handle, records_for, open_record_claim, close_record_claim, score_rank's rungs, remove_record,
-- delete_my_data). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, 20261127020000_
-- remix.sql and 20261127030000_records.sql first. Never on prod. Written by the build, NOT RUN there (no database write in
-- step 23): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: it makes a creator account with a handle and a published game (Ana), a player
-- account with a handle and no game (Ben), a teen creator (Tia) and a guest (an anonymous session, Gus), a game under the
-- plays gate and one past it, then calls the functions AS those players (the "authenticated" role with their JWT claims,
-- as PostgREST does) and as a caller without a session ("anon"), checking: without the service secret nothing opens; a
-- guest cannot claim; a game under 20 plays, a teen's game and an unknown game keep no record; a game past the gate reads
-- an open record (a null score) and a score of 0 does not take it; a claim opens with the game's definition, verified it
-- becomes the record with its run; a lower or equal score is not a record; a claim that loses the race reads beaten; a
-- refused claim keeps its word and changes nothing; the holder is named only with a public creator page (Ana by handle,
-- Ben as "a player"), "mine" only for the holder; score_rank's rungs sit at or under the record; the 21st claim of a day is
-- refused with 23514; no client reads the tables; remove_record wants a reason; delete_my_data takes the caller's record.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sql-test-records-secret-0123456789abcdef';
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_def jsonb := '{"v":2,"id":"sqlrec-open","title":"Pond Hop","creator":"Swipe And Play","tags":["silly"],"length":"short","counts":[{"id":"score","label":"Score","start":0,"role":"score"}],"things":[],"cards":[]}';
  v_run jsonb := '{"seed":0,"ticks":600,"log":[{"tick":12,"input":{"kind":"tap","x":180,"y":300}}]}';
  v_result jsonb;
  v_id bigint;
  i integer;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ...}.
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
  select x.u, 'authenticated', 'authenticated', x.anon from (values (a, false), (b, false), (t, false), (g, true)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestRcA', 'account', 'adult', null), (b, 'guestRcB', 'account', 'adult', null), (t, 'guestRcT', 'account', 'teen', null), (g, 'guestRcG', 'anon', null, null);
  update public.profiles set handle = 'sqlrec_ana', avatar = 'star-pink' where id = a;
  update public.profiles set handle = 'sqlrec_ben', avatar = 'bolt-lime' where id = b;
  update public.profiles set handle = 'sqlrec_tia', avatar = 'leaf-lime' where id = t;
  -- The games: a catalog game past the gate (open), one under it (new), Ana's own published game (her creator page), Tia's.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status, submitted_by)
  values ('sqlrec-open', 'engine', 'deck-run', 'Pond Hop', 'Swipe And Play', 'runner', '{}', 'short', v_def, 'published', null),
    ('sqlrec-new', 'engine', 'deck-run', 'New Hop', 'Swipe And Play', 'runner', '{}', 'short', jsonb_set(v_def, '{id}', '"sqlrec-new"'), 'published', null),
    ('sqlrec-ana', 'engine', 'deck-run', 'Ana Hop', 'sqlrec_ana', 'runner', '{}', 'short', jsonb_set(v_def, '{id}', '"sqlrec-ana"'), 'published', a),
    ('sqlrec-tia', 'engine', 'deck-run', 'Tia Hop', 'sqlrec_tia', 'runner', '{}', 'short', jsonb_set(v_def, '{id}', '"sqlrec-tia"'), 'published', t);
  insert into public.event_hourly (game, hour, plays) values ('sqlrec-open', date_trunc('hour', now()), 25), ('sqlrec-new', date_trunc('hour', now()), 19), ('sqlrec-tia', date_trunc('hour', now()), 40);

  -- 1. The gate and the reads.
  if not private.record_gate('sqlrec-open') or private.record_gate('sqlrec-new') or private.record_gate('sqlrec-tia') or private.record_gate('sqlrec-none') then
    raise exception 'FAIL 1: the gate (past 20 plays only, never a teen''s game)';
  end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(r)), ''[]'') from public.records_for(array[''sqlrec-open'', ''sqlrec-new'', ''sqlrec-tia'', ''sqlrec-none'']) r');
  if v_result is distinct from '[{"game":"sqlrec-open","score":null,"handle":null,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 1: a guest without a session read %', v_result;
  end if;
  passed := passed || 'the gate: 20 plays, never a teen''s game; an open record reads a null score'::text;

  -- 2. Who may claim, and what.
  v_result := pg_temp.call(v_admin, b, false, 'select public.open_record_claim(''not-the-secret-0123456789abcdef0123'', ''sqlrec-open'', 5)');
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 2: no secret gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, g, true, format('select public.open_record_claim(%L, ''sqlrec-open'', 5)', v_secret));
  if v_result ->> 'message' is distinct from 'record: account' then raise exception 'FAIL 2: a guest gave %', v_result; end if;
  for v_result in select pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, %L, 5)', v_secret, x)) from unnest(array['sqlrec-new', 'sqlrec-tia', 'sqlrec-none']) as x loop
    if v_result ->> 'message' is distinct from 'record: game' then raise exception 'FAIL 2: a game past no gate gave %', v_result; end if;
  end loop;
  v_result := pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 0)', v_secret));
  if v_result ->> 'message' is distinct from 'record: not-a-record' then raise exception 'FAIL 2: a 0 on an open record gave %', v_result; end if;
  passed := passed || 'the secret, an account, the gate, above 0'::text;

  -- 3. Ben's verified claim is the record; he reads "mine", the others "a player" (Ben has no published game).
  v_result := pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 120)', v_secret));
  v_id := (v_result ->> 'id')::bigint;
  if v_id is null or v_result -> 'definition' is distinct from v_def then raise exception 'FAIL 3: the claim opened as %', v_result; end if;
  v_result := pg_temp.call(v_admin, b, false, format('select public.close_record_claim(%L, %s, ''verified'', null, %L::jsonb, 10)', v_secret, v_id, v_run));
  if v_result is distinct from '{"verdict":"record","record":{"game":"sqlrec-open","score":120,"handle":null,"house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 3: the close gave %', v_result;
  end if;
  if (select r.run from public.game_records r where r.game = 'sqlrec-open') is distinct from v_run then raise exception 'FAIL 3: the run was not kept'; end if;
  v_result := pg_temp.call(v_admin, a, false, 'select to_jsonb(r) from public.records_for(array[''sqlrec-open'']) r');
  if v_result is distinct from '{"game":"sqlrec-open","score":120,"handle":null,"house":false,"mine":false}'::jsonb then raise exception 'FAIL 3: Ana read %', v_result; end if;
  v_result := pg_temp.call(v_admin, b, false, 'select to_jsonb(r) from public.records_for(array[''sqlrec-open'']) r');
  if (v_result ->> 'mine')::boolean is distinct from true then raise exception 'FAIL 3: Ben read %', v_result; end if;
  passed := passed || 'a verified claim is the record with its run; mine for the holder; no page, no name'::text;

  -- 4. Not a record: equal or lower; a refused claim keeps its word; a race lost reads beaten.
  v_result := pg_temp.call(v_admin, a, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 120)', v_secret));
  if v_result ->> 'message' is distinct from 'record: not-a-record' then raise exception 'FAIL 4: an equal score gave %', v_result; end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 200)', v_secret));
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.call(v_admin, a, false, format('select public.close_record_claim(%L, %s, ''refused'', ''replay'')', v_secret, v_id));
  if v_result is distinct from '{"verdict":"refused"}'::jsonb or (select c.reason from private.record_claims c where c.id = v_id) is distinct from 'replay'
    or (select r.score from public.game_records r where r.game = 'sqlrec-open') <> 120 then
    raise exception 'FAIL 4: a refused claim gave %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, false, format('select public.close_record_claim(%L, %s, ''verified'', null, %L::jsonb, 10)', v_secret, v_id, v_run));
  if v_result ->> 'code' is distinct from 'P0002' then raise exception 'FAIL 4: a closed claim closed again: %', v_result; end if;
  -- Two open claims, 150 then 140: the 150 closes first, the 140 is beaten.
  v_id := (pg_temp.call(v_admin, a, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 140)', v_secret)) ->> 'id')::bigint;
  i := (pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 150)', v_secret)) ->> 'id')::integer;
  perform pg_temp.call(v_admin, b, false, format('select public.close_record_claim(%L, %s, ''verified'', null, %L::jsonb, 11)', v_secret, i, v_run));
  v_result := pg_temp.call(v_admin, a, false, format('select public.close_record_claim(%L, %s, ''verified'', null, %L::jsonb, 9)', v_secret, v_id, v_run));
  if v_result is distinct from '{"verdict":"beaten"}'::jsonb or (select r.score from public.game_records r where r.game = 'sqlrec-open') <> 150 then
    raise exception 'FAIL 4: the race gave %', v_result;
  end if;
  passed := passed || 'equal is no record; refused changes nothing; a race lost reads beaten'::text;

  -- 5. Ana takes it: she has a public creator page, so her handle shows.
  v_id := (pg_temp.call(v_admin, a, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 300)', v_secret)) ->> 'id')::bigint;
  v_result := pg_temp.call(v_admin, a, false, format('select public.close_record_claim(%L, %s, ''verified'', null, %L::jsonb, 30)', v_secret, v_id, v_run));
  if v_result #>> '{record,handle}' is distinct from 'sqlrec_ana' then raise exception 'FAIL 5: Ana''s record gave %', v_result; end if;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(r) from public.records_for(array[''sqlrec-open'']) r');
  if v_result is distinct from '{"game":"sqlrec-open","score":300,"handle":"sqlrec_ana","house":false,"mine":false}'::jsonb then raise exception 'FAIL 5: a guest read %', v_result; end if;
  passed := passed || 'a holder with a creator page is named by handle'::text;

  -- 6. score_rank's rungs: only at or under the record (a best above it is no rung).
  insert into public.game_bests (game, user_id, best, at) select 'sqlrec-open', gen_random_uuid(), x * 10, now() from generate_series(1, 24) as x;
  insert into public.game_bests (game, user_id, best, at) values ('sqlrec-open', gen_random_uuid(), 99999, now());
  v_result := pg_temp.call(v_admin, b, false, 'select public.score_rank(''sqlrec-open'', 50)');
  if (v_result ->> 'record')::numeric <> 300 or (v_result ->> 'top3')::numeric <> 220 or (v_result ->> 'top10')::numeric <> 150 or (v_result ->> 'players')::int <> 25 then
    raise exception 'FAIL 6: score_rank gave %', v_result;
  end if;
  passed := passed || 'the rungs: the 3rd and 10th best under the record'::text;

  -- 7. The daily limit: 20 claims a day per player (Ben has made 2; 18 more open, the 21st is refused).
  for i in 1 .. 18 loop
    v_result := pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, ''sqlrec-open'', %s)', v_secret, 1000 + i));
    if v_result ? 'code' then raise exception 'FAIL 7: claim % gave %', i + 2, v_result; end if;
  end loop;
  v_result := pg_temp.call(v_admin, b, false, format('select public.open_record_claim(%L, ''sqlrec-open'', 5000)', v_secret));
  if v_result ->> 'code' is distinct from '23514' then raise exception 'FAIL 7: the 21st claim gave %', v_result; end if;
  passed := passed || 'the 21st claim of a day is refused (23514)'::text;

  -- 8. No client reads the tables or reaches the owner's function.
  if pg_temp.call(v_admin, a, false, 'select to_jsonb(count(*)) from public.game_records') ->> 'code' is distinct from '42501'
    or pg_temp.call(v_admin, a, false, 'select to_jsonb(count(*)) from private.record_claims') ->> 'code' is distinct from '42501'
    or pg_temp.call(v_admin, a, false, 'select to_jsonb(private.remove_record(''sqlrec-open'', ''x''))') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 8: a client reached a table or the owner''s function';
  end if;
  begin
    perform private.remove_record('sqlrec-open', ' ');
    raise exception 'FAIL 8: remove_record without a reason';
  exception when sqlstate '22023' then null;
  end;
  passed := passed || 'no client reads the tables; remove_record wants a reason'::text;

  -- 9. Delete my data takes Ana's record (the game's record is open again) and her claims.
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if (v_result ->> 'records')::int <> 1 or exists (select 1 from public.game_records r where r.user_id = a) or exists (select 1 from private.record_claims c where c.user_id = a) then
    raise exception 'FAIL 9: delete_my_data gave %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(r) from public.records_for(array[''sqlrec-open'']) r');
  if v_result ->> 'score' is not null then raise exception 'FAIL 9: the record still reads %', v_result; end if;
  passed := passed || 'delete_my_data takes the record and the claims'::text;

  raise exception 'PASS: %', array_to_string(passed, '; ');
end
$test$;
