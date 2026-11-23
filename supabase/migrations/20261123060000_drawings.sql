-- v1.2 step 6 (crdraw0): Draw it yourself. A creator of 13 to 15 (band teen) may put their own DRAWING in a
-- game: a small pixel picture made in the editor's tool, every pixel a library palette colour or transparent.
-- It travels like an own picture (step 36 and 37): screened by the photo check function, stored in the media
-- bucket at photos/<user>/<sha256>.png, named by that key. See docs/safety.md "Drawings" and docs/supabase.md
-- "Drawings".
--
-- SQL cannot read a picture's pixels: the photo check function decides whether the bytes ARE a drawing
-- (@sap/shared drawingProblem: the tool's PNG, at most 64 by 64, every pixel a palette colour or transparent)
-- and says so to record_photo_check (the service secret, the caller's token). The publish function checks the
-- stored bytes again (validateCreatorGame's drawings) before open_publish runs.
--
--   1. public.photo_checks.drawing: the screening was of a drawing (a PNG); false for every row before.
--   2. public.record_photo_check: one more argument, p_drawing (default false, so a call without it is the
--      step 37 call): a teen may record a screening of a drawing (a PNG); anything else still needs 16 and
--      over. Re-made (dropped with its old signature, then made with the new one and the same grants).
--   3. private.publish_issue: a checked picture of a caller under 16 must have an approved screening AS A
--      DRAWING; a photo still needs 16 and over today (the step 1 rule, unchanged for real photos).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. Which screenings were of a drawing.
-- ---------------------------------------------------------------------------------------------
alter table public.photo_checks add column if not exists drawing boolean not null default false;
alter table public.photo_checks drop constraint if exists photo_checks_drawing_png;
alter table public.photo_checks add constraint photo_checks_drawing_png check (not drawing or key like '%.png');

comment on column public.photo_checks.drawing is 'v1.2 step 6: the photo check function read the picture as a DRAWING (the pixel tool''s PNG, at most 64x64, every pixel a library palette colour or transparent). A teen may record and publish only these.';

-- ---------------------------------------------------------------------------------------------
-- 2. The recorder: a teen's drawing too.
-- ---------------------------------------------------------------------------------------------
drop function if exists public.record_photo_check(text, text, text, text, text[], text);

-- Called by the photo check function with the CALLER'S token (auth.uid() is the player) and the secret.
-- 'pending' opens a screening (an earlier final verdict on the same picture stands instead; the daily
-- limit is enforced here, before the model runs); 'approved', 'refused' or 'error' closes the newest open
-- screening of that picture. The player's profile must say adult and not deleted, or (v1.2 step 6) teen for
-- a drawing (p_drawing, a PNG).
create or replace function public.record_photo_check(p_secret text, p_sha256 text, p_type text, p_verdict text, p_categories text[] default '{}', p_model text default null, p_drawing boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := private.moderation_setting('photo_checks_per_day')::integer;
  v_ext text;
  v_key text;
  v_band text;
  v_deleted timestamptz;
  v_drawing boolean;
  v_id bigint;
  v_verdict text;
  v_count integer;
begin
  if v_user is null then
    raise exception 'record_photo_check needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'record_photo_check: only the photo check service records a screening' using errcode = '42501';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'record_photo_check: sha256 is 64 lower-case hex digits' using errcode = '22023';
  end if;
  v_ext := case p_type when 'image/webp' then 'webp' when 'image/png' then 'png' end;
  if v_ext is null then
    raise exception 'record_photo_check: a picture is image/webp or image/png' using errcode = '22023';
  end if;
  if p_verdict is null or p_verdict not in ('pending', 'approved', 'refused', 'error') then
    raise exception 'record_photo_check: unknown verdict %', p_verdict using errcode = '22023';
  end if;
  if p_categories is null or not (p_categories <@ array['sexual', 'violence', 'hate', 'child', 'people', 'uncertain']::text[]) then
    raise exception 'record_photo_check: unknown category in %', p_categories using errcode = '22023';
  end if;
  if p_verdict = 'approved' and cardinality(p_categories) > 0 then
    raise exception 'record_photo_check: an approved picture has nothing flagged' using errcode = '22023';
  end if;
  -- v1.2 step 6: a drawing is a PNG; the function read its pixels (SQL cannot).
  v_drawing := coalesce(p_drawing, false) and v_ext = 'png';
  select p.age_band, p.deleted_at into v_band, v_deleted from public.profiles p where p.id = v_user;
  if v_deleted is not null or not (v_band is not distinct from 'adult' or (v_band is not distinct from 'teen' and v_drawing)) then
    raise exception 'record_photo_check: own pictures are for players of 16 and over (drawings for 13 and over)' using errcode = '42501';
  end if;
  v_key := 'photos/' || v_user::text || '/' || p_sha256 || '.' || v_ext;
  -- One screening at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.record_photo_check:' || v_user::text, 0));

  if p_verdict = 'pending' then
    select c.id, c.verdict into v_id, v_verdict
    from public.photo_checks c
    where c.user_id = v_user and c.key = v_key and c.verdict in ('approved', 'refused')
    order by c.checked_at desc, c.id desc
    limit 1;
    if v_id is not null then
      return jsonb_build_object('check', v_id, 'key', v_key, 'verdict', v_verdict, 'reused', true);
    end if;
    select count(*) into v_count from public.photo_checks c where c.user_id = v_user and c.checked_at > pg_catalog.now() - interval '1 day';
    if v_count >= v_limit then
      raise exception 'photo check limit: at most % pictures a day per player', v_limit
        using errcode = 'check_violation', constraint = 'photo_checks_daily_limit',
          hint = 'The picture stays on the creator''s device; it can be checked again tomorrow.';
    end if;
    insert into public.photo_checks (user_id, key, sha256, verdict, model, drawing)
    values (v_user, v_key, p_sha256, 'pending', p_model, v_drawing)
    returning id into v_id;
    return jsonb_build_object('check', v_id, 'key', v_key, 'verdict', 'pending', 'reused', false);
  end if;

  update public.photo_checks c
  set verdict = p_verdict, categories = p_categories, model = coalesce(p_model, c.model), checked_at = pg_catalog.now()
  where c.id = (
    select o.id from public.photo_checks o
    where o.user_id = v_user and o.key = v_key and o.verdict = 'pending'
    order by o.checked_at desc, o.id desc
    limit 1
  )
  returning c.id into v_id;
  if v_id is null then
    raise exception 'record_photo_check: no screening of this picture is open' using errcode = 'P0002';
  end if;
  return jsonb_build_object('check', v_id, 'key', v_key, 'verdict', p_verdict, 'reused', false);
end;
$$;

comment on function public.record_photo_check(text, text, text, text, text[], text, boolean) is 'Step 37: the photo check function records a screening (pending, then approved, refused or error) for the calling player; refused without the service''s secret; at most photo_checks_per_day a day. v1.2 step 6: p_drawing, the picture is a drawing (a teen may record those).';

revoke all on function public.record_photo_check(text, text, text, text, text[], text, boolean) from public, anon;
grant execute on function public.record_photo_check(text, text, text, text, text[], text, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. What stops a caller publishing a game for everyone (v1.2 step 1's, with the drawing rule).
--    picture: a picture that is not the caller's own with an approved screening, or the caller is under
--    16 and the picture is not an approved DRAWING (v1.2 step 6), or the caller has no band.
-- ---------------------------------------------------------------------------------------------
create or replace function private.publish_issue(p_user uuid, p_anonymous boolean, p_game jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_creator_status text;
  v_issue text;
  v_slot text;
  v_path text;
  v_id text;
  v_owner uuid;
  v_status text;
  v_exists boolean;
begin
  select p.kind, p.age_band, p.deleted_at, p.creator_status into v_kind, v_band, v_deleted, v_creator_status
  from public.profiles p where p.id = p_user;
  if not found or coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null then
    return 'account: publishing for everyone is for signed-in accounts';
  end if;
  v_issue := private.creator_game_issue(p_game);
  if v_issue is not null then
    return 'game: ' || v_issue;
  end if;
  -- A checked picture: the caller's own key and an approved screening of it; the caller 16 or over today, or
  -- (v1.2 step 6) 13 to 15 with the screening a DRAWING's.
  for v_slot, v_path in select a.key, a.value from jsonb_each_text(p_game -> 'assets') a loop
    if v_path like 'photos/%' then
      if split_part(v_path, '/', 2) <> p_user::text then
        return format('picture: assets.%s is a picture checked for another player', v_slot);
      end if;
      if v_band is distinct from 'adult' and not (
        v_band is not distinct from 'teen'
        and exists (select 1 from public.photo_checks c where c.user_id = p_user and c.key = v_path and c.verdict = 'approved' and c.drawing)
      ) then
        return format('picture: assets.%s: own pictures are for players of 16 and over (drawings for 13 and over)', v_slot);
      end if;
      if not exists (select 1 from public.photo_checks c where c.user_id = p_user and c.key = v_path and c.verdict = 'approved') then
        return format('picture: assets.%s has no approved check', v_slot);
      end if;
    end if;
  end loop;
  v_id := p_game ->> 'id';
  select g.submitted_by, g.status into v_owner, v_status from public.games g where g.id = v_id;
  v_exists := found;
  if v_exists and (v_owner is null or v_owner <> p_user) then
    return format('owner: the game %s belongs to another player', v_id);
  end if;
  if v_exists and v_status = 'hidden' then
    return format('removed: the game %s was taken down by the review', v_id);
  end if;
  -- Pulled by a report: it waits for the review (restore_game publishes it again); it cannot republish itself.
  if v_exists and v_status = 'review' and exists (select 1 from public.reports r where r.game = v_id and r.status = 'open') then
    return format('paused: the game %s waits for the review of a report', v_id);
  end if;
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.publish_issue(uuid, boolean, jsonb) is 'v1.2 step 1: what stops a player publishing a game for everyone (a message led by its category: account, game, picture, owner, removed, paused), or null. v1.2 step 6: under 16 a picture must be an approved drawing.';

revoke all on function private.publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
