-- The merge with the mMiner engine, step 7 (docs/merge-mminer.md "Step 7, the review runs on the owner's server"): the
-- automated review of a game made in mMiner Studio. See docs/supabase.md "Reviews (the merge, step 7)"; the shared names are
-- in packages/shared/src/reviews.ts.
--
-- The owner (2026-12-08): "Only user signin can creat game, game get reviewd before publishing them. The review should not
-- take long and will be automatized." The studio uploads the build it made: the web origin's function (POST /api/reviews,
-- apps/api/src/reviews.ts) verifies the caller (a signed-in account, 13 to 15 or 16 and over, never an anonymous session),
-- checks the zip (a zip at all, at most 15 MB, the checker's limits, an index.html), opens a review here (the daily limit is
-- enforced HERE, before the zip is stored), stores the zip in the media bucket at reviews/<user>/<sha256>.zip and closes the
-- review into the queue. Both calls carry the CALLER'S token (auth.uid() is the creator) and the web functions' service
-- secret (step 37's PHOTO_CHECK_SECRET, of which Supabase keeps only the SHA-256), so a client alone can record nothing.
-- The review job on the owner's own server (tools/review, outbound connections only) claims the oldest queued review,
-- checks the build and finishes it: published (its files in the bucket under games/<game id>/, the games row added here in
-- the same transaction) or refused with calm reasons. The job's two calls carry the JOB's secret (REVIEW_JOB_SECRET on the
-- server; here only its hash), not the owner's review secret, so the server cannot move developer submissions, and the
-- upload function's secret cannot claim or finish a review.
--
--   1. private.review_job_secrets, private.review_job_secret_ok(secret): the review job's secret, as a hash.
--   2. public.reviews: one row per build sent for review (uploading, queued, reviewing, published, refused, error); no
--      client grant (the functions below are the only way in or out).
--   3. private.moderation_setting + reviews_per_day (5); the other knobs unchanged.
--   4. public.open_review(secret, build), public.close_review(secret, id, stored): the upload function's two calls (an
--      account of 13 and over; the 6th upload of a day refused with 23514 reviews_daily_limit; the same zip again is the
--      same review; one the job could not finish goes back into the queue).
--   5. public.my_reviews(): the caller's reviews, where each stands.
--   6. private.review_reasons(reasons), private.review_game_issue(game): a finished review's reasons made calm and short,
--      and the first thing wrong with a published game's listing, or null.
--   7. public.claim_review(secret), public.finish_review(secret, id, verdict, reasons, game): the review job's two calls
--      (a stale review back into the queue, the oldest queued one claimed with skip locked; published adds the games row).
--   8. public.delete_my_data(): also deletes the caller's reviews (the zips go through DELETE /api/reviews, which the app
--      calls first).
--
-- NOT APPLIED: it goes up with the merge's deploy, with the owner (docs/merge-mminer.md step 10), who then inserts the job
-- secret's hash (insert into private.review_job_secrets (hash, note) values ('<sha256 hex>', 'review job')).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The review job's secret, as a hash (the secret itself is in the server's env file only).
-- ---------------------------------------------------------------------------------------------
create table if not exists private.review_job_secrets (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  note text
);

comment on table private.review_job_secrets is 'The merge, step 7: the SHA-256 (hex) of each secret the review job on the owner''s server (REVIEW_JOB_SECRET) may use. Not the owner''s review secret (private.review_secrets). Two rows only while rotating. Server only.';

alter table private.review_job_secrets enable row level security;
revoke all on table private.review_job_secrets from public, anon, authenticated;

create or replace function private.review_job_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null and char_length(p_secret) >= 32
    and exists (
      select 1 from private.review_job_secrets s
      where s.hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')), 'hex')
    )
$$;

revoke all on function private.review_job_secret_ok(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The builds sent for review.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes between 22 and 15728640),
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'reviewing', 'published', 'refused', 'error')),
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array' and jsonb_array_length(reasons) <= 20),
  title text check (title is null or char_length(title) between 1 and 60),
  game text check (game is null or game ~ '^u-[0-9a-f]{12}$'),
  -- How many times the job claimed it (a build that stops the job every time ends in error, not in the queue for good).
  claims integer not null default 0 check (claims >= 0),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  constraint reviews_key check (key = 'reviews/' || user_id::text || '/' || sha256 || '.zip'),
  constraint reviews_one_per_build unique (user_id, sha256),
  constraint reviews_game_of_review check (game is null or game = 'u-' || left(replace(id::text, '-', ''), 12)),
  constraint reviews_published_has_game check ((status = 'published') = (game is not null)),
  constraint reviews_refused_has_reason check (status <> 'refused' or jsonb_array_length(reasons) > 0),
  constraint reviews_reviewing_claimed check (status <> 'reviewing' or claimed_at is not null),
  constraint reviews_finished_at check ((status in ('published', 'refused', 'error')) = (finished_at is not null))
);

