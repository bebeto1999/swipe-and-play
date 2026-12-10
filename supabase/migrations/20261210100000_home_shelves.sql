-- Home B's shelves (2026-12-10; the owner picked "B with Teasers" from docs/design/home-b-teasers; the spec is
-- docs/home-b-and-teasers.md "Part 1: Home B"). Under the circles, Home shows three shelves before its posts: the game of
-- the day, Trending this week and Crowns up for grabs. One call answers all three, public.home_shelves(), so Home asks once.
--
--   1. Its numbers, as rows of private.rank_config (tune them with an UPDATE, no migration): shelf_days (7: the window of
--      "this week" for every shelf), shelf_trending_max (30 games in Trending: the shelf shows 10, See all the rest),
--      shelf_crowns_max (20 crowns: the shelf shows 3, This week's crowns the rest), and the game of the day's:
--      shelf_day_min_plays (20 plays in the window before a game's numbers count), shelf_day_pool (the 7 best keepers it
--      turns through), shelf_day_gap (6: a game picked in the last this many days waits) and the three weights of the keep
--      score (a 20 s run 2, a replay 2, a return to a played game 5; over the plays).
--   2. private.home_day_games: the game of each UTC day, kept so it stays the same for everyone all day (the numbers move
--      during the day; the pick does not). Server only. A pick whose game stops being eligible (held, reported down,
--      unpublished) is picked again at the next call, the same new pick for everyone.
--   3. private.home_day_ok(game): a game may be the game of the day: published, not held (creator_hidden), not one of the
--      old engine's, and never a game by a creator under 16 or of an unknown band (game_counts' rule: its numbers may not
--      show, so it is not put forward either). A game reported down is no longer published (private.pull_reported_game
--      moves it to review), so it is out too.
--   4. private.home_day_pick(day): the pick. From the eligible games with at least shelf_day_min_plays plays in the last
--      shelf_days, the shelf_day_pool best keepers (keep score = (2 x 20 s runs + 2 x replays + 5 x return plays) / plays,
--      public.event_hourly), turned by the date (the pool's (days since 2000-01-03 mod size)-th), never one picked in the
--      last shelf_day_gap days while another is left ('played'). Too little data (no game has the plays): an eligible house
--      game (private.house_creators), turned by the date the same way ('house'); no house game: any eligible game ('any').
--   5. public.home_shelves(): the answer, for everyone (anon, guests, accounts), as jsonb:
--      {v: 1, day: 'YYYY-MM-DD' (the UTC day), game_of_day: {game, why, best} or null, trending: [{game, plays}],
--       crowns: [{game, score, handle, avatar, photo, verified}]}.
--      - game_of_day: the day's pick (null if nothing is eligible, or for a caller who reported it and the review has not
--        dismissed that). best: its shown best ({score, handle, avatar, photo, verified, mine}) when it has one (the board
--        open, private.crown_open; the best not hidden), else null.
--      - trending: published, visible games with plays in the last shelf_days (public.event_hourly), most plays first (a
--        tie by id), at most shelf_trending_max; plays is null for a game by a creator under 16 or of an unknown band
--        (game_counts' rule: the game is listed, its number is not). Never a game the caller reported.
--      - crowns: games that show a best (public.game_records, the board open, the best not hidden), ranked by their plays
--        in the last shelf_days, then the newest best, at most shelf_crowns_max. Never the caller's own crowns: no game
--        whose best is the caller's, nor one where the caller holds this week's crown (private.crown_board place 1). Never
--        a game the caller reported.
--      Every holder goes through private.record_holder (the handle and library avatar of any account that picked one, the
--      photo only for 16 and over, the badge; no row: handle null, "a player"). No account id leaves the server.
--      The function writes the day's pick on the day's first call, so it is VOLATILE (supabase-js calls it with POST, a
--      read-write transaction, as every rpc() without get: true).
--
-- NOT APPLIED. Trial: the round's nine migrations of 2026-12-10 are live (HANDOFF.md, go-live of 2026-12-10), so the trial
-- is this file followed by supabase/tests/home_shelves.sql as ONE query in the SQL editor: the test ends with a PASS error
-- that rolls both back. Then apply this file alone. Idempotent: create or replace, if not exists, on conflict do nothing.

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers.
-- ---------------------------------------------------------------------------------------------
insert into private.rank_config (name, value, note) values
  ('shelf_days', 7, 'Home B (2026-12-10): the window, in days, of every shelf (Trending this week, the crowns'' plays, the game of the day''s numbers)'),
  ('shelf_trending_max', 30, 'Home B: at most this many games in Trending this week (the shelf shows 10, See all the rest)'),
  ('shelf_crowns_max', 20, 'Home B: at most this many crowns up for grabs (the shelf shows 3, This week''s crowns the rest)'),
  ('shelf_day_min_plays', 20, 'Home B: a game''s numbers count for the game of the day from this many plays in the window'),
  ('shelf_day_pool', 7, 'Home B: the game of the day turns through this many of the best keepers'),
  ('shelf_day_gap', 6, 'Home B: a game of the day waits this many days before it can be picked again (while another is left)'),
  ('shelf_day_weight_hold', 2, 'Home B: what a 20 s run weighs in the game of the day''s keep score (over the plays)'),
  ('shelf_day_weight_replay', 2, 'Home B: what a replay weighs in the game of the day''s keep score (over the plays)'),
  ('shelf_day_weight_return', 5, 'Home B: what a return to a played game weighs in the game of the day''s keep score (over the plays)')
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------------------------
-- 2. The game of each UTC day, kept.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.home_day_games (
  day date primary key,
  game text not null references public.games (id) on delete cascade,
  why text not null check (why in ('played', 'house', 'any')),
  chosen_at timestamptz not null default now()
);

comment on table private.home_day_games is 'Home B (2026-12-10): the game of each UTC day as private.home_day_pick chose it on the day''s first public.home_shelves call, so it is the same for everyone all day. Server only.';

alter table private.home_day_games enable row level security;
revoke all on table private.home_day_games from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. A game that may be the game of the day.
-- ---------------------------------------------------------------------------------------------
create or replace function private.home_day_ok(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g
    where g.id = p_game and g.status = 'published' and not g.creator_hidden and g.source <> 'engine'
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
  )
$$;

comment on function private.home_day_ok(text) is 'Home B (2026-12-10): a game may be the game of the day: published (a game reported down is in review), not held (creator_hidden), not the old engine''s, never by a creator under 16 or of an unknown band (game_counts'' rule).';

revoke all on function private.home_day_ok(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The pick of a day.
-- ---------------------------------------------------------------------------------------------
create or replace function private.home_day_pick(p_day date)
returns table (game text, why text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days interval := make_interval(days => private.rank_setting('shelf_days')::integer);
  v_min double precision := private.rank_setting('shelf_day_min_plays');
  v_pool integer := greatest(private.rank_setting('shelf_day_pool')::integer, 1);
  v_gap integer := greatest(private.rank_setting('shelf_day_gap')::integer, 0);
  v_w_hold double precision := private.rank_setting('shelf_day_weight_hold');
  v_w_replay double precision := private.rank_setting('shelf_day_weight_replay');
  v_w_return double precision := private.rank_setting('shelf_day_weight_return');
  v_turn integer := p_day - date '2000-01-03';
  v_list text[];
  v_why text := 'played';
  v_left text[];
  v_n integer;
begin
  -- The best keepers among the eligible games with the plays.
  select array_agg(k.game order by k.keep desc, k.plays desc, k.game) into v_list
  from (
    select h.game,
      sum(h.plays)::double precision as plays,
      (v_w_hold * sum(h.holds) + v_w_replay * sum(h.replays) + v_w_return * sum(h.return_plays)) / sum(h.plays)::double precision as keep
    from public.event_hourly h
    join public.games g on g.id = h.game
    where h.hour >= now() - v_days
      and g.status = 'published' and not g.creator_hidden and g.source <> 'engine'
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
    group by h.game
    having sum(h.plays) >= greatest(v_min, 1)
    order by keep desc, plays desc, h.game
    limit v_pool
  ) k;

  -- Too little data: a house game; no house game: any eligible game.
  if coalesce(cardinality(v_list), 0) = 0 then
    v_why := 'house';
    select array_agg(g.id order by g.id) into v_list
    from public.games g
    where g.status = 'published' and not g.creator_hidden and g.source <> 'engine' and g.submitted_by is null
      and g.creator_handle in (select hc.handle from private.house_creators hc);
  end if;
  if coalesce(cardinality(v_list), 0) = 0 then
    v_why := 'any';
    select array_agg(g.id order by g.id) into v_list
    from public.games g
    where g.status = 'published' and not g.creator_hidden and g.source <> 'engine'
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult');
  end if;
  if coalesce(cardinality(v_list), 0) = 0 then
    return;
  end if;

  -- Not one picked in the last shelf_day_gap days while another is left; else not yesterday's; else any of them.
  select array_agg(x.id order by x.n) into v_left
  from unnest(v_list) with ordinality as x(id, n)
  where not exists (select 1 from private.home_day_games d where d.game = x.id and d.day >= p_day - v_gap and d.day < p_day);
  if coalesce(cardinality(v_left), 0) = 0 then
    select array_agg(x.id order by x.n) into v_left
    from unnest(v_list) with ordinality as x(id, n)
    where not exists (select 1 from private.home_day_games d where d.game = x.id and d.day = p_day - 1);
  end if;
  if coalesce(cardinality(v_left), 0) = 0 then
    v_left := v_list;
  end if;

  v_n := cardinality(v_left);
  return query select v_left[1 + (((v_turn % v_n) + v_n) % v_n)], v_why;
end;
$$;

comment on function private.home_day_pick(date) is 'Home B (2026-12-10): the game of a day: among the eligible games (private.home_day_ok) with shelf_day_min_plays plays in the last shelf_days, the shelf_day_pool best keepers (holds, replays and return plays over plays, weighted), turned by the date, never one of the last shelf_day_gap days'' picks while another is left (why ''played''); too little data: an eligible house game (''house''); none: any eligible game (''any''). No row: nothing is eligible.';

revoke all on function private.home_day_pick(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The shelves.
-- ---------------------------------------------------------------------------------------------
create or replace function public.home_shelves()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'UTC')::date;
  v_week date := private.crown_week(now());
  v_days interval := make_interval(days => private.rank_setting('shelf_days')::integer);
  v_trending_max integer := greatest(private.rank_setting('shelf_trending_max')::integer, 0);
  v_crowns_max integer := greatest(private.rank_setting('shelf_crowns_max')::integer, 0);
  v_game text;
  v_why text;
  v_pick text;
  v_pick_why text;
  v_best jsonb;
  v_day_json jsonb;
  v_trending jsonb;
  v_crowns jsonb;
begin
  -- The game of the day: the kept pick; picked on the day's first call (or again when the kept one is no longer eligible).
  select d.game, d.why into v_game, v_why from private.home_day_games d where d.day = v_day;
  if v_game is null or not private.home_day_ok(v_game) then
    select p.game, p.why into v_pick, v_pick_why from private.home_day_pick(v_day) p;
    if v_pick is not null then
      insert into private.home_day_games as d (day, game, why) values (v_day, v_pick, v_pick_why)
      on conflict (day) do update set game = excluded.game, why = excluded.why, chosen_at = now()
        where not private.home_day_ok(d.game);
    end if;
    -- Read again in a statement of its own: a pick another call made at the same moment wins, the same for everyone.
    select d.game, d.why into v_game, v_why from private.home_day_games d where d.day = v_day;
    if v_game is not null and not private.home_day_ok(v_game) then
      v_game := null;
    end if;
  end if;
  if v_game is not null and v_user is not null
    and exists (select 1 from public.reports r where r.game = v_game and r.reporter = v_user and r.status <> 'dismissed') then
    v_game := null;
  end if;

  if v_game is not null then
    select jsonb_build_object('score', r.score, 'handle', h.handle, 'avatar', case when h.handle is not null then h.avatar end,
        'photo', h.photo, 'verified', coalesce(h.verified, false), 'mine', coalesce(r.user_id = v_user, false))
      into v_best
    from public.game_records r
    left join lateral private.record_holder(r.user_id) h on true
    where r.game = v_game and r.hidden_at is null and private.crown_open(r.game);
    v_day_json := jsonb_build_object('game', v_game, 'why', v_why, 'best', v_best);
  end if;

  -- Trending this week.
  select coalesce(jsonb_agg(jsonb_build_object('game', t.game, 'plays', case when t.counts then t.plays end) order by t.plays desc, t.game), '[]'::jsonb)
    into v_trending
  from (
    select g.id as game, sum(h.plays)::bigint as plays,
      not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult') as counts
    from public.event_hourly h
    join public.games g on g.id = h.game
    where h.hour >= now() - v_days
      and g.status = 'published' and not g.creator_hidden and g.source <> 'engine'
      and not exists (select 1 from public.reports r where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed')
    group by g.id, g.submitted_by
    having sum(h.plays) > 0
    order by sum(h.plays) desc, g.id
    limit v_trending_max
  ) t;

  -- Crowns up for grabs.
  select coalesce(jsonb_agg(jsonb_build_object('game', c.game, 'score', c.score, 'handle', c.handle, 'avatar', c.avatar,
      'photo', c.photo, 'verified', c.verified) order by c.plays desc, c.at desc, c.game), '[]'::jsonb)
    into v_crowns
  from (
    select r.game, r.score, r.at, h.handle, case when h.handle is not null then h.avatar end as avatar, h.photo,
      coalesce(h.verified, false) as verified,
      coalesce((select sum(e.plays) from public.event_hourly e where e.game = r.game and e.hour >= now() - v_days), 0) as plays
    from public.game_records r
    join public.games g on g.id = r.game
    left join lateral private.record_holder(r.user_id) h on true
    where r.hidden_at is null and private.crown_open(r.game) and g.source <> 'engine'
      and r.user_id is distinct from v_user
      and not (v_user is not null and exists (select 1 from private.crown_board(r.game, v_week) cb where cb.place = 1 and cb.user_id = v_user))
      and not exists (select 1 from public.reports rp where rp.game = r.game and rp.reporter = v_user and rp.status <> 'dismissed')
    order by plays desc, r.at desc, r.game
    limit v_crowns_max
  ) c;

  return jsonb_build_object('v', 1, 'day', to_char(v_day, 'YYYY-MM-DD'), 'game_of_day', v_day_json, 'trending', v_trending, 'crowns', v_crowns);
end;
$$;

comment on function public.home_shelves() is 'Home B (2026-12-10): the three shelves in one call: the game of the day (the same for everyone on one UTC day, kept in private.home_day_games; its shown best), Trending this week (plays of the last shelf_days; plays null where game_counts would show none) and Crowns up for grabs (games showing a best, by this week''s plays, never the caller''s own best or this week''s crown). Holders through private.record_holder. Never a held, unpublished, engine or caller-reported game. Numbers in private.rank_config (shelf_*).';

revoke all on function public.home_shelves() from public;
grant execute on function public.home_shelves() to anon, authenticated;

notify pgrst, 'reload schema';
