-- v2.0 step 14d (`e2studi`): Studio decks through the publish SQL (20261126010000_studio_decks.sql: deck_pictures,
-- creator_deck_issue, deck_template_key, deck_category, publish_issue's deck branch). Run in the SQL editor of the DEV
-- project (snlqgkthdmxovzfccoko) after the migrations. Never on prod. Written by the build, NOT RUN there (no database
-- write in step 14d): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: a small Studio deck passes creator_deck_issue; its pictures are listed from every
-- look (a thing's, a mode's, a Dress option's and a Dress row's); its template key and category are the deck's; each wrong
-- one is refused in its field. The block ALWAYS ends with an error on purpose, so nothing is kept: the message starts
-- with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_deck jsonb := '{"v":2,"id":"s-sqldeck01","title":"Pond Hop","creator":"Ana","tags":["silly"],"length":"short","pack":"jungle","counts":[{"id":"coins","label":"Coins","start":0,"role":"score"}],"things":[{"id":"frog","name":"Frog","look":{"art":"pack:hero"},"body":{"is":"falls"},"control":[{"on":"tap","does":"jump"}],"modes":[{"id":"hat","look":{"art":"pack:hero-2"}}]},{"id":"ground","name":"Ground","look":{"art":"/library/runner/ground/neon.svg","size":"huge"},"body":{"is":"still","shape":"box"}}],"cards":[{"id":"garage","kind":"dress","thing":"frog","options":[{"label":"Green","look":{"art":"pack:hero"}},{"label":"Hat","look":{"art":"pack:hero-2"}}],"more":[{"thing":"ground","options":[{"label":"Grass","look":{"art":"pack:tile"}},{"label":"Stone","look":{"art":"pack:tile-2"}}]}]},{"id":"run","kind":"run","put":[{"of":"frog","x":80,"y":520},{"of":"ground","x":0,"y":600}]}]}';
  v_case record;
  v_issue text;
  v_pictures text[];
  passed text[] := '{}';
begin
  v_issue := private.creator_deck_issue(v_deck);
  if v_issue is not null then
    raise exception 'FAIL: the small deck should pass, got %', v_issue;
  end if;
  passed := passed || 'a small Studio deck passes'::text;

  select array_agg(p order by p) into v_pictures from private.deck_pictures(v_deck) p;
  if v_pictures is distinct from array['/library/runner/ground/neon.svg', 'pack:hero', 'pack:hero', 'pack:hero-2', 'pack:hero-2', 'pack:tile', 'pack:tile-2'] then
    raise exception 'FAIL: the deck''s pictures, got %', v_pictures;
  end if;
  passed := passed || 'every look is a picture (things, modes, Dress options and rows)'::text;

  if private.deck_template_key(v_deck) <> 'deck-dress' or private.deck_category(v_deck) <> 'runner'
    or private.deck_template_key(v_deck || '{"lite":{"template":"runner","version":"1.1.0"}}') <> 'runner'
    or private.deck_category(jsonb_set(v_deck, '{cards}', '[{"id":"q","kind":"ask"}]')) <> 'quiz'
    or private.deck_category(jsonb_set(v_deck, '{cards}', '[{"id":"d","kind":"dress"}]')) <> 'story' then
    raise exception 'FAIL: the template key or the category';
  end if;
  passed := passed || 'the template key and the category are the deck''s'::text;

  for v_case in select * from (values
    ('a preview', v_deck || '{"preview":{"clip":"x.mp4"}}', 'preview: not a field'),
    ('a remix', v_deck || '{"remix":{"of":"x","chain":[]}}', 'remix: not a field'),
    ('v 1', jsonb_set(v_deck, '{v}', '1'), 'v: a deck'),
    ('an id with capitals', jsonb_set(v_deck, '{id}', '"S-Deck"'), 'id:'),
    ('another source', v_deck || '{"source":"licensed"}', 'source:'),
    ('no title', jsonb_set(v_deck, '{title}', '""'), 'title:'),
    ('four moods', jsonb_set(v_deck, '{tags}', '["silly","chill","aim","rhythm"]'), 'tags: at most'),
    ('a long game', jsonb_set(v_deck, '{length}', '"long"'), 'length:'),
    ('another tier', v_deck || '{"tier":"gold"}', 'tier:'),
    ('no cards', jsonb_set(v_deck, '{cards}', '[]'), 'cards: 1 to 50'),
    ('a card of no kind', jsonb_set(v_deck, '{cards,1,kind}', '"maze"'), 'cards: each card'),
    ('a picture on the device', jsonb_set(v_deck, '{things,0,look,art}', '"photo:p-abcdefghij"'), 'pictures:'),
    ('a picture on the web', jsonb_set(v_deck, '{cards,0,more,0,options,0,look,art}', '"https://example.com/x.png"'), 'pictures:')
  ) as x(name, game, want) loop
    v_issue := private.creator_deck_issue(v_case.game::jsonb);
    if v_issue is null or position(v_case.want in v_issue) <> 1 then
      raise exception 'FAIL: % should be refused with "%...", got %', v_case.name, v_case.want, coalesce(v_issue, 'no issue');
    end if;
  end loop;
  passed := passed || 'every wrong deck is refused in its field (13 cases)'::text;

  raise exception 'PASS: all % Studio deck checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
