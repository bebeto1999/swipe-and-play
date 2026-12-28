-- Thirty seconds (20261227010000_thirty_seconds.sql). Run in the SQL editor after the migration pasted TWICE (the second
-- changes nothing), as ONE query: the closing error rolls everything back. It reads the catalog only and makes no rows.
do $test$
declare
  v_def text;
  v_text text;
  v_n integer;
  r record;
begin
  for r in
    select * from (values
      ('public.open_moment(text, jsonb)', array['v_bytes between 1 and 18874368', 'v_bytes between 1 and 4194304', 'v_total not between 1 and 23134208'], array['8912896', '13172736'], 'authenticated'),
      ('public.open_teaser(text, jsonb)', array['v_bytes between 1 and 18874368', 'v_bytes between 1 and 10485760', 'v_total not between 1 and 29425664'], array['8912896', '6291456', '15269888'], 'authenticated'),
      ('public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', array['v_video_bytes not between 1 and 10485760', 'v_ms not between 1 and 30000', 'v_poster_bytes not between 1 and 307200'], array['5242880', '15000'], 'anon')
    ) as t(fn, need, old, who)
  loop
    v_def := pg_catalog.pg_get_functiondef(r.fn::regprocedure);
    foreach v_text in array r.need loop
      if position(v_text in v_def) = 0 then raise exception 'FAIL 1: % does not hold "%"', r.fn, v_text; end if;
    end loop;
    foreach v_text in array r.old loop
      if position(v_text in v_def) > 0 then raise exception 'FAIL 1: % still holds "%"', r.fn, v_text; end if;
    end loop;
    if not (select p.prosecdef and p.proconfig is not null from pg_catalog.pg_proc p where p.oid = r.fn::regprocedure) then
      raise exception 'FAIL 2: % is no longer security definer with its search_path', r.fn;
    end if;
    if not pg_catalog.has_function_privilege(r.who, r.fn, 'execute') then raise exception 'FAIL 2: % can no longer call %', r.who, r.fn; end if;
    if r.who = 'authenticated' and pg_catalog.has_function_privilege('anon', r.fn, 'execute') then raise exception 'FAIL 2: % is open to anyone', r.fn; end if;
  end loop;
  for r in
    select * from (values
      ('private.moment_jobs', 'moment_jobs_upload_bytes_fit', 'upload_bytes', '23134208', '13172736'),
      ('public.teasers', 'teasers_video_bytes_fit', 'video_bytes', '10485760', '5242880'),
      ('public.teasers', 'teasers_duration_ms_fit', 'duration_ms', '30000', '15000'),
      ('private.teaser_jobs', 'teaser_jobs_upload_bytes_fit', 'upload_bytes', '29425664', '15269888')
    ) as t(tbl, name, col, now_n, old_n)
  loop
    select count(*) into v_n from pg_catalog.pg_constraint c
    where c.conrelid = r.tbl::regclass and c.conname = r.name and c.convalidated and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.now_n || '\M');
    if v_n <> 1 then raise exception 'FAIL 3: %.% has no check % with %', r.tbl, r.col, r.name, r.now_n; end if;
    select count(*) into v_n from pg_catalog.pg_constraint c
    where c.conrelid = r.tbl::regclass and c.contype = 'c' and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.old_n || '\M');
    if v_n <> 0 then raise exception 'FAIL 3: %.% still has a check with %', r.tbl, r.col, r.old_n; end if;
  end loop;
  raise exception 'PASS 3 of 3 (rolled back): the limits, the grants, the table checks';
end;
$test$;
