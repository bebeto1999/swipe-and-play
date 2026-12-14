-- House teasers (20261210130000_house_teasers.sql): let an account post teasers about the house games (the 81 games of
-- "Swipe And Play"), as well as about its own. The teaser shows under that account's own handle. Run in the SQL editor of
-- project snlqgkthdmxovzfccoko, only with the owner's word. Applied 2026-12-10 for @bebeto, then, on the owner's
-- "Only @fatima" the same evening, for @fatima (the owner's account) with @bebeto taken off.
--
-- STORIES (20261211010000_stories.sql, once it is applied): this list no longer decides who may post or about which game
-- (every account with a handle may post, about any published game or about none). It is still read in two places: the
-- games shortlist of `my_teaser_status()` (an account on the list gets the house games in it, to pick from), and the
-- suggested stories of `home_teasers()` (an account on the list counts as a creator with games). Nothing else.
--
-- To allow someone else, change the handle. To take the right away:
--   delete from private.house_teaser_posters a using public.profiles p where p.id = a.user_id and p.handle = 'fatima';

insert into private.house_teaser_posters (user_id, note)
select p.id, 'the owner''s account (2026-12-10)'
from public.profiles p
where p.handle = 'fatima' and p.kind = 'account' and p.deleted_at is null
on conflict (user_id) do nothing;

select p.handle, p.age_band, p.creator_status, a.note, a.added_at,
  private.teaser_can_post(p.id) as can_post,
  (select count(*) from public.games g where private.teaser_may_tease(p.id, g.submitted_by, g.creator_handle)
     and g.status = 'published' and not g.creator_hidden) as games_it_may_tease
from private.house_teaser_posters a
join public.profiles p on p.id = a.user_id;
