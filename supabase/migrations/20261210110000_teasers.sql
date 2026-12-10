-- TEASERS: a creator's short video about one of their OWN published games, the server side (Part 2 of
-- docs/home-b-and-teasers.md, the owner's design of 2026-12-10; the contract is @sap/shared packages/shared/src/teasers.ts,
-- behind its own door '@sap/shared/teasers'). Up to 15 s of the creator's play of that game, for 16 and over with a yes
-- their face in a bubble and their voice, one of the 6 tracks of the preview library or none, and one sticker from a fixed
-- set (New game, Beat my score, Update, Coming soon; data the viewer draws, never burned in). It shows for 24 hours in
-- Home's circles row, counted from when it PASSED the checks, and opens the game. Under 16: the game and the music only,
-- the drawn avatar, no counts. The upload goes through the web functions (POST /api/teasers, apps/api/src/teasers.ts), the
-- video is made and screened by the review job on the owner's server (tools/review/src/teaser.ts), exactly as moments are
-- (20261210090000_moments.sql is the pattern, part by part). What this file adds:
--
--   1. public.teasers: one row per teaser (the creator, the game, the sticker, the music, whether it has a face, where it
--      stands, why it was not used, the made video and poster once live, live_at and ends_at = live_at + 24 hours, the
--      daily sweep's swept_at, the owner's removal). private.teaser_jobs: the upload and the job's work on it (the sealed
--      pieces, the seal key, the bubble's corner, the mirror, the time of consent, the retry rule's numbers). One row per
--      teaser, gone with it. private.teaser_opens: every teaser opened, for the daily limit (a teaser the creator deletes
--      still counts that day). RLS on everywhere, no client grant: the functions below are the only way in or out.
--   2. Who may post (private.teaser_can_post): a signed-in ACCOUNT (not a guest's session), 13 and over, with a handle,
--      not held, with at least one published game of its own that is visible (not held, not pulled by reports); and only
--      for one of those games. The read rule (private.teaser_visible), in one place: live, not removed, not swept, inside
--      its 24 hours, the game published, not held and still the creator's, the creator not deleted, not held and with a
--      handle, a face only while the creator is 16 and over.
--   3. The upload function's three calls (the caller's token and the web functions' service secret, as open_moment):
--      public.open_teaser(secret, upload) (the account read HERE; the shape and caps @sap/shared TEASER_MEDIA_RULES; the
--      sticker and the music from the fixed lists; a face only 16 and over, with consent and a corner; one of the caller's
--      own published games; at most 3 a day, @sap/shared TEASERS_PER_DAY, the 4th refused with 23514 teasers_daily_limit
--      before anything is stored), public.close_teaser(secret, id, stored), public.delete_teaser(secret, id) (the
--      creator's own, any time; answers the made keys for the function to delete).
--   4. The review job's calls (the JOB's secret, as claim_moment): public.claim_teaser(secret) and
--      public.finish_teaser(secret, id, verdict, reason, media) with part 5b's retry rule (10 minutes, 1 hour, then 00:05
--      UTC) inside 48 hours of the POSTING (@sap/shared TEASER_CHECK_HOURS): one not checked by then is dropped (error,
--      reason time; the claim hands it over with ending 'time' so the job clears its pieces). Live writes the made keys
--      (teasers/<user>/<id>.<8 hex>.mp4 and .webp) once the creator and the game are still fine, live_at now and ends_at a
--      day later; every end forgets the seal key. The daily sweep: public.expired_teasers(secret, limit) lists the teasers
--      that ended more than a day ago and still have files, public.swept_teasers(secret, ids) forgets their keys once the
--      job deleted the files.
--   5. The reads: public.home_teasers() for the circles row (every caller, anon included): the caller's own live teasers
--      (mine), then the creators with a live teaser: the ones the caller follows first (newest teaser first), then the
--      Rising creators (public.rising_creators()'s order) with one, at most 30; each with private.home_person (the teen
--      rule: a teen's drawn avatar, never a photo or a name), followed, rising, and the teasers oldest first; never one
--      the caller reported. public.my_teaser_status() for the maker and Activity: may the caller post, on which games,
--      today's count and the limit, the teasers of the last 14 days with where they stand (ended after the 24 hours).
--   6. Reports on a teaser: public.reports.teaser (exactly one of game, creator, moment, teaser; the device's target
--      "teaser:<id>"); the first report pulls a live teaser into review at once (private.pull_reported_game, the moments'
--      version with every branch kept, + the teaser's); the owner's private.remove_teaser, private.restore_teaser and
--      private.teaser_review_queue.
--   7. public.delete_my_data (20261210090000_moments.sql's, every line kept): + the caller's teasers (their jobs and
--      reports go with them) and its daily opens. The app first deletes the made files (DELETE /api/photos: teasers/<user>/)
--      and the sealed pieces (DELETE /api/reviews: reviews/<user>/).
--
-- Why sealed (part 5b's reason): the media bucket's public address serves ANY key it holds, reviews/ included; a face and a
-- voice not checked yet must never be readable there. The upload function seals each piece (AES-256-GCM) with a key made for
-- that one upload, stores only the ciphertext under reviews/<user>/teasers/<id>/<name>.sealed, and gives the key to
-- private.teaser_jobs alone.
--
-- NOT APPLIED: it goes up with the owner's go. The migrations through 20261210090000_moments.sql are live (2026-12-10).
-- Trial order on the project, each with its test as ONE query (each ends in a PASS error and rolls back): Part 1's
-- 20261210100000_home_shelves.sql with its test when it goes first, then this one with supabase/tests/teasers.sql; apply
-- each alone after its PASS. The app and the job cope either way: before it, the upload answers 503 (open_teaser is
-- missing), the circles row shows no teaser and the job's teaser turn finds nothing to do.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The teasers, their jobs, the daily opens; reports on a teaser.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.teasers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null references public.games (id) on delete cascade,
  -- @sap/shared TEASER_STICKERS (none allowed) and the preview library's tracks (PREVIEW_MUSIC ids; none allowed).
  sticker text check (sticker is null or sticker in ('new-game', 'beat-my-score', 'update', 'coming-soon')),
  music text check (music is null or music in ('upbeat', 'chill', 'epic', 'funky', 'retro', 'calm')),
  -- The made video and its poster (null until live, and again once the daily sweep deleted them): teasers/<user_id>/<id>.<8 hex>.
  video text,
  poster text,
  has_face boolean not null default false,
  -- uploading, queued, making, waiting, live, refused, error as the job moves it; review: pulled by a report.
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'making', 'waiting', 'live', 'refused', 'error', 'review')),
  reason text check (reason is null or reason in ('media', 'picture', 'words', 'age', 'game', 'check', 'time')),
  duration_ms integer check (duration_ms is null or duration_ms between 1 and 15000),
  video_bytes integer check (video_bytes is null or video_bytes between 1 and 2097152),
  poster_bytes integer check (poster_bytes is null or poster_bytes between 1 and 153600),
  created_at timestamptz not null default now(),
  -- When it passed the checks, and when it leaves the circles (24 hours later: @sap/shared TEASER_LIVE_HOURS).
  live_at timestamptz,
  ends_at timestamptz,
  -- When the daily sweep deleted its files (a day after ends_at).
  swept_at timestamptz,
  -- The owner's removal (private.remove_teaser): the row stays for the record, shown nowhere.
  removed_at timestamptz,
  removed_why text check (removed_why is null or char_length(removed_why) between 1 and 500),
  constraint teasers_live_has_media check (status not in ('live', 'review') or (live_at is not null and ends_at is not null and (swept_at is not null or (video is not null and poster is not null)))),
  constraint teasers_ends_a_day_after check (ends_at is null or ends_at = live_at + interval '24 hours'),
  constraint teasers_refused_has_reason check (status <> 'refused' or reason is not null),
  constraint teasers_video_shape check (video is null or video ~ ('^teasers/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.mp4$')),
  constraint teasers_poster_shape check (poster is null or poster ~ ('^teasers/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.webp$'))
);

comment on table public.teasers is 'Part 2, teasers (2026-12-10): one row per teaser a creator posted about one of their own published games (POST /api/teasers). Written by open_teaser/close_teaser/delete_teaser (the upload function), claim_teaser/finish_teaser/swept_teasers (the review job) and the owner''s tools only; no client reads it: home_teasers and my_teaser_status answer it, live, visible ones inside their 24 hours only. review: pulled by a report; removed_at: the owner removed it.';

create index if not exists teasers_user_at_idx on public.teasers (user_id, created_at desc);
create index if not exists teasers_live_idx on public.teasers (ends_at) where status = 'live' and removed_at is null and swept_at is null;
create index if not exists teasers_game_idx on public.teasers (game);
create index if not exists teasers_review_idx on public.teasers (created_at) where status = 'review';
create index if not exists teasers_sweep_idx on public.teasers (ends_at) where swept_at is null and ends_at is not null;

alter table public.teasers enable row level security;
revoke all on table public.teasers from public, anon, authenticated;

create table if not exists private.teaser_jobs (
  id uuid primary key references public.teasers (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Kept in step with the teaser's status (which adds review).
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'making', 'waiting', 'live', 'refused', 'error')),
  -- The pieces stored sealed: the clip always, the face with it (@sap/shared TEASER_PIECE_NAMES).
  pieces jsonb not null check (jsonb_typeof(pieces) = 'array' and jsonb_array_length(pieces) between 1 and 2),
  upload_bytes integer not null check (upload_bytes between 1 and 12648448),
  -- The one-upload key the pieces are sealed with (AES-256-GCM, hex); forgotten when the job ends.
  seal text check (seal is null or seal ~ '^[0-9a-f]{64}$'),
  -- The face bubble's corner (@sap/shared TEASER_CORNERS) and whether the face is flipped as the creator saw themself.
  corner text check (corner is null or corner in ('top-left', 'top-right', 'bottom-left', 'bottom-right')),
  mirror boolean not null default false,
  -- When the creator said yes to showing their face and voice (null: no face).
  consent_at timestamptz,
  claims integer not null default 0 check (claims >= 0),
  -- Tries that failed for a reason of the teaser (finish_teaser 'retry'): how many, since the 1st, and the next try.
  attempts integer not null default 0 check (attempts >= 0),
  waiting_since timestamptz,
  next_try_at timestamptz,
  -- Claims that went stale (the job stopped mid-way, 15 minutes); the 3rd hands the job back with ending 'check'.
  lost integer not null default 0 check (lost >= 0),
  -- Set by claim_teaser when the job must end without being made: 'check' (lost 3 times, or never closed) or 'time' (not
  -- checked within 48 hours of the posting). The job clears its pieces and finishes it as error with that reason.
  ending text check (ending is null or ending in ('check', 'time')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  constraint teaser_jobs_face_has_corner check (not (pieces @> '[{"name": "face"}]'::jsonb) or (corner is not null and consent_at is not null)),
  constraint teaser_jobs_sealed_while_open check (status in ('uploading', 'queued', 'making', 'waiting') or seal is null),
  constraint teaser_jobs_making_claimed check (status <> 'making' or claimed_at is not null),
  constraint teaser_jobs_waiting_has_next check (status <> 'waiting' or (next_try_at is not null and waiting_since is not null))
);

comment on table private.teaser_jobs is 'Part 2, teasers (2026-12-10): the upload and the review job''s work on each teaser, one row per teaser (gone with it). Its pieces wait sealed in the media bucket under reviews/<user>/teasers/<id>/; seal is the key, forgotten when the job ends. Server only.';
comment on column private.teaser_jobs.consent_at is 'When the creator ticked "Your face and voice will be checked and shown in your teaser for 24 hours. You can delete it any time." (null: no face).';

create index if not exists teaser_jobs_queue_idx on private.teaser_jobs (status, created_at) where status in ('uploading', 'queued', 'making');
create index if not exists teaser_jobs_waiting_idx on private.teaser_jobs (next_try_at) where status = 'waiting';
create index if not exists teaser_jobs_user_idx on private.teaser_jobs (user_id, created_at desc);

alter table private.teaser_jobs enable row level security;
revoke all on table private.teaser_jobs from public, anon, authenticated;

create table if not exists private.teaser_opens (
  teaser uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);

comment on table private.teaser_opens is 'Part 2, teasers (2026-12-10): every teaser a creator opened, for the daily limit (TEASERS_PER_DAY). An upload whose pieces were never stored leaves (close_teaser); a teaser the creator deleted stays counted that day. Gone with delete_my_data. Server only.';

create index if not exists teaser_opens_user_at_idx on private.teaser_opens (user_id, at desc);

alter table private.teaser_opens enable row level security;
revoke all on table private.teaser_opens from public, anon, authenticated;

-- Reports on a teaser (the device's report store: target "teaser:<id>", @sap/shared teaserReportTarget), as on a game, a
-- creator or a moment: exactly one target; players insert their own (the column grants re-stated with the teaser).
alter table public.reports add column if not exists teaser uuid references public.teasers (id) on delete cascade;
alter table public.reports drop constraint if exists reports_one_target;
alter table public.reports add constraint reports_one_target check (num_nonnulls(game, creator, moment, teaser) = 1);

create index if not exists reports_teaser_status_idx on public.reports (teaser, status) where teaser is not null;

revoke insert on table public.reports from authenticated;
grant insert (id, game, creator, moment, teaser, reason, note, created_at) on table public.reports to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Who may post, the read rule, the best a "Beat my score" sticker shows, one row as the circles read it.
-- ---------------------------------------------------------------------------------------------

-- A signed-in account of 13 and over with a handle, not held, with at least one published, visible game of its own.
create or replace function private.teaser_can_post(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
      select p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.handle is not null and p.creator_status = 'visible'
      from public.profiles p where p.id = p_user), false)
    and exists (select 1 from public.games g where g.submitted_by = p_user and g.status = 'published' and not g.creator_hidden)
$$;

comment on function private.teaser_can_post(uuid) is 'Part 2, teasers: whether an account may post a teaser now: kind account, not deleted, 13 and over, a handle, not held, and at least one published, visible game it submitted.';

revoke all on function private.teaser_can_post(uuid) from public, anon, authenticated;

-- The read rule, in one place: live, not removed, its files not swept, inside its 24 hours; the game published, not held
-- and still the creator's; the creator not deleted, not held and with a handle; a face only while the creator is 16 and over.
create or replace function private.teaser_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teasers t
    join public.games g on g.id = t.game
    join public.profiles p on p.id = t.user_id
    where t.id = p_id and t.status = 'live' and t.removed_at is null and t.swept_at is null
      and t.ends_at > pg_catalog.now()
      and g.status = 'published' and not g.creator_hidden and g.submitted_by = t.user_id
      and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null
      and (not t.has_face or coalesce(p.age_band, 'teen') = 'adult')
  )
