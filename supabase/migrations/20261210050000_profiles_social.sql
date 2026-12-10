-- The Instagram-style profile (the owner's requests of 2026-12-09: "a profile like Instagram": a photo, a name and a bio on a
-- player's page, the counts, a verified badge given by hand, the player's trophies). What a player's page carries, and the
-- only ways it is written:
--
--   1. public.profiles.photo: the key of the player's own picture in the media bucket (photos/<own id>/<sha256>.webp or .png),
--      set only through set_profile_photo with an APPROVED screening of that very key by that player (public.photo_checks:
--      the photo check function, apps/api photoCheck.ts, which screens adults' pictures only). 16 and over only.
--      set_profile_photo and clear_profile_photo answer the key they replaced (was); the app then asks the photo function to
--      delete that one picture (DELETE /api/photos/<name>), which first asks public.photo_in_use (the profile photo, or a
--      picture in one of the player's games: kept).
--   2. public.profiles.display_name: a name of 1 to 30 characters on one line, tidy, no control character. 16 and over only.
--   3. public.profiles.bio: 1 to 150 characters on at most four lines, tidy. Everyone (13 to 15 too).
--      The name and the bio are written ONLY by the profile function (apps/api profileText.ts) through open_profile_text and
--      close_profile_text with the service's secret, after the word list and the model passed them (the comments' path:
--      20261123010000_comments.sql). No client can write them (the column grants stay kind, age_band, deleted_at).
--   4. public.profiles.verified: the badge, false by default, given and taken by the owner only: private.set_verified(handle,
--      on), in the SQL editor.
--   5. private.guard_profile: as before (a client cannot lift a teen band), and a band that is not adult (a teen, or unknown)
--      keeps no photo and no name: they are cleared on the update that makes it so; a new photo needs its approved screening.
--   6. public.creators: the four public fields as before, then (at the end) photo and display_name for adults only, bio,
--      verified. Nothing else about a player. Since the owner's player-fame decision (2026-12-09) EVERY player with a handle
--      (not deleted, creator_status 'visible') is listed, not only players with a published game: a record or crown holder
--      who never made a game has a page too.
--   7. public.creator_page: every key as before (the old clients read them unchanged), and photo and display_name (adults),
--      bio, verified, games_count, follower_count and following_count (adults: real numbers from 0; plays and the old
--      followers still wait for counts_min), the games they hold the all-time best on (records; adults and the house only)
--      and their trophies (player_trophies, 20261210030000_weekly_crowns.sql). A page for every listed handle, games or not.
--   8. public.my_profile(): the signed-in player's own page as the profile reads it (with or without a published game);
--      `page` is whether its public page shows (a handle, not held).
--  8b. private.record_holder: `page` is true for every holder it names (each has a page now), so the best's and the crown's
--      pills offer the holder's page.
--   9. public.delete_my_data: 20261210030000_weekly_crowns.sql's, and the photo, the name, the bio, the badge and the text checks.
--
-- The picture in the bucket: removing the photo clears the key only; the picture stays at its address until Delete my data
-- (the app calls DELETE /api/photos first, which takes every picture of the player).
--
-- NOT APPLIED: it goes up with the owner's go. Trial order on a branch: records_counts, comments_social, weekly_crowns,
-- game_descriptions, then this one (supabase/tests/profiles_social.sql). The app copes without it: no photo, name or bio,
-- the page as before (apps/web/src/supabase/profileSource.ts reads my_profile only when it answers).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The columns and their shapes.
-- ---------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists photo text;
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists verified boolean not null default false;

alter table public.profiles drop constraint if exists profiles_photo_key;
alter table public.profiles add constraint profiles_photo_key
  check (photo is null or photo ~ ('^photos/' || id::text || '/[0-9a-f]{64}\.(webp|png)$'));

-- One line, tidy: no space at either end, no run of spaces, no control character.
alter table public.profiles drop constraint if exists profiles_display_name_shape;
alter table public.profiles add constraint profiles_display_name_shape
  check (display_name is null or (char_length(display_name) between 1 and 30 and display_name = btrim(display_name)
    and display_name !~ '[[:space:]]{2}' and display_name !~ '[[:cntrl:]]'));

-- At most four lines (three line breaks), tidy: no blank line, no space at either end of a line, no control character but the line break.
alter table public.profiles drop constraint if exists profiles_bio_shape;
alter table public.profiles add constraint profiles_bio_shape
  check (bio is null or (char_length(bio) between 1 and 150
    and char_length(bio) - char_length(replace(bio, E'\n', '')) <= 3
    and bio = btrim(bio, E' \n') and bio !~ E'\n\n' and bio !~ E' \n|\n ' and bio !~ '  '
    and replace(bio, E'\n', '') !~ '[[:cntrl:]]'));

-- Under 16, or a band not known: no photo and no name (the guard clears them first).
alter table public.profiles drop constraint if exists profiles_adult_face;
alter table public.profiles add constraint profiles_adult_face
  check (coalesce(age_band, 'teen') = 'adult' or (photo is null and display_name is null));

comment on column public.profiles.photo is '2026-12-09: the profile photo, the key of the player''s own screened picture (photos/<id>/<sha256>.<ext>), set by set_profile_photo only; 16 and over.';
comment on column public.profiles.display_name is '2026-12-09: the name on the player''s page (1 to 30 characters), written by the profile function only (close_profile_text); 16 and over.';
comment on column public.profiles.bio is '2026-12-09: the bio on the player''s page (1 to 150 characters, at most four lines), written by the profile function only (close_profile_text); everyone.';
comment on column public.profiles.verified is '2026-12-09: the verified badge, given and taken by the owner only (private.set_verified).';

-- ---------------------------------------------------------------------------------------------
-- 2. The guard: a teen band stays teen (as before); no photo or name unless adult; a photo only with its approved check.
-- ---------------------------------------------------------------------------------------------
create or replace function private.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.age_band = 'teen' and new.age_band is distinct from 'teen' and current_user in ('anon', 'authenticated') then
    raise exception 'profiles: a teen age band stays teen' using errcode = 'check_violation';
  end if;
  -- 2026-12-09: a band that is not adult (a teen, or unknown: delete_my_data clears it) keeps no photo and no name.
  if coalesce(new.age_band, 'teen') <> 'adult' then
    new.photo := null;
    new.display_name := null;
  end if;
  if new.photo is not null and new.photo is distinct from old.photo and not exists (
    select 1 from public.photo_checks c where c.user_id = new.id and c.key = new.photo and c.verdict = 'approved'
  ) then
    raise exception 'profiles: a photo needs an approved check of that picture' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

revoke all on function private.guard_profile() from public, anon, authenticated;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile();

-- ---------------------------------------------------------------------------------------------
-- 3. The photo: set from an approved check of the caller's own picture; removed by the caller.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_profile_photo(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_was text;
begin
  if v_user is null or v_anonymous then
    raise exception 'set_profile_photo needs a signed-in account' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null and p.age_band = 'adult') then
    raise exception 'set_profile_photo: a profile photo is for accounts of 16 and over' using errcode = '42501';
  end if;
  if p_key is null or p_key !~ ('^photos/' || v_user::text || '/[0-9a-f]{64}\.(webp|png)$') then
    raise exception 'set_profile_photo: not a picture of yours' using errcode = '22023';
  end if;
  if not exists (select 1 from public.photo_checks c where c.user_id = v_user and c.key = p_key and c.verdict = 'approved') then
    raise exception 'set_profile_photo: no approved check of that picture' using errcode = 'P0002';
  end if;
  select p.photo into v_was from public.profiles p where p.id = v_user;
  update public.profiles p set photo = p_key where p.id = v_user;
  -- was: the photo it replaced (the app then deletes that picture: DELETE /api/photos/<name>).
  return jsonb_build_object('photo', p_key, 'was', v_was);
