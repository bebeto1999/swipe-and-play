-- Removing ONE published studio game by hand (the owner's word only). Written 2026-12-14 for the duplicate "Sprout
-- Patch": the owner published the same game twice before "Publish again" became an update, and said "remove the
-- duplicate, keep the latest one". Kept: u-fdef92148d80 (2026-12-12 18:19 UTC). Removed: u-b7ed1820c260 (17:59 UTC).
-- Run in the SQL editor of project snlqgkthdmxovzfccoko, one statement at a time. NOT RUN YET.
--
-- What goes with the games row (on delete cascade): its comments, best scores, weekly bests, crown alerts, milestones,
-- moments and its place on the shelves; a story that tagged it stays, without the game. Likes, saves and play history
-- name the game as text and are removed below. Its review row goes too, so Create does not list a game that is gone.
-- The build's files stay in the bucket under games/u-b7ed1820c260/ until they are deleted there (not done by SQL).

-- 1. Look: both copies, and what hangs on each.
select g.id, g.title, g.creator_handle, g.status, g.created_at,
  (select count(*) from public.likes l where l.game = g.id) as likes,
  (select count(*) from public.comments c where c.game_id = g.id) as comments,
  (select count(*) from public.game_records r where r.game = g.id) as bests,
  (select count(*) from public.moments m where m.game = g.id) as moments,
  (select count(*) from public.teasers t where t.game = g.id) as stories
from public.games g
where g.id in ('u-fdef92148d80', 'u-b7ed1820c260')
order by g.created_at;

-- 2. Remove the older copy (one transaction; the last line answers what went).
with gone_likes as (delete from public.likes where game = 'u-b7ed1820c260' returning 1),
  gone_saves as (delete from public.saves where game = 'u-b7ed1820c260' returning 1),
  gone_history as (delete from public.play_history where game = 'u-b7ed1820c260' returning 1),
  gone_review as (delete from public.reviews where game = 'u-b7ed1820c260' returning 1),
  gone_game as (delete from public.games where id = 'u-b7ed1820c260' and source = 'submitted' returning 1)
select (select count(*) from gone_game) as games, (select count(*) from gone_review) as reviews,
  (select count(*) from gone_likes) as likes, (select count(*) from gone_saves) as saves,
  (select count(*) from gone_history) as history;

-- 3. Look again: only the kept copy answers.
select g.id, g.title, g.status, g.created_at from public.games g where g.title = 'Sprout Patch' order by g.created_at;
