-- v1.2 step 2: the text templates, Quiz and Choice story (template_shape, creator_game_issue's content checks,
-- the games categories, the catalog mirror). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko)
-- after the migrations and supabase/seed/games.sql. Never on prod.
--
-- One DO block, as the editor's admin (the private functions are not granted to clients): the shapes know quiz
-- and story with their content limits; a valid quiz and a valid story pass creator_game_issue; content on an
-- action template, a quiz without content or with one question, an answer too long, a right answer that is not
-- one of the answers, a story choice to a scene that is not there, a story without a good ending, an ending with
-- choices, a place or a character the template lacks, and an unknown key in a scene are each refused; the games
-- table takes the quiz and story categories (and refuses another); the catalog mirror holds the six house games
-- of the text templates, published. The block ALWAYS ends with an error on purpose, so nothing it made is kept:
-- the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  passed text[] := '{}';
  v_issue text;
  v_quiz jsonb := '{"id":"c-sqlquiz001","template":"quiz","version":"1.0.0","title":"Space Quiz","creator":"Ana","source":"engine","tags":["brainy"],"length":"short","assets":{"backdrop":"/library/quiz/backdrop/neon.svg","right":"/library/quiz/right/chip.wav"},"params":{"timer":10},"texts":{"title":"Space Quiz"},"levels":[{"pattern":"quiz","seed":1}],"content":{"kind":"quiz","questions":[{"text":"Which planet is red?","answers":["Mars","Venus"],"correct":0},{"text":"Which planet has rings?","answers":["Mercury","Saturn","Venus"],"correct":1}]}}';
  v_story jsonb := '{"id":"c-sqlstory01","template":"story","version":"1.0.0","title":"The Key","creator":"Ana","source":"engine","tags":["chill"],"length":"short","assets":{"outside":"/library/story/outside/beach.svg","inside":"/library/story/inside/beach.svg","night":"/library/story/night/beach.svg","hero":"/library/story/hero/beach.svg","friend":"/library/story/friend/beach.svg","choose":"/library/story/choose/soft.wav"},"params":{"timer":10},"texts":{"title":"The Key"},"levels":[{"pattern":"story","seed":1}],"content":{"kind":"story","scenes":[{"id":"s1","place":"outside","who":"hero","text":"A key on the sand.","choices":[{"text":"Take it","to":"s2"},{"text":"Leave it","to":"s3"}]},{"id":"s2","place":"inside","text":"It opens a door.","ending":"good"},{"id":"s3","place":"night","text":"The tide takes it.","ending":"other"}]}}';
  v_runner jsonb := '{"id":"c-sqlrun0001","template":"runner","version":"1.1.0","title":"Ice Dash","creator":"Ana","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{},"texts":{"title":"Ice Dash"},"levels":[{"pattern":"flat","seed":1}]}';
  v_case record;
  v_count integer;
