-- Game previews, the server side (part 5b; the owner's decisions of 2026-12-09; the contract is docs/preview-editor.md and
-- @sap/shared packages/shared/src/preview.ts). A creator may make a short preview of their game in the Studio: up to 20 s,
-- their own play (the game band, at least 5 s and at least half), our music, and for 16 and over their face and voice. The
-- Studio sends it with Publish as a SECOND request keyed by the review (POST /api/reviews/<review id>/preview,
-- apps/api/src/previews.ts). This migration is the database's part:
--
--   1. public.games.preview_video, public.games.preview_poster: the made video and its poster, bucket keys
--      (creator/<game id>/preview.<8 hex>.mp4, creator/<game id>/poster.<8 hex>.webp), null without; players read them
--      (column grants, as the rest of a published game; apps/web/src/catalog/studioGames.ts).
--   2. private.preview_jobs: one row per preview sent (the review, the creator, where it stands, why it was not used, the
--      sizes, the time of consent to the face and voice, the edit list, the pieces and the one-upload seal key). RLS on, no
--      client grant: the functions below are the only way in or out.
--   3. public.open_preview(secret, review, upload), public.close_preview(secret, id, stored): the upload function's two
--      calls (the caller's token and the web functions' service secret, as open_review): the review must be the caller's
--      and still open, or published within the last 60 minutes (@sap/shared PREVIEW_LATE_MINUTES); the age band read HERE
--      (under 16 or unknown: no face, no voice, refused); consent for a face or a voice; at most 3 previews a day per
--      creator (PREVIEW_UPLOADS_PER_DAY; the 4th refused with 23514 previews_daily_limit) counted BEFORE anything is
--      stored; a newer preview of the same review replaces an older one that is not done.
--   4. public.my_preview(review): the review's owner reads where its preview stands (queued, making, waiting, ready,
--      refused with a reason, error with a reason), for the Studio.
--   5. public.claim_preview(secret), public.finish_preview(secret, id, verdict, reason, media): the review job's two calls
--      (the JOB's secret, private.review_job_secrets, as claim_review): a preview is claimed only once its review is
--      decided (published: made and screened; refused: its pieces cleared); ready writes the keys onto the published game
--      in the same transaction and answers the keys it replaced (the job deletes those files); the seal key is forgotten
--      whenever a job ends, so a raw piece that somehow stayed in the bucket can no longer be read.
--      A check that fails for a reason of the moment (no network, a timeout, 429, 5xx, Workers AI's daily free allowance
--      used up: the owner is on free plans) is NOT an end: finish_preview(..., 'retry') puts the job in 'waiting', its seal
--      and pieces kept, tried again 10 minutes after the 1st such failure, 1 hour after the 2nd, then at 00:05 UTC (when the
--      allowance starts again); a try that would fall later than 48 hours after the 1st failure is not made, and the job
--      ends as error, reason 'time' (@sap/shared PREVIEW_RETRY). A claim that went stale 3 times (the job stopped mid-way)
--      comes back marked `ending` 'check': the job only clears its pieces and finishes it as error. So the job, which alone
--      can delete pieces, sees every end.
--   6. Removing a game hides its preview: a trigger on public.games clears both keys when a game leaves 'published' (the
--      owner's private.remove_game, a report pulling it, a held creator's game the owner hides), and marks the job
--      hidden; private.restore_preview(game) is the owner's way back (restore_game does not bring a preview back).
--   7. Delete my data: delete_my_data (20261210050000_profiles_social.sql's, unchanged) deletes the caller's reviews and
--      games; the preview jobs go with their review (on delete cascade), the seal keys with them; the sealed pieces go with
--      DELETE /api/reviews (reviews/<user>/), the made videos and posters with DELETE /api/photos (creator/<game id>/),
--      both called by the app before delete_my_data. So delete_my_data is NOT re-made here.
--
-- Why sealed: the media bucket's public address (r2.dev today) serves ANY key the bucket holds, reviews/ included, so a key
-- nobody can guess is the zips' only guard. A face and a voice that were not checked yet must never be readable there:
-- the upload function seals each piece (AES-256-GCM, @sap/shared sealPiece) with a key made for that one upload, stores
-- only the ciphertext under reviews/<user>/previews/<job>/<name>.sealed, and gives the key to this table alone.
--
-- NOT APPLIED: it goes up with the owner's go. Trial order on the DEV project, each with its test as ONE query (each ends
-- in a PASS error and rolls back): ... profiles_social, home (20261210060000_home.sql), then this one with
-- supabase/tests/previews.sql; apply each alone after its PASS. The app and the job cope either way: before it, the upload
-- answers 503 (open_preview is missing), the Studio says the preview did not send and the game is unchanged; the web app
-- reads the two columns only when they are there.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The made video and its poster on the published game.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists preview_video text;
alter table public.games add column if not exists preview_poster text;

alter table public.games drop constraint if exists games_preview_video_shape;
alter table public.games add constraint games_preview_video_shape check (
  preview_video is null or coalesce(
    split_part(preview_video, '/', 1) = 'creator' and split_part(preview_video, '/', 2) = id
    and split_part(preview_video, '/', 3) ~ '^preview\.[0-9a-f]{8}\.mp4$' and split_part(preview_video, '/', 4) = '',
    false
  )
);
alter table public.games drop constraint if exists games_preview_poster_shape;
alter table public.games add constraint games_preview_poster_shape check (
  preview_poster is null or coalesce(
    split_part(preview_poster, '/', 1) = 'creator' and split_part(preview_poster, '/', 2) = id
    and split_part(preview_poster, '/', 3) ~ '^poster\.[0-9a-f]{8}\.webp$' and split_part(preview_poster, '/', 4) = '',
    false
  )
);

comment on column public.games.preview_video is 'Part 5b (2026-12-09): the creator''s preview, made and screened by the review job: creator/<id>/preview.<8 hex>.mp4 in the media bucket (480x854, 30 fps, H.264 and AAC, at most 2.5 MB). Null without one, and cleared when the game leaves published.';
comment on column public.games.preview_poster is 'Part 5b (2026-12-09): the preview''s poster, one WebP frame of the game band: creator/<id>/poster.<8 hex>.webp. Null without one.';

-- Players read them as they read the rest of a published game (20261119040000_creators.sql: every column but submitted_by).
grant select (preview_video, preview_poster) on table public.games to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The previews sent.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.preview_jobs (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The published game it was made for (the review's), once claimed.
  game text check (game is null or game ~ '^u-[0-9a-f]{12}$'),
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'making', 'waiting', 'ready', 'refused', 'error', 'replaced', 'hidden')),
  reason text check (reason is null or reason in ('edit', 'media', 'picture', 'words', 'age', 'game', 'check', 'time')),
  -- The edit list as the upload function checked it (@sap/shared checkPreviewEdit), and the pieces it stored sealed.
  edit jsonb not null check (jsonb_typeof(edit) = 'object' and octet_length(edit::text) <= 16384),
  pieces jsonb not null check (jsonb_typeof(pieces) = 'array' and jsonb_array_length(pieces) between 1 and 6),
  upload_bytes integer not null check (upload_bytes between 1 and 31457280),
  -- The one-upload key the pieces are sealed with (AES-256-GCM, hex); forgotten when the job ends.
  seal text check (seal is null or seal ~ '^[0-9a-f]{64}$'),
  -- When the creator ticked the consent to show their face and voice (null: the preview has neither).
  consent_at timestamptz,
  video_key text,
  poster_key text,
  video_bytes integer check (video_bytes is null or video_bytes between 1 and 2621440),
  poster_bytes integer check (poster_bytes is null or poster_bytes between 1 and 153600),
  duration_ms integer check (duration_ms is null or duration_ms between 1 and 20000),
  claims integer not null default 0 check (claims >= 0),
  -- Tries that failed for a reason of the moment (finish_preview 'retry'): how many, since the 1st, and the next try.
  attempts integer not null default 0 check (attempts >= 0),
  waiting_since timestamptz,
  next_try_at timestamptz,
  -- Claims that went stale (the job stopped mid-way, 15 minutes); the 3rd hands the job back with ending 'check'.
  lost integer not null default 0 check (lost >= 0),
  -- Set by claim_preview when the job must end without being made: the job clears its pieces and finishes it as error.
  ending text check (ending is null or ending = 'check'),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  -- A job showing (ready) or hidden with its game has both keys; one a newer preview replaced keeps them as a record.
  constraint preview_jobs_made_has_media check (status not in ('ready', 'hidden') or (video_key is not null and poster_key is not null)),
  constraint preview_jobs_refused_has_reason check (status <> 'refused' or reason is not null),
  constraint preview_jobs_sealed_while_open check (status in ('uploading', 'queued', 'making', 'waiting') or seal is null),
  constraint preview_jobs_making_claimed check (status <> 'making' or claimed_at is not null),
  constraint preview_jobs_waiting_has_next check (status <> 'waiting' or (next_try_at is not null and waiting_since is not null))
);

