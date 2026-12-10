-- House teasers (2026-12-10, the owner's word: "yes allow it"): an account the owner names may post teasers about the
-- house games (the first-party catalog: public.games with no submitted_by, made by a private.house_creators handle), as
-- well as about its own published games. Everything else about teasers is unchanged (20261210110000_teasers.sql and
-- 20261210120000_teasers_more.sql): the account must still be a signed-in account of 13 and over with a handle and not
-- held, at most 3 a day, checked before anyone sees it; the teaser shows under the poster's own handle.
--
--   1. private.house_teaser_posters: the accounts allowed (server only; rows are added by hand, see
--      supabase/ops/allow-house-teasers.sql). Empty here: nothing changes until a row is added.
--   2. private.teaser_may_tease(user, game owner, game creator handle): the one ownership rule, used by the five
--      functions below in place of "g.submitted_by = <the user>": the user's own game, or a house game when the user is
--      on the list.
--   3. Re-made from their live text with only that line changed: private.teaser_can_post, private.teaser_visible,
--      public.finish_teaser (from 20261210110000_teasers.sql), public.open_teaser (from 20261210120000_teasers_more.sql)
--      and public.my_teaser_status (its games: the caller's own first, then the house games it may tease).
--   `create or replace` with the same signatures keeps every grant.

create table if not exists private.house_teaser_posters (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text check (note is null or char_length(note) <= 200),
  added_at timestamptz not null default now()
);

comment on table private.house_teaser_posters is 'House teasers (2026-12-10): the accounts the owner allowed to post teasers about the house games (public.games without submitted_by, made by a private.house_creators handle). Server only; rows added by hand (supabase/ops/allow-house-teasers.sql).';

alter table private.house_teaser_posters enable row level security;
revoke all on table private.house_teaser_posters from public, anon, authenticated;

-- The one ownership rule of teasers: the user's own game, or a house game when the user is on the list.
create or replace function private.teaser_may_tease(p_user uuid, p_owner uuid, p_creator_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_user is not null and (
      p_owner = p_user
      or (p_owner is null
        and exists (select 1 from private.house_creators h where h.handle = p_creator_handle)
        and exists (select 1 from private.house_teaser_posters a where a.user_id = p_user))),
    false)
$$;

comment on function private.teaser_may_tease(uuid, uuid, text) is 'House teasers (2026-12-10): whether a user may post a teaser about a game with this owner (submitted_by) and creator handle: their own game, or a house game (no owner, a house creator''s handle) when they are on private.house_teaser_posters.';

revoke all on function private.teaser_may_tease(uuid, uuid, text) from public, anon, authenticated;

create or replace function private.teaser_can_post(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
      select p.kind = 'account' and p.deleted_at is null and p.age_band in ('adult', 'teen') and p.handle is not null and p.creator_status = 'visible'
      from public.profiles p where p.id = p_user), false)
    and exists (select 1 from public.games g where private.teaser_may_tease(p_user, g.submitted_by, g.creator_handle) and g.status = 'published' and not g.creator_hidden)
$$;

create or replace function private.teaser_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teasers t
    join public.games g on g.id = t.game
    join public.profiles p on p.id = t.user_id
    where t.id = p_id and t.status = 'live' and t.removed_at is null and t.swept_at is null
      and t.ends_at > pg_catalog.now()
      and g.status = 'published' and not g.creator_hidden and private.teaser_may_tease(t.user_id, g.submitted_by, g.creator_handle)
      and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null
      and (not t.has_face or coalesce(p.age_band, 'teen') = 'adult')
  )
$$;

