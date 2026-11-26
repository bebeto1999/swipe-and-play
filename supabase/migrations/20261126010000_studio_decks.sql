-- v2.0 step 14d (e2studi): Studio's Publish. A creator game may now be a DECK (JSON v2, "v": 2, @sap/deck): the publish
-- function (apps/api/src/publish.ts) checks it with @sap/deck validateCreatorDeck before it opens the attempt, then the SQL
-- checks again as far as SQL can, exactly as for a v1 game. See docs/supabase.md "Studio decks" and docs/safety.md
-- "Creator games". NOT APPLIED by the build (v2.0 step 14d built and tested locally only): the owner applies it before
-- the publish function's deck branch is deployed.
--
--   1. private.deck_pictures(game): every picture a deck names (each thing's look, its modes' looks, a Dress card's options
--      and its extra rows' options: art, segment, lit), as @sap/deck deckArtRefs reads them.
--   2. private.creator_deck_issue(game): the first thing wrong with a creator's deck as far as SQL can see (the fields a
--      Studio game may carry, the version, the id, an engine game, the title, the moods, the length, the tier, 1 to 50
--      cards of the seven kinds, at most 200 things, the pack's id, every picture a pack slot, a checked picture's key or a
--      library picture), or null. The schema, the caps of the tier, every reference, the fits, the weight and the names
--      are the function's (validateCreatorDeck, deckNameProblems): SQL cannot run zod.
--   3. private.deck_template_key(game), private.deck_category(game): what the games table's template and category hold
--      for a deck (@sap/deck deckTemplateKey: the Lite template it came from, else deck-<first card's kind>; the category
--      of its first card that is not a Dress card: run and arena runner, aim physics, beat timing, ask quiz, tell story).
--   4. private.publish_issue: a deck's shape by creator_deck_issue, its pictures by deck_pictures (the same rules: the
--      caller's own key with an approved screening, a drawing's under 16).
--   5. public.close_publish: a deck is stored with its template key and category (the rest unchanged).
--
-- open_publish, set_creator_clip, creator_games, my_games and feed_next are unchanged (they read creator_game_issue
-- through publish_issue, or the stored columns). The categories stay the five of games_category_check. submit_game (the
-- old review path) still takes v1 games only. Idempotent. Every UPDATE and DELETE is qualified with WHERE.

-- ---------------------------------------------------------------------------------------------
-- 1. Every picture a deck names.
-- ---------------------------------------------------------------------------------------------
create or replace function private.deck_pictures(p_game jsonb)
returns setof text
language sql
immutable
set search_path = ''
as $$
  select x.v #>> '{}'
  from (
    select jsonb_path_query(p_game, 'lax $.things[*].look') as l
    union all select jsonb_path_query(p_game, 'lax $.things[*].modes[*].look')
    union all select jsonb_path_query(p_game, 'lax $.cards[*].options[*].look')
    union all select jsonb_path_query(p_game, 'lax $.cards[*].more[*].options[*].look')
  ) looks
  cross join lateral (values (looks.l -> 'art'), (looks.l -> 'segment'), (looks.l -> 'lit')) as x(v)
  where jsonb_typeof(looks.l) = 'object' and x.v is not null
$$;

comment on function private.deck_pictures(jsonb) is 'v2.0 step 14d: every picture a deck names (things'' looks, their modes'' looks, a Dress card''s options and extra rows: art, segment, lit). Mirrors @sap/deck deckArtRefs.';

