-- v1.2 step 1 (crpub01): close the make-to-feed loop. See docs/supabase.md "The publish loop" and
-- docs/safety.md "Creator games".
--
-- The owner's decision (the planning chat): a creator game is published for everyone automatically once its
-- checks pass, replacing the manual review; a report still pulls a game on the first report and the owner
-- keeps the review functions (private.restore_game, private.remove_game) for anything that slips through.
--
-- Publish runs in the web origin's function (POST /api/games/publish, apps/api), which verifies the caller,
-- validates the game with the template schema, then opens the attempt HERE (open_publish: the caller must be
-- a signed-in account, the game's shape as far as SQL can check it, every picture the caller's own with an
-- approved screening, the id not another player's, not removed, not paused by a report, and the daily limit,
-- all BEFORE the text filter's model runs), runs the text filter on the title and the words, stores the
-- poster it was sent in R2 (creator/<game>/poster.<hash>.webp), and closes the attempt (close_publish):
-- passed, the game is stored PUBLISHED at once (feed_next deals it in the exploration slot from the next
-- page: it is a trial game with no impressions; creator_games hands it to every app that loads), with its
-- poster in games.preview; refused or failed, nothing is published. Both calls carry the CALLER'S token
-- (auth.uid() is the creator) and the web functions' service secret (step 37's: Supabase keeps only its
-- SHA-256, private.photo_check_secrets).
--
-- The clip is recorded afterwards by the owner's recorder (npm run clips:watch on the owner's PC), which
-- reads public.creator_games (published games, now with their media), uploads the clips under
-- creator/<game>/ and marks them ready with public.set_creator_clip and the OWNER'S review secret (step 41's,
-- private.review_secrets): no client can.
--
--   1. games.published_at (when the checks last published it); games.preview holds a creator game's media
--      (bucket keys: poster, clips, clip, still, seconds), written by the server only.
--   2. private.game_publishes: one row per attempt (the daily limit counts them).
--   3. private.moderation_setting + publishes_per_day (10).
--   4. private.publish_issue(user, anonymous, game): what stops a caller publishing a game (or null).
--   5. public.open_publish, public.close_publish (the service secret).
--   6. public.set_creator_clip (the owner's review secret).
--   7. public.creator_games and public.my_games: the same columns plus the media (dropped and made again:
--      a function's result columns cannot grow in place).
--   8. public.delete_my_data(): v1.1 step 6's, plus the caller's publish attempts.
--
-- The manual path stays: public.submit_game (review) and private.publish_game still work, and the review's
-- private.restore_game / private.remove_game act on pulled creator games as before.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. When a game was published by its checks; its media.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists published_at timestamptz;

comment on column public.games.published_at is 'v1.2 step 1: when the publish checks last published this creator game (null for the catalog and for games published by the manual review).';
comment on column public.games.preview is 'The card''s preview. Catalog games: the index''s. v1.2 step 1, creator games: their media in the bucket, written by the server only: {poster} at publish, then {clips, clip, still, seconds} from the owner''s recorder.';

-- ---------------------------------------------------------------------------------------------
-- 2. Every publish attempt (the daily limit counts them; a refused one keeps its reason, never its text).
-- ---------------------------------------------------------------------------------------------
create table if not exists private.game_publishes (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  game text not null,
  at timestamptz not null default now(),
  verdict text not null default 'pending' check (verdict in ('pending', 'passed', 'refused', 'error')),
  reason text check (reason is null or reason in ('title', 'words', 'picture', 'game')),
  -- The game as opened (the close publishes exactly this); emptied when the attempt closes.
  definition jsonb,
  poster text,
  closed_at timestamptz
);

comment on table private.game_publishes is 'v1.2 step 1: one row per publish attempt (open_publish); the daily limit counts them. Server only.';

create index if not exists game_publishes_user_at_idx on private.game_publishes (user_id, at desc);

alter table private.game_publishes enable row level security;
revoke all on table private.game_publishes from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The knobs: every earlier one, unchanged, and the daily publish limit.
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
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6 and v1.2 step 1): the pull threshold, the threshold for proven games, the daily report, submission, picture-check, build-upload, comment, comment-report and publish limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. What stops a caller publishing a game for everyone: a message starting with its category (the
--    function maps it to the creator's calm reason), or null.
--    account: not a signed-in account (an anonymous session, no profile, a deleted one);
--    game:    the game's shape (private.creator_game_issue, as far as SQL can check it);
--    picture: a picture that is not the caller's own with an approved screening, or the caller is not 16+;
--    owner:   the id is another player's or a catalog game's;
--    removed: the review took the game down for good;
--    paused:  a report on the game (open) or on its creator waits for the review.
-- ---------------------------------------------------------------------------------------------
create or replace function private.publish_issue(p_user uuid, p_anonymous boolean, p_game jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_creator_status text;
  v_issue text;
  v_slot text;
  v_path text;
  v_id text;
  v_owner uuid;
  v_status text;
  v_exists boolean;
begin
  select p.kind, p.age_band, p.deleted_at, p.creator_status into v_kind, v_band, v_deleted, v_creator_status
  from public.profiles p where p.id = p_user;
  if not found or coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null then
    return 'account: publishing for everyone is for signed-in accounts';
  end if;
  v_issue := private.creator_game_issue(p_game);
  if v_issue is not null then
    return 'game: ' || v_issue;
  end if;
  -- A checked picture: the caller's own key, an approved screening of it, and the caller 16 or over today.
  for v_slot, v_path in select a.key, a.value from jsonb_each_text(p_game -> 'assets') a loop
    if v_path like 'photos/%' then
      if split_part(v_path, '/', 2) <> p_user::text then
        return format('picture: assets.%s is a picture checked for another player', v_slot);
      end if;
      if v_band is distinct from 'adult' then
        return format('picture: assets.%s: own pictures are for players of 16 and over', v_slot);
      end if;
      if not exists (select 1 from public.photo_checks c where c.user_id = p_user and c.key = v_path and c.verdict = 'approved') then
        return format('picture: assets.%s has no approved check', v_slot);
      end if;
    end if;
  end loop;
  v_id := p_game ->> 'id';
  select g.submitted_by, g.status into v_owner, v_status from public.games g where g.id = v_id;
  v_exists := found;
  if v_exists and (v_owner is null or v_owner <> p_user) then
    return format('owner: the game %s belongs to another player', v_id);
  end if;
  if v_exists and v_status = 'hidden' then
    return format('removed: the game %s was taken down by the review', v_id);
  end if;
  -- Pulled by a report: it waits for the review (restore_game publishes it again); it cannot republish itself.
  if v_exists and v_status = 'review' and exists (select 1 from public.reports r where r.game = v_id and r.status = 'open') then
    return format('paused: the game %s waits for the review of a report', v_id);
  end if;
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.publish_issue(uuid, boolean, jsonb) is 'v1.2 step 1: what stops a player publishing a game for everyone (a message led by its category: account, game, picture, owner, removed, paused), or null.';

revoke all on function private.publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The function's two calls (the caller's token and the service secret).
-- ---------------------------------------------------------------------------------------------
-- Opens an attempt: every check SQL can make, then the daily limit (before the text filter runs). Answers
-- {id, game}. Refusals: 42501 (no secret, no session, account, owner, removed, paused), 22023 (game,
-- picture), 23514 games_publish_daily_limit.
create or replace function public.open_publish(p_secret text, p_game jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('publishes_per_day')::integer;
  v_issue text;
  v_count integer;
  v_id bigint;
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_publish: only the publish function opens a publish' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'open_publish needs a signed-in user' using errcode = '42501';
  end if;
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    raise exception 'open_publish: game: not a game' using errcode = '22023';
  end if;
  v_issue := private.publish_issue(v_user, v_anonymous, p_game);
  if v_issue is not null then
    if v_issue like 'game:%' or v_issue like 'picture:%' then
      raise exception 'open_publish: %', v_issue using errcode = '22023';
    end if;
    raise exception 'open_publish: %', v_issue using errcode = '42501';
  end if;
  -- One attempt at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_publish:' || v_user::text, 0));
  select count(*) into v_count from private.game_publishes x where x.user_id = v_user and x.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'publish limit: at most % publishes a day per player', v_limit
      using errcode = 'check_violation', constraint = 'games_publish_daily_limit',
        hint = 'The game stays a draft on the creator''s device and can be published again tomorrow.';
  end if;
  insert into private.game_publishes (user_id, game, definition) values (v_user, p_game ->> 'id', p_game) returning id into v_id;
  return jsonb_build_object('id', v_id, 'game', p_game ->> 'id');
end;
$$;

comment on function public.open_publish(text, jsonb) is 'v1.2 step 1: the publish function opens an attempt (the service secret, the caller''s token): a signed-in account, the game''s shape, its pictures, its id, not removed or paused, the daily limit.';

revoke all on function public.open_publish(text, jsonb) from public, anon;
grant execute on function public.open_publish(text, jsonb) to authenticated;

-- Closes the caller's open attempt. 'passed': every check again, then the game is stored PUBLISHED (the
-- server's name on the card: the handle, else the first name), with the poster the function stored (a key
-- of this game's, or none) and no clip (a changed game is recorded again); answers {id, status, creator,
-- published_at}. 'refused' (a reason: title, words, picture, game) or 'error': nothing is published.
create or replace function public.close_publish(p_secret text, p_id bigint, p_verdict text, p_reason text default null, p_poster text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_attempt private.game_publishes%rowtype;
  v_game jsonb;
  v_id text;
  v_issue text;
  v_prefix text;
  v_shape jsonb;
  v_handle text;
  v_creator text;
  v_from text;
  v_exists boolean;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_publish: only the publish function closes a publish' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'close_publish needs a signed-in user' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('passed', 'refused', 'error') then
    raise exception 'close_publish: verdict: passed, refused or error' using errcode = '22023';
  end if;
  if p_verdict = 'refused' and (p_reason is null or p_reason not in ('title', 'words', 'picture', 'game')) then
    raise exception 'close_publish: a refusal needs its reason (title, words, picture or game)' using errcode = '22023';
  end if;
  select * into v_attempt from private.game_publishes x where x.id = p_id and x.user_id = v_user and x.verdict = 'pending' for update;
  if not found then
    raise exception 'close_publish: no open publish of yours' using errcode = 'P0002';
  end if;
  if p_verdict <> 'passed' then
    update private.game_publishes x set verdict = p_verdict, reason = case when p_verdict = 'refused' then p_reason end, definition = null, closed_at = v_at where x.id = p_id;
    return jsonb_build_object('id', p_id, 'verdict', p_verdict);
  end if;

  v_game := v_attempt.definition;
  v_id := v_game ->> 'id';
  -- The poster: a key of THIS game's (creator/<id>/poster.<hash8>.webp|png), or none.
  v_prefix := 'creator/' || v_id || '/poster.';
  if p_poster is not null and not (left(p_poster, length(v_prefix)) = v_prefix and substr(p_poster, length(v_prefix) + 1) ~ '^[0-9a-f]{8}\.(webp|png)$') then
    raise exception 'close_publish: poster: not a poster key of this game' using errcode = '22023';
  end if;
  -- Every check again (a report may have come in meanwhile), under the per-player lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_publish:' || v_user::text, 0));
  v_issue := private.publish_issue(v_user, v_anonymous, v_game);
  if v_issue is not null then
    update private.game_publishes x set verdict = 'error', definition = null, closed_at = v_at where x.id = p_id;
    if v_issue like 'game:%' or v_issue like 'picture:%' then
      raise exception 'close_publish: %', v_issue using errcode = '22023';
    end if;
    raise exception 'close_publish: %', v_issue using errcode = '42501';
  end if;
  v_shape := private.template_shape(v_game ->> 'template');
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  v_creator := coalesce(v_handle, private.creator_name(v_user, false));
  v_game := v_game || jsonb_build_object('creator', v_creator);
  select g.status into v_from from public.games g where g.id = v_id for update;
  v_exists := found;
  if v_exists then
    update public.games g
    set template = v_game ->> 'template', title = v_game ->> 'title', creator = v_creator, creator_handle = v_handle, creator_hidden = false,
      category = v_shape ->> 'category', moods = array(select jsonb_array_elements_text(v_game -> 'tags')), length = v_game ->> 'length',
      definition = v_game, preview = case when p_poster is null then null else jsonb_build_object('poster', p_poster) end,
      handle_mode = false, status = 'published', published_at = v_at, updated_at = v_at
    where g.id = v_id and g.submitted_by = v_user;
  else
    insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at)
    values (v_id, 'engine', v_game ->> 'template', v_game ->> 'title', v_creator, v_handle, false, v_shape ->> 'category', array(select jsonb_array_elements_text(v_game -> 'tags')), v_game ->> 'length', v_game,
      case when p_poster is null then null else jsonb_build_object('poster', p_poster) end, false, 'published', v_user, v_at, v_at, v_at);
  end if;
  update private.game_publishes x set verdict = 'passed', definition = null, poster = p_poster, closed_at = v_at where x.id = p_id;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (v_id, 'publish', v_from, 'published', 0, 'the publish checks passed', 'publish checks');
  return jsonb_build_object('id', v_id, 'status', 'published', 'creator', v_creator, 'published_at', v_at, 'poster', p_poster);
end;
$$;

comment on function public.close_publish(text, bigint, text, text, text) is 'v1.2 step 1: the publish function closes an attempt (the service secret, the caller''s token): passed publishes the game for everyone at once (poster first, no clip yet); refused or error publishes nothing.';

revoke all on function public.close_publish(text, bigint, text, text, text) from public, anon;
grant execute on function public.close_publish(text, bigint, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The owner's recorder marks a clip ready (the OWNER'S review secret, called with the publishable key).
--    `p_published_at` is the version the clip was recorded from (creator_games' published_at): a game
--    published again meanwhile answers {stale: true} and keeps no clip (the next poll records it again).
--    The clip: {clips: [creator/<id>/preview.<h>.mp4, ....webm], still: creator/<id>/still.<h>.webp,
--    seconds}. Idempotent: the same clip again changes nothing that matters.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_creator_clip(p_secret text, p_game text, p_published_at timestamptz, p_clip jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_by uuid;
  v_version timestamptz;
  v_preview jsonb;
  v_clips text[];
  v_still text;
  v_seconds numeric;
  v_key text;
  v_prefix text;
begin
  if not private.review_secret_ok(p_secret) then
    raise exception 'set_creator_clip: the owner''s review secret is needed' using errcode = '42501';
  end if;
  select g.status, g.submitted_by, coalesce(g.published_at, g.updated_at), g.preview into v_status, v_by, v_version, v_preview
  from public.games g where g.id = p_game for update;
  if not found or v_by is null then
    raise exception 'set_creator_clip: no creator game %', p_game using errcode = 'P0002';
  end if;
  if v_status <> 'published' or v_version is distinct from p_published_at then
    return jsonb_build_object('game', p_game, 'stale', true, 'status', v_status);
  end if;
  if p_clip is null or jsonb_typeof(p_clip) <> 'object' or jsonb_typeof(p_clip -> 'clips') <> 'array' then
    raise exception 'set_creator_clip: clip: {clips, still, seconds}' using errcode = '22023';
  end if;
  select coalesce(array_agg(c.value order by c.ordinality), '{}') into v_clips from jsonb_array_elements_text(p_clip -> 'clips') with ordinality c;
  v_still := p_clip ->> 'still';
  v_seconds := (p_clip ->> 'seconds')::numeric;
  v_prefix := 'creator/' || p_game || '/';
  if cardinality(v_clips) <> 2 or v_still is null or v_seconds is null or v_seconds < 1 or v_seconds > 30 then
    raise exception 'set_creator_clip: clip: two clips (MP4 and WebM), a still and 1 to 30 seconds' using errcode = '22023';
  end if;
  foreach v_key in array v_clips || v_still loop
    if left(v_key, length(v_prefix)) <> v_prefix or substr(v_key, length(v_prefix) + 1) !~ '^(preview\.[0-9a-f]{8}\.(mp4|webm)|still\.[0-9a-f]{8}\.webp)$' then
      raise exception 'set_creator_clip: clip: % is not a media key of this game', v_key using errcode = '22023';
    end if;
  end loop;
  if v_clips[1] !~ '\.mp4$' or v_clips[2] !~ '\.webm$' or v_still !~ '/still\.' then
    raise exception 'set_creator_clip: clip: the MP4 first, then the WebM, and a still' using errcode = '22023';
  end if;
  update public.games g
  set preview = coalesce(v_preview, '{}'::jsonb) || jsonb_build_object('clips', to_jsonb(v_clips), 'clip', v_clips[2], 'still', v_still, 'seconds', v_seconds, 'clip_at', pg_catalog.now())
  where g.id = p_game;
  return jsonb_build_object('game', p_game, 'stale', false, 'clip', true);
end;
$$;

comment on function public.set_creator_clip(text, text, timestamptz, jsonb) is 'v1.2 step 1: the owner''s recorder (npm run clips:watch) marks a published creator game''s clip ready (the owner''s review secret).';

revoke all on function public.set_creator_clip(text, text, timestamptz, jsonb) from public;
grant execute on function public.set_creator_clip(text, text, timestamptz, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. creator_games and my_games, with the media (the same columns first; the rows' order unchanged).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.creator_games(text[], integer);

create or replace function public.creator_games(p_ids text[] default null, p_limit integer default 50)
returns table (id text, template text, category text, title text, creator text, creator_handle text, avatar text, moods text[], length text, definition jsonb, published_at timestamptz, preview jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.template, g.category, g.title, g.creator, g.creator_handle, p.avatar, g.moods, g.length,
    g.definition || jsonb_build_object('creator', g.creator), coalesce(g.published_at, g.updated_at), g.preview
  from public.games g
  left join public.profiles p on p.id = g.submitted_by
  where g.submitted_by is not null and g.source = 'engine' and g.status = 'published' and not g.creator_hidden
    and g.definition is not null
    and (p_ids is null or g.id = any (p_ids))
  order by g.updated_at desc, g.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

comment on function public.creator_games(text[], integer) is 'v1.1 step 3, v1.2 step 1: published creator games with their definitions and media (poster, clips), newest first (at most 100), for every player''s app to play inline and for the owner''s recorder.';

revoke all on function public.creator_games(text[], integer) from public;
grant execute on function public.creator_games(text[], integer) to anon, authenticated;

drop function if exists public.my_games();

create or replace function public.my_games()
returns table (id text, status text, title text, updated_at timestamptz, published_at timestamptz, clip_ready boolean, preview jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.status, g.title, g.updated_at, g.published_at,
    coalesce(jsonb_typeof(g.preview -> 'clips') = 'array', false), g.preview
  from public.games g
  where g.submitted_by = (select auth.uid())
  order by g.updated_at desc
$$;

comment on function public.my_games() is 'Step 35, v1.2 step 1: the caller''s creator games with their status (review, published, hidden), when the checks published them, whether the clip is ready, and their media.';

revoke all on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: v1.1 step 6's, plus the caller's publish attempts.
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
  v_bests integer;
  v_comments integer;
  v_reports integer;
  v_publishes integer;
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
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
