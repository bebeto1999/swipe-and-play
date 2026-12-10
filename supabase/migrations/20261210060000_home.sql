-- The Instagram-style Home (part 4a; the owner's words of 2026-12-09: "We remove the grid on the Discover panel and add a
-- search bar and new games that the people we follow make, that are viral ... the goal is to have the same home page as
-- Instagram, and that page becomes the landing page"; approved with it: a fair first audience for every new game, "Rising
-- creators", "Player of the week", and under 16 shown with the handle and the drawn avatar only, never a photo).
-- What the Home page reads from the server, and why each part is here:
--
--   1. Its numbers, as rows of private.rank_config (the ranking's one table; tune them with an UPDATE, no migration):
--      home_new_days (7: a followed creator's game is "new"), home_hot_hours (48: the window of "what's catching on"), the
--      four weights of that score (a play 1, a like 3, a comment 4, a share or a challenge sent 5), home_hot_min (a game needs
--      this much to be catching on), home_trial_every (4: every 4th post is a game still in its trial), home_trial_days and
--      home_trial_shown (14 days and 150 decayed showings: the same trial as the card's "New" chip, apps/web/src/feed/
--      trial.ts), home_cursor_max (300 posts at most in one scroll), rising_days (7), rising_follower_weight (10: a new
--      follower weighs as much as ten plays) and rising_max (10).
--   2. private.home_person(handle): the public face of a creator as the Home page draws it: the handle, the library avatar,
--      whether the house account, whether 16 and over (adult), the owner's badge, and for adults only the screened photo and
--      the name. A teen or an unknown band is the handle and the drawn avatar, never a photo or a name (the owner's rule of
--      2026-12-07, kept on every part of this page). Null for a handle nobody visible holds.
--   3. public.home_feed(p_cursor, p_limit): the posts, one per game, in the Home order, a page at a time (1 to 30, 10 by
--      default). The order: FIRST the games published in the last home_new_days by creators the caller follows
--      (public.follows; newest first); THEN what is catching on: the score over the last home_hot_hours of plays, likes
--      (less unlikes), comments (visible ones) and shares plus challenges sent (public.event_hourly, written at 5 past each
--      hour, and public.comments), highest first, from home_hot_min; THEN everything else, newest first. A FAIR FIRST
--      AUDIENCE: a game still in its trial (published in the last home_trial_days, fewer than home_trial_shown decayed
--      showings in public.game_scores) takes every home_trial_every-th post, the least shown first, so every new game gets
--      seen whatever its numbers; a trial game from a followed creator stays in the first group. The safety filters are the
--      feed's (feed_next): published only, never a held creator's game (creator_hidden), never a game the caller reported
--      (unless the review dismissed it); the old engine's games, which no app plays now, are left out. Guests and callers
--      without a session get the same order without the first group (they follow nobody).
--      The cursor is "h1:" and the ids dealt so far: a page never repeats a game of an earlier page, and the order of the
--      rest is worked out again each page (a game catching on since moves up). Past home_cursor_max dealt, done.
--      House games: the catalog's games are rows of public.games through the games mirror (supabase/seed/games.sql), so the
--      server orders them with the rest; they have no publish time (published_at is null for the mirror), so they are never
--      "new" nor in a trial, and they come by their numbers or by the mirror's created_at. The app adds the catalog games
--      the server never named (a catalog newer than the mirror) after the last page, in its own order.
--      Each post: {game, why ('followed', 'hot', 'trial' or 'recent'), at (the publish time; null for a house game, which has
--      none: the app shows no time on it), creator (home_person of the game's handle; null for a game without one)}.
--   4. public.rising_creators(): up to rising_max accounts with a handle (not deleted, not held), ranked by real numbers of
--      the last rising_days: new followers (accounts only) x rising_follower_weight plus plays of their published games;
--      never by hand. Each: home_person, then followers and plays, which a teen's entry leaves null (no counts for 13 to 15).
--   5. public.player_of_week(): the player with the most weekly crowns held this week (public.weekly_bests: first place on
--      a game's board this week, the board open, deleted accounts out; private.crown_week's Monday 00:00 UTC), ties broken
--      by the most improved (crowns this week less crowns last week), then the most top-3 places this week, then who took a
--      crown first. A player without a handle is never featured. Null when nobody holds a crown this week: the card does not
--      show. Each: home_person, crowns, improved.
--   6. public.search_players(p_query): every account with a handle and the house account, by handle or name (the name for
--      16 and over only: a teen is never found by a name), prefix before contains (an exact handle first), at most 20, with
--      whether the caller follows each. The query: an "@" in front dropped, lower case, 30 characters at most; under one
--      character, nothing.
--
-- All four public functions are read-only, security definer with an empty search_path, and granted to anon and
-- authenticated (a first visit reads them before its anonymous session is ready, as game_stats). Nothing personal leaves:
-- the public creator fields of public.creators, counts, and whether the caller follows.
--
-- NOT APPLIED: it goes up with the owner's go. Trial order on a branch: records_counts, comments_social, weekly_crowns,
-- game_descriptions, profiles_social, then this one (supabase/tests/home.sql: paste this file and that one as ONE query
-- first; the closing error rolls both back, a dry run). It needs profiles_social (the photo, the name, the badge) and
-- weekly_crowns (weekly_bests, crown_week, crown_open). The app copes without it: the Home page then orders the games on the
-- device (apps/web/src/home/homeOrder.ts) and shows no Rising creators or Player of the week, and Players search is empty.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate); there is none here.

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers.
-- ---------------------------------------------------------------------------------------------
insert into private.rank_config (name, value, note) values
  ('home_new_days', 7, 'Home (part 4a): a followed creator''s game published in the last this many days leads the Home page'),
  ('home_hot_hours', 48, 'Home: the window, in hours, of what is catching on (plays, likes, comments, shares)'),
  ('home_hot_weight_play', 1, 'Home: what a play weighs in the catching-on score'),
  ('home_hot_weight_like', 3, 'Home: what a like (less an unlike) weighs in the catching-on score'),
  ('home_hot_weight_comment', 4, 'Home: what a visible comment weighs in the catching-on score'),
  ('home_hot_weight_share', 5, 'Home: what a share or a challenge sent weighs in the catching-on score'),
  ('home_hot_min', 5, 'Home: a game is catching on from this score'),
  ('home_trial_every', 4, 'Home: every this-many-th post is a game still in its trial (the fair first audience)'),
  ('home_trial_days', 14, 'Home: a game is in its trial for this many days after its publish (apps/web/src/feed/trial.ts TRIAL_DAYS)'),
  ('home_trial_shown', 150, 'Home: a game is in its trial under this many decayed showings (apps/web/src/feed/trial.ts TRIAL_SHOWN)'),
  ('home_cursor_max', 300, 'Home: at most this many posts in one scroll'),
  ('rising_days', 7, 'Rising creators: new followers and plays of the last this many days'),
  ('rising_follower_weight', 10, 'Rising creators: a new follower weighs as much as this many plays'),
  ('rising_max', 10, 'Rising creators: how many are listed')
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------------------------
-- 2. A creator's face on the Home page: the handle and the drawn avatar for everyone, the photo and the name for 16 and over.
-- ---------------------------------------------------------------------------------------------
create or replace function private.home_person(p_handle text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('handle', h.handle, 'avatar', h.avatar, 'house', true, 'adult', true, 'verified', false, 'photo', null, 'name', h.name)
     from private.house_creators h where h.handle = p_handle),
    (select jsonb_build_object('handle', p.handle, 'avatar', p.avatar, 'house', false, 'adult', x.adult, 'verified', coalesce(p.verified, false),
       'photo', case when x.adult then p.photo end, 'name', case when x.adult then p.display_name end)
     from public.profiles p
     cross join lateral (select coalesce(p.age_band, 'teen') = 'adult' as adult) x
     where p.handle = p_handle and p.deleted_at is null and p.creator_status = 'visible'))
$$;

comment on function private.home_person(text) is 'Home (part 4a): a creator''s public face for the Home page: handle, library avatar, house, adult (16 and over), the owner''s badge, and for adults only the screened photo and the name (the house account: its name). A teen or an unknown band: the handle and the drawn avatar only. Null for a handle nobody visible holds.';

revoke all on function private.home_person(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The posts, in the Home order, a page at a time.
-- ---------------------------------------------------------------------------------------------
create or replace function public.home_feed(p_cursor text default null, p_limit integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 30);
  v_max integer := private.rank_setting('home_cursor_max')::integer;
  v_every integer := greatest(private.rank_setting('home_trial_every')::integer, 2);
  v_new interval := make_interval(days => private.rank_setting('home_new_days')::integer);
  v_hot interval := make_interval(hours => private.rank_setting('home_hot_hours')::integer);
  v_trial_days interval := make_interval(days => private.rank_setting('home_trial_days')::integer);
  v_trial_shown double precision := private.rank_setting('home_trial_shown');
  v_w_play double precision := private.rank_setting('home_hot_weight_play');
  v_w_like double precision := private.rank_setting('home_hot_weight_like');
  v_w_comment double precision := private.rank_setting('home_hot_weight_comment');
  v_w_share double precision := private.rank_setting('home_hot_weight_share');
  v_hot_min double precision := private.rank_setting('home_hot_min');
  v_dealt text[] := '{}';
  v_main text[];
  v_main_why text[];
  v_main_at timestamptz[];
  v_main_handle text[];
  v_trial text[];
  v_trial_at timestamptz[];
  v_trial_handle text[];
  v_mi integer := 1;
  v_ti integer := 1;
  v_pos integer;
  v_posts jsonb := '[]'::jsonb;
  v_game text;
  v_why text;
  v_at timestamptz;
  v_handle text;
  v_done boolean;
begin
  if p_cursor is not null and p_cursor <> '' then
    if p_cursor !~ '^h1:[A-Za-z0-9_.:,-]*$' then
      raise exception 'home_feed: the cursor does not read' using errcode = '22023';
    end if;
    v_dealt := array_remove(string_to_array(substr(p_cursor, 4), ','), '');
  end if;
  if cardinality(v_dealt) >= v_max then
    return jsonb_build_object('v', 1, 'posts', '[]'::jsonb, 'cursor', 'h1:' || array_to_string(v_dealt, ','), 'done', true);
  end if;

  -- Every game a player may see now, not dealt yet, with its group: followed (new from a followed creator), trial (a game
  -- still in its trial), hot (catching on), recent (the rest).
  with hot as (
    select h.game,
      sum(h.plays) * v_w_play + sum(h.likes - h.unlikes) * v_w_like + sum(h.shares + h.challenges_sent) * v_w_share as score
    from public.event_hourly h
    where h.hour >= now() - v_hot
    group by h.game
  ),
  talk as (
    select c.game_id as game, count(*) * v_w_comment as score
    from public.comments c
    where c.status = 'visible' and c.created_at >= now() - v_hot
    group by c.game_id
  ),
  pool as (
    select g.id, g.creator_handle as handle, coalesce(g.published_at, g.created_at) as at, g.published_at as published,
      coalesce(sc.weighted_impressions, 0) as shown,
      coalesce(ht.score, 0) + coalesce(tk.score, 0) as heat,
      (v_user is not null and g.published_at is not null and g.published_at >= now() - v_new
        and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = g.creator_handle)) as followed,
      (g.published_at is not null and g.published_at >= now() - v_trial_days and coalesce(sc.weighted_impressions, 0) < v_trial_shown) as trial
    from public.games g
    left join public.game_scores sc on sc.game = g.id
    left join hot ht on ht.game = g.id
    left join talk tk on tk.game = g.id
    where g.status = 'published'
      and not g.creator_hidden
      and g.source <> 'engine'
      and not (g.id = any (v_dealt))
      and not exists (
        select 1 from public.reports r
        where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'
      )
  ),
  grouped as (
    select p.*,
      case when p.followed then 'followed' when p.trial then 'trial' when p.heat >= v_hot_min then 'hot' else 'recent' end as why
    from pool p
  )
  select
    coalesce(array_agg(x.id order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.why order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.published order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.handle order by x.rank, x.heat desc, x.at desc, x.id) filter (where x.why <> 'trial'), '{}'),
    coalesce(array_agg(x.id order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}'),
    coalesce(array_agg(x.published order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}'),
    coalesce(array_agg(x.handle order by x.shown, x.at desc, x.id) filter (where x.why = 'trial'), '{}')
  into v_main, v_main_why, v_main_at, v_main_handle, v_trial, v_trial_at, v_trial_handle
  from (
    -- The followed group by its publish time only (newest first), the hot one by its score, the rest by time.
    select g.id, g.why, g.at, g.published, g.handle, g.shown,
      case g.why when 'followed' then 0 when 'hot' then 1 else 2 end as rank,
      case g.why when 'hot' then g.heat else 0 end as heat
    from grouped g
  ) x;

  -- Deal the page: every home_trial_every-th post (counted over the whole scroll) a trial game while one is left; the rest
  -- from the main order; when one list runs out, the other.
  for i in 0 .. v_limit - 1 loop
    exit when cardinality(v_dealt) >= v_max;
    v_pos := cardinality(v_dealt);
    if v_ti <= cardinality(v_trial) and (v_pos % v_every = v_every - 1 or v_mi > cardinality(v_main)) then
      v_game := v_trial[v_ti];
      v_why := 'trial';
      v_at := v_trial_at[v_ti];
      v_handle := v_trial_handle[v_ti];
      v_ti := v_ti + 1;
    elsif v_mi <= cardinality(v_main) then
      v_game := v_main[v_mi];
      v_why := v_main_why[v_mi];
      v_at := v_main_at[v_mi];
      v_handle := v_main_handle[v_mi];
      v_mi := v_mi + 1;
    else
      exit;
    end if;
    v_dealt := v_dealt || v_game;
    v_posts := v_posts || jsonb_build_array(jsonb_build_object(
      'game', v_game,
      'why', v_why,
      'at', v_at,
      'creator', case when v_handle is not null then private.home_person(v_handle) end));
  end loop;

  v_done := cardinality(v_dealt) >= v_max or (v_mi > cardinality(v_main) and v_ti > cardinality(v_trial));
  return jsonb_build_object('v', 1, 'posts', v_posts, 'cursor', 'h1:' || array_to_string(v_dealt, ','), 'done', v_done);
end;
$$;

comment on function public.home_feed(text, integer) is 'Home (part 4a): the Home page''s posts, one per game, a page at a time (cursor "h1:" + the ids dealt, never repeated): new games from followed creators first, then what is catching on (48 h of plays, likes, comments, shares), then the rest newest first; every 4th post a game still in its trial (the fair first audience). The feed''s safety filters. Numbers in private.rank_config (home_*). Each post: game, why, at, creator (private.home_person).';

revoke all on function public.home_feed(text, integer) from public;
grant execute on function public.home_feed(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Rising creators: new followers and plays of the last week, real numbers.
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
    order by score desc, followers desc, p.handle
    limit (select private.rank_setting('rising_max')::integer)
  )
  select coalesce(jsonb_agg(
    private.home_person(r.handle)
      || jsonb_build_object('followers', case when r.adult then r.followers end, 'plays', case when r.adult then r.plays end)
    order by r.score desc, r.followers desc, r.handle), '[]'::jsonb)
  from ranked r
$$;

comment on function public.rising_creators() is 'Home (part 4a): up to rising_max accounts with a handle, ranked by the last rising_days of new followers (accounts, x rising_follower_weight) plus plays of their published games; real numbers only. Each: private.home_person, followers and plays (null for 13 to 15).';

revoke all on function public.rising_creators() from public;
grant execute on function public.rising_creators() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Player of the week: the most crowns held this week, then the most improved.
-- ---------------------------------------------------------------------------------------------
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
  order by t.crowns desc, t.crowns - t.last_crowns desc, t.podiums desc, t.first_at, p.handle
  limit 1
$$;

comment on function public.player_of_week() is 'Home (part 4a): the player with a handle holding the most weekly crowns this week (first places on weekly_bests'' open boards, the week from Monday 00:00 UTC), ties to the most improved (crowns this week less last week''s), then the most top-3 places, then the first crown. Null when nobody holds one. private.home_person, crowns, improved.';

revoke all on function public.player_of_week() from public;
grant execute on function public.player_of_week() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Players search: by handle, or by name for 16 and over.
-- ---------------------------------------------------------------------------------------------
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

comment on function public.search_players(text) is 'Home (part 4a): every account with a handle (not deleted, not held) and the house account, found by handle or by name (names of 16 and over only), an exact handle first, then prefix, then contains; at most 20. Each: private.home_person and whether the caller follows. The query without a leading @, lower case, 30 characters at most.';

revoke all on function public.search_players(text) from public;
grant execute on function public.search_players(text) to anon, authenticated;

notify pgrst, 'reload schema';