comment on table public.reviews is 'The merge, step 7: one row per build sent for the automated review (the zip is in the media bucket at key). Written by open_review/close_review (the upload function) and claim_review/finish_review (the review job) only; read through my_reviews.';
comment on column public.reviews.reasons is 'Why a build was refused: [{reason, text?}], reason one of @sap/shared REVIEW_REASONS, text at most 200 characters; never a filter''s flag or score.';
comment on column public.reviews.game is 'The published games.id (u- and the first 12 hex digits of the review id); null until published.';

create index if not exists reviews_user_at_idx on public.reviews (user_id, created_at desc);
create index if not exists reviews_queue_idx on public.reviews (status, created_at) where status in ('queued', 'reviewing');

alter table public.reviews enable row level security;
revoke all on table public.reviews from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The knobs: every earlier one, unchanged, and the daily review limit.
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
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6, v1.2 step 1 and the merge''s step 7): the pull threshold, the threshold for proven games, the daily report, submission, picture-check, build-upload, comment, comment-report, publish and review limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The upload function's two calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a review before the zip is stored: only a signed-in account (not anonymous) whose profile says 13 to 15 or 16 and
-- over, not deleted; the build's facts checked (its hash and size, nothing else: the job reads the rest from the zip); the
-- same zip again answers its review (reused, nothing counted), and one the job could not finish (error) goes back to
-- uploading, so the function stores the zip again and closes it into the queue; else at most reviews_per_day a day, then a
-- row 'uploading'.
create or replace function public.open_review(p_secret text, p_build jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('reviews_per_day')::integer;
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

comment on function public.open_review(text, jsonb) is 'The merge, step 7: the upload function opens a review for the calling account (13 and over, not anonymous) before it stores the zip; refused without the service''s secret; at most reviews_per_day a day; the same zip again answers its review (one in error goes back to uploading).';

revoke all on function public.open_review(text, jsonb) from public, anon;
grant execute on function public.open_review(text, jsonb) to authenticated;

-- Closes the caller's open review: stored -> queued; not stored (the bucket failed) -> gone.
create or replace function public.close_review(p_secret text, p_id uuid, p_stored boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_status text;
begin
  if v_user is null then
    raise exception 'close_review needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_review: only the upload function closes a review' using errcode = '42501';
  end if;
  if coalesce(p_stored, false) then
    update public.reviews r set status = 'queued'
    where r.id = p_id and r.user_id = v_user and r.status = 'uploading'
    returning r.id into v_id;
    if v_id is not null then
      return jsonb_build_object('id', v_id, 'status', 'queued');
    end if;
    select r.status into v_status from public.reviews r where r.id = p_id and r.user_id = v_user;
    if v_status is null then
      raise exception 'close_review: no review % of this player', p_id using errcode = 'P0002';
    end if;
    return jsonb_build_object('id', p_id, 'status', v_status);
  end if;
  delete from public.reviews r where r.id = p_id and r.user_id = v_user and r.status = 'uploading';
  return jsonb_build_object('id', p_id, 'status', 'gone');
end;
$$;

comment on function public.close_review(text, uuid, boolean) is 'The merge, step 7: the upload function closes the calling player''s open review once the zip is stored (queued), or drops it when the store failed.';

revoke all on function public.close_review(text, uuid, boolean) from public, anon;
grant execute on function public.close_review(text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The creator's list: its reviews and where each stands (never one still uploading), newest first.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_reviews()
returns table (id uuid, title text, status text, reasons jsonb, game text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.title, r.status, r.reasons, r.game, r.created_at
  from public.reviews r
  where r.user_id = (select auth.uid()) and r.status <> 'uploading'
  order by r.created_at desc, r.id
$$;

comment on function public.my_reviews() is 'The merge, step 7: the caller''s reviews (queued, reviewing, published with its game, refused with its reasons, error), newest first.';

revoke all on function public.my_reviews() from public, anon;
grant execute on function public.my_reviews() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. A finished review's reasons, and a published game's listing.
-- ---------------------------------------------------------------------------------------------

-- The reasons as the creator reads them: each {reason} of @sap/shared REVIEW_REASONS with an optional text (control
-- characters out, trimmed, cut to REVIEW_REASON_TEXT_MAX, 200); the first REVIEW_REASONS_MAX (20) kept. Null is none.
-- Anything else (not a list, an unknown reason, another field) is refused with 22023.
create or replace function private.review_reasons(p_reasons jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_known constant text[] := array['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account'];
  v_item jsonb;
  v_text text;
  v_out jsonb := '[]'::jsonb;
begin
  if p_reasons is null or jsonb_typeof(p_reasons) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(p_reasons) <> 'array' then
    raise exception 'finish_review: reasons: a list of {reason, text?}' using errcode = '22023';
  end if;
  for v_item in select e.value from jsonb_array_elements(p_reasons) with ordinality as e(value, i) order by e.i loop
    if jsonb_typeof(v_item) <> 'object' or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('reason', 'text')) then
      raise exception 'finish_review: reasons: each one {reason, text?}' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_item -> 'reason'), '') <> 'string' or not ((v_item ->> 'reason') = any (v_known)) then
      raise exception 'finish_review: reasons: % is not a review reason', coalesce(v_item ->> 'reason', '(none)') using errcode = '22023';
    end if;
    if v_item ? 'text' and jsonb_typeof(v_item -> 'text') not in ('string', 'null') then
      raise exception 'finish_review: reasons: a text is a string' using errcode = '22023';
    end if;
    continue when jsonb_array_length(v_out) >= 20;
    v_text := nullif(btrim(left(btrim(regexp_replace(coalesce(v_item ->> 'text', ''), '[[:cntrl:]]+', ' ', 'g')), 200)), '');
    v_out := v_out || jsonb_build_array(jsonb_build_object('reason', v_item ->> 'reason') || case when v_text is null then '{}'::jsonb else jsonb_build_object('text', v_text) end);
  end loop;
  return v_out;
end;
$$;

comment on function private.review_reasons(jsonb) is 'The merge, step 7: a finished review''s reasons made calm and short (known reasons only, texts cut to 200, at most 20 kept); 22023 for anything else.';

revoke all on function private.review_reasons(jsonb) from public, anon, authenticated;

-- The first thing wrong with a published studio game's listing (the studio's swipeandplay.json as the job read it from the
-- zip), or null: {title, moods, length, category, handleMode?}, nothing else. title 1 to 60 characters with no control
-- characters; moods 0 to 3 of the vocabulary, each once; length short or medium; category one of the catalog's;
-- handleMode (the listing's needsVerticalInput) true or false.
create or replace function private.review_game_issue(p_game jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_key text;
  v_value jsonb;
begin
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    return 'the game is not a JSON object';
  end if;
  if octet_length(p_game::text) > 4096 then
    return 'the game is over 4 KB';
  end if;
  for v_key in select jsonb_object_keys(p_game) loop
    if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode'])) then
      return format('%s: not a field of a published game', v_key);
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_game -> 'title'), '') <> 'string' or char_length(btrim(p_game ->> 'title')) not between 1 and 60 or (p_game ->> 'title') ~ '[[:cntrl:]]' then
    return 'title: 1 to 60 characters';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'moods'), '') <> 'array' or jsonb_array_length(p_game -> 'moods') > 3 then
    return 'moods: at most 3 moods';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'moods') loop
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or not ((v_value #>> '{}') = any (v_moods)) then
      return 'moods: a mood of the vocabulary';
    end if;
  end loop;
  if (select count(distinct m) from jsonb_array_elements_text(p_game -> 'moods') m) <> jsonb_array_length(p_game -> 'moods') then
    return 'moods: a mood is listed twice';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'length'), '') <> 'string' or (p_game ->> 'length') not in ('short', 'medium') then
    return 'length: short or medium';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'category'), '') <> 'string' or (p_game ->> 'category') not in ('timing', 'runner', 'physics', 'quiz', 'story') then
    return 'category: timing, runner, physics, quiz or story';
  end if;
  if p_game ? 'handleMode' and jsonb_typeof(p_game -> 'handleMode') <> 'boolean' then
    return 'handleMode: true or false';
  end if;
  return null;
