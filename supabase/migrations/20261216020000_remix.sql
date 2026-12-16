-- Remix, rethought (the owner, 2026-12-16: "yes build"). A player puts THEMSELVES in a game they played, the way people
-- remix on TikTok or Instagram: their face on the hero (or on anything they tap), up to three short sounds in their own
-- voice, their words (the game's name and a line shown when a run ends) and a look (a colour filter over the game). Every
-- game in the feed can be remixed, with no switch; a remix is published like any game (the automated review) as a NEW
-- game that always credits the ORIGINAL game's creator: a remix of a remix credits the original too, never the remixer
-- in between. Written fresh: the earlier remix (20261127020000_remix.sql: my_game_remixes, private.remix_chain_now,
-- private.remix_issue, private.game_remix_counts) is left as it is and nothing here reads it.
--
--   1. public.games: remix_of (the game it was made from), remix_root (the original it credits), remix (the player's
--      additions: line, look, face, faceKind, sounds; paths inside the remix's own build), remix_in_feed (a remix reaches
--      the main feed once somebody else liked it). Readable by players, as the rest of a published game's row.
--      Deleting a game keeps its remixes: their remix_of and remix_root become null and they say "Remix of a game no
--      longer on Swipe And Play".
--   2. private.review_reasons: the reasons 'voice' (a recorded sound refused: under 16, or its words) and 'remix' (a
--      remix with nothing of the player, or one that could not be read).
--   3. private.review_remix_issue, private.review_game_issue: the listing may carry `remix`, checked.
--   4. public.finish_review: 20261214010000_game_updates.sql's, copied whole, plus a remix's credit: a remix is published
--      only while the game it was made from is in the feed (never one its creator hid or deleted, or one held); its name
--      may end with " with @<the remixer's own handle>" and nobody else's; an update of a remix keeps what it was made
--      from and takes the new additions.
--   5. A like from somebody else brings a remix to the main feed (private.remix_liked on public.likes).
--   6. public.game_remixes(game, order, limit, offset): the face wall (everyone who put themselves in a game), most
--      played, newest, or the people the caller follows. public.remix_counts(games): how many remixes each game has.
--   7. public.my_creator_activity: 20261210080000_milestones.sql's, copied whole; its remix rows now come from the new
--      columns (they read the earlier remix's games.definition before, which nothing writes).
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the review job and the web deploy (the job sends `remix` in the
-- listing and the reasons 'voice' and 'remix'; before this file a remix's review ends in error, so it is never
-- published without its credit, and the player can send it again). The test: supabase/tests/remix.sql.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. A remix's row.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists remix_of text references public.games (id) on delete set null;
alter table public.games add column if not exists remix_root text references public.games (id) on delete set null;
alter table public.games add column if not exists remix jsonb;
alter table public.games add column if not exists remix_in_feed boolean not null default false;
alter table public.games drop constraint if exists games_remix_shape;
alter table public.games add constraint games_remix_shape check (remix is null or (jsonb_typeof(remix) = 'object' and octet_length(remix::text) <= 2048));
create index if not exists games_remix_root_idx on public.games (remix_root) where remix is not null;
create index if not exists games_remix_of_idx on public.games (remix_of) where remix_of is not null;

comment on column public.games.remix_of is 'Remix (2026-12-16): the game this remix was made from (null when it is not a remix, or once that game is deleted).';
comment on column public.games.remix_root is 'Remix (2026-12-16): the ORIGINAL game this remix credits, also for a remix of a remix (null when it is not a remix, or once the original is deleted).';
comment on column public.games.remix is 'Remix (2026-12-16): null for a game that is not a remix; else the player''s additions as the review read them: {line?, look?, face?, faceKind?, sounds?: {jump?, start?, end?}}, paths inside the remix''s own build.';
comment on column public.games.remix_in_feed is 'Remix (2026-12-16): a remix reaches the main feed once somebody other than its creator liked it (the face wall, profiles and Following show it from the start).';

grant select (remix_of, remix_root, remix, remix_in_feed) on table public.games to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The reasons 'voice' and 'remix' (20261208030000_reviews.sql's, the list longer).
-- ---------------------------------------------------------------------------------------------
create or replace function private.review_reasons(p_reasons jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_known constant text[] := array['build', 'title', 'words', 'name', 'picture', 'face', 'person', 'account', 'voice', 'remix'];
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


-- ---------------------------------------------------------------------------------------------
-- 3. A remix in the listing.
-- ---------------------------------------------------------------------------------------------

-- The first thing wrong with a listing's `remix` (@sap/shared/remix RemixListing, as tools/review sends it), or null:
-- {of, line?, look?, face?, faceKind?, sounds?} and nothing else; `of` a game id; a line of 1 to 60 characters on one
-- line; a look of the list but 'none'; a face and each sound a file of the build (assets/...); sounds by slot jump, start
-- or end; something of the player in it (a face, a line or a sound: a look alone is not a remix).
create or replace function private.review_remix_issue(p_remix jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_file constant text := '^assets/[A-Za-z0-9_.-]{1,80}\.(png|webp|jpe?g|wav|webm|ogg|mp3|m4a)$';
  v_key text;
  v_value jsonb;
begin
  if p_remix is null or jsonb_typeof(p_remix) <> 'object' then
    return 'remix: an object';
  end if;
  for v_key in select jsonb_object_keys(p_remix) loop
    if not (v_key = any (array['of', 'line', 'look', 'face', 'faceKind', 'sounds'])) then
      return format('remix: %s is not a field of a remix', v_key);
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_remix -> 'of'), '') <> 'string' or (p_remix ->> 'of') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' then
    return 'remix: of, the game it was made from';
  end if;
  if p_remix ? 'line' and (coalesce(jsonb_typeof(p_remix -> 'line'), '') <> 'string' or char_length(btrim(p_remix ->> 'line')) not between 1 and 60 or (p_remix ->> 'line') ~ '[[:cntrl:]]') then
    return 'remix: line, 1 to 60 characters on one line';
  end if;
  if p_remix ? 'look' and (coalesce(jsonb_typeof(p_remix -> 'look'), '') <> 'string' or (p_remix ->> 'look') not in ('sunset', 'night', 'candy', 'retro', 'mono')) then
    return 'remix: look, one of the looks';
  end if;
  if p_remix ? 'face' and (coalesce(jsonb_typeof(p_remix -> 'face'), '') <> 'string' or (p_remix ->> 'face') !~ v_file) then
    return 'remix: face, a picture of the build';
  end if;
  if p_remix ? 'faceKind' and (not (p_remix ? 'face') or coalesce(p_remix ->> 'faceKind', '') not in ('photo', 'drawn')) then
    return 'remix: faceKind, photo or drawn, with a face';
  end if;
  if p_remix ? 'sounds' then
    if jsonb_typeof(p_remix -> 'sounds') <> 'object' then
      return 'remix: sounds, by slot';
    end if;
    for v_key, v_value in select e.key, e.value from jsonb_each(p_remix -> 'sounds') e loop
      if not (v_key = any (array['jump', 'start', 'end'])) or coalesce(jsonb_typeof(v_value), '') <> 'string' or (v_value #>> '{}') !~ v_file then
        return 'remix: sounds, jump, start or end, each a sound of the build';
      end if;
    end loop;
  end if;
  if not (p_remix ? 'face' or p_remix ? 'line' or exists (select 1 from jsonb_object_keys(coalesce(p_remix -> 'sounds', '{}'::jsonb)))) then
    return 'remix: nothing of the player in it';
  end if;
  return null;
end;
$$;

comment on function private.review_remix_issue(jsonb) is 'Remix (2026-12-16): the first thing wrong with a published remix''s listing (of, line, look, face, faceKind, sounds; something of the player in it), or null.';

revoke all on function private.review_remix_issue(jsonb) from public, anon, authenticated;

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
    if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode', 'description', 'remix'])) then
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
  -- 2026-12-16 (Remix): a remix's credit and its player's additions.
  if p_game ? 'remix' then
    return private.review_remix_issue(p_game -> 'remix');
  end if;
  return null;
end;
$$;


comment on function private.review_game_issue(jsonb) is 'The merge, step 7: the first thing wrong with a published studio game''s listing (title, moods, length, category, handleMode; 2026-12-09: description; 2026-12-16: remix), or null.';

revoke all on function private.review_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. finish_review: 20261214010000_game_updates.sql's, copied whole, with a remix's credit.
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
          insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at, readiness, description, remix_of, remix_root, remix)
          values (
            v_game, 'submitted', 'html5', v_title, v_creator, v_handle, false, p_game ->> 'category',
            array(select jsonb_array_elements_text(p_game -> 'moods')), p_game ->> 'length', null, '/u/' || v_game || '/', null,
            coalesce((p_game ->> 'handleMode')::boolean, false), 'published', v_user, v_at, v_at, v_at,
            private.review_readiness(p_game -> 'readiness'),
            case when jsonb_typeof(p_game -> 'description') = 'string' then p_game ->> 'description' end,
            -- The credit: always the original (a remix of a remix keeps its original's; null once that one is gone).
            case when v_remix is not null then v_of end,
            case when v_remix is null then null when v_of_remix is null then v_of else v_of_root end,
            v_remix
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


comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s, with its readiness when the job sent one that reads and its description when it has one), refused with calm reasons, or error; refused without the job''s secret. 2026-12-09: games.readiness, games.description. 2026-12-14: a review that replaces a game updates that game''s row instead (same id; build_url /u/<this review''s build id>/) and answers updated and stale (earlier builds to delete). 2026-12-16 (Remix): a remix credits the original (remix_of, remix_root, remix), only while the game it was made from is in the feed; its name ends with the remixer''s own @handle or none.';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. A like from somebody else brings a remix to the main feed.
-- ---------------------------------------------------------------------------------------------
create or replace function private.remix_liked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.games g
  set remix_in_feed = true
  where g.id = new.game and g.remix is not null and not g.remix_in_feed and g.submitted_by is distinct from new.user_id;
  return null;
end;
$$;

comment on function private.remix_liked() is 'Remix (2026-12-16): a remix reaches the main feed once somebody other than its creator likes it (once there, it stays).';

revoke all on function private.remix_liked() from public, anon, authenticated;

drop trigger if exists likes_remix_in_feed on public.likes;
create trigger likes_remix_in_feed after insert on public.likes for each row execute function private.remix_liked();

-- ---------------------------------------------------------------------------------------------
-- 6. The face wall, and how many remixes a game has.
-- ---------------------------------------------------------------------------------------------

-- Everyone who put themselves in a game: its published remixes (a remix of a remix counts for the original), each with
-- its additions (the face and sounds are files of the remix's own build), most played first ('top'), newest first
-- ('new'), or only the people the caller follows ('following', none without a session). `total` counts them all. A
-- game that is not in the feed has none. Plays are never answered (the order uses them; a teen's game shows no counts).
create or replace function public.game_remixes(p_game text, p_order text default 'top', p_limit integer default 30, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_order text := coalesce(p_order, 'top');
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_order not in ('top', 'new', 'following') then
    raise exception 'game_remixes: order top, new or following' using errcode = '22023';
  end if;
  if not exists (select 1 from public.games g where g.id = p_game and g.status = 'published' and not g.creator_hidden) then
    return jsonb_build_object('game', p_game, 'total', 0, 'remixes', v_rows);
  end if;
  select count(*) into v_total
  from public.games r
  where r.remix_root = p_game and r.remix is not null and r.status = 'published' and not r.creator_hidden;
  select coalesce(jsonb_agg(x.row order by x.n), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
        'id', r.id, 'title', r.title, 'creator', r.creator, 'handle', r.creator_handle, 'build_url', r.build_url,
        'remix', r.remix, 'poster', r.preview_poster, 'created_at', r.created_at) as row,
      row_number() over (order by case when v_order = 'top' then p.plays end desc nulls last, r.created_at desc, r.id) as n
    from public.games r
    left join lateral (select coalesce(sum(h.plays), 0) as plays from public.event_hourly h where h.game = r.id) p on true
    where r.remix_root = p_game and r.remix is not null and r.status = 'published' and not r.creator_hidden
      and (v_order <> 'following' or (v_user is not null and r.creator_handle is not null
        and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = r.creator_handle)))
    order by n
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  ) x;
  return jsonb_build_object('game', p_game, 'total', v_total, 'remixes', v_rows);
end;
$$;

comment on function public.game_remixes(text, text, integer, integer) is 'Remix (2026-12-16): the face wall: a published game''s published remixes (by original), each with its additions, most played, newest or by the people the caller follows; total counts them all. No plays answered.';

revoke all on function public.game_remixes(text, text, integer, integer) from public;
grant execute on function public.game_remixes(text, text, integer, integer) to anon, authenticated;

-- How many published remixes each of up to 50 published games has (a remix of a remix counts for the original).
create or replace function public.remix_counts(p_games text[])
returns table (game text, remixes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, (
    select count(*) from public.games r
    where r.remix_root = g.id and r.remix is not null and r.status = 'published' and not r.creator_hidden
  )
  from public.games g
  where g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
$$;

comment on function public.remix_counts(text[]) is 'Remix (2026-12-16): how many published remixes each of up to 50 published games has.';

revoke all on function public.remix_counts(text[]) from public;
grant execute on function public.remix_counts(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The activity: 20261210080000_milestones.sql's, copied whole; remixes from the new columns.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_creator_activity(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows jsonb;
begin
  if v_user is null then
    raise exception 'my_creator_activity needs a signed-in user' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(s.row order by s.at desc), '[]'::jsonb) into v_rows
  from (
    (
      -- Remix (2026-12-16): each published remix of one of the caller's games, by somebody else (a remix of a remix
      -- credits the original, so it is the original's creator who hears of it).
      select jsonb_build_object(
          'kind', 'remix', 'game', g.id, 'title', g.title, 'remix', r.id, 'remix_title', r.title,
          'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.created_at)) as row,
        coalesce(r.published_at, r.created_at) as at
      from public.games g
      join public.games r on r.remix_root = g.id and r.remix is not null
      where g.submitted_by = v_user and g.status = 'published'
        and r.status = 'published' and not r.creator_hidden
        and r.submitted_by is distinct from v_user
    )
    union all
    (
      -- Part 4b: the holder's face beside the handle (the photo 16 and over only, the badge).
      select jsonb_build_object(
          'kind', 'record', 'game', g.id, 'title', g.title,
          'by_handle', private.record_handle(gr.user_id), 'score', gr.score, 'at', gr.at,
          'by_avatar', h.avatar, 'by_photo', h.photo, 'by_verified', coalesce(h.verified, false)) as row,
        gr.at as at
      from public.game_records gr
      join public.games g on g.id = gr.game
      left join lateral private.record_holder(gr.user_id) h on true
      where g.submitted_by = v_user and gr.user_id <> v_user and gr.hidden_at is null and private.record_gate(g.id)
    )
    union all
    (
      -- Weekly crowns (2026-12-10): a crown the caller lost (this week's first place, the all-time best, or both), and who
      -- took it as records_for names them (part 4b: with their face); never on a closed board, never for a claim the owner
      -- removed.
      select jsonb_build_object(
          'kind', 'crown', 'game', g.id, 'title', g.title, 'crown', a.crown,
          'by_handle', h.handle, 'by_avatar', h.avatar, 'at', a.at,
          'by_photo', h.photo, 'by_verified', coalesce(h.verified, false)) as row,
        a.at as at
      from public.crown_alerts a
      join public.games g on g.id = a.game
      join private.record_claims c on c.id = a.claim and c.verdict in ('record', 'week')
      left join lateral private.record_holder(a.taker) h on true
      where a.user_id = v_user and private.crown_open(g.id)
    )
    union all
    (
      -- Part 4b: the caller's milestones (a game's plays, or its followers, reaching 100, 1,000 or 10,000); a game's only
      -- while it is published and not held.
      select jsonb_build_object(
          'kind', 'milestone', 'milestone', m.kind, 'step', m.step, 'game', m.game, 'title', g.title, 'at', m.reached_at) as row,
        m.reached_at as at
      from private.creator_milestones m
      left join public.games g on g.id = m.game
      where m.user_id = v_user and (m.game is null or (g.status = 'published' and not g.creator_hidden))
    )
    order by at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s;
  return v_rows;
end;
$$;


comment on function public.my_creator_activity(integer) is 'v2.0 step 30, weekly crowns (2026-12-10), part 4b, Remix (2026-12-16): for the signed-in caller, newest first: each published remix of one of its games by somebody else (games.remix_root; the remixer as the remix''s card names them), each best score taken on one of its games by someone else (the holder by handle as records_for names them, with by_avatar, by_photo (16 and over only) and by_verified; a teen''s game keeps none; never one hidden by reports), each crown it lost (kind crown: game, title, crown week, best or both, by_handle, by_avatar, by_photo and by_verified as records_for names the taker; never on a closed board or for a removed claim), and each of its milestones (kind milestone: milestone plays or followers, step 100, 1000 or 10000, game and title for plays (only while the game is published and not held), null for followers). At most 100.';

revoke all on function public.my_creator_activity(integer) from public, anon;
grant execute on function public.my_creator_activity(integer) to authenticated;

-- PostgREST: the new columns and calls.
notify pgrst, 'reload schema';
