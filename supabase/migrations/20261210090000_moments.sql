-- "Share my run": a player's MOMENT, the server side (part 6; the owner's approved design of 2026-12-09; the contract is
-- @sap/shared packages/shared/src/moments.ts, behind its own door '@sap/shared/moments'). After a great run the player keeps
-- the last 10 seconds of their play, may add their face bubble and voice (16 and over only), and posts it to Home under their
-- handle: "@moussa beat @awa's record on Paint Grab". Under 16: no face and no voice, only the gameplay, under the handle and
-- the drawn avatar, with no counts. The upload goes through the web functions (POST /api/moments, apps/api/src/moments.ts),
-- the video is made and screened by the review job on the owner's server (tools/review/src/moment.ts). What this file adds:
--
--   1. The numbers: private.rank_config rows home_moment_days (7: a moment is dealt on Home for a week after it went live)
--      and home_moment_every (5: @sap/shared HOME_MOMENT_EVERY); private.moderation_setting (20261210050000_profiles_social.sql's,
--      every key kept) + moment_likes_per_day (300: @sap/shared MOMENT_LIKES_PER_DAY).
--   2. public.moments: one row per moment (the player, the game, the kind and the caption the DATABASE wrote from what is
--      true, the score, the made video and poster once live, whether it has a face, where it stands, why it was not used,
--      the owner's removal). public.moment_likes and public.moment_shares: one row per player per moment; the counts are
--      read from them (no count columns to drift). private.moment_jobs: the upload and the job's work on it (the sealed
--      pieces, the seal key, the bubble's corner, the mirror, the time of consent, the retry rule's numbers); one row per
--      moment, gone with it. private.moment_opens: every moment opened, for the daily limit (a moment the player deletes
--      still counts that day: a post-delete loop cannot make the job work without end). RLS on everywhere, no client grant:
--      the functions below are the only way in or out.
--   3. private.moment_claim(user, game, score): THE claim, in one place, strongest first: record (the game's all-time best,
--      public.game_records, held by the player at that score), crown (first place on this week's board, private.crown_board),
--      top3 (second or third), best (the player's own best: this week's weekly_bests row at that score, none higher in any
--      week nor in game_bests); each set in the last 20 minutes (@sap/shared MOMENT_CLAIM_FRESH_MINUTES) on an open board
--      (private.crown_open: published, not held, the creator 16 and over, the best not hidden). The caption is written here:
--      "beat @<handle>'s record on <title>" (the holder it took the best from: crown_alerts), "set the record on <title>:
--      <score>", "took this week's crown on <title>", "made this week's top 3 on <title>", "new best on <title>: <score>" (a
--      whole score as 4,210; else one decimal). Null when nothing is true now.
--   4. The upload function's three calls (the caller's token and the web functions' service secret, as open_preview):
--      public.open_moment(secret, upload) (the account read HERE: signed in, 13 and over, a handle, not held; the shape and
--      caps @sap/shared MOMENT_MEDIA_RULES; a face only 16 and over, with consent and a corner; a published game; the claim;
--      not this run twice; at most 3 a day, @sap/shared MOMENTS_PER_DAY, the 4th refused with 23514 moments_daily_limit
--      before anything is stored), public.close_moment(secret, id, stored), public.delete_moment(secret, id) (the player's
--      own, any time; answers the made keys for the function to delete).
--   5. The review job's two calls (the JOB's secret, as claim_preview): public.claim_moment(secret) and
--      public.finish_moment(secret, id, verdict, reason, media) with part 5b's retry rule (@sap/shared MOMENT_RETRY: 10
--      minutes, 1 hour, then 00:05 UTC; past 48 hours after the first failure: error, time; a claim lost 3 times: ending
--      check); live writes the made keys (moments/<user>/<id>.<8 hex>.mp4 and .webp, @sap/shared momentVideoKey) once the
--      game and the player are still fine; every end forgets the seal key.
--   6. Likes and shares: public.like_moment, public.unlike_moment (accounts of 13 and over; at most 300 a day, 23514
--      moment_likes_daily_limit), public.share_moment (any session, a guest's too; once per player, never an error). The
--      counts (likes, shares) are null wherever the player is under 16 or of unknown band.
--   7. The reads: private.moment_row (one MomentRow; the player's face by private.home_person's teen rule),
--      public.player_moments(handle, limit, before) for the profile, public.my_moment_status(game, score) for the composer
--      and Activity, and public.home_feed (20261210060000_home.sql's, every rule, number and the cursor kept): its game posts
--      gain "kind":"game", and about one post in five is a moment {kind: 'moment', why: 'followed' | 'popular', at, moment},
--      never two in a row. A moment is shown ONLY while: live, not removed by the owner, its player not deleted, not held and
--      with a handle (a face only while the player is 16 and over), its game published and not held, and (Home, the profile)
--      not one the caller reported.
--   8. Reports on a moment: public.reports.moment (exactly one of game, creator, moment); the first report pulls a live
--      moment into review (private.pull_reported_game, 20261119040000_creators.sql's, every branch kept, + the moment's);
--      the owner's private.remove_moment, private.restore_moment and private.moment_review_queue.
--   9. public.delete_my_data (20261210080000_milestones.sql's, every line kept): + the caller's likes and shares on moments
--      and its moments (their jobs, likes, shares and reports go with them) and its daily opens. The app first deletes the
--      made files (DELETE /api/photos: moments/<user>/) and the sealed pieces (DELETE /api/reviews: reviews/<user>/).
--
-- Why sealed (part 5b's reason): the media bucket's public address serves ANY key it holds, reviews/ included; a face and a
-- voice not checked yet must never be readable there. The upload function seals each piece (AES-256-GCM) with a key made for
-- that one upload, stores only the ciphertext under reviews/<user>/moments/<id>/<name>.sealed, and gives the key to
-- private.moment_jobs alone.
--
-- NOT APPLIED: it goes up with the owner's go. Trial order on the DEV project, each with its test as ONE query (each ends in
-- a PASS error and rolls back): records_counts, comments_social, weekly_crowns, game_descriptions, profiles_social, home,
-- previews, milestones, then this one with supabase/tests/moments.sql; apply each alone after its PASS. The app and the job
-- cope either way: before it, the upload answers 503 (open_moment is missing) and the feed offers no moment; Home reads the
-- game posts as before.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers.
-- ---------------------------------------------------------------------------------------------
insert into private.rank_config (name, value, note) values
  ('home_moment_days', 7, 'Home (part 6): a player''s moment is dealt on the Home page for this many days after it went live'),
  ('home_moment_every', 5, 'Home (part 6): about one post in this many is a moment (where the posts dealt so far, divided by it, leave 2), never two in a row (@sap/shared HOME_MOMENT_EVERY)')
on conflict (name) do nothing;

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
    when 'comment_likes_per_day' then 300 -- 2026-12-09, comments like Instagram: comment likes one account may give in 24 hours (likes it took back do not count)
    when 'profile_texts_per_day' then 20  -- 2026-12-09, the Instagram-style profile: saves of the name and bio one account may make in 24 hours (refused ones count)
    when 'moment_likes_per_day' then 300  -- part 6, "Share my run": likes on moments one account may give in 24 hours (likes it took back do not count)
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6, v1.2 step 1, the merge, 2026-12-09, part 6): the pull thresholds, the daily report, submission, picture-check, build-upload, comment, comment-report, publish, review, comment-like, profile-text and moment-like limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The moments, their jobs, the daily opens, the likes and shares; reports on a moment.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null references public.games (id) on delete cascade,
  -- Why the run is worth sharing (@sap/shared MOMENT_KINDS), and the words, both written by private.moment_claim.
  kind text not null check (kind in ('record', 'crown', 'top3', 'best')),
  score double precision not null check (abs(score) <= 1000000000),
  caption text not null check (char_length(caption) between 1 and 200),
  -- The made video and its poster (null until live): moments/<user_id>/<id>.<8 hex>.mp4 and .webp.
  video text,
  poster text,
  has_face boolean not null default false,
  -- uploading, queued, making, waiting, live, refused, error as the job moves it; review: pulled by a report.
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'making', 'waiting', 'live', 'refused', 'error', 'review')),
  reason text check (reason is null or reason in ('media', 'picture', 'words', 'age', 'claim', 'game', 'check', 'time')),
  duration_ms integer check (duration_ms is null or duration_ms between 1 and 12000),
  video_bytes integer check (video_bytes is null or video_bytes between 1 and 1572864),
  poster_bytes integer check (poster_bytes is null or poster_bytes between 1 and 153600),
  created_at timestamptz not null default now(),
  live_at timestamptz,
  -- The owner's removal (private.remove_moment): the row stays for the record, shown nowhere.
  removed_at timestamptz,
  removed_why text check (removed_why is null or char_length(removed_why) between 1 and 500),
  constraint moments_live_has_media check (status not in ('live', 'review') or (video is not null and poster is not null and live_at is not null)),
  constraint moments_refused_has_reason check (status <> 'refused' or reason is not null),
  constraint moments_video_shape check (video is null or video ~ ('^moments/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.mp4$')),
  constraint moments_poster_shape check (poster is null or poster ~ ('^moments/' || user_id::text || '/' || id::text || '\.[0-9a-f]{8}\.webp$'))
);