$$;

revoke all on function private.teaser_visible(uuid) from public, anon, authenticated;

-- The creator's best on the game now (the "Beat my score" sticker): their all-time best (game_bests) or a weekly run above
-- it (weekly_bests); null when there is none above 0.
create or replace function private.teaser_best(p_user uuid, p_game text)
returns double precision
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(greatest(
    coalesce((select b.best from public.game_bests b where b.game = p_game and b.user_id = p_user), 0),
    coalesce((select max(w.score) from public.weekly_bests w where w.game = p_game and w.user_id = p_user), 0)), 0)
$$;

revoke all on function private.teaser_best(uuid, text) from public, anon, authenticated;

-- One visible teaser as the circles read it (@sap/shared TeaserRow), for one viewer (null: no session); null when not
-- visible. The best only with the "Beat my score" sticker.
create or replace function private.teaser_row(p_id uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'id', t.id, 'game', t.game, 'title', g.title, 'sticker', t.sticker,
      'best', case when t.sticker = 'beat-my-score' then private.teaser_best(t.user_id, t.game) end,
      'video', t.video, 'poster', t.poster, 'face', t.has_face,
      'at', t.live_at, 'until', t.ends_at,
      'mine', p_viewer is not null and t.user_id = p_viewer)
  from public.teasers t
  join public.games g on g.id = t.game
  where t.id = p_id and private.teaser_visible(t.id)
