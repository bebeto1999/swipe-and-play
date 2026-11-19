-- Step 41 (u70s587): creator and developer submissions. See docs/submissions.md (the whole loop),
-- docs/supabase.md "Submissions" and docs/safety.md "Creator and developer submissions".
--
-- A developer (a signed-in account of 16 and over, never an anonymous session) uploads a zipped HTML5
-- build on the Submit a game page. The web origin's function (POST /api/submissions, apps/api) verifies
-- the caller, checks the zip (a zip at all, at most 15 MB, the checker's limits, an index.html), opens a
-- submission here (the daily limit is enforced HERE, before the zip is stored), stores the zip in the
-- media bucket at submissions/<user>/<sha256>.zip and closes the submission into review. Both calls carry
-- the CALLER'S token (auth.uid() is the developer) and the web functions' service secret (step 37's
-- PHOTO_CHECK_SECRET, of which Supabase keeps only the SHA-256), so a client alone can record nothing.
-- The owner reviews on the PC: npm run submissions:list / pull / report / reject / publish call two
-- functions gated by the OWNER's review secret (root .env.local SAP_REVIEW_SECRET; here only its hash).
-- A sender reads its own list through public.my_submissions(): its uploaded builds AND its creator games
-- from the editor (step 35's submit_game), one place.
--
--   1. private.review_secrets, private.review_secret_ok(secret): the owner's review secret, as a hash.
--   2. public.submissions: one row per uploaded build (uploading, review, checked, published, rejected);
--      no client grant (the functions below are the only way in or out).
--   3. private.moderation_setting + build_submits_per_day (3); the other knobs unchanged.
--   4. private.submission_issue(build): the first thing wrong with a submission's fields, or null.
--   5. public.open_submission(secret, build), public.close_submission(secret, id, stored): the function's
--      two calls (adults with an account only; the 4th upload of a day refused with 23514
--      build_submissions_daily_limit; the same zip again is the same submission).
--   6. public.my_submissions(): the caller's builds and creator games with where each stands.
--   7. public.review_submissions(secret, id), public.review_submission(secret, id, action, report, text):
--      the owner's list, and the only way a status moves on (report -> checked, reject, publish).
--   8. public.delete_my_data(): also deletes the caller's submissions (the zips go through
--      DELETE /api/submissions, which the app calls first).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The owner's review secret, as a hash (the secret itself is in the owner's root .env.local only).
-- ---------------------------------------------------------------------------------------------
create table if not exists private.review_secrets (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  note text
);

comment on table private.review_secrets is 'Step 41: the SHA-256 (hex) of each secret the owner''s review CLI (npm run submissions:*) may use. Two rows only while rotating. Server only.';

alter table private.review_secrets enable row level security;
revoke all on table private.review_secrets from public, anon, authenticated;

create or replace function private.review_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null and char_length(p_secret) >= 32
    and exists (
      select 1 from private.review_secrets s
      where s.hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')), 'hex')
    )
$$;

