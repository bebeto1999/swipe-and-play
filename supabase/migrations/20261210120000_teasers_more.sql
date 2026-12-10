-- TEASERS, MORE: suggested teasers for new players and teasers made from a video imported from the phone (Part 3 of
-- docs/home-b-and-teasers.md, the owner's last add of 2026-12-10: "If a user is new we should show other stories as
-- recommendation. Also a teaser can be a plain video that the user imports."). Parts 1 and 2 are LIVE (release 7c76658):
-- 20261210100000_home_shelves.sql and 20261210110000_teasers.sql are applied and never edited; every change is here. The
-- contract is @sap/shared packages/shared/src/teasers.ts ('@sap/shared/teasers'). What this file adds:
--
--   1. public.teasers.source ('run': the creator's play of the game, as before; 'import': a video the creator chose from
--      their phone, re-recorded by the app at 480x854, at most 15 s) and public.teasers.clip_sound (whether the clip's own
--      sound goes into the teaser: a run always keeps its game's sound; an imported video's own sound only from 16, and
--      then it is checked by Whisper and the word filter like a voice). Every teaser already there is a run with its sound
--      (the defaults). The review job strips or keeps the clip's sound by clip_sound (tools/review/src/teaser.ts).
--   2. Its numbers, as rows of private.rank_config (tune them with an UPDATE, no migration): teaser_suggest_until_follows
--      (5: an account following fewer creators than this is a new player), teaser_suggest_max (10 suggested creators at
--      most) and teaser_suggest_days (7: the window of the plays that rank them).
--   3. public.open_teaser, re-made from 20261210110000_teasers.sql's text with every line kept: the upload may say
--      `source` ('run' or 'import'; none: a run) and `sound` (true or false; none: kept for a run, taken out of an import).
--      A run that drops its sound is a broken upload (22023); an imported video's own sound from a creator under 16 (the
--      band read from the profile, never the upload's word) is refused (42501, hint "age"), as the upload function
--      (apps/api/src/teasers.ts) refuses it first. The two facts are read and set aside before the upload's other facts
--      are checked by the earlier lines, and written on the row once it is made.
--   4. public.claim_teaser, dropped and re-made (its answer gains `source` and `clip_sound`: a function's answer cannot
--      change in place) from the earlier text: every line kept but the `returns table` line, which gains the two columns
--      at its end.
--   5. public.home_teasers, re-made from the earlier text with every line kept: each creator carries `suggested` (false
--      for the followed and the Rising creators); after them, a NEW player (no session, a guest, or an account following
--      fewer than teaser_suggest_until_follows creators) gets suggested creators: the other creators with a live teaser,
--      by the same read rule (private.teaser_visible, never a teaser the caller reported), only 16 and over (never a
--      creator under 16 or of an unknown band: those still show to their followers and on the Rising list, as before),
--      ranked by their published, visible games' plays in the last teaser_suggest_days, then the newest teaser, at most
--      teaser_suggest_max, each with `suggested: true`. A player following 5 creators or more gets none.
--
-- NOT APPLIED: it goes up with the owner's go. Trial on the live project: this file followed by
-- supabase/tests/teasers_more.sql as ONE query in the SQL editor (the test ends in a PASS error that rolls both back); then
-- this file alone. Before the web functions that send `source` and `sound` (npm run deploy:server), the live upload sends
-- neither, which this open_teaser reads as a run, as before; the live review job ignores the two new answers of claim_teaser.
-- The web app before this file: the circles read no `suggested` (none shown), and an import's upload is refused by the
-- earlier open_teaser (22023: the app says it could not be sent); so apply this file first, then deploy.
--
-- Idempotent: add column if not exists, constraints dropped and added, on conflict do nothing, create or replace (claim:
-- drop if exists first). Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. Where the clip came from, and whether its own sound is kept.
-- ---------------------------------------------------------------------------------------------
alter table public.teasers add column if not exists source text not null default 'run';
alter table public.teasers add column if not exists clip_sound boolean not null default true;
-- @sap/shared TEASER_SOURCES.
alter table public.teasers drop constraint if exists teasers_source_known;
alter table public.teasers add constraint teasers_source_known check (source in ('run', 'import'));
-- A run keeps its game's sound (the game's own sounds, as before Part 3); only an imported video's can be taken out.
alter table public.teasers drop constraint if exists teasers_run_keeps_sound;
alter table public.teasers add constraint teasers_run_keeps_sound check (source = 'import' or clip_sound);

