-- v2.0 step 21 (e2progr): the progression stickers on a Studio game. A deck may now carry `progress` (@sap/deck ProgressSchema:
-- the count whose best run the player's device keeps, every card a level, things that come at a best or a level; the fourth
-- sticker, a new game every day, is `daily`, already allowed). The publish function checks it with @sap/deck
-- validateCreatorDeck (the schema, every reference, the things that may wait); the SQL checks its shape as far as SQL can.
-- The player's progress itself is kept on the device that plays (the game origin's storage): no table, nothing stored here.
-- See docs/supabase.md "Studio decks" and docs/engine-v2/README.md "What step 21 built".
--
-- NOT APPLIED by the build (v2.0 step 21 wrote it and tested it locally only): the owner applies it AFTER
-- 20261126010000_studio_decks.sql, 20261126020000_brick_shelf.sql, 20261126030000_brick_reports.sql and the gated catalog's
-- supabase/seed/games-v2.sql, before a Studio game with a progression sticker is published (without it, publish_issue refuses
-- such a deck: "progress: not a field of a game made in Studio").
--
--   1. private.creator_deck_issue re-made (step 16's, every rule kept): `progress` is a field a Studio game may carry, its
--      shape checked (an object of best, levels and at most 8 unlocks, each a thing of the deck waiting for a best from 1 or
--      a level from 2 to the deck's cards, one of the two).
--
-- Nothing else changes. Idempotent. No UPDATE or DELETE.

-- ---------------------------------------------------------------------------------------------
-- 1. A creator's deck (step 16's), and its progression stickers.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_deck_issue(p_game jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['v', 'id', 'source', 'title', 'creator', 'tags', 'length', 'pack', 'tier', 'seed', 'daily', 'noRemix', 'lite', 'dials', 'counts', 'things', 'paths', 'beats', 'cards', 'bricks', 'progress'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_kinds constant text[] := array['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress'];
  v_photo constant text := '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$';
  v_key text;
  v_value jsonb;
  v_art text;
  v_credit jsonb;
  v_unlock jsonb;
  v_things text[];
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
      return format('%s: not a field of a game made in Studio (no preview or remix yet)', v_key);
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
  -- v2.0 step 21 (e2progr): the progression stickers (@sap/deck ProgressSchema; their references and fits are the function's,
  -- validateCreatorDeck): an object of best (a count's local id), levels (true or false) and at most 8 unlocks, each a thing
  -- of the deck with a best (a whole number from 1) or a level (2 to the deck's cards), one of the two.
  if p_game ? 'progress' then
    if jsonb_typeof(p_game -> 'progress') <> 'object' then
      return 'progress: the progression stickers are an object';
    end if;
    for v_key in select jsonb_object_keys(p_game -> 'progress') loop
      if not (v_key = any (array['best', 'levels', 'unlocks'])) then
        return format('progress.%s: not a progression sticker (best, levels, unlocks)', v_key);
      end if;
    end loop;
    if p_game -> 'progress' ? 'best' and coalesce(p_game #>> '{progress,best}', '') !~ '^[a-z][a-z0-9-]{0,23}$' then
      return 'progress.best: a count''s id';
    end if;
    if p_game -> 'progress' ? 'levels' and jsonb_typeof(p_game #> '{progress,levels}') <> 'boolean' then
      return 'progress.levels: true or false';
    end if;
    if p_game -> 'progress' ? 'unlocks' then
      if jsonb_typeof(p_game #> '{progress,unlocks}') <> 'array' or jsonb_array_length(p_game #> '{progress,unlocks}') > 8 then
        return 'progress.unlocks: at most 8 unlocks';
      end if;
      select coalesce(array_agg(t ->> 'id'), '{}') into v_things from jsonb_array_elements(p_game -> 'things') t;
      for v_unlock in select jsonb_array_elements(p_game #> '{progress,unlocks}') loop
        if jsonb_typeof(v_unlock) <> 'object' or not (coalesce(v_unlock ->> 'thing', '') = any (v_things)) then
          return 'progress.unlocks: each unlock names a thing of the game';
        end if;
        if (v_unlock ? 'best') = (v_unlock ? 'level') then
          return 'progress.unlocks: an unlock waits for a best or a level, one of the two';
        end if;
        -- (Nested: SQL does not promise to stop at the first true of an OR, and a cast of a word would fail.)
        if v_unlock ? 'best' then
          if jsonb_typeof(v_unlock -> 'best') <> 'number' or (v_unlock ->> 'best') !~ '^[0-9]{1,7}$' then
            return 'progress.unlocks: a best is a whole number from 1';
          end if;
          if (v_unlock ->> 'best')::integer not between 1 and 1000000 then
            return 'progress.unlocks: a best is a whole number from 1';
          end if;
        end if;
        if v_unlock ? 'level' then
          if jsonb_typeof(v_unlock -> 'level') <> 'number' or (v_unlock ->> 'level') !~ '^[0-9]{1,2}$' then
            return 'progress.unlocks: a level is 2 to the game''s cards';
          end if;
          if (v_unlock ->> 'level')::integer not between 2 and jsonb_array_length(p_game -> 'cards') then
            return 'progress.unlocks: a level is 2 to the game''s cards';
          end if;
        end if;
      end loop;
    end if;
  end if;
  -- v2.0 step 15: the bricks it credits, each one on the shelf under that title and that creator's name; since v2.0 step 16
  -- one waiting for the review of a report still counts (a brick removed after the review does not).
  if p_game ? 'bricks' then
    if jsonb_typeof(p_game -> 'bricks') <> 'array' or jsonb_array_length(p_game -> 'bricks') > 16 then
      return 'bricks: at most 16 credits';
    end if;
    for v_credit in select jsonb_array_elements(p_game -> 'bricks') loop
      if jsonb_typeof(v_credit) <> 'object' or not exists (
        select 1 from public.bricks b
        where b.id = v_credit ->> 'id' and b.status in ('published', 'review') and b.title = v_credit ->> 'title' and b.creator = v_credit ->> 'creator'
      ) then
        return 'bricks: a credit is a brick on the shelf, its title and its creator''s name';
      end if;
    end loop;
  end if;
  return null;
end;
$$;

comment on function private.creator_deck_issue(jsonb) is 'v2.0 step 14d: the first thing wrong with a creator''s deck as far as SQL can check it (its fields, version, id, title, moods, length, tier, cards, things, pack and pictures), or null. The rest is the publish function''s (@sap/deck validateCreatorDeck). v2.0 step 15: a deck may credit bricks, each a published brick on the shelf under that title and creator; since step 16 a brick waiting for its review counts too. v2.0 step 21: a deck may wear the progression stickers (progress: best, levels, unlocks).';

revoke all on function private.creator_deck_issue(jsonb) from public, anon, authenticated;
