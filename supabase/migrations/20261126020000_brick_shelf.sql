-- v2.0 step 15 (e2brick): the brick shelf. Studio's Brick Maker groups things (with their stickers, touch rules and modes),
-- the counts they carry and a card's rule cards into a BRICK (JSON v2's fragment, @sap/deck BrickSchema); an account puts
-- one on the shelf for everyone through the publish function's brick branch (apps/api/src/publish.ts: @sap/deck
-- validateCreatorBrick, then the SQL here, other games' names, the text filter), and anyone building in Studio drops one
-- into a game, credited on the deck (its "bricks"). See docs/supabase.md "The brick shelf" and docs/safety.md "Creator
-- games". NOT APPLIED by the build (v2.0 step 15 built and tested locally only): the owner applies it AFTER
-- 20261126010000_studio_decks.sql and before the function's brick branch is deployed.
--
--   1. public.bricks: the shelf (one row a brick: its id, title, the creator's name the server put on it, the brick, its
--      status published or hidden, who sent it); no client reads or writes the table (shelf_bricks reads it).
--   2. private.brick_publishes: every attempt (the daily limit counts them; a refused one keeps its reason, never its text).
--   3. private.creator_brick_issue(brick): the first thing wrong with a brick as far as SQL can see (its fields, version,
--      id, title, 1 to 200 things, at most 12 rule cards, at most 60 placements, every picture a pack slot or a library
--      picture: no own picture in a brick), or null. The schema, the references and the fits are the function's.
--   4. private.brick_publish_issue(user, anonymous, brick): an ACCOUNT, the shape, the id the sender's (owner), not taken off
--      the shelf (removed), the creator's standing (paused).
--   5. public.open_brick_publish, public.close_brick_publish (the service secret): open-then-close as a game's publish,
--      the limit of publishes_per_day (10) for bricks apart from games.
--   6. public.shelf_bricks(limit): the shelf for everyone, newest first (anyone, guests too).
--   7. private.creator_deck_issue re-made (14d's): a deck may credit bricks ("bricks"), each one a published brick on the
--      shelf under that title and creator's name; stable (it reads the shelf).
--   8. public.delete_my_data re-made (v1.2 step 1's): the caller's bricks and attempts go too.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE.

-- ---------------------------------------------------------------------------------------------
-- 1. The shelf.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.bricks (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{0,39}$'),
  title text not null check (char_length(title) between 1 and 60),
  creator text not null,
  definition jsonb not null,
  status text not null default 'published' check (status in ('published', 'hidden')),
  submitted_by uuid not null references public.profiles (id),
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.bricks is 'v2.0 step 15: the brick shelf. One row a brick put on the shelf by the publish function''s brick branch (close_brick_publish); read through shelf_bricks. No client reads or writes it.';

create index if not exists bricks_shelf_idx on public.bricks (status, published_at desc);

alter table public.bricks enable row level security;
revoke all on table public.bricks from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Every attempt to put a brick on the shelf.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.brick_publishes (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  brick text not null,
  at timestamptz not null default now(),
  verdict text not null default 'pending' check (verdict in ('pending', 'passed', 'refused', 'error')),
  reason text check (reason is null or reason in ('title', 'words', 'picture', 'game')),
  -- The brick as opened (the close stores exactly this); emptied when the attempt closes.
  definition jsonb,
  closed_at timestamptz
);

comment on table private.brick_publishes is 'v2.0 step 15: one row per attempt to put a brick on the shelf (open_brick_publish); the daily limit counts them. Server only.';

create index if not exists brick_publishes_user_at_idx on private.brick_publishes (user_id, at desc);

alter table private.brick_publishes enable row level security;
revoke all on table private.brick_publishes from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. A creator's brick, as far as SQL can check it.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_brick_issue(p_brick jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['v', 'brick', 'title', 'creator', 'things', 'counts', 'paths', 'beats', 'moments', 'put'];
  v_key text;
  v_art text;
begin
  if p_brick is null or jsonb_typeof(p_brick) <> 'object' then
    return 'the brick is not a JSON object';
  end if;
  -- The function holds a brick's JSON to 32 KB; jsonb's text form spaces it out, so SQL allows half as much again.
  if octet_length(p_brick::text) > 49152 then
    return 'the brick is over 32 KB';
  end if;
  for v_key in select jsonb_object_keys(p_brick) loop
    if not (v_key = any (v_allowed)) then
      return format('%s: not a field of a brick', v_key);
    end if;
  end loop;
  if jsonb_typeof(p_brick -> 'v') is distinct from 'number' or (p_brick ->> 'v') <> '2' then
    return 'v: a brick says v: 2';
  end if;
  if coalesce(jsonb_typeof(p_brick -> 'brick'), '') <> 'string' or (p_brick ->> 'brick') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'brick: lower-case letters, digits and dashes, starting with a letter';
  end if;
  if coalesce(jsonb_typeof(p_brick -> 'title'), '') <> 'string' or char_length(p_brick ->> 'title') not between 1 and 60 then
    return 'title: 1 to 60 characters';
  end if;
  if coalesce(jsonb_typeof(p_brick -> 'things'), '') <> 'array' or jsonb_array_length(p_brick -> 'things') not between 1 and 200 then
    return 'things: 1 to 200 things';
  end if;
  if p_brick ? 'moments' and (jsonb_typeof(p_brick -> 'moments') <> 'array' or jsonb_array_length(p_brick -> 'moments') > 12) then
    return 'moments: at most 12 rule cards';
  end if;
  if p_brick ? 'put' and (jsonb_typeof(p_brick -> 'put') <> 'array' or jsonb_array_length(p_brick -> 'put') > 60) then
    return 'put: at most 60 placements';
  end if;
  -- Every picture: a pack slot or a library picture (deck_pictures reads a brick's things and their modes as a deck's).
  for v_art in select private.deck_pictures(p_brick) loop
    if v_art is null or not (
      v_art ~ '^pack:[a-z][a-z0-9-]{0,39}$'
      or v_art ~ '^/library/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*\.svg$'
    ) then
      return 'pictures: a brick''s picture is the pack''s or the library''s';
    end if;
  end loop;
  return null;
end;
$$;

comment on function private.creator_brick_issue(jsonb) is 'v2.0 step 15: the first thing wrong with a creator''s brick as far as SQL can check it (its fields, version, id, title, things, rule cards, placements and pictures: pack or library only), or null. The rest is the publish function''s (@sap/deck validateCreatorBrick).';

revoke all on function private.creator_brick_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. What stops a caller putting a brick on the shelf.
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
  v_issue := private.creator_brick_issue(p_brick);
  if v_issue is not null then
    return case when v_issue like 'pictures:%' then 'picture: ' else 'game: ' end || v_issue;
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
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.brick_publish_issue(uuid, boolean, jsonb) is 'v2.0 step 15: what stops a player putting a brick on the shelf (a message led by its category: account, game, picture, owner, removed, paused), or null.';

revoke all on function private.brick_publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Opening and closing an attempt (the publish function only: the service secret, the caller's token).
-- ---------------------------------------------------------------------------------------------
create or replace function public.open_brick_publish(p_secret text, p_brick jsonb)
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
    raise exception 'open_brick_publish: only the publish function opens a publish' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'open_brick_publish needs a signed-in user' using errcode = '42501';
  end if;
  v_issue := private.brick_publish_issue(v_user, v_anonymous, p_brick);
  if v_issue is not null then
    if v_issue like 'game:%' or v_issue like 'picture:%' then
      raise exception 'open_brick_publish: %', v_issue using errcode = '22023';
    end if;
    raise exception 'open_brick_publish: %', v_issue using errcode = '42501';
  end if;
  -- One attempt at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_brick_publish:' || v_user::text, 0));
  select count(*) into v_count from private.brick_publishes x where x.user_id = v_user and x.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'brick limit: at most % bricks a day per player', v_limit
      using errcode = 'check_violation', constraint = 'bricks_publish_daily_limit',
        hint = 'The brick stays on the creator''s device and can go on the shelf again tomorrow.';
  end if;
  insert into private.brick_publishes (user_id, brick, definition) values (v_user, p_brick ->> 'brick', p_brick) returning id into v_id;
  return jsonb_build_object('id', v_id, 'brick', p_brick ->> 'brick');
end;
$$;

comment on function public.open_brick_publish(text, jsonb) is 'v2.0 step 15: the publish function opens an attempt to put a brick on the shelf (the service secret, the caller''s token): every SQL check, then the daily limit, before any model runs.';

revoke all on function public.open_brick_publish(text, jsonb) from public, anon;
grant execute on function public.open_brick_publish(text, jsonb) to authenticated;

create or replace function public.close_brick_publish(p_secret text, p_id bigint, p_verdict text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_attempt private.brick_publishes%rowtype;
  v_brick jsonb;
  v_id text;
  v_issue text;
  v_handle text;
  v_creator text;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_brick_publish: only the publish function closes a publish' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'close_brick_publish needs a signed-in user' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('passed', 'refused', 'error') then
    raise exception 'close_brick_publish: verdict: passed, refused or error' using errcode = '22023';
  end if;
  if p_verdict = 'refused' and (p_reason is null or p_reason not in ('title', 'words', 'picture', 'game')) then
    raise exception 'close_brick_publish: a refusal needs its reason (title, words, picture or game)' using errcode = '22023';
  end if;
  select * into v_attempt from private.brick_publishes x where x.id = p_id and x.user_id = v_user and x.verdict = 'pending' for update;
  if not found then
    raise exception 'close_brick_publish: no open publish of yours' using errcode = 'P0002';
  end if;
  if p_verdict <> 'passed' then
    update private.brick_publishes x set verdict = p_verdict, reason = case when p_verdict = 'refused' then p_reason end, definition = null, closed_at = v_at where x.id = p_id;
    return jsonb_build_object('id', p_id, 'verdict', p_verdict);
  end if;
  v_brick := v_attempt.definition;
  v_id := v_brick ->> 'brick';
  -- Every check again, under the per-player lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_brick_publish:' || v_user::text, 0));
  v_issue := private.brick_publish_issue(v_user, v_anonymous, v_brick);
  if v_issue is not null then
    update private.brick_publishes x set verdict = 'error', definition = null, closed_at = v_at where x.id = p_id;
    if v_issue like 'game:%' or v_issue like 'picture:%' then
      raise exception 'close_brick_publish: %', v_issue using errcode = '22023';
    end if;
    raise exception 'close_brick_publish: %', v_issue using errcode = '42501';
  end if;
  -- The name on the brick is the server's (the account's handle, else its first name), as a game's.
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  v_creator := coalesce(v_handle, private.creator_name(v_user, false));
  v_brick := v_brick || jsonb_build_object('creator', v_creator);
  insert into public.bricks as b (id, title, creator, definition, status, submitted_by, published_at, created_at, updated_at)
  values (v_id, v_brick ->> 'title', v_creator, v_brick, 'published', v_user, v_at, v_at, v_at)
  on conflict (id) do update set title = excluded.title, creator = excluded.creator, definition = excluded.definition, published_at = excluded.published_at, updated_at = excluded.updated_at
  where b.submitted_by = v_user and b.status = 'published';
  update private.brick_publishes x set verdict = 'passed', definition = null, closed_at = v_at where x.id = p_id;
  return jsonb_build_object('id', v_id, 'status', 'published', 'creator', v_creator, 'published_at', v_at);
end;
$$;

comment on function public.close_brick_publish(text, bigint, text, text) is 'v2.0 step 15: the publish function closes an attempt to put a brick on the shelf (the service secret, the caller''s token): passed stores it on the shelf for everyone under the account''s name; refused or error stores nothing.';

revoke all on function public.close_brick_publish(text, bigint, text, text) from public, anon;
grant execute on function public.close_brick_publish(text, bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The shelf for everyone (anyone may read it: a brick holds no one's own picture and passed the text filter).
-- ---------------------------------------------------------------------------------------------
create or replace function public.shelf_bricks(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'creator', s.creator, 'brick', s.definition, 'published_at', s.published_at) order by s.published_at desc), '[]'::jsonb)
  from (
    select b.id, b.title, b.creator, b.definition, b.published_at
    from public.bricks b
    join public.profiles p on p.id = b.submitted_by
    where b.status = 'published' and p.deleted_at is null and p.creator_status = 'visible'
    order by b.published_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s
$$;

comment on function public.shelf_bricks(integer) is 'v2.0 step 15: the brick shelf for everyone, newest first (at most 100): each brick''s id, title, creator''s name, the brick and when it went on the shelf.';

revoke all on function public.shelf_bricks(integer) from public;
grant execute on function public.shelf_bricks(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. A creator's deck (v2.0 step 14d's), with the bricks it credits.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_deck_issue(p_game jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['v', 'id', 'source', 'title', 'creator', 'tags', 'length', 'pack', 'tier', 'seed', 'daily', 'noRemix', 'lite', 'dials', 'counts', 'things', 'paths', 'beats', 'cards', 'bricks'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_kinds constant text[] := array['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress'];
  v_photo constant text := '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$';
  v_key text;
  v_value jsonb;
  v_art text;
  v_credit jsonb;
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
  -- v2.0 step 15: the bricks it credits, each one on the shelf for everyone under that title and that creator's name.
  if p_game ? 'bricks' then
    if jsonb_typeof(p_game -> 'bricks') <> 'array' or jsonb_array_length(p_game -> 'bricks') > 16 then
      return 'bricks: at most 16 credits';
    end if;
    for v_credit in select jsonb_array_elements(p_game -> 'bricks') loop
      if jsonb_typeof(v_credit) <> 'object' or not exists (
        select 1 from public.bricks b
        where b.id = v_credit ->> 'id' and b.status = 'published' and b.title = v_credit ->> 'title' and b.creator = v_credit ->> 'creator'
      ) then
        return 'bricks: a credit is a brick on the shelf, its title and its creator''s name';
      end if;
    end loop;
  end if;
  return null;
end;
$$;

comment on function private.creator_deck_issue(jsonb) is 'v2.0 step 14d: the first thing wrong with a creator''s deck as far as SQL can check it (its fields, version, id, title, moods, length, tier, cards, things, pack and pictures), or null. The rest is the publish function''s (@sap/deck validateCreatorDeck). v2.0 step 15: a deck may credit bricks, each a published brick on the shelf under that title and creator.';

revoke all on function private.creator_deck_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: v1.2 step 1's, plus the caller's bricks and its attempts to put one on the shelf.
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
  v_bricks integer;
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
  -- v2.0 step 15: the caller's bricks on the shelf and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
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
    'publishes', v_publishes, 'bricks', v_bricks
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
