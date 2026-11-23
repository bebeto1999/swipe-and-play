-- v1.2 step 4 (`crlevel`): painted levels and rule cards (template_shape's "paint" and "rules", creator_game_issue
-- on a level's "pieces" and a game's "rules"). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko)
-- after the migrations and supabase/seed/games.sql. Never on prod.
--
-- One DO block, as the editor's admin: the shapes carry the runner's and tap-timing's painters and the three action
-- templates' cards (quiz and story none); a runner with a painted level and three cards, a tap game with notes on
-- lanes and a flick game with a wind card pass creator_game_issue; each wrong one is refused in its field: a
-- kind the template lacks, a spot off the grid, before the first spot or past the level's last, a lane on the
-- runner, two things on one spot, more than a level holds, pieces on flick, a trigger or an effect the template
-- does not take, a number out of range or off its step, a level card past the game's levels, a value boss does
-- not take, a sky the vocabulary lacks, a cooldown on a level card or off its step, more than eight cards, cards
-- on a quiz, an unknown key on a card. The block ALWAYS ends with an error on purpose, so nothing is kept: the
-- message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_runner jsonb := '{"id":"c-sqllvl0001","template":"runner","version":"1.1.0","title":"Night Run","creator":"Ana","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{"move":"duck"},"texts":{"title":"Night Run"},"levels":[{"pattern":"flat","seed":1,"pieces":[{"at":2,"kind":"crate"},{"at":4.5,"kind":"bar"},{"at":7,"kind":"coins"},{"at":19.5,"kind":"shield"}]},{"pattern":"flat","seed":2,"speed":2,"pieces":[]}],"rules":[{"when":"time","value":10,"effect":"sky","to":"night"},{"when":"coins","value":5,"effect":"boss","cooldown":20},{"when":"level","value":2,"effect":"speed","to":"faster"}]}';
  v_tap jsonb := '{"id":"c-sqllvl0002","template":"tap-timing","version":"1.1.0","title":"Lanes","creator":"Ana","source":"engine","tags":["rhythm"],"length":"short","assets":{"hero":"/library/tap-timing/hero/beach.svg","target":"/library/tap-timing/target/beach.svg","hit":"/library/tap-timing/hit/soft.wav"},"params":{"lanes":"three","holds":true},"texts":{"title":"Lanes"},"levels":[{"pattern":"steady","seed":1,"pieces":[{"at":1.5,"kind":"note","lane":0},{"at":1.5,"kind":"note","lane":2},{"at":2.75,"kind":"long","lane":1}]}],"rules":[{"when":"score","value":100,"effect":"sounds","to":"bubble"}]}';
  v_flick jsonb := '{"id":"c-sqllvl0003","template":"flick","version":"1.1.0","title":"Gusts","creator":"Ana","source":"engine","tags":["aim"],"length":"short","assets":{"puck":"/library/flick/puck/desert.svg","goal":"/library/flick/goal/desert.svg","score":"/library/flick/score/chip.wav"},"params":{},"texts":{"title":"Gusts"},"levels":[{"pattern":"open","seed":1}],"rules":[{"when":"time","value":5,"effect":"wind","to":"left"}]}';
  v_quiz jsonb;
  v_case record;
  v_issue text;
  v_many jsonb;
  passed text[] := '{}';
