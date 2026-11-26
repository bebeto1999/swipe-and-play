-- v2.0 step 16 (`crdraw0`): the brick shelf's report path (20261126030000_brick_reports.sql: report_brick, the pull on the
-- first report, the review's restore_brick and remove_brick, brick_publish_issue's review, creator_deck_issue's credits,
-- delete_my_data). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, 20261126010000_
-- studio_decks.sql and 20261126020000_brick_shelf.sql first. Never on prod. Written by the build, NOT RUN there (no
-- database write in step 16): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: it makes a creator account (Ana), a reader account (Ben), a guest (an anonymous
-- session, Gus) and Lou for the limit, puts two of Ana's bricks on the shelf, then calls report_brick AS those players
-- (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a session ("anon"),
-- checking: no session and a bad reason are refused; nobody reports their own brick; a guest's first report pulls the brick
-- off the shelf for everyone (shelf_bricks drops it) and is logged; a second report by the same player changes nothing;
-- a brick in review cannot be put on the shelf again (paused) and a deck's credit to it still passes; restore_brick puts it
-- back and dismisses the report, so that reporter alone cannot pull it again, another player can; remove_brick hides it
-- for good (the reason required) and a credit to it is refused; the 11th brick report of a day is refused with 23514; no
-- client reads the reports or reaches the review; delete_my_data leaves a report without its reporter. The block ALWAYS
-- ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check
-- held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  v_brick jsonb := '{"v":2,"brick":"b-sqlrep0001","title":"Coin run","creator":"sqlrep_ana","things":[{"id":"coin","name":"Coin","look":{"art":"pack:prop-1","size":"small"},"body":{"is":"ghost"}}],"put":[{"of":"coin","x":200,"y":420}]}';
  v_deck jsonb := '{"v":2,"id":"s-sqlrep0001","title":"Pond Hop","creator":"Ben","tags":["silly"],"length":"short","pack":"jungle","things":[{"id":"frog","name":"Frog","look":{"art":"pack:hero"},"body":{"is":"falls"},"control":[{"on":"tap","does":"jump"}]}],"cards":[{"id":"run","kind":"run","put":[{"of":"frog","x":80,"y":520}]}],"bricks":[{"id":"b-sqlrep0001","title":"Coin run","creator":"sqlrep_ana"}]}';
  v_result jsonb;
  v_status text;
  v_shelf jsonb;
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

  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', x.anon from (values (a, false), (b, false), (g, true), (l, false)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestRpA', 'account', 'adult', null), (b, 'guestRpB', 'account', 'teen', null), (g, 'guestRpG', 'anon', null, null), (l, 'guestRpL', 'account', 'adult', null);
  update public.profiles set handle = 'sqlrep_ana' where id = a;
  insert into public.bricks (id, title, creator, definition, status, submitted_by)
  values ('b-sqlrep0001', 'Coin run', 'sqlrep_ana', v_brick, 'published', a),
    ('b-sqlrep0002', 'Bee hive', 'sqlrep_ana', jsonb_set(jsonb_set(v_brick, '{brick}', '"b-sqlrep0002"'), '{title}', '"Bee hive"'), 'published', a);

  -- No session, a bad reason, one's own brick, a brick not on the shelf.
  v_result := pg_temp.anon(v_admin, 'select public.report_brick(''b-sqlrep0001'', ''scary'')');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a request without a session should be refused (42501), got %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, g, true, 'select public.report_brick(''b-sqlrep0001'', ''meh'')');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: a reason off the list should be refused (22023), got %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, a, false, 'select public.report_brick(''b-sqlrep0001'', ''scary'')');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: reporting one''s own brick should be refused (42501), got %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, g, true, 'select public.report_brick(''b-nothere001'', ''scary'')');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a brick not on the shelf should be P0002, got %', v_result;
  end if;
  passed := passed || 'no session, a bad reason, one''s own brick and a missing brick are refused'::text;

  -- A guest's first report pulls it off the shelf for everyone, logged.
  v_result := pg_temp.call(v_admin, g, true, 'select public.report_brick(''b-sqlrep0001'', ''scary'')');
  if (v_result ->> 'pulled')::boolean is distinct from true then
    raise exception 'FAIL: the first report should pull the brick, got %', v_result;
  end if;
  select bk.status into v_status from public.bricks bk where bk.id = 'b-sqlrep0001';
  if v_status <> 'review' then
    raise exception 'FAIL: the brick should be in review, it is %', v_status;
  end if;
  v_shelf := pg_temp.anon(v_admin, 'select public.shelf_bricks(50)');
  if exists (select 1 from jsonb_array_elements(v_shelf) e where e ->> 'id' = 'b-sqlrep0001') or not exists (select 1 from jsonb_array_elements(v_shelf) e where e ->> 'id' = 'b-sqlrep0002') then
    raise exception 'FAIL: the shelf should drop the pulled brick and keep the other, got %', v_shelf;
  end if;
  if not exists (select 1 from private.moderation_log m where m.game = 'brick:b-sqlrep0001' and m.action = 'pull') then
    raise exception 'FAIL: the pull should be logged';
  end if;
  v_result := pg_temp.call(v_admin, g, true, 'select public.report_brick(''b-sqlrep0001'', ''hateful'')');
  if (select count(*) from public.brick_reports r where r.brick = 'b-sqlrep0001') <> 1 or v_result ->> 'reported' is distinct from 'true' then
    raise exception 'FAIL: a second report by the same player should change nothing, got %', v_result;
  end if;
  passed := passed || 'a guest''s first report pulls the brick off the shelf for everyone, logged; a second by the same player changes nothing'::text;

  -- In review: it cannot go on the shelf again; a deck's credit to it still passes.
  if position('paused:' in coalesce(private.brick_publish_issue(a, false, v_brick), '')) <> 1 then
    raise exception 'FAIL: a brick in review should be paused for its creator, got %', private.brick_publish_issue(a, false, v_brick);
  end if;
  if private.creator_deck_issue(v_deck) is not null then
    raise exception 'FAIL: a credit to a brick in review should pass, got %', private.creator_deck_issue(v_deck);
  end if;
  passed := passed || 'a brick in review cannot be sent again; a deck''s credit to it passes'::text;

  -- Restored: back on the shelf, the report dismissed; that reporter alone cannot pull it again, another player can.
  v_result := private.restore_brick('b-sqlrep0001', 'fine');
  select bk.status into v_status from public.bricks bk where bk.id = 'b-sqlrep0001';
  if v_status <> 'published' or (select r.status from public.brick_reports r where r.brick = 'b-sqlrep0001' and r.reporter = g) <> 'dismissed' then
    raise exception 'FAIL: restore should publish it and dismiss the report, got % (%)', v_status, v_result;
  end if;
  v_result := pg_temp.call(v_admin, g, true, 'select public.report_brick(''b-sqlrep0001'', ''scary'')');
  select bk.status into v_status from public.bricks bk where bk.id = 'b-sqlrep0001';
  if v_status <> 'published' then
    raise exception 'FAIL: a dismissed reporter alone should not pull it again, it is %', v_status;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.report_brick(''b-sqlrep0001'', ''copied'')');
  select bk.status into v_status from public.bricks bk where bk.id = 'b-sqlrep0001';
  if v_status <> 'review' then
    raise exception 'FAIL: another player''s report should pull it again, it is % (%)', v_status, v_result;
  end if;
  passed := passed || 'restore dismisses the report; the dismissed reporter cannot pull it alone, another player can'::text;

  -- Removed: hidden for good (a reason required), no credit to it, nothing to report.
  v_result := pg_temp.call(v_admin, a, false, 'select private.remove_brick(''b-sqlrep0001'', ''x'')');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: no client reaches the review, got %', v_result;
  end if;
  begin
    perform private.remove_brick('b-sqlrep0001', ' ');
    raise exception 'FAIL: remove_brick without a reason should be refused';
  exception when sqlstate '22023' then
    null;
  end;
  perform private.remove_brick('b-sqlrep0001', 'scary picture of a coin');
  select bk.status into v_status from public.bricks bk where bk.id = 'b-sqlrep0001';
  if v_status <> 'hidden' or exists (select 1 from public.brick_reports r where r.brick = 'b-sqlrep0001' and r.status = 'open') then
    raise exception 'FAIL: remove should hide it and uphold its open reports, it is %', v_status;
  end if;
  if position('bricks:' in coalesce(private.creator_deck_issue(v_deck), '')) <> 1 then
    raise exception 'FAIL: a credit to a removed brick should be refused, got %', private.creator_deck_issue(v_deck);
  end if;
  v_result := pg_temp.call(v_admin, l, false, 'select public.report_brick(''b-sqlrep0001'', ''scary'')');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a removed brick cannot be reported, got %', v_result;
  end if;
  passed := passed || 'remove hides it for good with a reason, upholds its reports, refuses a credit; no client reaches the review'::text;

  -- The daily limit: Lou's 11th brick report of the day is refused with 23514.
  for i in 1..10 loop
    insert into public.bricks (id, title, creator, definition, status, submitted_by)
    values (format('b-sqlrepl%s', lpad(i::text, 3, '0')), 'Coin run', 'sqlrep_ana', jsonb_set(v_brick, '{brick}', to_jsonb(format('b-sqlrepl%s', lpad(i::text, 3, '0')))), 'published', a);
    v_result := pg_temp.call(v_admin, l, false, format('select public.report_brick(%L, %L)', format('b-sqlrepl%s', lpad(i::text, 3, '0')), 'other'));
    if v_result ->> 'reported' is distinct from 'true' then
      raise exception 'FAIL: report % of the day should pass, got %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.call(v_admin, l, false, 'select public.report_brick(''b-sqlrep0002'', ''other'')');
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'brick_reports_daily_limit' then
    raise exception 'FAIL: the 11th brick report of a day should be refused with 23514, got %', v_result;
  end if;
  passed := passed || 'the 11th brick report of a day is refused (23514)'::text;

  -- No client reads the reports; delete_my_data leaves a report without its reporter.
  v_result := pg_temp.call(v_admin, g, true, 'select to_jsonb(count(*)) from public.brick_reports');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: no client reads the reports, got %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.delete_my_data()');
  if exists (select 1 from public.brick_reports r where r.reporter = b) or not exists (select 1 from public.brick_reports r where r.brick = 'b-sqlrep0001' and r.reporter is null) then
    raise exception 'FAIL: delete_my_data should leave the report without its reporter, got %', v_result;
  end if;
  passed := passed || 'no client reads the reports; delete_my_data leaves a report without its reporter'::text;

  raise exception 'PASS: all % brick report checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