$$;

comment on function private.teaser_row(uuid, uuid) is 'Part 2, teasers: one visible teaser as the circles read it: id, game, title, sticker, best (with beat-my-score only: private.teaser_best), video, poster, face, at (live), until (24 hours later), mine (the viewer''s). Null when not visible.';

revoke all on function private.teaser_row(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The upload function's three calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a teaser before its pieces are stored. p_upload: {game, sticker, music, corner, mirror, consent, pieces: [{name,
-- type, bytes}], bytes, seal}. Refused, in this order: no session or no secret (42501); not a signed-in account of 13 and
-- over with a handle, not held (42501); a broken upload (22023); a face under 16 (42501, "age"), without consent (42501,
-- "consent") or without a corner (22023); not one of the caller's own published, visible games (P0002); the 4th of a day
-- (23514 teasers_daily_limit). Nothing is stored when refused.
create or replace function public.open_teaser(p_secret text, p_upload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit constant integer := 3;                        -- @sap/shared TEASERS_PER_DAY
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_handle text;
  v_held text;
  v_game text;
  v_sticker text;
  v_music text;
  v_corner text;
  v_mirror boolean;
  v_consent boolean;
  v_piece jsonb;
  v_name text;
  v_type text;
  v_bytes numeric;
  v_names text[] := '{}';
  v_face boolean := false;
  v_total numeric;
  v_count integer;
  v_id uuid;
  v_pieces jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'open_teaser needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_teaser: only the upload function opens a teaser' using errcode = '42501';
  end if;
  -- The account, from the profile (never the app's word).
  select p.kind, p.age_band, p.deleted_at, p.handle, p.creator_status into v_kind, v_band, v_deleted, v_handle, v_held
  from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen')
    or v_handle is null or v_held is distinct from 'visible' then
    raise exception 'open_teaser: teasers are for signed-in creators of 13 and over with a handle' using errcode = '42501';
  end if;

  -- The upload's facts (the function checked the types and the bytes; this checks them again).
  if p_upload is null or jsonb_typeof(p_upload) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_upload) k where k not in ('game', 'sticker', 'music', 'corner', 'mirror', 'consent', 'pieces', 'bytes', 'seal')) then
    raise exception 'open_teaser: the upload is {game, sticker, music, corner, mirror, consent, pieces, bytes, seal}' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'game'), '') <> 'string' or (p_upload ->> 'game') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' then
    raise exception 'open_teaser: game: a game id' using errcode = '22023';
  end if;
  v_game := p_upload ->> 'game';
  -- No free text: the sticker and the music from the fixed lists, or none.
  if coalesce(jsonb_typeof(p_upload -> 'sticker'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'sticker') = 'string' and (p_upload ->> 'sticker') not in ('new-game', 'beat-my-score', 'update', 'coming-soon')) then
    raise exception 'open_teaser: sticker: new-game, beat-my-score, update, coming-soon or null' using errcode = '22023';
  end if;
  v_sticker := p_upload ->> 'sticker';
  if coalesce(jsonb_typeof(p_upload -> 'music'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'music') = 'string' and (p_upload ->> 'music') not in ('upbeat', 'chill', 'epic', 'funky', 'retro', 'calm')) then
    raise exception 'open_teaser: music: one of the 6 tracks or null' using errcode = '22023';
  end if;
  v_music := p_upload ->> 'music';
  if coalesce(jsonb_typeof(p_upload -> 'corner'), 'null') not in ('null', 'string') then
    raise exception 'open_teaser: corner: the bubble''s corner or null' using errcode = '22023';
  end if;
  v_corner := p_upload ->> 'corner';
  if coalesce(jsonb_typeof(p_upload -> 'mirror'), '') <> 'boolean' or coalesce(jsonb_typeof(p_upload -> 'consent'), '') <> 'boolean' then
    raise exception 'open_teaser: mirror and consent: true or false' using errcode = '22023';
  end if;
  v_mirror := (p_upload -> 'mirror')::boolean;
  v_consent := (p_upload -> 'consent')::boolean;
  if coalesce(jsonb_typeof(p_upload -> 'seal'), '') <> 'string' or (p_upload ->> 'seal') !~ '^[0-9a-f]{64}$' then
    raise exception 'open_teaser: seal: 64 lower-case hex digits' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'pieces'), '') <> 'array' or jsonb_array_length(p_upload -> 'pieces') not between 1 and 2 then
    raise exception 'open_teaser: pieces: the clip, and the face with it' using errcode = '22023';
  end if;
  for v_piece in select e.value from jsonb_array_elements(p_upload -> 'pieces') as e(value) loop
    if jsonb_typeof(v_piece) <> 'object' or exists (select 1 from jsonb_object_keys(v_piece) k where k not in ('name', 'type', 'bytes'))
      or coalesce(jsonb_typeof(v_piece -> 'name'), '') <> 'string' or coalesce(jsonb_typeof(v_piece -> 'type'), '') <> 'string'
      or coalesce(jsonb_typeof(v_piece -> 'bytes'), '') <> 'number' then
      raise exception 'open_teaser: pieces: each one {name, type, bytes}' using errcode = '22023';
    end if;
    v_name := v_piece ->> 'name';
    v_type := v_piece ->> 'type';
    v_bytes := (v_piece ->> 'bytes')::numeric;
    if v_name = any (v_names) then
      raise exception 'open_teaser: pieces: % twice', v_name using errcode = '22023';
    end if;
    v_names := v_names || v_name;
    -- @sap/shared TEASER_MEDIA_RULES: the names, their types (the bytes' own, sniffed by the function) and caps.
    if not (
      (v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
      or (v_name = 'face' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
    ) or v_bytes <> trunc(v_bytes) then
      raise exception 'open_teaser: pieces: % is not a piece of a teaser', v_name using errcode = '22023';
    end if;
    if v_name = 'face' then
      v_face := true;
    end if;
    v_pieces := v_pieces || jsonb_build_array(jsonb_build_object('name', v_name, 'type', v_type, 'bytes', v_bytes::integer));
  end loop;
  if not ('clip' = any (v_names)) then
    raise exception 'open_teaser: pieces: the clip is always sent' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'bytes'), '') <> 'number' then
    raise exception 'open_teaser: bytes: the whole upload' using errcode = '22023';
  end if;
  v_total := (p_upload ->> 'bytes')::numeric;
  -- @sap/shared TEASER_UPLOAD_MAX_BYTES: both pieces and the form's own bytes.
  if v_total <> trunc(v_total) or v_total not between 1 and 12648448 then
    raise exception 'open_teaser: bytes: the whole upload, at most 12648448' using errcode = '22023';
  end if;

  -- The age rule, from the profile: a face (and its voice) only for 16 and over, with consent, in a corner.
  if v_face and v_band <> 'adult' then
    raise exception 'open_teaser: age: a face and a voice are for creators 16 and over' using errcode = '42501', hint = 'age';
  end if;
  if v_face and not v_consent then
    raise exception 'open_teaser: consent: a face and a voice need the creator''s consent' using errcode = '42501', hint = 'consent';
  end if;
  if v_face and (v_corner is null or v_corner not in ('top-left', 'top-right', 'bottom-left', 'bottom-right')) then
    raise exception 'open_teaser: corner: top-left, top-right, bottom-left or bottom-right with a face' using errcode = '22023';
  end if;
  if not v_face then
    v_corner := null;
    v_mirror := false;
  end if;

  -- The game: one of the caller's own, published and visible.
  if not exists (select 1 from public.games g where g.id = v_game and g.submitted_by = v_user and g.status = 'published' and not g.creator_hidden) then
    raise exception 'open_teaser: no published game % of this creator', v_game using errcode = 'P0002';
  end if;

  -- One upload at a time per creator: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_teaser:' || v_user::text, 0));
  select count(*) into v_count from private.teaser_opens o where o.user_id = v_user and o.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'teaser limit: at most % teasers a day per creator', v_limit
      using errcode = 'check_violation', constraint = 'teasers_daily_limit',
        hint = 'Nothing was stored; a teaser can be posted again tomorrow.';
  end if;

  v_id := gen_random_uuid();
  -- Each piece's place: @sap/shared teaserPieceKey(user, teaser, name).
  v_pieces := (
    select jsonb_agg(e.value || jsonb_build_object('key', 'reviews/' || v_user::text || '/teasers/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed') order by e.i)
    from jsonb_array_elements(v_pieces) with ordinality as e(value, i)
  );
  insert into public.teasers (id, user_id, game, sticker, music, has_face, status)
  values (v_id, v_user, v_game, v_sticker, v_music, v_face, 'uploading');
  insert into private.teaser_jobs (id, user_id, status, pieces, upload_bytes, seal, corner, mirror, consent_at)
  values (v_id, v_user, 'uploading', v_pieces, v_total::integer, p_upload ->> 'seal', v_corner, v_mirror, case when v_face then pg_catalog.now() end);
  insert into private.teaser_opens (teaser, user_id) values (v_id, v_user);
  return jsonb_build_object('id', v_id, 'status', 'uploading', 'pieces', v_pieces);
end;
$$;

comment on function public.open_teaser(text, jsonb) is 'Part 2, teasers: the upload function opens a teaser for the calling account (13 and over, a handle, not held) before its sealed pieces are stored: the shape and caps, the sticker and music from the fixed lists, a face 16 and over only with consent and a corner, one of the caller''s own published visible games, at most 3 a day; refused without the service''s secret.';

revoke all on function public.open_teaser(text, jsonb) from public, anon;
grant execute on function public.open_teaser(text, jsonb) to authenticated;

-- Closes the caller's open teaser: stored -> queued (the job makes it); not stored -> gone (it does not count that day).
create or replace function public.close_teaser(p_secret text, p_id uuid, p_stored boolean)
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
    raise exception 'close_teaser needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_teaser: only the upload function closes a teaser' using errcode = '42501';
  end if;
  if coalesce(p_stored, false) then
    update public.teasers t set status = 'queued'
    where t.id = p_id and t.user_id = v_user and t.status = 'uploading'
    returning t.id into v_id;
    if v_id is not null then
      update private.teaser_jobs j set status = 'queued' where j.id = v_id and j.status = 'uploading';
      return jsonb_build_object('id', v_id, 'status', 'queued');
    end if;
    select t.status into v_status from public.teasers t where t.id = p_id and t.user_id = v_user;
    if v_status is null then
      raise exception 'close_teaser: no teaser % of this creator', p_id using errcode = 'P0002';
    end if;
    return jsonb_build_object('id', p_id, 'status', case v_status when 'review' then 'live' else v_status end);
  end if;
  delete from public.teasers t where t.id = p_id and t.user_id = v_user and t.status = 'uploading' returning t.id into v_id;
  if v_id is not null then
    delete from private.teaser_opens o where o.teaser = v_id;
  end if;
  return jsonb_build_object('id', p_id, 'status', 'gone');
end;
$$;

comment on function public.close_teaser(text, uuid, boolean) is 'Part 2, teasers: the upload function closes the calling creator''s open teaser once its sealed pieces are stored (queued), or drops it when the store failed (gone, not counted that day).';

revoke all on function public.close_teaser(text, uuid, boolean) from public, anon;
grant execute on function public.close_teaser(text, uuid, boolean) to authenticated;

-- Deletes one of the caller's teasers, whatever it stands at (its job and seal key and the reports on it go with it).
-- Answers {id, user, video, poster}: the function deletes the made files and the sealed pieces (reviews/<user>/teasers/<id>/).
-- It still counts in the day's limit.
create or replace function public.delete_teaser(p_secret text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_video text;
  v_poster text;
begin
  if v_user is null then
    raise exception 'delete_teaser needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'delete_teaser: only the upload function deletes a teaser' using errcode = '42501';
  end if;
  delete from public.teasers t where t.id = p_id and t.user_id = v_user
  returning t.id, t.video, t.poster into v_id, v_video, v_poster;
  if v_id is null then
    raise exception 'delete_teaser: no teaser % of this creator', p_id using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', v_id, 'user', v_user, 'video', v_video, 'poster', v_poster);
end;
$$;

comment on function public.delete_teaser(text, uuid) is 'Part 2, teasers: the calling creator deletes one of their teasers, whatever it stands at; answers the made keys for the function to delete. Refused without the service''s secret.';

revoke all on function public.delete_teaser(text, uuid) from public, anon;
grant execute on function public.delete_teaser(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The review job's calls (the publishable key alone and the JOB's secret).
-- ---------------------------------------------------------------------------------------------

-- Claims the next teaser. First a job left making for more than 15 minutes goes back to the queue, the 3rd time marked
-- `ending` 'check'; one left uploading for an hour joins the queue marked to end ('check'); one queued or waiting more than
-- 48 hours after its posting is marked to end ('time': dropped, never checked in time). Then the oldest queued job, a
-- waiting one whose next try is due, or a waiting one marked to end, skipping any another run holds, becomes making. Its
-- id, creator, game, the creator's age band read NOW and whether the account may post now, whether it has a face, the
-- corner, the mirror, the music, the pieces, the seal key, the time of consent and `ending`.
create or replace function public.claim_teaser(p_secret text)
returns table (id uuid, user_id uuid, game text, band text, account_ok boolean, has_face boolean, corner text, mirror boolean, music text, pieces jsonb, seal text, consent_at timestamptz, ending text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stale constant interval := interval '15 minutes';
  v_lost constant integer := 3;
  v_window constant interval := interval '48 hours';   -- @sap/shared TEASER_CHECK_HOURS
  v_id uuid;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'claim_teaser: only the review job claims a teaser' using errcode = '42501';
  end if;
  with back as (
    update private.teaser_jobs j set status = 'queued', claimed_at = null, lost = j.lost + 1,
      ending = case when j.lost + 1 >= v_lost then 'check' else j.ending end
    where j.status = 'making' and j.claimed_at < v_at - v_stale
    returning j.id
  )
  update public.teasers t set status = 'queued' where t.id in (select back.id from back) and t.status = 'making';
  with stuck as (
    update private.teaser_jobs j set status = 'queued', ending = 'check'
    where j.status = 'uploading' and j.created_at < v_at - interval '1 hour'
    returning j.id
  )
  update public.teasers t set status = 'queued' where t.id in (select stuck.id from stuck) and t.status = 'uploading';
  update private.teaser_jobs j set ending = 'time'
  where j.status in ('queued', 'waiting') and j.ending is null and j.created_at < v_at - v_window;
  select j.id into v_id
  from private.teaser_jobs j
  where j.status = 'queued' or (j.status = 'waiting' and (j.next_try_at <= v_at or j.ending is not null))
  order by coalesce(j.next_try_at, j.created_at), j.created_at, j.id
  limit 1
  for update of j skip locked;
  if v_id is null then
    return;
  end if;
  update private.teaser_jobs j set status = 'making', claimed_at = v_at, claims = j.claims + 1 where j.id = v_id;
  update public.teasers t set status = 'making' where t.id = v_id;
  return query
    select j.id, j.user_id, t.game, p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.creator_status = 'visible' and p.handle is not null, false),
      t.has_face, j.corner, j.mirror, t.music, j.pieces, j.seal, j.consent_at, j.ending
    from private.teaser_jobs j
    join public.teasers t on t.id = j.id
    left join public.profiles p on p.id = j.user_id
    where j.id = v_id;
end;
$$;

comment on function public.claim_teaser(text) is 'Part 2, teasers: the review job claims the oldest queued teaser, or a waiting one whose next try is due (stale ones back in the queue first, the 3rd time marked to end; never closed or past 48 hours since the posting: marked to end; skip locked): the creator''s band now, whether the account may post, the face, its corner and mirror, the music, the sealed pieces and their key, ending; refused without the job''s secret.';

revoke all on function public.claim_teaser(text) from public;
grant execute on function public.claim_teaser(text) to anon, authenticated;

-- Finishes a teaser the job holds (making only). live: p_media {video, poster, videoBytes, posterBytes, durationMs}; the keys
-- are this teaser's own (teasers/<user>/<id>.<8 hex>.mp4 and .webp), the video at most 2 MB and 15 s, the poster 150 KB;
-- the creator and the game are read again: an account no longer fine, or a face whose creator is no longer 16 and over,
-- ends refused, reason age; a game no longer published, held or the creator's ends refused, reason game (the job deletes
-- the files it made). Live: live_at now, ends_at 24 hours later. refused: a reason of @sap/shared TEASER_REFUSALS. error:
-- reason check when none is given. The seal key is forgotten at every end. retry (a check failed for a reason of the
-- teaser; part 5b's rule): the job waits, its seal kept, its next try 10 minutes after the 1st such failure, 1 hour after
-- the 2nd, then at the next 00:05 UTC; a next try later than 48 hours after the POSTING is not made: it ends as error,
-- reason time (dropped). Answers {id, status, until} for live, {id, status, reason} for the other ends, {id, status:
-- 'waiting', next, attempts} for a wait.
create or replace function public.finish_teaser(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_user uuid;
  v_game text;
  v_face boolean;
  v_created timestamptz;
  v_verdict text := p_verdict;
  v_reason text := p_reason;
  v_video text;
  v_poster text;
  v_video_bytes numeric;
  v_poster_bytes numeric;
  v_ms numeric;
  v_band text;
  v_account boolean;
  v_attempts integer;
  v_since timestamptz;
  v_next timestamptz;
  v_window constant interval := interval '48 hours';   -- @sap/shared TEASER_CHECK_HOURS, from the posting
  v_live constant interval := interval '24 hours';     -- @sap/shared TEASER_LIVE_HOURS, from passing
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_teaser: only the review job finishes a teaser' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('live', 'refused', 'error', 'retry') then
    raise exception 'finish_teaser: unknown verdict % (live, refused, error, retry)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select j.status, j.user_id into v_status, v_user from private.teaser_jobs j where j.id = p_id for update;
  if v_status is null then
    raise exception 'finish_teaser: no teaser %', p_id using errcode = 'P0002';
  end if;
  if v_status <> 'making' then
    raise exception 'finish_teaser: % is %, not making', p_id, v_status using errcode = '22023';
  end if;
  select t.game, t.has_face, t.created_at into v_game, v_face, v_created from public.teasers t where t.id = p_id for update;

  -- Not an end: the job waits and is tried again, unless that try would come later than 48 hours after the posting.
  if v_verdict = 'retry' then
    select j.attempts + 1, coalesce(j.waiting_since, v_at) into v_attempts, v_since from private.teaser_jobs j where j.id = p_id;
    v_next := case
      when v_attempts = 1 then v_at + interval '10 minutes'
      when v_attempts = 2 then v_at + interval '1 hour'
      else (pg_catalog.date_trunc('day', v_at at time zone 'UTC') + interval '1 day 5 minutes') at time zone 'UTC'
    end;
    if v_next > v_created + v_window then
      update private.teaser_jobs j set status = 'error', seal = null, attempts = v_attempts, waiting_since = v_since,
        next_try_at = null, finished_at = v_at
      where j.id = p_id and j.status = 'making';
      update public.teasers t set status = 'error', reason = 'time' where t.id = p_id;
      return jsonb_build_object('id', p_id, 'status', 'error', 'reason', 'time');
    end if;
    update private.teaser_jobs j set status = 'waiting', claimed_at = null, attempts = v_attempts, waiting_since = v_since, next_try_at = v_next
    where j.id = p_id and j.status = 'making';
    update public.teasers t set status = 'waiting' where t.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'waiting', 'next', v_next, 'attempts', v_attempts);
  end if;

  if v_verdict = 'error' then
    v_reason := coalesce(v_reason, 'check');
  end if;
  if v_verdict <> 'live' and (v_reason is null or v_reason not in ('media', 'picture', 'words', 'age', 'game', 'check', 'time')) then
    raise exception 'finish_teaser: reason: one of media, picture, words, age, game, check, time' using errcode = '22023';
  end if;

  if v_verdict = 'live' then
    if p_media is null or jsonb_typeof(p_media) <> 'object' or exists (select 1 from jsonb_object_keys(p_media) k where k not in ('video', 'poster', 'videoBytes', 'posterBytes', 'durationMs'))
      or coalesce(jsonb_typeof(p_media -> 'video'), '') <> 'string' or coalesce(jsonb_typeof(p_media -> 'poster'), '') <> 'string'
      or coalesce(jsonb_typeof(p_media -> 'videoBytes'), '') <> 'number' or coalesce(jsonb_typeof(p_media -> 'posterBytes'), '') <> 'number'
      or coalesce(jsonb_typeof(p_media -> 'durationMs'), '') <> 'number' then
      raise exception 'finish_teaser: media: {video, poster, videoBytes, posterBytes, durationMs}' using errcode = '22023';
    end if;
    v_video := p_media ->> 'video';
    v_poster := p_media ->> 'poster';
    v_video_bytes := (p_media ->> 'videoBytes')::numeric;
    v_poster_bytes := (p_media ->> 'posterBytes')::numeric;
    v_ms := (p_media ->> 'durationMs')::numeric;
    -- @sap/shared teaserVideoKey and teaserPosterKey: this teaser's own files.
    if v_video !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.mp4$')
      or v_poster !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.webp$') then
      raise exception 'finish_teaser: media: the keys are teasers/%/%.<8 hex>.mp4 and .webp', v_user, p_id using errcode = '22023';
    end if;
    -- @sap/shared TEASER_OUTPUT.
    if v_video_bytes <> trunc(v_video_bytes) or v_video_bytes not between 1 and 2097152
      or v_poster_bytes <> trunc(v_poster_bytes) or v_poster_bytes not between 1 and 153600
      or v_ms <> trunc(v_ms) or v_ms not between 1 and 15000 then
      raise exception 'finish_teaser: media: a video of at most 2 MB and 15 s, a poster of at most 150 KB' using errcode = '22023';
    end if;
    -- The creator and the game, now.
    select p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null, false)
    into v_band, v_account
    from public.profiles p where p.id = v_user;
    if not coalesce(v_account, false) or v_band is null or v_band not in ('adult', 'teen') or (v_face and v_band <> 'adult') then
      v_verdict := 'refused';
      v_reason := 'age';
    elsif not exists (select 1 from public.games g where g.id = v_game and g.submitted_by = v_user and g.status = 'published' and not g.creator_hidden) then
      v_verdict := 'refused';
      v_reason := 'game';
    end if;
  end if;

  if v_verdict = 'live' then
    update private.teaser_jobs j set status = 'live', seal = null, finished_at = v_at
    where j.id = p_id and j.status = 'making';
    update public.teasers t
    set status = 'live', reason = null, video = v_video, poster = v_poster, video_bytes = v_video_bytes::integer,
      poster_bytes = v_poster_bytes::integer, duration_ms = v_ms::integer, live_at = v_at, ends_at = v_at + v_live
    where t.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'live', 'until', v_at + v_live);
  end if;
  update private.teaser_jobs j set status = v_verdict, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  update public.teasers t set status = v_verdict, reason = v_reason where t.id = p_id;
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;

