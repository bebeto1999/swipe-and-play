-- Picture quality (the owner, 2026-12-15: "the best quality even if that will impact storage"). Every video the app makes
-- was 480x854 at about 0.5 to 0.9 Mb/s, which a phone's 1080 px wide screen stretched more than twice. From now on stories,
-- "Share my run" clips and game previews are made at 720x1280 at up to 2.5 Mb/s, and a photo story is kept at up to
-- 1080x1920; the phones record more to make them from. Only the SIZE LIMITS the database holds change (@sap/shared):
--
--   what                                      before             now
--   a preview's game take (open_preview)      12 MB              24 MB    PREVIEW_MEDIA_RULES.game.maxBytes
--   a preview upload, whole (open_preview)    30 MB              42 MB    PREVIEW_UPLOAD_MAX_BYTES (43,057,152) and room
--   a made preview (finish_preview)           2.5 MB, 150 KB     7 MB, 300 KB      PREVIEW_OUTPUT
--   a run's clip (open_moment)                6 MB               8.5 MB   MOMENT_MEDIA_RULES.clip.maxBytes
--   a moment upload, whole (open_moment)      10,551,296         13,172,736        MOMENT_UPLOAD_MAX_BYTES
--   a made moment (finish_moment)             1.5 MB, 150 KB     4 MB, 300 KB      MOMENT_OUTPUT
--   a story's clip (open_teaser)              6 MB               8.5 MB   TEASER_MEDIA_RULES.clip.maxBytes
--   a story upload, whole (open_teaser)       12,648,448         15,269,888        TEASER_UPLOAD_MAX_BYTES
--   a made story video (finish_teaser)        2 MB, 150 KB       5 MB, 300 KB      TEASER_OUTPUT
--   a made photo story (finish_teaser)        300 KB             700 KB   TEASER_PHOTO_OUTPUT.maxBytes
--
-- The face, the voice and a photo as sent are unchanged; so is every length in time.
--
-- HOW: the six functions are NOT copied whole. Each is read back as it is now (pg_get_functiondef) and only the numbers
-- above (and the words of their errors) are replaced, each text required to be found EXACTLY ONCE, so nothing else in a
-- function can change and a function that is not as expected stops the migration. A function already changed is left
-- as it is (idempotent). CREATE OR REPLACE keeps the grants. The table checks that hold the same numbers are found by
-- their column and their old number, dropped, and made again with names of their own.
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the new server release (its review job makes files over the old
-- caps, which the old finish_* refuse) and before the games site (its keeper's clips go over the old 6 MB). With this
-- migration and the OLD release, everything works as before: the old files are all under the new caps.
-- The test: supabase/tests/picture_quality.sql. Trial on the live project, 2026-12-15: this migration twice and the test
-- as ONE query, PASS 3 of 3, rolled back by the PASS error.

do $migration$
declare
  -- (function, the text as it is, the text it becomes)
  v_changes text[][] := array[
    ['public.open_preview(text, uuid, jsonb)',
     '(v_name = ''game'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 12582912)',
     '(v_name = ''game'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 25165824)'],
    ['public.open_preview(text, uuid, jsonb)', 'v_total not between 1 and 31457280', 'v_total not between 1 and 44040192'],
    ['public.open_preview(text, uuid, jsonb)', '''open_preview: bytes: the whole upload, at most 30 MB''', '''open_preview: bytes: the whole upload, at most 42 MB'''],

    ['public.finish_preview(text, uuid, text, text, jsonb)', 'v_video_bytes not between 1 and 2621440', 'v_video_bytes not between 1 and 7340032'],
    ['public.finish_preview(text, uuid, text, text, jsonb)', 'v_poster_bytes not between 1 and 153600', 'v_poster_bytes not between 1 and 307200'],
    ['public.finish_preview(text, uuid, text, text, jsonb)',
     '''finish_preview: media: a video of at most 2.5 MB and 20 s, a poster of at most 150 KB''',
     '''finish_preview: media: a video of at most 7 MB and 20 s, a poster of at most 300 KB'''],

    ['public.open_moment(text, jsonb)',
     '(v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 6291456)',
     '(v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)'],
    ['public.open_moment(text, jsonb)', 'v_total not between 1 and 10551296', 'v_total not between 1 and 13172736'],
    ['public.open_moment(text, jsonb)', '''open_moment: bytes: the whole upload, at most 10551296''', '''open_moment: bytes: the whole upload, at most 13172736'''],

    ['public.finish_moment(text, uuid, text, text, jsonb, jsonb)', 'v_video_bytes not between 1 and 1572864', 'v_video_bytes not between 1 and 4194304'],
    ['public.finish_moment(text, uuid, text, text, jsonb, jsonb)', 'v_poster_bytes not between 1 and 153600', 'v_poster_bytes not between 1 and 307200'],
    ['public.finish_moment(text, uuid, text, text, jsonb, jsonb)',
     '''finish_moment: media: a video of at most 1.5 MB and 12 s, a poster of at most 150 KB''',
     '''finish_moment: media: a video of at most 4 MB and 12 s, a poster of at most 300 KB'''],

    ['public.open_teaser(text, jsonb)',
     '(v_source <> ''photo'' and v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 6291456)',
     '(v_source <> ''photo'' and v_name = ''clip'' and v_type in (''video/webm'', ''video/mp4'') and v_bytes between 1 and 8912896)'],
    ['public.open_teaser(text, jsonb)', 'v_total not between 1 and 12648448', 'v_total not between 1 and 15269888'],
    ['public.open_teaser(text, jsonb)', '''open_teaser: bytes: the whole upload, at most 12648448''', '''open_teaser: bytes: the whole upload, at most 15269888'''],

    -- The photo's poster first: its line is the only one with "307200 then" until the video's poster becomes 307200.
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', 'v_poster_bytes not between 1 and 307200 then', 'v_poster_bytes not between 1 and 716800 then'],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', '''finish_teaser: media: a picture of at most 300 KB''', '''finish_teaser: media: a picture of at most 700 KB'''],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', 'v_video_bytes not between 1 and 2097152', 'v_video_bytes not between 1 and 5242880'],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)', 'v_poster_bytes not between 1 and 153600', 'v_poster_bytes not between 1 and 307200'],
    ['public.finish_teaser(text, uuid, text, text, jsonb, jsonb)',
     '''finish_teaser: media: a video of at most 2 MB and 15 s, a poster of at most 150 KB''',
     '''finish_teaser: media: a video of at most 5 MB and 15 s, a poster of at most 300 KB''']
  ];
  v_fns text[] := array[
    'public.open_preview(text, uuid, jsonb)', 'public.finish_preview(text, uuid, text, text, jsonb)',
    'public.open_moment(text, jsonb)', 'public.finish_moment(text, uuid, text, text, jsonb, jsonb)',
    'public.open_teaser(text, jsonb)', 'public.finish_teaser(text, uuid, text, text, jsonb, jsonb)'
  ];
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
        raise exception 'picture quality: % holds "%" % times and "%" % times (once and none expected)', v_fn, v_from, v_from_n, v_to, v_to_n;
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
    ['private.preview_jobs', 'upload_bytes', '31457280', 'upload_bytes between 1 and 44040192', 'preview_jobs_upload_bytes_fit'],
    ['private.preview_jobs', 'video_bytes', '2621440', 'video_bytes is null or video_bytes between 1 and 7340032', 'preview_jobs_video_bytes_fit'],
    ['private.preview_jobs', 'poster_bytes', '153600', 'poster_bytes is null or poster_bytes between 1 and 307200', 'preview_jobs_poster_bytes_fit'],
    ['public.moments', 'video_bytes', '1572864', 'video_bytes is null or video_bytes between 1 and 4194304', 'moments_video_bytes_fit'],
    ['public.moments', 'poster_bytes', '153600', 'poster_bytes is null or poster_bytes between 1 and 307200', 'moments_poster_bytes_fit'],
    ['private.moment_jobs', 'upload_bytes', '10551296', 'upload_bytes between 1 and 13172736', 'moment_jobs_upload_bytes_fit'],
    ['public.teasers', 'video_bytes', '2097152', 'video_bytes is null or video_bytes between 1 and 5242880', 'teasers_video_bytes_fit'],
    ['public.teasers', 'poster_bytes', '153600', 'poster_bytes is null or poster_bytes between 1 and (case when source = ''photo'' then 716800 else 307200 end)', 'teasers_poster_bytes_fit'],
    ['private.teaser_jobs', 'upload_bytes', '12648448', 'upload_bytes between 1 and 15269888', 'teaser_jobs_upload_bytes_fit']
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
