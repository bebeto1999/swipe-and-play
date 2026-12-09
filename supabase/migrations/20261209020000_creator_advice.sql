-- 2026-12-09, the owner's polish plan, point 4: "creator numbers with plain advice". Polished games without forcing
-- creators: under Create, each creator sees, for each of their own games, how players react, beside what is typical on
-- Swipe & Play, with one to three lines of plain advice chosen on the device from these numbers (apps/web/src/create/
-- reactions.ts). Nothing is computed per player here and nothing new is stored.
--
-- public.my_games_reactions(): signed-in callers only (42501 without a session); one jsonb:
--   {"days":        the score window (private.rank_setting('score_window_days'), 90): the counts are over it,
--    "min_players": 30, the advice's minimum: a rate is null while the count it is a share of is under it,
--    "at":          when the scores were last rewritten (every 5 minutes by private.score_games),
--    "typical":     {"from": "games", "games": n, "start_rate", "hold_rate", "quick_exit_rate", "replay_rate"}: the median of
--                   each rate over the PUBLISHED games with at least min_players impressions and min_players plays (the
--                   caller's own included), once at least 5 games qualify (a median over fewer would be one game's number);
--                   else {"from": "defaults", "games": n, ...} with the ranking's priors from private.rank_config
--                   (prior_play_rate, prior_hold_rate, prior_quick_exit_rate, prior_replay_rate),
--    "games":       the caller's own games (games.submitted_by = the caller, any status; the newest 100, newest first):
--                   {"game", "title", "status", "published_at", "seen" (impressions), "started" (plays minus replays: runs
--                   started from the card), "plays" (every run), "held" (runs past 20 s), "quick_exits" (runs left within 5 s),
--                   "replays" (Play again), "start_rate" (started over seen), "hold_rate", "quick_exit_rate", "replay_rate"
--                   (each over plays), every rate at most 1, rounded to 3 places, null under min_players of its base}}.
-- The counts are public.game_scores' raw counts over the score window (the same numbers the feed's ranking reads), so a
-- game the scoring job has not met yet (published in the last 5 minutes) reads zeros. Never another creator's game: the
-- typical numbers are medians over many games, never one game's row.
--
-- Checked by supabase/tests/creator_advice.sql (one DO block ending in PASS or FAIL, rolled back). NOT APPLIED: it goes up
-- with the owner's go. Until then the app's call fails as "not found" and the Create tab leaves the section out.
-- Idempotent (create or replace, grants).

create or replace function public.my_games_reactions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  -- The advice's minimum: a rate (and the advice made from it) needs this many players behind it.
  v_min constant integer := 30;
  -- A typical number is a median over at least this many published games with enough players.
  v_min_games constant integer := 5;
  v_days integer;
  v_count integer;
  v_start double precision;
  v_hold double precision;
  v_quick double precision;
  v_replay double precision;
  v_typical jsonb;
  v_games jsonb;
  v_at timestamptz;
begin
  if v_user is null then
    raise exception 'my_games_reactions needs a signed-in user' using errcode = '42501';
  end if;
  v_days := private.rank_setting('score_window_days')::integer;

  -- What is typical: each rate's median over the published games with enough players.
  select count(*)::integer,
    percentile_cont(0.5) within group (order by r.start_rate),
    percentile_cont(0.5) within group (order by r.hold_rate),
    percentile_cont(0.5) within group (order by r.quick_exit_rate),
    percentile_cont(0.5) within group (order by r.replay_rate)
  into v_count, v_start, v_hold, v_quick, v_replay
  from (
    select
      least(greatest(s.plays - s.replays, 0)::double precision / s.impressions, 1) as start_rate,
      least(s.holds::double precision / s.plays, 1) as hold_rate,
      least(s.quick_exits::double precision / s.plays, 1) as quick_exit_rate,
      least(s.replays::double precision / s.plays, 1) as replay_rate
    from public.game_scores s
    join public.games g on g.id = s.game
    where g.status = 'published'
      and s.impressions >= v_min
      and s.plays >= v_min
  ) r;

  if v_count >= v_min_games then
    v_typical := jsonb_build_object(
      'from', 'games', 'games', v_count,
      'start_rate', round(v_start::numeric, 3), 'hold_rate', round(v_hold::numeric, 3),
      'quick_exit_rate', round(v_quick::numeric, 3), 'replay_rate', round(v_replay::numeric, 3));
  else
    v_typical := jsonb_build_object(
      'from', 'defaults', 'games', v_count,
      'start_rate', round(private.rank_setting('prior_play_rate')::numeric, 3),
      'hold_rate', round(private.rank_setting('prior_hold_rate')::numeric, 3),
      'quick_exit_rate', round(private.rank_setting('prior_quick_exit_rate')::numeric, 3),
      'replay_rate', round(private.rank_setting('prior_replay_rate')::numeric, 3));
  end if;

  -- The caller's own games, newest first.
  select coalesce(jsonb_agg(jsonb_build_object(
      'game', m.id, 'title', m.title, 'status', m.status, 'published_at', m.published_at,
      'seen', m.seen, 'started', m.started, 'plays', m.plays, 'held', m.held, 'quick_exits', m.quick_exits, 'replays', m.replays,
      'start_rate', case when m.seen >= v_min then round(least(m.started::numeric / m.seen, 1), 3) end,
      'hold_rate', case when m.plays >= v_min then round(least(m.held::numeric / m.plays, 1), 3) end,
      'quick_exit_rate', case when m.plays >= v_min then round(least(m.quick_exits::numeric / m.plays, 1), 3) end,
      'replay_rate', case when m.plays >= v_min then round(least(m.replays::numeric / m.plays, 1), 3) end
    ) order by m.newest desc, m.id), '[]'::jsonb)
  into v_games
  from (
    select g.id, g.title, g.status, g.published_at, coalesce(g.published_at, g.created_at) as newest,
      coalesce(s.impressions, 0) as seen,
      greatest(coalesce(s.plays, 0) - coalesce(s.replays, 0), 0) as started,
      coalesce(s.plays, 0) as plays,
      coalesce(s.holds, 0) as held,
      coalesce(s.quick_exits, 0) as quick_exits,
      coalesce(s.replays, 0) as replays
    from public.games g
    left join public.game_scores s on s.game = g.id
    where g.submitted_by = v_user
    order by coalesce(g.published_at, g.created_at) desc, g.id
    limit 100
  ) m;

  select max(s.updated_at) into v_at from public.game_scores s;

  return jsonb_build_object('days', v_days, 'min_players', v_min, 'at', v_at, 'typical', v_typical, 'games', v_games);
end;
$$;

comment on function public.my_games_reactions() is 'The owner''s polish plan, point 4 (2026-12-09): for the signed-in caller''s own games, how players react over the score window (seen, started, held past 20 s, left within 5 s, played again, from game_scores; rates null under 30 of their base), and each rate''s median over the published games with enough players (from 5 such games; the ranking''s priors before). The device picks the advice.';

revoke all on function public.my_games_reactions() from public, anon;
grant execute on function public.my_games_reactions() to authenticated;

notify pgrst, 'reload schema';