comment on function public.finish_teaser(text, uuid, text, text, jsonb) is 'Part 2, teasers: the review job finishes a teaser it holds: live (this teaser''s own keys, the creator and the game read again; 24 hours from now), refused with a reason, or error, the seal key forgotten; or retry (a check of the teaser failed): waiting for its next try, its seal kept, or error time past 48 hours after the posting; refused without the job''s secret.';

revoke all on function public.finish_teaser(text, uuid, text, text, jsonb) from public;
grant execute on function public.finish_teaser(text, uuid, text, text, jsonb) to anon, authenticated;

-- The daily sweep, part 1: the teasers that ended more than a day ago (@sap/shared TEASER_SWEEP_AFTER_HOURS) and still
-- have files, oldest first, 1 to 500 at a time (100 by default). The job deletes the files, then calls swept_teasers.
create or replace function public.expired_teasers(p_secret text, p_limit integer default 100)
returns table (id uuid, user_id uuid, video text, poster text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'expired_teasers: only the review job sweeps teasers' using errcode = '42501';
  end if;
  return query
    select t.id, t.user_id, t.video, t.poster
    from public.teasers t
    where t.swept_at is null and t.ends_at < pg_catalog.now() - interval '24 hours'
      and (t.video is not null or t.poster is not null)
    order by t.ends_at, t.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

comment on function public.expired_teasers(text, integer) is 'Part 2, teasers: the daily sweep''s list: teasers that ended more than 24 hours ago and still have their files (id, user, video, poster), oldest first, 1 to 500; refused without the job''s secret.';

revoke all on function public.expired_teasers(text, integer) from public;
grant execute on function public.expired_teasers(text, integer) to anon, authenticated;

-- The daily sweep, part 2: the job deleted these teasers' files; their keys are forgotten (only teasers past the sweep's
-- day). Answers how many rows it marked.
create or replace function public.swept_teasers(p_secret text, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'swept_teasers: only the review job sweeps teasers' using errcode = '42501';
  end if;
  update public.teasers t set video = null, poster = null, swept_at = pg_catalog.now()
  where t.id = any (coalesce(p_ids, '{}'::uuid[])) and t.swept_at is null and t.ends_at < pg_catalog.now() - interval '24 hours';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

comment on function public.swept_teasers(text, uuid[]) is 'Part 2, teasers: the daily sweep marks the teasers whose files the job deleted (video and poster forgotten, swept_at now); only teasers that ended more than 24 hours ago; refused without the job''s secret.';

revoke all on function public.swept_teasers(text, uuid[]) from public;
grant execute on function public.swept_teasers(text, uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The reads: the circles row, and the caller's own.
-- ---------------------------------------------------------------------------------------------

-- The circles row (every caller, anon included): {mine, creators}. mine: the caller's own live teasers, oldest first.
-- creators: the creators with a live teaser (the read rule; never one the caller reported, unless the review dismissed
-- it), the caller's own aside: first the ones the caller follows (the newest teaser first), then the Rising creators
-- (public.rising_creators(), in its order) the caller does not follow; at most 30. Each: private.home_person (the teen
-- rule), followed, rising (in the Rising list, followed or not), and its teasers oldest first (TeaserRow).
create or replace function public.home_teasers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id
  ),
  live as (
    select t.id, t.user_id, t.live_at, p.handle
    from public.teasers t
    join public.profiles p on p.id = t.user_id
    where t.status = 'live' and t.removed_at is null and t.swept_at is null and t.ends_at > now()
      and private.teaser_visible(t.id)
      and not exists (
        select 1 from public.reports r
        where r.teaser = t.id and r.reporter = (select me.id from me) and r.status <> 'dismissed'
      )
  ),
  followed as (
    select f.creator as handle from public.follows f where f.user_id = (select me.id from me)
  ),
  rising as (
    select e.value ->> 'handle' as handle, e.place
    from jsonb_array_elements(public.rising_creators()) with ordinality as e(value, place)
  ),
  creators as (
    select l.user_id, l.handle, max(l.live_at) as latest,
      exists (select 1 from followed f where f.handle = l.handle) as followed,
      (select min(r.place) from rising r where r.handle = l.handle) as place
    from live l
    where l.user_id is distinct from (select me.id from me)
    group by l.user_id, l.handle
  ),
  shown as (
    select c.user_id, c.handle, c.latest, c.followed, c.place, case when c.followed then 1 else 2 end as tier
    from creators c
    where c.followed or c.place is not null
    order by case when c.followed then 1 else 2 end, case when c.followed then c.latest end desc nulls last, c.place, c.handle
    limit 30
  )
  select jsonb_build_object(
    'mine', coalesce((
      select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id)
      from live l where l.user_id = (select me.id from me)), '[]'::jsonb),
    'creators', coalesce((
      select jsonb_agg(jsonb_build_object(
          'person', private.home_person(s.handle),
          'followed', s.followed,
          'rising', s.place is not null,
          'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = s.user_id))
        order by s.tier, case when s.followed then s.latest end desc nulls last, s.place, s.handle)
      from shown s), '[]'::jsonb)
  )
$$;

comment on function public.home_teasers() is 'Part 2, teasers: the circles row''s read for every caller: {mine: the caller''s live teasers, creators: [{person (private.home_person), followed, rising, teasers}]}: followed creators first (newest teaser first), then Rising creators with a teaser (their order), at most 30; the read rule; never a teaser the caller reported.';

revoke all on function public.home_teasers() from public;
grant execute on function public.home_teasers() to anon, authenticated;

-- The maker's and Activity's read: may the caller post, 16 and over or not, today's teasers (the limit's count), the
-- limit, the caller's own published visible games (newest first), and its teasers of the last 14 days (not the ones still
-- uploading nor the owner removed; review reads as live, and a live one past its 24 hours as ended), newest first, at most 20.
create or replace function public.my_teaser_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'can', private.teaser_can_post(auth.uid()),
    'adult', coalesce((select p.age_band = 'adult' from public.profiles p where p.id = auth.uid()), false),
    'today', (select count(*) from private.teaser_opens o where o.user_id = auth.uid() and o.at > now() - interval '1 day'),
    'limit', 3,
    'games', case when private.teaser_can_post(auth.uid()) then coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title) order by g.published_at desc nulls last, g.id)
      from public.games g
      where g.submitted_by = auth.uid() and g.status = 'published' and not g.creator_hidden), '[]'::jsonb) else '[]'::jsonb end,
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'title', r.title, 'status', r.status, 'reason', r.reason, 'at', r.at)
        order by r.created_at desc, r.id)
      from (
        select t.id, t.game, g.title,
          case when t.status in ('live', 'review') and t.ends_at <= now() then 'ended' when t.status = 'review' then 'live' else t.status end as status,
          t.reason, coalesce(t.live_at, j.finished_at, t.created_at) as at, t.created_at
        from public.teasers t
        join public.games g on g.id = t.game
        left join private.teaser_jobs j on j.id = t.id
        where t.user_id = auth.uid() and t.status <> 'uploading' and t.removed_at is null
          and t.created_at > now() - interval '14 days'
        order by t.created_at desc, t.id
        limit 20
      ) r), '[]'::jsonb)
  )
