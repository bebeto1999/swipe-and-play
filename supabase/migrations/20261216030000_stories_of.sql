-- Stories everywhere (the owner, 2026-12-16: "the same thing as Instagram where clicking a profile will lead you to the
-- profile story no matter where it is (comment or the profile page)"). Home's row reads home_teasers(): the people the
-- caller follows, the Rising creators and a new player's suggestions. A face anywhere else (a comment, a creator's page,
-- the caller's own profile, a card's creator line, a post, a record holder) belongs to anybody, so the app asks for those
-- people by handle: public.stories_of(handles).
--
--   public.stories_of(p_handles text[]): {creators: [{person, followed, rising: false, suggested: false, teasers: [...]}]},
--   the same shape as home_teasers()'s creators (the app reads both with one parser). Only the handles asked for that
--   have a live story the caller may see, by EXACTLY home_teasers()'s rule: live, not removed, not swept, not past its
--   24 hours, private.teaser_visible (its author shown, a face only at 16 and over, its game still in the feed), and never
--   a story the caller reported (unless that report was dismissed). The caller's own stories too (mine: true), so a tap on
--   one's own face opens them. At most 50 handles a call (sorted; a handle that is not one is skipped), in handle order.
--   Callable by anyone, like home_teasers() (a story is shown to anyone; Home only chooses whose to list).
--
-- Adds one function; changes nothing else. NOT APPLIED: the test is supabase/tests/stories_of.sql.

create or replace function public.stories_of(p_handles text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id
  ),
  asked as (
    select a.handle
    from (select distinct lower(btrim(h)) as handle from unnest(coalesce(p_handles, '{}'::text[])) as h where h is not null) a
    where a.handle ~ '^[a-z0-9_]{3,20}$'
    order by a.handle
    limit 50
  ),
  live as (
    select t.id, t.user_id, t.live_at, p.handle
    from public.teasers t
    join public.profiles p on p.id = t.user_id
    join asked a on a.handle = p.handle
    where t.status = 'live' and t.removed_at is null and t.swept_at is null and t.ends_at > now()
      and private.teaser_visible(t.id)
      and not exists (
        select 1 from public.reports r
        where r.teaser = t.id and r.reporter = (select me.id from me) and r.status <> 'dismissed'
      )
  ),
  people as (
    select l.user_id, l.handle from live l group by l.user_id, l.handle
  )
  select jsonb_build_object('creators', coalesce((
    select jsonb_agg(jsonb_build_object(
        'person', private.home_person(pp.handle),
        'followed', exists (select 1 from public.follows f where f.user_id = (select me.id from me) and f.creator = pp.handle),
        'rising', false,
        'suggested', false,
        'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = pp.user_id))
      order by pp.handle)
    from people pp
    where private.home_person(pp.handle) is not null), '[]'::jsonb))
$$;

comment on function public.stories_of(text[]) is 'Stories everywhere (2026-12-16): the live stories of the people asked for by handle (at most 50, sorted), as home_teasers()''s creators ({person, followed, rising false, suggested false, teasers}), by home_teasers()''s rule (live, private.teaser_visible, never one the caller reported); the caller''s own too (mine true). For a face anywhere in the app: a ring, and a tap opens the stories.';

revoke all on function public.stories_of(text[]) from public;
grant execute on function public.stories_of(text[]) to anon, authenticated;

notify pgrst, 'reload schema';
