-- Faces everywhere and creator milestones (part 4b, "fame Phase 1"; the owner's decisions of 2026-12-09: "put a face on
-- creations so the platform can make its own celebrities": the creator's face on the card, in comments and on the record
-- and crown pills, the owner's verified badge beside every handle, and milestone pictures to share at 100, 1,000 and
-- 10,000; under 16 the handle and the drawn avatar only, never a photo or a real name). What this file adds, and why:
--
--   1. Faces where the app reads a player by handle (re-made from their LATEST versions, every rule kept; the teen rule of
--      20261210050000_profiles_social.sql on each: the photo only while the player's band is adult, a teen or an unknown
--      band never; the badge for everyone, as private.set_verified gives it):
--      a. private.record_holder (20261210050000_profiles_social.sql's): + photo, verified. Dropped and re-made (its answer
--         grows); its callers read it by column name (records_for, crown_week_json, claim_best's `select h.handle, h.avatar,
--         h.page into`, my_creator_activity, record_handle), so they keep working unchanged.
--      b. public.records_for (20261210030000_weekly_crowns.sql's): + photo, verified as its last two columns. Dropped and
--         re-made (a new answer), the same grants.
--      c. private.crown_week_json (20261210030000_weekly_crowns.sql's): each of the week's places + photo, verified.
--      d. public.comment_thread (20261210020000_comments_social.sql's): + photo and verified of each comment's author (by
--         the author's profile now, not the handle copied when the comment was written) and creator_photo beside the
--         creator's avatar on a comment the creator liked. Dropped and re-made, the same grants.
--   2. private.creator_milestones: one row per creator, kind ('plays' of one game, or 'followers'), step (100, 1,000,
--      10,000) and game (plays only), with the time it was reached. RLS on, no client grant: the activity below is the
--      only way out. Recorded for every creator, 13 to 15 too (their own numbers, in their own Activity; the app makes no
--      picture with numbers for them).
--      WHERE they are recorded, the cheapest correct places:
--      - plays: a game's plays only ever rise in public.event_hourly (game_counts and creator_page sum it), which only
--        private.aggregate_events_hourly writes, once an hour, in ONE statement (insert ... on conflict do update). Two
--        statement-level triggers (after insert, after update; a trigger with transition tables takes one event) see the
--        rows that statement wrote and, for each game it touched, sum that game's plays once: one cheap sum per game per
--        hour, nothing on the feed's paths, and no copy of the aggregation job (a re-made job would fight its later
--        re-makes). A game that already holds its 10,000 row is skipped.
--      - followers: a creator's followers only rise with an insert into public.follows (one row per tap on Follow; a
--        handle change moves follows with an UPDATE and changes no count). A row trigger counts them as creator_page does
--        (accounts only, not deleted), on the follows_creator_idx index, and stops counting once the 10,000 row is there.
--      Neither trigger can break the write it rides on: an error becomes a warning, and the plays or the follow are kept.
--      Already crossed steps are written once, here, at apply time (the back-fill at the end of section 2, reached_at =
--      now()), so the first hourly run after the apply brings no burst of old news.
--   3. public.my_creator_activity (20261210030000_weekly_crowns.sql's; no later file re-makes it): every earlier kind as
--      it was, the crown and record rows + the other player's face (by_avatar, by_photo by the teen rule, by_verified), and
--      the new kind 'milestone': {kind, milestone: 'plays' | 'followers', step, game, title (null for followers), at}; a
--      plays milestone only while its game is published and not held.
--   4. public.delete_my_data (20261210050000_profiles_social.sql's: 20261210060000_home.sql and
--      20261210070000_previews.sql do not re-make it): + the caller's milestones (a game's go with it anyway; the
--      followers' have no game).
--
-- NOT APPLIED: it goes up with the owner's go. Trial order on the DEV project, each with its test as ONE query (each ends in
-- a PASS error and rolls back): records_counts, comments_social, weekly_crowns, game_descriptions, profiles_social, home,
-- previews, then this one with supabase/tests/milestones.sql; apply each alone after its PASS. The app copes either way:
-- before it, the faces are the drawn avatars and Activity shows no milestone.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1a. The holder of a best or a crown: + the photo (16 and over) and the badge.
-- ---------------------------------------------------------------------------------------------
drop function if exists private.record_holder(uuid);

create or replace function private.record_holder(p_user uuid)
returns table (handle text, avatar text, page boolean, photo text, verified boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.avatar, true,
    case when coalesce(p.age_band, 'teen') = 'adult' then p.photo end, coalesce(p.verified, false)
  from public.profiles p
  where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
$$;

comment on function private.record_holder(uuid) is 'Part 4b (faces): a best score''s or a crown''s holder as every player may read them: the handle of any account that picked one (not deleted, not held or removed by creator reports), its library avatar, page: true (every such player has a public page), the screened photo only while the band is adult (16 and over; a teen or an unknown band: null), and the owner''s badge. No row: "a player".';

revoke all on function private.record_holder(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 1c. The week's board as the app reads it: + each place's photo and badge.
-- ---------------------------------------------------------------------------------------------
create or replace function private.crown_week_json(p_game text, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (select * from private.crown_board(p_game, private.crown_week(pg_catalog.now())))
  select jsonb_build_object(
    'week', private.crown_week(pg_catalog.now()),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('place', b.place, 'score', b.score, 'handle', h.handle, 'avatar', h.avatar, 'mine', coalesce(b.user_id = p_user, false),
          'photo', h.photo, 'verified', coalesce(h.verified, false)) order by b.place)
      from b
      left join lateral private.record_holder(b.user_id) h on true
      where b.place <= 3
    ), '[]'::jsonb),
    'mine', (select jsonb_build_object('place', b.place, 'score', b.score) from b where b.user_id = p_user))
$$;

comment on function private.crown_week_json(text, uuid) is 'Weekly crowns (2026-12-10), part 4b (faces): this week''s board as the app reads it: week (its Monday), top (up to 3: place, score, the holder''s handle, library avatar, photo (16 and over only) and badge as records_for names them, null: "a player"; mine) and mine (the given player''s best of the week and its place, any place; null without one).';

revoke all on function private.crown_week_json(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 1b. The bests as every player reads them: + the holder's photo and badge (a new answer: dropped and re-made).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.records_for(text[]);

create or replace function public.records_for(p_games text[])
returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean, week jsonb, photo text, verified boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, r.score, h.handle, h.avatar, coalesce(h.page, false), false, coalesce(r.user_id = auth.uid(), false),
    private.crown_week_json(g.id, auth.uid()), h.photo, coalesce(h.verified, false)
  from (select distinct x.id from unnest((coalesce(p_games, '{}'::text[]))[1:50]) as x(id)) g
  left join public.game_records r on r.game = g.id
  left join lateral private.record_holder(r.user_id) h on true
  where private.record_gate(g.id) and r.hidden_at is null
$$;

comment on function public.records_for(text[]) is 'Part 4b (faces): the best scores of up to 50 games past the gate (from the first play): the score (null: none yet), the holder''s handle (any account that picked one; null: "a player"), its library avatar, page (a public creator page goes with it), house, whether the caller holds it, week (this week''s top 3, each with its face, and the caller''s own best of the week with its place), then the holder''s photo (16 and over only) and badge. A best hidden by reports leaves its game out (its week with it).';

revoke all on function public.records_for(text[]) from public;
grant execute on function public.records_for(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 1d. The comment thread: + each author's photo (16 and over) and badge, and the creator's photo beside a creator's like.
-- ---------------------------------------------------------------------------------------------
-- For an account of 16 and over on a game whose comments are on (anyone else: no rows): up to 50 visible comments, pinned
-- first, then most liked, then newest, and up to 50 visible replies under each, oldest first. Each row: its id, the comment it
-- answers (null: a comment), the author's handle and library avatar, the words, when, its like count, whether the caller
-- liked it, whether the game's creator liked it (the house's games have no player creator: never) with the creator's
-- library avatar, whether it is the pinned one; then (part 4b) the author's photo (while the author's band is adult; else
-- null), the author's badge, and the creator's photo on a comment the creator liked (adult only). No author id, status or
-- verdict.
drop function if exists public.comment_thread(text);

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
      case when coalesce(cp.age_band, 'teen') = 'adult' then cp.photo end as photo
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
      case when coalesce(ap.age_band, 'teen') = 'adult' then ap.photo end as author_photo,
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

comment on function public.comment_thread(text) is 'Part 4b (faces): a game''s thread for an account of 16 and over on a game whose comments are on (anyone else: no rows): up to 50 comments (pinned first, then most liked, then newest) and up to 50 replies under each, with like counts, the caller''s likes, the creator''s likes (with the creator''s library avatar) and the pin; then each author''s photo (16 and over only) and badge, and the creator''s photo (16 and over only) beside a creator''s like. Public columns only.';

revoke all on function public.comment_thread(text) from public, anon;
grant execute on function public.comment_thread(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The milestones: the table, where they are recorded, and the steps already crossed.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.creator_milestones (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('plays', 'followers')),
  step integer not null check (step in (100, 1000, 10000)),
  game text references public.games (id) on delete cascade,
  reached_at timestamptz not null default now(),
  constraint creator_milestones_game check ((kind = 'plays') = (game is not null))
);

comment on table private.creator_milestones is 'Part 4b (2026-12-09): a creator''s milestones, once each: a game''s total plays (kind plays, with the game) or the creator''s followers (kind followers, no game) reaching 100, 1,000 or 10,000. Written by the triggers on public.event_hourly and public.follows only; read by the creator through public.my_creator_activity; gone with delete_my_data.';

create unique index if not exists creator_milestones_once on private.creator_milestones (user_id, kind, step, coalesce(game, ''));
create index if not exists creator_milestones_user_idx on private.creator_milestones (user_id, reached_at desc);
create index if not exists creator_milestones_game_idx on private.creator_milestones (game) where game is not null;

alter table private.creator_milestones enable row level security;
revoke all on table private.creator_milestones from public, anon, authenticated;

-- One creator's steps at or under a total, each once (a step already there is left as it was).
create or replace function private.record_milestones(p_user uuid, p_kind text, p_game text, p_total bigint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer := 0;
begin
  if p_user is null or p_total is null or p_total < 100 then
    return 0;
  end if;
  insert into private.creator_milestones (user_id, kind, step, game)
  select p_user, p_kind, s.step, p_game
  from unnest(array[100, 1000, 10000]) as s(step)
  where s.step <= p_total
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

comment on function private.record_milestones(uuid, text, text, bigint) is 'Part 4b: writes the milestones (100, 1,000, 10,000) a total has reached for one creator (kind plays with its game, or followers), each once. Called by the two triggers and the apply-time back-fill only.';

revoke all on function private.record_milestones(uuid, text, text, bigint) from public, anon, authenticated;

-- Plays: after the hourly aggregation's statement, each game it touched, summed once (as game_counts sums it). A house game
-- (no submitted_by), a game not published or held, a deleted creator: nothing. An error is a warning: the counts stay.
create or replace function private.milestones_from_plays()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform private.record_milestones(g.submitted_by, 'plays', g.id, t.plays)
    from (select distinct n.game from new_rows n) d
    join public.games g on g.id = d.game
    join public.profiles p on p.id = g.submitted_by and p.deleted_at is null
    cross join lateral (select coalesce(sum(h.plays), 0)::bigint as plays from public.event_hourly h where h.game = g.id) t
    where g.status = 'published' and not g.creator_hidden and t.plays >= 100
      and not exists (select 1 from private.creator_milestones m
        where m.user_id = g.submitted_by and m.kind = 'plays' and m.step = 10000 and m.game = g.id);
  exception when others then
    raise warning 'milestones_from_plays: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

comment on function private.milestones_from_plays() is 'Part 4b: the plays milestones, after each statement that writes public.event_hourly (the hourly aggregation): for each game in the statement''s rows, its total plays, recorded for the game''s creator. Never fails the write (an error is a warning).';

revoke all on function private.milestones_from_plays() from public, anon, authenticated;

drop trigger if exists event_hourly_milestones_insert on public.event_hourly;
create trigger event_hourly_milestones_insert after insert on public.event_hourly
  referencing new table as new_rows
  for each statement execute function private.milestones_from_plays();

drop trigger if exists event_hourly_milestones_update on public.event_hourly;
create trigger event_hourly_milestones_update after update on public.event_hourly
  referencing new table as new_rows
  for each statement execute function private.milestones_from_plays();

-- Followers: after each follow, the creator's followers counted as creator_page counts them (accounts only, not deleted).
-- A house handle has no profile, a handle nobody holds neither: nothing. An error is a warning: the follow stays.
create or replace function private.milestones_from_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_creator uuid;
  v_followers bigint;
begin
  begin
    select p.id into v_creator from public.profiles p where p.handle = new.creator and p.deleted_at is null;
    if v_creator is not null and not exists (select 1 from private.creator_milestones m
        where m.user_id = v_creator and m.kind = 'followers' and m.step = 10000) then
      select count(*) into v_followers
      from public.follows f
      join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
      where f.creator = new.creator;
      perform private.record_milestones(v_creator, 'followers', null, v_followers);
    end if;
  exception when others then
    raise warning 'milestones_from_follow: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

comment on function private.milestones_from_follow() is 'Part 4b: the followers milestones, after each new follow: the followed handle''s holder (not deleted) and its followers (accounts only, not deleted). Never fails the follow (an error is a warning).';

revoke all on function private.milestones_from_follow() from public, anon, authenticated;

drop trigger if exists follows_milestones on public.follows;
create trigger follows_milestones after insert on public.follows
  for each row execute function private.milestones_from_follow();

-- The steps already crossed when this file is applied, written once now (reached_at: now()).
do $backfill$
begin
  perform private.record_milestones(g.submitted_by, 'plays', g.id, t.plays)
  from public.games g
  join public.profiles p on p.id = g.submitted_by and p.deleted_at is null
  cross join lateral (select coalesce(sum(h.plays), 0)::bigint as plays from public.event_hourly h where h.game = g.id) t
  where g.status = 'published' and not g.creator_hidden and t.plays >= 100;
  perform private.record_milestones(p.id, 'followers', null, c.followers)
  from public.profiles p
  cross join lateral (
    select count(*) as followers
    from public.follows f
    join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
    where f.creator = p.handle
  ) c
  where p.handle is not null and p.deleted_at is null and c.followers >= 100;
end
$backfill$;

-- ---------------------------------------------------------------------------------------------
-- 3. The activity: every earlier row, the other player's face on crown and record rows, and the caller's milestones.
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
      select jsonb_build_object(
          'kind', 'remix', 'game', g.id, 'title', g.title, 'remix', r.id, 'remix_title', r.title,
          'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.updated_at)) as row,
        coalesce(r.published_at, r.updated_at) as at
      from public.games g
      join public.games r on r.definition #>> '{remix,of}' = g.id
      where g.submitted_by = v_user and g.status = 'published'
        and r.status = 'published' and r.source = 'engine' and not r.creator_hidden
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

comment on function public.my_creator_activity(integer) is 'v2.0 step 30, weekly crowns (2026-12-10), part 4b: for the signed-in caller, newest first: each published remix of one of its games (the remixer as the remix''s card names them), each best score taken on one of its games by someone else (the holder by handle as records_for names them, with by_avatar, by_photo (16 and over only) and by_verified; a teen''s game keeps none; never one hidden by reports), each crown it lost (kind crown: game, title, crown week, best or both, by_handle, by_avatar, by_photo and by_verified as records_for names the taker; never on a closed board or for a removed claim), and each of its milestones (kind milestone: milestone plays or followers, step 100, 1000 or 10000, game and title for plays (only while the game is published and not held), null for followers). At most 100.';

revoke all on function public.my_creator_activity(integer) from public, anon;
grant execute on function public.my_creator_activity(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Delete my data: 20261210050000_profiles_social.sql's, plus the caller's milestones.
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
  v_reviews integer;
  v_bests integer;
  v_comments integer;
  v_comment_likes integer;
  v_pins integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
  v_weeks integer;
  v_milestones integer;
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
  -- Global best scores (2026-12-08): the caller's reports on other players' bests, and the reports on the caller's own
  -- bests (before its claims go).
  delete from private.best_reports where reporter = v_user;
  delete from private.best_reports b where b.claim in (select c.id from private.record_claims c where c.user_id = v_user);
  -- Weekly crowns (2026-12-10): the crown alerts the caller got and the ones its runs caused, and its weeks on every board
  -- (the places under it move up); before its claims, which they point at.
  delete from public.crown_alerts where user_id = v_user;
  delete from public.crown_alerts a where a.taker = v_user;
  delete from public.weekly_bests where user_id = v_user;
  get diagnostics v_weeks = row_count;
  -- v2.0 step 23: the caller's records (each game's best is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- 2026-12-09, comments like Instagram: the caller's likes on comments and the pins it set on its games (before its
  -- comments and games, which take the likes and pins on them, and the replies under its comments, with them).
  delete from public.comment_likes where user_id = v_user;
  get diagnostics v_comment_likes = row_count;
  delete from public.comment_pins where pinned_by = v_user;
  get diagnostics v_pins = row_count;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  -- Part 4b: the caller's milestones (its games' would go with them; its followers' have no game), before its games.
  delete from private.creator_milestones where user_id = v_user;
  get diagnostics v_milestones = row_count;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  -- v1.2 step 1: the caller's publish attempts (the app first deletes its games' posters and clips).
  delete from private.game_publishes where user_id = v_user;
  get diagnostics v_publishes = row_count;
  -- v2.0 step 16: the caller's reports on other players' bricks keep no reporter (the reports stay for the review).
  update public.brick_reports set reporter = null where reporter = v_user;
  -- v2.0 step 15: the caller's bricks on the shelf (their reports go with them) and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
  -- 2026-12-09, the Instagram-style profile: the photo (the app first deletes the picture through DELETE /api/photos), the
  -- name, the bio and the badge, before the screenings go; and the saves of the name and bio.
  update public.profiles set photo = null, display_name = null, bio = null, verified = false where id = v_user;
  delete from private.profile_text_checks where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  -- The merge, step 7: the caller's reviews (the app first deletes the zips through DELETE /api/reviews; its published
  -- studio games went with its games above).
  delete from public.reviews where user_id = v_user;
  get diagnostics v_reviews = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reviews', v_reviews, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records, 'comment_likes', v_comment_likes, 'pins', v_pins, 'weeks', v_weeks,
    'milestones', v_milestones
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
