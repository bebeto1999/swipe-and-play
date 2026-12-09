-- The feed's game records for Thompson sampling (20261209010000_game_stats.sql: public.game_stats()). Run in the SQL editor
-- after the migration, or paste the migration and this file as ONE query first: the closing error rolls both back, a dry run.
--
-- One DO block, as the editor's admin: it writes three games into public.game_scores (one shown with holds, one never shown,
-- one with more holds than impressions, as replays can make), then calls game_stats() as a caller without a session (anon)
-- and as a guest (an anonymous session, "authenticated"), checking: both may call it; the answer is {"at", "games"}; a shown
-- game reads [shown, held] rounded to two decimals; a game never shown is left out; held never exceeds shown; neither role
-- reads public.game_scores itself; the function is security definer with an empty search_path. The block ALWAYS ends with
-- an error on purpose, so nothing it wrote is kept: the message starts with "PASS" when every check held, or "FAIL" with the
-- first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_anon jsonb;
  v_guest jsonb;
  v_def record;
  passed text[] := '{}';
begin
  insert into public.game_scores (game, impressions, holds, weighted_impressions, weighted_holds, play_rate, hold_rate, replay_rate, quality, updated_at)
  values
    ('sqlstats-shown', 12, 5, 10.4567, 4.1234, 0.35, 0.4, 0.1, 0.2, now()),
    ('sqlstats-never', 0, 0, 0, 0, 0.35, 0.4, 0.1, 0.2, now()),
    ('sqlstats-replayed', 3, 7, 2.5, 6.25, 0.35, 0.4, 0.1, 0.2, now())
  on conflict (game) do update set impressions = excluded.impressions, holds = excluded.holds,
    weighted_impressions = excluded.weighted_impressions, weighted_holds = excluded.weighted_holds, updated_at = excluded.updated_at;

  -- 1. A caller without a session.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  v_anon := public.game_stats();
  begin
    perform 1 from public.game_scores limit 1;
    raise exception 'FAIL 1: anon reads public.game_scores';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);

  -- 2. A guest's anonymous session.
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);
  v_guest := public.game_stats();
  begin
    perform 1 from public.game_scores limit 1;
    raise exception 'FAIL 2: a guest reads public.game_scores';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  passed := passed || 'anon and a guest call game_stats() and neither reads game_scores'::text;

  if v_anon is distinct from v_guest then
    raise exception 'FAIL 3: the answer differs by caller: % vs %', v_anon, v_guest;
  end if;
  if not (v_anon ? 'at' and jsonb_typeof(v_anon -> 'games') = 'object') then
    raise exception 'FAIL 3: not {at, games}: %', v_anon;
  end if;
  passed := passed || 'the same {at, games} for every caller'::text;

  if (v_anon -> 'games' -> 'sqlstats-shown') is distinct from '[10.46, 4.12]'::jsonb then
    raise exception 'FAIL 4: the shown game reads %', v_anon -> 'games' -> 'sqlstats-shown';
  end if;
  passed := passed || 'a shown game reads [shown, held] to two decimals'::text;

  if v_anon -> 'games' ? 'sqlstats-never' then
    raise exception 'FAIL 5: a game never shown is listed';
  end if;
  passed := passed || 'a game never shown is left out'::text;

  if (v_anon -> 'games' -> 'sqlstats-replayed') is distinct from '[2.5, 2.5]'::jsonb then
    raise exception 'FAIL 6: held over shown reads %', v_anon -> 'games' -> 'sqlstats-replayed';
  end if;
  passed := passed || 'held never exceeds shown'::text;

  select p.prosecdef, p.proconfig into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'game_stats';
  if not coalesce(v_def.prosecdef, false) or not coalesce(v_def.proconfig @> array['search_path=""'], false) then
    raise exception 'FAIL 7: game_stats is not security definer with an empty search_path (%, %)', v_def.prosecdef, v_def.proconfig;
  end if;
  passed := passed || 'security definer, empty search_path'::text;

  raise exception 'PASS: all % game-stats checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