comment on column public.teasers.source is 'Part 3 (2026-12-10): where the clip came from: run (the creator''s play of the game, from the keeper) or import (a video chosen from the creator''s phone, re-recorded by the app at 480x854, at most 15 s).';
comment on column public.teasers.clip_sound is 'Part 3 (2026-12-10): whether the clip''s own sound is in the teaser: always for a run (the game''s sound); for an import only from 16 (open_teaser refuses it under 16), mixed under the music and checked by Whisper and the word filter. The review job strips the sound when false.';

-- ---------------------------------------------------------------------------------------------
-- 2. The numbers.
-- ---------------------------------------------------------------------------------------------
insert into private.rank_config (name, value, note) values
  ('teaser_suggest_until_follows', 5, 'Teasers, Part 3 (2026-12-10): an account following fewer creators than this is a new player and gets suggested teasers (a guest always does)'),
  ('teaser_suggest_max', 10, 'Teasers, Part 3: at most this many suggested creators in the circles row, after the followed and the Rising creators'),
  ('teaser_suggest_days', 7, 'Teasers, Part 3: suggested creators are ranked by their games'' plays in the last this many days, then the newest teaser')
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------------------------
-- 3. The upload function's open: the clip's source and its sound (20261210110000_teasers.sql's text, every line kept).
-- ---------------------------------------------------------------------------------------------
-- Opens a teaser before its pieces are stored. p_upload: {game, sticker, music, corner, mirror, consent, pieces: [{name,
-- type, bytes}], bytes, seal}. Refused, in this order: no session or no secret (42501); not a signed-in account of 13 and
-- over with a handle, not held (42501); a broken upload (22023); a face under 16 (42501, "age"), without consent (42501,
-- "consent") or without a corner (22023); not one of the caller's own published, visible games (P0002); the 4th of a day
-- (23514 teasers_daily_limit). Nothing is stored when refused.
-- Part 3: p_upload may also say {source: 'run' | 'import', sound: true | false} (none: a run with its sound; an import
-- without its sound). A source not ours, a sound not a boolean, or a run without its sound: a broken upload (22023); an
-- imported video's own sound under 16 (42501, "age"), after a face's.
create or replace function public.open_teaser(p_secret text, p_upload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit constant integer := 3;                        -- @sap/shared TEASERS_PER_DAY
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_handle text;
  v_held text;
  v_game text;
  v_sticker text;
  v_music text;
  v_corner text;
  v_mirror boolean;
  v_consent boolean;
  v_piece jsonb;
  v_name text;
  v_type text;
  v_bytes numeric;
  v_names text[] := '{}';
  v_face boolean := false;
  v_total numeric;
  v_count integer;
  v_id uuid;
  v_pieces jsonb := '[]'::jsonb;
  -- Part 3: where the clip came from (@sap/shared TEASER_SOURCES) and whether its own sound is kept.
  v_source text := 'run';
  v_sound boolean := true;
begin
  if v_user is null then
    raise exception 'open_teaser needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_teaser: only the upload function opens a teaser' using errcode = '42501';
  end if;
  -- The account, from the profile (never the app's word).
  select p.kind, p.age_band, p.deleted_at, p.handle, p.creator_status into v_kind, v_band, v_deleted, v_handle, v_held
  from public.profiles p where p.id = v_user;
  if v_anonymous or v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen')
    or v_handle is null or v_held is distinct from 'visible' then
    raise exception 'open_teaser: teasers are for signed-in creators of 13 and over with a handle' using errcode = '42501';
  end if;

  -- Part 3: the clip's source and its sound, read and set aside first; the upload's other facts are checked as before.
  if p_upload is not null and jsonb_typeof(p_upload) = 'object' then
    if coalesce(jsonb_typeof(p_upload -> 'source'), 'null') not in ('null', 'string')
      or (jsonb_typeof(p_upload -> 'source') = 'string' and (p_upload ->> 'source') not in ('run', 'import')) then
      raise exception 'open_teaser: source: run, import or null' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_upload -> 'sound'), 'null') not in ('null', 'boolean') then
      raise exception 'open_teaser: sound: true, false or null' using errcode = '22023';
    end if;
    v_source := coalesce(p_upload ->> 'source', 'run');
    v_sound := coalesce(case when jsonb_typeof(p_upload -> 'sound') = 'boolean' then (p_upload -> 'sound')::boolean end, v_source = 'run');
    if v_source = 'run' and not v_sound then
      raise exception 'open_teaser: sound: a run keeps its game''s sound' using errcode = '22023';
    end if;
    p_upload := p_upload - 'source' - 'sound';
  end if;

  -- The upload's facts (the function checked the types and the bytes; this checks them again).
  if p_upload is null or jsonb_typeof(p_upload) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_upload) k where k not in ('game', 'sticker', 'music', 'corner', 'mirror', 'consent', 'pieces', 'bytes', 'seal')) then
    raise exception 'open_teaser: the upload is {game, sticker, music, corner, mirror, consent, pieces, bytes, seal}' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'game'), '') <> 'string' or (p_upload ->> 'game') !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' then
    raise exception 'open_teaser: game: a game id' using errcode = '22023';
  end if;
  v_game := p_upload ->> 'game';
  -- No free text: the sticker and the music from the fixed lists, or none.
  if coalesce(jsonb_typeof(p_upload -> 'sticker'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'sticker') = 'string' and (p_upload ->> 'sticker') not in ('new-game', 'beat-my-score', 'update', 'coming-soon')) then
    raise exception 'open_teaser: sticker: new-game, beat-my-score, update, coming-soon or null' using errcode = '22023';
  end if;
  v_sticker := p_upload ->> 'sticker';
  if coalesce(jsonb_typeof(p_upload -> 'music'), 'null') not in ('null', 'string')
    or (jsonb_typeof(p_upload -> 'music') = 'string' and (p_upload ->> 'music') not in ('upbeat', 'chill', 'epic', 'funky', 'retro', 'calm')) then
    raise exception 'open_teaser: music: one of the 6 tracks or null' using errcode = '22023';
  end if;
  v_music := p_upload ->> 'music';
  if coalesce(jsonb_typeof(p_upload -> 'corner'), 'null') not in ('null', 'string') then
    raise exception 'open_teaser: corner: the bubble''s corner or null' using errcode = '22023';
  end if;
  v_corner := p_upload ->> 'corner';
  if coalesce(jsonb_typeof(p_upload -> 'mirror'), '') <> 'boolean' or coalesce(jsonb_typeof(p_upload -> 'consent'), '') <> 'boolean' then
    raise exception 'open_teaser: mirror and consent: true or false' using errcode = '22023';
  end if;
  v_mirror := (p_upload -> 'mirror')::boolean;
  v_consent := (p_upload -> 'consent')::boolean;
  if coalesce(jsonb_typeof(p_upload -> 'seal'), '') <> 'string' or (p_upload ->> 'seal') !~ '^[0-9a-f]{64}$' then
    raise exception 'open_teaser: seal: 64 lower-case hex digits' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'pieces'), '') <> 'array' or jsonb_array_length(p_upload -> 'pieces') not between 1 and 2 then
    raise exception 'open_teaser: pieces: the clip, and the face with it' using errcode = '22023';
  end if;
  for v_piece in select e.value from jsonb_array_elements(p_upload -> 'pieces') as e(value) loop
    if jsonb_typeof(v_piece) <> 'object' or exists (select 1 from jsonb_object_keys(v_piece) k where k not in ('name', 'type', 'bytes'))
      or coalesce(jsonb_typeof(v_piece -> 'name'), '') <> 'string' or coalesce(jsonb_typeof(v_piece -> 'type'), '') <> 'string'
      or coalesce(jsonb_typeof(v_piece -> 'bytes'), '') <> 'number' then
      raise exception 'open_teaser: pieces: each one {name, type, bytes}' using errcode = '22023';
    end if;
    v_name := v_piece ->> 'name';
    v_type := v_piece ->> 'type';
    v_bytes := (v_piece ->> 'bytes')::numeric;
    if v_name = any (v_names) then
      raise exception 'open_teaser: pieces: % twice', v_name using errcode = '22023';
    end if;
    v_names := v_names || v_name;
    -- @sap/shared TEASER_MEDIA_RULES: the names, their types (the bytes' own, sniffed by the function) and caps.
    if not (
      (v_name = 'clip' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
      or (v_name = 'face' and v_type in ('video/webm', 'video/mp4') and v_bytes between 1 and 6291456)
    ) or v_bytes <> trunc(v_bytes) then
      raise exception 'open_teaser: pieces: % is not a piece of a teaser', v_name using errcode = '22023';
    end if;
    if v_name = 'face' then
      v_face := true;
    end if;
    v_pieces := v_pieces || jsonb_build_array(jsonb_build_object('name', v_name, 'type', v_type, 'bytes', v_bytes::integer));
  end loop;
  if not ('clip' = any (v_names)) then
    raise exception 'open_teaser: pieces: the clip is always sent' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_upload -> 'bytes'), '') <> 'number' then
    raise exception 'open_teaser: bytes: the whole upload' using errcode = '22023';
  end if;
  v_total := (p_upload ->> 'bytes')::numeric;
  -- @sap/shared TEASER_UPLOAD_MAX_BYTES: both pieces and the form's own bytes.
  if v_total <> trunc(v_total) or v_total not between 1 and 12648448 then
    raise exception 'open_teaser: bytes: the whole upload, at most 12648448' using errcode = '22023';
  end if;

  -- The age rule, from the profile: a face (and its voice) only for 16 and over, with consent, in a corner.
  if v_face and v_band <> 'adult' then
    raise exception 'open_teaser: age: a face and a voice are for creators 16 and over' using errcode = '42501', hint = 'age';
  end if;
  if v_face and not v_consent then
    raise exception 'open_teaser: consent: a face and a voice need the creator''s consent' using errcode = '42501', hint = 'consent';
  end if;
  if v_face and (v_corner is null or v_corner not in ('top-left', 'top-right', 'bottom-left', 'bottom-right')) then
    raise exception 'open_teaser: corner: top-left, top-right, bottom-left or bottom-right with a face' using errcode = '22023';
  end if;
  if not v_face then
    v_corner := null;
    v_mirror := false;
  end if;
  -- Part 3: an imported video's own sound only from 16 (under 16 it is taken out: the video and our music only).
  if v_source = 'import' and v_sound and v_band <> 'adult' then
    raise exception 'open_teaser: age: a video''s own sound is for creators 16 and over' using errcode = '42501', hint = 'age';
  end if;

  -- The game: one of the caller's own, published and visible.
  if not exists (select 1 from public.games g where g.id = v_game and g.submitted_by = v_user and g.status = 'published' and not g.creator_hidden) then
    raise exception 'open_teaser: no published game % of this creator', v_game using errcode = 'P0002';
  end if;

  -- One upload at a time per creator: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_teaser:' || v_user::text, 0));
  select count(*) into v_count from private.teaser_opens o where o.user_id = v_user and o.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'teaser limit: at most % teasers a day per creator', v_limit
      using errcode = 'check_violation', constraint = 'teasers_daily_limit',
        hint = 'Nothing was stored; a teaser can be posted again tomorrow.';
  end if;

  v_id := gen_random_uuid();
  -- Each piece's place: @sap/shared teaserPieceKey(user, teaser, name).
  v_pieces := (
    select jsonb_agg(e.value || jsonb_build_object('key', 'reviews/' || v_user::text || '/teasers/' || v_id::text || '/' || (e.value ->> 'name') || '.sealed') order by e.i)
    from jsonb_array_elements(v_pieces) with ordinality as e(value, i)
  );
  insert into public.teasers (id, user_id, game, sticker, music, has_face, status)
  values (v_id, v_user, v_game, v_sticker, v_music, v_face, 'uploading');
  -- Part 3: the clip's source and its sound on the row (the review job keeps or strips the sound by clip_sound).
  update public.teasers t set source = v_source, clip_sound = v_sound where t.id = v_id;
  insert into private.teaser_jobs (id, user_id, status, pieces, upload_bytes, seal, corner, mirror, consent_at)
  values (v_id, v_user, 'uploading', v_pieces, v_total::integer, p_upload ->> 'seal', v_corner, v_mirror, case when v_face then pg_catalog.now() end);
  insert into private.teaser_opens (teaser, user_id) values (v_id, v_user);
  return jsonb_build_object('id', v_id, 'status', 'uploading', 'pieces', v_pieces);
