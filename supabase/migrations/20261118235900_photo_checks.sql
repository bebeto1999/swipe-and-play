-- Step 37 (engpimg): a creator's own picture is screened before a game with it can be shared. See
-- docs/safety.md "Pictures are checked" and docs/supabase.md "Picture checks".
--
-- The screening runs in a Cloudflare Pages Function of the web origin (POST /api/photos/check, apps/api,
-- docs/deploy.md "The server function"): it verifies the caller's session and profile, checks the
-- picture's size, type and dimensions, asks a Workers AI model, stores an approved picture in the R2
-- bucket at photos/<user>/<sha256>.<ext>, and records every step here through
-- public.record_photo_check, called WITH THE CALLER'S OWN TOKEN (so auth.uid() is the caller) and a
-- shared secret only the function holds (a Pages secret; here only its SHA-256, in a private table).
-- submit_game then takes a game naming photos/<user>/<sha256>.<ext> only from that user and only with an
-- approved check of that key.
--
--   1. private.photo_check_secrets: the SHA-256 (hex) of each accepted secret (two during a rotation).
--   2. public.photo_checks: one row per screening (pending, then approved, refused or error); a client
--      reads its own rows only and writes none.
--   3. private.moderation_setting + photo_checks_per_day (20); the other knobs unchanged.
--   4. private.photo_check_secret_ok(secret), public.record_photo_check(...): the secret-gated recorder,
--      the daily limit (the 21st check of a day refused with 23514, constraint photo_checks_daily_limit).
--   5. private.creator_game_issue: a picture slot may also hold a checked picture's key (its shape).
--   6. public.submit_game: such a key must be the caller's own with an approved check.
--   7. public.delete_my_data(): also deletes the caller's picture checks (the bucket's copies go through
--      DELETE /api/photos, which the app calls first).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The service's secret, as a hash (the secret itself is a Pages secret, never in git or here).
-- ---------------------------------------------------------------------------------------------
create table if not exists private.photo_check_secrets (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  note text
);

comment on table private.photo_check_secrets is 'Step 37: the SHA-256 (hex) of each secret the photo check function may record verdicts with. Two rows only while rotating. Server only.';

alter table private.photo_check_secrets enable row level security;
revoke all on table private.photo_check_secrets from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The screenings.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.photo_checks (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  verdict text not null default 'pending' check (verdict in ('pending', 'approved', 'refused', 'error')),
  categories text[] not null default '{}' check (categories <@ array['sexual', 'violence', 'hate', 'child', 'people', 'uncertain']::text[]),
  model text check (model is null or char_length(model) <= 100),
  checked_at timestamptz not null default now(),
  constraint photo_checks_key check (key in ('photos/' || user_id::text || '/' || sha256 || '.webp', 'photos/' || user_id::text || '/' || sha256 || '.png'))
);

comment on table public.photo_checks is 'Step 37: one row per screening of a creator''s picture (written by record_photo_check only). key = the R2 key photos/<user>/<sha256>.<ext>; categories = what was flagged (never shown to the player).';

create index if not exists photo_checks_user_at_idx on public.photo_checks (user_id, checked_at desc);
create index if not exists photo_checks_user_key_idx on public.photo_checks (user_id, key);

alter table public.photo_checks enable row level security;
revoke all on table public.photo_checks from public, anon, authenticated;
grant select on table public.photo_checks to authenticated;

drop policy if exists "photo_checks: read own" on public.photo_checks;
create policy "photo_checks: read own" on public.photo_checks for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- 3. The knobs: steps 33 and 35's, unchanged, and the daily screening limit.
-- ---------------------------------------------------------------------------------------------
create or replace function private.moderation_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'pull_threshold' then 1          -- open reports from different players that pull a published game into review (the board: the first)
    when 'pull_threshold_proven' then 1   -- the same for a proven game: an owner decision to raise it (2 or 3) so one account cannot pull a hit
    when 'reports_per_day' then 10        -- reports one player may file in 24 hours; the next one is refused
    when 'submits_per_day' then 10        -- step 35: games one player may send for review in 24 hours; the next one is refused
    when 'photo_checks_per_day' then 20   -- step 37: pictures one player may have screened in 24 hours (each costs a model call); the next one is refused
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35 and 37): the pull threshold, the threshold for proven games, the daily report, submission and picture-check limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The recorder: only the photo check function holds a secret whose hash is listed.
-- ---------------------------------------------------------------------------------------------
create or replace function private.photo_check_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null and char_length(p_secret) >= 32
    and exists (
      select 1 from private.photo_check_secrets s
      where s.hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')), 'hex')
    )
$$;

revoke all on function private.photo_check_secret_ok(text) from public, anon, authenticated;

