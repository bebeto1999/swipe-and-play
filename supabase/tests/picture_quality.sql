-- Picture quality (20261215010000_picture_quality.sql): the size limits of stories, "Share my run" clips and game
-- previews raised for 720x1280 video (the owner, 2026-12-15: "the best quality even if that will impact storage").
-- Run in the SQL editor after the migration, as ONE query: the closing error rolls everything back (a dry run), on any
-- project. Paste the migration TWICE before it: the second run must change nothing (idempotent). Written with the
-- migration.
--
-- One DO block, as the editor's admin; it reads the catalog only and makes no rows. Checks:
--   1. the six functions hold every new limit, and none of the old ones they replaced (the face, the voice and a photo
--      as sent keep theirs);
--   2. nothing else in them changed: still SECURITY DEFINER, the same search_path, the same grants (the upload calls
--      for signed-in players only, the job's calls for the review job's anon key);
--   3. the media tables' checks: one of each, by its new name, with the new number, validated; no check left with the old
--      number.

do $test$
declare
  passed text[] := '{}';
  v_def text;
  v_fn text;
  v_need text;
  v_old text;
  r record;
  v_n integer;
begin
  -- 1. The new limits, and the old ones gone.
  for r in
    select * from (values
      ('public.open_preview(text, uuid, jsonb)', array['v_bytes between 1 and 25165824', 'v_total not between 1 and 44040192', 'at most 42 MB', 'v_bytes between 1 and 4194304', 'v_bytes between 1 and 1048576'], array['v_bytes between 1 and 12582912', '31457280']),
      ('public.finish_preview(text, uuid, text, text, jsonb)', array['v_video_bytes not between 1 and 7340032', 'v_poster_bytes not between 1 and 307200', 'v_ms not between 1 and 20000'], array['2621440', '153600']),
      ('public.open_moment(text, jsonb)', array['(v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)', '(v_name = ''face'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 4194304)', 'v_total not between 1 and 13172736'], array['6291456', '10551296']),
      ('public.finish_moment(text, uuid, text, text, jsonb, jsonb)', array['v_video_bytes not between 1 and 4194304', 'v_poster_bytes not between 1 and 307200', 'v_ms not between 1 and 12000'], array['1572864', '153600']),
      ('public.open_teaser(text, jsonb)', array['(v_source <> ''photo'' and v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)', '(v_source <> ''photo'' and v_name = ''face'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 6291456)', 'and v_bytes between 1 and 1572864)', 'v_total not between 1 and 15269888'], array['12648448']),
      ('public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', array['v_poster_bytes not between 1 and 716800 then', 'a picture of at most 700 KB', 'v_video_bytes not between 1 and 5242880', 'v_poster_bytes not between 1 and 307200', 'v_ms not between 1 and 15000'], array['2097152', '153600'])
    ) as t(fn, need, old)
  loop
    v_def := pg_catalog.pg_get_functiondef(r.fn::regprocedure);
    foreach v_need in array r.need loop
      if position(v_need in v_def) = 0 then
        raise exception 'FAIL 1: % does not hold "%"', r.fn, v_need;
      end if;
    end loop;
    foreach v_old in array r.old loop
      if position(v_old in v_def) > 0 then
        raise exception 'FAIL 1: % still holds "%"', r.fn, v_old;
      end if;
    end loop;
  end loop;
  passed := passed || 'the six functions hold every new limit and none of the old ones; the face, the voice and a photo as sent keep theirs'::text;

  -- 2. Nothing else changed: security definer, a search_path, the grants.
  foreach v_fn in array array['public.open_preview(text, uuid, jsonb)', 'public.open_moment(text, jsonb)', 'public.open_teaser(text, jsonb)'] loop
    if not (select p.prosecdef and p.proconfig is not null from pg_catalog.pg_proc p where p.oid = v_fn::regprocedure) then
      raise exception 'FAIL 2: % is no longer security definer with its search_path', v_fn;
    end if;
    if not pg_catalog.has_function_privilege('authenticated', v_fn, 'execute') or pg_catalog.has_function_privilege('anon', v_fn, 'execute') then
      raise exception 'FAIL 2: % is not for signed-in players only', v_fn;
    end if;
  end loop;
  foreach v_fn in array array['public.finish_preview(text, uuid, text, text, jsonb)', 'public.finish_moment(text, uuid, text, text, jsonb, jsonb)', 'public.finish_teaser(text, uuid, text, text, jsonb, jsonb)'] loop
    if not (select p.prosecdef and p.proconfig is not null from pg_catalog.pg_proc p where p.oid = v_fn::regprocedure) then
      raise exception 'FAIL 2: % is no longer security definer with its search_path', v_fn;
    end if;
    if not pg_catalog.has_function_privilege('anon', v_fn, 'execute') then
      raise exception 'FAIL 2: the review job (anon) can no longer call %', v_fn;
    end if;
  end loop;
  passed := passed || 'still security definer with a search_path; the upload calls for signed-in players only, the job''s calls for the review job'::text;

  -- 3. The tables' checks.
  for r in
    select * from (values
      ('private.preview_jobs', 'preview_jobs_upload_bytes_fit', 'upload_bytes', '44040192', '31457280'),
      ('private.preview_jobs', 'preview_jobs_video_bytes_fit', 'video_bytes', '7340032', '2621440'),
      ('private.preview_jobs', 'preview_jobs_poster_bytes_fit', 'poster_bytes', '307200', '153600'),
      ('public.moments', 'moments_video_bytes_fit', 'video_bytes', '4194304', '1572864'),
      ('public.moments', 'moments_poster_bytes_fit', 'poster_bytes', '307200', '153600'),
      ('private.moment_jobs', 'moment_jobs_upload_bytes_fit', 'upload_bytes', '13172736', '10551296'),
      ('public.teasers', 'teasers_video_bytes_fit', 'video_bytes', '5242880', '2097152'),
      ('public.teasers', 'teasers_poster_bytes_fit', 'poster_bytes', '716800', '153600'),
      ('private.teaser_jobs', 'teaser_jobs_upload_bytes_fit', 'upload_bytes', '15269888', '12648448')
    ) as t(tbl, name, col, now_n, old_n)
  loop
    select count(*) into v_n from pg_catalog.pg_constraint c
    where c.conrelid = r.tbl::regclass and c.conname = r.name and c.contype = 'c' and c.convalidated
      and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.now_n || '\M');
    if v_n <> 1 then
      raise exception 'FAIL 3: %.% has no validated check % with %', r.tbl, r.col, r.name, r.now_n;
    end if;
    select count(*) into v_n from pg_catalog.pg_constraint c
    where c.conrelid = r.tbl::regclass and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.col || '\M')
      and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.old_n || '\M');
    if v_n <> 0 then
      raise exception 'FAIL 3: %.% still has a check with the old %', r.tbl, r.col, r.old_n;
    end if;
    select count(*) into v_n from pg_catalog.pg_constraint c
    where c.conrelid = r.tbl::regclass and c.contype = 'c' and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.col || '\M')
      and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || r.now_n || '\M');
    if v_n <> 1 then
      raise exception 'FAIL 3: %.% has % checks with %, one expected', r.tbl, r.col, v_n, r.now_n;
    end if;
  end loop;
  -- A video story's poster keeps its own cap in the same check.
  if (select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conrelid = 'public.teasers'::regclass and c.conname = 'teasers_poster_bytes_fit') !~ '\m307200\M' then
    raise exception 'FAIL 3: teasers_poster_bytes_fit lost the video poster''s 300 KB';
  end if;
  passed := passed || 'the media tables'' nine checks: one each, by name, with the new number, validated; none left with the old one'::text;

  raise exception 'PASS: all % picture quality checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