$$;

comment on function public.my_teaser_status() is 'Part 2, teasers: {can, adult, today, limit, games, recent}: whether the caller may post a teaser, 16 and over or not, its teasers opened in 24 hours, the daily limit, its own published visible games (id, title), and its teasers of the last 14 days (id, game, title, status with ended past the 24 hours, reason, at), newest first.';

revoke all on function public.my_teaser_status() from public, anon;
grant execute on function public.my_teaser_status() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Reports on a teaser: the first one pulls it into review at once; the owner's tools.
-- ---------------------------------------------------------------------------------------------

-- After a report: a game's pull (step 33, unchanged), a creator's (v1.1 step 3, unchanged), a moment's (part 6,
-- unchanged), or a teaser's: the first report on a live teaser (the same threshold, the same dismissed-reporter rule)
-- moves it to review, shown nowhere until the owner decides. The UPDATEs always run (on no row when nothing is due).
create or replace function private.pull_reported_game()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open integer;
  v_user uuid;
begin
  if new.status <> 'open' then
    return null;
  end if;
  if new.creator is not null then
    select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
    from public.reports r
    where r.creator = new.creator and r.status = 'open'
      and not exists (
        select 1 from public.reports d
        where d.creator = r.creator and d.reporter = r.reporter and d.status = 'dismissed'
      );
    update public.profiles p
    set creator_status = 'review'
    where p.handle = new.creator and p.creator_status = 'visible'
      and v_open >= greatest(1, private.moderation_setting('pull_threshold')::integer)
    returning p.id into v_user;
    if v_user is not null then
      update public.games g set creator_hidden = true, updated_at = pg_catalog.now() where g.submitted_by = v_user;
      insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
      values ('@' || new.creator, 'pull', 'visible', 'review', v_open, new.id, 'first report');
    end if;
    return null;
  end if;
  if new.moment is not null then
    select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
    from public.reports r
    where r.moment = new.moment and r.status = 'open'
      and not exists (
        select 1 from public.reports d
        where d.moment = r.moment and d.reporter = r.reporter and d.status = 'dismissed'
      );
    update public.moments m
    set status = 'review'
    where m.id = new.moment and m.status = 'live' and m.removed_at is null
      and v_open >= greatest(1, private.moderation_setting('pull_threshold')::integer);
    if found then
      insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
      values ('moment:' || new.moment::text, 'pull', 'live', 'review', v_open, new.id, 'first report');
    end if;
    return null;
  end if;
  if new.teaser is not null then
    select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
    from public.reports r
    where r.teaser = new.teaser and r.status = 'open'
      and not exists (
        select 1 from public.reports d
        where d.teaser = r.teaser and d.reporter = r.reporter and d.status = 'dismissed'
      );
    update public.teasers t
    set status = 'review'
    where t.id = new.teaser and t.status = 'live' and t.removed_at is null
      and v_open >= greatest(1, private.moderation_setting('pull_threshold')::integer);
    if found then
      insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
      values ('teaser:' || new.teaser::text, 'pull', 'live', 'review', v_open, new.id, 'first report');
    end if;
    return null;
  end if;
  select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
  from public.reports r
  where r.game = new.game and r.status = 'open'
    and not exists (
      select 1 from public.reports d
      where d.game = r.game and d.reporter = r.reporter and d.status = 'dismissed'
    );
  update public.games g
  set status = 'review', updated_at = pg_catalog.now()
  where g.id = new.game and g.status = 'published' and v_open >= private.pull_threshold(new.game);
  if found then
    insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
    values (new.game, 'pull', 'published', 'review', v_open, new.id, 'first report');
  end if;
  return null;