end;
$$;

comment on function public.set_profile_photo(text) is '2026-12-09: the caller''s profile photo, from an approved screening of its own picture (photo_checks); accounts of 16 and over only. Answers the new key and the one it replaced (was).';

revoke all on function public.set_profile_photo(text) from public, anon;
grant execute on function public.set_profile_photo(text) to authenticated;

create or replace function public.clear_profile_photo()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_was text;
begin
  if v_user is null then
    raise exception 'clear_profile_photo needs a signed-in user' using errcode = '42501';
  end if;
  select p.photo into v_was from public.profiles p where p.id = v_user;
  update public.profiles p set photo = null where p.id = v_user and p.photo is not null;
  return jsonb_build_object('photo', null, 'was', v_was);
end;
$$;

comment on function public.clear_profile_photo() is '2026-12-09: removes the caller''s profile photo and answers the key it removed (was); the app then deletes that picture from the bucket (DELETE /api/photos/<name>, which asks photo_in_use first).';

revoke all on function public.clear_profile_photo() from public, anon;
grant execute on function public.clear_profile_photo() to authenticated;

-- Whether one of the caller's pictures is still in use, before the photo function deletes it from the bucket: its
-- profile photo, or a picture in one of its games (the engine's games named theirs in definition.assets).
create or replace function public.photo_in_use(p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'photo_in_use needs a signed-in user' using errcode = '42501';
  end if;
  if p_key is null or p_key !~ ('^photos/' || v_user::text || '/[0-9a-f]{64}\.(webp|png)$') then
    raise exception 'photo_in_use: not a picture of yours' using errcode = '22023';
  end if;
  return exists (select 1 from public.profiles p where p.id = v_user and p.photo = p_key)
    or exists (
      select 1
      from public.games g
      cross join lateral jsonb_each_text(case when jsonb_typeof(g.definition -> 'assets') = 'object' then g.definition -> 'assets' else '{}'::jsonb end) a
      where g.submitted_by = v_user and a.value = p_key
    );
end;
$$;

comment on function public.photo_in_use(text) is '2026-12-09: whether the caller''s own picture (photos/<id>/...) is its profile photo or in one of its games; the photo function deletes a single picture only when not.';

revoke all on function public.photo_in_use(text) from public, anon;
grant execute on function public.photo_in_use(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The name and the bio: the profile function's two calls (the service's secret), the daily limit.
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
    when 'comment_likes_per_day' then 300 -- 2026-12-09, comments like Instagram: comment likes one account may give in 24 hours (likes it took back do not count)
    when 'profile_texts_per_day' then 20  -- 2026-12-09, the Instagram-style profile: saves of the name and bio one account may make in 24 hours (refused ones count)
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6, v1.2 step 1, the merge, 2026-12-09): the pull thresholds, the daily report, submission, picture-check, build-upload, comment, comment-report, publish, review, comment-like and profile-text limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- Each save of the name and bio: opened before the filter runs (the daily limit), closed with its verdict. No text is kept
-- here: a passed save writes the profile, a refused one keeps what was flagged.
create table if not exists private.profile_text_checks (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  verdict text not null default 'pending' check (verdict in ('pending', 'passed', 'refused', 'error')),
  flags text[] not null default '{}' check (flags <@ array['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain']::text[]),
  model text check (model is null or char_length(model) <= 100),
  created_at timestamptz not null default now(),
  checked_at timestamptz
);

comment on table private.profile_text_checks is '2026-12-09: one row per save of a profile''s name and bio (written by open_profile_text and close_profile_text only): the verdict and what was flagged, never the text. Read by nobody but the owner.';

create index if not exists profile_text_checks_user_at_idx on private.profile_text_checks (user_id, created_at desc);

alter table private.profile_text_checks enable row level security;
revoke all on table private.profile_text_checks from public, anon, authenticated;

-- The shapes of the columns, for the two calls (a null is no name or no bio).
create or replace function private.profile_texts_ok(p_name text, p_bio text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_name is null or (char_length(p_name) between 1 and 30 and p_name = btrim(p_name)
      and p_name !~ '[[:space:]]{2}' and p_name !~ '[[:cntrl:]]'))
    and (p_bio is null or (char_length(p_bio) between 1 and 150
      and char_length(p_bio) - char_length(replace(p_bio, E'\n', '')) <= 3
      and p_bio = btrim(p_bio, E' \n') and p_bio !~ E'\n\n' and p_bio !~ E' \n|\n ' and p_bio !~ '  '
      and replace(p_bio, E'\n', '') !~ '[[:cntrl:]]'));
$$;

revoke all on function private.profile_texts_ok(text, text) from public, anon, authenticated;

-- Opens a save for the calling account (an account with its own session, not deleted; a name only at 16 and over) before
-- the filter runs; refused without the service's secret; at most profile_texts_per_day a day. Answers {id}.
create or replace function public.open_profile_text(p_secret text, p_name text default null, p_bio text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_band text;
  v_count integer;
  v_id bigint;
begin
  if v_user is null then
    raise exception 'open_profile_text needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_profile_text: only the profile function saves a name or a bio' using errcode = '42501';
  end if;
  select p.age_band into v_band from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null;
  if not found or v_anonymous then
    raise exception 'open_profile_text: a name or a bio is for accounts' using errcode = '42501';
  end if;
  if nullif(p_name, '') is not null and coalesce(v_band, 'teen') <> 'adult' then
    raise exception 'open_profile_text: a name is for accounts of 16 and over' using errcode = '42501';
  end if;
  if not private.profile_texts_ok(nullif(p_name, ''), nullif(p_bio, '')) then
    raise exception 'open_profile_text: name (1 to 30 characters, one line) or bio (1 to 150 characters, four lines)' using errcode = '22023';
  end if;
  -- One save at a time per player, so the count below holds.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('profile_text:' || v_user::text, 0));
  select count(*) into v_count from private.profile_text_checks c where c.user_id = v_user and c.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= private.moderation_setting('profile_texts_per_day') then
    raise exception 'profile text limit: at most % saves a day per player', private.moderation_setting('profile_texts_per_day')::integer using errcode = 'check_violation';
  end if;
  insert into private.profile_text_checks (user_id) values (v_user) returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

comment on function public.open_profile_text(text, text, text) is '2026-12-09: the profile function opens a save of the caller''s name and bio before its filter runs (an account; a name at 16 and over; the shapes; at most profile_texts_per_day a day); refused without the service''s secret.';

revoke all on function public.open_profile_text(text, text, text) from public, anon;
grant execute on function public.open_profile_text(text, text, text) to authenticated;

-- Closes the caller's open save with the filter's verdict: passed writes the name and the bio (null or '' clears one; the
-- caller and the shapes are checked again); refused keeps what was flagged and never the text; error keeps nothing.
-- Answers {id, verdict, display_name, bio}.
create or replace function public.close_profile_text(p_secret text, p_id bigint, p_verdict text, p_name text default null, p_bio text default null, p_flags text[] default '{}', p_model text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_band text;
  v_name text := nullif(p_name, '');
  v_bio text := nullif(p_bio, '');
begin
  if v_user is null then
    raise exception 'close_profile_text needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_profile_text: only the profile function saves a name or a bio' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('passed', 'refused', 'error') then
    raise exception 'close_profile_text: unknown verdict %', p_verdict using errcode = '22023';
  end if;
  if p_flags is null or not (p_flags <@ array['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain']::text[]) then
    raise exception 'close_profile_text: unknown flag in %', p_flags using errcode = '22023';
  end if;
  if (p_verdict = 'refused') <> (cardinality(p_flags) > 0) then
    raise exception 'close_profile_text: a refusal names what was flagged, nothing else does' using errcode = '22023';
  end if;
  if not exists (select 1 from private.profile_text_checks c where c.id = p_id and c.user_id = v_user and c.verdict = 'pending') then
    raise exception 'close_profile_text: no open save %', p_id using errcode = 'P0002';
  end if;
  if p_verdict = 'passed' then
    select p.age_band into v_band from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null;
    if not found or v_anonymous or (v_name is not null and coalesce(v_band, 'teen') <> 'adult') then
      raise exception 'close_profile_text: not open to this player' using errcode = '42501';
    end if;
    if not private.profile_texts_ok(v_name, v_bio) then
      raise exception 'close_profile_text: name (1 to 30 characters, one line) or bio (1 to 150 characters, four lines)' using errcode = '22023';
    end if;
    update public.profiles p set display_name = v_name, bio = v_bio where p.id = v_user;
    update private.profile_text_checks c
    set verdict = 'passed', model = p_model, checked_at = pg_catalog.now()
    where c.id = p_id and c.user_id = v_user and c.verdict = 'pending';
    return jsonb_build_object('id', p_id, 'verdict', 'passed', 'display_name', v_name, 'bio', v_bio);
  end if;
  update private.profile_text_checks c
  set verdict = p_verdict, flags = p_flags, model = p_model, checked_at = pg_catalog.now()
  where c.id = p_id and c.user_id = v_user and c.verdict = 'pending';
  return jsonb_build_object('id', p_id, 'verdict', p_verdict);
end;
$$;

comment on function public.close_profile_text(text, bigint, text, text, text, text[], text) is '2026-12-09: the profile function closes the caller''s open save: passed writes the name (16 and over) and the bio, refused keeps the flags only, error nothing; refused without the service''s secret.';

revoke all on function public.close_profile_text(text, bigint, text, text, text, text[], text) from public, anon;
grant execute on function public.close_profile_text(text, bigint, text, text, text, text[], text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The badge: the owner's alone, in the SQL editor: select private.set_verified('sam_plays', true);
-- ---------------------------------------------------------------------------------------------
create or replace function private.set_verified(p_handle text, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handle text;
begin
  update public.profiles p set verified = coalesce(p_on, false)
  where p.handle = p_handle and p.deleted_at is null
  returning p.handle into v_handle;
  if v_handle is null then
    raise exception 'set_verified: no account has the handle %', p_handle using errcode = 'P0002';
  end if;
  return jsonb_build_object('handle', v_handle, 'verified', coalesce(p_on, false));
end;
$$;

comment on function private.set_verified(text, boolean) is '2026-12-09: the owner gives (true) or takes (false) a player''s verified badge by handle. SQL editor only.';

revoke all on function private.set_verified(text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The public creator fields: as before, then photo and name (adults), bio, verified at the end.
-- ---------------------------------------------------------------------------------------------
create or replace view public.creators with (security_invoker = false) as
select h.handle, h.name, h.avatar, true as house, null::text as photo, null::text as display_name, null::text as bio, false as verified
from private.house_creators h
union all
select p.handle, p.handle as name, p.avatar, false as house,
  case when p.age_band = 'adult' then p.photo end as photo,
  case when p.age_band = 'adult' then p.display_name end as display_name,
  p.bio, p.verified
from public.profiles p
where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible';

comment on view public.creators is 'v1.1 step 3: the public creator fields (handle, name, avatar, house) of the house account and of players; 2026-12-09: then photo and display_name (16 and over only), bio and verified, and every player with a handle (not deleted, not held), a published game or not. Nothing else about a player.';

revoke all on table public.creators from public, anon, authenticated;
grant select on table public.creators to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The creator page: 20261127040000_creator_activity.sql's, and the profile's fields.
-- ---------------------------------------------------------------------------------------------
create or replace function public.creator_page(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_min integer := private.counts_min();
  v_id uuid;
  v_name text;
  v_avatar text;
  v_photo text;
  v_display text;
  v_bio text;
  v_verified boolean := false;
  v_house boolean := false;
  v_counts boolean := true;
  v_games jsonb;
  v_plays bigint;
  v_followers bigint;
  v_following bigint;
  v_remixes bigint := 0;
  v_records jsonb := '[]'::jsonb;
begin
  if p_handle is null or p_handle !~ '^[a-z0-9_]{3,20}$' then
    return null;
  end if;
  select h.name, h.avatar into v_name, v_avatar from private.house_creators h where h.handle = p_handle;
  if found then
    v_house := true;
  else
    select p.id, p.handle, p.avatar, coalesce(p.age_band, 'teen') = 'adult', p.photo, p.display_name, p.bio, p.verified
    into v_id, v_name, v_avatar, v_counts, v_photo, v_display, v_bio, v_verified
    from public.profiles p
    where p.handle = p_handle and p.deleted_at is null and p.creator_status = 'visible';
    if not found then
      return null;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'source', g.source, 'template', g.template) order by g.created_at desc, g.id), '[]'::jsonb)
  into v_games
  from public.games g
  where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden;
  -- 2026-12-09 (the owner's player-fame decision): a player with a handle has a page, a published game or not.
  if v_counts then
    select coalesce(sum(h.plays), 0) into v_plays
    from public.event_hourly h
    join public.games g on g.id = h.game
    where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden;
    select count(*) into v_followers
    from public.follows f
    join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
    where f.creator = p_handle;
    -- v2.0 step 30: the published games that remix one of this creator's anywhere in their chain of credit (never the
    -- creator's own remixes of their own games).
    select count(*) into v_remixes
    from public.games r
    where r.status = 'published' and r.source = 'engine' and not r.creator_hidden
      and r.creator_handle is distinct from p_handle
      and jsonb_typeof(r.definition -> 'remix') = 'object'
      and exists (
        select 1 from public.games g
        where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden
          and r.definition #> '{remix,chain}' @> jsonb_build_array(jsonb_build_object('id', g.id))
      );
    -- 2026-12-09: whom the player follows (an adult's page).
    if not v_house then
      select count(*) into v_following from public.follows f where f.user_id = v_id;
    end if;
  end if;
  -- 2026-12-09: the games whose all-time best the player holds now (records_for's: past the gate, not hidden), newest first.
  -- 16 and over only: a teen's page is the handle, the drawn avatar, the bio, the trophies and the games.
  if v_house then
    v_records := '[]'::jsonb;
  elsif not v_counts then
    v_records := null;
  else
    select coalesce(jsonb_agg(jsonb_build_object('game', g.id, 'title', g.title, 'score', r.score) order by r.at desc, g.id), '[]'::jsonb)
    into v_records
    from public.game_records r
    join public.games g on g.id = r.game
    where r.user_id = v_id and r.hidden_at is null and private.record_gate(r.game);
  end if;
  return jsonb_build_object(
    'handle', p_handle,
    'name', v_name,
    'avatar', v_avatar,
    'house', v_house,
    'games', v_games,
    'plays', case when v_counts and v_plays >= v_min then v_plays end,
    'followers', case when v_counts and v_followers >= v_min then v_followers end,
    'remixes', case when v_counts and v_plays >= v_min then v_remixes end,
    'following', v_user is not null and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = p_handle),
    -- 2026-12-09, the Instagram-style page: a photo and a name only at 16 and over; the bio for everyone; the owner's badge.
    'photo', case when v_counts and not v_house then v_photo end,
    'display_name', case when v_counts and not v_house then v_display end,
    'bio', v_bio,
    'verified', coalesce(v_verified, false),
    'games_count', jsonb_array_length(v_games),
    'follower_count', case when v_counts then v_followers end,
    'following_count', case when v_counts and not v_house then v_following end,
    'records', v_records,
    'trophies', case when not v_house then public.player_trophies(p_handle) end
  );
end;
$$;

comment on function public.creator_page(text) is 'v1.1 step 3: a creator''s public page (fields, published games, plays and followers from counts_min, never for a teen), and whether the caller follows. v2.0 step 30: remixes. 2026-12-09: photo and display_name (16 and over), bio, verified, games_count, follower_count and following_count (adults, from 0), the all-time bests held (records; adults), the trophies; every player with a handle has one, a published game or not. Null for a handle nobody holds, a deleted or held player.';

revoke all on function public.creator_page(text) from public;
grant execute on function public.creator_page(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. The signed-in player's own page, with or without a published game.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_handle text;
  v_avatar text;
  v_adult boolean;
  v_photo text;
  v_display text;
  v_bio text;
  v_verified boolean;
  v_status text;
  v_games jsonb;
  v_followers bigint;
  v_following bigint;
begin
  if v_user is null then
    raise exception 'my_profile needs a signed-in user' using errcode = '42501';
  end if;
  select p.handle, p.avatar, coalesce(p.age_band, 'teen') = 'adult', p.photo, p.display_name, p.bio, p.verified, p.creator_status
  into v_handle, v_avatar, v_adult, v_photo, v_display, v_bio, v_verified, v_status
  from public.profiles p
  where p.id = v_user and p.deleted_at is null;
  if not found then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'source', g.source, 'template', g.template) order by g.created_at desc, g.id), '[]'::jsonb)
  into v_games
  from public.games g
  where g.submitted_by = v_user and g.status = 'published' and not g.creator_hidden;
  -- The counts by the pages' teen rule: an adult's only.
  if v_adult then
    if v_handle is not null then
      select count(*) into v_followers
      from public.follows f
      join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
      where f.creator = v_handle;
    else
      v_followers := 0;
    end if;
    select count(*) into v_following from public.follows f where f.user_id = v_user;
  end if;
  return jsonb_build_object(
    'handle', v_handle,
    'avatar', v_avatar,
    'adult', v_adult,
    'photo', case when v_adult then v_photo end,
    'display_name', case when v_adult then v_display end,
    'bio', v_bio,
    'verified', coalesce(v_verified, false),
    'games', v_games,
    'games_count', jsonb_array_length(v_games),
    'follower_count', v_followers,
    'following_count', v_following,
    'page', v_handle is not null and v_status = 'visible',
    'trophies', case when v_handle is not null then public.player_trophies(v_handle) end
  );
end;
$$;

comment on function public.my_profile() is '2026-12-09: the signed-in caller''s own page as the profile reads it: handle, avatar, whether adult, photo and display_name (adults), bio, verified, its published games, follower and following counts (adults), whether its public page shows (a handle, not held), its trophies. Null for a deleted account.';

revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8b. The holder of a best or a crown: every holder named has a page now (20261210010000_records_counts.sql's, page true).
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_holder(p_user uuid)
returns table (handle text, avatar text, page boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.avatar, true
  from public.profiles p
  where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
$$;

comment on function private.record_holder(uuid) is 'The owner''s feedback of 2026-12-09: a best score''s holder as every player may read them: the handle of any account that picked one (not deleted, not held or removed by creator reports), its library avatar, and page: true (since the player-fame decision of 2026-12-09 every such player has a public page). No row: "a player".';

revoke all on function private.record_holder(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Delete my data: 20261210030000_weekly_crowns.sql's, plus the photo, the name, the bio, the badge and the text checks.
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
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records, 'comment_likes', v_comment_likes, 'pins', v_pins, 'weeks', v_weeks
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
