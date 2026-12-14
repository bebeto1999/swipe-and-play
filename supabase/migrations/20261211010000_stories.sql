-- STORIES (2026-12-11, the owner's feedback on teasers: "it should work like an Instagram story"; the product rules and
-- the contract for the app are docs/stories.md; the shared contract is @sap/shared packages/shared/src/teasers.ts). The
-- tables and every name here stay "teaser": only the words players see become "story". Teasers are LIVE
-- (20261210110000_teasers.sql, 20261210120000_teasers_more.sql and 20261210130000_house_teasers.sql are applied and never
-- edited); every change is in this file. It also fixes the checks that refused normal game videos (teasers and players'
-- moments), by keeping WHY a video was refused. What this file changes:
--
--   1. WHO MAY POST (private.teaser_can_post): every signed-in ACCOUNT of 13 and over with a handle that is not held or
--      deleted, with or without a game of its own. Under 16 too, with the teen rules below.
--   2. WHAT ABOUT: a story's game is OPTIONAL (public.teasers.game may be null) and, when there is one, it is ANY
--      published, visible game, the poster's own or not. A run (source 'run') is always of a game; a video from the phone
--      (source 'import') and a photo may have none. The "Beat my score" sticker needs a game. Two new stickers: devlog and
--      behind-the-scenes. private.house_teaser_posters and private.teaser_may_tease NO LONGER DECIDE who may post or about
--      which game: the rule is "any published visible game". The table and the function are left in place and gate
--      nothing. They are still READ in two places, so that nothing changes for the account that posts the house's
--      stories: its games shortlist in public.my_teaser_status keeps the house games (point 7; that line is not changed,
--      so the app that is live today keeps its game picker), and it still counts as a creator with games for the
--      suggested stories of public.home_teasers (point 8).
--      A game that is deleted no longer takes other people's stories with it: the story's game becomes null (the foreign
--      key is now ON DELETE SET NULL), so the row stays and the daily sweep still deletes its files.
--   3. A PHOTO STORY (source 'photo'): one picture and nothing else. The upload's one piece is named 'photo' (a JPEG, PNG
--      or WebP of at most 1.5 MB, @sap/shared TEASER_PHOTO_RULES); the review job re-encodes it as a WebP inside 720x1280
--      with every metadata field stripped, screens that one picture and stores it at the POSTER's key
--      (teasers/<user>/<id>.<8 hex>.webp, at most 300 KB). It has no video, no music, no face bubble and no sound: the
--      table's checks say so (teasers_photo_is_a_picture, teasers_live_has_media, teasers_poster_bytes_fit).
--   4. A CAPTION (public.teasers.caption): optional, at most 80 characters, trimmed, 16 and over only (refused for an
--      account under 16 with 42501 and hint "age", as comments are). The upload function checks its words as a comment's
--      (the word list, then the model) before anything is stored; a caption the model refuses is dropped with the new
--      public.refuse_teaser_caption (the story goes, its upload stays counted in the 15 a day, not in the 5). It is
--      returned to the viewer as text only while its author is 16 and over.
--   5. THE DAILY LIMITS (public.open_teaser, private.teaser_opens.counted): at most 5 stories in 24 hours that COUNT (was
--      3; 23514, constraint teasers_daily_limit). A story that was refused or ended in an error does not count
--      (finish_teaser marks its open); one the poster deleted still counts. Beside it, at most 15 uploads in 24 hours
--      WHATEVER became of them (23514, constraint teasers_daily_opens, hint "tries"), so nobody can spend the checking
--      allowance on refusals. An upload whose store failed (close_teaser, not stored) still leaves no trace, as before.
--   6. WHY A VIDEO WAS REFUSED (public.teasers and public.moments: refusal_rule, refusal_at_ms, refusal_score, written
--      only by the review job's finish): public.finish_teaser and public.finish_moment are DROPPED and re-made with one
--      more argument at the end, p_detail jsonb default null: {rule, at_ms, score}. A call with the five earlier arguments
--      still works (the review job that is live today sends five). public.my_teaser_status and public.my_moment_status
--      return them as rule, at_ms and score on each recent row, so the app can say "the picture check flagged the frame
--      at 0:04".
--   7. THE READS, every earlier field kept: private.teaser_row adds kind ('video' or 'photo'), source, caption and picture
--      (a photo's key; its video is null); game and title may be null. public.my_teaser_status: limit 5, today = the
--      stories that count, opens and opens_limit (15), can = may post (no game needed), games = as before, the caller's
--      own published games and, for an account on the house list, the house games (now only a shortlist for the app's
--      game picker: any published game may be tagged), and each recent row adds kind, caption, rule, at_ms and score.
--      The read rule (private.teaser_visible): the tagged game published and visible, or no game (never a run whose game
--      was deleted).
--   8. WHO SEES THEM is unchanged (public.home_teasers: followed creators first, then Rising creators, then suggestions
--      for new players), with one line added: only creators WITH GAMES are suggested to strangers (a published, visible
--      game of their own, or the house's games through private.house_teaser_posters). An account without a game reaches
--      its followers.
--
-- Under 16, in one place: runs, and photos or videos with no real person in them (the review job refuses a real person in
-- any frame or photo); no own sound (an imported video's sound is refused here, as before), no face bubble (as before),
-- no caption (new). Stickers and music as before. From 16, several real people in a story are allowed (the review job's
-- rule; nothing here).
--
-- Re-made from their LATEST text with only the lines above changed: private.teaser_can_post, private.teaser_visible,
-- public.open_teaser, public.finish_teaser and public.my_teaser_status (from 20261210130000_house_teasers.sql),
-- private.teaser_row and the view private.teaser_review_queue (from 20261210110000_teasers.sql; the view gains caption
-- and source as its last columns), public.home_teasers (from 20261210120000_teasers_more.sql), public.finish_moment and
-- public.my_moment_status (from 20261210090000_moments.sql). New: public.refuse_teaser_caption. NOT touched:
-- public.claim_teaser (it already answers game, which may now be null, and source), public.close_teaser,
-- public.delete_teaser, public.expired_teasers, public.swept_teasers, the reports, private.remove_teaser,
-- private.restore_teaser, public.delete_my_data. The moments' own daily limit (3) is not changed.
--
-- NOT APPLIED: it goes up with the owner's go. Trial on the live project: this file followed by supabase/tests/stories.sql
-- as ONE query in the SQL editor (the test ends in a PASS error that rolls both back); the older tests (teasers.sql,
-- teasers_more.sql, house_teasers.sql, moments.sql) pass on top of it the same way. Then this file alone, THEN the
-- release (npm run deploy:server: the web functions, the review job and the app together). In the minutes between the
-- two the live app, functions and job keep working: they send what they sent (a run or an import about a game, no
-- caption; five arguments to finish_teaser and finish_moment) and read the fields they read. The other way round (the
-- release before this file) a photo, a caption or a story without a game is refused by the earlier open_teaser (22023:
-- the app says it could not be sent), so apply this file first.
--
-- Idempotent: columns added if not there, constraints dropped and added, create or replace (the two finish functions:
-- drop if exists first). Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The table: an optional game, a caption, a photo, why it was refused; the opens that count.
-- ---------------------------------------------------------------------------------------------
-- The game is optional. Its foreign key and two column checks were named by Postgres when the table was made
-- (teasers_game_fkey, teasers_sticker_check, teasers_poster_bytes_check): they are found by what they are, whatever their
-- names, dropped, and added again below under names of our own (so a second run finds and replaces those too).
alter table public.teasers alter column game drop not null;

do $$
declare
  v_name text;
begin
  for v_name in
    select c.conname from pg_catalog.pg_constraint c
    where c.conrelid = 'public.teasers'::regclass and c.contype = 'f' and c.confrelid = 'public.games'::regclass
  loop
    execute pg_catalog.format('alter table public.teasers drop constraint %I', v_name);
  end loop;
  for v_name in
    select c.conname from pg_catalog.pg_constraint c
    where c.conrelid = 'public.teasers'::regclass and c.contype = 'c'
      and (pg_catalog.pg_get_constraintdef(c.oid) like '%coming-soon%' or pg_catalog.pg_get_constraintdef(c.oid) like '%poster_bytes%')
  loop
    execute pg_catalog.format('alter table public.teasers drop constraint %I', v_name);
  end loop;
end
$$;

-- A deleted game leaves the story (its game becomes null), so its files are still swept.
alter table public.teasers add constraint teasers_game_fkey foreign key (game) references public.games (id) on delete set null;
-- @sap/shared TEASER_STICKERS (none allowed).
alter table public.teasers add constraint teasers_sticker_known check (sticker is null or sticker in ('new-game', 'beat-my-score', 'update', 'coming-soon', 'devlog', 'behind-the-scenes'));
-- @sap/shared TEASER_OUTPUT.posterMaxBytes (a video's poster: 150 KB) and TEASER_PHOTO_OUTPUT.maxBytes (a photo: 300 KB).
alter table public.teasers add constraint teasers_poster_bytes_fit check (poster_bytes is null or poster_bytes between 1 and (case when source = 'photo' then 307200 else 153600 end));

-- The caption: @sap/shared TEASER_CAPTION_MAX, as the upload function normalized it.
alter table public.teasers add column if not exists caption text;
alter table public.teasers drop constraint if exists teasers_caption_shape;
alter table public.teasers add constraint teasers_caption_shape check (caption is null or (char_length(caption) between 1 and 80 and caption = btrim(caption)));

-- @sap/shared TEASER_SOURCES: + photo.
alter table public.teasers drop constraint if exists teasers_source_known;
alter table public.teasers add constraint teasers_source_known check (source in ('run', 'import', 'photo'));
-- A run keeps its game's sound, as before; an imported video's can be taken out; a photo has none.
alter table public.teasers drop constraint if exists teasers_run_keeps_sound;
alter table public.teasers add constraint teasers_run_keeps_sound check (source <> 'run' or clip_sound);
-- A photo story is one picture: no video, no track, no face, no sound.
alter table public.teasers drop constraint if exists teasers_photo_is_a_picture;
alter table public.teasers add constraint teasers_photo_is_a_picture check (source <> 'photo' or (video is null and video_bytes is null and duration_ms is null and music is null and not has_face and not clip_sound));
-- Live: a video story has its video and its poster; a photo story its picture (at the poster's key).
alter table public.teasers drop constraint if exists teasers_live_has_media;
alter table public.teasers add constraint teasers_live_has_media check (status not in ('live', 'review') or (live_at is not null and ends_at is not null and (swept_at is not null or (poster is not null and (video is not null or source = 'photo')))));

-- Why it was refused: which rule fired, where in the video (ms from its start; null for a photo or for words) and the
-- number the picture check gave. Written only by finish_teaser and finish_moment.
alter table public.teasers add column if not exists refusal_rule text;
alter table public.teasers add column if not exists refusal_at_ms integer;
alter table public.teasers add column if not exists refusal_score numeric(3,2);
alter table public.teasers drop constraint if exists teasers_refusal_detail;
alter table public.teasers add constraint teasers_refusal_detail check (
  (refusal_rule is null or refusal_rule ~ '^[a-z][a-z, -]{0,59}$')
  and (refusal_at_ms is null or (refusal_rule is not null and refusal_at_ms between 0 and 60000))
  and (refusal_score is null or (refusal_rule is not null and refusal_score between 0 and 1)));

alter table public.moments add column if not exists refusal_rule text;
alter table public.moments add column if not exists refusal_at_ms integer;
alter table public.moments add column if not exists refusal_score numeric(3,2);
alter table public.moments drop constraint if exists moments_refusal_detail;
alter table public.moments add constraint moments_refusal_detail check (
  (refusal_rule is null or refusal_rule ~ '^[a-z][a-z, -]{0,59}$')
  and (refusal_at_ms is null or (refusal_rule is not null and refusal_at_ms between 0 and 60000))
  and (refusal_score is null or (refusal_rule is not null and refusal_score between 0 and 1)));

-- The opens that count toward the 5 a day: every open counts until its story is refused or ends in an error.
alter table private.teaser_opens add column if not exists counted boolean not null default true;
-- The ones already refused or ended in an error stop counting now.
update private.teaser_opens o set counted = false
from public.teasers t
where t.id = o.teaser and t.status in ('refused', 'error') and o.counted;

comment on table public.teasers is 'Stories (2026-12-11; the name stays teasers): one row per 24-hour story an account posted (POST /api/teasers): a run of any published game, a video from the phone or a photo, about a game or about none, with a sticker, a track and, from 16, a caption. Written by open_teaser/close_teaser/refuse_teaser_caption/delete_teaser (the upload function), claim_teaser/finish_teaser/swept_teasers (the review job) and the owner''s tools only; no client reads it: home_teasers and my_teaser_status answer it, live, visible ones inside their 24 hours only. review: pulled by a report; removed_at: the owner removed it.';
comment on column public.teasers.game is 'The tagged game, or null (stories, 2026-12-11): any published, visible game. A run always has one when it is posted; it becomes null when that game is deleted (the story is then shown nowhere).';
comment on column public.teasers.caption is 'Stories (2026-12-11): the caption, 1 to 80 characters, 16 and over only, checked by the upload function as a comment is before anything is stored. Shown as text by the app (never burned in), only while its author is 16 and over.';
comment on column public.teasers.source is 'Where the story came from: run (a play of the tagged game, from the keeper), import (a video from the phone or the camera, re-recorded by the app at 480x854, at most 15 s) or photo (stories, 2026-12-11: one picture, stored at the poster''s key; no video).';
comment on column public.teasers.refusal_rule is '2026-12-11: which rule refused it (the picture check: sexual, violence, hate, child, person; what was said: word, email, phone, joined by ", "); null when it was not refused for a picture or for words, or when the job did not say.';
comment on column public.teasers.refusal_at_ms is '2026-12-11: where in the video the flagged frame is, in ms from its start; null for a photo and for words.';
comment on column public.teasers.refusal_score is '2026-12-11: the number the picture check gave for that rule (0 to 1, two decimals); null for words.';
comment on column public.moments.refusal_rule is '2026-12-11: which rule refused it (as public.teasers.refusal_rule).';
comment on column public.moments.refusal_at_ms is '2026-12-11: where in the video the flagged frame is, in ms from its start; null for words.';
comment on column public.moments.refusal_score is '2026-12-11: the number the picture check gave for that rule (0 to 1, two decimals); null for words.';
comment on table private.teaser_opens is 'Every story an account opened in the last day, for the two daily limits (stories, 2026-12-11): at most TEASERS_PER_DAY (5) rows with counted true, and at most TEASER_OPENS_PER_DAY (15) rows whatever became of them. An upload whose pieces were never stored leaves (close_teaser); a refused one or one ended in an error stays with counted false (finish_teaser, refuse_teaser_caption); one the poster deleted stays counted. Gone with delete_my_data. Server only.';
comment on column private.teaser_opens.counted is 'Stories (2026-12-11): whether this open counts toward the 5 stories a day: false once its story was refused or ended in an error.';
comment on table private.house_teaser_posters is 'House teasers (2026-12-10). Since stories (2026-12-11) this list no longer decides who may post or about which game (anyone, any published game). It is only read so that nothing changes for the account that posts the house''s stories: the house games stay in its games shortlist (public.my_teaser_status) and it counts as a creator with games for the suggested stories of public.home_teasers. Server only; rows added by hand (supabase/ops/allow-house-teasers.sql).';

-- ---------------------------------------------------------------------------------------------
-- 2. Who may post, what is shown, and one story as the viewer reads it.
-- ---------------------------------------------------------------------------------------------
-- Who may post a story now: a signed-in account of 13 and over with a handle, not held, not deleted. No game is needed.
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
$$;
comment on function private.teaser_can_post(uuid) is 'Stories (2026-12-11): whether an account may post a story now: kind account, not deleted, 13 and over, a handle, not held. No game of its own is needed any more.';

revoke all on function private.teaser_can_post(uuid) from public, anon, authenticated;

-- The read rule, in one place: live, not removed, its files not swept, inside its 24 hours; the tagged game published and
-- not held, or no game (never a run whose game is gone); the poster not deleted, not held and with a handle; a face only
-- while the poster is 16 and over.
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
    left join public.games g on g.id = t.game
    join public.profiles p on p.id = t.user_id
    where t.id = p_id and t.status = 'live' and t.removed_at is null and t.swept_at is null
      and t.ends_at > pg_catalog.now()
      and ((t.game is null and t.source <> 'run') or (g.status = 'published' and not g.creator_hidden))
      and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null
      and (not t.has_face or coalesce(p.age_band, 'teen') = 'adult')
  )
$$;
comment on function private.teaser_visible(uuid) is 'Stories (2026-12-11): the read rule: live, not removed, not swept, inside its 24 hours; its game published and visible, or no game (a run always needs its game); the poster visible with a handle; a face only while the poster is 16 and over.';

revoke all on function private.teaser_visible(uuid) from public, anon, authenticated;

-- One visible story as the viewer reads it (@sap/shared StoryRow; the earlier fields are TeaserRow's), for one viewer
-- (null: no session); null when not visible. The best only with the "Beat my score" sticker.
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
      'mine', p_viewer is not null and t.user_id = p_viewer,
      -- Stories: a video or a photo; where it came from; the caption (only while its author is 16 and over); a photo's picture.
      'kind', case when t.source = 'photo' then 'photo' else 'video' end,
      'source', t.source,
      'caption', case when coalesce(p.age_band, 'teen') = 'adult' then t.caption end,
      'picture', case when t.source = 'photo' then t.poster end)
  from public.teasers t
  left join public.games g on g.id = t.game
  join public.profiles p on p.id = t.user_id
  where t.id = p_id and private.teaser_visible(t.id)
$$;
comment on function private.teaser_row(uuid, uuid) is 'One visible story as the viewer reads it: id, game and title (null: no game), sticker, best (with beat-my-score only), video (null for a photo), poster, face, at (live), until (24 hours later), mine; stories (2026-12-11): kind (video or photo), source, caption (only while its author is 16 and over) and picture (a photo''s key). Null when not visible.';

revoke all on function private.teaser_row(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The upload function's calls: the open (a photo, a caption, any game or none, the two limits), and a refused caption.
-- ---------------------------------------------------------------------------------------------
-- Opens a story before its pieces are stored. p_upload: {game, sticker, music, corner, mirror, consent, pieces: [{name,
-- type, bytes}], bytes, seal} and, optional, {source: 'run' | 'import' | 'photo', sound: true | false, caption}. Refused,
-- in this order: no session or no secret (42501); not a signed-in account of 13 and over with a handle, not held (42501);
-- a broken upload (22023: a source not ours, a run without its sound or without a game, a photo with a sound, a track or
-- another piece than its photo, a caption over 80 characters, a sticker or a track not ours, beat-my-score without a
-- game); a face under 16 (42501, "age"), without consent (42501, "consent") or without a corner (22023); an imported
-- video's own sound or a caption under 16 (42501, "age"); a tagged game that is not published and visible (P0002); the
-- 16th upload of a day whatever became of the others (23514 teasers_daily_opens, hint "tries"); the 6th story of a day
-- that counts (23514 teasers_daily_limit). Nothing is stored when refused.
create or replace function public.open_teaser(p_secret text, p_upload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit constant integer := 5;                        -- @sap/shared TEASERS_PER_DAY
  v_tries constant integer := 15;                       -- @sap/shared TEASER_OPENS_PER_DAY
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
  -- Part 3: where the clip came from (@sap/shared TEASER_SOURCES) and whether its own sound is kept.
  v_source text := 'run';
  v_sound boolean := true;
  -- Stories: the caption (checked by the upload function as a comment is), and the day's uploads whatever became of them.
  v_caption text;
  v_tried integer;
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
    raise exception 'open_teaser: stories are for signed-in accounts of 13 and over with a handle' using errcode = '42501';
  end if;

  -- Part 3: the clip's source and its sound, read and set aside first; the upload's other facts are checked as before.
  if p_upload is not null and jsonb_typeof(p_upload) = 'object' then
    if coalesce(jsonb_typeof(p_upload -> 'source'), 'null') not in ('null', 'string')
      or (jsonb_typeof(p_upload -> 'source') = 'string' and (p_upload ->> 'source') not in ('run', 'import', 'photo')) then
      raise exception 'open_teaser: source: run, import, photo or null' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_upload -> 'sound'), 'null') not in ('null', 'boolean') then
      raise exception 'open_teaser: sound: true, false or null' using errcode = '22023';
    end if;
    v_source := coalesce(p_upload ->> 'source', 'run');
    v_sound := coalesce(case when jsonb_typeof(p_upload -> 'sound') = 'boolean' then (p_upload -> 'sound')::boolean end, v_source = 'run');
    if v_source = 'run' and not v_sound then
      raise exception 'open_teaser: sound: a run keeps its game''s sound' using errcode = '22023';
    end if;
    -- Stories: a photo has no sound of its own.
    if v_source = 'photo' and v_sound then
      raise exception 'open_teaser: sound: a photo has none' using errcode = '22023';
    end if;
    -- Stories: the caption, as the upload function normalized it (@sap/shared TEASER_CAPTION_MAX), read and set aside.
    if coalesce(jsonb_typeof(p_upload -> 'caption'), 'null') not in ('null', 'string') then
      raise exception 'open_teaser: caption: text or null' using errcode = '22023';
    end if;
    v_caption := p_upload ->> 'caption';
    if v_caption is not null and (char_length(v_caption) not between 1 and 80 or v_caption <> btrim(v_caption)) then
      raise exception 'open_teaser: caption: 1 to 80 characters, trimmed' using errcode = '22023';
    end if;
    p_upload := p_upload - 'source' - 'sound' - 'caption';
  end if;

  -- The upload's facts (the function checked the types and the bytes; this checks them again).
  if p_upload is null or jsonb_typeof(p_upload) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_upload) k where k not in ('game', 'sticker', 'music', 'corner', 'mirror', 'consent', 'pieces', 'bytes', 'seal')) then
    raise exception 'open_teaser: the upload is {game, sticker, music, corner, mirror, consent, pieces, bytes, seal}' using errcode = '22023';
  end if;
  -- Stories: the game is optional for a video from the phone and for a photo; a run is always of a game.
  if coalesce(jsonb_typeof(p_upload -> 'game'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'game') = 'string' and (p_upload ->> 'game') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$') then
    raise exception 'open_teaser: game: a game id or null' using errcode = '22023';
  end if;
  v_game := p_upload ->> 'game';
  if v_game is null and v_source = 'run' then
    raise exception 'open_teaser: game: a run is of a game' using errcode = '22023';
  end if;
  -- No free text: the sticker and the music from the fixed lists, or none.
  if coalesce(jsonb_typeof(p_upload -> 'sticker'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'sticker') = 'string' and (p_upload ->> 'sticker') not in ('new-game', 'beat-my-score', 'update', 'coming-soon', 'devlog', 'behind-the-scenes')) then
    raise exception 'open_teaser: sticker: new-game, beat-my-score, update, coming-soon, devlog, behind-the-scenes or null' using errcode = '22023';
  end if;
  v_sticker := p_upload ->> 'sticker';
  -- Stories: a score is a score on a game (@sap/shared TEASER_GAME_STICKERS).
  if v_sticker = 'beat-my-score' and v_game is null then
    raise exception 'open_teaser: sticker: beat-my-score needs a game' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'music'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'music') = 'string' and (p_upload ->> 'music') not in ('upbeat', 'chill', 'epic', 'funky', 'retro', 'calm')) then
    raise exception 'open_teaser: music: one of the 6 tracks or null' using errcode = '22023';
  end if;
  v_music := p_upload ->> 'music';
  -- Stories: a photo has no track.
  if v_source = 'photo' and v_music is not null then
    raise exception 'open_teaser: music: a photo has none' using errcode = '22023';
  end if;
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
    -- Stories: a photo story's one piece (@sap/shared TEASER_PHOTO_RULES: a JPEG, PNG or WebP of at most 1.5 MB).
    if not (
      (v_source <> 'photo' and v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
      or (v_source <> 'photo' and v_name = 'face' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
      or (v_source = 'photo' and v_name = 'photo' and v_type in ('image/jpeg', 'image/png', 'image/webp') and v_bytes between 1 and 1572864)
    ) or v_bytes <> trunc(v_bytes) then
      raise exception 'open_teaser: pieces: % is not a piece of a teaser', v_name using errcode = '22023';
    end if;
    if v_name = 'face' then
      v_face := true;
    end if;
    v_pieces := v_pieces || jsonb_build_array(jsonb_build_object('name', v_name, 'type', v_type, 'bytes', v_bytes::integer));
  end loop;
  if not ((case when v_source = 'photo' then 'photo' else 'clip' end) = any (v_names)) then
    raise exception 'open_teaser: pieces: the clip (a photo story: the photo) is always sent' using errcode = '22023';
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
  -- Part 3: an imported video's own sound only from 16 (under 16 it is taken out: the video and our music only).
  if v_source = 'import' and v_sound and v_band <> 'adult' then
    raise exception 'open_teaser: age: a video''s own sound is for creators 16 and over' using errcode = '42501', hint = 'age';
  end if;
  -- Stories: a caption only from 16, as comments are.
  if v_caption is not null and v_band <> 'adult' then
    raise exception 'open_teaser: age: a caption is for accounts 16 and over' using errcode = '42501', hint = 'age';
  end if;

  -- The game, when one is tagged: any published, visible game (the caller's or not).
  if v_game is not null and not exists (select 1 from public.games g where g.id = v_game and g.status = 'published' and not g.creator_hidden) then
    raise exception 'open_teaser: no published game %', v_game using errcode = 'P0002';
  end if;

  -- One upload at a time per creator: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_teaser:' || v_user::text, 0));
  -- Stories: the day's uploads whatever became of them (v_tried), and the ones that count (v_count: not refused, not
  -- ended by an error; a deleted one still counts).
  select count(*), count(*) filter (where o.counted) into v_tried, v_count
  from private.teaser_opens o where o.user_id = v_user and o.at > pg_catalog.now() - interval '1 day';
  if v_tried >= v_tries then
    raise exception 'story tries: at most % uploads a day per account', v_tries
      using errcode = 'check_violation', constraint = 'teasers_daily_opens', hint = 'tries';
  end if;
  if v_count >= v_limit then
    raise exception 'teaser limit: at most % stories a day per account', v_limit
      using errcode = 'check_violation', constraint = 'teasers_daily_limit',
        hint = 'Nothing was stored; a story can be posted again tomorrow.';
  end if;

  v_id := gen_random_uuid();
  -- Each piece's place: @sap/shared teaserPieceKey(user, teaser, name).
  v_pieces := (
    select jsonb_agg(e.value || jsonb_build_object('key', 'reviews/' || v_user::text || '/teasers/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed') order by e.i)
    from jsonb_array_elements(v_pieces) with ordinality as e(value, i)
  );
  insert into public.teasers (id, user_id, game, sticker, music, has_face, status)
  values (v_id, v_user, v_game, v_sticker, v_music, v_face, 'uploading');
  -- Part 3: the clip's source and its sound on the row (the review job keeps or strips the sound by clip_sound).
  update public.teasers t set source = v_source, clip_sound = v_sound, caption = v_caption where t.id = v_id;
  insert into private.teaser_jobs (id, user_id, status, pieces, upload_bytes, seal, corner, mirror, consent_at)
  values (v_id, v_user, 'uploading', v_pieces, v_total::integer, p_upload ->> 'seal', v_corner, v_mirror, case when v_face then pg_catalog.now() end);
  insert into private.teaser_opens (teaser, user_id) values (v_id, v_user);
  return jsonb_build_object('id', v_id, 'status', 'uploading', 'pieces', v_pieces);
end;
$$;
comment on function public.open_teaser(text, jsonb) is 'Stories (2026-12-11): the upload function opens a story for the calling account (13 and over, a handle, not held; no game needed) before its sealed pieces are stored: a run of any published game, a video from the phone or a photo (one piece named photo), about any published, visible game or none; the fixed stickers and tracks; a caption of at most 80 characters from 16; a face only 16 and over with consent and a corner; at most 5 stories a day that were not refused (23514 teasers_daily_limit) and 15 uploads a day whatever became of them (23514 teasers_daily_opens, hint tries). Answers {id, status, pieces: [{name, type, bytes, key}]}. Refused without the service''s secret.';

revoke all on function public.open_teaser(text, jsonb) from public, anon;
grant execute on function public.open_teaser(text, jsonb) to authenticated;

-- The upload function's word check refused the caption of a story it had just opened (nothing is stored yet): the story
-- goes; its open stays for the 15 uploads a day and no longer counts toward the 5 stories.
create or replace function public.refuse_teaser_caption(p_secret text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'refuse_teaser_caption needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'refuse_teaser_caption: only the upload function refuses a caption' using errcode = '42501';
  end if;
  delete from public.teasers t
  where t.id = p_id and t.user_id = v_user and t.status = 'uploading' and t.caption is not null
  returning t.id into v_id;
  if v_id is null then
    raise exception 'refuse_teaser_caption: no open story % with a caption of this account', p_id using errcode = 'P0002';
  end if;
  update private.teaser_opens o set counted = false where o.teaser = v_id and o.counted;
  return jsonb_build_object('id', v_id, 'status', 'gone');
end;
$$;

comment on function public.refuse_teaser_caption(text, uuid) is 'Stories (2026-12-11): the upload function drops the calling account''s story it just opened because its caption did not pass the word check (nothing was stored): the row goes, its open stays for the 15 uploads a day and no longer counts toward the 5 stories. Refused without the service''s secret.';

revoke all on function public.refuse_teaser_caption(text, uuid) from public, anon;
grant execute on function public.refuse_teaser_caption(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The review job's finish: a photo's picture, any game or none, why it was refused, what counts.
--    (A new argument: the function is dropped and re-made; a call with the five earlier arguments still works.)
-- ---------------------------------------------------------------------------------------------
drop function if exists public.finish_teaser(text, uuid, text, text, jsonb);

-- Finishes a story the job holds (making only). live: p_media {video, poster, videoBytes, posterBytes, durationMs} for a
-- video story, {poster, posterBytes} for a photo story (its picture, at most 300 KB); the keys are this story's own; the
-- poster and the tagged game are read again (an account no longer fine or a face no longer allowed: refused, age; a game
-- no longer published: refused, game). refused: a reason of @sap/shared TEASER_REFUSALS, and p_detail {rule, at_ms,
-- score}: which rule fired, where in the video and the number (kept on the row; optional). error: reason check when none
-- is given. retry: as before (10 minutes, 1 hour, then 00:05 UTC, inside 48 hours of the posting). A story that ends
-- refused or in an error no longer counts toward the day's 5.
create or replace function public.finish_teaser(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null, p_detail jsonb default null)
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
  -- Stories: where it came from (a photo has no video); a refusal's rule, where in the video and the number.
  v_source text;
  v_rule text;
  v_rule_at integer;
  v_rule_score numeric;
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
  select t.game, t.has_face, t.created_at, t.source into v_game, v_face, v_created, v_source from public.teasers t where t.id = p_id for update;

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
      -- Stories: a story that ended in an error does not count toward the day's stories.
      update private.teaser_opens o set counted = false where o.teaser = p_id and o.counted;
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

  -- Stories: a photo story's media is its one picture, at the poster's key (@sap/shared TEASER_PHOTO_OUTPUT: 300 KB).
  if v_verdict = 'live' and v_source = 'photo' then
    if p_media is null or jsonb_typeof(p_media) <> 'object' or exists (select 1 from jsonb_object_keys(p_media) k where k not in ('poster', 'posterBytes'))
      or coalesce(jsonb_typeof(p_media -> 'poster'), '') <> 'string' or coalesce(jsonb_typeof(p_media -> 'posterBytes'), '') <> 'number' then
      raise exception 'finish_teaser: media: a photo story is {poster, posterBytes}' using errcode = '22023';
    end if;
    v_poster := p_media ->> 'poster';
    v_poster_bytes := (p_media ->> 'posterBytes')::numeric;
    if v_poster !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.webp$') then
      raise exception 'finish_teaser: media: the key is teasers/%/%.<8 hex>.webp', v_user, p_id using errcode = '22023';
    end if;
    if v_poster_bytes <> trunc(v_poster_bytes) or v_poster_bytes not between 1 and 307200 then
      raise exception 'finish_teaser: media: a picture of at most 300 KB' using errcode = '22023';
    end if;
  end if;
  if v_verdict = 'live' and v_source <> 'photo' then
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
  end if;
  if v_verdict = 'live' then
    -- The creator and the game, now.
    select p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null, false)
    into v_band, v_account
    from public.profiles p where p.id = v_user;
    if not coalesce(v_account, false) or v_band is null or v_band not in ('adult', 'teen') or (v_face and v_band <> 'adult') then
      v_verdict := 'refused';
      v_reason := 'age';
    -- Stories: any published, visible game, or none (a run is always of a game).
    elsif (v_game is null and v_source = 'run')
      or (v_game is not null and not exists (select 1 from public.games g where g.id = v_game and g.status = 'published' and not g.creator_hidden)) then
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
  -- Stories: which rule refused it, where in the video (ms) and the number, when the job says so (read leniently: a
  -- detail that does not read is left out, never an error).
  if v_verdict = 'refused' and p_detail is not null and jsonb_typeof(p_detail) = 'object'
    and jsonb_typeof(p_detail -> 'rule') = 'string' and (p_detail ->> 'rule') ~ '^[a-z][a-z, -]{0,59}$' then
    v_rule := p_detail ->> 'rule';
    -- (CASE, not AND: a value is cast only once it is known to be a number.)
    if (case when jsonb_typeof(p_detail -> 'at_ms') = 'number' then (p_detail ->> 'at_ms')::numeric between 0 and 60000 else false end) then
      v_rule_at := round((p_detail ->> 'at_ms')::numeric)::integer;
    end if;
    if (case when jsonb_typeof(p_detail -> 'score') = 'number' then (p_detail ->> 'score')::numeric between 0 and 1 else false end) then
      v_rule_score := round((p_detail ->> 'score')::numeric, 2);
    end if;
  end if;
  update private.teaser_jobs j set status = v_verdict, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  update public.teasers t set status = v_verdict, reason = v_reason, refusal_rule = v_rule, refusal_at_ms = v_rule_at, refusal_score = v_rule_score where t.id = p_id;
  -- Stories: a refused story, or one that ended in an error, does not count toward the day's stories.
  update private.teaser_opens o set counted = false where o.teaser = p_id and o.counted;
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;
comment on function public.finish_teaser(text, uuid, text, text, jsonb, jsonb) is 'The review job finishes a story it holds: live (this story''s own keys: a video and its poster, or a photo story''s one picture; the poster and the tagged game read again), refused with a reason and, optional, p_detail {rule, at_ms, score} kept on the row, or error, the seal key forgotten; or retry: waiting for its next try, or error time past 48 hours since the posting. A story that ends refused or in an error stops counting toward the 5 a day. Refused without the job''s secret.';

revoke all on function public.finish_teaser(text, uuid, text, text, jsonb, jsonb) from public;
grant execute on function public.finish_teaser(text, uuid, text, text, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The reads: the caller's own status, and the circles row (suggestions only from creators with games).
-- ---------------------------------------------------------------------------------------------
-- The maker's and Activity's read: may the caller post, 16 and over or not, the stories of the last 24 hours that count
-- and the limit (5), every upload of the last 24 hours and its limit (15), the caller's games as before (their own
-- published games; the house games for an account on the house list), now only a shortlist for the game picker (any
-- published game may be tagged), and the stories of the last 14 days with where they stand, what they are and, when
-- refused, which rule fired, where and the number.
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
    'today', (select count(*) from private.teaser_opens o where o.user_id = auth.uid() and o.counted and o.at > now() - interval '1 day'),
    'limit', 5,
    -- Stories: every upload of the day whatever became of it, and its own cap (@sap/shared TEASER_OPENS_PER_DAY).
    'opens', (select count(*) from private.teaser_opens o where o.user_id = auth.uid() and o.at > now() - interval '1 day'),
    'opens_limit', 15,
    'games', case when private.teaser_can_post(auth.uid()) then coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title) order by coalesce(g.submitted_by = auth.uid(), false) desc, g.published_at desc nulls last, g.id)
      from public.games g
      where private.teaser_may_tease(auth.uid(), g.submitted_by, g.creator_handle) and g.status = 'published' and not g.creator_hidden), '[]'::jsonb) else '[]'::jsonb end,
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'title', r.title, 'status', r.status, 'reason', r.reason, 'at', r.at,
          'kind', r.kind, 'caption', r.caption, 'rule', r.rule, 'at_ms', r.at_ms, 'score', r.score)
        order by r.created_at desc, r.id)
      from (
        select t.id, t.game, g.title,
          case when t.status in ('live', 'review') and t.ends_at <= now() then 'ended' when t.status = 'review' then 'live' else t.status end as status,
          t.reason, coalesce(t.live_at, j.finished_at, t.created_at) as at, t.created_at,
          case when t.source = 'photo' then 'photo' else 'video' end as kind, t.caption,
          t.refusal_rule as rule, t.refusal_at_ms as at_ms, t.refusal_score as score
        from public.teasers t
        left join public.games g on g.id = t.game
        left join private.teaser_jobs j on j.id = t.id
        where t.user_id = auth.uid() and t.status <> 'uploading' and t.removed_at is null
          and t.created_at > now() - interval '14 days'
        order by t.created_at desc, t.id
        limit 20
      ) r), '[]'::jsonb)
  )
