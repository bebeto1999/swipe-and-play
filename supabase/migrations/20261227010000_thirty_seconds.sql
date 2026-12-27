-- A run's story up to 30 seconds (the owner, 2026-12-27: the last 30 seconds of a run, for one's story). The keeper on the
-- game's page now holds the last 30 to 60 s of a run (10 to 20 on a weak phone), so the limits that hold those files rise:
--
--   a run's clip (open_moment, open_teaser)   8.5 MB       18 MB        MOMENT_MEDIA_RULES.clip, TEASER_MEDIA_RULES.clip
--   a story's face (open_teaser)              6 MB         10 MB        TEASER_MEDIA_RULES.face
--   a moment upload, whole                    13,172,736   23,134,208   MOMENT_UPLOAD_MAX_BYTES
--   a story upload, whole                     15,269,888   29,425,664   TEASER_UPLOAD_MAX_BYTES
--   a made story video (finish_teaser)        5 MB, 15 s   10 MB, 30 s  TEASER_OUTPUT
--
-- A made moment keeps its 10 s and its size. HOW: as 20261215010000_picture_quality.sql: each function is read back as it
-- is now and only these numbers are replaced, each found EXACTLY ONCE; run twice, it changes nothing the second time.
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the new server release and before the games site. With this
-- migration and the OLD release everything works as before. The test: supabase/tests/thirty_seconds.sql.

do $migration$
declare
  -- (function, the text as it is, the text it becomes)
  v_changes text[][] := array[
    ['public.open_moment(text, jsonb)',
     '(v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)',
     '(v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 18874368)'],
    ['public.open_moment(text, jsonb)',
     'v_total not between 1 and 13172736',
     'v_total not between 1 and 23134208'],
    ['public.open_moment(text, jsonb)',
     '''open_moment: bytes: the whole upload, at most 13172736''',
     '''open_moment: bytes: the whole upload, at most 23134208'''],
    ['public.open_teaser(text, jsonb)',
     '(v_source <> ''photo'' and v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)',
     '(v_source <> ''photo'' and v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 18874368)'],
    ['public.open_teaser(text, jsonb)',
     '(v_source <> ''photo'' and v_name = ''face'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 6291456)',
     '(v_source <> ''photo'' and v_name = ''face'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 10485760)'],
    ['public.open_teaser(text, jsonb)',
     'v_total not between 1 and 15269888',
     'v_total not between 1 and 29425664'],
    ['public.open_teaser(text, jsonb)',
     '''open_teaser: bytes: the whole upload, at most 15269888''',
     '''open_teaser: bytes: the whole upload, at most 29425664'''],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)',
     'v_video_bytes not between 1 and 5242880',
     'v_video_bytes not between 1 and 10485760'],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)',
     'v_ms not between 1 and 15000',
     'v_ms not between 1 and 30000'],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)',
     '''finish_teaser: media: a video of at most 5 MB and 15 s, a poster of at most 300 KB''',
     '''finish_teaser: media: a video of at most 10 MB and 30 s, a poster of at most 300 KB''']
  ];
  v_fns text[] := array['public.open_moment(text, jsonb)', 'public.open_teaser(text, jsonb)', 'public.finish_teaser(text, uuid, text, text, jsonb, jsonb)'];
  v_fn text;
  v_def text;
  v_was text;
  v_from text;
  v_to text;
  v_from_n integer;
  v_to_n integer;
  i integer;
begin
  foreach v_fn in array v_fns loop
    v_def := pg_catalog.pg_get_functiondef(v_fn::regprocedure);
    v_was := v_def;
    for i in 1 .. array_length(v_changes, 1) loop
      continue when v_changes[i][1] <> v_fn;
      v_from := v_changes[i][2];
      v_to := v_changes[i][3];
      v_from_n := (length(v_def) - length(replace(v_def, v_from, ''))) / length(v_from);
      v_to_n := (length(v_def) - length(replace(v_def, v_to, ''))) / length(v_to);
      if v_from_n = 0 and v_to_n = 1 then
        continue; -- changed already
      end if;
      if v_from_n <> 1 or v_to_n <> 0 then
        raise exception 'thirty seconds: % holds "%" % times and "%" % times (once and none expected)', v_fn, v_from, v_from_n, v_to, v_to_n;
      end if;
      v_def := replace(v_def, v_from, v_to);
    end loop;
    if v_def <> v_was then
      execute v_def;
    end if;
  end loop;
end;
$migration$;

-- The table checks: found by their column and their old number (an inline check's name is Postgres's own; Postgres
-- stores BETWEEN as >= and <=), dropped, and made again with names of their own.
do $migration$
declare
  v_checks text[][] := array[
    -- (table, column, old number, the check now, its name)
    ['private.moment_jobs', 'upload_bytes', '13172736', 'upload_bytes between 1 and 23134208', 'moment_jobs_upload_bytes_fit'],
    ['public.teasers', 'video_bytes', '5242880', 'video_bytes is null or video_bytes between 1 and 10485760', 'teasers_video_bytes_fit'],
    ['public.teasers', 'duration_ms', '15000', 'duration_ms is null or duration_ms between 1 and 30000', 'teasers_duration_ms_fit'],
    ['private.teaser_jobs', 'upload_bytes', '15269888', 'upload_bytes between 1 and 29425664', 'teaser_jobs_upload_bytes_fit']
  ];
  r record;
  i integer;
begin
  for i in 1 .. array_length(v_checks, 1) loop
    for r in
      select c.conname
      from pg_catalog.pg_constraint c
      where c.conrelid = v_checks[i][1]::regclass
        and c.contype = 'c'
        and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || v_checks[i][2] || '\M')
        and pg_catalog.pg_get_constraintdef(c.oid) ~ ('\m' || v_checks[i][3] || '\M')
    loop
      execute format('alter table %s drop constraint %I', v_checks[i][1], r.conname);
    end loop;
    execute format('alter table %s drop constraint if exists %I', v_checks[i][1], v_checks[i][5]);
    execute format('alter table %s add constraint %I check (%s)', v_checks[i][1], v_checks[i][5], v_checks[i][4]);
  end loop;
end;
$migration$;