revoke all on function private.review_secret_ok(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The uploaded builds.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.submissions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes between 22 and 15728640),
  files integer not null check (files between 1 and 10000),
  entry text not null check (entry ~ '^([^/]+/)?index\.html$' and entry !~ '(^|/)\.\.(/|$)' and char_length(entry) <= 200),
  title text not null check (char_length(title) between 1 and 60),
  moods text[] not null check (cardinality(moods) between 1 and 3 and moods <@ array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly']::text[]),
  length text not null check (length = 'short' or length = 'medium'),
  category text not null check (category = 'timing' or category = 'runner' or category = 'physics'),
  note text check (note is null or char_length(note) between 1 and 500),
  creator text not null check (char_length(creator) between 1 and 40),
  rights_confirmed boolean not null check (rights_confirmed),
  rules_confirmed boolean not null check (rules_confirmed),
  status text not null default 'uploading' check (status in ('uploading', 'review', 'checked', 'published', 'rejected')),
  verdict text check (verdict is null or verdict in ('pass', 'warn', 'fail')),
  report jsonb check (report is null or (jsonb_typeof(report) = 'object' and octet_length(report::text) <= 262144)),
  reason text check (reason is null or char_length(reason) between 1 and 200),
  game text check (game is null or game ~ '^[a-z][a-z0-9-]{0,39}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  checked_at timestamptz,
  decided_at timestamptz,
  constraint submissions_key check (key = 'submissions/' || user_id::text || '/' || sha256 || '.zip'),
  constraint submissions_one_per_build unique (user_id, sha256),
  constraint submissions_checked_has_report check (status not in ('checked', 'published') or (report is not null and verdict is not null)),
  constraint submissions_rejected_has_reason check ((status = 'rejected') = (reason is not null)),
  constraint submissions_published_has_game check ((status = 'published') = (game is not null)),
  constraint submissions_published_passed check (status <> 'published' or verdict in ('pass', 'warn'))
);

comment on table public.submissions is 'Step 41: one row per uploaded HTML5 build (the zip is in the media bucket at key). Written by open_submission/close_submission (the upload function) and review_submission (the owner) only; read through my_submissions and review_submissions.';

create index if not exists submissions_user_at_idx on public.submissions (user_id, created_at desc);
create index if not exists submissions_status_idx on public.submissions (status, created_at desc);

alter table public.submissions enable row level security;
revoke all on table public.submissions from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The knobs: steps 33, 35 and 37's, unchanged, and the daily build limit.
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
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37 and 41): the pull threshold, the threshold for proven games, the daily report, submission, picture-check and build-upload limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The first thing wrong with a submission's fields (the page and the function check the same in
--    @sap/shared submissionFieldIssues and inspectZip), or null.
-- ---------------------------------------------------------------------------------------------
create or replace function private.submission_issue(p_build jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['sha256', 'bytes', 'files', 'entry', 'title', 'moods', 'length', 'category', 'note', 'rights', 'rules'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_key text;
  v_value jsonb;
begin
  if p_build is null or jsonb_typeof(p_build) <> 'object' then
    return 'the submission is not a JSON object';
  end if;
  for v_key in select jsonb_object_keys(p_build) loop
    if not (v_key = any (v_allowed)) then
      return format('%s: not a field of a submission', v_key);
    end if;
  end loop;
  if coalesce(p_build ->> 'sha256', '') !~ '^[0-9a-f]{64}$' then
    return 'sha256: 64 lower-case hex digits';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'bytes'), '') <> 'number' or (p_build ->> 'bytes')::numeric <> trunc((p_build ->> 'bytes')::numeric) or (p_build ->> 'bytes')::numeric not between 22 and 15728640 then
    return 'bytes: a zip of at most 15 MB';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'files'), '') <> 'number' or (p_build ->> 'files')::numeric <> trunc((p_build ->> 'files')::numeric) or (p_build ->> 'files')::numeric not between 1 and 10000 then
    return 'files: 1 to 10,000';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'entry'), '') <> 'string' or (p_build ->> 'entry') !~ '^([^/]+/)?index\.html$' or (p_build ->> 'entry') ~ '(^|/)\.\.(/|$)' or char_length(p_build ->> 'entry') > 200 then
    return 'entry: index.html at the top or in one folder';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'title'), '') <> 'string' or char_length(btrim(p_build ->> 'title')) not between 1 and 60 then
    return 'title: 1 to 60 characters';
  end if;
  if coalesce(jsonb_typeof(p_build -> 'moods'), '') <> 'array' or jsonb_array_length(p_build -> 'moods') not between 1 and 3 then
    return 'moods: 1 to 3 moods';
  end if;
  for v_value in select jsonb_array_elements(p_build -> 'moods') loop
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or not ((v_value #>> '{}') = any (v_moods)) then
      return 'moods: a mood of the vocabulary';
    end if;
  end loop;
  if (select count(distinct m) from jsonb_array_elements_text(p_build -> 'moods') m) <> jsonb_array_length(p_build -> 'moods') then
    return 'moods: a mood is listed twice';
  end if;
  if coalesce(p_build ->> 'length', '') not in ('short', 'medium') then
    return 'length: short or medium';
  end if;
  if coalesce(p_build ->> 'category', '') not in ('timing', 'runner', 'physics') then
    return 'category: timing, runner or physics';
  end if;
  if p_build ? 'note' and jsonb_typeof(p_build -> 'note') <> 'null' and (jsonb_typeof(p_build -> 'note') <> 'string' or char_length(btrim(p_build ->> 'note')) > 500) then
    return 'note: at most 500 characters';
  end if;
  if coalesce(p_build -> 'rights', 'false'::jsonb) <> 'true'::jsonb then
    return 'rights: the sender owns the rights';
  end if;
  if coalesce(p_build -> 'rules', 'false'::jsonb) <> 'true'::jsonb then
    return 'rules: the game follows the rules';
  end if;
  return null;
end;
$$;

comment on function private.submission_issue(jsonb) is 'Step 41: the first thing wrong with an uploaded build''s fields (its hash, size, files, entry page, title, moods, length, category, note, the two ticks), or null.';

revoke all on function private.submission_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The upload function's two calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a submission before the zip is stored: only a signed-in account (not anonymous) whose profile says
-- adult, not deleted; the fields checked; the same zip again answers its submission (reused, nothing
-- counted); else at most build_submits_per_day a day, then a row 'uploading'.
create or replace function public.open_submission(p_secret text, p_build jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('build_submits_per_day')::integer;
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_issue text;
  v_sha text;
  v_id bigint;
  v_key text;
  v_status text;
  v_count integer;
begin
  if v_user is null then
    raise exception 'open_submission needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_submission: only the upload function opens a submission' using errcode = '42501';
  end if;
  select p.kind, p.age_band, p.deleted_at into v_kind, v_band, v_deleted from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_band is distinct from 'adult' or v_deleted is not null then
    raise exception 'open_submission: uploading games is for signed-in players of 16 and over' using errcode = '42501';
  end if;
  v_issue := private.submission_issue(p_build);
  if v_issue is not null then
    raise exception 'open_submission: %', v_issue using errcode = '22023';
  end if;
  v_sha := p_build ->> 'sha256';
  -- One upload at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_submission:' || v_user::text, 0));
  select s.id, s.key, s.status into v_id, v_key, v_status from public.submissions s where s.user_id = v_user and s.sha256 = v_sha;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'key', v_key, 'status', v_status, 'reused', true);
  end if;
  select count(*) into v_count from public.submissions s where s.user_id = v_user and s.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'upload limit: at most % builds a day per player', v_limit
      using errcode = 'check_violation', constraint = 'build_submissions_daily_limit',
        hint = 'Nothing was stored; the build can be uploaded again tomorrow.';
  end if;
  insert into public.submissions (user_id, key, sha256, bytes, files, entry, title, moods, length, category, note, creator, rights_confirmed, rules_confirmed)
  values (
    v_user, 'submissions/' || v_user::text || '/' || v_sha || '.zip', v_sha, (p_build ->> 'bytes')::integer, (p_build ->> 'files')::integer, p_build ->> 'entry',
    btrim(p_build ->> 'title'), array(select jsonb_array_elements_text(p_build -> 'moods')), p_build ->> 'length', p_build ->> 'category',
    nullif(btrim(coalesce(p_build ->> 'note', '')), ''), private.creator_name(v_user, false), true, true
  )
  returning id, key into v_id, v_key;
  return jsonb_build_object('id', v_id, 'key', v_key, 'status', 'uploading', 'reused', false);
end;
$$;

comment on function public.open_submission(text, jsonb) is 'Step 41: the upload function opens a submission for the calling account (16 and over, not anonymous) before it stores the zip; refused without the service''s secret; at most build_submits_per_day a day; the same zip again answers its submission.';

revoke all on function public.open_submission(text, jsonb) from public, anon;
grant execute on function public.open_submission(text, jsonb) to authenticated;

-- Closes the caller's open submission: stored -> review; not stored (the bucket failed) -> gone.
create or replace function public.close_submission(p_secret text, p_id bigint, p_stored boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id bigint;
  v_status text;
begin
  if v_user is null then
    raise exception 'close_submission needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_submission: only the upload function closes a submission' using errcode = '42501';
  end if;
  if coalesce(p_stored, false) then
    update public.submissions s set status = 'review', updated_at = pg_catalog.now()
    where s.id = p_id and s.user_id = v_user and s.status = 'uploading'
    returning s.id into v_id;
    if v_id is not null then
      return jsonb_build_object('id', v_id, 'status', 'review');
    end if;
    select s.status into v_status from public.submissions s where s.id = p_id and s.user_id = v_user;
    if v_status is null then
      raise exception 'close_submission: no submission % of this player', p_id using errcode = 'P0002';
    end if;
    return jsonb_build_object('id', p_id, 'status', v_status);
  end if;
  delete from public.submissions s where s.id = p_id and s.user_id = v_user and s.status = 'uploading';
  return jsonb_build_object('id', p_id, 'status', 'gone');
end;
$$;

comment on function public.close_submission(text, bigint, boolean) is 'Step 41: the upload function closes the calling player''s open submission once the zip is stored (review), or drops it when the store failed.';

revoke all on function public.close_submission(text, bigint, boolean) from public, anon;
grant execute on function public.close_submission(text, bigint, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The sender's list: its uploaded builds and its creator games, where each stands. A removed creator
--    game reads 'rejected' with the review's reason; nothing of anyone else's.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_submissions()
returns table (kind text, id text, title text, status text, reason text, verdict text, game text, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select 'build'::text, s.id::text, s.title, s.status, s.reason, s.verdict, s.game, s.created_at, s.updated_at
  from public.submissions s
  where s.user_id = (select auth.uid()) and s.status <> 'uploading'
  union all
  select 'game'::text, g.id, g.title, case g.status when 'hidden' then 'rejected' else g.status end,
    case when g.status = 'hidden' then left(coalesce((
      select l.reason from private.moderation_log l where l.game = g.id and l.action = 'remove' order by l.at desc, l.id desc limit 1
    ), 'Removed by the review.'), 200) end,
    null::text, g.id, g.created_at, g.updated_at
  from public.games g
  where g.submitted_by = (select auth.uid())
  order by 9 desc
$$;

comment on function public.my_submissions() is 'Step 41: the caller''s submissions in one list: uploaded builds (review, checked, published, rejected with a reason) and creator games from the editor (review, published, rejected).';

revoke all on function public.my_submissions() from public, anon;
grant execute on function public.my_submissions() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The owner's review (npm run submissions:*, with the review secret; or the SQL editor).
-- ---------------------------------------------------------------------------------------------
create or replace function public.review_submissions(p_secret text, p_id bigint default null)
returns table (id bigint, user_id uuid, creator text, title text, moods text[], length text, category text, note text, key text, sha256 text, bytes integer, files integer, entry text, status text, verdict text, reason text, game text, created_at timestamptz, updated_at timestamptz, checked_at timestamptz, decided_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.review_secret_ok(p_secret) then
    raise exception 'review_submissions: the owner''s review secret is wrong' using errcode = '42501';
  end if;
  return query
    select s.id, s.user_id, s.creator, s.title, s.moods, s.length, s.category, s.note, s.key, s.sha256, s.bytes, s.files, s.entry, s.status, s.verdict, s.reason, s.game, s.created_at, s.updated_at, s.checked_at, s.decided_at
    from public.submissions s
    where (p_id is null or s.id = p_id) and s.status <> 'uploading'
    order by s.created_at desc, s.id desc;
end;
$$;

comment on function public.review_submissions(text, bigint) is 'Step 41: the owner''s list of uploaded builds (all, or one), newest first; refused without the owner''s review secret.';

revoke all on function public.review_submissions(text, bigint) from public;
grant execute on function public.review_submissions(text, bigint) to anon, authenticated;

-- The only way a status moves on: report (the checker's JSON report: review or checked -> checked),
-- reject (with a reason: review or checked -> rejected), publish (a checked build that passed, with its
-- catalog id: checked -> published).
create or replace function public.review_submission(p_secret text, p_id bigint, p_action text, p_report jsonb default null, p_text text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_verdict text;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if not private.review_secret_ok(p_secret) then
    raise exception 'review_submission: the owner''s review secret is wrong' using errcode = '42501';
  end if;
  select s.status, s.verdict into v_status, v_verdict from public.submissions s where s.id = p_id and s.status <> 'uploading' for update;
  if v_status is null then
    raise exception 'review_submission: no submission %', p_id using errcode = 'P0002';
  end if;
  if p_action = 'report' then
    if v_status not in ('review', 'checked') then
      raise exception 'review_submission: % is already %', p_id, v_status using errcode = '22023';
    end if;
    if p_report is null or jsonb_typeof(p_report) <> 'object' or p_report ->> 'tool' is distinct from 'sap-check'
      or coalesce(p_report ->> 'verdict', '') not in ('pass', 'warn', 'fail') or coalesce(jsonb_typeof(p_report -> 'checks'), '') <> 'array'
      or octet_length(p_report::text) > 262144 then
      raise exception 'review_submission: the report is not a sap-check report of at most 256 KB' using errcode = '22023';
    end if;
    v_verdict := p_report ->> 'verdict';
    update public.submissions s set status = 'checked', report = p_report, verdict = v_verdict, checked_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where s.id = p_id;
    v_status := 'checked';
  elsif p_action = 'reject' then
    if v_status not in ('review', 'checked') then
      raise exception 'review_submission: % is already %', p_id, v_status using errcode = '22023';
    end if;
    if v_text is null or char_length(v_text) > 200 then
      raise exception 'review_submission: a rejection needs a reason of 1 to 200 characters' using errcode = '22023';
    end if;
    update public.submissions s set status = 'rejected', reason = v_text, decided_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where s.id = p_id;
    v_status := 'rejected';
  elsif p_action = 'publish' then
    if v_status <> 'checked' or v_verdict not in ('pass', 'warn') then
      raise exception 'review_submission: only a checked build that passed is published (% is %, %)', p_id, v_status, coalesce(v_verdict, 'unchecked') using errcode = '22023';
    end if;
    if v_text is null or v_text !~ '^[a-z][a-z0-9-]{0,39}$' then
      raise exception 'review_submission: publish needs the catalog id the build went out under' using errcode = '22023';
    end if;
    update public.submissions s set status = 'published', game = v_text, decided_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where s.id = p_id;
    v_status := 'published';
  else
    raise exception 'review_submission: unknown action % (report, reject, publish)', p_action using errcode = '22023';
  end if;
  return (
    select jsonb_build_object('id', s.id, 'status', s.status, 'verdict', s.verdict, 'reason', s.reason, 'game', s.game)
    from public.submissions s where s.id = p_id
  );
end;
$$;

comment on function public.review_submission(text, bigint, text, jsonb, text) is 'Step 41: the owner records the checker''s report (checked), rejects with a reason, or marks a checked build that passed published under its catalog id; refused without the owner''s review secret.';

revoke all on function public.review_submission(text, bigint, text, jsonb, text) from public;
grant execute on function public.review_submission(text, bigint, text, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: step 37's, plus the caller's submissions.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_submissions integer;
  v_reports integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