begin
  -- 1. The shapes.
  if private.template_shape('quiz') #>> '{content,kind}' is distinct from 'quiz' or private.template_shape('story') #>> '{content,kind}' is distinct from 'story'
    or private.template_shape('quiz') ->> 'category' <> 'quiz' or private.template_shape('runner') ? 'content' then
    raise exception 'FAIL: template_shape: %, %', private.template_shape('quiz'), private.template_shape('story');
  end if;
  passed := passed || 'template_shape knows quiz and story with their content limits (and none for the action templates)'::text;

  -- 2. Valid games pass.
  v_issue := coalesce(private.creator_game_issue(v_quiz), private.creator_game_issue(v_story), private.creator_game_issue(v_runner));
  if v_issue is not null then raise exception 'FAIL: a valid quiz, story or runner game was refused: %', v_issue; end if;
  passed := passed || 'a valid quiz, story and runner game pass creator_game_issue'::text;

  -- 3. Each broken one is refused, with its reason.
  for v_case in
    select * from (values
      ('content on a runner game', jsonb_set(v_runner, '{content}', v_quiz -> 'content'), 'content:'),
      ('a quiz without content', v_quiz - 'content', 'content:'),
      ('a quiz of one question', jsonb_set(v_quiz, '{content,questions}', jsonb_build_array(v_quiz #> '{content,questions,0}')), 'content.questions: between'),
      ('an answer over 32 characters', jsonb_set(v_quiz, '{content,questions,0,answers,1}', to_jsonb(repeat('x', 33))), 'an answer of 1 to 32'),
      ('a blank question', jsonb_set(v_quiz, '{content,questions,1,text}', '"  "'), 'a question of 1 to 100'),
      ('a right answer past the answers', jsonb_set(v_quiz, '{content,questions,0,correct}', '2'), 'the right answer is one of its answers'),
      ('a story choice to a scene that is not there', jsonb_set(v_story, '{content,scenes,0,choices,1,to}', '"s9"'), 'not a scene of the story'),
      ('a story without a good ending', jsonb_set(v_story, '{content,scenes,1,ending}', '"other"'), 'one ending at least is good'),
      ('an ending with choices', jsonb_set(v_story, '{content,scenes,2,choices}', v_story #> '{content,scenes,0,choices}'), 'an ending has no choices'),
      ('a place the template lacks', jsonb_set(v_story, '{content,scenes,1,place}', '"moon"'), 'is not a place of story'),
      ('a character the template lacks', jsonb_set(v_story, '{content,scenes,0,who}', '"dragon"'), 'is not a character of story'),
      ('an unknown key in a scene', jsonb_set(v_story, '{content,scenes,0,script}', '"alert(1)"'), 'each an id, a place'),
      ('two scenes with one id', jsonb_set(v_story, '{content,scenes,2,id}', '"s2"'), 'each scene a different id'),
      ('one ending only', jsonb_set(jsonb_set(v_story, '{content,scenes,2}', (v_story #> '{content,scenes,0}') || '{"id":"s3"}'), '{content,scenes,0,choices,1,to}', '"s2"'), 'between 2 and 6 endings')
    ) as t(what, game, expected)
  loop
    v_issue := private.creator_game_issue(v_case.game);
    if v_issue is null or position(v_case.expected in v_issue) = 0 then
      raise exception 'FAIL: %: expected "%", got %', v_case.what, v_case.expected, coalesce(v_issue, 'nothing');
    end if;
  end loop;
  passed := passed || 'content on an action template, a missing or broken quiz, a broken story (a missing scene, no good ending, an ending with choices, an unknown place, character or key, a repeated id, one ending) are refused'::text;

  -- 4. The categories.
  insert into public.games (id, source, template, title, creator, category, length, definition, status)
  values ('sqltest-quiz', 'engine', 'quiz', 'Q', 'T', 'quiz', 'short', v_quiz, 'review'), ('sqltest-story', 'engine', 'story', 'S', 'T', 'story', 'short', v_story, 'review');
  begin
    insert into public.games (id, source, template, title, creator, category, length, definition, status) values ('sqltest-puzzle', 'engine', 'quiz', 'P', 'T', 'puzzle', 'short', v_quiz, 'review');
    raise exception 'FAIL: the games table took the category puzzle';
  exception when check_violation then null;
  end;
  passed := passed || 'the games table takes the quiz and story categories, and refuses another'::text;

  -- 5. The catalog mirror (supabase/seed/games.sql) holds the six house games of the text templates.
  select count(*) into v_count from public.games g
  where g.source = 'engine' and g.template in ('quiz', 'story') and g.category = g.template and g.status = 'published' and g.submitted_by is null
    and g.id in ('planet-pop-quiz', 'snack-smarts', 'animal-know-it-all', 'lighthouse-key', 'snow-day-detour', 'robot-on-the-roof')
    and g.definition ? 'content';
  if v_count <> 6 then raise exception 'FAIL: the catalog mirror has % of the six text games (apply supabase/seed/games.sql)', v_count; end if;
  passed := passed || 'the catalog mirror holds the six text games, published, with their content'::text;

  raise exception 'PASS: all % text template checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
