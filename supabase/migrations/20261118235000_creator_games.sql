-- Step 35 (engmakr): games made in the editor, sent for review. See docs/supabase.md "Creator games"
-- and docs/safety.md "Creator games".
--
-- A creator publishes a game in the app: it joins THAT device's feed at once, and the app sends it here
-- with public.submit_game(p_game). The server checks the game's shape as far as SQL can (its template's
-- slots, texts, params, level patterns and bounds, the pacing against the declared length, library paths
-- only, no clip, no handle mode, at most 64 KB), writes the name on the card itself (an account's first
-- name, else "a guest"), and stores it in public.games with status 'review' under the caller
-- (games.submitted_by). Published for everyone stays the owner's manual step (private.publish_game, or
-- step 33's private.restore_game) until image screening (step 37) and the preview recorder for creator
-- games exist: feed_next deals published games only, so a game in review reaches no other player.
--
--   1. games.submitted_by, and private.game_submissions (one row per call: the daily limit counts them).
--   2. private.moderation_setting with step 35's knob submits_per_day (10); step 33's three unchanged.
--   3. private.template_shape(template): mirrors @sap/templates templateShape (a unit test keeps them equal).
--   4. private.creator_game_issue(game): the first thing wrong with a submitted game, or null.
--   5. private.creator_name(user, anonymous): the name on the card.
--   6. public.submit_game(p_game), public.my_games(), public.withdraw_game(p_id): signed-in users,
--      anonymous ones included.
--   7. private.publish_game(id, note): the owner publishes a submitted game (SQL editor only), logged.
--   8. public.delete_my_data(): also deletes the caller's submitted games and submission rows.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. Who sent a game, and every submission.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists submitted_by uuid references public.profiles (id) on delete set null;

comment on column public.games.submitted_by is 'Step 35: the signed-in user (anonymous included) who sent this creator game with submit_game; null for the catalog''s games.';

create index if not exists games_submitted_by_idx on public.games (submitted_by) where submitted_by is not null;

create table if not exists private.game_submissions (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  game text not null,
  at timestamptz not null default now()
);

comment on table private.game_submissions is 'Step 35: one row per submit_game call (the daily limit counts them). Server only.';

create index if not exists game_submissions_user_at_idx on private.game_submissions (user_id, at desc);

alter table private.game_submissions enable row level security;
revoke all on table private.game_submissions from public, anon, authenticated;

-- The moderation log learns two actions: a creator's withdraw and the owner's publish.
alter table private.moderation_log drop constraint if exists moderation_log_action_check;
alter table private.moderation_log add constraint moderation_log_action_check check (action in ('pull', 'restore', 'remove', 'publish', 'withdraw'));

