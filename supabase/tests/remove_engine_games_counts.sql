-- The merge (2026-12-08, the owner's decision 4): what 20261208010000_remove_engine_games.sql would remove, READ ONLY. The
-- owner runs it in the SQL editor of the project the migration will run on (prod too: it only reads), before giving the go
-- for the migration. One row: how many old engine games, and how many of their rows in each table keyed by game.

with e as (select g.id from public.games g where g.source = 'engine')
select
  (select count(*) from e) as games,
  (select count(*) from public.games g where g.source = 'engine' and g.submitted_by is not null) as games_from_players,
  (select count(*) from public.comments x where x.game_id in (select id from e)) as comments,
  (select count(*) from public.game_records x where x.game in (select id from e)) as game_records,
  (select count(*) from public.likes x where x.game in (select id from e)) as likes,
  (select count(*) from public.saves x where x.game in (select id from e)) as saves,
  (select count(*) from public.play_history x where x.game in (select id from e)) as play_history,
  (select count(*) from public.challenges x where x.game in (select id from e)) as challenges,
  (select count(*) from public.game_bests x where x.game in (select id from e)) as game_bests,
  (select count(*) from public.events x where x.game in (select id from e)) as events,
  (select count(*) from public.event_hourly x where x.game in (select id from e)) as event_hourly,
  (select count(*) from public.game_scores x where x.game in (select id from e)) as game_scores,
  (select count(*) from public.game_exit_hist x where x.game in (select id from e)) as game_exit_hist,
  (select count(*) from public.games g where g.source <> 'engine') as build_games_kept;