create or replace function public.finish_teaser(p_secret text, p_id uuid, p_verdict text, p_reason text default null, p_media jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_user uuid;
  v_game text;
  v_face boolean;
  v_created timestamptz;
  v_verdict text := p_verdict;
  v_reason text := p_reason;
  v_video text;
  v_poster text;
  v_video_bytes numeric;
  v_poster_bytes numeric;
  v_ms numeric;
  v_band text;
  v_account boolean;
  v_attempts integer;
  v_since timestamptz;
  v_next timestamptz;
  v_window constant interval := interval '48 hours';   -- @sap/shared TEASER_CHECK_HOURS, from the posting
  v_live constant interval := interval '24 hours';     -- @sap/shared TEASER_LIVE_HOURS, from passing
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_teaser: only the review job finishes a teaser' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('live', 'refused', 'error', 'retry') then
    raise exception 'finish_teaser: unknown verdict % (live, refused, error, retry)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select j.status, j.user_id into v_status, v_user from private.teaser_jobs j where j.id = p_id for update;
  if v_status is null then
    raise exception 'finish_teaser: no teaser %', p_id using errcode = 'P0002';
  end if;
  if v_status <> 'making' then
    raise exception 'finish_teaser: % is %, not making', p_id, v_status using errcode = '22023';
  end if;
  select t.game, t.has_face, t.created_at into v_game, v_face, v_created from public.teasers t where t.id = p_id for update;

  -- Not an end: the job waits and is tried again, unless that try would come later than 48 hours after the posting.
  if v_verdict = 'retry' then
    select j.attempts + 1, coalesce(j.waiting_since, v_at) into v_attempts, v_since from private.teaser_jobs j where j.id = p_id;
    v_next := case
      when v_attempts = 1 then v_at + interval '10 minutes'
      when v_attempts = 2 then v_at + interval '1 hour'
      else (pg_catalog.date_trunc('day', v_at at time zone 'UTC') + interval '1 day 5 minutes') at time zone 'UTC'
    end;
    if v_next > v_created + v_window then
      update private.teaser_jobs j set status = 'error', seal = null, attempts = v_attempts, waiting_since = v_since,
        next_try_at = null, finished_at = v_at
      where j.id = p_id and j.status = 'making';
      update public.teasers t set status = 'error', reason = 'time' where t.id = p_id;
      return jsonb_build_object('id', p_id, 'status', 'error', 'reason', 'time');
    end if;
    update private.teaser_jobs j set status = 'waiting', claimed_at = null, attempts = v_attempts, waiting_since = v_since, next_try_at = v_next
    where j.id = p_id and j.status = 'making';
    update public.teasers t set status = 'waiting' where t.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'waiting', 'next', v_next, 'attempts', v_attempts);
  end if;

  if v_verdict = 'error' then
    v_reason := coalesce(v_reason, 'check');
  end if;
  if v_verdict <> 'live' and (v_reason is null or v_reason not in ('media', 'picture', 'words', 'age', 'game', 'check', 'time')) then
    raise exception 'finish_teaser: reason: one of media, picture, words, age, game, check, time' using errcode = '22023';
  end if;

  if v_verdict = 'live' then
    if p_media is null or jsonb_typeof(p_media) <> 'object' or exists (select 1 from jsonb_object_keys(p_media) k where k not in ('video', 'poster', 'videoBytes', 'posterBytes', 'durationMs'))
      or coalesce(jsonb_typeof(p_media -> 'video'), '') <> 'string' or coalesce(jsonb_typeof(p_media -> 'poster'), '') <> 'string'
      or coalesce(jsonb_typeof(p_media -> 'videoBytes'), '') <> 'number' or coalesce(jsonb_typeof(p_media -> 'posterBytes'), '') <> 'number'
      or coalesce(jsonb_typeof(p_media -> 'durationMs'), '') <> 'number' then
      raise exception 'finish_teaser: media: {video, poster, videoBytes, posterBytes, durationMs}' using errcode = '22023';
    end if;
    v_video := p_media ->> 'video';
    v_poster := p_media ->> 'poster';
    v_video_bytes := (p_media ->> 'videoBytes')::numeric;
    v_poster_bytes := (p_media ->> 'posterBytes')::numeric;
    v_ms := (p_media ->> 'durationMs')::numeric;
    -- @sap/shared teaserVideoKey and teaserPosterKey: this teaser's own files.
    if v_video !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.mp4$')
      or v_poster !~ ('^teasers/' || v_user::text || '/' || p_id::text || '\.[0-9a-f]{8}\.webp$') then
      raise exception 'finish_teaser: media: the keys are teasers/%/%.<8 hex>.mp4 and .webp', v_user, p_id using errcode = '22023';
    end if;
    -- @sap/shared TEASER_OUTPUT.
    if v_video_bytes <> trunc(v_video_bytes) or v_video_bytes not between 1 and 2097152
      or v_poster_bytes <> trunc(v_poster_bytes) or v_poster_bytes not between 1 and 153600
      or v_ms <> trunc(v_ms) or v_ms not between 1 and 15000 then
      raise exception 'finish_teaser: media: a video of at most 2 MB and 15 s, a poster of at most 150 KB' using errcode = '22023';
    end if;
    -- The creator and the game, now.
    select p.age_band,
      coalesce(p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible' and p.handle is not null, false)
    into v_band, v_account
    from public.profiles p where p.id = v_user;
    if not coalesce(v_account, false) or v_band is null or v_band not in ('adult', 'teen') or (v_face and v_band <> 'adult') then
      v_verdict := 'refused';
      v_reason := 'age';
    elsif not exists (select 1 from public.games g where g.id = v_game and private.teaser_may_tease(v_user, g.submitted_by, g.creator_handle) and g.status = 'published' and not g.creator_hidden) then
      v_verdict := 'refused';
      v_reason := 'game';
    end if;
  end if;

  if v_verdict = 'live' then
    update private.teaser_jobs j set status = 'live', seal = null, finished_at = v_at
    where j.id = p_id and j.status = 'making';
    update public.teasers t
    set status = 'live', reason = null, video = v_video, poster = v_poster, video_bytes = v_video_bytes::integer,
      poster_bytes = v_poster_bytes::integer, duration_ms = v_ms::integer, live_at = v_at, ends_at = v_at + v_live
    where t.id = p_id;
    return jsonb_build_object('id', p_id, 'status', 'live', 'until', v_at + v_live);
  end if;
  update private.teaser_jobs j set status = v_verdict, seal = null, finished_at = v_at
  where j.id = p_id and j.status = 'making';
  update public.teasers t set status = v_verdict, reason = v_reason where t.id = p_id;
  return jsonb_build_object('id', p_id, 'status', v_verdict, 'reason', v_reason);
end;
$$;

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
  if not exists (select 1 from public.games g where g.id = v_game and private.teaser_may_tease(v_user, g.submitted_by, g.creator_handle) and g.status = 'published' and not g.creator_hidden) then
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

create or replace function public.my_teaser_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'can', private.teaser_can_post(auth.uid()),
    'adult', coalesce((select p.age_band = 'adult' from public.profiles p where p.id = auth.uid()), false),
    'today', (select count(*) from private.teaser_opens o where o.user_id = auth.uid() and o.at > now() - interval '1 day'),
    'limit', 3,
    'games', case when private.teaser_can_post(auth.uid()) then coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title) order by coalesce(g.submitted_by = auth.uid(), false) desc, g.published_at desc nulls last, g.id)
      from public.games g
      where private.teaser_may_tease(auth.uid(), g.submitted_by, g.creator_handle) and g.status = 'published' and not g.creator_hidden), '[]'::jsonb) else '[]'::jsonb end,
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'title', r.title, 'status', r.status, 'reason', r.reason, 'at', r.at)
        order by r.created_at desc, r.id)
      from (
        select t.id, t.game, g.title,
          case when t.status in ('live', 'review') and t.ends_at <= now() then 'ended' when t.status = 'review' then 'live' else t.status end as status,
          t.reason, coalesce(t.live_at, j.finished_at, t.created_at) as at, t.created_at
        from public.teasers t
        join public.games g on g.id = t.game
        left join private.teaser_jobs j on j.id = t.id
        where t.user_id = auth.uid() and t.status <> 'uploading' and t.removed_at is null
          and t.created_at > now() - interval '14 days'
        order by t.created_at desc, t.id
        limit 20
      ) r), '[]'::jsonb)
  )
$$;

comment on function private.teaser_can_post(uuid) is 'Part 2, teasers (house teasers, 2026-12-10): whether an account may post a teaser now: kind account, not deleted, 13 and over, a handle, not held, and at least one published, visible game it may tease (private.teaser_may_tease: its own, or a house game when it is on private.house_teaser_posters).';

notify pgrst, 'reload schema';