revoke all on function private.deck_pictures(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. A creator's deck, as far as SQL can check it.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_deck_issue(p_game jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['v', 'id', 'source', 'title', 'creator', 'tags', 'length', 'pack', 'tier', 'seed', 'daily', 'noRemix', 'lite', 'dials', 'counts', 'things', 'paths', 'beats', 'cards'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_kinds constant text[] := array['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress'];
  v_photo constant text := '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$';
  v_key text;
  v_value jsonb;
  v_art text;
begin
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    return 'the game is not a JSON object';
  end if;
  -- The function holds the deck's JSON to 64 KB; jsonb's text form spaces it out, so SQL allows half as much again.
  if octet_length(p_game::text) > 98304 then
    return 'the game is over 64 KB';
  end if;
  for v_key in select jsonb_object_keys(p_game) loop
    if not (v_key = any (v_allowed)) then
      return format('%s: not a field of a game made in Studio (no preview, remix or bricks yet)', v_key);
    end if;
  end loop;
  if jsonb_typeof(p_game -> 'v') is distinct from 'number' or (p_game ->> 'v') <> '2' then
    return 'v: a deck says v: 2';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'id'), '') <> 'string' or (p_game ->> 'id') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'id: lower-case letters, digits and dashes, starting with a letter';
  end if;
  if p_game ? 'source' and p_game ->> 'source' is distinct from 'engine' then
    return 'source: a game made in Studio is an engine game';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'title'), '') <> 'string' or char_length(p_game ->> 'title') not between 1 and 60 then
    return 'title: 1 to 60 characters';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'tags'), '') <> 'array' or jsonb_array_length(p_game -> 'tags') > 3 then
    return 'tags: at most 3 moods';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'tags') loop
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or not ((v_value #>> '{}') = any (v_moods)) then
      return 'tags: a mood of the vocabulary';
    end if;
  end loop;
  if (select count(distinct t) from jsonb_array_elements_text(p_game -> 'tags') t) <> jsonb_array_length(p_game -> 'tags') then
    return 'tags: a mood is listed twice';
  end if;
  if coalesce(p_game ->> 'length', '') not in ('short', 'medium') then
    return 'length: short or medium';
  end if;
  if p_game ? 'tier' and coalesce(p_game ->> 'tier', '') not in ('free', 'studio') then
    return 'tier: free or studio';
  end if;
  if p_game ? 'pack' and coalesce(p_game ->> 'pack', '') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'pack: a pack''s id';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'cards'), '') <> 'array' or jsonb_array_length(p_game -> 'cards') not between 1 and 50 then
    return 'cards: 1 to 50 cards';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'cards') loop
    if jsonb_typeof(v_value) <> 'object' or not (coalesce(v_value ->> 'kind', '') = any (v_kinds)) then
      return 'cards: each card one of the seven kinds';
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_game -> 'things'), '') <> 'array' or jsonb_array_length(p_game -> 'things') > 200 then
    return 'things: at most 200 things';
  end if;
  -- Every picture: the pack's slot, a checked picture's key (publish_issue checks whose and its screening) or a library picture.
  for v_art in select private.deck_pictures(p_game) loop
    if v_art is null or not (
      v_art ~ '^pack:[a-z][a-z0-9-]{0,39}$'
      or v_art ~ v_photo
      or v_art ~ '^/library/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*\.svg$'
    ) then
      return 'pictures: a picture is the pack''s, a checked one or the library''s';
    end if;
  end loop;
  return null;
end;
$$;

comment on function private.creator_deck_issue(jsonb) is 'v2.0 step 14d: the first thing wrong with a creator''s deck as far as SQL can check it (its fields, version, id, title, moods, length, tier, cards, things, pack and pictures), or null. The rest is the publish function''s (@sap/deck validateCreatorDeck).';