comment on table private.preview_jobs is 'Part 5b (2026-12-09): one row per preview a creator sent with a review (POST /api/reviews/<id>/preview). Written by open_preview/close_preview (the upload function) and claim_preview/finish_preview (the review job) only; read through my_preview. Its pieces wait sealed in the media bucket under reviews/<user>/previews/<id>/; seal is the key, forgotten when the job ends.';
comment on column private.preview_jobs.consent_at is 'When the creator ticked "Your face and voice will be checked and shown with your game. You can delete them any time." (null: no face and no voice).';

create index if not exists preview_jobs_user_at_idx on private.preview_jobs (user_id, created_at desc);
create index if not exists preview_jobs_review_idx on private.preview_jobs (review_id, created_at desc);
create index if not exists preview_jobs_queue_idx on private.preview_jobs (status, created_at) where status in ('uploading', 'queued', 'making');
create index if not exists preview_jobs_waiting_idx on private.preview_jobs (next_try_at) where status = 'waiting';
create index if not exists preview_jobs_game_idx on private.preview_jobs (game) where game is not null;

alter table private.preview_jobs enable row level security;
revoke all on table private.preview_jobs from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The upload function's two calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a preview before its pieces are stored. p_upload: {edit, pieces: [{name, type, bytes}], bytes, seal, consent}.
-- Refused: no session or no secret (42501); not a signed-in account of 13 and over (42501); a face or a voice piece under
-- 16 or with no band (42501, "age"), or without consent (42501, "consent"); a broken upload (22023); not the caller's
-- review (P0002); a review already decided and not just published (55000, "decided"); the 4th preview of a day (23514
-- previews_daily_limit). The same review again replaces its preview that is not done yet (answered in `replaced`, so the
-- function deletes their pieces).
create or replace function public.open_preview(p_secret text, p_review uuid, p_upload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit constant integer := 3;          -- @sap/shared PREVIEW_UPLOADS_PER_DAY
  v_late constant interval := interval '60 minutes';   -- @sap/shared PREVIEW_LATE_MINUTES
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_status text;
  v_finished timestamptz;
  v_piece jsonb;
  v_name text;
  v_type text;
  v_bytes numeric;
  v_names text[] := '{}';
  v_personal boolean := false;
  v_total numeric;
  v_count integer;
  v_replaced jsonb;
  v_id uuid;
  v_pieces jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'open_preview needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_preview: only the upload function opens a preview' using errcode = '42501';
  end if;
  select p.kind, p.age_band, p.deleted_at into v_kind, v_band, v_deleted from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen') then
    raise exception 'open_preview: previews are for signed-in players of 13 and over' using errcode = '42501';
  end if;

  -- The upload's facts (the function checked the edit list, the types and the bytes; this checks them again).
  if p_upload is null or jsonb_typeof(p_upload) <> 'object' or exists (select 1 from jsonb_object_keys(p_upload) k where k not in ('edit', 'pieces', 'bytes', 'seal', 'consent')) then
    raise exception 'open_preview: the upload is {edit, pieces, bytes, seal, consent}' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'edit'), '') <> 'object' or octet_length((p_upload -> 'edit')::text) > 16384 then
    raise exception 'open_preview: edit: the edit list, at most 16 KB' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'seal'), '') <> 'string' or (p_upload ->> 'seal') !~ '^[0-9a-f]{64}$' then
    raise exception 'open_preview: seal: 64 lower-case hex digits' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'consent'), '') <> 'boolean' then
    raise exception 'open_preview: consent: true or false' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'pieces'), '') <> 'array' or jsonb_array_length(p_upload -> 'pieces') not between 1 and 6 then
    raise exception 'open_preview: pieces: 1 to 6' using errcode = '22023';
  end if;
  for v_piece in select e.value from jsonb_array_elements(p_upload -> 'pieces') as e(value) loop
    if jsonb_typeof(v_piece) <> 'object' or exists (select 1 from jsonb_object_keys(v_piece) k where k not in ('name', 'type', 'bytes'))
      or coalesce(jsonb_typeof(v_piece -> 'name'), '') <> 'string' or coalesce(jsonb_typeof(v_piece -> 'type'), '') <> 'string'
      or coalesce(jsonb_typeof(v_piece -> 'bytes'), '') <> 'number' then
      raise exception 'open_preview: pieces: each one {name, type, bytes}' using errcode = '22023';
    end if;
    v_name := v_piece ->> 'name';
    v_type := v_piece ->> 'type';
    v_bytes := (v_piece ->> 'bytes')::numeric;
    if v_name = any (v_names) then
      raise exception 'open_preview: pieces: % twice', v_name using errcode = '22023';
    end if;
    v_names := v_names || v_name;
    -- @sap/shared PREVIEW_MEDIA_RULES: the kinds, their types (the bytes' own, sniffed by the function) and caps.
    if not (
      (v_name = 'game' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 12582912)
      or (v_name ~ '^face-[0-3]$' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 4194304)
      or (v_name = 'voice' and v_type in ('audio/webm', 'audio/mp4', 'audio/ogg') and v_bytes between 1 and 1048576)
    ) or v_bytes <> trunc(v_bytes) then
      raise exception 'open_preview: pieces: % is not a piece of a preview', v_name using errcode = '22023';
    end if;
    if v_name <> 'game' then
      v_personal := true;
    end if;
    v_pieces := v_pieces || jsonb_build_array(jsonb_build_object('name', v_name, 'type', v_type, 'bytes', v_bytes::integer));
  end loop;
  if not ('game' = any (v_names)) then
    raise exception 'open_preview: pieces: the game band is always sent' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'bytes'), '') <> 'number' then
    raise exception 'open_preview: bytes: the whole upload' using errcode = '22023';
  end if;
  v_total := (p_upload ->> 'bytes')::numeric;
  if v_total <> trunc(v_total) or v_total not between 1 and 31457280 then
    raise exception 'open_preview: bytes: the whole upload, at most 30 MB' using errcode = '22023';
  end if;

  -- The age rule, from the profile (never the Studio's word): a face or a voice only for 16 and over, with consent.
  if v_personal and v_band <> 'adult' then
    raise exception 'open_preview: age: faces and voices are for creators 16 and over' using errcode = '42501', hint = 'age';
  end if;
  if v_personal and not (p_upload -> 'consent')::boolean then
    raise exception 'open_preview: consent: a face or a voice needs the creator''s consent' using errcode = '42501', hint = 'consent';
  end if;

  -- The review: the caller's, and still open or just published.
  select r.status, r.finished_at into v_status, v_finished from public.reviews r where r.id = p_review and r.user_id = v_user for update;
  if v_status is null then
    raise exception 'open_preview: no review % of this player', p_review using errcode = 'P0002';
  end if;
  if not (v_status in ('uploading', 'queued', 'reviewing', 'error') or (v_status = 'published' and v_finished > pg_catalog.now() - v_late)) then
    raise exception 'open_preview: decided: the review is % and takes no preview now', v_status using errcode = '55000', hint = 'decided';
  end if;

  -- One upload at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_preview:' || v_user::text, 0));
  select count(*) into v_count from private.preview_jobs j where j.user_id = v_user and j.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'preview limit: at most % previews a day per creator', v_limit
      using errcode = 'check_violation', constraint = 'previews_daily_limit',
        hint = 'Nothing was stored; the preview can be sent again tomorrow.';
  end if;

  -- A newer preview of the same review replaces the one not done yet (its pieces are deleted by the function).
  with gone as (
    update private.preview_jobs j set status = 'replaced', seal = null, finished_at = pg_catalog.now()
    where j.review_id = p_review and j.status in ('uploading', 'queued', 'making', 'waiting')
    returning j.id
  )
  select coalesce(jsonb_agg(gone.id), '[]'::jsonb) into v_replaced from gone;

  v_id := gen_random_uuid();
  -- Each piece's place: @sap/shared previewPieceKey(user, job, name).
  v_pieces := (
    select jsonb_agg(e.value || jsonb_build_object('key', 'reviews/' || v_user::text || '/previews/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed') order by e.i)
    from jsonb_array_elements(v_pieces) with ordinality as e(value, i)
  );
  insert into private.preview_jobs (id, review_id, user_id, status, edit, pieces, upload_bytes, seal, consent_at)
  values (v_id, p_review, v_user, 'uploading', p_upload -> 'edit', v_pieces, v_total::integer, p_upload ->> 'seal', case when v_personal then pg_catalog.now() end);
  return jsonb_build_object('id', v_id, 'status', 'uploading', 'pieces', v_pieces, 'replaced', v_replaced);
end;
$$;

comment on function public.open_preview(text, uuid, jsonb) is 'Part 5b: the upload function opens a preview for the calling account''s review (still open, or published within 60 minutes) before its sealed pieces are stored; the age band read here (a face or a voice only 16 and over, with consent); at most 3 a day; a newer preview of the review replaces one not done; refused without the service''s secret.';

revoke all on function public.open_preview(text, uuid, jsonb) from public, anon;
grant execute on function public.open_preview(text, uuid, jsonb) to authenticated;

-- Closes the caller's open preview: stored -> queued (the job makes it once the review is decided); not stored -> gone.
create or replace function public.close_preview(p_secret text, p_id uuid, p_stored boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_status text;
begin
  if v_user is null then
    raise exception 'close_preview needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_preview: only the upload function closes a preview' using errcode = '42501';
  end if;
  if coalesce(p_stored, false) then
    update private.preview_jobs j set status = 'queued'
    where j.id = p_id and j.user_id = v_user and j.status = 'uploading'
    returning j.id into v_id;
    if v_id is not null then
      return jsonb_build_object('id', v_id, 'status', 'queued');
    end if;
    select j.status into v_status from private.preview_jobs j where j.id = p_id and j.user_id = v_user;
    if v_status is null then
      raise exception 'close_preview: no preview % of this player', p_id using errcode = 'P0002';
    end if;
    return jsonb_build_object('id', p_id, 'status', v_status);
  end if;
  delete from private.preview_jobs j where j.id = p_id and j.user_id = v_user and j.status = 'uploading';
  return jsonb_build_object('id', p_id, 'status', 'gone');
end;
$$;

comment on function public.close_preview(text, uuid, boolean) is 'Part 5b: the upload function closes the calling player''s open preview once its sealed pieces are stored (queued), or drops it when the store failed.';

revoke all on function public.close_preview(text, uuid, boolean) from public, anon;
grant execute on function public.close_preview(text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The Studio's read: where the preview of one of the caller's reviews stands (the newest sent), or null.
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_preview(p_review uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      -- @sap/shared PREVIEW_STATUSES; a preview its game took down with it (hidden) reads as not used, for the game.
      'status', case j.status when 'hidden' then 'refused' else j.status end,
      'reason', case j.status when 'hidden' then 'game' else j.reason end,
      'video', case when j.status = 'ready' then j.video_key end,
      'poster', case when j.status = 'ready' then j.poster_key end,
      'at', coalesce(j.finished_at, j.created_at)
    )
  from private.preview_jobs j
  join public.reviews r on r.id = j.review_id
  where j.review_id = p_review and r.user_id = (select auth.uid()) and j.user_id = (select auth.uid())
    and j.status not in ('uploading', 'replaced')
  order by j.created_at desc, j.id
  limit 1
$$;

comment on function public.my_preview(uuid) is 'Part 5b: the newest preview of one of the caller''s reviews: status (queued, making, waiting, ready, refused, error), the reason it was not used, the made keys when ready; null when there is none.';

revoke all on function public.my_preview(uuid) from public, anon;
grant execute on function public.my_preview(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The review job's two calls (the publishable key alone and the JOB's secret).
-- ---------------------------------------------------------------------------------------------

-- Claims the next preview. First a job left making for more than 15 minutes (the job stopped mid-way) goes back to the
-- queue, the 3rd time marked `ending` 'check' (the job then only clears its pieces and finishes it as error), and one left
-- uploading for an hour (the function stopped between storing and closing) joins the queue to be cleared. Then the first
-- of: a queued job whose review is decided (published: to make; refused: to clear), that waited 2 days (its review never
-- got there: to clear) or that is marked to end; a waiting job whose next try is due. Skipping any another run holds, it
-- becomes making. Its id, review, creator, game, the review's status, the creator's age band read NOW and whether the
-- account may publish now, the edit list, the pieces, the seal key, the time of consent and `ending`.
-- (Dropped first: its answer gained `ending` after the first trial of this file.)
drop function if exists public.claim_preview(text);
create or replace function public.claim_preview(p_secret text)
returns table (id uuid, review_id uuid, user_id uuid, game text, review_status text, band text, account_ok boolean, edit jsonb, pieces jsonb, seal text, consent_at timestamptz, ending text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stale constant interval := interval '15 minutes';
  v_lost constant integer := 3;
  v_id uuid;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'claim_preview: only the review job claims a preview' using errcode = '42501';
  end if;
  update private.preview_jobs j set status = 'queued', claimed_at = null, lost = j.lost + 1,
    ending = case when j.lost + 1 >= v_lost then 'check' else j.ending end
  where j.status = 'making' and j.claimed_at < v_at - v_stale;
  update private.preview_jobs j set status = 'queued'
  where j.status = 'uploading' and j.created_at < v_at - interval '1 hour';
  select j.id into v_id
  from private.preview_jobs j
  join public.reviews r on r.id = j.review_id
  where (j.status = 'queued' and (r.status in ('published', 'refused') or j.created_at < v_at - interval '2 days' or j.ending is not null))
    or (j.status = 'waiting' and j.next_try_at <= v_at)
  order by coalesce(j.next_try_at, j.created_at), j.created_at, j.id
  limit 1
  for update of j skip locked;
  if v_id is null then
    return;
  end if;
  update private.preview_jobs j set status = 'making', claimed_at = v_at, claims = j.claims + 1,
    game = (select r.game from public.reviews r where r.id = j.review_id)
  where j.id = v_id;
  return query
    select j.id, j.review_id, j.user_id, j.game, r.status, p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.creator_status = 'visible', false),
      j.edit, j.pieces, j.seal, j.consent_at, j.ending
    from private.preview_jobs j
    join public.reviews r on r.id = j.review_id
    left join public.profiles p on p.id = j.user_id
    where j.id = v_id;
end;
$$;

comment on function public.claim_preview(text) is 'Part 5b: the review job claims the oldest queued preview whose review is decided, or a waiting one whose next try is due (stale ones back in the queue first, the 3rd time marked to end; skip locked): the edit list, the sealed pieces and their key, the creator''s band now, ending; refused without the job''s secret.';

revoke all on function public.claim_preview(text) from public;
grant execute on function public.claim_preview(text) to anon, authenticated;

-- Finishes a preview the job holds (making only; one a newer upload replaced answers 'replaced' and changes nothing but
-- forgetting its key). ready: p_media {video, poster, videoBytes, posterBytes, durationMs}; the review must be published
-- and its game published (else it ends refused, reason game); the keys are the game's own (creator/<game>/preview.<8
-- hex>.mp4, poster.<8 hex>.webp); they go onto the game in the same transaction, an earlier ready preview of that game
-- becomes replaced, and the answer's `was` names the keys the game had (the job deletes those files). refused: a reason
-- of @sap/shared PREVIEW_REFUSALS. error: reason check when none is given. The seal key is forgotten in every case but
-- retry. retry (a check failed for a reason of the moment; @sap/shared PREVIEW_RETRY): the job waits, its seal kept, its
-- next try 10 minutes after the 1st such failure, 1 hour after the 2nd, then at the next 00:05 UTC; a next try later than
-- 48 hours after the 1st failure is not made: it ends as error, reason time, its seal forgotten (the answer's status says
-- which: waiting, with `next`, or error; the job deletes the pieces only on an end).
create or replace function public.finish_preview(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_review uuid;
  v_review_status text;
  v_game text;
  v_game_status text;
  v_verdict text := p_verdict;
  v_reason text := p_reason;
  v_video text;
  v_poster text;
  v_video_bytes numeric;
  v_poster_bytes numeric;
  v_ms numeric;
  v_was_video text;
  v_was_poster text;
  v_attempts integer;
  v_since timestamptz;
  v_next timestamptz;
  v_window constant interval := interval '48 hours';   -- @sap/shared PREVIEW_RETRY.windowHours
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_preview: only the review job finishes a preview' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('ready', 'refused', 'error', 'retry') then
    raise exception 'finish_preview: unknown verdict % (ready, refused, error, retry)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select j.status, j.review_id into v_status, v_review from private.preview_jobs j where j.id = p_id for update;
  if v_status is null then
    raise exception 'finish_preview: no preview %', p_id using errcode = 'P0002';
  end if;
  if v_status = 'replaced' then
    update private.preview_jobs j set seal = null where j.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'replaced');
  end if;
  if v_status <> 'making' then
    raise exception 'finish_preview: % is %, not making', p_id, v_status using errcode = '22023';
  end if;

  -- Not an end: the job waits and is tried again (PREVIEW_RETRY), unless that try would come too late.
  if v_verdict = 'retry' then
    select j.attempts + 1, coalesce(j.waiting_since, v_at) into v_attempts, v_since from private.preview_jobs j where j.id = p_id;
    v_next := case
      when v_attempts = 1 then v_at + interval '10 minutes'
      when v_attempts = 2 then v_at + interval '1 hour'
      else (pg_catalog.date_trunc('day', v_at at time zone 'UTC') + interval '1 day 5 minutes') at time zone 'UTC'
    end;
    if v_next > v_since + v_window then
      update private.preview_jobs j set status = 'error', reason = 'time', seal = null, attempts = v_attempts, waiting_since = v_since,
        next_try_at = null, finished_at = v_at
      where j.id = p_id and j.status = 'making';
      return jsonb_build_object('id', p_id, 'status', 'error', 'reason', 'time');
    end if;
    update private.preview_jobs j set status = 'waiting', claimed_at = null, attempts = v_attempts, waiting_since = v_since, next_try_at = v_next
    where j.id = p_id and j.status = 'making';
    return jsonb_build_object('id', p_id, 'status', 'waiting', 'next', v_next, 'attempts', v_attempts);
  end if;

  if v_verdict = 'error' then
    v_reason := coalesce(v_reason, 'check');
  end if;
  if v_verdict <> 'ready' and (v_reason is null or v_reason not in ('edit', 'media', 'picture', 'words', 'age', 'game', 'check', 'time')) then
    raise exception 'finish_preview: reason: one of edit, media, picture, words, age, game, check, time' using errcode = '22023';
  end if;

  if v_verdict = 'ready' then
    if p_media is null or jsonb_typeof(p_media) <> 'object' or exists (select 1 from jsonb_object_keys(p_media) k where k not in ('video', 'poster', 'videoBytes', 'posterBytes', 'durationMs'))
      or coalesce(jsonb_typeof(p_media -> 'video'), '') <> 'string' or coalesce(jsonb_typeof(p_media -> 'poster'), '') <> 'string'
      or coalesce(jsonb_typeof(p_media -> 'videoBytes'), '') <> 'number' or coalesce(jsonb_typeof(p_media -> 'posterBytes'), '') <> 'number'
      or coalesce(jsonb_typeof(p_media -> 'durationMs'), '') <> 'number' then
      raise exception 'finish_preview: media: {video, poster, videoBytes, posterBytes, durationMs}' using errcode = '22023';
    end if;
    v_video := p_media ->> 'video';
    v_poster := p_media ->> 'poster';
    v_video_bytes := (p_media ->> 'videoBytes')::numeric;
    v_poster_bytes := (p_media ->> 'posterBytes')::numeric;
    v_ms := (p_media ->> 'durationMs')::numeric;
    if v_video_bytes <> trunc(v_video_bytes) or v_video_bytes not between 1 and 2621440
      or v_poster_bytes <> trunc(v_poster_bytes) or v_poster_bytes not between 1 and 153600
      or v_ms <> trunc(v_ms) or v_ms not between 1 and 20000 then
      raise exception 'finish_preview: media: a video of at most 2.5 MB and 20 s, a poster of at most 150 KB' using errcode = '22023';
    end if;
    select r.status, r.game into v_review_status, v_game from public.reviews r where r.id = v_review;
    if v_game is not null then
      select g.status, g.preview_video, g.preview_poster into v_game_status, v_was_video, v_was_poster from public.games g where g.id = v_game for update;
    end if;
    if v_review_status is distinct from 'published' or v_game is null or v_game_status is distinct from 'published' then
      v_verdict := 'refused';
      v_reason := 'game';
    else
      if v_video !~ ('^creator/' || v_game || '/preview\.[0-9a-f]{8}\.mp4$') or v_poster !~ ('^creator/' || v_game || '/poster\.[0-9a-f]{8}\.webp$') then
        raise exception 'finish_preview: media: the keys are creator/%/preview.<8 hex>.mp4 and poster.<8 hex>.webp', v_game using errcode = '22023';
      end if;
      update public.games g set preview_video = v_video, preview_poster = v_poster, updated_at = v_at where g.id = v_game;
      update private.preview_jobs j set status = 'replaced'
      where j.game = v_game and j.status = 'ready' and j.id <> p_id;
    end if;
  end if;

  if v_verdict = 'ready' then
    update private.preview_jobs j
    set status = 'ready', reason = null, seal = null, game = v_game, video_key = v_video, poster_key = v_poster,
      video_bytes = v_video_bytes::integer, poster_bytes = v_poster_bytes::integer, duration_ms = v_ms::integer, finished_at = v_at
    where j.id = p_id and j.status = 'making';
    return jsonb_build_object('id', p_id, 'status', 'ready', 'game', v_game,
      'was', jsonb_build_object('video', nullif(v_was_video, v_video), 'poster', nullif(v_was_poster, v_poster)));
  end if;
  update private.preview_jobs j set status = v_verdict, reason = v_reason, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;

comment on function public.finish_preview(text, uuid, text, text, jsonb) is 'Part 5b: the review job finishes a preview it holds: ready (the keys onto the published game in the same transaction, the keys it replaced answered), refused with a reason, or error, the seal key forgotten; or retry (a check of the moment failed): waiting for its next try, its seal kept, or error time past 48 hours; refused without the job''s secret.';

revoke all on function public.finish_preview(text, uuid, text, text, jsonb) from public;
grant execute on function public.finish_preview(text, uuid, text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Removing a game hides its preview (and the owner's way back).
-- ---------------------------------------------------------------------------------------------

-- A game leaving 'published' (private.remove_game, a report pulling it into review, the owner's own update) loses its
-- preview's keys; the job that made it is marked hidden (its keys kept there for private.restore_preview).
create or replace function private.games_preview_hide()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.preview_video is not null or new.preview_poster is not null then
    update private.preview_jobs j set status = 'hidden'
    where j.game = new.id and j.status = 'ready';
    new.preview_video := null;
    new.preview_poster := null;
  end if;
  return new;
end;
$$;

revoke all on function private.games_preview_hide() from public, anon, authenticated;

drop trigger if exists games_preview_hide on public.games;
create trigger games_preview_hide before update of status on public.games
  for each row when (old.status = 'published' and new.status is distinct from 'published')
  execute function private.games_preview_hide();

-- The owner's way back, in the SQL editor, after looking at it: select private.restore_preview('u-...'); puts the newest
-- hidden preview of a published game back on it. restore_game does not bring a preview back by itself.
create or replace function private.restore_preview(p_game text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_video text;
  v_poster text;
begin
  if not exists (select 1 from public.games g where g.id = p_game and g.status = 'published') then
    raise exception 'restore_preview: % is not a published game', p_game using errcode = 'P0002';
  end if;
  select j.id, j.video_key, j.poster_key into v_id, v_video, v_poster
  from private.preview_jobs j where j.game = p_game and j.status = 'hidden'
  order by j.finished_at desc nulls last, j.created_at desc
  limit 1;
  if v_id is null then
    raise exception 'restore_preview: % has no hidden preview', p_game using errcode = 'P0002';
  end if;
  update public.games g set preview_video = v_video, preview_poster = v_poster, updated_at = pg_catalog.now() where g.id = p_game;
  update private.preview_jobs j set status = 'ready' where j.id = v_id;
  return jsonb_build_object('game', p_game, 'preview', v_id, 'video', v_video, 'poster', v_poster);
end;
$$;

revoke all on function private.restore_preview(text) from public, anon, authenticated;

notify pgrst, 'reload schema';