-- Called by the photo check function with the CALLER'S token (auth.uid() is the player) and the secret.
-- 'pending' opens a screening (an earlier final verdict on the same picture stands instead; the daily
-- limit is enforced here, before the model runs); 'approved', 'refused' or 'error' closes the newest open
-- screening of that picture. The player's profile must say adult and not deleted.
create or replace function public.record_photo_check(p_secret text, p_sha256 text, p_type text, p_verdict text, p_categories text[] default '{}', p_model text default null)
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
  select p.age_band, p.deleted_at into v_band, v_deleted from public.profiles p where p.id = v_user;
  if v_band is distinct from 'adult' or v_deleted is not null then
    raise exception 'record_photo_check: own pictures are for players of 16 and over' using errcode = '42501';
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
    insert into public.photo_checks (user_id, key, sha256, verdict, model)
    values (v_user, v_key, p_sha256, 'pending', p_model)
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

comment on function public.record_photo_check(text, text, text, text, text[], text) is 'Step 37: the photo check function records a screening (pending, then approved, refused or error) for the calling player; refused without the service''s secret; at most photo_checks_per_day a day.';

revoke all on function public.record_photo_check(text, text, text, text, text[], text) from public, anon;
grant execute on function public.record_photo_check(text, text, text, text, text[], text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. A submitted creator game: step 35's checks, and a picture slot may hold a checked picture's key.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_game_issue(p_game jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['id', 'template', 'version', 'title', 'creator', 'source', 'tags', 'length', 'assets', 'params', 'texts', 'levels'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_photo constant text := '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$';
  v_template text;
  v_shape jsonb;
  v_key text;
  v_value jsonb;
  v_rule jsonb;
  v_kind text;
  v_number numeric;
  v_level jsonb;
  v_count integer;
  v_seconds numeric := 0;
  v_speed numeric;
  v_length text;
begin
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    return 'the game is not a JSON object';
  end if;
  if octet_length(p_game::text) > 65536 then
    return 'the game is over 64 KB';
  end if;
  for v_key in select jsonb_object_keys(p_game) loop
    if not (v_key = any (v_allowed)) then
      return format('%s: not a field of a creator game (no clip, no handle mode)', v_key);
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_game -> 'id'), '') <> 'string' or (p_game ->> 'id') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'id: lower-case letters, digits and dashes, starting with a letter';
  end if;
  v_template := p_game ->> 'template';
  v_shape := private.template_shape(v_template);
  if v_shape is null then
    return format('template: unknown template %s', coalesce(v_template, '(none)'));
  end if;
  if coalesce(p_game ->> 'source', '') <> 'engine' then
    return 'source: a game made in the editor is an engine game';
  end if;
  if coalesce(p_game ->> 'version', '') !~ ('^' || (v_shape ->> 'major') || '\.[0-9]+\.[0-9]+$') then
    return format('version: made for another major version of %s', v_template);
  end if;
  if coalesce(jsonb_typeof(p_game -> 'title'), '') <> 'string' or char_length(p_game ->> 'title') not between 1 and 60 then
    return 'title: 1 to 60 characters';
  end if;

  -- Moods: at most three of the vocabulary, each once.
  if coalesce(jsonb_typeof(p_game -> 'tags'), '') <> 'array' or jsonb_array_length(p_game -> 'tags') > 3 then
    return 'tags: at most 3 moods';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'tags') loop
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or not ((v_value #>> '{}') = any (v_moods)) then
      return 'tags: a mood of the vocabulary';
    end if;
  end loop;
  if (select count(distinct t) from jsonb_array_elements_text(p_game -> 'tags') t) <> jsonb_array_length(p_game -> 'tags') then
    return 'tags: a mood is listed twice';
  end if;

  -- Pictures and sounds: the template's slots only, the required ones there, each a library path of its
  -- own slot; step 37: a picture slot may hold a checked picture's key instead (submit_game checks whose).
  if coalesce(jsonb_typeof(p_game -> 'assets'), '') <> 'object' then
    return 'assets: an object of slot paths';
  end if;
  for v_key, v_value in select * from jsonb_each(p_game -> 'assets') loop
    v_kind := v_shape -> 'assets' ->> v_key;
    if v_kind is null then
      return format('assets.%s: not a slot of %s', v_key, v_template);
    end if;
    if coalesce(jsonb_typeof(v_value), '') <> 'string'
      or not (
        (v_value #>> '{}') ~ ('^/library/' || v_template || '/' || v_key || '/[a-z][a-z0-9-]*\.' || (case v_kind when 'image' then 'svg' else 'wav' end) || '$')
        or (v_kind = 'image' and (v_value #>> '{}') ~ v_photo)
      ) then
      return format('assets.%s: not a library %s of this slot', v_key, v_kind);
    end if;
  end loop;
  for v_key in select jsonb_array_elements_text(v_shape -> 'requiredAssets') loop
    if not (p_game -> 'assets') ? v_key then
      return format('assets.%s: missing', v_key);
    end if;
  end loop;

  -- Words: the template's text slots only, within their length, the required ones there.
  if coalesce(jsonb_typeof(p_game -> 'texts'), '') <> 'object' then
    return 'texts: an object of words';
  end if;
  for v_key, v_value in select * from jsonb_each(p_game -> 'texts') loop
    if not (v_shape -> 'texts') ? v_key then
      return format('texts.%s: not a text slot of %s', v_key, v_template);
    end if;
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or char_length(v_value #>> '{}') > (v_shape -> 'texts' ->> v_key)::integer then
      return format('texts.%s: at most %s characters', v_key, v_shape -> 'texts' ->> v_key);
    end if;
  end loop;
  for v_key in select jsonb_array_elements_text(v_shape -> 'requiredTexts') loop
    if not (p_game -> 'texts') ? v_key then
      return format('texts.%s: missing', v_key);
    end if;
  end loop;

  -- Rules: the template's params only, each within its bounds and on its step, or one of its choices.
  if coalesce(jsonb_typeof(p_game -> 'params'), '') <> 'object' then
    return 'params: an object of values';
  end if;
  for v_key, v_value in select * from jsonb_each(p_game -> 'params') loop
    v_rule := v_shape -> 'params' -> v_key;
    if v_rule is null then
      return format('params.%s: not a parameter of %s', v_key, v_template);
    end if;
    if v_rule ->> 'type' = 'number' then
      if jsonb_typeof(v_value) <> 'number' then
        return format('params.%s: a number', v_key);
      end if;
      v_number := (v_value #>> '{}')::numeric;
      if v_number < (v_rule ->> 'min')::numeric or v_number > (v_rule ->> 'max')::numeric
        or abs((v_number - (v_rule ->> 'min')::numeric) / (v_rule ->> 'step')::numeric - round((v_number - (v_rule ->> 'min')::numeric) / (v_rule ->> 'step')::numeric)) > 0.000001 then
        return format('params.%s: between %s and %s in steps of %s', v_key, v_rule ->> 'min', v_rule ->> 'max', v_rule ->> 'step');
      end if;
    elsif v_rule ->> 'type' = 'boolean' then
      if jsonb_typeof(v_value) <> 'boolean' then
        return format('params.%s: true or false', v_key);
      end if;
    elsif jsonb_typeof(v_value) <> 'string' or not ((v_rule -> 'choices') ? (v_value #>> '{}')) then
      return format('params.%s: one of its choices', v_key);
    end if;
  end loop;

  -- Levels: within the bounds, each on a pattern of the template; the run they make fits the declared length.
  if coalesce(jsonb_typeof(p_game -> 'levels'), '') <> 'array' then
    return 'levels: a list';
  end if;
  v_count := jsonb_array_length(p_game -> 'levels');
  if v_count < (v_shape -> 'levels' ->> 'min')::integer or v_count > (v_shape -> 'levels' ->> 'max')::integer then
    return format('levels: between %s and %s', v_shape -> 'levels' ->> 'min', v_shape -> 'levels' ->> 'max');
  end if;
  for v_level in select jsonb_array_elements(p_game -> 'levels') loop
    if jsonb_typeof(v_level) <> 'object' or exists (select 1 from jsonb_object_keys(v_level) k where k not in ('pattern', 'seed', 'speed')) then
      return 'levels: each a pattern, with an optional seed and speed';
    end if;
    if coalesce(jsonb_typeof(v_level -> 'pattern'), '') <> 'string' or not ((v_shape -> 'patterns') ? (v_level ->> 'pattern')) then
      return format('levels: %s is not a level pattern of %s', coalesce(v_level ->> 'pattern', '(none)'), v_template);
    end if;
    if v_level ? 'seed' and (jsonb_typeof(v_level -> 'seed') <> 'number' or (v_level ->> 'seed')::numeric < 0 or (v_level ->> 'seed')::numeric <> trunc((v_level ->> 'seed')::numeric)) then
      return 'levels: a seed is a whole number from 0';
    end if;
    v_speed := 1;
    if v_level ? 'speed' then
      if jsonb_typeof(v_level -> 'speed') <> 'number' or (v_level ->> 'speed')::numeric not between 0.5 and 2 then
        return 'levels: a speed is between 0.5 and 2';
      end if;
      v_speed := (v_level ->> 'speed')::numeric;
    end if;
    v_seconds := v_seconds + (v_shape -> 'patterns' ->> (v_level ->> 'pattern'))::numeric / v_speed;
  end loop;
  v_length := p_game ->> 'length';
  if v_length is null or v_length not in ('short', 'medium') then
    return 'length: short or medium';
  end if;
  -- @sap/templates checkLength: short up to 60 s, medium over 60 and up to 300 s, refused beyond a 10 s margin.
  if (v_length = 'short' and v_seconds > 70) or (v_length = 'medium' and (v_seconds > 310 or v_seconds < 50)) then
    return format('length: declared %s, but its levels run %s s', v_length, round(v_seconds, 1));
  end if;
  return null;
end;
$$;

comment on function private.creator_game_issue(jsonb) is 'Steps 35 and 37: the first thing wrong with a submitted creator game (its template''s shape, library paths or a checked picture''s key in a picture slot, pacing), or null.';

revoke all on function private.creator_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. submit_game: step 35's, and every checked picture the game names is the caller's, approved.
-- ---------------------------------------------------------------------------------------------
create or replace function public.submit_game(p_game jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('submits_per_day')::integer;
  v_issue text;
  v_id text;
  v_template text;
  v_shape jsonb;
  v_owner uuid;
  v_status text;
  v_exists boolean;
  v_count integer;
  v_creator text;
  v_game jsonb;
  v_slot text;
  v_path text;
begin
  if v_user is null then
    raise exception 'submit_game needs a signed-in user' using errcode = '42501';
  end if;
  v_issue := private.creator_game_issue(p_game);
  if v_issue is not null then
    raise exception 'submit_game: %', v_issue using errcode = '22023';
  end if;
  -- Step 37: a checked picture is the sender's own (its key names the sender) with an approved screening.
  for v_slot, v_path in select a.key, a.value from jsonb_each_text(p_game -> 'assets') a loop
    if v_path like 'photos/%' then
      if split_part(v_path, '/', 2) <> v_user::text then
        raise exception 'submit_game: assets.%: a picture checked for another player', v_slot using errcode = '22023';
      end if;
      if not exists (select 1 from public.photo_checks c where c.user_id = v_user and c.key = v_path and c.verdict = 'approved') then
        raise exception 'submit_game: assets.%: a picture without an approved check', v_slot using errcode = '22023';
      end if;
    end if;
  end loop;
  v_id := p_game ->> 'id';
  v_template := p_game ->> 'template';
  v_shape := private.template_shape(v_template);
  -- One submission at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.submit_game:' || v_user::text, 0));
  select g.submitted_by, g.status into v_owner, v_status from public.games g where g.id = v_id for update;
  v_exists := found;
  if v_exists and (v_owner is null or v_owner <> v_user) then
    raise exception 'submit_game: the game % belongs to another player', v_id using errcode = '42501';
  end if;
  if v_exists and v_status = 'hidden' then
    raise exception 'submit_game: the game % was removed by the review', v_id using errcode = '42501';
  end if;
  select count(*) into v_count from private.game_submissions s where s.user_id = v_user and s.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'submit limit: at most % games a day per player', v_limit
      using errcode = 'check_violation', constraint = 'games_daily_limit',
        hint = 'Refused for good today: the game stays published on the creator''s device and can be sent again tomorrow.';
  end if;
  v_creator := private.creator_name(v_user, v_anonymous);
  v_game := p_game || jsonb_build_object('creator', v_creator);
  if v_exists then
    update public.games g
    set template = v_template, title = v_game ->> 'title', creator = v_creator, category = v_shape ->> 'category',
      moods = array(select jsonb_array_elements_text(v_game -> 'tags')), length = v_game ->> 'length',
      definition = v_game, preview = null, handle_mode = false, status = 'review', updated_at = pg_catalog.now()
    where g.id = v_id and g.submitted_by = v_user;
  else
    insert into public.games (id, source, template, title, creator, category, moods, length, definition, handle_mode, status, submitted_by)
    values (v_id, 'engine', v_template, v_game ->> 'title', v_creator, v_shape ->> 'category', array(select jsonb_array_elements_text(v_game -> 'tags')), v_game ->> 'length', v_game, false, 'review', v_user);
  end if;
  insert into private.game_submissions (user_id, game) values (v_user, v_id);
  return jsonb_build_object('id', v_id, 'status', 'review', 'creator', v_creator);
end;
$$;

comment on function public.submit_game(jsonb) is 'Steps 35 and 37: a creator game sent for review (signed-in users, anonymous included): checked (a checked picture must be the sender''s, approved), stored in review under the caller, the name on the card written by the server, at most submits_per_day a day.';

revoke all on function public.submit_game(jsonb) from public, anon;
grant execute on function public.submit_game(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Delete my data: step 35's, plus the caller's picture checks.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_reports integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
