-- v2.0 step 30 (kq0kpj0): the creator page, Activity and Settings for v2.0. Two reads, no new table, written by the build
-- and NOT applied there (no database write in step 30). Apply AFTER 20261127030000_records.sql (it reads record_gate and
-- record_handle), with the dry run supabase/tests/creator_activity.sql pasted after it as one query first (PASS, nothing kept).
--
--   1. public.creator_page(handle) re-made: a third figure, 'remixes', beside plays and followers: the published games that
--      remix one of the creator's games anywhere in their chain of credit (step 22's chain), under the SAME gates as plays
--      (the creator's plays past counts_min, never a teen creator). Everything else exactly as 20261119040000_creators.sql
--      wrote it (the fields, the games, plays, followers, following).
--   2. public.my_creator_activity(limit): for the signed-in caller, what happened to THEIR published games, newest first:
--      a published remix of one of them ("@sam remixed Frog Hop": the remixer as the remix's own card names them, the
--      handle, else the name; never the caller's own remix), and a record taken on one of them by someone else ("@sam took
--      the record on Frog Hop": the holder as records_for names them, a handle only with a public creator page, else none,
--      "a player"). A game by a creator under 16 keeps no record (record_gate), so a teen's rows never name a holder; a
--      remix row names only what the remix's card shows. At most 100 rows; 42501 without a session.
--
-- The client copes without this file (an older server): no third figure, no server rows. Idempotent.

-- ---------------------------------------------------------------------------------------------
-- 1. The creator page with its remix count.
-- ---------------------------------------------------------------------------------------------
create or replace function public.creator_page(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_min integer := private.counts_min();
  v_name text;
  v_avatar text;
  v_house boolean := false;
  v_counts boolean := true;
  v_games jsonb;
  v_plays bigint;
  v_followers bigint;
  v_remixes bigint := 0;
begin
  if p_handle is null or p_handle !~ '^[a-z0-9_]{3,20}$' then
    return null;
  end if;
  select h.name, h.avatar into v_name, v_avatar from private.house_creators h where h.handle = p_handle;
  if found then
    v_house := true;
  else
    select p.handle, p.avatar, coalesce(p.age_band, 'teen') = 'adult' into v_name, v_avatar, v_counts
    from public.profiles p
    where p.handle = p_handle and p.deleted_at is null and p.creator_status = 'visible';
    if not found then
      return null;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'source', g.source, 'template', g.template) order by g.created_at desc, g.id), '[]'::jsonb)
  into v_games
  from public.games g
  where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden;
  if not v_house and jsonb_array_length(v_games) = 0 then
    return null;
  end if;
  if v_counts then
    select coalesce(sum(h.plays), 0) into v_plays
    from public.event_hourly h
    join public.games g on g.id = h.game
    where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden;
    select count(*) into v_followers
    from public.follows f
    join public.profiles fp on fp.id = f.user_id and fp.kind = 'account' and fp.deleted_at is null
    where f.creator = p_handle;
    -- v2.0 step 30: the published games that remix one of this creator's anywhere in their chain of credit (never the
    -- creator's own remixes of their own games).
    select count(*) into v_remixes
    from public.games r
    where r.status = 'published' and r.source = 'engine' and not r.creator_hidden
      and r.creator_handle is distinct from p_handle
      and jsonb_typeof(r.definition -> 'remix') = 'object'
      and exists (
        select 1 from public.games g
        where g.creator_handle = p_handle and g.status = 'published' and not g.creator_hidden
          and r.definition #> '{remix,chain}' @> jsonb_build_array(jsonb_build_object('id', g.id))
      );
  end if;
  return jsonb_build_object(
    'handle', p_handle,
    'name', v_name,
    'avatar', v_avatar,
    'house', v_house,
    'games', v_games,
    'plays', case when v_counts and v_plays >= v_min then v_plays end,
    'followers', case when v_counts and v_followers >= v_min then v_followers end,
    'remixes', case when v_counts and v_plays >= v_min then v_remixes end,
    'following', v_user is not null and exists (select 1 from public.follows f where f.user_id = v_user and f.creator = p_handle)
  );
end;
$$;

comment on function public.creator_page(text) is 'v1.1 step 3: a creator''s public page (fields, published games, plays and followers from counts_min, never for a teen), and whether the caller follows. v2.0 step 30: remixes (the published games that remix one of theirs anywhere in the chain), shown under the plays gate. Null when there is none to show.';

revoke all on function public.creator_page(text) from public;
grant execute on function public.creator_page(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. What happened to the caller's games: remixes of them and records taken on them.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_creator_activity(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows jsonb;
begin
  if v_user is null then
    raise exception 'my_creator_activity needs a signed-in user' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(s.row order by s.at desc), '[]'::jsonb) into v_rows
  from (
    (
      select jsonb_build_object(
          'kind', 'remix', 'game', g.id, 'title', g.title, 'remix', r.id, 'remix_title', r.title,
          'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.updated_at)) as row,
        coalesce(r.published_at, r.updated_at) as at
      from public.games g
      join public.games r on r.definition #>> '{remix,of}' = g.id
      where g.submitted_by = v_user and g.status = 'published'
        and r.status = 'published' and r.source = 'engine' and not r.creator_hidden
        and r.submitted_by is distinct from v_user
    )
    union all
    (
      select jsonb_build_object(
          'kind', 'record', 'game', g.id, 'title', g.title,
          'by_handle', private.record_handle(gr.user_id), 'score', gr.score, 'at', gr.at) as row,
        gr.at as at
      from public.game_records gr
      join public.games g on g.id = gr.game
      where g.submitted_by = v_user and gr.user_id <> v_user and private.record_gate(g.id)
    )
    order by at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s;
  return v_rows;
end;
$$;

comment on function public.my_creator_activity(integer) is 'v2.0 step 30: for the signed-in caller''s published games, newest first: each published remix of one of them (the remixer as the remix''s card names them) and each record taken on one of them by someone else (the holder named only with a public creator page; a teen''s game keeps no record). At most 100.';

revoke all on function public.my_creator_activity(integer) from public, anon;
grant execute on function public.my_creator_activity(integer) to authenticated;

notify pgrst, 'reload schema';