end;
$$;

comment on function private.review_game_issue(jsonb) is 'The merge, step 7: the first thing wrong with a published studio game''s listing (title, moods, length, category, handleMode), or null.';

revoke all on function private.review_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The review job's two calls (the publishable key alone and the JOB's secret; granted to anon and authenticated, refused
--    without that secret).
-- ---------------------------------------------------------------------------------------------

-- Claims the next review: first every review left reviewing for more than REVIEW_STALE_MINUTES (15: the job stopped
-- mid-way) goes back to the queue (or, claimed 3 times already, ends in error: a build that stops the job every time does
-- not hold the queue); then the oldest queued one, skipping any another run holds, becomes reviewing. Its id, publisher,
-- key and hash, the publisher's age band read now and whether the account may publish now (a signed-in account, not
-- deleted, 13 and over, its creator page not held or removed by a report). No row when the queue is empty.
create or replace function public.claim_review(p_secret text)
returns table (id uuid, user_id uuid, key text, sha256 text, band text, account_ok boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stale constant interval := interval '15 minutes';   -- @sap/shared REVIEW_STALE_MINUTES
  v_claims constant integer := 3;
  v_id uuid;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'claim_review: only the review job claims a review' using errcode = '42501';
  end if;
  update public.reviews r set status = 'error', finished_at = v_at
  where r.status = 'reviewing' and r.claimed_at < v_at - v_stale and r.claims >= v_claims;
  update public.reviews r set status = 'queued', claimed_at = null
  where r.status = 'reviewing' and r.claimed_at < v_at - v_stale and r.claims < v_claims;
  select r.id into v_id
  from public.reviews r
  where r.status = 'queued'
  order by r.created_at, r.id
  limit 1
  for update of r skip locked;
  if v_id is null then
    return;
  end if;
  update public.reviews r set status = 'reviewing', claimed_at = v_at, claims = r.claims + 1 where r.id = v_id;
  return query
    select r.id, r.user_id, r.key, r.sha256, p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.creator_status = 'visible', false)
    from public.reviews r
    left join public.profiles p on p.id = r.user_id
    where r.id = v_id;