end;
$$;

comment on function public.open_teaser(text, jsonb) is 'Part 2, teasers: the upload function opens a teaser for the calling account (13 and over, a handle, not held) before its sealed pieces are stored: the shape and caps, the sticker and music from the fixed lists, a face 16 and over only with consent and a corner, one of the caller''s own published visible games, at most 3 a day; refused without the service''s secret. Part 3 (20261210120000_teasers_more.sql): the clip''s source (run or import) and whether its own sound is kept, an imported video''s sound only 16 and over.';

revoke all on function public.open_teaser(text, jsonb) from public, anon;
grant execute on function public.open_teaser(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The review job's claim: the clip's source and sound in its answer (20261210110000_teasers.sql's text; a new answer:
--    dropped and re-made).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.claim_teaser(text);

-- Claims the next teaser. First a job left making for more than 15 minutes goes back to the queue, the 3rd time marked
-- `ending` 'check'; one left uploading for an hour joins the queue marked to end ('check'); one queued or waiting more than
-- 48 hours after its posting is marked to end ('time': dropped, never checked in time). Then the oldest queued job, a
-- waiting one whose next try is due, or a waiting one marked to end, skipping any another run holds, becomes making. Its
-- id, creator, game, the creator's age band read NOW and whether the account may post now, whether it has a face, the
-- corner, the mirror, the music, the pieces, the seal key, the time of consent and `ending`.
create or replace function public.claim_teaser(p_secret text)
returns table (id uuid, user_id uuid, game text, band text, account_ok boolean, has_face boolean, corner text, mirror boolean, music text, pieces jsonb, seal text, consent_at timestamptz, ending text, source text, clip_sound boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stale constant interval := interval '15 minutes';
  v_lost constant integer := 3;
  v_window constant interval := interval '48 hours';   -- @sap/shared TEASER_CHECK_HOURS
  v_id uuid;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'claim_teaser: only the review job claims a teaser' using errcode = '42501';
  end if;
  with back as (
    update private.teaser_jobs j set status = 'queued', claimed_at = null, lost = j.lost + 1,
      ending = case when j.lost + 1 >= v_lost then 'check' else j.ending end
    where j.status = 'making' and j.claimed_at < v_at - v_stale
    returning j.id
  )
  update public.teasers t set status = 'queued' where t.id in (select back.id from back) and t.status = 'making';
  with stuck as (
    update private.teaser_jobs j set status = 'queued', ending = 'check'
    where j.status = 'uploading' and j.created_at < v_at - interval '1 hour'
    returning j.id
  )
  update public.teasers t set status = 'queued' where t.id in (select stuck.id from stuck) and t.status = 'uploading';
  update private.teaser_jobs j set ending = 'time'
  where j.status in ('queued', 'waiting') and j.ending is null and j.created_at < v_at - v_window;
  select j.id into v_id
  from private.teaser_jobs j
  where j.status = 'queued' or (j.status = 'waiting' and (j.next_try_at <= v_at or j.ending is not null))
  order by coalesce(j.next_try_at, j.created_at), j.created_at, j.id
  limit 1
  for update of j skip locked;
  if v_id is null then
    return;
  end if;
  update private.teaser_jobs j set status = 'making', claimed_at = v_at, claims = j.claims + 1 where j.id = v_id;
  update public.teasers t set status = 'making' where t.id = v_id;
  return query
    select j.id, j.user_id, t.game, p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.creator_status = 'visible' and p.handle is not null, false),
      t.has_face, j.corner, j.mirror, t.music, j.pieces, j.seal, j.consent_at, j.ending,
      -- Part 3: where the clip came from and whether its own sound is kept.
      t.source, t.clip_sound
    from private.teaser_jobs j
    join public.teasers t on t.id = j.id
    left join public.profiles p on p.id = j.user_id
    where j.id = v_id;
end;
$$;

comment on function public.claim_teaser(text) is 'Part 2, teasers: the review job claims the oldest queued teaser, or a waiting one whose next try is due (stale ones back in the queue first, the 3rd time marked to end; never closed or past 48 hours since the posting: marked to end; skip locked): the creator''s band now, whether the account may post, the face, its corner and mirror, the music, the sealed pieces and their key, ending; refused without the job''s secret. Part 3 (20261210120000_teasers_more.sql): and the clip''s source and clip_sound (strip the clip''s sound when false).';

revoke all on function public.claim_teaser(text) from public;
grant execute on function public.claim_teaser(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The circles row: suggested creators for a new player (20261210110000_teasers.sql's text, every line kept).
-- ---------------------------------------------------------------------------------------------
-- The circles row (every caller, anon included): {mine, creators}. mine: the caller's own live teasers, oldest first.
-- creators: the creators with a live teaser (the read rule; never one the caller reported, unless the review dismissed
-- it), the caller's own aside: first the ones the caller follows (the newest teaser first), then the Rising creators
-- (public.rising_creators(), in its order) the caller does not follow; at most 30. Each: private.home_person (the teen
-- rule), followed, rising (in the Rising list, followed or not), and its teasers oldest first (TeaserRow).
-- Part 3: each also says suggested (false for these); then, for a NEW player only (no session, a guest, or an account
-- following fewer than teaser_suggest_until_follows creators), the suggested creators: the other creators with a live
-- teaser by the same read rule, 16 and over only, ranked by their games' plays in the last teaser_suggest_days, then the
-- newest teaser, at most teaser_suggest_max, each with suggested true.
create or replace function public.home_teasers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id
  ),
  live as (
    select t.id, t.user_id, t.live_at, p.handle
    from public.teasers t
    join public.profiles p on p.id = t.user_id
    where t.status = 'live' and t.removed_at is null and t.swept_at is null and t.ends_at > now()
      and private.teaser_visible(t.id)
      and not exists (
        select 1 from public.reports r
        where r.teaser = t.id and r.reporter = (select me.id from me) and r.status <> 'dismissed'
      )
  ),
  followed as (
    select f.creator as handle from public.follows f where f.user_id = (select me.id from me)
  ),
  rising as (
    select e.value ->> 'handle' as handle, e.place
    from jsonb_array_elements(public.rising_creators()) with ordinality as e(value, place)
  ),
  creators as (
    select l.user_id, l.handle, max(l.live_at) as latest,
      exists (select 1 from followed f where f.handle = l.handle) as followed,
      (select min(r.place) from rising r where r.handle = l.handle) as place
    from live l
    where l.user_id is distinct from (select me.id from me)
    group by l.user_id, l.handle
  ),
  shown as (
    select c.user_id, c.handle, c.latest, c.followed, c.place, case when c.followed then 1 else 2 end as tier
    from creators c
    where c.followed or c.place is not null
    order by case when c.followed then 1 else 2 end, case when c.followed then c.latest end desc nulls last, c.place, c.handle
    limit 30
  ),
  -- Part 3 (20261210120000_teasers_more.sql): a new player: no session, a guest (not an account), or an account following
  -- fewer than teaser_suggest_until_follows creators.
  newcomer as (
    select (select me.id from me) is null
      or not exists (select 1 from public.profiles p where p.id = (select me.id from me) and p.kind = 'account')
      or (select count(*) from public.follows f where f.user_id = (select me.id from me)) < private.rank_setting('teaser_suggest_until_follows') as yes
  ),
  -- Part 3: the suggested creators, for a new player only: the other creators with a live teaser (the same read rule and
  -- reports as above, the caller's own aside), neither followed nor Rising, 16 and over only (never a creator under 16 or
  -- of an unknown band: those show to their followers and on the Rising list only), ranked by their published, visible
  -- games' plays in the last teaser_suggest_days, then the newest teaser; at most teaser_suggest_max.
  suggested as (
    select x.user_id, x.handle, x.latest, x.plays
    from (
      select c.user_id, c.handle, c.latest,
        coalesce((
          select sum(h.plays)
          from public.event_hourly h
          join public.games g on g.id = h.game
          where g.submitted_by = c.user_id and g.status = 'published' and not g.creator_hidden
            and h.hour >= now() - make_interval(days => private.rank_setting('teaser_suggest_days')::integer)), 0) as plays
      from creators c
      join public.profiles p on p.id = c.user_id
      where (select n.yes from newcomer n)
        and not c.followed and c.place is null
        and coalesce(p.age_band, 'teen') = 'adult'
    ) x
    order by x.plays desc, x.latest desc, x.handle
    limit (select greatest(private.rank_setting('teaser_suggest_max')::integer, 0))
  )
  select jsonb_build_object(
    'mine', coalesce((
      select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id)
      from live l where l.user_id = (select me.id from me)), '[]'::jsonb),
    'creators', coalesce((
      select jsonb_agg(jsonb_build_object(
          'person', private.home_person(s.handle),
          'followed', s.followed,
          'rising', s.place is not null,
          'suggested', false,
          'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = s.user_id))
        order by s.tier, case when s.followed then s.latest end desc nulls last, s.place, s.handle)
      from shown s), '[]'::jsonb)
      -- Part 3: then the suggested creators (a new player's only), each with suggested true.
      || coalesce((
      select jsonb_agg(jsonb_build_object(
          'person', private.home_person(x.handle),
          'followed', false,
          'rising', false,
          'suggested', true,
          'teasers', (select jsonb_agg(private.teaser_row(l.id, (select me.id from me)) order by l.live_at, l.id) from live l where l.user_id = x.user_id))
        order by x.plays desc, x.latest desc, x.handle)
      from suggested x), '[]'::jsonb)
  )
$$;

comment on function public.home_teasers() is 'Part 2, teasers: the circles row''s read for every caller: {mine: the caller''s live teasers, creators: [{person (private.home_person), followed, rising, teasers}]}: followed creators first (newest teaser first), then Rising creators with a teaser (their order), at most 30; the read rule; never a teaser the caller reported. Part 3 (20261210120000_teasers_more.sql): each with suggested; then, for a new player (no session, a guest, or fewer than teaser_suggest_until_follows follows), up to teaser_suggest_max suggested creators of 16 and over (suggested true), by their games'' plays in the last teaser_suggest_days, then the newest teaser.';

revoke all on function public.home_teasers() from public;
grant execute on function public.home_teasers() to anon, authenticated;

notify pgrst, 'reload schema';
