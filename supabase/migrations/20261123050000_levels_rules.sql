-- v1.2 step 4 (`crlevel`): the level painter and rule cards.
--
--   1. private.template_shape: each action template's "paint" (what a painted level may hold: the kinds, the
--      grid in seconds, the first spot and how far before a level's end the last one is, the limits per level
--      and per game, whether a piece takes a lane) and "rules" (the rule cards it takes: triggers with their
--      ranges, effects with their values, the most a game holds, the cooldown's range). Mirrors @sap/templates
--      templateShape; schema.test.ts compares the last definition with the manifests. Quiz and story take none.
--   2. private.creator_game_issue: step 37's and v1.2 step 2's checks, plus a creator game's painted levels
--      (a level may carry "pieces": kinds of its template on its grid, inside the level, one per spot, within
--      the limits) and its "rules" (whole cards of the template's own triggers and effects, numbers within
--      their ranges and steps, a level card within the game's levels, a cooldown within its range and never
--      on a level card). The calm warnings (a piece a variant leaves out, spots too close to clear) are the
--      editor's, never a refusal.
--
-- open_publish, close_publish and submit_game call creator_game_issue: they take painted levels and rule cards
-- with no change; games.variant, feed_next and the seed are unchanged (painted levels and cards are data in the
-- definition, like the params). Idempotent: safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1. What each template's games may hold, its painter and its rule cards (@sap/templates templateShape).
-- ---------------------------------------------------------------------------------------------
create or replace function private.template_shape(p_template text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_template
    when 'tap-timing' then '{"category":"timing","major":"1","assets":{"hero":"image","target":"image","backdrop":"image","hit":"sound","miss":"sound","over":"sound"},"requiredAssets":["hero","target","hit"],"texts":{"title":24,"cheer":20},"requiredTexts":["title"],"params":{"bpm":{"type":"number","min":60,"max":180,"step":5},"hit-window":{"type":"number","min":60,"max":240,"step":10},"lives":{"type":"number","min":1,"max":5,"step":1},"mirror":{"type":"boolean"},"beat":{"type":"choice","choices":["pulse","ring","bounce"]},"lanes":{"type":"choice","choices":["one","two","three"]},"holds":{"type":"boolean"}},"patterns":{"steady":20,"syncopated":25,"accelerating":30},"levels":{"min":1,"max":6},"variants":[{"id":"lanes","default":"one"},{"id":"holds","default":false}],"paint":{"kinds":["note","long"],"step":0.25,"lead":1.5,"tail":0.25,"perLevel":64,"max":160,"lanes":true},"rules":{"max":8,"triggers":{"time":{"min":1,"max":300,"step":1},"score":{"min":5,"max":5000,"step":5},"level":{"min":1,"max":32,"step":1}},"effects":{"speed":["faster","slower"],"sky":["day","dusk","night"],"sounds":["chip","soft","bubble","buzz"],"boss":[]},"cooldown":{"min":5,"max":120,"step":5}}}'::jsonb
    when 'runner' then '{"category":"runner","major":"1","assets":{"runner":"image","obstacle":"image","coin":"image","ground":"image","jump":"sound","crash":"sound","pickup":"sound","over":"sound"},"requiredAssets":["runner","obstacle","jump","crash"],"texts":{"title":24,"gameover":24},"requiredTexts":["title"],"params":{"speed":{"type":"number","min":3,"max":12,"step":0.5},"gravity":{"type":"number","min":0.5,"max":2,"step":0.1},"coins":{"type":"boolean"},"theme":{"type":"choice","choices":["day","dusk","night"]},"move":{"type":"choice","choices":["jump","duck","double-jump"]},"obstacles":{"type":"choice","choices":["crates","rows","towers"]},"powerup":{"type":"choice","choices":["none","shield","magnet","slow"]}},"patterns":{"flat":20,"hills":30,"gaps":30},"levels":{"min":1,"max":8},"variants":[{"id":"move","default":"jump"},{"id":"obstacles","default":"crates"},{"id":"powerup","default":"none"}],"paint":{"kinds":["crate","row","tower","bar","gap","wide-gap","coins","shield","magnet","slow"],"step":0.5,"lead":2,"tail":0.5,"perLevel":40,"max":160,"lanes":false},"rules":{"max":8,"triggers":{"time":{"min":1,"max":300,"step":1},"score":{"min":5,"max":5000,"step":5},"coins":{"min":1,"max":100,"step":1},"level":{"min":1,"max":32,"step":1}},"effects":{"speed":["faster","slower"],"sky":["day","dusk","night"],"sounds":["chip","soft","bubble","buzz"],"boss":[],"power":["shield","magnet","slow"]},"cooldown":{"min":5,"max":120,"step":5}}}'::jsonb
    when 'flick' then '{"category":"physics","major":"1","assets":{"puck":"image","goal":"image","wall":"image","bounce":"sound","score":"sound","launch":"sound","miss":"sound","over":"sound"},"requiredAssets":["puck","goal","score"],"texts":{"title":24,"win":20},"requiredTexts":["title"],"params":{"friction":{"type":"number","min":0.01,"max":0.2,"step":0.01},"power":{"type":"number","min":1,"max":5,"step":0.5},"walls":{"type":"number","min":0,"max":6,"step":1},"tilt-assist":{"type":"boolean"},"table":{"type":"choice","choices":["felt","ice","sand"]},"moving":{"type":"boolean"},"wind":{"type":"boolean"}},"patterns":{"open":15,"corridor":20,"maze":30},"levels":{"min":1,"max":10},"variants":[{"id":"moving","default":false},{"id":"wind","default":false}],"rules":{"max":8,"triggers":{"time":{"min":1,"max":300,"step":1},"score":{"min":5,"max":5000,"step":5},"level":{"min":1,"max":32,"step":1}},"effects":{"sky":["day","dusk","night"],"sounds":["chip","soft","bubble","buzz"],"boss":[],"wind":["calm","left","right"]},"cooldown":{"min":5,"max":120,"step":5}}}'::jsonb
    when 'quiz' then '{"category":"quiz","major":"1","assets":{"backdrop":"image","host":"image","right":"sound","wrong":"sound","tick":"sound","over":"sound"},"requiredAssets":["backdrop","right"],"texts":{"title":24,"perfect":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":5,"max":25,"step":1},"lives":{"type":"number","min":0,"max":5,"step":1},"shuffle":{"type":"boolean"},"shuffle-questions":{"type":"boolean"},"layout":{"type":"choice","choices":["stack","grid"]},"style":{"type":"choice","choices":["show","paper","neon"]}},"patterns":{"quiz":60},"levels":{"min":1,"max":1},"content":{"kind":"quiz","label":"Questions","questions":{"min":2,"max":10},"answers":{"min":2,"max":4},"questionMax":100,"answerMax":32,"timer":"timer","reveal":1.5,"timerDefault":12}}'::jsonb
    when 'story' then '{"category":"story","major":"1","assets":{"outside":"image","inside":"image","night":"image","hero":"image","friend":"image","choose":"sound","good":"sound","over":"sound"},"requiredAssets":["outside","inside","night","hero","friend","choose"],"texts":{"title":24,"good-end":24,"the-end":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":0,"max":20,"step":5},"typing":{"type":"choice","choices":["type","instant"]},"frame":{"type":"choice","choices":["bubble","book","screen"]}},"patterns":{"story":60},"levels":{"min":1,"max":1},"content":{"kind":"story","label":"Scenes","scenes":{"min":3,"max":12},"choices":{"min":2,"max":3},"endings":{"min":2,"max":6},"textMax":140,"choiceMax":32,"places":["outside","inside","night"],"characters":["hero","friend"],"timer":"timer","read":8,"turn":1,"timerDefault":15}}'::jsonb
  end
$$;

comment on function private.template_shape(text) is 'Steps 35, v1.2 steps 2, 3 and 4: what a template''s games may hold (slots, texts, params, level patterns with their seconds, bounds, a text template''s content limits, the variants with their defaults, the painter''s kinds, grid and limits, the rule cards'' triggers, effects and count); null for an unknown template. Mirrors @sap/templates templateShape.';

revoke all on function private.template_shape(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. A creator game: the checks of before, plus its painted levels and its rule cards.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_game_issue(p_game jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['id', 'template', 'version', 'title', 'creator', 'source', 'tags', 'length', 'assets', 'params', 'texts', 'levels', 'content', 'rules'];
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
  v_paint jsonb;
  v_piece jsonb;
  v_at numeric;
  v_step numeric;
  v_first numeric;
  v_last numeric;
  v_pieces integer := 0;
  v_spots text[];
  v_rules jsonb;
  v_card jsonb;
  v_range jsonb;
  v_values jsonb;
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
    if jsonb_typeof(v_level) <> 'object' or exists (select 1 from jsonb_object_keys(v_level) k where k not in ('pattern', 'seed', 'speed', 'pieces')) then
      return 'levels: each a pattern, with an optional seed, speed and painted things';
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
    -- v1.2 step 4: a painted level: the template's kinds on its grid, inside the level, one per spot, within the limits.
    if v_level ? 'pieces' then
      v_paint := v_shape -> 'paint';
      if v_paint is null then
        return format('levels: %s has no painted levels', v_template);
      end if;
      if jsonb_typeof(v_level -> 'pieces') <> 'array' or jsonb_array_length(v_level -> 'pieces') > (v_paint ->> 'perLevel')::integer then
        return format('levels: at most %s painted things in a level', v_paint ->> 'perLevel');
      end if;
      v_pieces := v_pieces + jsonb_array_length(v_level -> 'pieces');
      v_step := (v_paint ->> 'step')::numeric;
      v_first := ceil((v_paint ->> 'lead')::numeric / v_step - 0.000001) * v_step;
      v_last := floor(((v_shape -> 'patterns' ->> (v_level ->> 'pattern'))::numeric / v_speed - (v_paint ->> 'tail')::numeric) / v_step + 0.000001) * v_step;
      v_spots := array[]::text[];
      for v_piece in select jsonb_array_elements(v_level -> 'pieces') loop
        if jsonb_typeof(v_piece) <> 'object' or exists (select 1 from jsonb_object_keys(v_piece) k where k not in ('at', 'kind', 'lane')) then
          return 'levels: a painted thing is a spot, a kind and maybe a lane';
        end if;
        if coalesce(jsonb_typeof(v_piece -> 'kind'), '') <> 'string' or not ((v_paint -> 'kinds') ? (v_piece ->> 'kind')) then
          return format('levels: %s is not a thing a %s level holds', coalesce(v_piece ->> 'kind', '(none)'), v_template);
        end if;
        if coalesce(jsonb_typeof(v_piece -> 'at'), '') <> 'number' then
          return 'levels: a painted spot is a number of seconds';
        end if;
        v_at := (v_piece ->> 'at')::numeric;
        if abs(v_at / v_step - round(v_at / v_step)) > 0.000001 or v_at < v_first - 0.000001 or v_at > v_last + 0.000001 then
          return format('levels: a painted spot is on the %s s grid, from %s s to %s s', v_step, v_first, v_last);
        end if;
        if v_piece ? 'lane' and (not coalesce((v_paint ->> 'lanes')::boolean, false) or jsonb_typeof(v_piece -> 'lane') <> 'number' or (v_piece ->> 'lane')::numeric not in (0, 1, 2)) then
          return 'levels: a lane is 0, 1 or 2, on a template with lanes';
        end if;
        v_key := round(v_at, 4)::text || ':' || coalesce(v_piece ->> 'lane', '0');
        if v_key = any (v_spots) then
          return 'levels: two painted things on one spot';
        end if;
        v_spots := v_spots || v_key;
      end loop;
    end if;
    v_seconds := v_seconds + (v_shape -> 'patterns' ->> (v_level ->> 'pattern'))::numeric / v_speed;
  end loop;
  if v_shape ? 'paint' and v_pieces > (v_shape -> 'paint' ->> 'max')::integer then
    return format('levels: at most %s painted things in a game', v_shape -> 'paint' ->> 'max');
  end if;

  -- v1.2 step 4: rule cards: whole cards of the template's own triggers and effects, within their ranges.
  if p_game ? 'rules' then
    v_rules := v_shape -> 'rules';
    if v_rules is null then
      return format('rules: %s takes no rule cards', v_template);
    end if;
    if jsonb_typeof(p_game -> 'rules') <> 'array' or jsonb_array_length(p_game -> 'rules') > (v_rules ->> 'max')::integer then
      return format('rules: at most %s rule cards', v_rules ->> 'max');
    end if;
    for v_card in select jsonb_array_elements(p_game -> 'rules') loop
      if jsonb_typeof(v_card) <> 'object' or exists (select 1 from jsonb_object_keys(v_card) k where k not in ('when', 'value', 'effect', 'to', 'cooldown')) then
        return 'rules: a card is a trigger, its number, an effect, maybe its value and a cooldown';
      end if;
      v_range := case when jsonb_typeof(v_card -> 'when') = 'string' then v_rules -> 'triggers' -> (v_card ->> 'when') end;
      if v_range is null then
        return format('rules: %s is not a trigger of %s', coalesce(v_card ->> 'when', '(none)'), v_template);
      end if;
      if coalesce(jsonb_typeof(v_card -> 'value'), '') <> 'number' then
        return 'rules: a card waits for a number';
      end if;
      v_number := (v_card ->> 'value')::numeric;
      if v_number < (v_range ->> 'min')::numeric or v_number > (v_range ->> 'max')::numeric
        or abs((v_number - (v_range ->> 'min')::numeric) / (v_range ->> 'step')::numeric - round((v_number - (v_range ->> 'min')::numeric) / (v_range ->> 'step')::numeric)) > 0.000001 then
        return format('rules: a %s card waits for %s to %s, in steps of %s', v_card ->> 'when', v_range ->> 'min', v_range ->> 'max', v_range ->> 'step');
      end if;
      if v_card ->> 'when' = 'level' and v_number > v_count then
        return format('rules: level %s, but the game has %s', v_number, v_count);
      end if;
      v_values := case when jsonb_typeof(v_card -> 'effect') = 'string' then v_rules -> 'effects' -> (v_card ->> 'effect') end;
      if v_values is null then
        return format('rules: %s is not an effect of %s', coalesce(v_card ->> 'effect', '(none)'), v_template);
      end if;
      if jsonb_array_length(v_values) = 0 then
        if v_card ? 'to' then
          return format('rules: %s takes no value', v_card ->> 'effect');
        end if;
      elsif coalesce(jsonb_typeof(v_card -> 'to'), '') <> 'string' or not (v_values ? (v_card ->> 'to')) then
        return format('rules: %s is one of %s', v_card ->> 'effect', v_values::text);
      end if;
      if v_card ? 'cooldown' and (v_card ->> 'when' = 'level' or jsonb_typeof(v_card -> 'cooldown') <> 'number'
        or (v_card ->> 'cooldown')::numeric < (v_rules -> 'cooldown' ->> 'min')::numeric or (v_card ->> 'cooldown')::numeric > (v_rules -> 'cooldown' ->> 'max')::numeric
        or mod((v_card ->> 'cooldown')::numeric, (v_rules -> 'cooldown' ->> 'step')::numeric) <> 0) then
        return format('rules: a cooldown is %s to %s s in steps of %s, never on a level card', v_rules -> 'cooldown' ->> 'min', v_rules -> 'cooldown' ->> 'max', v_rules -> 'cooldown' ->> 'step');
      end if;
    end loop;
  end if;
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

comment on function private.creator_game_issue(jsonb) is 'Steps 35, 37, v1.2 steps 2 and 4: the first thing wrong with a submitted creator game (its template''s shape, library paths or a checked picture''s key in a picture slot, a text template''s content, painted levels, rule cards, pacing), or null.';

revoke all on function private.creator_game_issue(jsonb) from public, anon, authenticated;
