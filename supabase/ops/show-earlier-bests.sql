-- The owner's word of 2026-12-10 ("Yes, show them"): the best scores that accounts set BEFORE any claim reached the server
-- are shown as each game's best player.
--
-- Why there were any: under the old 20-play gate, records_for left every game out, and the app claims only on a game that
-- records_for answered for. So no claim was ever sent (private.record_claims was empty on 2026-12-10), while public.game_bests
-- kept each player's best from their play-exit events. Today's gate (20261210010000_records_counts.sql) shows a best from the
-- first play, and this file turns the earlier ones into shown bests, ONCE, through the owner's own tool.
--
--   1. The LIST (read-only). For each game past today's gate that shows no best yet: the highest best of an ACCOUNT (never
--      a guest: a best is an account's; not deleted), the earliest on a tie. `jump` repeats claim_best's wild-jump rule
--      (step 5): the reference is the 10th-best OTHER player's best (guests count here, as in claim_best), or the best one's
--      when fewer; a best over 3 times it is a jump. A jump is NOT shown by step 2: decide it by hand.
--   2. The SHOW. Each listed best that is not a jump becomes a claim (verdict held, at = when the best was set, the note
--      below), then private.release_best(claim) shows it: game_records, and that week's board (weekly_bests) for the week the
--      best was set. No crown alert is sent. Answers one row per game: best, beaten or gone.
--
-- Not checked, unlike a live claim: a play-start within the run's window, and the 3-second minimum (game_bests keeps no
-- seconds; the shown best says 0 seconds). Run it once: a game that shows a best is left out of both steps.

-- 1. The list.
with cand as (
  select distinct on (b.game) b.game, b.user_id, b.best, b.at
  from public.game_bests b
  join public.profiles p on p.id = b.user_id and p.kind = 'account' and p.deleted_at is null
  where b.best > 0 and b.best <= 1000000000
    and private.record_gate(b.game)
    and not exists (select 1 from public.game_records r where r.game = b.game)
  order by b.game, b.best desc, b.at, b.user_id
), judged as (
  select c.*,
    coalesce(
      (select o.best from public.game_bests o where o.game = c.game and o.user_id <> c.user_id
        order by o.best desc offset (private.best_setting('jump_rank')::integer - 1) limit 1),
      (select max(o.best) from public.game_bests o where o.game = c.game and o.user_id <> c.user_id)) as reference
  from cand c
)
select j.game, g.title, h.handle, j.best, j.at, j.reference,
  (j.reference is not null and exists (select 1 from public.game_bests o where o.game = j.game and o.user_id <> j.user_id and o.best > 0)
    and (j.reference <= 0 or j.best > j.reference * private.best_setting('jump_factor'))) as jump
from judged j
join public.games g on g.id = j.game
left join private.record_holder(j.user_id) h on true
order by j.game;

-- 2. The show. Uncomment and run alone (both statements together), after looking at the list.
-- insert into private.record_claims (user_id, game, score, seconds, verdict, at, note)
-- select j.user_id, j.game, j.best, null, 'held', j.at, 'An earlier best (public.game_bests), shown on the owner''s word of 2026-12-10'
-- from (
--   select c.*,
--     coalesce(
--       (select o.best from public.game_bests o where o.game = c.game and o.user_id <> c.user_id
--         order by o.best desc offset (private.best_setting('jump_rank')::integer - 1) limit 1),
--       (select max(o.best) from public.game_bests o where o.game = c.game and o.user_id <> c.user_id)) as reference
--   from (
--     select distinct on (b.game) b.game, b.user_id, b.best, b.at
--     from public.game_bests b
--     join public.profiles p on p.id = b.user_id and p.kind = 'account' and p.deleted_at is null
--     where b.best > 0 and b.best <= 1000000000
--       and private.record_gate(b.game)
--       and not exists (select 1 from public.game_records r where r.game = b.game)
--     order by b.game, b.best desc, b.at, b.user_id
--   ) c
-- ) j
-- where not (j.reference is not null and exists (select 1 from public.game_bests o where o.game = j.game and o.user_id <> j.user_id and o.best > 0)
--   and (j.reference <= 0 or j.best > j.reference * private.best_setting('jump_factor')));
--
-- select c.game, c.score, private.release_best(c.id) as answer
-- from private.record_claims c
-- where c.verdict = 'held' and c.note = 'An earlier best (public.game_bests), shown on the owner''s word of 2026-12-10'
-- order by c.game;

-- 3. Done on 2026-12-10. Step 2 showed 19 bests. The owner then said "Show them too" for the two wild jumps that step 1
--    marked (Meldrop, @fatima 1,535 against 15; Traffic Rush, @bebeto 1,369 against 20). They were shown the same way, with
--    the note 'An earlier best (public.game_bests), a wild jump shown on the owner''s word of 2026-12-10' and
--    `b.game in ('meldrop', 'trafficrush')` in place of the jump test. Both answered best.