comment on table public.moments is 'Part 6, "Share my run" (2026-12-09): one row per moment a player posted (POST /api/moments). Written by open_moment/close_moment/delete_moment (the upload function) and claim_moment/finish_moment (the review job) only; no client reads it: moment_row, player_moments, my_moment_status and home_feed answer it, live and visible ones only. review: pulled by a report; removed_at: the owner removed it.';

create index if not exists moments_user_at_idx on public.moments (user_id, created_at desc);
create index if not exists moments_live_idx on public.moments (live_at desc) where status = 'live' and removed_at is null;
create index if not exists moments_game_idx on public.moments (game);
create index if not exists moments_review_idx on public.moments (created_at) where status = 'review';

alter table public.moments enable row level security;
revoke all on table public.moments from public, anon, authenticated;

create table if not exists private.moment_jobs (
  id uuid primary key references public.moments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Kept in step with the moment's status (which adds review).
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'making', 'waiting', 'live', 'refused', 'error')),
  -- The app's idea of the kind (a hint, for the log only; the moment's kind is the database's).
  hint text check (hint is null or hint in ('record', 'crown', 'top3', 'best')),
  -- The pieces stored sealed: the clip always, the face with it (@sap/shared MOMENT_PIECE_NAMES).
  pieces jsonb not null check (jsonb_typeof(pieces) = 'array' and jsonb_array_length(pieces) between 1 and 2),
  upload_bytes integer not null check (upload_bytes between 1 and 10551296),
  -- The one-upload key the pieces are sealed with (AES-256-GCM, hex); forgotten when the job ends.
  seal text check (seal is null or seal ~ '^[0-9a-f]{64}$'),
  -- The face bubble's corner (@sap/shared MOMENT_CORNERS) and whether the face is flipped as the player saw themself.
  corner text check (corner is null or corner in ('top-left', 'top-right', 'bottom-left', 'bottom-right')),
  mirror boolean not null default false,
  -- When the player ticked the consent to show their face and voice (null: no face).
  consent_at timestamptz,
  claims integer not null default 0 check (claims >= 0),
  -- Tries that failed for a reason of the moment (finish_moment 'retry'): how many, since the 1st, and the next try.
  attempts integer not null default 0 check (attempts >= 0),
  waiting_since timestamptz,
  next_try_at timestamptz,
  -- Claims that went stale (the job stopped mid-way, 15 minutes); the 3rd hands the job back with ending 'check'.
  lost integer not null default 0 check (lost >= 0),
  -- Set by claim_moment when the job must end without being made: the job clears its pieces and finishes it as error.
  ending text check (ending is null or ending = 'check'),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  constraint moment_jobs_face_has_corner check (not (pieces @> '[{"name": "face"}]'::jsonb) or (corner is not null and consent_at is not null)),
  constraint moment_jobs_sealed_while_open check (status in ('uploading', 'queued', 'making', 'waiting') or seal is null),
  constraint moment_jobs_making_claimed check (status <> 'making' or claimed_at is not null),
  constraint moment_jobs_waiting_has_next check (status <> 'waiting' or (next_try_at is not null and waiting_since is not null))
);

comment on table private.moment_jobs is 'Part 6 (2026-12-09): the upload and the review job''s work on each moment, one row per moment (gone with it). Its pieces wait sealed in the media bucket under reviews/<user>/moments/<id>/; seal is the key, forgotten when the job ends. Server only.';
comment on column private.moment_jobs.consent_at is 'When the player ticked "Your face and voice will be checked and shown with your moment. You can delete it any time." (null: no face).';

create index if not exists moment_jobs_queue_idx on private.moment_jobs (status, created_at) where status in ('uploading', 'queued', 'making');
create index if not exists moment_jobs_waiting_idx on private.moment_jobs (next_try_at) where status = 'waiting';
create index if not exists moment_jobs_user_idx on private.moment_jobs (user_id, created_at desc);

alter table private.moment_jobs enable row level security;
revoke all on table private.moment_jobs from public, anon, authenticated;

create table if not exists private.moment_opens (
  moment uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);

comment on table private.moment_opens is 'Part 6 (2026-12-09): every moment a player opened, for the daily limit (MOMENTS_PER_DAY). An upload whose pieces were never stored leaves (close_moment); a moment the player deleted stays counted that day. Gone with delete_my_data. Server only.';

create index if not exists moment_opens_user_at_idx on private.moment_opens (user_id, at desc);

alter table private.moment_opens enable row level security;
revoke all on table private.moment_opens from public, anon, authenticated;

create table if not exists public.moment_likes (
  moment uuid not null references public.moments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (moment, user_id)
);

comment on table public.moment_likes is 'Part 6 (2026-12-09): one like per account (13 and over) per moment, through like_moment and unlike_moment only. No client reads it: the reads answer the count (adults'' moments only) and the caller''s own like.';

create index if not exists moment_likes_user_at_idx on public.moment_likes (user_id, at desc);

alter table public.moment_likes enable row level security;
revoke all on table public.moment_likes from public, anon, authenticated;

create table if not exists public.moment_shares (
  moment uuid not null references public.moments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (moment, user_id)
);

comment on table public.moment_shares is 'Part 6 (2026-12-09): one share per player per moment (a guest''s session too), through share_moment only. No client reads it: the reads answer the count (adults'' moments only).';

create index if not exists moment_shares_user_idx on public.moment_shares (user_id);

alter table public.moment_shares enable row level security;
revoke all on table public.moment_shares from public, anon, authenticated;

