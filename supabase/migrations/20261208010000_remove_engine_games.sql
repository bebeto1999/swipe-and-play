-- The merge with the mMiner engine (docs/merge-mminer.md, "The owner's decisions (2026-12-08)", decision 4): the owner's
-- words, "Yes remove all old game from supabase". Every game of the old engine leaves the database: the 65 catalog games and
-- every game published from the old studio, all of them `source = 'engine'` (the only source with a definition), with their
-- rows in the tables keyed by game. Pop Parade, Meldrop and every other build game (`submitted`, `licensed`) stay.
--
-- APPLIED AT THE DEPLOY, WITH THE OWNER, NOT BEFORE: the live site still runs the old engine and reads these rows. Before
-- applying it, the owner reads the counts on the project it will run on (supabase/tests/remove_engine_games_counts.sql, read
-- only), keeps a data dump of those rows, and gives the go again.
--
-- What goes, for those games only:
--   public.games, public.comments (and their replies' and reports' rows, by cascade), public.game_records,
--   public.likes, public.saves, public.play_history, public.challenges, public.game_bests (players' bests),
--   public.events, public.event_hourly, public.game_scores, public.game_exit_hist (the feed's numbers).
-- What stays: the moderation trail (public.reports, private.moderation_log, private.comment_log, private.game_publishes,
-- private.game_submissions, private.record_claims), which names a game by its id without a reference. The global best
-- scores' tables and functions STAY (the owner's decision of 2026-12-08, docs/global-best-scores.md, which replaces that
-- part of decision 5): 20261208040000_best_scores.sql re-makes them with sensible checks. The old engine's dead tables
-- (bricks) go in the cleanup's own migration.
--
-- private.remove_engine_games() does the work and answers how many rows went from each table; it stays, granted to nobody,
-- so supabase/tests/remove_engine_games.sql can run it on the DEV project. Run again, it finds nothing and changes nothing.

create or replace function private.remove_engine_games()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids text[];
  v_out jsonb;
  v_n bigint;
begin
  select coalesce(array_agg(g.id order by g.id), '{}') into v_ids from public.games g where g.source = 'engine';
  v_out := jsonb_build_object('games', cardinality(v_ids));

  -- The two tables that reference public.games are emptied first (the cascade would too), so their counts are known.
  delete from public.comments c where c.game_id = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('comments', v_n);
  delete from public.game_records r where r.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('game_records', v_n);

  delete from public.likes x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('likes', v_n);
  delete from public.saves x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('saves', v_n);
  delete from public.play_history x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('play_history', v_n);
  delete from public.challenges x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('challenges', v_n);
  delete from public.game_bests x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('game_bests', v_n);

  delete from public.events x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('events', v_n);
  delete from public.event_hourly x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('event_hourly', v_n);
  delete from public.game_scores x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('game_scores', v_n);
  delete from public.game_exit_hist x where x.game = any(v_ids);
  get diagnostics v_n = row_count;
  v_out := v_out || jsonb_build_object('game_exit_hist', v_n);

  delete from public.games g where g.id = any(v_ids);
  return v_out;
end;
$$;

revoke all on function private.remove_engine_games() from public, anon, authenticated;
comment on function private.remove_engine_games() is 'The merge (2026-12-08): removes every source = ''engine'' game and its rows in the tables keyed by game; answers the rows removed per table. Keeps the moderation trail.';

do $$
begin
  raise notice 'remove_engine_games: %', private.remove_engine_games();
end;
$$;
