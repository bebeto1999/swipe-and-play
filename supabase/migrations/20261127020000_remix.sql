-- v2.0 step 22 (e2remix): remix across games. A Studio game may now be a REMIX (`remix`: the game it opened and the chain
-- of credit, oldest first, ending with that game; @sap/deck remix.ts), and a brick on the shelf may be a remix of another
-- brick. A game or brick may say "no remix" (`noRemix`, a field Studio games could already carry). Every check runs again
-- on a remix: it is published through the same publish function and the same SQL as any Studio game (the deck's creator
-- rules, other games' names, the text filter, every picture the caller's own with an approved screening: a remix carries
-- none of the parent's own pictures, Studio swaps them for the pack's). See docs/supabase.md "Studio decks" and
-- docs/engine-v2/README.md "What step 22 built".
--
-- NOT APPLIED by the build (v2.0 step 22 wrote it and tested it locally only): the owner applies it AFTER
-- 20261126010000_studio_decks.sql, 20261126020000_brick_shelf.sql, 20261126030000_brick_reports.sql, the gated catalog's
-- supabase/seed/games-v2.sql and 20261127010000_deck_progress.sql, before a remix is published (without it, a remix is
-- refused at publish: "remix: not a field of a game made in Studio").
--
--   1. private.remix_chain_now(chain, bricks): a chain of credit as it reads TODAY: each credit's name and title from its
--      own row while that game (or brick) is up; one taken down, held or deleted reads "a player" with no title, so a remix
--      never shows a creator more than their own card does, and never once their card is gone.
--   2. private.remix_issue(remix, own id, bricks): a remix's credit, the first thing wrong with it (its shape; the parent is
--      up; the parent does not say no remix; the chain is the parent's chain as it reads today, then the parent, as its card
--      shows it), or null. Led by "remix: ".
--   3. private.publish_issue re-made (step 14d's, every rule kept): a deck's `remix` is checked by remix_issue (the deck
--      without it by creator_deck_issue, unchanged).
--   4. private.brick_publish_issue re-made (step 16's, every rule kept): a brick may carry `remix` (remix_issue over the
--      shelf) and `noRemix` (true or false).
--   5. public.creator_games and public.shelf_bricks re-made: a remix's chain as it reads today (remix_chain_now).
--   6. private.game_remix_counts(game), public.my_game_remixes(game): how many published games remix a game (anywhere in
--      their chain) and how many straight from it, for the game's own creator (Your game's stats).
--
-- Idempotent. No UPDATE or DELETE.

-- ---------------------------------------------------------------------------------------------
-- 1. A chain of credit as it reads today.
-- ---------------------------------------------------------------------------------------------
create or replace function private.remix_chain_now(p_chain jsonb, p_bricks boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case
      when live.creator is not null then jsonb_build_object('id', c.value ->> 'id', 'creator', left(live.creator, 40), 'title', left(live.title, 60))
      else jsonb_build_object('id', c.value ->> 'id', 'creator', 'a player')
    end order by c.ordinality), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_chain) = 'array' then p_chain else '[]'::jsonb end) with ordinality as c(value, ordinality)
  left join lateral (
    select g.creator, g.title from public.games g
    where not p_bricks and g.id = c.value ->> 'id' and g.status = 'published' and g.source = 'engine' and not g.creator_hidden
    union all
    select b.creator, b.title from public.bricks b join public.profiles p on p.id = b.submitted_by
    where p_bricks and b.id = c.value ->> 'id' and b.status = 'published' and p.deleted_at is null and p.creator_status = 'visible'
    limit 1
  ) live on true
$$;

comment on function private.remix_chain_now(jsonb, boolean) is 'v2.0 step 22: a remix''s chain of credit as it reads today: each credit''s creator and title from its own published row (a game, or with p_bricks a brick on the shelf), "a player" with no title for one that is not up any more.';