revoke all on function private.creator_deck_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. What a deck's row holds as its template and category.
-- ---------------------------------------------------------------------------------------------
create or replace function private.deck_template_key(p_game jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_game #>> '{lite,template}', 'deck-' || coalesce(p_game #>> '{cards,0,kind}', 'run'))
$$;

comment on function private.deck_template_key(jsonb) is 'v2.0 step 14d: a deck''s template key (the Lite template it came from, else deck-<its first card''s kind>). Mirrors @sap/deck deckTemplateKey.';

revoke all on function private.deck_template_key(jsonb) from public, anon, authenticated;

create or replace function private.deck_category(p_game jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce((
    select case c.value ->> 'kind' when 'run' then 'runner' when 'arena' then 'runner' when 'aim' then 'physics' when 'beat' then 'timing' when 'ask' then 'quiz' when 'tell' then 'story' end
    from jsonb_array_elements(p_game -> 'cards') with ordinality as c(value, n)
    where c.value ->> 'kind' is distinct from 'dress'
    order by c.n
    limit 1
  ), 'story')
$$;

comment on function private.deck_category(jsonb) is 'v2.0 step 14d: a deck''s category (its first card that is not a Dress card: run and arena runner, aim physics, beat timing, ask quiz, tell story; a deck of Dress cards alone story).';

revoke all on function private.deck_category(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. What stops a caller publishing a game for everyone (v1.2 step 6's, with a deck's shape and pictures).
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
  v_deck boolean := jsonb_typeof(p_game) = 'object' and (p_game ->> 'v') = '2';
begin
  select p.kind, p.age_band, p.deleted_at, p.creator_status into v_kind, v_band, v_deleted, v_creator_status
  from public.profiles p where p.id = p_user;
  if not found or coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null then
    return 'account: publishing for everyone is for signed-in accounts';
  end if;
  v_issue := case when v_deck then private.creator_deck_issue(p_game) else private.creator_game_issue(p_game) end;
  if v_issue is not null then
    return 'game: ' || v_issue;
  end if;
  -- A checked picture: the caller's own key and an approved screening of it; the caller 16 or over today, or 13 to 15 with
  -- the screening a DRAWING's. A v1 game's pictures are its slots; a deck's every look (v2.0 step 14d).
  for v_slot, v_path in
    select a.key, a.value from jsonb_each_text(case when v_deck then '{}'::jsonb else p_game -> 'assets' end) a
    union all
    select 'look', d from private.deck_pictures(case when v_deck then p_game else '{}'::jsonb end) d
  loop
    if v_path like 'photos/%' then
      if split_part(v_path, '/', 2) <> p_user::text then
        return format('picture: %s is a picture checked for another player', case when v_deck then 'a look' else 'assets.' || v_slot end);
      end if;
      if v_band is distinct from 'adult' and not (
        v_band is not distinct from 'teen'
        and exists (select 1 from public.photo_checks c where c.user_id = p_user and c.key = v_path and c.verdict = 'approved' and c.drawing)
      ) then
        return format('picture: %s: own pictures are for players of 16 and over (drawings for 13 and over)', case when v_deck then 'a look' else 'assets.' || v_slot end);
      end if;
      if not exists (select 1 from public.photo_checks c where c.user_id = p_user and c.key = v_path and c.verdict = 'approved') then
        return format('picture: %s has no approved check', case when v_deck then 'a look' else 'assets.' || v_slot end);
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
  if v_exists and v_status = 'review' and exists (select 1 from public.reports r where r.game = v_id and r.status = 'open') then
    return format('paused: the game %s waits for the review of a report', v_id);
  end if;
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.publish_issue(uuid, boolean, jsonb) is 'v1.2 step 1: what stops a player publishing a game for everyone (a message led by its category: account, game, picture, owner, removed, paused), or null. v1.2 step 6: under 16 a picture must be an approved drawing. v2.0 step 14d: a deck''s shape (creator_deck_issue) and every look''s picture.';

revoke all on function private.publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Closing an attempt: v1.2 step 1's, a deck stored with its template key and category.
-- ---------------------------------------------------------------------------------------------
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
  v_template text;
  v_category text;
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
  -- v2.0 step 14d: a deck's template key and category; a v1 game's template and its shape's category.
  if (v_game ->> 'v') = '2' then
    v_template := private.deck_template_key(v_game);
    v_category := private.deck_category(v_game);
  else
    v_template := v_game ->> 'template';
    v_category := private.template_shape(v_template) ->> 'category';
  end if;
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  v_creator := coalesce(v_handle, private.creator_name(v_user, false));
  v_game := v_game || jsonb_build_object('creator', v_creator);
  select g.status into v_from from public.games g where g.id = v_id for update;
  v_exists := found;
  if v_exists then
    update public.games g
    set template = v_template, title = v_game ->> 'title', creator = v_creator, creator_handle = v_handle, creator_hidden = false,
      category = v_category, moods = array(select jsonb_array_elements_text(v_game -> 'tags')), length = v_game ->> 'length',
      definition = v_game, preview = case when p_poster is null then null else jsonb_build_object('poster', p_poster) end,
      handle_mode = false, status = 'published', published_at = v_at, updated_at = v_at
    where g.id = v_id and g.submitted_by = v_user;
  else
    insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at)
    values (v_id, 'engine', v_template, v_game ->> 'title', v_creator, v_handle, false, v_category, array(select jsonb_array_elements_text(v_game -> 'tags')), v_game ->> 'length', v_game,
      case when p_poster is null then null else jsonb_build_object('poster', p_poster) end, false, 'published', v_user, v_at, v_at, v_at);
  end if;
  update private.game_publishes x set verdict = 'passed', definition = null, poster = p_poster, closed_at = v_at where x.id = p_id;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (v_id, 'publish', v_from, 'published', 0, 'the publish checks passed', 'publish checks');
  return jsonb_build_object('id', v_id, 'status', 'published', 'creator', v_creator, 'published_at', v_at, 'poster', p_poster);
end;
$$;

comment on function public.close_publish(text, bigint, text, text, text) is 'v1.2 step 1: the publish function closes an attempt (the service secret, the caller''s token): passed publishes the game for everyone at once (poster first, no clip yet); refused or error publishes nothing. v2.0 step 14d: a deck is stored with its template key and category.';

revoke all on function public.close_publish(text, bigint, text, text, text) from public, anon;
grant execute on function public.close_publish(text, bigint, text, text, text) to authenticated;

notify pgrst, 'reload schema';
