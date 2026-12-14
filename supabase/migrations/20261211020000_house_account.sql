-- THE HOUSE ACCOUNT (2026-12-11, the owner's word: "can that account have access to the @swipeandplay"). NOT APPLIED.
--
-- Until now the house (private.house_creators: 'swipeandplay', "Swipe And Play", the mark) was nobody: the first-party
-- games are credited to its handle and no account could speak as it. The owner's own account now takes the house's handle,
-- by hand (private.give_house_handle below, called from supabase/ops/give-house-handle.sql). Nothing else links the two:
-- THE LINK IS THE HANDLE. Everything that reads a person by handle already answers the house first (private.home_person,
-- public.creator_page, the app's own label and mark for 'swipeandplay'), so with the handle:
--   - its stories show as "Swipe And Play" (public.home_teasers builds each circle's person with private.home_person);
--   - the people who follow Swipe And Play see them (public.follows is by handle);
--   - the first-party games sit on its page (public.creator_page('swipeandplay'), unchanged);
--   - its comments and its best scores carry the handle (the app writes "Swipe And Play" for it).
--
-- What this migration changes, so that a profile and the house may share a handle:
--   1. public.creators (the view) and public.search_players: one row for the handle, the house's (a profile whose handle
--      is a house handle is left out of the players' half of the union; else the handle would come twice, the second time
--      with the account's own photo and name).
--   2. public.rising_creators and public.player_of_week: never the house account (Rising counts the plays of the games
--      credited to a handle, so every first-party game's plays would be its own; the weekly title is the players').
--   3. private.record_holder and public.comment_thread: no photo for a house handle (the holder of a best score or of a
--      weekly crown, a comment's author, the game's maker beside a "liked by the creator" heart): the account's own photo
--      never shows under the house's name. Its library avatar and its handle are answered as before (the app draws the
--      house's mark and name for the handle).
--   4. public.set_creator_identity: a handle the account ALREADY holds is not judged again, so the house account can
--      still change its avatar (its handle is on the reserved list on purpose). Taking a handle is judged as before.
--   5. private.give_house_handle(p_user, p_handle): the owner's tool. It checks the handle is a house handle and free, and
--      the account a visible one of 16 and over; then what public.set_creator_identity does when a handle changes (the
--      profile's handle; its own games' credit; the follows of the old handle move to the new one), without the reserved
--      words check (the house handle is reserved on purpose), and it puts the account on private.house_teaser_posters (its
--      story maker's shortlist is the house games). Server only: no role but the owner's can call it.
--
-- Each function is re-made from its latest text (20261210060000_home.sql; the view from 20261210050000_profiles_social.sql;
-- record_holder and comment_thread from 20261210080000_milestones.sql; set_creator_identity from
-- 20261119040000_creators.sql) with ONE added condition per changed line and its
-- comment; `create or replace` with the same signature keeps every grant. Nothing here
-- changes who may post a story, what is checked, or any other player's page.
--
-- To undo by hand: give the account another handle (the app's own "Change handle", or
-- `update public.profiles set handle = '<other>' where id = '<uuid>'`), and the house is nobody again.
--
-- Its test: supabase/tests/house_account.sql (on top of 20261211010000_stories.sql; rolled back by its closing error).

-- ---------------------------------------------------------------------------------------------
-- 1. One row per handle: the house's.
-- ---------------------------------------------------------------------------------------------
create or replace view public.creators with (security_invoker = false) as
select h.handle, h.name, h.avatar, true as house, null::text as photo, null::text as display_name, null::text as bio, false as verified
from private.house_creators h
union all
select p.handle, p.handle as name, p.avatar, false as house,
  case when p.age_band = 'adult' then p.photo end as photo,
  case when p.age_band = 'adult' then p.display_name end as display_name,
  p.bio, p.verified
from public.profiles p
where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
  -- The house account (20261211020000_house_account.sql): the house's row above is the handle's one row.
  and not exists (select 1 from private.house_creators hc where hc.handle = p.handle);

create or replace function public.search_players(p_query text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select left(lower(regexp_replace(btrim(coalesce(p_query, '')), '^@+', '')), 30) as text
  ),
  pattern as (
    -- The query as a LIKE pattern's text: its own %, _ and \ are plain characters.
    select q.text, replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_') as esc from q
  ),
  people as (
    select h.handle, lower(h.name) as name, true as house, false as verified
    from private.house_creators h
    union all
    select p.handle, case when coalesce(p.age_band, 'teen') = 'adult' then lower(p.display_name) end, false, coalesce(p.verified, false)
    from public.profiles p
    where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
      -- The house account (20261211020000_house_account.sql): found once, as the house.
      and not exists (select 1 from private.house_creators hc where hc.handle = p.handle)
  ),
  found as (
    select x.handle, x.verified,
      case
        when x.handle = t.text then 0
        when x.handle like t.esc || '%' escape '\' then 1
        when x.name like t.esc || '%' escape '\' then 2
        when x.handle like '%' || t.esc || '%' escape '\' then 3
        else 4
      end as rank
    from people x
    cross join pattern t
    where t.text <> ''
      and (x.handle like '%' || t.esc || '%' escape '\' or x.name like '%' || t.esc || '%' escape '\')
    order by rank, x.verified desc, length(x.handle), x.handle
    limit 20
  )
  select coalesce(jsonb_agg(
    private.home_person(f.handle)
      || jsonb_build_object('following', auth.uid() is not null and exists (select 1 from public.follows o where o.user_id = auth.uid() and o.creator = f.handle))
    order by f.rank, f.verified desc, length(f.handle), f.handle), '[]'::jsonb)
  from found f
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Never Rising, never the Player of the week.
-- ---------------------------------------------------------------------------------------------
create or replace function public.rising_creators()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with since as (
    select now() - make_interval(days => private.rank_setting('rising_days')::integer) as t
  ),
  fresh as (
    select f.creator as handle, count(*) as n
    from public.follows f
    join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
    where f.created_at >= (select t from since)
    group by f.creator
  ),
  played as (
    select g.creator_handle as handle, sum(h.plays) as n
    from public.event_hourly h
    join public.games g on g.id = h.game
    where h.hour >= (select t from since) and g.status = 'published' and not g.creator_hidden and g.creator_handle is not null
    group by g.creator_handle
  ),
  ranked as (
    select p.handle, coalesce(p.age_band, 'teen') = 'adult' as adult,
      coalesce(fr.n, 0)::bigint as followers, coalesce(pl.n, 0)::bigint as plays,
      coalesce(fr.n, 0) * private.rank_setting('rising_follower_weight') + coalesce(pl.n, 0) as score
    from public.profiles p
    left join fresh fr on fr.handle = p.handle
    left join played pl on pl.handle = p.handle
    where p.handle is not null and p.deleted_at is null and p.creator_status = 'visible' and p.kind = 'account'
      and (coalesce(fr.n, 0) > 0 or coalesce(pl.n, 0) > 0)
      -- The house account (20261211020000_house_account.sql) is never Rising: every house game's plays would count as its own.
      and not exists (select 1 from private.house_creators hc where hc.handle = p.handle)
    order by score desc, followers desc, p.handle
    limit (select private.rank_setting('rising_max')::integer)
  )
  select coalesce(jsonb_agg(
    private.home_person(r.handle)
      || jsonb_build_object('followers', case when r.adult then r.followers end, 'plays', case when r.adult then r.plays end)
    order by r.score desc, r.followers desc, r.handle), '[]'::jsonb)
  from ranked r
$$;

create or replace function public.player_of_week()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with wk as (
    select private.crown_week(now()) as this_week, private.crown_week(now()) - 7 as last_week
  ),
  boards as (
    select w.game, w.week, w.user_id, w.at,
      row_number() over (partition by w.game, w.week order by w.score desc, w.at, w.claim) as place
    from public.weekly_bests w
    join public.profiles p on p.id = w.user_id and p.deleted_at is null
    where w.week in ((select this_week from wk), (select last_week from wk)) and private.crown_open(w.game)
  ),
  tally as (
    select b.user_id,
      count(*) filter (where b.week = (select this_week from wk) and b.place = 1) as crowns,
      count(*) filter (where b.week = (select last_week from wk) and b.place = 1) as last_crowns,
      count(*) filter (where b.week = (select this_week from wk) and b.place <= 3) as podiums,
      min(b.at) filter (where b.week = (select this_week from wk) and b.place = 1) as first_at
    from boards b
    group by b.user_id
  )
  select private.home_person(p.handle) || jsonb_build_object('crowns', t.crowns, 'improved', t.crowns - t.last_crowns)
  from tally t
  join public.profiles p on p.id = t.user_id
  where t.crowns > 0 and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
    -- The house account (20261211020000_house_account.sql) is never the Player of the week: the title is the players'.
    and not exists (select 1 from private.house_creators hc where hc.handle = p.handle)
  order by t.crowns desc, t.crowns - t.last_crowns desc, t.podiums desc, t.first_at, p.handle
  limit 1
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Never the account's own photo under the house's name.
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_holder(p_user uuid)
returns table (handle text, avatar text, page boolean, photo text, verified boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.avatar, true,
    -- The house account (20261211020000_house_account.sql): never the account's own photo under the house's name.
    case when coalesce(p.age_band, 'teen') = 'adult' and not exists (select 1 from private.house_creators hc where hc.handle = p.handle) then p.photo end, coalesce(p.verified, false)
  from public.profiles p
  where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
$$;

create or replace function public.comment_thread(p_game text)
returns table (id bigint, parent bigint, handle text, avatar text, body text, created_at timestamptz, likes bigint, liked boolean, by_creator boolean, creator_avatar text, pinned boolean, photo text, verified boolean, creator_photo text)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select (select auth.uid()) as uid
    where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean) and private.comments_on(p_game)
  ),
  maker as (
    select g.submitted_by as uid, cp.avatar,
      -- The house account (20261211020000_house_account.sql): never the account's own photo under the house's name.
      case when coalesce(cp.age_band, 'teen') = 'adult' and not exists (select 1 from private.house_creators hc where hc.handle = g.creator_handle) then cp.photo end as photo
    from public.games g
    left join public.profiles cp on cp.id = g.submitted_by and cp.deleted_at is null
    where g.id = p_game
  ),
  shown as (
    select c.id, c.parent_id, c.author_handle, c.author_avatar, c.body, c.created_at,
      (select count(*) from public.comment_likes l where l.comment_id = c.id) as likes,
      exists (select 1 from public.comment_likes l join viewer v on v.uid = l.user_id where l.comment_id = c.id) as liked,
      exists (select 1 from public.comment_likes l join maker m on m.uid = l.user_id where l.comment_id = c.id) as by_creator,
      exists (select 1 from public.comment_pins p where p.game_id = p_game and p.comment_id = c.id) as pinned,
      -- The house account (20261211020000_house_account.sql): the same for its comments.
      case when coalesce(ap.age_band, 'teen') = 'adult' and not exists (select 1 from private.house_creators hc where hc.handle = c.author_handle) then ap.photo end as author_photo,
      coalesce(ap.verified, false) as author_verified
    from public.comments c
    left join public.profiles ap on ap.id = c.author and ap.deleted_at is null
    where c.game_id = p_game and c.status = 'visible' and c.body is not null and exists (select 1 from viewer)
  ),
  tops as (
    select s.* from shown s
    where s.parent_id is null
    order by s.pinned desc, s.likes desc, s.created_at desc, s.id desc
    limit 50
  ),
  answers as (
    select r.*, row_number() over (partition by r.parent_id order by r.created_at, r.id) as n
    from shown r
    join tops t on t.id = r.parent_id
  )
  select t.id, null::bigint, t.author_handle, t.author_avatar, t.body, t.created_at, t.likes, t.liked, t.by_creator,
    case when t.by_creator then (select m.avatar from maker m) end, t.pinned,
    t.author_photo, t.author_verified, case when t.by_creator then (select m.photo from maker m) end
  from tops t
  union all
  select a.id, a.parent_id, a.author_handle, a.author_avatar, a.body, a.created_at, a.likes, a.liked, a.by_creator,
    case when a.by_creator then (select m.avatar from maker m) end, false,
    a.author_photo, a.author_verified, case when a.by_creator then (select m.photo from maker m) end
  from answers a
  where a.n <= 50
$$;

-- ---------------------------------------------------------------------------------------------
-- 4. A handle already held is not judged again (the house account keeps its own on an avatar change).
-- ---------------------------------------------------------------------------------------------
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
  -- The house account (20261211020000_house_account.sql): a handle the account already holds is not judged again.
  v_issue := case when p_handle is not null and p_handle = v_old then null else private.handle_issue(p_handle) end;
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

-- ---------------------------------------------------------------------------------------------
-- 5. The owner's tool: an account takes the house's handle.
-- ---------------------------------------------------------------------------------------------
create or replace function private.give_house_handle(p_user uuid, p_handle text default 'swipeandplay')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_status text;
  v_moved integer := 0;
  v_dropped integer := 0;
begin
  if p_user is null or p_handle is null or not exists (select 1 from private.house_creators h where h.handle = p_handle) then
    raise exception 'give_house_handle: % is not a house handle', coalesce(p_handle, '(none)') using errcode = '22023';
  end if;
  select p.handle, p.kind, p.age_band, p.deleted_at, p.creator_status into v_old, v_kind, v_band, v_deleted, v_status
  from public.profiles p where p.id = p_user for update;
  if not found or v_kind <> 'account' or v_deleted is not null or v_status is distinct from 'visible' or v_band is distinct from 'adult' then
    raise exception 'give_house_handle: the house handle is for a visible account of 16 and over' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles p where p.handle = p_handle and p.id <> p_user) then
    raise exception 'give_house_handle: another account holds %', p_handle using errcode = '23505', constraint = 'profiles_handle_key';
  end if;
  if v_old is distinct from p_handle then
    update public.profiles p set handle = p_handle where p.id = p_user;
    -- As public.set_creator_identity: its own games' credit, and the follows of its old handle.
    update public.games g set creator_handle = p_handle, creator = p_handle, updated_at = pg_catalog.now() where g.submitted_by = p_user;
    if v_old is not null then
      update public.follows f set creator = p_handle
      where f.creator = v_old and not exists (select 1 from public.follows f2 where f2.user_id = f.user_id and f2.creator = p_handle);
      get diagnostics v_moved = row_count;
      delete from public.follows f where f.creator = v_old;
      get diagnostics v_dropped = row_count;
    end if;
  end if;
  -- Nobody follows themself (the account may have followed the house before it was the house).
  delete from public.follows f where f.user_id = p_user and f.creator = p_handle;
  insert into private.house_teaser_posters (user_id, note) values (p_user, 'the house account')
  on conflict (user_id) do nothing;
  return jsonb_build_object('handle', p_handle, 'was', v_old, 'follows_moved', v_moved, 'follows_dropped', v_dropped);
end;
$$;

comment on function private.give_house_handle(uuid, text) is 'The house account (2026-12-11): the owner gives one visible account of 16 and over the house''s handle (reserved for everyone else), by hand (supabase/ops/give-house-handle.sql). The link is the handle: the account''s stories, comments and best scores then show as the house. Server only.';

revoke all on function private.give_house_handle(uuid, text) from public, anon, authenticated;
