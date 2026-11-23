-- v1.2 step 2 (`crtmpl2`): two text-driven templates, Quiz and Choice story.
--
--   1. public.games.category: the two new categories (quiz, story; @sap/shared CATEGORIES appends them).
--   2. private.template_shape: the quiz and story shapes, each with its "content" limits (mirrors
--      @sap/templates templateShape; schema.test.ts compares the last definition with the manifests).
--   3. private.creator_game_issue: step 37's checks, plus a creator game's "content" (a quiz's questions with
--      2 to 4 answers and one right answer; a story's scenes with their places, characters, words, choices
--      that lead to scenes of the story, and enough endings, one good) within its template's limits. A
--      template without content refuses the field. The graph's reachability (every scene reached, every
--      path able to end) is checked by the bundled validator in the publish Function before open_publish,
--      and again on every device before a creator game plays; SQL does not repeat it.
--
-- The text templates pace by their content, not by levels: each has one placeholder level of 60 s, which the
-- level-based length check above accepts as short or medium; the content's pacing is the validator's.
-- open_publish, close_publish and submit_game call creator_game_issue: they take quiz and story games with no
-- change. The ranker needs none either: its variety key is the template (private.order_key), so quiz and story
-- are two more keys for the opening's round and the no-two-alike spread, and new games are trial games for the
-- exploration slot. Idempotent: safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1. The categories.
-- ---------------------------------------------------------------------------------------------
alter table public.games drop constraint if exists games_category_check;
alter table public.games add constraint games_category_check check (category in ('timing', 'runner', 'physics', 'quiz', 'story'));

-- ---------------------------------------------------------------------------------------------
-- 2. What each template's games may hold (@sap/templates templateShape; schema.test.ts compares).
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
    when 'quiz' then '{"category":"quiz","major":"1","assets":{"backdrop":"image","host":"image","right":"sound","wrong":"sound","tick":"sound","over":"sound"},"requiredAssets":["backdrop","right"],"texts":{"title":24,"perfect":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":5,"max":25,"step":1},"lives":{"type":"number","min":0,"max":5,"step":1},"shuffle":{"type":"boolean"},"shuffle-questions":{"type":"boolean"},"layout":{"type":"choice","choices":["stack","grid"]},"style":{"type":"choice","choices":["show","paper","neon"]}},"patterns":{"quiz":60},"levels":{"min":1,"max":1},"content":{"kind":"quiz","label":"Questions","questions":{"min":2,"max":10},"answers":{"min":2,"max":4},"questionMax":100,"answerMax":32,"timer":"timer","reveal":1.5,"timerDefault":12}}'::jsonb
    when 'story' then '{"category":"story","major":"1","assets":{"outside":"image","inside":"image","night":"image","hero":"image","friend":"image","choose":"sound","good":"sound","over":"sound"},"requiredAssets":["outside","inside","night","hero","friend","choose"],"texts":{"title":24,"good-end":24,"the-end":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":0,"max":20,"step":5},"typing":{"type":"choice","choices":["type","instant"]},"frame":{"type":"choice","choices":["bubble","book","screen"]}},"patterns":{"story":60},"levels":{"min":1,"max":1},"content":{"kind":"story","label":"Scenes","scenes":{"min":3,"max":12},"choices":{"min":2,"max":3},"endings":{"min":2,"max":6},"textMax":140,"choiceMax":32,"places":["outside","inside","night"],"characters":["hero","friend"],"timer":"timer","read":8,"turn":1,"timerDefault":15}}'::jsonb
  end
$$;

comment on function private.template_shape(text) is 'Steps 35 and v1.2 step 2: what a template''s games may hold (slots, texts, params, level patterns with their seconds, bounds, a text template''s content limits); null for an unknown template. Mirrors @sap/templates templateShape.';

