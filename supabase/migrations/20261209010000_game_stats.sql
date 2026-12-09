-- 2026-12-09, the feed's Stage 1 (the owner: "do what you recommend"): the device deals the feed by Thompson sampling
-- (apps/web/src/feed/stats.ts), so it needs each game's record: how often the game was shown and how often a player held
-- it past 20 seconds. Both already live in public.game_scores, rewritten every 5 minutes by private.score_games() from
-- event_hourly, time-decayed with a 14-day half-life (`weighted_impressions`, `weighted_holds`). That table stays closed to
-- clients; this function hands out those two numbers per game and nothing else: no player, no event, no other column.
--
-- One jsonb for the whole catalog (a hundred games are a few kilobytes): {"at": <the scores' time>, "games": {"<id>":
-- [shown, held], ...}}, the numbers rounded to two decimals, only games shown at least once (a game without a record is
-- the device's prior). Not personal, so the same for every caller: a guest's anonymous session, an account, or a
-- caller without a session (anon), which the feed is before its anonymous session is ready.
--
-- Checked by supabase/tests/game_stats.sql. Idempotent (create or replace, grants).

create or replace function public.game_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'at', coalesce(max(s.updated_at), now()),
    'games', coalesce(
      jsonb_object_agg(
        s.game,
        jsonb_build_array(round(s.weighted_impressions::numeric, 2), round(least(s.weighted_holds, s.weighted_impressions)::numeric, 2))
      ) filter (where s.weighted_impressions > 0),
      '{}'::jsonb
    )
  )
  from public.game_scores s;
$$;

comment on function public.game_stats() is 'The feed''s Thompson sampling (2026-12-09): per game [shown, held past 20 s], time-decayed, from game_scores. Nothing personal.';

revoke all on function public.game_stats() from public;
grant execute on function public.game_stats() to anon, authenticated;
