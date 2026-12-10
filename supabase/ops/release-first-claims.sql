-- The owner's feedback of 2026-12-09, part 1: the claims already HELD that the new first-claim rule would have shown.
--
-- Before 20261210010000_records_counts.sql, the first claim on a game with no other player's best above 0 to compare was
-- HELD for the owner (never shown). The migration shows such a claim at once from now on, but it does NOT release the ones
-- already held: that is this file, run by the owner in the SQL editor, by hand, AFTER the migration is applied.
--
--   1. The LIST (read-only): run it first and look. Each row is a held claim on a game that shows no best now, past the new
--      gate (published, not held, its creator 16 or over or the house), where no OTHER player has a best above 0 today. Both
--      are read now, not as they stood when the claim came in, so a game that has since gained other players' bests is left
--      out (its claims stay held: decide those one by one with private.best_review()). `first` marks the earliest such claim
--      of its game: the one the new rule would have shown (a later claim is then compared with it, 3 times at most).
--   2. The RELEASE (commented out): the first claim of each listed game, through the owner's own tool,
--      private.release_best(claim) (it answers best, or beaten when a higher best is shown by then, or gone when the game or
--      the player is gone). Take the leading "-- " off its lines and run it alone. Then run the list again: every game listed
--      before shows its best now, and its other held claims (if any) wait in private.best_review() as before.
--
-- Claims REFUSED with "gate" under the old 20-play gate were never kept as candidates: those players set the best by playing
-- again. Nothing here changes a table until step 2 is run.

-- 1. The list.
select
  c.id as claim,
  c.game,
  g.title,
  c.user_id as player,
  p.handle,
  c.score,
  c.seconds,
  c.at,
  row_number() over (partition by c.game order by c.at, c.id) = 1 as first
from private.record_claims c
join public.games g on g.id = c.game
left join public.profiles p on p.id = c.user_id
where c.verdict = 'held'
  and not exists (select 1 from public.game_records r where r.game = c.game)
  and private.record_gate(c.game)
  and not exists (select 1 from public.game_bests b where b.game = c.game and b.user_id <> c.user_id and b.best > 0)
order by c.game, c.at, c.id;

-- 2. The release (the first claim of each listed game). Uncomment and run alone, after looking at the list.
-- select q.claim, q.game, q.score, private.release_best(q.claim) as answer
-- from (
--   select distinct on (c.game) c.id as claim, c.game, c.score
--   from private.record_claims c
--   where c.verdict = 'held'
--     and not exists (select 1 from public.game_records r where r.game = c.game)
--     and private.record_gate(c.game)
--     and not exists (select 1 from public.game_bests b where b.game = c.game and b.user_id <> c.user_id and b.best > 0)
--   order by c.game, c.at, c.id
-- ) q
-- order by q.game;
