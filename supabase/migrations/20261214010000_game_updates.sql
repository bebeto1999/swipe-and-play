-- Game updates (the owner, 2026-12-14: "I publish the same game instead of updating it, it publish it again"). Until now
-- every build a creator sent from the Studio became a NEW game (finish_review always inserted a games row, u-<12 hex of the
-- review id>), so "Publish again" on a game already in the feed made a second card. From now on a review may name the game
-- it replaces: the Studio sends it when the project already has a game of this account in the feed, and a build that
-- passes the review UPDATES that game's row. The game keeps its id, so its likes, comments, saves, plays, best scores,
-- crowns, its preview video and every link to it stay.
--
-- Where the new build lives: under the NEW review's own prefix in the media bucket (games/u-<12 hex of the review id>/, as
-- every build), and the game's build_url points at it (/u/u-<12 hex of the review id>/). A published build's files are
-- cached for a year as immutable, so writing over the old ones would leave players on the old version; a new address
-- never does. So from now on games.build_url of a Studio game is /u/<a studio build id>/, not always /u/<its own id>/ (the
-- app reads the build from build_url: apps/web/src/catalog/studioGames.ts). The game origin's /u/* function is unchanged.
--
--   1. public.reviews.replaces: the game this build updates (u-<12 hex>), null for a new game. reviews.game may now be
--      the replaced game's id (reviews_game_of_review re-made).
--   2. public.open_review: 20261209040000_new_creators.sql's, copied whole; the build may carry `replaces`. It is taken
--      only when that game is a Studio game of the caller that is in the feed now: no such game of theirs is refused with
--      P0002 (hint gone: the Studio then offers to publish it as a new game, and says so), one that is not in the feed
--      now (held by a report, taken down) with 55000 (hint held), and the same zip that was published before and has been
--      replaced since with 55000 (hint older: an exact earlier version cannot be put back; change something first).
--      Never a second game by surprise. The daily limit counts an update as any build; the same zip again answers its
--      review as before.
--   3. public.my_reviews: also answers `replaces` (the Studio says "Updated" for an update). Dropped first: its answer
--      gained a column.
--   4. public.finish_review: 20261210040000_game_descriptions.sql's, copied whole. Published, for a review that replaces
--      a game: when that game is still there, still the publisher's and still in the feed, its row is UPDATED (title,
--      category, moods, length, handle_mode, readiness, description, build_url, updated_at; nothing else) and reviews.game
--      is that game's id; when it is still theirs but no longer in the feed, the review ends refused (reason build, with
--      calm words); when it is gone, the build is published as a new game, as before. The answer also says `updated`
--      and `stale`: the build ids (u-<12 hex>) of this game's earlier builds that a newer one replaced more than an hour
--      ago, for the review job to delete under games/<build id>/ (never the build that was live until now: a player's
--      app may still hold its address for a few minutes).
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the web deploy (the API sends `replaces` only when the Studio does;
-- the open_review before this migration refuses the field, and the upload function then answers "not answering right
-- now"). The review job may be deployed before or after: an older job stores the build under its own review's prefix, as
-- this migration expects, and only leaves the stale builds in the bucket. The test: supabase/tests/game_updates.sql.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The game a review replaces.
-- ---------------------------------------------------------------------------------------------
alter table public.reviews add column if not exists replaces text;

alter table public.reviews drop constraint if exists reviews_replaces_shape;
alter table public.reviews add constraint reviews_replaces_shape check (replaces is null or replaces ~ '^u-[0-9a-f]{12}$');

-- A published review's game is its own (u- and the first 12 hex digits of its id) or the one it replaced.
-- coalesce: a comparison with a null `replaces` is null, and a check that is null lets the row through.
alter table public.reviews drop constraint if exists reviews_game_of_review;
alter table public.reviews add constraint reviews_game_of_review check (
  game is null
  or game = 'u-' || left(replace(id::text, '-', ''), 12)
  or coalesce(game = replaces, false)
);

comment on column public.reviews.replaces is 'Game updates (2026-12-14): the published game (u-<12 hex>) this build updates when it passes; null for a new game. Checked by open_review (the caller''s own Studio game, in the feed).';
comment on column public.reviews.game is 'The published games.id: u- and the first 12 hex digits of the review id for a new game, or the game it replaced for an update (2026-12-14); null until published.';

-- ---------------------------------------------------------------------------------------------
-- 2. The upload function's first call: 20261209040000_new_creators.sql's, with `replaces`.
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
  -- 2026-12-14 (game updates).
  v_replaces text;
  v_live_status text;
  v_live_build text;
  v_was_game text;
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
  if p_build is null or jsonb_typeof(p_build) <> 'object' or exists (select 1 from jsonb_object_keys(p_build) k where k not in ('sha256', 'bytes', 'replaces')) then
    raise exception 'open_review: the build is {sha256, bytes, replaces?}' using errcode = '22023';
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
  -- 2026-12-14: the game this build updates, when the Studio names one: a Studio game of the caller, in the feed now.
  -- Anything else is refused out loud (the hint says which), so asking for an update never makes a second game.
  if p_build ? 'replaces' and jsonb_typeof(p_build -> 'replaces') <> 'null' then
    v_replaces := p_build ->> 'replaces';
    if jsonb_typeof(p_build -> 'replaces') <> 'string' or v_replaces !~ '^u-[0-9a-f]{12}$' then
      raise exception 'open_review: replaces: the id of a published Studio game' using errcode = '22023';
    end if;
    select g.status, g.build_url into v_live_status, v_live_build
    from public.games g
    where g.id = v_replaces and g.source = 'submitted' and g.submitted_by = v_user;
    if v_live_status is null then
      raise exception 'open_review: replaces: no game % of this player', v_replaces using errcode = 'P0002', hint = 'gone';
    end if;
    if v_live_status <> 'published' then
      raise exception 'open_review: replaces: % is not in the feed now and takes no update', v_replaces using errcode = '55000', hint = 'held';
    end if;
  end if;
  -- One upload at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_review:' || v_user::text, 0));
  select r.id, r.key, r.status, r.game into v_id, v_key, v_status, v_was_game from public.reviews r where r.user_id = v_user and r.sha256 = v_sha for update;
  if v_id is not null then
    if v_status = 'error' then
      -- Sent again after the job could not finish it: what it replaces is what the creator asks for now.
      update public.reviews r set status = 'uploading', reasons = '[]'::jsonb, claims = 0, claimed_at = null, finished_at = null, replaces = v_replaces
      where r.id = v_id and r.status = 'error';
      v_status := 'uploading';
    elsif v_status = 'published' and v_replaces is not null and (v_was_game is not distinct from v_replaces)
      and (v_live_build is distinct from ('/u/u-' || left(replace(v_id::text, '-', ''), 12) || '/')) then
      -- This exact zip was this game's build before, and a newer one replaced it: answering "published" would say the
      -- feed plays it when it does not.
      raise exception 'open_review: replaces: this exact build was published before and a newer one replaced it' using errcode = '55000', hint = 'older';
    end if;
    return jsonb_build_object('id', v_id, 'key', v_key, 'status', v_status, 'reused', true);
  end if;
  select count(*) into v_count from public.reviews r where r.user_id = v_user and r.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'review limit: at most % builds a day per player', v_limit
      using errcode = 'check_violation', constraint = 'reviews_daily_limit',
        hint = 'Nothing was stored; the build can be sent again tomorrow.';
  end if;
  insert into public.reviews (user_id, key, sha256, bytes, replaces)
  values (v_user, 'reviews/' || v_user::text || '/' || v_sha || '.zip', v_sha, v_bytes::integer, v_replaces)
  returning id, key into v_id, v_key;
  return jsonb_build_object('id', v_id, 'key', v_key, 'status', 'uploading', 'reused', false);
end;
$$;

comment on function public.open_review(text, jsonb) is 'The merge, step 7: the upload function opens a review for the calling account (13 and over, not anonymous) before it stores the zip; refused without the service''s secret; at most reviews_per_day a day (reviews_per_day_new while the creator is new: private.creator_is_new, 2026-12-09); the same zip again answers its review (one in error goes back to uploading). 2026-12-14: the build may name the game it updates (replaces): the caller''s own Studio game, in the feed now; else P0002 (hint gone) or 55000 (hint held; hint older for an earlier build of that game sent again).';

revoke all on function public.open_review(text, jsonb) from public, anon;
grant execute on function public.open_review(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The creator's list: 20261208030000_reviews.sql's, with what each review replaces.
-- ---------------------------------------------------------------------------------------------
-- Dropped first: its answer gained `replaces` (a function's answer cannot be changed in place).
drop function if exists public.my_reviews();
create or replace function public.my_reviews()
returns table (id uuid, title text, status text, reasons jsonb, game text, created_at timestamptz, replaces text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.title, r.status, r.reasons, r.game, r.created_at, r.replaces
  from public.reviews r
  where r.user_id = (select auth.uid()) and r.status <> 'uploading'
  order by r.created_at desc, r.id
$$;

comment on function public.my_reviews() is 'The merge, step 7: the caller''s reviews (queued, reviewing, published with its game, refused with its reasons, error), newest first. 2026-12-14: replaces, the game an update was sent for (null for a new game).';

revoke all on function public.my_reviews() from public, anon;
grant execute on function public.my_reviews() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. finish_review: 20261210040000_game_descriptions.sql's, copied whole; an update changes its game's row.
-- ---------------------------------------------------------------------------------------------

-- Finishes a review the job holds (reviewing only): published, refused (with at least one reason) or error. The title the
-- job read is kept either way (p_game null when it could read none). Published: the listing checked
-- (private.review_game_issue), then, in the same transaction, the games row: id u- and the first 12 hex digits of the
-- review id, source submitted, template html5 (as every build game), build_url /u/<id>/, the publisher as the creator (its
-- handle, else its first name: the name on the card as close_publish writes it), submitted_by the publisher (its Delete
-- my data takes the game; its age band keeps counts off a teen's game), published now. A publisher that may no longer
-- publish (deleted, under 13 or no band, held by a report) makes it refused with the reason account instead.
-- 2026-12-09 (the polish plan, point 3): the listing may also carry the game's readiness ({score, passed, checks}, the
-- job's "Ready to publish?"): it is left out of the listing's check and stored as games.readiness made tidy by
-- private.review_readiness, or null when it does not read. Readiness never refuses a game nor fails the finish.
-- 2026-12-09 (game descriptions): the listing may carry the game's description, checked with the rest of the listing and
-- stored as games.description (null when there is none).
-- 2026-12-14 (game updates): a review that replaces a game (reviews.replaces) does not add a row. The game it names,
-- read now: still the publisher's Studio game and in the feed: its row is updated with the new listing and the new
-- build's address (/u/<this review's build id>/), everything else kept (its id, published_at, created_at, creator,
-- preview video, and so its likes, comments, saves, plays, best scores and crowns), and reviews.game is that game;
-- still theirs but not in the feed (held by a report, taken down): refused, reason build with calm words (publishing it
-- as a new game would step around the hold); gone (deleted, or no longer theirs): published as a new game, as before.
-- The answer gains `updated` (true when a game's row was updated) and `stale` (a list of build ids, u-<12 hex>: this
-- game's earlier builds, each replaced by a newer one more than an hour ago, for the job to delete from the bucket).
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
        v_game := v_build;
        v_creator := coalesce(v_handle, private.creator_name(v_user, false));
        insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at, readiness, description)
        values (
          v_game, 'submitted', 'html5', v_title, v_creator, v_handle, false, p_game ->> 'category',
          array(select jsonb_array_elements_text(p_game -> 'moods')), p_game ->> 'length', null, '/u/' || v_game || '/', null,
          coalesce((p_game ->> 'handleMode')::boolean, false), 'published', v_user, v_at, v_at, v_at,
          private.review_readiness(p_game -> 'readiness'),
          case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end
        );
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

comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s, with its readiness when the job sent one that reads and its description when it has one), refused with calm reasons, or error; refused without the job''s secret. 2026-12-09: games.readiness, games.description. 2026-12-14: a review that replaces a game updates that game''s row instead (same id; build_url /u/<this review''s build id>/) and answers updated and stale (earlier builds to delete).';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;
