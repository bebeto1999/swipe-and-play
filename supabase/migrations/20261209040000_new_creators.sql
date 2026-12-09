-- The owner's polish plan, point 5 (2026-12-09): reward quality, and slow down the flood a brand-new creator could send.
-- A creator whose first published game has not been out for a week yet may send reviews_per_day_new (2) Studio builds a
-- day for review; once a game of theirs has been out new_creator_days (7), reviews_per_day (5) as before. A beginner's
-- first games get their trial and their numbers (Create, Your games) before the next ones come; nobody is blocked for good.
--
--   1. private.moderation_setting: every earlier knob unchanged, plus reviews_per_day_new (2) and new_creator_days (7).
--   2. private.creator_is_new(user): true while no published game of theirs is new_creator_days old.
--   3. public.open_review: the same as 20261208030000_reviews.sql, the daily limit chosen by 2. The error is unchanged
--      (23514 reviews_daily_limit, its message naming the limit), so the upload function and the studio need no change.
--
-- The test: supabase/tests/new_creators.sql (and reviews.sql's daily-limit block now uses an established creator).
-- NOT APPLIED: it goes up with the owner's go. Idempotent.

-- ---------------------------------------------------------------------------------------------
-- 1. The knobs.
-- ---------------------------------------------------------------------------------------------
create or replace function private.moderation_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'pull_threshold' then 1          -- open reports from different players that pull a published game into review (the board: the first)
    when 'pull_threshold_proven' then 1   -- the same for a proven game: an owner decision to raise it (2 or 3) so one account cannot pull a hit
    when 'reports_per_day' then 10        -- reports one player may file in 24 hours; the next one is refused
    when 'submits_per_day' then 10        -- step 35: games one player may send for review in 24 hours; the next one is refused
    when 'photo_checks_per_day' then 20   -- step 37: pictures one player may have screened in 24 hours (each costs a model call); the next one is refused
    when 'build_submits_per_day' then 3   -- step 41: zipped builds one account may upload in 24 hours (up to 15 MB each); the next one is refused
    when 'comments_per_day' then 30       -- v1.1 step 6: comments one account may post in 24 hours (refused ones count: each costs a filter run)
    when 'comment_reports_per_day' then 10 -- v1.1 step 6: comment reports one account may file in 24 hours
    when 'publishes_per_day' then 10      -- v1.2 step 1: publish attempts one account may make in 24 hours (each costs the text filter's model calls)
    when 'reviews_per_day' then 5         -- the merge, step 7: studio builds one account may send for review in 24 hours (each may cost up to 12 picture screenings)
    when 'reviews_per_day_new' then 2     -- 2026-12-09, the polish plan's point 5: the same for a new creator (no published game out for new_creator_days yet)
    when 'new_creator_days' then 7        -- 2026-12-09: days a creator's first published game must be out before reviews_per_day applies
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6, v1.2 step 1, the merge''s step 7 and the polish plan of 2026-12-09): the pull threshold, the threshold for proven games, the daily report, submission, picture-check, build-upload, comment, comment-report, publish and review limits, the new creator''s review limit and how long a creator is new. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Whether a creator is new: no published game of theirs out for new_creator_days yet.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_is_new(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1
    from public.games g
    where g.submitted_by = p_user
      and g.status = 'published'
      and g.created_at <= pg_catalog.now() - pg_catalog.make_interval(days => private.moderation_setting('new_creator_days')::integer)
  );
$$;

comment on function private.creator_is_new(uuid) is 'The polish plan, 2026-12-09: true while the creator has no published game out for new_creator_days; open_review then allows reviews_per_day_new builds a day.';

revoke all on function private.creator_is_new(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The upload function's first call, the daily limit by 2 (everything else as in 20261208030000_reviews.sql).
-- ---------------------------------------------------------------------------------------------
create or replace function public.open_review(p_secret text, p_build jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer;
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_sha text;
  v_bytes numeric;
  v_id uuid;
  v_key text;
  v_status text;
  v_count integer;
begin
  if v_user is null then
    raise exception 'open_review needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_review: only the upload function opens a review' using errcode = '42501';
  end if;
  select p.kind, p.age_band, p.deleted_at into v_kind, v_band, v_deleted from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen') then
    raise exception 'open_review: publishing games is for signed-in players of 13 and over' using errcode = '42501';
  end if;
  -- 2026-12-09: a new creator (no published game out for a week yet) sends fewer builds a day.
  v_limit := private.moderation_setting(case when private.creator_is_new(v_user) then 'reviews_per_day_new' else 'reviews_per_day' end)::integer;
  if p_build is null or jsonb_typeof(p_build) <> 'object' or exists (select 1 from jsonb_object_keys(p_build) k where k not in ('sha256', 'bytes')) then
    raise exception 'open_review: the build is {sha256, bytes}' using errcode = '22023';
  end if;
  v_sha := p_build ->> 'sha256';
  if coalesce(jsonb_typeof(p_build -> 'sha256'), '') <> 'string' or v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'open_review: sha256: 64 lower-case hex digits' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'bytes'), '') <> 'number' then
    raise exception 'open_review: bytes: a zip of at most 15 MB' using errcode = '22023';
  end if;
  v_bytes := (p_build ->> 'bytes')::numeric;
  if v_bytes <> trunc(v_bytes) or v_bytes not between 22 and 15728640 then
    raise exception 'open_review: bytes: a zip of at most 15 MB' using errcode = '22023';
  end if;
  -- One upload at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_review:' || v_user::text, 0));
  select r.id, r.key, r.status into v_id, v_key, v_status from public.reviews r where r.user_id = v_user and r.sha256 = v_sha for update;
  if v_id is not null then
    if v_status = 'error' then
      update public.reviews r set status = 'uploading', reasons = '[]'::jsonb, claims = 0, claimed_at = null, finished_at = null
      where r.id = v_id and r.status = 'error';
      v_status := 'uploading';
    end if;
    return jsonb_build_object('id', v_id, 'key', v_key, 'status', v_status, 'reused', true);
  end if;
  select count(*) into v_count from public.reviews r where r.user_id = v_user and r.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'review limit: at most % builds a day per player', v_limit
      using errcode = 'check_violation', constraint = 'reviews_daily_limit',
        hint = 'Nothing was stored; the build can be sent again tomorrow.';
  end if;
  insert into public.reviews (user_id, key, sha256, bytes)
  values (v_user, 'reviews/' || v_user::text || '/' || v_sha || '.zip', v_sha, v_bytes::integer)
  returning id, key into v_id, v_key;
  return jsonb_build_object('id', v_id, 'key', v_key, 'status', 'uploading', 'reused', false);
end;
$$;

comment on function public.open_review(text, jsonb) is 'The merge, step 7: the upload function opens a review for the calling account (13 and over, not anonymous) before it stores the zip; refused without the service''s secret; at most reviews_per_day a day (reviews_per_day_new while the creator is new: private.creator_is_new, 2026-12-09); the same zip again answers its review (one in error goes back to uploading).';

revoke all on function public.open_review(text, jsonb) from public, anon;
grant execute on function public.open_review(text, jsonb) to authenticated;