revoke all on function private.template_shape(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. A creator game: step 37's checks and its content.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_game_issue(p_game jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['id', 'template', 'version', 'title', 'creator', 'source', 'tags', 'length', 'assets', 'params', 'texts', 'levels', 'content'];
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
  v_spec jsonb;
  v_content jsonb;
  v_item jsonb;
  v_choice jsonb;
  v_answers integer;
  v_ids text[];
  v_endings integer := 0;
  v_good integer := 0;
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

  -- v1.2 step 2: a text template's content (a quiz's questions, a story's scenes) within its template's limits
  -- (template_shape's "content"); the story graph's reachability is the bundled validator's (the Function runs
  -- validateCreatorGame before open_publish), so here: every choice leads to a scene that exists, enough endings,
  -- one of them good.
  v_spec := v_shape -> 'content';
  if v_spec is null then
    if p_game ? 'content' then
      return 'content: this template takes no content';
    end if;
  else
    v_content := p_game -> 'content';
    if v_content is null or jsonb_typeof(v_content) <> 'object' or coalesce(v_content ->> 'kind', '') <> (v_spec ->> 'kind') then
      return format('content: a %s', v_spec ->> 'kind');
    end if;
    if v_spec ->> 'kind' = 'quiz' then
      if exists (select 1 from jsonb_object_keys(v_content) k where k not in ('kind', 'questions')) or coalesce(jsonb_typeof(v_content -> 'questions'), '') <> 'array' then
        return 'content: a quiz is a list of questions';
      end if;
      v_count := jsonb_array_length(v_content -> 'questions');
      if v_count < (v_spec #>> '{questions,min}')::integer or v_count > (v_spec #>> '{questions,max}')::integer then
        return format('content.questions: between %s and %s', v_spec #>> '{questions,min}', v_spec #>> '{questions,max}');
      end if;
      for v_item in select jsonb_array_elements(v_content -> 'questions') loop
        if jsonb_typeof(v_item) <> 'object' or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('text', 'answers', 'correct')) then
          return 'content.questions: each a text, its answers and the right one';
        end if;
        if coalesce(jsonb_typeof(v_item -> 'text'), '') <> 'string' or btrim(v_item ->> 'text') = '' or char_length(v_item ->> 'text') > (v_spec ->> 'questionMax')::integer then
          return format('content.questions: a question of 1 to %s characters', v_spec ->> 'questionMax');
        end if;
        if coalesce(jsonb_typeof(v_item -> 'answers'), '') <> 'array' then
          return 'content.questions: the answers are a list';
        end if;
        v_answers := jsonb_array_length(v_item -> 'answers');
        if v_answers < (v_spec #>> '{answers,min}')::integer or v_answers > (v_spec #>> '{answers,max}')::integer then
          return format('content.questions: between %s and %s answers', v_spec #>> '{answers,min}', v_spec #>> '{answers,max}');
        end if;
        for v_value in select jsonb_array_elements(v_item -> 'answers') loop
          if coalesce(jsonb_typeof(v_value), '') <> 'string' or btrim(v_value #>> '{}') = '' or char_length(v_value #>> '{}') > (v_spec ->> 'answerMax')::integer then
            return format('content.questions: an answer of 1 to %s characters', v_spec ->> 'answerMax');
          end if;
        end loop;
        if coalesce(jsonb_typeof(v_item -> 'correct'), '') <> 'number' or (v_item ->> 'correct')::numeric <> trunc((v_item ->> 'correct')::numeric)
          or (v_item ->> 'correct')::numeric < 0 or (v_item ->> 'correct')::numeric >= v_answers then
          return 'content.questions: the right answer is one of its answers';
        end if;
      end loop;
    else
      if exists (select 1 from jsonb_object_keys(v_content) k where k not in ('kind', 'scenes')) or coalesce(jsonb_typeof(v_content -> 'scenes'), '') <> 'array' then
        return 'content: a story is a list of scenes';
      end if;
      v_count := jsonb_array_length(v_content -> 'scenes');
      if v_count < (v_spec #>> '{scenes,min}')::integer or v_count > (v_spec #>> '{scenes,max}')::integer then
        return format('content.scenes: between %s and %s', v_spec #>> '{scenes,min}', v_spec #>> '{scenes,max}');
      end if;
      select array_agg(case when jsonb_typeof(e.v) = 'object' then e.v ->> 'id' end) into v_ids from jsonb_array_elements(v_content -> 'scenes') as e(v);
      if exists (select 1 from unnest(v_ids) i where i is null or i !~ '^[a-z][a-z0-9-]{0,15}$') or (select count(distinct i) from unnest(v_ids) i) <> v_count then
        return 'content.scenes: each scene a different id (lower-case letters, digits and dashes)';
      end if;
      for v_item in select jsonb_array_elements(v_content -> 'scenes') loop
        if exists (select 1 from jsonb_object_keys(v_item) k where k not in ('id', 'place', 'who', 'text', 'choices', 'ending')) then
          return 'content.scenes: each an id, a place, an optional character, its words, and choices or an ending';
        end if;
        if coalesce(jsonb_typeof(v_item -> 'place'), '') <> 'string' or not ((v_spec -> 'places') ? (v_item ->> 'place')) then
          return format('content.scenes: %s is not a place of %s', coalesce(v_item ->> 'place', '(none)'), v_template);
        end if;
        if v_item ? 'who' and (coalesce(jsonb_typeof(v_item -> 'who'), '') <> 'string' or not ((v_spec -> 'characters') ? (v_item ->> 'who'))) then
          return format('content.scenes: %s is not a character of %s', coalesce(v_item ->> 'who', '(none)'), v_template);
        end if;
        if coalesce(jsonb_typeof(v_item -> 'text'), '') <> 'string' or btrim(v_item ->> 'text') = '' or char_length(v_item ->> 'text') > (v_spec ->> 'textMax')::integer then
          return format('content.scenes: the words of a scene are 1 to %s characters', v_spec ->> 'textMax');
        end if;
        if v_item ? 'ending' then
          if coalesce(v_item ->> 'ending', '') not in ('good', 'other') then
            return 'content.scenes: an ending is good or other';
          end if;
          if v_item ? 'choices' and (jsonb_typeof(v_item -> 'choices') <> 'array' or jsonb_array_length(v_item -> 'choices') > 0) then
            return 'content.scenes: an ending has no choices';
          end if;
          v_endings := v_endings + 1;
          if v_item ->> 'ending' = 'good' then
            v_good := v_good + 1;
          end if;
        else
          if coalesce(jsonb_typeof(v_item -> 'choices'), '') <> 'array'
            or jsonb_array_length(v_item -> 'choices') < (v_spec #>> '{choices,min}')::integer or jsonb_array_length(v_item -> 'choices') > (v_spec #>> '{choices,max}')::integer then
            return format('content.scenes: between %s and %s choices, or an ending', v_spec #>> '{choices,min}', v_spec #>> '{choices,max}');
          end if;
          for v_choice in select jsonb_array_elements(v_item -> 'choices') loop
            if jsonb_typeof(v_choice) <> 'object' or exists (select 1 from jsonb_object_keys(v_choice) k where k not in ('text', 'to')) then
              return 'content.scenes: a choice is its words and the scene it leads to';
            end if;
            if coalesce(jsonb_typeof(v_choice -> 'text'), '') <> 'string' or btrim(v_choice ->> 'text') = '' or char_length(v_choice ->> 'text') > (v_spec ->> 'choiceMax')::integer then
              return format('content.scenes: a choice of 1 to %s characters', v_spec ->> 'choiceMax');
            end if;
            if coalesce(jsonb_typeof(v_choice -> 'to'), '') <> 'string' or not ((v_choice ->> 'to') = any (v_ids)) then
              return format('content.scenes: a choice leads to %s, not a scene of the story', coalesce(v_choice ->> 'to', '(none)'));
            end if;
          end loop;
        end if;
      end loop;
      if v_endings < (v_spec #>> '{endings,min}')::integer or v_endings > (v_spec #>> '{endings,max}')::integer then
        return format('content.scenes: between %s and %s endings', v_spec #>> '{endings,min}', v_spec #>> '{endings,max}');
      end if;
      if v_good < 1 then
        return 'content.scenes: one ending at least is good';
      end if;
    end if;
  end if;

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

comment on function private.creator_game_issue(jsonb) is 'Steps 35, 37 and v1.2 step 2: the first thing wrong with a submitted creator game (its template''s shape, library paths or a checked picture''s key in a picture slot, a text template''s content, pacing), or null.';

revoke all on function private.creator_game_issue(jsonb) from public, anon, authenticated;