end;
$$;

revoke all on function private.pull_reported_game() from public, anon, authenticated;

-- Not fine (the owner, in the SQL editor): the teaser out for good, shown nowhere, its open reports upheld, logged with the
-- reason. select private.remove_teaser('<id>', 'why');
create or replace function private.remove_teaser(p_id uuid, p_why text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
begin
  if p_why is null or btrim(p_why) = '' then
    raise exception 'remove_teaser: say why (the reason is logged)' using errcode = '22023';
  end if;
  select t.status into v_from from public.teasers t where t.id = p_id for update;
  if v_from is null then
    raise exception 'remove_teaser: no teaser %', p_id using errcode = 'P0002';
  end if;
  update public.teasers t set removed_at = pg_catalog.now(), removed_why = left(btrim(p_why), 500) where t.id = p_id;
  update public.reports r set status = 'upheld' where r.teaser = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('teaser:' || p_id::text, 'remove', v_from, 'removed', v_reports, btrim(p_why), session_user);
  return jsonb_build_object('teaser', p_id, 'action', 'remove', 'from', v_from, 'to', 'removed', 'reports_upheld', v_reports);
end;
$$;

-- Fine: a teaser that went live (in review, removed, or live with reports) back to live, its open reports dismissed (their
-- reporters cannot pull it again alone). Its 24 hours stay those it had: one past them is shown nowhere again.
-- select private.restore_teaser('<id>');
create or replace function private.restore_teaser(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_removed timestamptz;
  v_from text;
  v_reports integer;
begin
  select t.status, t.removed_at into v_status, v_removed from public.teasers t where t.id = p_id for update;
  if v_status is null then
    raise exception 'restore_teaser: no teaser %', p_id using errcode = 'P0002';
  end if;
  if v_status not in ('live', 'review') then
    raise exception 'restore_teaser: % is %: only a teaser that went live comes back', p_id, v_status using errcode = '22023';
  end if;
  v_from := case when v_removed is not null then 'removed' else v_status end;
  update public.teasers t set status = 'live', removed_at = null, removed_why = null where t.id = p_id;
  update public.reports r set status = 'dismissed' where r.teaser = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
  values ('teaser:' || p_id::text, 'restore', v_from, 'live', v_reports, session_user);
  return jsonb_build_object('teaser', p_id, 'action', 'restore', 'from', v_from, 'to', 'live', 'reports_dismissed', v_reports);
end;
$$;

revoke all on function private.remove_teaser(uuid, text) from public, anon, authenticated;
revoke all on function private.restore_teaser(uuid) from public, anon, authenticated;

-- The teasers waiting: in review, or with open reports; oldest report first. SQL editor only.
create or replace view private.teaser_review_queue as
select
  t.id,
  p.handle,
  t.user_id,
  t.game,
  g.title,
  t.sticker,
  t.music,
  t.video,
  t.poster,
  t.has_face,
  t.status,
  t.live_at,
  t.ends_at,
  q.open_reports,
  q.reporters,
  rs.reasons,
  q.first_report,
  q.last_report,
  q.notes
from public.teasers t
left join public.profiles p on p.id = t.user_id
left join public.games g on g.id = t.game
cross join lateral (
  select
    count(*)::integer as open_reports,
    count(distinct coalesce(r.reporter::text, 'report:' || r.id))::integer as reporters,
    min(r.received_at) as first_report,
    max(r.received_at) as last_report,
    coalesce(array_agg(r.note order by r.received_at) filter (where r.note is not null), '{}') as notes
  from public.reports r
  where r.teaser = t.id and r.status = 'open'
) q
cross join lateral (
  select coalesce(jsonb_object_agg(x.reason, x.n order by x.reason), '{}'::jsonb) as reasons
  from (select r.reason, count(*) as n from public.reports r where r.teaser = t.id and r.status = 'open' group by r.reason) x
) rs
where t.removed_at is null and (t.status = 'review' or q.open_reports > 0)
order by q.first_report nulls last, t.live_at, t.id;

comment on view private.teaser_review_queue is 'Part 2, teasers: teasers pulled into review or with open reports, oldest report first; private.restore_teaser or private.remove_teaser decides. SQL editor only.';

revoke all on table private.teaser_review_queue from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Delete my data: 20261210090000_moments.sql's, plus the caller's teasers and their opens.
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
  v_comment_likes integer;
  v_pins integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
  v_weeks integer;
  v_milestones integer;
  v_moments integer;
  v_moment_likes integer;
  v_teasers integer;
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
  -- Global best scores (2026-12-08): the caller's reports on other players' bests, and the reports on the caller's own
  -- bests (before its claims go).
  delete from private.best_reports where reporter = v_user;
  delete from private.best_reports b where b.claim in (select c.id from private.record_claims c where c.user_id = v_user);
  -- Weekly crowns (2026-12-10): the crown alerts the caller got and the ones its runs caused, and its weeks on every board
  -- (the places under it move up); before its claims, which they point at.
  delete from public.crown_alerts where user_id = v_user;
  delete from public.crown_alerts a where a.taker = v_user;
  delete from public.weekly_bests where user_id = v_user;
  get diagnostics v_weeks = row_count;
  -- v2.0 step 23: the caller's records (each game's best is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- 2026-12-09, comments like Instagram: the caller's likes on comments and the pins it set on its games (before its
  -- comments and games, which take the likes and pins on them, and the replies under its comments, with them).
  delete from public.comment_likes where user_id = v_user;
  get diagnostics v_comment_likes = row_count;
  delete from public.comment_pins where pinned_by = v_user;
  get diagnostics v_pins = row_count;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  -- Part 4b: the caller's milestones (its games' would go with them; its followers' have no game), before its games.
  delete from private.creator_milestones where user_id = v_user;
  get diagnostics v_milestones = row_count;
  -- Part 6, "Share my run": the caller's likes and shares on moments, then its moments (their jobs and seal keys, the
  -- likes, shares and reports on them go with them) and its opens of the day; before its games, which take every moment on
  -- them. The app first deletes the made files (DELETE /api/photos: moments/<user>/) and the sealed pieces (DELETE
  -- /api/reviews: reviews/<user>/).
  delete from public.moment_likes where user_id = v_user;
  get diagnostics v_moment_likes = row_count;
  delete from public.moment_shares where user_id = v_user;
  delete from public.moments where user_id = v_user;
  get diagnostics v_moments = row_count;
  delete from private.moment_opens where user_id = v_user;
  -- Part 2, teasers (2026-12-10): the caller's teasers (their jobs and seal keys and the reports on them go with them) and
  -- its opens of the day; before its games, which would take them too. The app first deletes the made files (DELETE
  -- /api/photos: teasers/<user>/) and the sealed pieces (DELETE /api/reviews: reviews/<user>/).
  delete from public.teasers where user_id = v_user;
  get diagnostics v_teasers = row_count;
  delete from private.teaser_opens where user_id = v_user;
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
  -- 2026-12-09, the Instagram-style profile: the photo (the app first deletes the picture through DELETE /api/photos), the
  -- name, the bio and the badge, before the screenings go; and the saves of the name and bio.
  update public.profiles set photo = null, display_name = null, bio = null, verified = false where id = v_user;
  delete from private.profile_text_checks where user_id = v_user;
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
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records, 'comment_likes', v_comment_likes, 'pins', v_pins, 'weeks', v_weeks,
    'milestones', v_milestones, 'moments', v_moments, 'moment_likes', v_moment_likes, 'teasers', v_teasers
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
