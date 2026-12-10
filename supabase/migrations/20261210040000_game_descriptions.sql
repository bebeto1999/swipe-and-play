-- Game descriptions (the owner, 2026-12-09: "a game has a description of one or two lines, shown with the game, like an
-- Instagram caption"). The creator writes it in the Studio under the title (optional; a game the AI maker made starts with
-- the AI's pitch); it rides in the build's listing (swipeandplay.json), the review job on the owner's server checks it (the
-- rule: @sap/shared descriptions.ts; its words through the comment filter and the names check, as a text players read) and
-- sends it with the published game; the feed card shows it under the title. This migration stores it.
--
--   1. public.games.description: text, null when the game has none; 1 to 120 characters on at most two lines (one line
--      break). Players read it (a column grant), as they read the rest of a published game
--      (apps/web/src/catalog/studioGames.ts; a value that does not read is dropped there, the game kept).
--   2. private.review_game_issue: 20261208030000_reviews.sql's, copied whole; the listing may carry `description`: a string
--      of 1 to 120 characters on at most two lines, tidy (no space at either end of a line, no blank line, no run of
--      spaces) and with no control character but the line break; or null.
--   3. public.finish_review: 20261209030000_readiness.sql's (the one in force), copied whole; the published game's row
--      stores the listing's description. Same signature and grants; readiness as before.
--
-- NOT APPLIED: it goes up with the owner's go. Either order works: a review job that sends a description to a database
-- without this migration has the field refused ("description: not a field of a published game") and finishes again
-- without it (tools/review worker.ts finishPublished); an older job sends none (null); the app reads the column only when
-- it is there (apps/web/src/supabase/studioGamesSource.ts). Trial order on a branch: records_counts, comments_social,
-- weekly_crowns, then this one (supabase/tests/game_descriptions.sql).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The column.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists description text;

alter table public.games drop constraint if exists games_description_shape;
-- coalesce: a test that is null would let the row through.
alter table public.games add constraint games_description_shape check (
  description is null or coalesce(
    char_length(description) between 1 and 120
    and char_length(description) - char_length(replace(description, E'\n', '')) <= 1,
    false
  )
);

comment on column public.games.description is 'Game descriptions (2026-12-09): one or two lines under the title on the feed card, like an Instagram caption: 1 to 120 characters, at most one line break, no link, email or phone number (@sap/shared descriptions.ts; the review job checks the words). Null when the game has none.';

-- Players read it as they read the rest of a published game (20261119040000_creators.sql: every column but submitted_by).
grant select (description) on table public.games to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The listing's check: 20261208030000_reviews.sql's, with the description.
-- ---------------------------------------------------------------------------------------------

-- The first thing wrong with a published studio game's listing (the studio's swipeandplay.json as the job read it from the
-- zip), or null: {title, moods, length, category, handleMode?, description?}, nothing else. title 1 to 60 characters with
-- no control characters; moods 0 to 3 of the vocabulary, each once; length short or medium; category one of the catalog's;
-- handleMode (the listing's needsVerticalInput) true or false; description (2026-12-09) null, or 1 to 120 characters on
-- at most two lines, tidy, with no control character but the line break.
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
    if not (v_key = any (array['title', 'moods', 'length', 'category', 'handleMode', 'description'])) then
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
  return null;
end;
$$;

comment on function private.review_game_issue(jsonb) is 'The merge, step 7: the first thing wrong with a published studio game''s listing (title, moods, length, category, handleMode; 2026-12-09: description), or null.';

revoke all on function private.review_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. finish_review: 20261209030000_readiness.sql's, copied whole; the description stored with a published game.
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
      v_game := 'u-' || left(replace(p_id::text, '-', ''), 12);   -- @sap/shared studioGameId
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

  update public.reviews r
  set status = v_verdict, reasons = v_reasons, game = v_game, title = coalesce(v_title, r.title), finished_at = v_at
  where r.id = p_id and r.status = 'reviewing';
  return (
    select jsonb_build_object('id', r.id, 'status', r.status, 'game', r.game, 'title', r.title, 'reasons', r.reasons)
    from public.reviews r where r.id = p_id
  );
end;
$$;

comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s, with its readiness when the job sent one that reads and its description when it has one), refused with calm reasons, or error; refused without the job''s secret. 2026-12-09: games.readiness, games.description.';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;