revoke all on function private.remix_chain_now(jsonb, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. A remix's credit.
-- ---------------------------------------------------------------------------------------------
create or replace function private.remix_issue(p_remix jsonb, p_own text, p_bricks boolean default false)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_noun constant text := case when p_bricks then 'brick' else 'game' end;
  v_of text;
  v_key text;
  v_credit jsonb;
  v_creator text;
  v_title text;
  v_definition jsonb;
  v_expected jsonb;
begin
  if p_remix is null then
    return null;
  end if;
  if jsonb_typeof(p_remix) <> 'object' then
    return 'remix: a remix''s credit is an object';
  end if;
  for v_key in select jsonb_object_keys(p_remix) loop
    if not (v_key = any (array['of', 'chain'])) then
      return format('remix.%s: not part of a remix''s credit', v_key);
    end if;
  end loop;
  v_of := p_remix ->> 'of';
  if coalesce(jsonb_typeof(p_remix -> 'of'), '') <> 'string' or v_of !~ '^[a-z][a-z0-9-]{0,39}$' then
    return format('remix.of: the %s it remixes, by its id', v_noun);
  end if;
  if v_of = p_own then
    return 'remix.of: a remix of itself';
  end if;
  if coalesce(jsonb_typeof(p_remix -> 'chain'), '') <> 'array' or jsonb_array_length(p_remix -> 'chain') not between 1 and 16 then
    return 'remix.chain: 1 to 16 credits';
  end if;
  for v_credit in select jsonb_array_elements(p_remix -> 'chain') loop
    if jsonb_typeof(v_credit) <> 'object' or coalesce(v_credit ->> 'id', '') = p_own then
      return 'remix.chain: each credit is another game''s';
    end if;
  end loop;
  -- The parent: up, and not saying no remix.
  if p_bricks then
    select b.creator, b.title, b.definition into v_creator, v_title, v_definition
    from public.bricks b join public.profiles p on p.id = b.submitted_by
    where b.id = v_of and b.status = 'published' and p.deleted_at is null and p.creator_status = 'visible';
  else
    select g.creator, g.title, g.definition into v_creator, v_title, v_definition
    from public.games g
    where g.id = v_of and g.status = 'published' and g.source = 'engine' and not g.creator_hidden and g.definition is not null;
  end if;
  if v_creator is null then
    return format('remix: the %s it remixes is not up any more', v_noun);
  end if;
  if (v_definition -> 'noRemix') = 'true'::jsonb then
    return format('remix: the %s it remixes says no remix', v_noun);
  end if;
  -- The chain: the parent's own chain as it reads today, then the parent as its card shows it; past 16 the original
  -- stays and the oldest after it go (@sap/deck remixChainOf).
  v_expected := private.remix_chain_now(v_definition #> '{remix,chain}', p_bricks)
    || jsonb_build_array(jsonb_build_object('id', v_of, 'creator', left(v_creator, 40), 'title', left(v_title, 60)));
  if jsonb_array_length(v_expected) > 16 then
    v_expected := jsonb_build_array(v_expected -> 0) || (
      select coalesce(jsonb_agg(e.value order by e.ordinality), '[]'::jsonb)
      from jsonb_array_elements(v_expected) with ordinality as e(value, ordinality)
      where e.ordinality > jsonb_array_length(v_expected) - 15
    );
  end if;
  if (p_remix -> 'chain') is distinct from v_expected then
    return format('remix: the chain of credit is not the remixed %s''s', v_noun);
  end if;
  return null;
end;
$$;

comment on function private.remix_issue(jsonb, text, boolean) is 'v2.0 step 22: the first thing wrong with a remix''s credit (its shape, the parent up and not saying no remix, the chain the parent''s as it reads today then the parent), or null; led by "remix" (with p_bricks, a brick remixed from a brick on the shelf).';

revoke all on function private.remix_issue(jsonb, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. What stops a player publishing a game (step 14d's), a remix's credit checked.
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
  -- v2.0 step 22: a deck's remix credit is remix_issue's; the rest of the deck is creator_deck_issue's, as before.
  v_issue := case when v_deck then private.creator_deck_issue(p_game - 'remix') else private.creator_game_issue(p_game) end;
  if v_issue is not null then
    return 'game: ' || v_issue;
  end if;
  if v_deck and p_game ? 'remix' then
    v_issue := private.remix_issue(p_game -> 'remix', p_game ->> 'id', false);
    if v_issue is not null then
      return case when v_issue like 'remix:%' then v_issue else 'remix: ' || v_issue end;
    end if;
  end if;
  -- A checked picture: the caller's own key and an approved screening of it; the caller 16 or over today, or 13 to 15 with
  -- the screening a DRAWING's. A v1 game's pictures are its slots; a deck's every look (v2.0 step 14d). A remix carries no
  -- picture of the parent's maker (v2.0 step 22: Studio swaps them for the pack's), so this holds for a remix as it stands.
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

comment on function private.publish_issue(uuid, boolean, jsonb) is 'v1.2 step 1: what stops a player publishing a game for everyone (a message led by its category: account, game, picture, owner, removed, paused; since v2.0 step 22 remix), or null. v1.2 step 6: under 16 a picture must be an approved drawing. v2.0 step 14d: a deck''s shape (creator_deck_issue) and every look''s picture. v2.0 step 22: a remix''s credit (remix_issue).';

revoke all on function private.publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. What stops a caller putting a brick on the shelf (step 16's), a remixed brick's credit and "no remix".
-- ---------------------------------------------------------------------------------------------
create or replace function private.brick_publish_issue(p_user uuid, p_anonymous boolean, p_brick jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_deleted timestamptz;
  v_creator_status text;
  v_issue text;
  v_id text;
  v_owner uuid;
  v_status text;
  v_exists boolean;
begin
  select p.kind, p.deleted_at, p.creator_status into v_kind, v_deleted, v_creator_status
  from public.profiles p where p.id = p_user;
  if not found or coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null then
    return 'account: the shelf is for signed-in accounts';
  end if;
  -- v2.0 step 22: a brick's remix credit and its "no remix" are checked here; the rest by creator_brick_issue, as before.
  v_issue := case when jsonb_typeof(p_brick) = 'object' then private.creator_brick_issue(p_brick - 'remix' - 'noRemix') else private.creator_brick_issue(p_brick) end;
  if v_issue is not null then
    return case when v_issue like 'pictures:%' then 'picture: ' else 'game: ' end || v_issue;
  end if;
  if p_brick ? 'noRemix' and jsonb_typeof(p_brick -> 'noRemix') <> 'boolean' then
    return 'game: noRemix: true or false';
  end if;
  if p_brick ? 'remix' then
    v_issue := private.remix_issue(p_brick -> 'remix', p_brick ->> 'brick', true);
    if v_issue is not null then
      return case when v_issue like 'remix:%' then v_issue else 'remix: ' || v_issue end;
    end if;
  end if;
  v_id := p_brick ->> 'brick';
  select b.submitted_by, b.status into v_owner, v_status from public.bricks b where b.id = v_id;
  v_exists := found;
  if v_exists and v_owner <> p_user then
    return format('owner: the brick %s belongs to another player', v_id);
  end if;
  if v_exists and v_status = 'hidden' then
    return format('removed: the brick %s was taken off the shelf', v_id);
  end if;
  -- v2.0 step 16: a brick a report pulled waits for the review; it cannot be put back by sending it again.
  if v_exists and v_status = 'review' then
    return format('paused: the brick %s waits for the review of a report', v_id);
  end if;
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.brick_publish_issue(uuid, boolean, jsonb) is 'v2.0 step 15: what stops a player putting a brick on the shelf (a message led by its category: account, game, picture, owner, removed, paused; since v2.0 step 22 remix), or null. v2.0 step 16: a brick in review is paused. v2.0 step 22: a remixed brick''s credit (remix_issue over the shelf) and its noRemix.';

revoke all on function private.brick_publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. What every player reads: a remix's chain as it reads today.
-- ---------------------------------------------------------------------------------------------
create or replace function public.creator_games(p_ids text[] default null, p_limit integer default 50)
returns table (id text, template text, category text, title text, creator text, creator_handle text, avatar text, moods text[], length text, definition jsonb, published_at timestamptz, preview jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.template, g.category, g.title, g.creator, g.creator_handle, p.avatar, g.moods, g.length,
    g.definition || jsonb_build_object('creator', g.creator)
      || case when jsonb_typeof(g.definition -> 'remix') = 'object'
        then jsonb_build_object('remix', jsonb_build_object('of', g.definition #> '{remix,of}', 'chain', private.remix_chain_now(g.definition #> '{remix,chain}', false)))
        else '{}'::jsonb end,
    coalesce(g.published_at, g.updated_at), g.preview
  from public.games g
  left join public.profiles p on p.id = g.submitted_by
  where g.submitted_by is not null and g.source = 'engine' and g.status = 'published' and not g.creator_hidden
    and g.definition is not null
    and (p_ids is null or g.id = any (p_ids))
  order by g.updated_at desc, g.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

comment on function public.creator_games(text[], integer) is 'v1.1 step 3, v1.2 step 1: published creator games with their definitions and media (poster, clips), newest first (at most 100), for every player''s app to play inline and for the owner''s recorder. v2.0 step 22: a remix''s chain of credit as it reads today (remix_chain_now).';

revoke all on function public.creator_games(text[], integer) from public;
grant execute on function public.creator_games(text[], integer) to anon, authenticated;

create or replace function public.shelf_bricks(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'creator', s.creator, 'brick', s.brick, 'published_at', s.published_at) order by s.published_at desc), '[]'::jsonb)
  from (
    select b.id, b.title, b.creator, b.published_at,
      b.definition || case when jsonb_typeof(b.definition -> 'remix') = 'object'
        then jsonb_build_object('remix', jsonb_build_object('of', b.definition #> '{remix,of}', 'chain', private.remix_chain_now(b.definition #> '{remix,chain}', true)))
        else '{}'::jsonb end as brick
    from public.bricks b
    join public.profiles p on p.id = b.submitted_by
    where b.status = 'published' and p.deleted_at is null and p.creator_status = 'visible'
    order by b.published_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s
$$;

comment on function public.shelf_bricks(integer) is 'v2.0 step 15: the brick shelf for everyone, newest first (at most 100): each brick''s id, title, creator''s name, the brick and when it went on the shelf. v2.0 step 22: a remixed brick''s chain of credit as it reads today.';

revoke all on function public.shelf_bricks(integer) from public;
grant execute on function public.shelf_bricks(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Remixes in the creator's stats.
-- ---------------------------------------------------------------------------------------------
create or replace function private.game_remix_counts(p_game text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'game', p_game,
    'remixes', count(*) filter (where g.definition #> '{remix,chain}' @> jsonb_build_array(jsonb_build_object('id', p_game))),
    'direct', count(*) filter (where g.definition #>> '{remix,of}' = p_game))
  from public.games g
  where g.status = 'published' and g.source = 'engine' and g.id <> p_game and jsonb_typeof(g.definition -> 'remix') = 'object'
$$;

comment on function private.game_remix_counts(text) is 'v2.0 step 22: how many published games remix a game: anywhere in their chain of credit (remixes) and straight from it (direct).';

revoke all on function private.game_remix_counts(text) from public, anon, authenticated;

create or replace function public.my_game_remixes(p_id text)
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
    raise exception 'my_game_remixes needs a signed-in user' using errcode = '42501';
  end if;
  -- Only the game's own creator reads its remixes (a teen's counts are never shown to anyone else).
  if not exists (select 1 from public.games g where g.id = p_id and g.submitted_by = v_user) then
    return null;
  end if;
  return private.game_remix_counts(p_id);
end;
$$;

comment on function public.my_game_remixes(text) is 'v2.0 step 22: for the caller''s own game, how many published games remix it (anywhere in their chain) and how many straight from it; null for a game that is not the caller''s.';

revoke all on function public.my_game_remixes(text) from public, anon;
grant execute on function public.my_game_remixes(text) to authenticated;

notify pgrst, 'reload schema';
