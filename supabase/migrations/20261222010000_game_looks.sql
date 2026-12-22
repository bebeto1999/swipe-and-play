-- A game's looks, chosen by its creator (the owner, 2026-12-22: "a game in a creator page should show a screenshot (a
-- custom one) instead of displaying the name. If the user don't add a screenshot there the name is displayed"; "the sound
-- is added by the creator before published, we also propose some default sounds").
--
--   1. public.games: cover (the creator's own screenshot: the key of a picture of theirs the photo check approved,
--      photos/<id>/<sha256>.<ext>) and preview_song (the song under the card until Play, one of our six). Readable by
--      players, as the rest of a published game's row. Both null: the game's preview picture or its name, and a song the
--      app picks.
--   2. private.is_preview_song: the songs' ids (@sap/shared preview.ts PREVIEW_MUSIC).
--   3. private.review_game_issue: 20261216020000_remix.sql's, copied whole; the listing may carry `song`, checked.
--   4. public.finish_review: 20261216020000_remix.sql's, copied whole; a new game and an update take the listing's song.
--      An update never touches the screenshot.
--   5. public.set_my_game_cover(game, key or null): the caller's own Studio game, an approved check of the caller's own
--      picture; answers the key it replaced (was), which the app then deletes (DELETE /api/photos/<name>).
--   6. public.my_game_looks(): each of the caller's Studio games with its screenshot and its preview's picture.
--   7. public.photo_in_use: 20261210050000_profiles_social.sql's, copied whole; a game's screenshot counts as in use.
--   8. private.clear_covers_of_teens, the trigger profiles_clear_covers: a profile that stops being 16 and over (a band
--      corrected, or the player's data deleted) keeps no screenshot, as it keeps no profile photo.
--   9. private.clear_game_cover(game): the owner takes a screenshot off (SQL editor only).
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the review job and the web deploy. Either order is safe: the job
-- sends the listing again without `song` while this file is not there, and the app reads the older columns.
-- The test: supabase/tests/game_looks.sql.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1 and 2. The columns, and the songs.
-- ---------------------------------------------------------------------------------------------
create or replace function private.is_preview_song(p_song text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_song = any (array['upbeat', 'chill', 'epic', 'funky', 'retro', 'calm']), false);
$$;

comment on function private.is_preview_song(text) is '2026-12-22: whether it is the id of one of our six songs (@sap/shared preview.ts PREVIEW_MUSIC).';

revoke all on function private.is_preview_song(text) from public, anon, authenticated;

alter table public.games add column if not exists cover text;
alter table public.games add column if not exists preview_song text;
alter table public.games drop constraint if exists games_cover_shape;
alter table public.games add constraint games_cover_shape check (cover is null or cover ~ '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$');
alter table public.games drop constraint if exists games_preview_song_known;
alter table public.games add constraint games_preview_song_known check (preview_song is null or preview_song in ('upbeat', 'chill', 'epic', 'funky', 'retro', 'calm'));

comment on column public.games.cover is '2026-12-22: the creator''s own screenshot for the game''s tile, the key of their screened picture (photos/<id>/<sha256>.<ext>), set by set_my_game_cover only; null: the preview''s picture, else the name.';
comment on column public.games.preview_song is '2026-12-22: the song under the game''s card until Play (a PREVIEW_MUSIC id), its creator''s pick, written by finish_review; null: the app picks one.';

grant select (cover, preview_song) on table public.games to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The listing's check.
-- ---------------------------------------------------------------------------------------------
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
  v_description text;
begin
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    return 'the game is not a JSON object';
  end if;
  if octet_length(p_game::text) > 4096 then
    return 'the game is over 4 KB';
  end if;
  for v_key in select jsonb_object_keys(p_game) loop
    if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode', 'description', 'song', 'remix'])) then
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
  if p_game ? 'description' and jsonb_typeof(p_game -> 'description') <> 'null' then
    if jsonb_typeof(p_game -> 'description') <> 'string' then
      return 'description: 1 to 120 characters on at most 2 lines';
    end if;
    v_description := p_game ->> 'description';
    if char_length(v_description) not between 1 and 120
      or char_length(v_description) - char_length(replace(v_description, E'\n', '')) > 1
      or replace(v_description, E'\n', '') ~ '[[:cntrl:]]' or v_description ~ '[\u0080-\u009f]'
      or v_description ~ '(^|\n)[[:space:]]' or v_description ~ '[[:space:]]($|\n)' or v_description ~ '[[:space:]]{2}' then
      return 'description: 1 to 120 characters on at most 2 lines';
    end if;
  end if;
  -- 2026-12-22: the song under the card, one of ours.
  if p_game ? 'song' and jsonb_typeof(p_game -> 'song') <> 'null' and (jsonb_typeof(p_game -> 'song') <> 'string' or not private.is_preview_song(p_game ->> 'song')) then
    return 'song: one of our songs';
  end if;
  -- 2026-12-16 (Remix): a remix's credit and its player's additions.
  if p_game ? 'remix' then
    return private.review_remix_issue(p_game -> 'remix');
  end if;
  return null;
end;
$$;

comment on function private.review_game_issue(jsonb) is 'The merge, step 7: the first thing wrong with a published studio game''s listing (title, moods, length, category, handleMode; 2026-12-09: description; 2026-12-16: remix; 2026-12-22: song), or null.';

revoke all on function private.review_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The review job finishes a review (20261216020000_remix.sql's, with the song).
-- ---------------------------------------------------------------------------------------------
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
  -- 2026-12-14 (game updates).
  v_replaces text;
  v_build text;
  v_live_status text;
  v_updated boolean := false;
  v_stale jsonb := '[]'::jsonb;
  -- 2026-12-16 (Remix).
  v_remix jsonb;
  v_of text;
  v_of_status text;
  v_of_remix jsonb;
  v_of_root text;
  v_named text;
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_review: only the review job finishes a review' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('published', 'refused', 'error') then
    raise exception 'finish_review: unknown verdict % (published, refused, error)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select r.user_id, r.status, r.replaces into v_user, v_status, v_replaces from public.reviews r where r.id = p_id for update;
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
    v_issue := private.review_game_issue(case when jsonb_typeof(p_game) = 'object' then p_game - 'readiness' else p_game end);
    if v_issue is not null then
      raise exception 'finish_review: game: %', v_issue using errcode = '22023';
    end if;
    v_title := btrim(p_game ->> 'title');
    if jsonb_typeof(p_game -> 'remix') = 'object' then
      v_remix := (p_game -> 'remix') - 'of';
      v_of := p_game #>> '{remix,of}';
    end if;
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
    elsif v_remix is not null and (substring(v_title from ' with @([a-z0-9_]{3,20})$')) is distinct from v_handle
      and v_title ~ ' with @[a-z0-9_]{3,20}$' then
      -- 2026-12-16 (Remix): a remix's name may end with " with @<the remixer's own handle>", never anybody else's.
      v_verdict := 'refused';
      v_reasons := '[{"reason":"title"}]'::jsonb;
    else
      -- Where the job put this build: games/<v_build>/ in the bucket, served at /u/<v_build>/ (@sap/shared studioGameId).
      v_build := 'u-' || left(replace(p_id::text, '-', ''), 12);
      -- 2026-12-14: the game this build updates, as it is now (locked until the end of this call).
      if v_replaces is not null then
        select g.status into v_live_status
        from public.games g
        where g.id = v_replaces and g.source = 'submitted' and g.submitted_by = v_user
        for update;
      end if;
      if v_live_status is not null and v_live_status <> 'published' then
        -- Still theirs, but held or taken down since the upload: not updated, and not put up as a new game either.
        v_verdict := 'refused';
        v_reasons := '[{"reason":"build","text":"The game this would update is not in the feed right now, so it was not updated."}]'::jsonb;
      elsif v_live_status = 'published' then
        v_game := v_replaces;
        update public.games g
        set title = v_title,
          category = p_game ->> 'category',
          moods = array(select jsonb_array_elements_text(p_game -> 'moods')),
          length = p_game ->> 'length',
          handle_mode = coalesce((p_game ->> 'handleMode')::boolean, false),
          readiness = private.review_readiness(p_game -> 'readiness'),
          description = case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end,
          -- 2026-12-22: the song its creator picked now (none: the feed picks one).
          preview_song = case when jsonb_typeof(p_game -> 'song') = 'string' then p_game ->> 'song' end,
          -- 2026-12-16 (Remix): an update of a remix carries the player's new additions; what it was made from never
          -- changes, and a game that is not a remix never becomes one.
          remix = case when g.remix is not null and v_remix is not null then v_remix else g.remix end,
          build_url = '/u/' || v_build || '/',
          updated_at = v_at
        where g.id = v_game;
        v_updated := true;
        -- This game's earlier builds that a newer one replaced more than an hour ago (the newest 20): the job deletes
        -- their files. Never this review's build, and never the one that was live until now (nothing newer than it is
        -- an hour old): an app that read the game a moment ago still plays that address.
        select coalesce(jsonb_agg(s.build), '[]'::jsonb) into v_stale
        from (
          select 'u-' || left(replace(r.id::text, '-', ''), 12) as build
          from public.reviews r
          where r.user_id = v_user and r.status = 'published' and r.game = v_game and r.id <> p_id
            and exists (
              select 1 from public.reviews n
              where n.user_id = v_user and n.status = 'published' and n.game = v_game and n.id <> r.id and n.id <> p_id
                and n.finished_at > r.finished_at and n.finished_at < v_at - interval '1 hour'
            )
          order by r.finished_at desc, r.id
          limit 20
        ) s;
      else
        -- A new game (or the game an update named is gone: deleted, or no longer this publisher's).
        -- 2026-12-16 (Remix): a remix only of a game in the feed now (never one its creator hid or deleted, or one held).
        if v_remix is not null then
          select case when g.creator_hidden then 'held' else g.status end, g.remix, g.remix_root
          into v_of_status, v_of_remix, v_of_root
          from public.games g where g.id = v_of;
        end if;
        if v_remix is not null and v_of_status is distinct from 'published' then
          v_verdict := 'refused';
          v_reasons := '[{"reason":"remix","text":"The game you remixed is not in the feed right now, so your remix was not published."}]'::jsonb;
        else
          v_game := v_build;
          v_creator := coalesce(v_handle, private.creator_name(v_user, false));
          insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at, readiness, description, remix_of, remix_root, remix, preview_song)
          values (
            v_game, 'submitted', 'html5', v_title, v_creator, v_handle, false, p_game ->> 'category',
            array(select jsonb_array_elements_text(p_game -> 'moods')), p_game ->> 'length', null, '/u/' || v_game || '/', null,
            coalesce((p_game ->> 'handleMode')::boolean, false), 'published', v_user, v_at, v_at, v_at,
            private.review_readiness(p_game -> 'readiness'),
            case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end,
            -- The credit: always the original (a remix of a remix keeps its original's; null once that one is gone).
            case when v_remix is not null then v_of end,
            case when v_remix is null then null when v_of_remix is null then v_of else v_of_root end,
            v_remix,
            case when jsonb_typeof(p_game -> 'song') = 'string' then p_game ->> 'song' end
          );
        end if;
      end if;
    end if;
  end if;

  update public.reviews r
  set status = v_verdict, reasons = v_reasons, game = v_game, title = coalesce(v_title, r.title), finished_at = v_at
  where r.id = p_id and r.status = 'reviewing';
  return (
    select jsonb_build_object('id', r.id, 'status', r.status, 'game', r.game, 'title', r.title, 'reasons', r.reasons, 'updated', v_updated, 'stale', v_stale)
    from public.reviews r where r.id = p_id
  );
end;
$$;

comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s, with its readiness when the job sent one that reads and its description when it has one), refused with calm reasons, or error; refused without the job''s secret. 2026-12-09: games.readiness, games.description. 2026-12-14: a review that replaces a game updates that game''s row instead (same id; build_url /u/<this review''s build id>/) and answers updated and stale (earlier builds to delete). 2026-12-16 (Remix): a remix credits the original (remix_of, remix_root, remix), only while the game it was made from is in the feed; its name ends with the remixer''s own @handle or none. 2026-12-22: games.preview_song; an update keeps games.cover.';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5 and 6. The creator's screenshot.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_my_game_cover(p_game text, p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_status text;
  v_was text;
begin
  if v_user is null or v_anonymous then
    raise exception 'set_my_game_cover needs a signed-in account' using errcode = '42501';
  end if;
  select g.status, g.cover into v_status, v_was
  from public.games g
  where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user
  for update;
  if v_status is null then
    raise exception 'set_my_game_cover: no game % of this player', coalesce(p_game, '(none)') using errcode = 'P0002';
  end if;
  if p_key is not null then
    if v_status not in ('published', 'private') then
      raise exception 'set_my_game_cover: % is % and takes no new screenshot', p_game, v_status using errcode = '55000', hint = 'held';
    end if;
    if not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null and p.age_band = 'adult') then
      raise exception 'set_my_game_cover: a screenshot is for accounts of 16 and over' using errcode = '42501';
    end if;
    if p_key !~ ('^photos/' || v_user::text || '/[0-9a-f]{64}\.(webp|png)$') then
      raise exception 'set_my_game_cover: not a picture of yours' using errcode = '22023';
    end if;
    if not exists (select 1 from public.photo_checks c where c.user_id = v_user and c.key = p_key and c.verdict = 'approved') then
      raise exception 'set_my_game_cover: no approved check of that picture' using errcode = '22023';
    end if;
  end if;
  update public.games g set cover = p_key where g.id = p_game and g.submitted_by = v_user;
  -- was: the screenshot it replaced (the app then deletes that picture: DELETE /api/photos/<name>).
  return jsonb_build_object('game', p_game, 'cover', p_key, 'was', v_was);
end;
$$;

comment on function public.set_my_game_cover(text, text) is '2026-12-22: the screenshot of one of the caller''s own Studio games, from an approved check of the caller''s own picture (16 and over, a game in the feed or hidden by its creator), or none (null: any of their games); answers game, cover and was (the key it replaced). Refused: 42501 no account or under 16, P0002 not theirs, 55000 held, 22023 not an approved picture of theirs.';

revoke all on function public.set_my_game_cover(text, text) from public, anon;
grant execute on function public.set_my_game_cover(text, text) to authenticated;

create or replace function public.my_game_looks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'my_game_looks needs a signed-in user' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('game', g.id, 'cover', g.cover, 'picture', g.preview_poster) order by g.created_at desc, g.id), '[]'::jsonb)
    from public.games g
    where g.source = 'submitted' and g.submitted_by = v_user
  );
