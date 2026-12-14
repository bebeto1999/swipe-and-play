-- The house account (20261211020000_house_account.sql): the owner's own account takes the house's handle 'swipeandplay'
-- (reserved for everyone else), so it speaks as "Swipe And Play": its stories show as the house's, the people who follow
-- Swipe And Play see them, its comments and best scores carry the name, and the first-party games sit on its page. It is
-- never Rising and never the Player of the week. Run in the SQL editor of project snlqgkthdmxovzfccoko, only with the
-- owner's word, AFTER the migration. RUN on 2026-12-14 on the owner's "go live"
-- (answer: was 'swipy', follows moved 0, dropped 1). Written 2026-12-11.
--
-- The account is named by its handle of today: 'swipy' (the owner's account, "Swipe and play", which was @fatima until
-- 2026-12-11). Look first (the first statement only reads), and stop if it is not the owner's account.
--
-- To undo: the account changes its handle in the app (Profile, Edit, Change handle), or by hand:
--   update public.profiles set handle = 'swipy' where handle = 'swipeandplay';
-- Its followers stay on 'swipeandplay' then (they follow the house); nothing else needs undoing.

-- 1. Look: the account that will take the handle, and whether anybody holds it already.
select p.handle, p.kind, p.age_band, p.creator_status, p.deleted_at is not null as deleted, p.display_name,
  (select count(*) from public.follows f where f.creator = p.handle) as followers,
  (select count(*) from public.follows f where f.creator = 'swipeandplay') as house_followers,
  exists (select 1 from public.profiles o where o.handle = 'swipeandplay') as handle_taken
from public.profiles p
where p.handle = 'swipy';

-- 2. Give (one row answers: the handle, what it was, the follows moved and dropped).
select private.give_house_handle((select p.id from public.profiles p where p.handle = 'swipy' and p.kind = 'account' and p.deleted_at is null));

-- 3. Look again: one row for the handle in the public view (the house's), the account behind it, and its lists.
select c.handle, c.name, c.house, c.photo is not null as has_photo,
  (select p.display_name from public.profiles p where p.handle = c.handle) as account_name,
  (select count(*) from public.follows f where f.creator = c.handle) as followers,
  exists (select 1 from private.house_teaser_posters a join public.profiles p on p.id = a.user_id where p.handle = c.handle) as on_posters_list,
  exists (select 1 from jsonb_array_elements(public.rising_creators()) as e(v) where e.v ->> 'handle' = c.handle) as rising,
  coalesce(public.player_of_week() ->> 'handle', '') = c.handle as player_of_week
from public.creators c
where c.handle = 'swipeandplay';