-- Reports on a moment (the device's report store: target "moment:<id>", @sap/shared momentReportTarget), as on a game or a
-- creator: exactly one target; players insert their own (the column grants re-stated with the moment).
alter table public.reports add column if not exists moment uuid references public.moments (id) on delete cascade;
alter table public.reports drop constraint if exists reports_one_target;
alter table public.reports add constraint reports_one_target check (num_nonnulls(game, creator, moment) = 1);

create index if not exists reports_moment_status_idx on public.reports (moment, status) where moment is not null;

revoke insert on table public.reports from authenticated;
grant insert (id, game, creator, moment, reason, note, created_at) on table public.reports to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The claim and the read rule.
-- ---------------------------------------------------------------------------------------------

-- A score as a caption says it: a whole one with thousands separators (4,210), else one decimal (12.5).
create or replace function private.moment_score_text(p_score double precision)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_score = trunc(p_score) then to_char(p_score::numeric, 'FM999,999,999,990')
    else to_char(round(p_score::numeric, 1), 'FM999,999,999,990.0')
  end
$$;

revoke all on function private.moment_score_text(double precision) from public, anon, authenticated;

-- THE claim: what is true NOW of this player's score on this game, strongest first (record, crown, top3, best), each set in
-- the last 20 minutes on an open board; {kind, caption}, or null. open_moment writes the moment with it; my_moment_status
-- answers it to the composer.
create or replace function private.moment_claim(p_user uuid, p_game text, p_score double precision)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fresh constant interval := interval '20 minutes';   -- @sap/shared MOMENT_CLAIM_FRESH_MINUTES
  v_since timestamptz := pg_catalog.now() - v_fresh;
  v_week date := private.crown_week(pg_catalog.now());
  v_title text;
  v_score text;
  v_claim bigint;
  v_beaten text;
  v_place integer;
  v_kind text;
  v_caption text;
begin
  if p_user is null or p_game is null or p_score is null or p_score = 'NaN'::double precision or abs(p_score) > 1000000000 then
    return null;
  end if;
  select g.title into v_title from public.games g where g.id = p_game and g.status = 'published' and not g.creator_hidden;
  if v_title is null or not private.crown_open(p_game) then
    return null;
  end if;
  v_score := private.moment_score_text(p_score);

  -- record: the game's all-time best is the player's, at this score, set just now (and not hidden by reports).
  select r.claim into v_claim
  from public.game_records r
  where r.game = p_game and r.user_id = p_user and r.score = p_score and r.at >= v_since and r.hidden_at is null;
  if found then
    -- Whom it was taken from: the crown alert that run left (the holder's public handle, if they still have one).
    select h.handle into v_beaten
    from public.crown_alerts a
    cross join lateral private.record_holder(a.user_id) h
    where a.taker = p_user and a.game = p_game and a.crown in ('best', 'both') and a.claim = v_claim and a.user_id <> p_user
    order by a.at desc
    limit 1;
    v_kind := 'record';
    v_caption := case when v_beaten is not null then 'beat @' || v_beaten || '''s record on ' || v_title
      else 'set the record on ' || v_title || ': ' || v_score end;
  else
    -- crown and top3: this week's board (Monday 00:00 UTC), the player's place at this score, set just now.
    select b.place into v_place
    from private.crown_board(p_game, v_week) b
    where b.user_id = p_user and b.score = p_score and b.at >= v_since;
    if v_place = 1 then
      v_kind := 'crown';
      v_caption := 'took this week''s crown on ' || v_title;
    elsif v_place in (2, 3) then
      v_kind := 'top3';
      v_caption := 'made this week''s top 3 on ' || v_title;
    elsif exists (
        select 1 from public.weekly_bests w
        where w.game = p_game and w.week = v_week and w.user_id = p_user and w.score = p_score and w.at >= v_since
      )
      and not exists (select 1 from public.weekly_bests w where w.game = p_game and w.user_id = p_user and w.score > p_score)
      and not exists (select 1 from public.game_bests b where b.game = p_game and b.user_id = p_user and b.best > p_score) then
      -- best: the player's own best on the game, this week's run at this score, none higher in any week nor folded.
      v_kind := 'best';
      v_caption := 'new best on ' || v_title || ': ' || v_score;
    end if;
  end if;
  if v_kind is null then
    return null;
  end if;
  return jsonb_build_object('kind', v_kind, 'caption', left(v_caption, 200));
end;
$$;

comment on function private.moment_claim(uuid, text, double precision) is 'Part 6: what is true now of a player''s score on a game, strongest first: record (game_records), crown (place 1 on this week''s board), top3 (place 2 or 3), best (the player''s own best); set in the last 20 minutes on an open board (crown_open). {kind, caption} with the caption the moment shows, or null.';

revoke all on function private.moment_claim(uuid, text, double precision) from public, anon, authenticated;

-- The read rule, in one place: live, not removed, the player not deleted, not held and with a handle (a face only while the
-- player is 16 and over), the game published and not held.
create or replace function private.moment_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.moments m
    join public.games g on g.id = m.game
    join public.profiles p on p.id = m.user_id
    where m.id = p_id and m.status = 'live' and m.removed_at is null
      and g.status = 'published' and not g.creator_hidden
      and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null
      and (not m.has_face or coalesce(p.age_band, 'teen') = 'adult')
  )
$$;

revoke all on function private.moment_visible(uuid) from public, anon, authenticated;

-- A moment's counts: null for a player under 16 or of unknown band (no counts for 13 to 15).
create or replace function private.moment_counts(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'likes', case when x.adult then (select count(*) from public.moment_likes l where l.moment = m.id) end,
    'shares', case when x.adult then (select count(*) from public.moment_shares s where s.moment = m.id) end)
  from public.moments m
  join public.profiles p on p.id = m.user_id
  cross join lateral (select coalesce(p.age_band, 'teen') = 'adult' as adult) x
  where m.id = p_id
$$;

revoke all on function private.moment_counts(uuid) from public, anon, authenticated;

-- One moment as every read shows it (@sap/shared MomentRow), for one viewer (null: no session); null when not visible.
create or replace function private.moment_row(p_id uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'id', m.id, 'game', m.game, 'title', g.title, 'kind', m.kind, 'score', m.score, 'caption', m.caption,
      'video', m.video, 'poster', m.poster, 'face', m.has_face,
      'liked', p_viewer is not null and exists (select 1 from public.moment_likes l where l.moment = m.id and l.user_id = p_viewer),
      'mine', p_viewer is not null and m.user_id = p_viewer,
      'at', m.live_at,
      'player', private.home_person(p.handle))
    || private.moment_counts(m.id)
  from public.moments m
  join public.games g on g.id = m.game
  join public.profiles p on p.id = m.user_id
  where m.id = p_id and private.moment_visible(m.id)
$$;

comment on function private.moment_row(uuid, uuid) is 'Part 6: one visible moment as Home, the profile and a single read show it: id, game, title, kind, score, caption, video, poster, face, likes and shares (null for a player under 16), liked and mine (the viewer''s), at (live), player (private.home_person). Null when not visible.';

revoke all on function private.moment_row(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The upload function's three calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a moment before its pieces are stored. p_upload: {game, score, kind, corner, mirror, consent, pieces: [{name, type,
-- bytes}], bytes, seal}. Refused, in this order: no session or no secret (42501); not a signed-in account of 13 and over
-- with a handle, not held (42501); a broken upload (22023); a face under 16 (42501, "age"), without consent (42501,
-- "consent") or without a corner (22023); no such published game (P0002); nothing true to share (55000, "claim"); this run
-- already has a moment (55000, "posted"); the 4th of a day (23514 moments_daily_limit). Nothing is stored when refused.
create or replace function public.open_moment(p_secret text, p_upload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit constant integer := 3;                        -- @sap/shared MOMENTS_PER_DAY
  v_fresh constant interval := interval '20 minutes';   -- @sap/shared MOMENT_CLAIM_FRESH_MINUTES
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_handle text;
  v_held text;
  v_game text;
  v_score numeric;
  v_hint text;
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
  v_claim jsonb;
  v_count integer;
  v_id uuid;
  v_pieces jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'open_moment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_moment: only the upload function opens a moment' using errcode = '42501';
  end if;
  -- The account, from the profile (never the app's word).
  select p.kind, p.age_band, p.deleted_at, p.handle, p.creator_status into v_kind, v_band, v_deleted, v_handle, v_held
  from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen')
    or v_handle is null or v_held is distinct from 'visible' then
    raise exception 'open_moment: moments are for signed-in players of 13 and over with a handle' using errcode = '42501';
  end if;

  -- The upload's facts (the function checked the types and the bytes; this checks them again).
  if p_upload is null or jsonb_typeof(p_upload) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_upload) k where k not in ('game', 'score', 'kind', 'corner', 'mirror', 'consent', 'pieces', 'bytes', 'seal')) then
    raise exception 'open_moment: the upload is {game, score, kind, corner, mirror, consent, pieces, bytes, seal}' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'game'), '') <> 'string' or (p_upload ->> 'game') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' then
    raise exception 'open_moment: game: a game id' using errcode = '22023';
  end if;
  v_game := p_upload ->> 'game';
  if coalesce(jsonb_typeof(p_upload -> 'score'), '') <> 'number' then
    raise exception 'open_moment: score: the run''s score, a number' using errcode = '22023';
  end if;
  v_score := (p_upload ->> 'score')::numeric;
  if abs(v_score) > 1000000000 then
    raise exception 'open_moment: score: at most 1,000,000,000' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'kind'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'kind') = 'string' and (p_upload ->> 'kind') not in ('record', 'crown', 'top3', 'best')) then
    raise exception 'open_moment: kind: record, crown, top3, best or null (a hint)' using errcode = '22023';
  end if;
  v_hint := p_upload ->> 'kind';
  if coalesce(jsonb_typeof(p_upload -> 'corner'), 'null') not in ('null', 'string') then
    raise exception 'open_moment: corner: the bubble''s corner or null' using errcode = '22023';
  end if;
  v_corner := p_upload ->> 'corner';
  if coalesce(jsonb_typeof(p_upload -> 'mirror'), '') <> 'boolean' or coalesce(jsonb_typeof(p_upload -> 'consent'), '') <> 'boolean' then
    raise exception 'open_moment: mirror and consent: true or false' using errcode = '22023';
  end if;
  v_mirror := (p_upload -> 'mirror')::boolean;
  v_consent := (p_upload -> 'consent')::boolean;
  if coalesce(jsonb_typeof(p_upload -> 'seal'), '') <> 'string' or (p_upload ->> 'seal') !~ '^[0-9a-f]{64}$' then
    raise exception 'open_moment: seal: 64 lower-case hex digits' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'pieces'), '') <> 'array' or jsonb_array_length(p_upload -> 'pieces') not between 1 and 2 then
    raise exception 'open_moment: pieces: the clip, and the face with it' using errcode = '22023';
  end if;
  for v_piece in select e.value from jsonb_array_elements(p_upload -> 'pieces') as e(value) loop
    if jsonb_typeof(v_piece) <> 'object' or exists (select 1 from jsonb_object_keys(v_piece) k where k not in ('name', 'type', 'bytes'))
      or coalesce(jsonb_typeof(v_piece -> 'name'), '') <> 'string' or coalesce(jsonb_typeof(v_piece -> 'type'), '') <> 'string'
      or coalesce(jsonb_typeof(v_piece -> 'bytes'), '') <> 'number' then
      raise exception 'open_moment: pieces: each one {name, type, bytes}' using errcode = '22023';
    end if;
    v_name := v_piece ->> 'name';
    v_type := v_piece ->> 'type';
    v_bytes := (v_piece ->> 'bytes')::numeric;
    if v_name = any (v_names) then
      raise exception 'open_moment: pieces: % twice', v_name using errcode = '22023';
    end if;
    v_names := v_names || v_name;
    -- @sap/shared MOMENT_MEDIA_RULES: the names, their types (the bytes' own, sniffed by the function) and caps.
    if not (
      (v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
      or (v_name = 'face' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 4194304)
    ) or v_bytes <> trunc(v_bytes) then
      raise exception 'open_moment: pieces: % is not a piece of a moment', v_name using errcode = '22023';
    end if;
    if v_name = 'face' then
      v_face := true;
    end if;
    v_pieces := v_pieces || jsonb_build_array(jsonb_build_object('name', v_name, 'type', v_type, 'bytes', v_bytes::integer));
  end loop;
  if not ('clip' = any (v_names)) then
    raise exception 'open_moment: pieces: the clip is always sent' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'bytes'), '') <> 'number' then
    raise exception 'open_moment: bytes: the whole upload' using errcode = '22023';
  end if;
  v_total := (p_upload ->> 'bytes')::numeric;
  -- @sap/shared MOMENT_UPLOAD_MAX_BYTES: both pieces and the form's own bytes.
  if v_total <> trunc(v_total) or v_total not between 1 and 10551296 then
    raise exception 'open_moment: bytes: the whole upload, at most 10551296' using errcode = '22023';
  end if;

  -- The age rule, from the profile: a face (and its voice) only for 16 and over, with consent, in a corner.
  if v_face and v_band <> 'adult' then
    raise exception 'open_moment: age: a face and a voice are for players 16 and over' using errcode = '42501', hint = 'age';
  end if;
  if v_face and not v_consent then
    raise exception 'open_moment: consent: a face and a voice need the player''s consent' using errcode = '42501', hint = 'consent';
  end if;
  if v_face and (v_corner is null or v_corner not in ('top-left', 'top-right', 'bottom-left', 'bottom-right')) then
    raise exception 'open_moment: corner: top-left, top-right, bottom-left or bottom-right with a face' using errcode = '22023';
  end if;
  if not v_face then
    v_corner := null;
    v_mirror := false;
  end if;

  -- The game: published and not held.
  if not exists (select 1 from public.games g where g.id = v_game and g.status = 'published' and not g.creator_hidden) then
    raise exception 'open_moment: no published game %', v_game using errcode = 'P0002';
  end if;

  -- The claim: the kind and the words are the database's, from what is true now.
  v_claim := private.moment_claim(v_user, v_game, v_score::double precision);
  if v_claim is null then
    raise exception 'open_moment: claim: % on % is not a fresh record, crown, top 3 or best of this player', v_score, v_game
      using errcode = '55000', hint = 'claim';
  end if;

  -- One upload at a time per player: two at once cannot both post the same run or both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_moment:' || v_user::text, 0));
  if exists (
    select 1 from public.moments m
    where m.user_id = v_user and m.game = v_game and m.score = v_score::double precision
      and m.status not in ('refused', 'error') and m.created_at > pg_catalog.now() - v_fresh
  ) then
    raise exception 'open_moment: posted: this run already has a moment' using errcode = '55000', hint = 'posted';
  end if;
  select count(*) into v_count from private.moment_opens o where o.user_id = v_user and o.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'moment limit: at most % moments a day per player', v_limit
      using errcode = 'check_violation', constraint = 'moments_daily_limit',
        hint = 'Nothing was stored; a moment can be posted again tomorrow.';
  end if;

  v_id := gen_random_uuid();
  -- Each piece's place: @sap/shared momentPieceKey(user, moment, name).
  v_pieces := (
    select jsonb_agg(e.value || jsonb_build_object('key', 'reviews/' || v_user::text || '/moments/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed') order by e.i)
    from jsonb_array_elements(v_pieces) with ordinality as e(value, i)
  );
  insert into public.moments (id, user_id, game, kind, score, caption, has_face, status)
  values (v_id, v_user, v_game, v_claim ->> 'kind', v_score::double precision, v_claim ->> 'caption', v_face, 'uploading');
  insert into private.moment_jobs (id, user_id, status, hint, pieces, upload_bytes, seal, corner, mirror, consent_at)
  values (v_id, v_user, 'uploading', v_hint, v_pieces, v_total::integer, p_upload ->> 'seal', v_corner, v_mirror, case when v_face then pg_catalog.now() end);
  insert into private.moment_opens (moment, user_id) values (v_id, v_user);
  return jsonb_build_object('id', v_id, 'status', 'uploading', 'kind', v_claim ->> 'kind', 'caption', v_claim ->> 'caption', 'pieces', v_pieces);
end;
$$;

comment on function public.open_moment(text, jsonb) is 'Part 6: the upload function opens a moment for the calling account (13 and over, a handle, not held) before its sealed pieces are stored: the shape and caps, a face 16 and over only with consent and a corner, a published game, the claim written here (kind and caption), not the same run twice, at most 3 a day; refused without the service''s secret.';

revoke all on function public.open_moment(text, jsonb) from public, anon;
grant execute on function public.open_moment(text, jsonb) to authenticated;

-- Closes the caller's open moment: stored -> queued (the job makes it); not stored -> gone (it does not count that day).
create or replace function public.close_moment(p_secret text, p_id uuid, p_stored boolean)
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
    raise exception 'close_moment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_moment: only the upload function closes a moment' using errcode = '42501';
  end if;
  if coalesce(p_stored, false) then
    update public.moments m set status = 'queued'
    where m.id = p_id and m.user_id = v_user and m.status = 'uploading'
    returning m.id into v_id;
    if v_id is not null then
      update private.moment_jobs j set status = 'queued' where j.id = v_id and j.status = 'uploading';
      return jsonb_build_object('id', v_id, 'status', 'queued');
    end if;
    select m.status into v_status from public.moments m where m.id = p_id and m.user_id = v_user;
    if v_status is null then
      raise exception 'close_moment: no moment % of this player', p_id using errcode = 'P0002';
    end if;
    return jsonb_build_object('id', p_id, 'status', case v_status when 'review' then 'live' else v_status end);
  end if;
  delete from public.moments m where m.id = p_id and m.user_id = v_user and m.status = 'uploading' returning m.id into v_id;
  if v_id is not null then
    delete from private.moment_opens o where o.moment = v_id;
  end if;
  return jsonb_build_object('id', p_id, 'status', 'gone');
end;
$$;

comment on function public.close_moment(text, uuid, boolean) is 'Part 6: the upload function closes the calling player''s open moment once its sealed pieces are stored (queued), or drops it when the store failed (gone, not counted that day).';

revoke all on function public.close_moment(text, uuid, boolean) from public, anon;
grant execute on function public.close_moment(text, uuid, boolean) to authenticated;

-- Deletes one of the caller's moments, whatever it stands at (its job and seal key, likes, shares and reports go with it).
-- Answers {id, user, video, poster}: the function deletes the made files and the sealed pieces (reviews/<user>/moments/<id>/).
-- It still counts in the day's limit.
create or replace function public.delete_moment(p_secret text, p_id uuid)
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
    raise exception 'delete_moment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'delete_moment: only the upload function deletes a moment' using errcode = '42501';
  end if;
  delete from public.moments m where m.id = p_id and m.user_id = v_user
  returning m.id, m.video, m.poster into v_id, v_video, v_poster;
  if v_id is null then
    raise exception 'delete_moment: no moment % of this player', p_id using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', v_id, 'user', v_user, 'video', v_video, 'poster', v_poster);
end;
$$;

comment on function public.delete_moment(text, uuid) is 'Part 6: the calling player deletes one of their moments, whatever it stands at; answers the made keys for the function to delete. Refused without the service''s secret.';

revoke all on function public.delete_moment(text, uuid) from public, anon;
grant execute on function public.delete_moment(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The review job's two calls (the publishable key alone and the JOB's secret).
-- ---------------------------------------------------------------------------------------------

-- Claims the next moment. First a job left making for more than 15 minutes (the job stopped mid-way) goes back to the queue,
-- the 3rd time marked `ending` 'check' (the job then only clears its pieces and finishes it as error), and one left
-- uploading for an hour (the function stopped between storing and closing) joins the queue marked to end. Then the oldest
-- queued or waiting-and-due job, skipping any another run holds, becomes making. Its id, player, game, the player's age
-- band read NOW and whether the account may post now, the kind, whether it has a face, the corner, the mirror, the pieces,
-- the seal key, the time of consent and `ending`.
create or replace function public.claim_moment(p_secret text)
returns table (id uuid, user_id uuid, game text, band text, account_ok boolean, kind text, has_face boolean, corner text, mirror boolean, pieces jsonb, seal text, consent_at timestamptz, ending text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stale constant interval := interval '15 minutes';
  v_lost constant integer := 3;
  v_id uuid;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'claim_moment: only the review job claims a moment' using errcode = '42501';
  end if;
  with back as (
    update private.moment_jobs j set status = 'queued', claimed_at = null, lost = j.lost + 1,
      ending = case when j.lost + 1 >= v_lost then 'check' else j.ending end
    where j.status = 'making' and j.claimed_at < v_at - v_stale
    returning j.id
  )
  update public.moments m set status = 'queued' where m.id in (select back.id from back) and m.status = 'making';
  with stuck as (
    update private.moment_jobs j set status = 'queued', ending = 'check'
    where j.status = 'uploading' and j.created_at < v_at - interval '1 hour'
    returning j.id
  )
  update public.moments m set status = 'queued' where m.id in (select stuck.id from stuck) and m.status = 'uploading';
  select j.id into v_id
  from private.moment_jobs j
  where j.status = 'queued' or (j.status = 'waiting' and j.next_try_at <= v_at)
  order by coalesce(j.next_try_at, j.created_at), j.created_at, j.id
  limit 1
  for update of j skip locked;
  if v_id is null then
    return;
  end if;
  update private.moment_jobs j set status = 'making', claimed_at = v_at, claims = j.claims + 1 where j.id = v_id;
  update public.moments m set status = 'making' where m.id = v_id;
  return query
    select j.id, j.user_id, m.game, p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.creator_status = 'visible' and p.handle is not null, false),
      m.kind, m.has_face, j.corner, j.mirror, j.pieces, j.seal, j.consent_at, j.ending
    from private.moment_jobs j
    join public.moments m on m.id = j.id
    left join public.profiles p on p.id = j.user_id
    where j.id = v_id;
end;
$$;

comment on function public.claim_moment(text) is 'Part 6: the review job claims the oldest queued moment, or a waiting one whose next try is due (stale ones back in the queue first, the 3rd time marked to end; skip locked): the player''s band now, whether the account may post, the kind, the face, its corner and mirror, the sealed pieces and their key, ending; refused without the job''s secret.';

revoke all on function public.claim_moment(text) from public;
grant execute on function public.claim_moment(text) to anon, authenticated;

-- Finishes a moment the job holds (making only). live: p_media {video, poster, videoBytes, posterBytes, durationMs}; the keys
-- are this moment's own (moments/<user>/<id>.<8 hex>.mp4 and .webp), the video at most 1.5 MB and 12 s, the poster 150 KB;
-- the player and the game are read again: an account no longer fine, or a face whose player is no longer 16 and over, ends
-- refused, reason age; a game no longer published or held ends refused, reason game (the job deletes the files it made).
-- refused: a reason of @sap/shared MOMENT_REFUSALS. error: reason check when none is given. The seal key is forgotten at
-- every end. retry (a check failed for a reason of the moment; @sap/shared MOMENT_RETRY): the job waits, its seal kept, its
-- next try 10 minutes after the 1st such failure, 1 hour after the 2nd, then at the next 00:05 UTC; a next try later than 48
-- hours after the 1st failure is not made: it ends as error, reason time. Answers {id, status} for live, {id, status,
-- reason} for the other ends, {id, status: 'waiting', next, attempts} for a wait.
create or replace function public.finish_moment(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null)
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
  v_window constant interval := interval '48 hours';   -- @sap/shared MOMENT_RETRY.windowHours
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_moment: only the review job finishes a moment' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('live', 'refused', 'error', 'retry') then
    raise exception 'finish_moment: unknown verdict % (live, refused, error, retry)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select j.status, j.user_id into v_status, v_user from private.moment_jobs j where j.id = p_id for update;
  if v_status is null then
    raise exception 'finish_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  if v_status <> 'making' then
    raise exception 'finish_moment: % is %, not making', p_id, v_status using errcode = '22023';
  end if;
  select m.game, m.has_face into v_game, v_face from public.moments m where m.id = p_id for update;

  -- Not an end: the job waits and is tried again (MOMENT_RETRY), unless that try would come too late.
  if v_verdict = 'retry' then
    select j.attempts + 1, coalesce(j.waiting_since, v_at) into v_attempts, v_since from private.moment_jobs j where j.id = p_id;
    v_next := case
      when v_attempts = 1 then v_at + interval '10 minutes'
      when v_attempts = 2 then v_at + interval '1 hour'
      else (pg_catalog.date_trunc('day', v_at at time zone 'UTC') + interval '1 day 5 minutes') at time zone 'UTC'
    end;
    if v_next > v_since + v_window then
      update private.moment_jobs j set status = 'error', seal = null, attempts = v_attempts, waiting_since = v_since,
        next_try_at = null, finished_at = v_at
      where j.id = p_id and j.status = 'making';
      update public.moments m set status = 'error', reason = 'time' where m.id = p_id;
      return jsonb_build_object('id', p_id, 'status', 'error', 'reason', 'time');
    end if;
    update private.moment_jobs j set status = 'waiting', claimed_at = null, attempts = v_attempts, waiting_since = v_since, next_try_at = v_next
    where j.id = p_id and j.status = 'making';
    update public.moments m set status = 'waiting' where m.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'waiting', 'next', v_next, 'attempts', v_attempts);
  end if;

  if v_verdict = 'error' then
    v_reason := coalesce(v_reason, 'check');
  end if;
  if v_verdict <> 'live' and (v_reason is null or v_reason not in ('media', 'picture', 'words', 'age', 'claim', 'game', 'check', 'time')) then
    raise exception 'finish_moment: reason: one of media, picture, words, age, claim, game, check, time' using errcode = '22023';
  end if;

  if v_verdict = 'live' then
    if p_media is null or jsonb_typeof(p_media) <> 'object' or exists (select 1 from jsonb_object_keys(p_media) k where k not in ('video', 'poster', 'videoBytes', 'posterBytes', 'durationMs'))
      or coalesce(jsonb_typeof(p_media -> 'video'), '') <> 'string' or coalesce(jsonb_typeof(p_media -> 'poster'), '') <> 'string'
      or coalesce(jsonb_typeof(p_media -> 'videoBytes'), '') <> 'number' or coalesce(jsonb_typeof(p_media -> 'posterBytes'), '') <> 'number'
      or coalesce(jsonb_typeof(p_media -> 'durationMs'), '') <> 'number' then
      raise exception 'finish_moment: media: {video, poster, videoBytes, posterBytes, durationMs}' using errcode = '22023';
    end if;
    v_video := p_media ->> 'video';
    v_poster := p_media ->> 'poster';
    v_video_bytes := (p_media ->> 'videoBytes')::numeric;
    v_poster_bytes := (p_media ->> 'posterBytes')::numeric;
    v_ms := (p_media ->> 'durationMs')::numeric;
    -- @sap/shared momentVideoKey and momentPosterKey: this moment's own files.
    if v_video !~ ('^moments/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.mp4$')
      or v_poster !~ ('^moments/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.webp$') then
      raise exception 'finish_moment: media: the keys are moments/%/%.<8 hex>.mp4 and .webp', v_user, p_id using errcode = '22023';
    end if;
    -- @sap/shared MOMENT_OUTPUT.
    if v_video_bytes <> trunc(v_video_bytes) or v_video_bytes not between 1 and 1572864
      or v_poster_bytes <> trunc(v_poster_bytes) or v_poster_bytes not between 1 and 153600
      or v_ms <> trunc(v_ms) or v_ms not between 1 and 12000 then
      raise exception 'finish_moment: media: a video of at most 1.5 MB and 12 s, a poster of at most 150 KB' using errcode = '22023';
    end if;
    -- The player and the game, now.
    select p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null, false)
    into v_band, v_account
    from public.profiles p where p.id = v_user;
    if not coalesce(v_account, false) or v_band is null or v_band not in ('adult', 'teen') or (v_face and v_band <> 'adult') then
      v_verdict := 'refused';
      v_reason := 'age';
    elsif not exists (select 1 from public.games g where g.id = v_game and g.status = 'published' and not g.creator_hidden) then
      v_verdict := 'refused';
      v_reason := 'game';
    end if;
  end if;

  if v_verdict = 'live' then
    update private.moment_jobs j set status = 'live', seal = null, finished_at = v_at
    where j.id = p_id and j.status = 'making';
    update public.moments m
    set status = 'live', reason = null, video = v_video, poster = v_poster, video_bytes = v_video_bytes::integer,
      poster_bytes = v_poster_bytes::integer, duration_ms = v_ms::integer, live_at = v_at
    where m.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'live');
  end if;
  update private.moment_jobs j set status = v_verdict, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  update public.moments m set status = v_verdict, reason = v_reason where m.id = p_id;
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;

comment on function public.finish_moment(text, uuid, text, text, jsonb) is 'Part 6: the review job finishes a moment it holds: live (this moment''s own keys, the player and the game read again), refused with a reason, or error, the seal key forgotten; or retry (a check of the moment failed): waiting for its next try, its seal kept, or error time past 48 hours; refused without the job''s secret.';

revoke all on function public.finish_moment(text, uuid, text, text, jsonb) from public;
grant execute on function public.finish_moment(text, uuid, text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Likes and shares.
-- ---------------------------------------------------------------------------------------------

-- An account of 13 and over likes a moment it can see, once; at most moment_likes_per_day a day. Answers {id, liked, likes}
-- (likes null for a player under 16).
create or replace function public.like_moment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('moment_likes_per_day')::integer;
  v_count integer;
begin
  if v_user is null or v_anonymous or not exists (
    select 1 from public.profiles p
    where p.id = v_user and p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen')
  ) then
    raise exception 'like_moment: likes are for signed-in players of 13 and over' using errcode = '42501';
  end if;
  if p_id is null or not private.moment_visible(p_id) then
    raise exception 'like_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  -- One like at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.like_moment:' || v_user::text, 0));
  if not exists (select 1 from public.moment_likes l where l.moment = p_id and l.user_id = v_user) then
    select count(*) into v_count from public.moment_likes l where l.user_id = v_user and l.at > pg_catalog.now() - interval '1 day';
    if v_count >= v_limit then
      raise exception 'moment like limit: at most % moment likes a day per player', v_limit
        using errcode = 'check_violation', constraint = 'moment_likes_daily_limit';
    end if;
    insert into public.moment_likes (moment, user_id) values (p_id, v_user) on conflict do nothing;
  end if;
  return jsonb_build_object('id', p_id, 'liked', true, 'likes', private.moment_counts(p_id) -> 'likes');
end;
$$;

comment on function public.like_moment(uuid) is 'Part 6: an account of 13 and over likes a moment it can see, once; at most moment_likes_per_day a day (23514 moment_likes_daily_limit). Answers {id, liked, likes} (likes null for a player under 16).';

revoke all on function public.like_moment(uuid) from public, anon;
grant execute on function public.like_moment(uuid) to authenticated;

-- Takes the caller's like back (none: answers the same). A moment the caller cannot see: P0002. Answers {id, liked, likes}.
create or replace function public.unlike_moment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
begin
  if v_user is null or v_anonymous or not exists (
    select 1 from public.profiles p
    where p.id = v_user and p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen')
  ) then
    raise exception 'unlike_moment: likes are for signed-in players of 13 and over' using errcode = '42501';
  end if;
  if p_id is null or not private.moment_visible(p_id) then
    raise exception 'unlike_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  delete from public.moment_likes l where l.moment = p_id and l.user_id = v_user;
  return jsonb_build_object('id', p_id, 'liked', false, 'likes', private.moment_counts(p_id) -> 'likes');
end;
$$;

comment on function public.unlike_moment(uuid) is 'Part 6: the caller takes its like of a moment back. Answers {id, liked, likes} (likes null for a player under 16).';

revoke all on function public.unlike_moment(uuid) from public, anon;
grant execute on function public.unlike_moment(uuid) to authenticated;

-- A player shared a moment it can see (any session with a player row, a guest's too): counted once per player, never an
-- error on a repeat. Answers {id, shares} (null for a player under 16).
create or replace function public.share_moment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'share_moment needs a session' using errcode = '42501';
  end if;
  if p_id is null or not private.moment_visible(p_id) then
    raise exception 'share_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  insert into public.moment_shares (moment, user_id)
  select p_id, v_user
  where exists (select 1 from public.profiles p where p.id = v_user and p.deleted_at is null)
  on conflict do nothing;
  return jsonb_build_object('id', p_id, 'shares', private.moment_counts(p_id) -> 'shares');
end;
$$;

comment on function public.share_moment(uuid) is 'Part 6: a session (a guest''s too) shared a moment it can see: counted once per player, never an error on a repeat. Answers {id, shares} (null for a player under 16).';

revoke all on function public.share_moment(uuid) from public, anon;
grant execute on function public.share_moment(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The reads: a player's moments, the caller's own, and Home.
-- ---------------------------------------------------------------------------------------------

-- A player's live moments for their profile, newest first, a page at a time (1 to 60, 30 by default; p_before: the `at` of
-- the last one shown). Never one the caller reported (unless the review dismissed it). Every caller, anon included.
create or replace function public.player_moments(p_handle text, p_limit integer default 30, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.moment_row(x.id, auth.uid()) order by x.live_at desc, x.id), '[]'::jsonb)
  from (
    select m.id, m.live_at
    from public.moments m
    join public.profiles p on p.id = m.user_id
    where p.handle = p_handle and m.status = 'live' and m.removed_at is null
      and (p_before is null or m.live_at < p_before)
      and private.moment_visible(m.id)
      and not exists (
        select 1 from public.reports r
        where r.moment = m.id and r.reporter = auth.uid() and r.status <> 'dismissed'
      )
    order by m.live_at desc, m.id
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  ) x
$$;

comment on function public.player_moments(text, integer, timestamptz) is 'Part 6: a player''s live moments (MomentRow), newest first, before p_before, 1 to 60 a page; only while the player and the game may be shown; never one the caller reported.';

revoke all on function public.player_moments(text, integer, timestamptz) from public;
grant execute on function public.player_moments(text, integer, timestamptz) to anon, authenticated;

-- The composer's and Activity's read: today's moments (the limit's count), the limit, the claim for one game and score as
-- open_moment would write it (null when not true or either is not given), and the caller's moments of the last 14 days
-- (not the ones still uploading nor the owner removed; review reads as live), newest first, at most 20.
create or replace function public.my_moment_status(p_game text default null, p_score double precision default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'today', (select count(*) from private.moment_opens o where o.user_id = auth.uid() and o.at > now() - interval '1 day'),
    'limit', 3,
    'claim', case when auth.uid() is not null and p_game is not null and p_score is not null then private.moment_claim(auth.uid(), p_game, p_score) end,
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'title', r.title, 'status', r.status, 'reason', r.reason, 'at', r.at)
        order by r.created_at desc, r.id)
      from (
        select m.id, m.game, g.title, case m.status when 'review' then 'live' else m.status end as status, m.reason,
          coalesce(m.live_at, j.finished_at, m.created_at) as at, m.created_at
        from public.moments m
        join public.games g on g.id = m.game
        left join private.moment_jobs j on j.id = m.id
        where m.user_id = auth.uid() and m.status <> 'uploading' and m.removed_at is null
          and m.created_at > now() - interval '14 days'
        order by m.created_at desc, m.id
        limit 20
      ) r), '[]'::jsonb)
  )
$$;

comment on function public.my_moment_status(text, double precision) is 'Part 6: {today, limit, claim, recent}: the caller''s moments opened in 24 hours, the daily limit, the claim for that game and score (kind and caption, or null), and its moments of the last 14 days (id, game, title, status, reason, at), newest first.';

revoke all on function public.my_moment_status(text, double precision) from public, anon;
grant execute on function public.my_moment_status(text, double precision) to authenticated;

-- Home: 20261210060000_home.sql's, every rule, number and the cursor kept; each game post gains "kind": "game", and the
-- moments are dealt among the games: where the posts dealt so far (counted over the whole scroll), divided by
-- home_moment_every, leave 2 (the 3rd, 8th, 13th ... post), and when the games are used up, while a moment is left; never
-- two moments in a row. Which moments: the read rule (private.moment_visible's), live in the last home_moment_days, never
-- one the caller reported (unless dismissed). Their order: the moments of players the caller follows (public.follows on the
-- player's handle) newest first, then the rest by likes + 2 x shares, highest first, then newest. The cursor holds a dealt
-- moment as "m." and its id, so none comes twice. Guests and callers without a session: the same without the followed
-- group. Each moment post: {kind: 'moment', why ('followed' or 'popular'), at (when it went live), moment (MomentRow)}.
create or replace function public.home_feed(p_cursor text default null, p_limit integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 30);
  v_max integer := private.rank_setting('home_cursor_max')::integer;
  v_every integer := greatest(private.rank_setting('home_trial_every')::integer, 2);
  v_new interval := make_interval(days => private.rank_setting('home_new_days')::integer);
  v_hot interval := make_interval(hours => private.rank_setting('home_hot_hours')::integer);
  v_trial_days interval := make_interval(days => private.rank_setting('home_trial_days')::integer);
  v_trial_shown double precision := private.rank_setting('home_trial_shown');
  v_w_play double precision := private.rank_setting('home_hot_weight_play');
  v_w_like double precision := private.rank_setting('home_hot_weight_like');
  v_w_comment double precision := private.rank_setting('home_hot_weight_comment');
  v_w_share double precision := private.rank_setting('home_hot_weight_share');
  v_hot_min double precision := private.rank_setting('home_hot_min');
  v_m_every integer := greatest(private.rank_setting('home_moment_every')::integer, 3);
  v_m_days interval := make_interval(days => private.rank_setting('home_moment_days')::integer);
  v_dealt text[] := '{}';
  v_main text[];
  v_main_why text[];
  v_main_at timestamptz[];
  v_main_handle text[];
  v_trial text[];
  v_trial_at timestamptz[];
  v_trial_handle text[];
  v_moments uuid[];
  v_moment_why text[];
  v_mi integer := 1;
  v_ti integer := 1;
  v_mm integer := 1;
  v_pos integer;
  v_posts jsonb := '[]'::jsonb;
  v_game text;
  v_why text;
  v_at timestamptz;
  v_handle text;
  v_moment uuid;
  v_row jsonb;
  v_after_moment boolean;
  v_done boolean;
begin
  if p_cursor is not null and p_cursor <> '' then
    if p_cursor !~ '^h1:[A-Za-z0-9_.:,-]*$' then
      raise exception 'home_feed: the cursor does not read' using errcode = '22023';
    end if;
    v_dealt := array_remove(string_to_array(substr(p_cursor, 4), ','), '');
  end if;
  if cardinality(v_dealt) >= v_max then
    return jsonb_build_object('v', 1, 'posts', '[]'::jsonb, 'cursor', 'h1:' || array_to_string(v_dealt, ','), 'done', true);
  end if;

  -- Every game a player may see now, not dealt yet, with its group: followed (new from a followed creator), trial (a game
  -- still in its trial), hot (catching on), recent (the rest).
  with hot as (
    select h.game,
      sum(h.plays) * v_w_play + sum(h.likes - h.unlikes) * v_w_like + sum(h.shares + h.challenges_sent) * v_w_share as score
    from public.event_hourly h
    where h.hour >= now() - v_hot
    group by h.game
  ),
  talk as (
    select c.game_id as game, count(*) * v_w_comment as score
    from public.comments c
    where c.status = 'visible' and c.created_at >= now() - v_hot
    group by c.game_id
  ),
  pool as (
    select g.id, g.creator_handle as handle, coalesce(g.published_at, g.created_at) as at, g.published_at as published,
      coalesce(sc.weighted_impressions, 0) as shown,
      coalesce(ht.score, 0) + coalesce(tk.score, 0) as heat,
      (v_user is not null and g.published_at is not null and g.published_at >= now() - v_new
        and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = g.creator_handle)) as followed,
      (g.published_at is not null and g.published_at >= now() - v_trial_days and coalesce(sc.weighted_impressions, 0) < v_trial_shown) as trial
    from public.games g
    left join public.game_scores sc on sc.game = g.id
    left join hot ht on ht.game = g.id
    left join talk tk on tk.game = g.id
    where g.status = 'published'
      and not g.creator_hidden
      and g.source <> 'engine'
      and not (g.id = any (v_dealt))
      and not exists (
        select 1 from public.reports r
        where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'
      )
  ),
  grouped as (
    select p.*,
      case when p.followed then 'followed' when p.trial then 'trial' when p.heat >= v_hot_min then 'hot' else 'recent' end as why
    from pool p
  )
  select
    coalesce(array_agg(x.id order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.why order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.published order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.handle order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.id order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}'),
    coalesce(array_agg(x.published order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}'),
    coalesce(array_agg(x.handle order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}')
  into v_main, v_main_why, v_main_at, v_main_handle, v_trial, v_trial_at, v_trial_handle
  from (
    -- The followed group by its publish time only (newest first), the hot one by its score, the rest by time.
    select g.id, g.why, g.at, g.published, g.handle, g.shown,
      case g.why when 'followed' then 0 when 'hot' then 1 else 2 end as rank,
      case g.why when 'hot' then g.heat else 0 end as heat
    from grouped g
  ) x;

  -- Part 6: every moment a player may see now, not dealt yet: the followed players' first (newest first), then by likes and
  -- shares (a share weighs two likes), then newest.
  select
    coalesce(array_agg(y.id order by y.followed desc, y.heat desc, y.at desc, y.id), '{}'),
    coalesce(array_agg(case when y.followed then 'followed' else 'popular' end order by y.followed desc, y.heat desc, y.at desc, y.id), '{}')
  into v_moments, v_moment_why
  from (
    select m.id, m.live_at as at, f.followed,
      case when f.followed then 0
        else (select count(*) from public.moment_likes l where l.moment = m.id) + 2 * (select count(*) from public.moment_shares s where s.moment = m.id)
      end as heat
    from public.moments m
    join public.profiles p on p.id = m.user_id
    join public.games g on g.id = m.game
    cross join lateral (
      select (v_user is not null and exists (select 1 from public.follows o where o.user_id = v_user and o.creator = p.handle)) as followed
    ) f
    where m.status = 'live' and m.removed_at is null and m.live_at >= now() - v_m_days
      and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null
      and (not m.has_face or coalesce(p.age_band, 'teen') = 'adult')
      and g.status = 'published' and not g.creator_hidden
      and not (('m.' || m.id::text) = any (v_dealt))
      and not exists (
        select 1 from public.reports r
        where r.moment = m.id and r.reporter = v_user and r.status <> 'dismissed'
      )
  ) y;

  -- Deal the page: a moment where the posts so far leave 2 (or once the games are used up), never after a moment; every
  -- home_trial_every-th post (counted over the whole scroll) a trial game while one is left; the rest from the main order;
  -- when one list runs out, the other.
  for i in 0 .. v_limit - 1 loop
    exit when cardinality(v_dealt) >= v_max;
    v_pos := cardinality(v_dealt);
    v_after_moment := v_pos > 0 and v_dealt[v_pos] ~ '^m\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    if v_mm <= cardinality(v_moments) and not v_after_moment
      and (v_pos % v_m_every = 2 or (v_mi > cardinality(v_main) and v_ti > cardinality(v_trial))) then
      v_moment := v_moments[v_mm];
      v_why := v_moment_why[v_mm];
      v_mm := v_mm + 1;
      v_row := private.moment_row(v_moment, v_user);
      v_dealt := v_dealt || ('m.' || v_moment::text);
      if v_row is not null then
        v_posts := v_posts || jsonb_build_array(jsonb_build_object(
          'kind', 'moment',
          'why', v_why,
          'at', v_row -> 'at',
          'moment', v_row));
      end if;
      continue;
    end if;
    if v_ti <= cardinality(v_trial) and (v_pos % v_every = v_every - 1 or v_mi > cardinality(v_main)) then
      v_game := v_trial[v_ti];
      v_why := 'trial';
      v_at := v_trial_at[v_ti];
      v_handle := v_trial_handle[v_ti];
      v_ti := v_ti + 1;
    elsif v_mi <= cardinality(v_main) then
      v_game := v_main[v_mi];
      v_why := v_main_why[v_mi];
      v_at := v_main_at[v_mi];
      v_handle := v_main_handle[v_mi];
      v_mi := v_mi + 1;
    else
      exit;
    end if;
    v_dealt := v_dealt || v_game;
    v_posts := v_posts || jsonb_build_array(jsonb_build_object(
      'kind', 'game',
      'game', v_game,
      'why', v_why,
      'at', v_at,
      'creator', case when v_handle is not null then private.home_person(v_handle) end));
  end loop;

  -- Done past home_cursor_max, or when the games are used up and no moment can follow (none left, or one was just dealt).
  v_pos := cardinality(v_dealt);
  v_after_moment := v_pos > 0 and v_dealt[v_pos] ~ '^m\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_done := cardinality(v_dealt) >= v_max
    or (v_mi > cardinality(v_main) and v_ti > cardinality(v_trial) and (v_mm > cardinality(v_moments) or v_after_moment));
  return jsonb_build_object('v', 1, 'posts', v_posts, 'cursor', 'h1:' || array_to_string(v_dealt, ','), 'done', v_done);
end;
$$;

comment on function public.home_feed(text, integer) is 'Home (part 4a, part 6): the Home page''s posts a page at a time (cursor "h1:" + the ids dealt, a moment as "m." + its id, never repeated): games as before (kind game: new from followed creators, catching on, the rest; every 4th a game in its trial) and about one in five a player''s moment (kind moment: followed players'' first, then the most liked and shared), never two moments in a row. The feed''s safety filters on both. Numbers in private.rank_config (home_*).';

revoke all on function public.home_feed(text, integer) from public;
grant execute on function public.home_feed(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Reports on a moment: the first one pulls it into review; the owner's tools.
-- ---------------------------------------------------------------------------------------------

-- After a report: a game's pull (step 33, unchanged), a creator's (v1.1 step 3, unchanged), or a moment's: the first report
-- on a live moment (the same threshold, the same dismissed-reporter rule) moves it to review, shown nowhere until the owner
-- decides. The UPDATEs always run (on no row when nothing is due).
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

-- Not fine (the owner, in the SQL editor): the moment out for good, shown nowhere, its open reports upheld, logged with the
-- reason. select private.remove_moment('<id>', 'why');
create or replace function private.remove_moment(p_id uuid, p_why text)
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
    raise exception 'remove_moment: say why (the reason is logged)' using errcode = '22023';
  end if;
  select m.status into v_from from public.moments m where m.id = p_id for update;
  if v_from is null then
    raise exception 'remove_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  update public.moments m set removed_at = pg_catalog.now(), removed_why = left(btrim(p_why), 500) where m.id = p_id;
  update public.reports r set status = 'upheld' where r.moment = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('moment:' || p_id::text, 'remove', v_from, 'removed', v_reports, btrim(p_why), session_user);
  return jsonb_build_object('moment', p_id, 'action', 'remove', 'from', v_from, 'to', 'removed', 'reports_upheld', v_reports);
end;
$$;

-- Fine: a moment that went live (in review, removed, or live with reports) back to live, its open reports dismissed (their
-- reporters cannot pull it again alone). select private.restore_moment('<id>');
create or replace function private.restore_moment(p_id uuid)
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
  select m.status, m.removed_at into v_status, v_removed from public.moments m where m.id = p_id for update;
  if v_status is null then
    raise exception 'restore_moment: no moment %', p_id using errcode = 'P0002';
  end if;
  if v_status not in ('live', 'review') then
    raise exception 'restore_moment: % is %: only a moment that went live comes back', p_id, v_status using errcode = '22023';
  end if;
  v_from := case when v_removed is not null then 'removed' else v_status end;
  update public.moments m set status = 'live', removed_at = null, removed_why = null where m.id = p_id;
  update public.reports r set status = 'dismissed' where r.moment = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
  values ('moment:' || p_id::text, 'restore', v_from, 'live', v_reports, session_user);
  return jsonb_build_object('moment', p_id, 'action', 'restore', 'from', v_from, 'to', 'live', 'reports_dismissed', v_reports);
end;
$$;

revoke all on function private.remove_moment(uuid, text) from public, anon, authenticated;
revoke all on function private.restore_moment(uuid) from public, anon, authenticated;

-- The moments waiting: in review, or with open reports; oldest report first. SQL editor only.
create or replace view private.moment_review_queue as
select
  m.id,
  p.handle,
  m.user_id,
  m.game,
  g.title,
  m.kind,
  m.caption,
  m.video,
  m.poster,
  m.has_face,
  m.status,
  m.live_at,
  q.open_reports,
  q.reporters,
  rs.reasons,
  q.first_report,
  q.last_report,
  q.notes
from public.moments m
left join public.profiles p on p.id = m.user_id
left join public.games g on g.id = m.game
cross join lateral (
  select
    count(*)::integer as open_reports,
    count(distinct coalesce(r.reporter::text, 'report:' || r.id))::integer as reporters,
    min(r.received_at) as first_report,
    max(r.received_at) as last_report,
    coalesce(array_agg(r.note order by r.received_at) filter (where r.note is not null), '{}') as notes
  from public.reports r
  where r.moment = m.id and r.status = 'open'
) q
cross join lateral (
  select coalesce(jsonb_object_agg(x.reason, x.n order by x.reason), '{}'::jsonb) as reasons
  from (select r.reason, count(*) as n from public.reports r where r.moment = m.id and r.status = 'open' group by r.reason) x
) rs
where m.removed_at is null and (m.status = 'review' or q.open_reports > 0)
order by q.first_report nulls last, m.live_at, m.id;

comment on view private.moment_review_queue is 'Part 6: moments pulled into review or with open reports, oldest report first; private.restore_moment or private.remove_moment decides. SQL editor only.';

revoke all on table private.moment_review_queue from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Delete my data: 20261210080000_milestones.sql's, plus the caller's moments, likes and shares on moments, and opens.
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
    'milestones', v_milestones, 'moments', v_moments, 'moment_likes', v_moment_likes
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