end;
$$;

comment on function public.my_game_looks() is '2026-12-22: each of the caller''s own Studio games, newest first: game, cover (its screenshot, or null) and picture (its preview''s poster, or null).';

revoke all on function public.my_game_looks() from public, anon;
grant execute on function public.my_game_looks() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. A game's screenshot is in use.
-- ---------------------------------------------------------------------------------------------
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
    -- 2026-12-22: the screenshot of one of their games.
    or exists (select 1 from public.games g where g.submitted_by = v_user and g.cover = p_key)
    or exists (
      select 1
      from public.games g
      cross join lateral jsonb_each_text(case when jsonb_typeof(g.definition -> 'assets') = 'object' then g.definition -> 'assets' else '{}'::jsonb end) a
      where g.submitted_by = v_user and a.value = p_key
    );
end;
$$;

comment on function public.photo_in_use(text) is '2026-12-09: whether the caller''s own picture (photos/<id>/...) is still in use: their profile photo, in one of their games, or (2026-12-22) the screenshot of one of their games. The photo function asks it before it deletes one picture.';

revoke all on function public.photo_in_use(text) from public, anon;
grant execute on function public.photo_in_use(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. No screenshot of a player who is not (or no longer) 16 and over.
-- ---------------------------------------------------------------------------------------------
create or replace function private.clear_covers_of_teens()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.games g set cover = null where g.submitted_by = new.id and g.cover is not null;
  return new;
end;
$$;

comment on function private.clear_covers_of_teens() is '2026-12-22: takes the screenshots off a player''s games when their profile stops being 16 and over (the photo rule of private.guard_profile).';

revoke all on function private.clear_covers_of_teens() from public, anon, authenticated;

drop trigger if exists profiles_clear_covers on public.profiles;
create trigger profiles_clear_covers after update of age_band on public.profiles
  for each row when (old.age_band = 'adult' and new.age_band is distinct from 'adult')
  execute function private.clear_covers_of_teens();

-- ---------------------------------------------------------------------------------------------
-- 9. The owner takes a screenshot off.
-- ---------------------------------------------------------------------------------------------
create or replace function private.clear_game_cover(p_game text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was text;
begin
  select g.cover into v_was from public.games g where g.id = p_game for update;
  update public.games g set cover = null where g.id = p_game and g.cover is not null;
  return v_was;
end;
$$;

comment on function private.clear_game_cover(text) is '2026-12-22: the owner takes a game''s screenshot off (SQL editor only); answers the key it was. The picture itself stays in the bucket until its creator changes it or deletes their data.';

revoke all on function private.clear_game_cover(text) from public, anon, authenticated;

notify pgrst, 'reload schema';