$$;
comment on function public.my_teaser_status() is 'Stories (2026-12-11): {can, adult, today, limit, opens, opens_limit, games, recent}: whether the caller may post a story (no game needed), 16 and over or not, its stories of the last 24 hours that count and the limit (5), its uploads of the last 24 hours and their limit (15), its games shortlist (its own published, visible games; the house games for an account on the house list), and its stories of the last 14 days (id, game, title, status, reason, at, kind, caption, rule, at_ms, score), newest first.';

revoke all on function public.my_teaser_status() from public, anon;
grant execute on function public.my_teaser_status() to authenticated;

-- The circles row (20261210120000_teasers_more.sql's text, every line kept): the suggested creators are now only
-- creators with games.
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
  ),
  -- Part 3 (20261210120000_teasers_more.sql): a new player: no session, a guest (not an account), or an account following
  -- fewer than teaser_suggest_until_follows creators.
  newcomer as (
    select (select me.id from me) is null
      or not exists (select 1 from public.profiles p where p.id = (select me.id from me) and p.kind = 'account')
      or (select count(*) from public.follows f where f.user_id = (select me.id from me)) < private.rank_setting('teaser_suggest_until_follows') as yes
  ),
  -- Part 3: the suggested creators, for a new player only: the other creators with a live teaser (the same read rule and
  -- reports as above, the caller's own aside), neither followed nor Rising, 16 and over only (never a creator under 16 or
  -- of an unknown band: those show to their followers and on the Rising list only), ranked by their published, visible
  -- games' plays in the last teaser_suggest_days, then the newest teaser; at most teaser_suggest_max.
  suggested as (
    select x.user_id, x.handle, x.latest, x.plays
    from (
      select c.user_id, c.handle, c.latest,
        coalesce((
          select sum(h.plays)
          from public.event_hourly h
          join public.games g on g.id = h.game
          where g.submitted_by = c.user_id and g.status = 'published' and not g.creator_hidden
            and h.hour >= now() - make_interval(days => private.rank_setting('teaser_suggest_days')::integer)), 0) as plays
      from creators c
      join public.profiles p on p.id = c.user_id
      where (select n.yes from newcomer n)
        and not c.followed and c.place is null
        and coalesce(p.age_band, 'teen') = 'adult'
        -- Stories (20261211010000_stories.sql): only creators with games are suggested to strangers: a published, visible
        -- game of their own, or the house's games through the owner's list (private.house_teaser_posters).
        and (exists (select 1 from public.games o where o.submitted_by = c.user_id and o.status = 'published' and not o.creator_hidden)
          or exists (select 1 from private.house_teaser_posters a where a.user_id = c.user_id))
    ) x
    order by x.plays desc, x.latest desc, x.handle
    limit (select greatest(private.rank_setting('teaser_suggest_max')::integer, 0))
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
          'suggested', false,
          'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = s.user_id))
        order by s.tier, case when s.followed then s.latest end desc nulls last, s.place, s.handle)
      from shown s), '[]'::jsonb)
      -- Part 3: then the suggested creators (a new player's only), each with suggested true.
      || coalesce((
      select jsonb_agg(jsonb_build_object(
          'person', private.home_person(x.handle),
          'followed', false,
          'rising', false,
          'suggested', true,
          'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = x.user_id))
        order by x.plays desc, x.latest desc, x.handle)
      from suggested x), '[]'::jsonb)
  )
$$;
comment on function public.home_teasers() is 'The circles row''s read for every caller: {mine: the caller''s live stories, creators: [{person (private.home_person), followed, rising, suggested, teasers}]}: followed accounts first (newest story first), then Rising creators with a story (their order), at most 30; the read rule; never a story the caller reported; then, for a new player (no session, a guest, or fewer than teaser_suggest_until_follows follows), up to teaser_suggest_max suggested creators of 16 and over (suggested true), by their games'' plays in the last teaser_suggest_days, then the newest story. Stories (2026-12-11): only creators with games are suggested (a published, visible game of their own, or an account on private.house_teaser_posters); each story is private.teaser_row (kind, caption, picture; game and title may be null).';

revoke all on function public.home_teasers() from public;
grant execute on function public.home_teasers() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Moments: why one was refused (the same new argument, the same two answers).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.finish_moment(text, uuid, text, text, jsonb);

-- 20261210090000_moments.sql's finish_moment, every line kept, with p_detail {rule, at_ms, score} kept on a refused row.
create or replace function public.finish_moment(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null, p_detail jsonb default null)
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
  -- 2026-12-11: a refusal's rule, where in the video and the number.
  v_rule text;
  v_rule_at integer;
  v_rule_score numeric;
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
  -- 2026-12-11: which rule refused it, where in the video (ms) and the number, when the job says so (read leniently: a
  -- detail that does not read is left out, never an error).
  if v_verdict = 'refused' and p_detail is not null and jsonb_typeof(p_detail) = 'object'
    and jsonb_typeof(p_detail -> 'rule') = 'string' and (p_detail ->> 'rule') ~ '^[a-z][a-z, -]{0,59}$' then
    v_rule := p_detail ->> 'rule';
    -- (CASE, not AND: a value is cast only once it is known to be a number.)
    if (case when jsonb_typeof(p_detail -> 'at_ms') = 'number' then (p_detail ->> 'at_ms')::numeric between 0 and 60000 else false end) then
      v_rule_at := round((p_detail ->> 'at_ms')::numeric)::integer;
    end if;
    if (case when jsonb_typeof(p_detail -> 'score') = 'number' then (p_detail ->> 'score')::numeric between 0 and 1 else false end) then
      v_rule_score := round((p_detail ->> 'score')::numeric, 2);
    end if;
  end if;
  update private.moment_jobs j set status = v_verdict, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  update public.moments m set status = v_verdict, reason = v_reason, refusal_rule = v_rule, refusal_at_ms = v_rule_at, refusal_score = v_rule_score where m.id = p_id;
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;
comment on function public.finish_moment(text, uuid, text, text, jsonb, jsonb) is 'Part 6: the review job finishes a moment it holds: live (this moment''s own keys, the player and the game read again), refused with a reason and, since 2026-12-11, optional p_detail {rule, at_ms, score} kept on the row, or error, the seal key forgotten; or retry (a check of the moment failed): waiting for its next try, its seal kept, or error time past 48 hours; refused without the job''s secret.';

revoke all on function public.finish_moment(text, uuid, text, text, jsonb, jsonb) from public;
grant execute on function public.finish_moment(text, uuid, text, text, jsonb, jsonb) to anon, authenticated;

-- 20261210090000_moments.sql's my_moment_status, every line kept: each recent row also says rule, at_ms and score.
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
      select jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'title', r.title, 'status', r.status, 'reason', r.reason, 'at', r.at,
          'rule', r.rule, 'at_ms', r.at_ms, 'score', r.score)
        order by r.created_at desc, r.id)
      from (
        select m.id, m.game, g.title, case m.status when 'review' then 'live' else m.status end as status, m.reason,
          coalesce(m.live_at, j.finished_at, m.created_at) as at, m.created_at,
          m.refusal_rule as rule, m.refusal_at_ms as at_ms, m.refusal_score as score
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
comment on function public.my_moment_status(text, double precision) is 'Part 6: {today, limit, claim, recent}: the caller''s moments opened in 24 hours, the daily limit, the claim for that game and score (kind and caption, or null), and its moments of the last 14 days (id, game, title, status, reason, at; since 2026-12-11 rule, at_ms and score of a refusal), newest first.';

revoke all on function public.my_moment_status(text, double precision) from public, anon;
grant execute on function public.my_moment_status(text, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The owner's queue: the caption and the source of each story waiting.
-- ---------------------------------------------------------------------------------------------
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
  q.notes,
  -- Stories: the caption and where the story came from (new columns go last: a view's columns cannot move).
  t.caption,
  t.source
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
comment on view private.teaser_review_queue is 'Stories pulled into review or with open reports, oldest report first; private.restore_teaser or private.remove_teaser decides. Since 2026-12-11 with the story''s caption and source (a photo''s picture is its poster). SQL editor only.';

revoke all on table private.teaser_review_queue from public, anon, authenticated;

notify pgrst, 'reload schema';
