-- v1.1 step 3 (soccrtr): creators are people. See docs/supabase.md "Creators" and docs/safety.md
-- "Creators and their pages".
--
-- A creator is a handle and an avatar: the HOUSE account (the team: every first-party catalog game, its
-- own creator page, not an auth user) and players with an ACCOUNT who picked a handle (guests have none).
--
--   1. profiles: handle (unique, lower-case letters, digits, underscores, 3 to 20), avatar (a library
--      avatar: no photos, for every age), creator_status (visible, review, hidden). Written only through
--      public.set_creator_identity; private.handle_issue holds the rules (@sap/shared creators.ts mirrors
--      them: apps/web/src/supabase/schema.test.ts compares the lists).
--   2. private.house_creators: the house account's row.
--   3. games: creator_handle (public), creator_hidden (a reported creator's games, pending review); clients
--      read published games no longer by the whole row: every column but submitted_by.
--   4. public.creators (a view of the public creator fields only: handle, name, avatar, house), the
--      creator page (public.creator_page), published creator games with their definitions
--      (public.creator_games), real counts (public.game_counts) from 20 plays (private.counts_min), and
--      public.check_handle for the picker.
--   5. public.game_bests (each player's best per game, folded from play-exit every 10 minutes) and
--      public.score_rank: how many players beat a score, from 20 players.
--   6. follows: counted for accounts only; a creator's handle change moves its followers.
--   7. reports on a creator (reports.creator): the first report hides the creator's page and games pending
--      review (the house account's wait for the review, nothing hidden); private.creator_review_queue,
--      private.restore_creator, private.remove_creator.
--   8. submit_game writes the sender's handle on its games; feed_next skips hidden creators' games, ranks
--      a followed creator's games higher (rank_config follow_boost, personalized only) and caps creators by
--      handle (the house account's games each count apart).
--   9. delete_my_data: also the caller's bests, its handle and avatar, and the follows of its handle.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. Handles and avatars on profiles.
-- ---------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists handle text;
alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists creator_status text not null default 'visible';

alter table public.profiles drop constraint if exists profiles_handle_shape;
alter table public.profiles add constraint profiles_handle_shape check (handle is null or handle ~ '^[a-z0-9_]{3,20}$');
alter table public.profiles drop constraint if exists profiles_avatar_shape;
alter table public.profiles add constraint profiles_avatar_shape check (avatar is null or avatar in (
  'star-pink', 'bolt-lime', 'heart-ink', 'moon-paper', 'drop-pink', 'leaf-lime', 'note-ink', 'flower-paper',
  'wave-pink', 'diamond-lime', 'cloud-ink', 'smile-paper'
));
alter table public.profiles drop constraint if exists profiles_creator_status_check;
alter table public.profiles add constraint profiles_creator_status_check check (creator_status in ('visible', 'review', 'hidden'));

create unique index if not exists profiles_handle_key on public.profiles (handle) where handle is not null;

comment on column public.profiles.handle is 'v1.1 step 3: the creator handle of an account (public on its creator page and cards); null for guests and accounts that have not picked one.';
comment on column public.profiles.avatar is 'v1.1 step 3: a library avatar id (drawn in code by the app; no photos).';
comment on column public.profiles.creator_status is 'v1.1 step 3: visible; review (a report hid the creator page and games pending review); hidden (removed by the review).';

-- The library avatars a player may pick (@sap/shared AVATARS).
create or replace function private.library_avatars()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'star-pink', 'bolt-lime', 'heart-ink', 'moon-paper', 'drop-pink', 'leaf-lime', 'note-ink', 'flower-paper',
    'wave-pink', 'diamond-lime', 'cloud-ink', 'smile-paper'
  ]::text[]
$$;

-- The no-invented-counts rule (@sap/shared COUNTS_MIN): no count is shown below this many.
create or replace function private.counts_min()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 20
$$;

-- What is wrong with a handle, or null (@sap/shared handleProblem, the same order and lists):
-- short, long, characters, reserved, house (passes for the platform), blocked (a bad word).
create or replace function private.handle_issue(p_handle text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_reserved constant text[] := array[
    'swipeandplay', 'swipe_and_play', 'swipe', 'play', 'sap', 'admin', 'administrator', 'mod', 'moderator',
    'support', 'help', 'staff', 'team', 'official', 'owner', 'root', 'system', 'security', 'safety', 'review',
    'report', 'reports', 'creator', 'creators', 'guest', 'anonymous', 'everyone', 'null', 'undefined', 'me',
    'you', 'feed', 'discover', 'create', 'activity', 'profile', 'settings', 'saved', 'about', 'api', 'www',
    'app', 'games', 'game', 'house', 'google', 'apple'
  ];
  v_platform constant text[] := array[
    'swipeandplay', 'swipenplay', 'swipeplay', 'official', 'admin', 'moderator', 'support', 'staff'
  ];
  v_blocked constant text[] := array[
    'fuck', 'fck', 'shit', 'cunt', 'bitch', 'nigg', 'fag', 'slut', 'whore', 'porn', 'wanker', 'twat',
    'dildo', 'pussy', 'penis', 'vagina', 'bastard', 'nazi', 'hitler', 'retard'
  ];
  v_segments constant text[] := array[
    'ass', 'arse', 'cock', 'dick', 'tit', 'tits', 'cum', 'sex', 'sexy', 'rape', 'rapist', 'wank', 'kys', 'boob',
    'boobs', 'nude', 'nudes', 'horny', 'kkk'
  ];
  v_bare text;
  v_letters text[];
  v_word text;
  v_part text;
begin
  if p_handle is null or char_length(p_handle) < 3 then
    return 'short';
  end if;
  if char_length(p_handle) > 20 then
    return 'long';
  end if;
  if p_handle !~ '^[a-z0-9_]{3,20}$' or p_handle !~ '[a-z0-9]' then
    return 'characters';
  end if;
  if p_handle = any (v_reserved) then
    return 'reserved';
  end if;
  -- The letters as a reader sees them: underscores dropped, digits read as letters (1 as i, then as l).
  v_bare := replace(p_handle, '_', '');
  v_letters := array[translate(v_bare, '01345789', 'oieastbg'), translate(v_bare, '01345789', 'oleastbg')];
  foreach v_word in array v_letters loop
    if v_word = any (v_reserved) or exists (select 1 from unnest(v_platform) w where position(w in v_word) > 0) then
      return 'house';
    end if;
  end loop;
  foreach v_word in array v_letters loop
    if exists (select 1 from unnest(v_blocked) w where position(w in v_word) > 0) then
      return 'blocked';
    end if;
  end loop;
  foreach v_part in array array_remove(string_to_array(p_handle, '_'), '') loop
    if v_part = any (v_segments) or translate(v_part, '01345789', 'oieastbg') = any (v_segments) or translate(v_part, '01345789', 'oleastbg') = any (v_segments) then
      return 'blocked';
    end if;
  end loop;
  foreach v_word in array v_letters loop
    if v_word = any (v_segments) then
      return 'blocked';
    end if;
  end loop;
  return null;
end;
$$;

comment on function private.handle_issue(text) is 'v1.1 step 3: what is wrong with a handle (short, long, characters, reserved, house, blocked), or null. Mirrors @sap/shared handleProblem.';

revoke all on function private.library_avatars() from public, anon, authenticated;
revoke all on function private.counts_min() from public, anon, authenticated;
revoke all on function private.handle_issue(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The house account: the team, credited with every first-party game (not an auth user).
-- ---------------------------------------------------------------------------------------------
create table if not exists private.house_creators (
  handle text primary key check (handle ~ '^[a-z0-9_]{3,20}$'),
  name text not null check (char_length(name) between 1 and 40),
  avatar text not null,
  created_at timestamptz not null default now()
);

comment on table private.house_creators is 'v1.1 step 3: the house account (the team) behind the first-party catalog. Server only; public through public.creators.';

alter table private.house_creators enable row level security;
revoke all on table private.house_creators from public, anon, authenticated;

insert into private.house_creators (handle, name, avatar) values ('swipeandplay', 'Swipe And Play', 'mark')
on conflict (handle) do update set name = excluded.name, avatar = excluded.avatar;

-- ---------------------------------------------------------------------------------------------
-- 3. games: the creator's handle, and a reported creator's games held back.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists creator_handle text;
alter table public.games add column if not exists creator_hidden boolean not null default false;

alter table public.games drop constraint if exists games_creator_handle_shape;
alter table public.games add constraint games_creator_handle_shape check (creator_handle is null or creator_handle ~ '^[a-z0-9_]{3,20}$');

create index if not exists games_creator_handle_idx on public.games (creator_handle) where creator_handle is not null;

comment on column public.games.creator_handle is 'v1.1 step 3: the creator''s handle (the house account''s for the catalog, from supabase/seed/games.sql; the sender''s for a creator game).';
comment on column public.games.creator_hidden is 'v1.1 step 3: true while the creator''s page is held for review (a report) or removed: the game is out of every feed and list.';

-- Clients read published games of visible creators, every column but submitted_by (the sender's user id).
revoke all on table public.games from anon, authenticated;
grant select (id, source, template, title, creator, creator_handle, category, moods, length, definition, build_url, preview, handle_mode, status, created_at, updated_at)
  on table public.games to anon, authenticated;

drop policy if exists "games: read published" on public.games;
create policy "games: read published" on public.games
  for select to anon, authenticated
  using (status = 'published' and not creator_hidden);

-- ---------------------------------------------------------------------------------------------
-- 4. The public creator fields, the creator page, creator games, counts, the picker's check.
-- ---------------------------------------------------------------------------------------------

-- Only the public fields: the handle, the name it shows (the house account's name, else the handle), the
-- avatar and whether it is the house account. A player is listed once a game of theirs is published and
-- their page is not held. Runs as its owner (the profiles' own rows are private to each player).
create or replace view public.creators with (security_invoker = false) as
select h.handle, h.name, h.avatar, true as house
from private.house_creators h
union all
select p.handle, p.handle as name, p.avatar, false as house
from public.profiles p
where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
  and exists (select 1 from public.games g where g.submitted_by = p.id and g.status = 'published' and not g.creator_hidden);

comment on view public.creators is 'v1.1 step 3: the public creator fields (handle, name, avatar, house) of the house account and of players with a published game. Nothing else about a player.';

revoke all on table public.creators from public, anon, authenticated;
grant select on table public.creators to anon, authenticated;

-- A creator's page: the public fields, the published games (newest first), total plays and followers
-- (counted for accounts only; each null below counts_min, and always null for a creator who is not an
-- adult: a teen's page shows the handle, the avatar and the games), and whether the caller follows.
-- Null when there is no such creator, its page is held, or a player has no published game yet.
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
  v_name text;
  v_avatar text;
  v_house boolean := false;
  v_counts boolean := true;
  v_games jsonb;
  v_plays bigint;
  v_followers bigint;
begin
  if p_handle is null or p_handle !~ '^[a-z0-9_]{3,20}$' then
    return null;
  end if;
  select h.name, h.avatar into v_name, v_avatar from private.house_creators h where h.handle = p_handle;
  if found then
    v_house := true;
  else
    select p.handle, p.avatar, coalesce(p.age_band, 'teen') = 'adult' into v_name, v_avatar, v_counts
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
  if not v_house and jsonb_array_length(v_games) = 0 then
    return null;
  end if;
  if v_counts then
    select coalesce(sum(h.plays), 0) into v_plays
    from public.event_hourly h
    join public.games g on g.id = h.game
    where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden;
    select count(*) into v_followers
    from public.follows f
    join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
    where f.creator = p_handle;
  end if;
  return jsonb_build_object(
    'handle', p_handle,
    'name', v_name,
    'avatar', v_avatar,
    'house', v_house,
    'games', v_games,
    'plays', case when v_counts and v_plays >= v_min then v_plays end,
    'followers', case when v_counts and v_followers >= v_min then v_followers end,
    'following', v_user is not null and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = p_handle)
  );
end;
$$;

comment on function public.creator_page(text) is 'v1.1 step 3: a creator''s public page (fields, published games, plays and followers from counts_min, never for a teen), and whether the caller follows. Null when there is none to show.';

revoke all on function public.creator_page(text) from public;
grant execute on function public.creator_page(text) to anon, authenticated;

-- Published creator games with their definitions (the client validates each with the template schema
-- before playing it inline): the newest first, or the ones asked for. The definition carries the name on
-- the card (the column's), never another.
create or replace function public.creator_games(p_ids text[] default null, p_limit integer default 50)
returns table (id text, template text, category text, title text, creator text, creator_handle text, avatar text, moods text[], length text, definition jsonb, published_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.template, g.category, g.title, g.creator, g.creator_handle, p.avatar, g.moods, g.length,
    g.definition || jsonb_build_object('creator', g.creator), g.updated_at
  from public.games g
  left join public.profiles p on p.id = g.submitted_by
  where g.submitted_by is not null and g.source = 'engine' and g.status = 'published' and not g.creator_hidden
    and g.definition is not null
    and (p_ids is null or g.id = any (p_ids))
  order by g.updated_at desc, g.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

comment on function public.creator_games(text[], integer) is 'v1.1 step 3: published creator games with their definitions, newest first (at most 100), for every player''s app to play inline.';

revoke all on function public.creator_games(text[], integer) from public;
grant execute on function public.creator_games(text[], integer) to anon, authenticated;

-- Real counts per game from the hourly tables: plays, likes and saves (net of take-backs), only for a
-- published game with counts_min plays or more, and never for a game by a creator who is not an adult.
create or replace function public.game_counts(p_games text[])
returns table (game text, plays bigint, likes bigint, saves bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, t.plays, greatest(t.likes, 0), greatest(t.saves, 0)
  from public.games g
  cross join lateral (
    select coalesce(sum(h.plays), 0)::bigint as plays,
      coalesce(sum(h.likes - h.unlikes), 0)::bigint as likes,
      coalesce(sum(h.saves - h.unsaves), 0)::bigint as saves
    from public.event_hourly h
    where h.game = g.id
  ) t
  where g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
    and t.plays >= private.counts_min()
    and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
$$;

comment on function public.game_counts(text[]) is 'v1.1 step 3: plays, likes and saves of up to 50 published games from the hourly tables, only from counts_min plays and never for a game by a creator under 16.';

revoke all on function public.game_counts(text[]) from public;
grant execute on function public.game_counts(text[]) to anon, authenticated;

-- The handle picker's check: what is wrong with a handle (the rules, or taken), or null when it is free
-- (the caller's own handle counts as free).
create or replace function public.check_handle(p_handle text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_issue text := private.handle_issue(p_handle);
begin
  if v_issue is not null then
    return v_issue;
  end if;
  if exists (select 1 from private.house_creators h where h.handle = p_handle)
    or exists (select 1 from public.profiles p where p.handle = p_handle and p.id is distinct from auth.uid()) then
    return 'taken';
  end if;
  return null;
end;
$$;

revoke all on function public.check_handle(text) from public, anon;
grant execute on function public.check_handle(text) to authenticated;

-- An account picks (or changes) its handle and avatar. Never a guest (an anonymous session), never a
-- photo; the rules are private.handle_issue's; a taken handle is refused with 23505. The caller's games
-- take the new handle (it replaces the first name on their cards) and its followers move with it.
create or replace function public.set_creator_identity(p_handle text, p_avatar text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_kind text;
  v_deleted timestamptz;
  v_old text;
  v_issue text;
begin
  if v_user is null then
    raise exception 'set_creator_identity needs a signed-in account' using errcode = '42501';
  end if;
  if v_anonymous then
    raise exception 'set_creator_identity: a handle is for an account (guests have none)' using errcode = '42501';
  end if;
  select p.kind, p.deleted_at, p.handle into v_kind, v_deleted, v_old from public.profiles p where p.id = v_user for update;
  if not found or v_kind <> 'account' or v_deleted is not null then
    raise exception 'set_creator_identity: a handle is for an account (guests have none)' using errcode = '42501';
  end if;
  v_issue := private.handle_issue(p_handle);
  if v_issue is not null then
    raise exception 'handle: %', v_issue using errcode = '22023';
  end if;
  if p_avatar is null or not (p_avatar = any (private.library_avatars())) then
    raise exception 'avatar: one of the library avatars' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles p where p.handle = p_handle and p.id <> v_user) then
    raise exception 'handle: taken' using errcode = '23505', constraint = 'profiles_handle_key';
  end if;
  update public.profiles p set handle = p_handle, avatar = p_avatar where p.id = v_user;
  update public.games g set creator_handle = p_handle, creator = p_handle, updated_at = pg_catalog.now() where g.submitted_by = v_user;
  if v_old is not null and v_old <> p_handle then
    update public.follows f set creator = p_handle
    where f.creator = v_old and not exists (select 1 from public.follows f2 where f2.user_id = f.user_id and f2.creator = p_handle);
    delete from public.follows f where f.creator = v_old;
  end if;
  return jsonb_build_object('handle', p_handle, 'avatar', p_avatar);
end;
$$;

comment on function public.set_creator_identity(text, text) is 'v1.1 step 3: an account picks or changes its handle and library avatar (rules in private.handle_issue; 23505 when taken).';

revoke all on function public.set_creator_identity(text, text) from public, anon;
grant execute on function public.set_creator_identity(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Bests per player and game, and how many players beat a score.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.game_bests (
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  user_id uuid not null,
  best double precision not null,
  at timestamptz not null,
  primary key (game, user_id)
);

comment on table public.game_bests is 'v1.1 step 3: each player''s best score per game (events.user_id), folded from play-exit by private.fold_game_bests. No client reads it: public.score_rank answers with counts only.';

create index if not exists game_bests_game_best_idx on public.game_bests (game, best desc);
create index if not exists game_bests_user_idx on public.game_bests (user_id);

alter table public.game_bests enable row level security;
revoke all on table public.game_bests from public, anon, authenticated;

-- The fold: the play-exit scores received since the last run, the larger kept per player and game.
-- A re-run changes nothing (the larger stays), so the watermark only saves work.
create or replace function private.fold_game_bests(p_until timestamptz default now() - interval '2 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_rows integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.fold_game_bests'));
  select s.watermark into v_from from private.job_state s where s.job = 'game_bests';
  insert into public.game_bests as b (game, user_id, best, at)
  select e.game, e.user_id, max(x.score), max(e.at)
  from public.events e
  cross join lateral (
    select case when jsonb_typeof(e.data -> 'score') = 'number' then (e.data ->> 'score')::double precision end as score
  ) x
  where e.received_at > coalesce(v_from, '-infinity'::timestamptz) and e.received_at <= p_until
    and e.name = 'play-exit' and e.game is not null and e.user_id is not null
    and x.score is not null and abs(x.score) <= 1000000000
  group by e.game, e.user_id
  on conflict (game, user_id) do update
    set best = greatest(b.best, excluded.best), at = case when excluded.best > b.best then excluded.at else b.at end;
  get diagnostics v_rows = row_count;
  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('game_bests', p_until, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;
  return v_rows;
end;
$$;

comment on function private.fold_game_bests(timestamptz) is 'v1.1 step 3: folds play-exit scores into public.game_bests (pg_cron sap-game-bests, every 10 minutes). Returns the rows written.';

revoke all on function private.fold_game_bests(timestamptz) from public, anon, authenticated;

-- How many other players have a best above a score on a published game; null below counts_min players.
create or replace function public.score_rank(p_game text, p_score double precision)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_players bigint;
  v_beaten bigint;
begin
  if v_user is null then
    raise exception 'score_rank needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  if p_game is null or p_score is null
    or not exists (select 1 from public.games g where g.id = p_game and g.status = 'published' and not g.creator_hidden) then
    return null;
  end if;
  select count(*), count(*) filter (where b.best > p_score) into v_players, v_beaten
  from public.game_bests b
  where b.game = p_game and b.user_id <> v_user;
  if v_players < private.counts_min() then
    return null;
  end if;
  return jsonb_build_object('players', v_players, 'beaten', v_beaten);
end;
$$;

comment on function public.score_rank(text, double precision) is 'v1.1 step 3: how many other players beat a score on a published game (their bests), from counts_min players; counts only.';

revoke all on function public.score_rank(text, double precision) from public, anon;
grant execute on function public.score_rank(text, double precision) to authenticated;

-- Every 10 minutes (UTC). cron.schedule with a job name replaces that job, so this is idempotent.
select cron.schedule('sap-game-bests', '*/10 * * * *', 'select private.fold_game_bests()');

-- ---------------------------------------------------------------------------------------------
-- 6. Follows: a handle (the house account's or a player's). Any signed-in player stores its own (the app
--    offers Follow to accounts only); followers are counted for accounts only.
-- ---------------------------------------------------------------------------------------------
alter table public.follows drop constraint if exists follows_creator_handle;
alter table public.follows add constraint follows_creator_handle check (creator ~ '^[a-z0-9_]{3,20}$') not valid;

comment on table public.follows is 'v1.1 step 3: the creators (handles) a player follows. Read own only; follower counts (accounts only) through public.creator_page; feed_next ranks a followed creator''s games higher.';

-- ---------------------------------------------------------------------------------------------
-- 7. Reports on a creator.
-- ---------------------------------------------------------------------------------------------
alter table public.reports add column if not exists creator text;
alter table public.reports alter column game drop not null;
alter table public.reports drop constraint if exists reports_creator_shape;
alter table public.reports add constraint reports_creator_shape check (creator is null or creator ~ '^[a-z0-9_]{3,20}$');
alter table public.reports drop constraint if exists reports_one_target;
alter table public.reports add constraint reports_one_target check ((game is null) <> (creator is null));

create index if not exists reports_creator_status_idx on public.reports (creator, status) where creator is not null;

revoke insert on table public.reports from authenticated;
grant insert (id, game, creator, reason, note, created_at) on table public.reports to authenticated;

-- After a report: a game's pull (step 33, unchanged), or a creator's. The first report on a player's
-- handle (the same threshold, the same dismissed-reporter rule) holds the creator page and every game of
-- theirs for review; the house account is the platform's own, so its reports wait for the review and
-- nothing is hidden. The UPDATEs always run (on no row when nothing is due).
create or replace function private.pull_reported_game()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open integer;
  v_user uuid;
begin
  if new.status <> 'open' then
    return null;
  end if;
  if new.creator is not null then
    select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
    from public.reports r
    where r.creator = new.creator and r.status = 'open'
      and not exists (
        select 1 from public.reports d
        where d.creator = r.creator and d.reporter = r.reporter and d.status = 'dismissed'
      );
    update public.profiles p
    set creator_status = 'review'
    where p.handle = new.creator and p.creator_status = 'visible'
      and v_open >= greatest(1, private.moderation_setting('pull_threshold')::integer)
    returning p.id into v_user;
    if v_user is not null then
      update public.games g set creator_hidden = true, updated_at = pg_catalog.now() where g.submitted_by = v_user;
      insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
      values ('@' || new.creator, 'pull', 'visible', 'review', v_open, new.id, 'first report');
    end if;
    return null;
  end if;
  select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
  from public.reports r
  where r.game = new.game and r.status = 'open'
    and not exists (
      select 1 from public.reports d
      where d.game = r.game and d.reporter = r.reporter and d.status = 'dismissed'
    );
  update public.games g
  set status = 'review', updated_at = pg_catalog.now()
  where g.id = new.game and g.status = 'published' and v_open >= private.pull_threshold(new.game);
  if found then
    insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
    values (new.game, 'pull', 'published', 'review', v_open, new.id, 'first report');
  end if;
  return null;
end;
$$;

revoke all on function private.pull_reported_game() from public, anon, authenticated;

-- The creators waiting: held pages and creators (the house account included) with open reports.
create or replace view private.creator_review_queue as
select
  c.handle,
  c.house,
  c.status,
  q.open_reports,
  q.reporters,
  rs.reasons,
  q.first_report,
  q.last_report,
  q.notes,
  (select count(*) from public.games g where g.creator_handle = c.handle and g.status = 'published')::integer as published_games
from (
  select h.handle, true as house, 'visible'::text as status from private.house_creators h
  union all
  select p.handle, false, p.creator_status from public.profiles p where p.handle is not null
) c
cross join lateral (
  select
    count(*)::integer as open_reports,
    count(distinct coalesce(r.reporter::text, 'report:' || r.id))::integer as reporters,
    min(r.received_at) as first_report,
    max(r.received_at) as last_report,
    coalesce(array_agg(r.note order by r.received_at) filter (where r.note is not null), '{}') as notes
  from public.reports r
  where r.creator = c.handle and r.status = 'open'
) q
cross join lateral (
  select coalesce(jsonb_object_agg(x.reason, x.n order by x.reason), '{}'::jsonb) as reasons
  from (select r.reason, count(*) as n from public.reports r where r.creator = c.handle and r.status = 'open' group by r.reason) x
) rs
where c.status = 'review' or q.open_reports > 0
order by (c.status = 'review') desc, q.first_report nulls last, c.handle;

comment on view private.creator_review_queue is 'v1.1 step 3: creators held for review or with open reports. SQL editor only.';

revoke all on table private.creator_review_queue from public, anon, authenticated;

-- Fine: the page and games back, its open reports dismissed (their reporters cannot hold it again alone).
-- For the house account: its open reports dismissed.
create or replace function private.restore_creator(p_handle text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_from text;
  v_reports integer;
begin
  if exists (select 1 from private.house_creators h where h.handle = p_handle) then
    v_from := 'visible';
  else
    select p.id, p.creator_status into v_user, v_from from public.profiles p where p.handle = p_handle for update;
    if not found then
      raise exception 'restore_creator: no creator %', p_handle using errcode = 'P0002';
    end if;
    update public.profiles p set creator_status = 'visible' where p.id = v_user;
    update public.games g set creator_hidden = false, updated_at = pg_catalog.now() where g.submitted_by = v_user;
  end if;
  update public.reports r set status = 'dismissed' where r.creator = p_handle and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('@' || p_handle, 'restore', v_from, 'visible', v_reports, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('creator', p_handle, 'action', 'restore', 'from', v_from, 'to', 'visible', 'reports_dismissed', v_reports);
end;
$$;

-- Not fine: the page and every game out for good, its open reports upheld, logged with the reason.
create or replace function private.remove_creator(p_handle text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_from text;
  v_reports integer;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'remove_creator: say why (the reason is logged)' using errcode = '22023';
  end if;
  if exists (select 1 from private.house_creators h where h.handle = p_handle) then
    raise exception 'remove_creator: % is the house account (remove its games one by one with private.remove_game)', p_handle using errcode = '22023';
  end if;
  select p.id, p.creator_status into v_user, v_from from public.profiles p where p.handle = p_handle for update;
  if not found then
    raise exception 'remove_creator: no creator %', p_handle using errcode = 'P0002';
  end if;
  update public.profiles p set creator_status = 'hidden' where p.id = v_user;
  update public.games g set creator_hidden = true, updated_at = pg_catalog.now() where g.submitted_by = v_user;
  update public.reports r set status = 'upheld' where r.creator = p_handle and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('@' || p_handle, 'remove', v_from, 'hidden', v_reports, btrim(p_reason), session_user);
  return jsonb_build_object('creator', p_handle, 'action', 'remove', 'from', v_from, 'to', 'hidden', 'reports_upheld', v_reports);
end;
$$;

revoke all on function private.restore_creator(text, text) from public, anon, authenticated;
revoke all on function private.remove_creator(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8a. submit_game: step 37's, with the sender's handle on the game (it replaces the first name on the card).
-- ---------------------------------------------------------------------------------------------
create or replace function public.submit_game(p_game jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('submits_per_day')::integer;
  v_issue text;
  v_id text;
  v_template text;
  v_shape jsonb;
  v_owner uuid;
  v_status text;
  v_exists boolean;
  v_count integer;
  v_creator text;
  v_handle text;
  v_held boolean := false;
  v_game jsonb;
  v_slot text;
  v_path text;
begin
  if v_user is null then
    raise exception 'submit_game needs a signed-in user' using errcode = '42501';
  end if;
  v_issue := private.creator_game_issue(p_game);
  if v_issue is not null then
    raise exception 'submit_game: %', v_issue using errcode = '22023';
  end if;
  -- Step 37: a checked picture is the sender's own (its key names the sender) with an approved screening.
  for v_slot, v_path in select a.key, a.value from jsonb_each_text(p_game -> 'assets') a loop
    if v_path like 'photos/%' then
      if split_part(v_path, '/', 2) <> v_user::text then
        raise exception 'submit_game: assets.%: a picture checked for another player', v_slot using errcode = '22023';
      end if;
      if not exists (select 1 from public.photo_checks c where c.user_id = v_user and c.key = v_path and c.verdict = 'approved') then
        raise exception 'submit_game: assets.%: a picture without an approved check', v_slot using errcode = '22023';
      end if;
    end if;
  end loop;
  v_id := p_game ->> 'id';
  v_template := p_game ->> 'template';
  v_shape := private.template_shape(v_template);
  -- One submission at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.submit_game:' || v_user::text, 0));
  select g.submitted_by, g.status into v_owner, v_status from public.games g where g.id = v_id for update;
  v_exists := found;
  if v_exists and (v_owner is null or v_owner <> v_user) then
    raise exception 'submit_game: the game % belongs to another player', v_id using errcode = '42501';
  end if;
  if v_exists and v_status = 'hidden' then
    raise exception 'submit_game: the game % was removed by the review', v_id using errcode = '42501';
  end if;
  select count(*) into v_count from private.game_submissions s where s.user_id = v_user and s.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'submit limit: at most % games a day per player', v_limit
      using errcode = 'check_violation', constraint = 'games_daily_limit',
        hint = 'Refused for good today: the game stays published on the creator''s device and can be sent again tomorrow.';
  end if;
  -- v1.1 step 3: an account's handle is the name on the card (else step 35's first name, or "a guest").
  select p.handle, p.creator_status <> 'visible' into v_handle, v_held from public.profiles p where p.id = v_user;
  v_creator := coalesce(v_handle, private.creator_name(v_user, v_anonymous));
  v_game := p_game || jsonb_build_object('creator', v_creator);
  if v_exists then
    update public.games g
    set template = v_template, title = v_game ->> 'title', creator = v_creator, creator_handle = v_handle, creator_hidden = coalesce(v_held, false),
      category = v_shape ->> 'category', moods = array(select jsonb_array_elements_text(v_game -> 'tags')), length = v_game ->> 'length',
      definition = v_game, preview = null, handle_mode = false, status = 'review', updated_at = pg_catalog.now()
    where g.id = v_id and g.submitted_by = v_user;
  else
    insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, handle_mode, status, submitted_by)
    values (v_id, 'engine', v_template, v_game ->> 'title', v_creator, v_handle, coalesce(v_held, false), v_shape ->> 'category', array(select jsonb_array_elements_text(v_game -> 'tags')), v_game ->> 'length', v_game, false, 'review', v_user);
  end if;
  insert into private.game_submissions (user_id, game) values (v_user, v_id);
  return jsonb_build_object('id', v_id, 'status', 'review', 'creator', v_creator);
end;
$$;

comment on function public.submit_game(jsonb) is 'Steps 35 and 37, v1.1 step 3: a creator game sent for review (signed-in users, anonymous included): checked, stored in review under the caller with its handle, the name on the card written by the server, at most submits_per_day a day.';

revoke all on function public.submit_game(jsonb) from public, anon;
grant execute on function public.submit_game(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8b. The feed: step 33's feed_next, skipping held creators' games, ranking a followed creator's games
--     higher (personalized only) and capping creators by handle (search "v1.1 step 3").
-- ---------------------------------------------------------------------------------------------
insert into private.rank_config (name, value, note) values
  ('follow_boost', 2, 'v1.1 step 3: a followed creator''s games rank this many times higher (personalized feed only)')
on conflict (name) do nothing;

create or replace function public.feed_next(
  after_cursor text default null,
  page_size integer default 10,
  personalized boolean default true,
  seed bigint default 0,
  first_game text default null,
  taste integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_size integer;
  v_personal boolean := coalesce(feed_next.personalized, true);
  v_seed bigint := coalesce(feed_next.seed, 0);
  v_dealt text[] := '{}';
  v_all text[];
  v_start integer;
  v_trial double precision := private.rank_setting('trial_impressions');
  v_t_min double precision := private.rank_setting('taste_min');
  v_t_max double precision := private.rank_setting('taste_max');
  v_t_strength double precision := private.rank_setting('taste_strength');
  v_f_half double precision := private.rank_setting('fresh_half_life_hours');
  v_f_floor double precision := private.rank_setting('fresh_floor');
  v_opening_size integer := private.rank_setting('opening_size')::integer;
  v_cap integer := private.rank_setting('creator_cap')::integer;
  v_window integer := private.rank_setting('creator_window')::integer;
  v_first_n integer := private.rank_setting('first_cards_proven')::integer;
  v_follow_boost double precision := private.rank_setting('follow_boost');
  v_prior double precision := private.prior_quality();
  v_profile public.player_taste%rowtype;
  v_has_profile boolean := false;
  v_seen_count integer := 0;
  v_opening boolean;
  v_protect boolean;
  v_guard boolean;
  v_picks text[] := '{}';
  v_short boolean := false;
  v_steer boolean := false;
  v_explore integer[];
  v_pos integer;
  v_prev text;
  v_group_seen boolean;
  v_rest integer;
  v_allowed text[];
  v_capped text[];
  v_keys text[];
  v_round text[] := '{}';
  v_shown text[] := '{}';
  v_key text;
  v_pick text;
  v_slot text;
  v_score double precision;
  v_level integer;
  v_try integer;
  v_cards jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'feed_next needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  v_size := least(greatest(coalesce(feed_next.page_size, 10), 1), private.rank_setting('page_max')::integer);

  -- The cursor: "v1:" then the ids dealt so far, in order.
  if feed_next.after_cursor is not null and feed_next.after_cursor <> '' then
    if left(feed_next.after_cursor, 3) <> 'v1:' or length(feed_next.after_cursor) > 70000 then
      raise exception 'feed_next: unknown cursor' using errcode = '22023';
    end if;
    v_dealt := array_remove(string_to_array(substr(feed_next.after_cursor, 4), ','), '');
  end if;
  v_start := cardinality(v_dealt);
  v_all := v_dealt;

  -- The player (personalized only): the taste profile, the published games seen before, the picks.
  if v_personal then
    select * into v_profile from public.player_taste t where t.user_id = v_user;
    v_has_profile := found;
    select count(distinct e.game) into v_seen_count
    from public.events e
    join public.games g on g.id = e.game and g.status = 'published'
    where e.user_id = v_user and e.name = 'impression';
    if feed_next.taste between 1 and 255 then
      select coalesce(array_agg(m.mood order by m.i), '{}') into v_picks
      from unnest(array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly']) with ordinality as m(mood, i)
      where ((feed_next.taste / 4) >> (m.i::integer - 1)) & 1 = 1;
      v_short := feed_next.taste % 4 = 1;
      v_steer := cardinality(v_picks) > 0 or v_short;
    end if;
  end if;
  -- The variety opening: new players, and everyone when not personalized (v0.1: a first visit's order).
  -- Step 33: the same sessions get their first cards from proven games.
  v_opening := not v_personal or v_seen_count < private.rank_setting('new_player_seen');

  if v_start >= private.rank_setting('cursor_max') then
    return jsonb_build_object('v', 1, 'cards', v_cards, 'cursor', 'v1:' || array_to_string(v_all, ','), 'done', true, 'opening', v_opening, 'personalized', v_personal);
  end if;

  -- The candidates: published, not dealt yet, not reported by this player (unless the review dismissed
  -- the report), each with its rank = quality x taste match x freshness (the last two personalized only)
  -- and (step 33) whether it is proven. v1.1 step 3: not a held creator's game; x follow_boost for a
  -- followed creator's game (personalized only); "creator" is the cap's key: the handle (the house
  -- account's games each count apart), else the name on the card.
  create temp table if not exists feed_pool (
    game text primary key,
    key text not null,
    category text,
    creator text,
    moods text[],
    len text,
    handle boolean,
    rank double precision not null,
    seen boolean not null,
    impressions integer not null,
    trial boolean not null,
    proven boolean not null,
    tiebreak bigint not null,
    taken boolean not null default false
  ) on commit drop;
  -- Truncate, not a bare delete: API requests run under pg_safeupdate, which refuses DELETE without WHERE.
  truncate pg_temp.feed_pool;

  insert into pg_temp.feed_pool (game, key, category, creator, moods, len, handle, rank, seen, impressions, trial, proven, tiebreak)
  select
    g.id,
    private.order_key(g.source, g.template),
    g.category,
    case when g.creator_handle = 'swipeandplay' then 'house:' || g.id else coalesce(g.creator_handle, g.creator) end,
    g.moods,
    g.length,
    g.handle_mode,
    coalesce(sc.quality, v_prior) * tm.match * fr.fresh * (case when fo.creator is not null then v_follow_boost else 1 end),
    s.game is not null,
    coalesce(sc.impressions, 0),
    coalesce(sc.impressions, 0) < v_trial,
    private.is_proven(coalesce(sc.impressions, 0), coalesce(sc.quality, v_prior), v_prior),
    hashtextextended(g.id || ':' || v_seed::text, 0)
  from public.games g
  left join public.game_scores sc on sc.game = g.id
  left join (
    select e.game, max(least(e.at, e.received_at)) as seen_at
    from public.events e
    where e.user_id = v_user and e.name = 'impression' and e.game is not null
    group by e.game
  ) s on v_personal and s.game = g.id
  left join public.follows fo on v_personal and fo.user_id = v_user and fo.creator = g.creator_handle
  cross join lateral (
    select case when v_has_profile then least(v_t_max, greatest(v_t_min, 1 + v_t_strength * (
      coalesce((v_profile.templates ->> private.order_key(g.source, g.template))::double precision, 0)
      + coalesce((v_profile.categories ->> g.category)::double precision, 0)
      + coalesce((select avg((v_profile.moods ->> mm.mood)::double precision) from unnest(g.moods) as mm(mood)), 0)
    ) / 3)) else 1 end as match
  ) tm
  cross join lateral (
    select case when s.game is null then 1::double precision
      else greatest(v_f_floor, 1 - power(0.5::double precision, greatest(extract(epoch from (now() - s.seen_at))::double precision, 0) / 3600.0 / v_f_half))
    end as fresh
  ) fr
  where g.status = 'published'
    and not g.creator_hidden
    and not (g.id = any (v_dealt))
    and not exists (
      select 1 from public.reports r
      where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'
    );

  v_explore := private.explore_positions(v_seed, v_start + v_size);

  for v_pos in v_start .. v_start + v_size - 1 loop
    exit when not exists (select 1 from pg_temp.feed_pool c where not c.taken);

    -- Step 33, first impressions: in the first cards of an opening session only proven games are dealt
    -- while one is left (the guard: it beats the creator cap and the spread, which then apply among the
    -- proven games), and no exploration slot is dealt there at all.
    v_protect := v_opening and v_pos < v_first_n;
    v_guard := v_protect and exists (select 1 from pg_temp.feed_pool c where not c.taken and c.proven);

    -- The neighbour to differ from, and the creators already at their cap in the last cards.
    select private.order_key(g.source, g.template) into v_prev from public.games g where g.id = v_all[cardinality(v_all)];
    if cardinality(v_all) = 0 then v_prev := null; end if;
    select coalesce(array_agg(x.creator), '{}') into v_capped
    from (
      select case when g.creator_handle = 'swipeandplay' then 'house:' || g.id else coalesce(g.creator_handle, g.creator) end as creator
      from unnest(v_all[greatest(cardinality(v_all) - v_window + 2, 1):cardinality(v_all)]) as d(id)
      join public.games g on g.id = d.id
      group by 1
      having count(*) >= v_cap
    ) x;

    -- The group dealt now: the unseen games, then (personalized) the games seen before.
    v_group_seen := v_personal and not exists (select 1 from pg_temp.feed_pool c where not c.taken and not c.seen and (not v_guard or c.proven));
    -- v0.1's spread: the keys that, placed here, still leave an order without two neighbours alike.
    select count(*)::integer - 1 into v_rest from pg_temp.feed_pool c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven);
    with counts as (
      select c.key, count(*)::integer as n from pg_temp.feed_pool c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven) group by c.key
    )
    select coalesce(array_agg(k.key), '{}') into v_allowed
    from counts k
    where not exists (
      select 1 from counts k2
      where (k2.key = k.key and k2.n - 1 > v_rest / 2) or (k2.key <> k.key and k2.n > (v_rest + 1) / 2)
    );

    v_pick := null;
    v_slot := null;

    -- 1. A deep link's game goes first (the player asked for it: proven or not).
    if v_pos = 0 and feed_next.first_game is not null then
      select c.game into v_pick from pg_temp.feed_pool c where c.game = feed_next.first_game and not c.taken;
      if v_pick is not null then v_slot := 'linked'; end if;
    end if;

    -- 2. The opening (v0.1's rule): the keys round-robin, in the order the ranking meets them (with
    --    picks that steer, the key with the best fitting card first; step 33: keys with a proven game
    --    first); within a key unseen first, then no handle mode, then the picks, then the fewest moods
    --    already shown, then the rank.
    if v_pick is null and v_opening and v_pos < v_opening_size then
      if v_keys is null then
        select coalesce(array_agg(k.key order by k.ineligible, k.cost, k.best desc, k.tie), '{}') into v_keys
        from (
          select c.key,
            min(case when not v_guard or c.proven then 0 else 1 end) as ineligible,
            min(case when v_steer then
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + 100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
              + (case when v_short and c.len <> 'short' then 10 else 0 end)
            else 0 end) as cost,
            max(c.rank) as best,
            min(c.tiebreak) as tie
          from pg_temp.feed_pool c
          where not c.taken
          group by c.key
        ) k;
      end if;
      for v_try in 1 .. 2 loop
        foreach v_key in array v_keys loop
          continue when v_key = any (v_round) or v_key is not distinct from v_prev;
          for v_level in 0 .. 1 loop
            select c.game into v_pick
            from pg_temp.feed_pool c
            where not c.taken and c.key = v_key
              and (not v_guard or c.proven)
              and (v_level >= 1 or not (c.creator = any (v_capped)))
            order by
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + (case when v_steer then
                  100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
                  + (case when v_short and c.len <> 'short' then 10 else 0 end)
                else 0 end)
              + (select count(*) from unnest(c.moods) as m(mood) where m.mood = any (v_shown)),
              c.rank desc, c.tiebreak
            limit 1;
            exit when v_pick is not null;
          end loop;
          exit when v_pick is not null;
        end loop;
        exit when v_pick is not null;
        -- Every key had its turn this round: the next round.
        v_round := '{}';
      end loop;
      if v_pick is not null then
        v_slot := 'opening';
        v_round := v_round || (select c.key from pg_temp.feed_pool c where c.game = v_pick);
        v_shown := v_shown || coalesce((select c.moods from pg_temp.feed_pool c where c.game = v_pick), '{}');
      end if;
    end if;

    -- 3. The exploration slot: a new or low-data game (fewest impressions first), every 5th to 8th card;
    --    never among an opening session's first cards (step 33).
    if v_pick is null and not v_protect and v_pos = any (v_explore) then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_pool c
        where not c.taken and c.trial
          and c.key is distinct from v_prev
          and (v_level >= 3 or not (c.creator = any (v_capped)))
          and (v_level >= 2 or c.seen = v_group_seen)
          and (v_level >= 1 or c.key = any (v_allowed))
        order by c.seen, c.impressions, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      if v_pick is not null then v_slot := 'explore'; end if;
    end if;

    -- 4. The ranked slot: the best rank of the group that keeps the spread and the creator cap; then
    --    without the cap; then the most frequent other key (the fewest repeats); then anything left
    --    (step 33: among the proven games while the guard holds).
    if v_pick is null then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_pool c
        where not c.taken and c.seen = v_group_seen
          and (not v_guard or c.proven)
          and (v_level >= 3 or c.key is distinct from v_prev)
          and (v_level >= 2 or c.key = any (v_allowed))
          and (v_level >= 1 or not (c.creator = any (v_capped)))
        order by
          case when v_level = 2 then (select count(*) from pg_temp.feed_pool c2 where not c2.taken and c2.seen = v_group_seen and (not v_guard or c2.proven) and c2.key = c.key) else 0 end desc,
          c.rank desc, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      v_slot := 'ranked';
    end if;

    exit when v_pick is null;
    update pg_temp.feed_pool c set taken = true where c.game = v_pick returning c.rank into v_score;
    v_all := v_all || v_pick;
    v_cards := v_cards || jsonb_build_array(jsonb_build_object('game', v_pick, 'slot', v_slot, 'score', round(v_score::numeric, 4), 'position', v_pos));
  end loop;

  return jsonb_build_object(
    'v', 1,
    'cards', v_cards,
    'cursor', 'v1:' || array_to_string(v_all, ','),
    'done', not exists (select 1 from pg_temp.feed_pool c where not c.taken),
    'opening', v_opening,
    'personalized', v_personal
  );
end;
$$;

comment on function public.feed_next(text, integer, boolean, bigint, text, integer) is 'The feed API (steps 25 and 33, v1.1 step 3): the next cards of the signed-in player''s session, ranked; an opening session''s first cards are proven games; held creators skipped, followed creators ranked higher. Callable by signed-in users (anonymous included).';

revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;
grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Delete my data: step 41's, plus the caller's bests, its handle and avatar, and its followers' rows.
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
  v_reports integer;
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
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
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
    'photos', v_photos, 'submissions', v_submissions, 'bests', v_bests, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