begin
  -- The shapes.
  if private.template_shape('runner') -> 'paint' ->> 'step' <> '0.5' or not ((private.template_shape('runner') -> 'paint' -> 'kinds') ? 'wide-gap')
    or private.template_shape('tap-timing') -> 'paint' ->> 'lanes' <> 'true' or private.template_shape('flick') ? 'paint'
    or private.template_shape('quiz') ? 'rules' or private.template_shape('story') ? 'paint'
    or private.template_shape('runner') -> 'rules' ->> 'max' <> '8' or not ((private.template_shape('flick') -> 'rules' -> 'effects') ? 'wind') then
    raise exception 'FAIL: template_shape lacks the painters or the cards (runner %, flick %)', private.template_shape('runner') -> 'paint', private.template_shape('flick') -> 'rules';
  end if;
  passed := passed || 'the shapes carry the runner''s and tap-timing''s painters and the cards of the three action templates, none for quiz and story'::text;

  for v_case in select * from (values ('runner', v_runner), ('tap-timing', v_tap), ('flick', v_flick)) as x(name, game) loop
    v_issue := private.creator_game_issue(v_case.game);
    if v_issue is not null then
      raise exception 'FAIL: the % game with painted levels and cards was refused: %', v_case.name, v_issue;
    end if;
  end loop;
  passed := passed || 'a painted runner with three cards, a tap game with notes on lanes and a card, a flick game with a wind card pass'::text;

  v_many := (select jsonb_agg(jsonb_build_object('at', 2 + i * 0.5, 'kind', 'coins')) from generate_series(0, 40) i);
  v_quiz := '{"id":"c-sqllvl0004","template":"quiz","version":"1.1.0","title":"Q","creator":"Ana","source":"engine","tags":[],"length":"short","assets":{"backdrop":"/library/quiz/backdrop/neon.svg","right":"/library/quiz/right/chip.wav"},"params":{},"texts":{"title":"Q"},"levels":[{"pattern":"quiz","seed":1}],"content":{"kind":"quiz","questions":[{"text":"One?","answers":["a","b"],"correct":0},{"text":"Two?","answers":["a","b"],"correct":1}]},"rules":[{"when":"time","value":5,"effect":"boss"}]}';
  for v_case in select * from (values
    ('a kind the template lacks', jsonb_set(v_runner, '{levels,0,pieces,0,kind}', '"note"'), 'levels: note is not'),
    ('a spot off the grid', jsonb_set(v_runner, '{levels,0,pieces,0,at}', '2.25'), 'levels: a painted spot'),
    ('a spot before the first', jsonb_set(v_runner, '{levels,0,pieces,0,at}', '1.5'), 'levels: a painted spot'),
    ('a spot past a fast level''s last', jsonb_set(v_runner, '{levels,1,pieces}', '[{"at":10,"kind":"crate"}]'), 'levels: a painted spot'),
    ('a lane on the runner', jsonb_set(v_runner, '{levels,0,pieces,0,lane}', '1'), 'levels: a lane'),
    ('a lane past three', jsonb_set(v_tap, '{levels,0,pieces,0,lane}', '3'), 'levels: a lane'),
    ('two things on one spot', jsonb_set(v_runner, '{levels,0,pieces,1,at}', '2'), 'levels: two painted things'),
    ('more than a level holds', jsonb_set(v_runner, '{levels,0,pieces}', v_many), 'levels: at most 40'),
    ('an unknown key on a piece', jsonb_set(v_runner, '{levels,0,pieces,0,size}', '3'), 'levels: a painted thing'),
    ('pieces on flick', jsonb_set(v_flick, '{levels,0,pieces}', '[]'), 'levels: flick has no painted'),
    ('a trigger flick does not take', jsonb_set(v_flick, '{rules,0,when}', '"coins"'), 'rules: coins is not a trigger'),
    ('an effect flick does not take', jsonb_set(v_flick, '{rules,0,effect}', '"power"'), 'rules: power is not an effect'),
    ('a number out of range', jsonb_set(v_runner, '{rules,0,value}', '301'), 'rules: a time card waits'),
    ('a number off its step', jsonb_set(v_tap, '{rules,0,value}', '102'), 'rules: a score card waits'),
    ('a level card past the levels', jsonb_set(v_runner, '{rules,2,value}', '3'), 'rules: level 3'),
    ('a value boss does not take', jsonb_set(v_runner, '{rules,1,to}', '"big"'), 'rules: boss takes no value'),
    ('a sky the vocabulary lacks', jsonb_set(v_runner, '{rules,0,to}', '"noon"'), 'rules: sky is one of'),
    ('a cooldown on a level card', jsonb_set(v_runner, '{rules,2,cooldown}', '10'), 'rules: a cooldown'),
    ('a cooldown off its step', jsonb_set(v_runner, '{rules,1,cooldown}', '7'), 'rules: a cooldown'),
    ('nine cards', jsonb_set(v_runner, '{rules}', (select jsonb_agg('{"when":"time","value":5,"effect":"boss"}'::jsonb) from generate_series(1, 9))), 'rules: at most 8'),
    ('an unknown key on a card', jsonb_set(v_runner, '{rules,0,note}', '"x"'), 'rules: a card is'),
    ('cards on a quiz', v_quiz, 'rules: quiz takes no rule cards')
  ) as x(name, game, want) loop
    v_issue := private.creator_game_issue(v_case.game);
    if v_issue is null or position(v_case.want in v_issue) <> 1 then
      raise exception 'FAIL: % should be refused with "%...", got %', v_case.name, v_case.want, coalesce(v_issue, 'no issue');
    end if;
  end loop;
  passed := passed || 'every wrong painted level and card is refused in its field (22 cases)'::text;

  raise exception 'PASS: all % painter and card checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