-- ---------------------------------------------------------------------------------------------
-- 2. The knobs: step 33's three, unchanged, and the daily submission limit.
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
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33 and 35): the pull threshold, the threshold for proven games, the daily report limit, the daily submission limit. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. What each template's games may hold (@sap/templates templateShape; schema.test.ts compares).
-- ---------------------------------------------------------------------------------------------
create or replace function private.template_shape(p_template text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_template
    when 'tap-timing' then '{"category":"timing","major":"1","assets":{"hero":"image","target":"image","backdrop":"image","hit":"sound","miss":"sound","over":"sound"},"requiredAssets":["hero","target","hit"],"texts":{"title":24,"cheer":20},"requiredTexts":["title"],"params":{"bpm":{"type":"number","min":60,"max":180,"step":5},"hit-window":{"type":"number","min":60,"max":240,"step":10},"lives":{"type":"number","min":1,"max":5,"step":1},"mirror":{"type":"boolean"},"beat":{"type":"choice","choices":["pulse","ring","bounce"]}},"patterns":{"steady":20,"syncopated":25,"accelerating":30},"levels":{"min":1,"max":6}}'::jsonb
    when 'runner' then '{"category":"runner","major":"1","assets":{"runner":"image","obstacle":"image","coin":"image","ground":"image","jump":"sound","crash":"sound","pickup":"sound","over":"sound"},"requiredAssets":["runner","obstacle","jump","crash"],"texts":{"title":24,"gameover":24},"requiredTexts":["title"],"params":{"speed":{"type":"number","min":3,"max":12,"step":0.5},"gravity":{"type":"number","min":0.5,"max":2,"step":0.1},"coins":{"type":"boolean"},"theme":{"type":"choice","choices":["day","dusk","night"]}},"patterns":{"flat":20,"hills":30,"gaps":30},"levels":{"min":1,"max":8}}'::jsonb
    when 'flick' then '{"category":"physics","major":"1","assets":{"puck":"image","goal":"image","wall":"image","bounce":"sound","score":"sound","launch":"sound","miss":"sound","over":"sound"},"requiredAssets":["puck","goal","score"],"texts":{"title":24,"win":20},"requiredTexts":["title"],"params":{"friction":{"type":"number","min":0.01,"max":0.2,"step":0.01},"power":{"type":"number","min":1,"max":5,"step":0.5},"walls":{"type":"number","min":0,"max":6,"step":1},"tilt-assist":{"type":"boolean"},"table":{"type":"choice","choices":["felt","ice","sand"]}},"patterns":{"open":15,"corridor":20,"maze":30},"levels":{"min":1,"max":10}}'::jsonb
  end
$$;

comment on function private.template_shape(text) is 'Step 35: what a template''s games may hold (slots, texts, params, level patterns with their seconds, bounds); null for an unknown template. Mirrors @sap/templates templateShape.';

revoke all on function private.template_shape(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The first thing wrong with a submitted creator game, or null (as far as SQL can check it: the
--    engine's own validator runs again in every game frame).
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

  -- Pictures and sounds: the template's slots only, the required ones there, each a library path of its own slot.
  if coalesce(jsonb_typeof(p_game -> 'assets'), '') <> 'object' then
    return 'assets: an object of slot paths';
  end if;
  for v_key, v_value in select * from jsonb_each(p_game -> 'assets') loop
    v_kind := v_shape -> 'assets' ->> v_key;
    if v_kind is null then
      return format('assets.%s: not a slot of %s', v_key, v_template);
    end if;
    if coalesce(jsonb_typeof(v_value), '') <> 'string'
      or (v_value #>> '{}') !~ ('^/library/' || v_template || '/' || v_key || '/[a-z][a-z0-9-]*\.' || (case v_kind when 'image' then 'svg' else 'wav' end) || '$') then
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

comment on function private.creator_game_issue(jsonb) is 'Step 35: the first thing wrong with a submitted creator game (its template''s shape, library paths, pacing), or null.';

revoke all on function private.creator_game_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The name on the card: an account's first name (Google's given name, else the first word of the
--    full name; never an email), else "a guest". Never what the client typed.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_name(p_user uuid, p_anonymous boolean)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
  v_name text;
begin
  if p_anonymous then
    return 'a guest';
  end if;
  select u.raw_user_meta_data into v_meta from auth.users u where u.id = p_user;
  v_name := nullif(btrim(coalesce(v_meta ->> 'given_name', '')), '');
  if v_name is null then
    v_name := nullif(split_part(btrim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name', '')), ' ', 1), '');
  end if;
  v_name := btrim(regexp_replace(coalesce(v_name, ''), '[[:cntrl:]]', '', 'g'));
  if v_name = '' or position('@' in v_name) > 0 then
    return 'a guest';
  end if;
  return left(v_name, 40);
end;
$$;

revoke all on function private.creator_name(uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The creator's calls.
-- ---------------------------------------------------------------------------------------------

-- Sends a game for review: checked, stored in review under the caller (a new game, or the caller's own
-- game again: an edit of a published game goes back to review), at most submits_per_day a day.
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
begin
  if v_user is null then
    raise exception 'submit_game needs a signed-in user' using errcode = '42501';
  end if;
  v_issue := private.creator_game_issue(p_game);
  if v_issue is not null then
    raise exception 'submit_game: %', v_issue using errcode = '22023';
  end if;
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

comment on function public.submit_game(jsonb) is 'Step 35: a creator game sent for review (signed-in users, anonymous included): checked, stored in review under the caller, the name on the card written by the server, at most submits_per_day a day.';

revoke all on function public.submit_game(jsonb) from public, anon;
grant execute on function public.submit_game(jsonb) to authenticated;

-- The caller's submitted games and where each stands (the client cannot read games in review).
create or replace function public.my_games()
returns table (id text, status text, title text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.status, g.title, g.updated_at
  from public.games g
  where g.submitted_by = (select auth.uid())
  order by g.updated_at desc
$$;

comment on function public.my_games() is 'Step 35: the caller''s submitted games with their status (review, published, hidden).';

revoke all on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;

-- The caller takes back a game still in review (published or removed games stay: the review's).
create or replace function public.withdraw_game(p_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows integer;
begin
  if v_user is null then
    raise exception 'withdraw_game needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.games g where g.id = p_id and g.submitted_by = v_user and g.status = 'review';
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
    values (p_id, 'withdraw', 'review', 'withdrawn', 0, 'creator');
  end if;
  return v_rows > 0;
end;
$$;

comment on function public.withdraw_game(text) is 'Step 35: the caller takes back its own game while it is in review (npm run check:supabase cleans up with it).';

revoke all on function public.withdraw_game(text) from public, anon;
grant execute on function public.withdraw_game(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The owner publishes a submitted game for everyone (SQL editor only; docs/safety.md "Creator games").
-- ---------------------------------------------------------------------------------------------
create or replace function private.publish_game(p_game text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_by uuid;
begin
  select g.status, g.submitted_by into v_from, v_by from public.games g where g.id = p_game for update;
  if not found then
    raise exception 'publish_game: no game %', p_game using errcode = 'P0002';
  end if;
  if v_by is null then
    raise exception 'publish_game: % is not a creator game (catalog games come from supabase/seed/games.sql)', p_game using errcode = '22023';
  end if;
  update public.games g set status = 'published', updated_at = pg_catalog.now() where g.id = p_game;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (p_game, 'publish', v_from, 'published', 0, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('game', p_game, 'action', 'publish', 'from', v_from, 'to', 'published');
end;
$$;

revoke all on function private.publish_game(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: step 27's, plus the caller's submitted games and submission rows.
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
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