end;
$$;

comment on function public.claim_review(text) is 'The merge, step 7: the review job claims the oldest queued review (stale ones back in the queue first, skip locked): its id, publisher, key, hash, the publisher''s band now and whether the account may publish; refused without the job''s secret.';

revoke all on function public.claim_review(text) from public;
grant execute on function public.claim_review(text) to anon, authenticated;

-- Finishes a review the job holds (reviewing only): published, refused (with at least one reason) or error. The title the
-- job read is kept either way (p_game null when it could read none). Published: the listing checked
-- (private.review_game_issue), then, in the same transaction, the games row: id u- and the first 12 hex digits of the
-- review id, source submitted, template html5 (as every build game), build_url /u/<id>/, the publisher as the creator (its
-- handle, else its first name: the name on the card as close_publish writes it), submitted_by the publisher (its Delete
-- my data takes the game; its age band keeps counts off a teen's game), published now. A publisher that may no longer
-- publish (deleted, under 13 or no band, held by a report) makes it refused with the reason account instead.
create or replace function public.finish_review(p_secret text, p_id uuid, p_verdict text, p_reasons jsonb default null, p_game jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_status text;
  v_reasons jsonb;
  v_issue text;
  v_title text;
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_creator_status text;
  v_handle text;
  v_creator text;
  v_game text;
  v_verdict text := p_verdict;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_review: only the review job finishes a review' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('published', 'refused', 'error') then
    raise exception 'finish_review: unknown verdict % (published, refused, error)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select r.user_id, r.status into v_user, v_status from public.reviews r where r.id = p_id for update;
  if v_status is null then
    raise exception 'finish_review: no review %', p_id using errcode = 'P0002';
  end if;
  if v_status <> 'reviewing' then
    raise exception 'finish_review: % is %, not reviewing', p_id, v_status using errcode = '22023';
  end if;
  v_reasons := private.review_reasons(p_reasons);
  if v_verdict = 'refused' and jsonb_array_length(v_reasons) = 0 then
    raise exception 'finish_review: a refusal needs at least one reason' using errcode = '22023';
  end if;
  if v_verdict <> 'refused' and jsonb_array_length(v_reasons) > 0 then
    raise exception 'finish_review: only a refusal has reasons' using errcode = '22023';
  end if;
  if v_verdict = 'published' then
    v_issue := private.review_game_issue(p_game);
    if v_issue is not null then
      raise exception 'finish_review: game: %', v_issue using errcode = '22023';
    end if;
    v_title := btrim(p_game ->> 'title');
  elsif p_game is not null and jsonb_typeof(p_game) <> 'null' then
    if jsonb_typeof(p_game) <> 'object' or (p_game ? 'title' and jsonb_typeof(p_game -> 'title') not in ('string', 'null')) then
      raise exception 'finish_review: game: an object with the title the job read' using errcode = '22023';
    end if;
    v_title := nullif(btrim(left(btrim(regexp_replace(coalesce(p_game ->> 'title', ''), '[[:cntrl:]]+', ' ', 'g')), 60)), '');
  end if;

  if v_verdict = 'published' then
    -- The publisher as of now (claim_review said it at the claim; minutes may have passed).
    select p.kind, p.age_band, p.deleted_at, p.creator_status, p.handle into v_kind, v_band, v_deleted, v_creator_status, v_handle
    from public.profiles p where p.id = v_user;
    if v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen') or v_creator_status is distinct from 'visible' then
      v_verdict := 'refused';
      v_reasons := '[{"reason":"account"}]'::jsonb;
    else
      v_game := 'u-' || left(replace(p_id::text, '-', ''), 12);   -- @sap/shared studioGameId
      v_creator := coalesce(v_handle, private.creator_name(v_user, false));
      insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at)
      values (
        v_game, 'submitted', 'html5', v_title, v_creator, v_handle, false, p_game ->> 'category',
        array(select jsonb_array_elements_text(p_game -> 'moods')), p_game ->> 'length', null, '/u/' || v_game || '/', null,
        coalesce((p_game ->> 'handleMode')::boolean, false), 'published', v_user, v_at, v_at, v_at
      );
    end if;
  end if;

  update public.reviews r
  set status = v_verdict, reasons = v_reasons, game = v_game, title = coalesce(v_title, r.title), finished_at = v_at
  where r.id = p_id and r.status = 'reviewing';
  return (
    select jsonb_build_object('id', r.id, 'status', r.status, 'game', r.game, 'title', r.title, 'reasons', r.reasons)
    from public.reviews r where r.id = p_id
  );
end;
$$;

comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s), refused with calm reasons, or error; refused without the job''s secret.';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: v2.0 step 23's (20261127030000_records.sql), plus the caller's reviews.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_handle text;
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_followers integer := 0;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_submissions integer;
  v_reviews integer;
  v_bests integer;
  v_comments integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  if v_handle is not null then
    -- The handle is freed: nobody may follow whoever takes it next by accident.
    delete from public.follows where creator = v_handle;
    get diagnostics v_followers = row_count;
  end if;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  -- v2.0 step 23: the caller's records (each game's record is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  -- v1.2 step 1: the caller's publish attempts (the app first deletes its games' posters and clips).
  delete from private.game_publishes where user_id = v_user;
  get diagnostics v_publishes = row_count;
  -- v2.0 step 16: the caller's reports on other players' bricks keep no reporter (the reports stay for the review).
  update public.brick_reports set reporter = null where reporter = v_user;
  -- v2.0 step 15: the caller's bricks on the shelf (their reports go with them) and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  -- The merge, step 7: the caller's reviews (the app first deletes the zips through DELETE /api/reviews; its published
  -- studio games went with its games above).
  delete from public.reviews where user_id = v_user;
  get diagnostics v_reviews = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reviews', v_reviews, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
