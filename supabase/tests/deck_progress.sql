-- v2.0 step 21 (`e2progr`): the progression stickers on a Studio game (20261127010000_deck_progress.sql: creator_deck_issue
-- takes `progress`). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, the step 14d to 16
-- ones and 20261127010000_deck_progress.sql first. Never on prod. Written by the build, NOT RUN there (no database write in
-- step 21): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin, on private.creator_deck_issue alone (no player, no row): a deck with each sticker
-- passes (a best run, levels, unlocks by a best and by a level, a daily game); what SQL can see wrong is refused in its words
-- (a field that is no sticker, progress not an object, a best that is not a count's id, levels not true or false, a ninth
-- unlock, an unlock of a thing the deck has not, an unlock with both or neither, a best of 0, a fraction or a word, a level of
-- 1 or past the cards); every rule of before still holds (an unknown field, a picture from elsewhere). The block ALWAYS ends
-- with an error on purpose, so nothing is kept: the message starts with "PASS" when every check held, or "FAIL" with the
-- first one that did not.

do $test$
declare
  v_deck jsonb := '{"v":2,"id":"s-sqlprog001","title":"Coin Steps","creator":"Ben","tags":["chill"],"length":"short","pack":"jungle","tier":"studio","counts":[{"id":"coins","label":"Coins","start":0,"role":"score"}],"things":[{"id":"frog","name":"Frog","look":{"art":"pack:hero"},"body":{"is":"falls"},"control":[{"on":"tap","does":"jump"}]},{"id":"star","name":"Star","look":{"art":"pack:ui-star"},"body":{"is":"ghost"}}],"cards":[{"id":"one","kind":"arena","put":[{"of":"frog","x":148,"y":520}]},{"id":"two","kind":"arena","put":[{"of":"frog","x":148,"y":520},{"of":"star","x":300,"y":200}]}]}';
  v_issue text;
  v_bad record;
  passed text[] := '{}';
begin
  -- 1. Each sticker passes, and a deck without any.
  v_issue := private.creator_deck_issue(v_deck || '{"progress":{"best":"coins","levels":true,"unlocks":[{"thing":"star","level":2}]},"daily":true}');
  if v_issue is not null then raise exception 'FAIL 1: a deck with every sticker: %', v_issue; end if;
  v_issue := private.creator_deck_issue(v_deck || '{"progress":{"best":"coins","unlocks":[{"thing":"star","best":10}]}}');
  if v_issue is not null then raise exception 'FAIL 1: an unlock by a best: %', v_issue; end if;
  v_issue := private.creator_deck_issue(v_deck);
  if v_issue is not null then raise exception 'FAIL 1: a deck without stickers: %', v_issue; end if;
  passed := passed || 'stickers pass'::text;

  -- 2. What SQL can see wrong, refused in its words.
  for v_bad in
    select * from (values
      ('{"progress":{"best":"coins","shiny":true}}', 'progress.shiny: not a progression sticker'),
      ('{"progress":[1]}', 'progress: the progression stickers are an object'),
      ('{"progress":{"best":"Coins!"}}', 'progress.best: a count''s id'),
      ('{"progress":{"levels":"yes"}}', 'progress.levels: true or false'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2},{"thing":"star","level":2}]}}', 'progress.unlocks: at most 8 unlocks'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"moon","level":2}]}}', 'progress.unlocks: each unlock names a thing of the game'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"star","level":2,"best":3}]}}', 'progress.unlocks: an unlock waits for a best or a level, one of the two'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"star"}]}}', 'progress.unlocks: an unlock waits for a best or a level, one of the two'),
      ('{"progress":{"best":"coins","unlocks":[{"thing":"star","best":0}]}}', 'progress.unlocks: a best is a whole number from 1'),
      ('{"progress":{"best":"coins","unlocks":[{"thing":"star","best":2.5}]}}', 'progress.unlocks: a best is a whole number from 1'),
      ('{"progress":{"best":"coins","unlocks":[{"thing":"star","best":"ten"}]}}', 'progress.unlocks: a best is a whole number from 1'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"star","level":1}]}}', 'progress.unlocks: a level is 2 to the game''s cards'),
      ('{"progress":{"levels":true,"unlocks":[{"thing":"star","level":3}]}}', 'progress.unlocks: a level is 2 to the game''s cards'),
      ('{"preview":{"poster":"p.png"}}', 'preview: not a field of a game made in Studio')
    ) as t(extra, words)
  loop
    v_issue := private.creator_deck_issue(v_deck || v_bad.extra::jsonb);
    if v_issue is null or position(v_bad.words in v_issue) <> 1 then
      raise exception 'FAIL 2: % gave %, not %', v_bad.extra, coalesce(v_issue, 'nothing'), v_bad.words;
    end if;
  end loop;
  passed := passed || 'refusals in words'::text;

  -- 3. Every rule of before still holds: a picture from elsewhere.
  v_issue := private.creator_deck_issue(jsonb_set(v_deck, '{things,1,look,art}', '"https://example.com/star.png"'));
  if v_issue is distinct from 'pictures: a picture is the pack''s, a checked one or the library''s' then
    raise exception 'FAIL 3: a picture from elsewhere gave %', coalesce(v_issue, 'nothing');
  end if;
  passed := passed || 'the old rules'::text;

  raise exception 'PASS deck_progress: % (nothing kept)', array_to_string(passed, ', ');
end;
$test$;
