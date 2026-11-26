-- v2.0 step 15 (`e2brick`): the brick shelf (20261126020000_brick_shelf.sql: creator_brick_issue, brick_publish_issue,
-- open_brick_publish, close_brick_publish, shelf_bricks; creator_deck_issue's credits). Run in the SQL editor of the DEV
-- project (snlqgkthdmxovzfccoko) after the migrations, 20261126010000_studio_decks.sql first. Never on prod. Written by the
-- build, NOT RUN there (no database write in step 15): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: a small brick passes creator_brick_issue and each wrong one is refused in its field;
-- a deck crediting a brick that is not on the shelf is refused, then passes once that brick is on the shelf (a row put
-- there inside the block, under any profile) with its title and creator's name, and not under another title; the shelf
-- lists it. The block ALWAYS ends with an error on purpose, so nothing is kept: the message starts with "PASS" when every
-- check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_brick jsonb := '{"v":2,"brick":"b-sqlbrick01","title":"Coin run","creator":"Ana","counts":[{"id":"coins","label":"Coins","start":0,"role":"score"}],"things":[{"id":"coin","name":"Coin","look":{"art":"pack:prop-1","size":"small"},"body":{"is":"ghost"},"modes":[{"id":"giant","look":{"art":"/library/runner/runner/neon.svg"}}]}],"moments":[{"when":{"on":"count","count":"coins","reaches":5},"then":{"do":"say","line":"Five!"}}],"put":[{"of":"coin","x":200,"y":420}]}';
  v_deck jsonb := '{"v":2,"id":"s-sqlbrick01","title":"Pond Hop","creator":"Ana","tags":["silly"],"length":"short","pack":"jungle","things":[{"id":"frog","name":"Frog","look":{"art":"pack:hero"},"body":{"is":"falls"},"control":[{"on":"tap","does":"jump"}]}],"cards":[{"id":"run","kind":"run","put":[{"of":"frog","x":80,"y":520}]}],"bricks":[{"id":"b-sqlbrick01","title":"Coin run","creator":"kofi"}]}';
  v_case record;
  v_issue text;
  v_owner uuid;
  v_shelf jsonb;
  passed text[] := '{}';
begin
  v_issue := private.creator_brick_issue(v_brick);
  if v_issue is not null then
    raise exception 'FAIL: the small brick should pass, got %', v_issue;
  end if;
  passed := passed || 'a small brick passes'::text;

  for v_case in select * from (values
    ('a card', v_brick || '{"cards":[]}', 'cards: not a field'),
    ('v 1', jsonb_set(v_brick, '{v}', '1'), 'v: a brick'),
    ('an id with capitals', jsonb_set(v_brick, '{brick}', '"B-Coins"'), 'brick:'),
    ('no title', jsonb_set(v_brick, '{title}', '""'), 'title:'),
    ('no things', jsonb_set(v_brick, '{things}', '[]'), 'things: 1 to 200'),
    ('an own picture', jsonb_set(v_brick, '{things,0,look,art}', '"photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/abababababababababababababababababababababababababababababababab.png"'), 'pictures:'),
    ('a picture on the web', jsonb_set(v_brick, '{things,0,modes,0,look,art}', '"https://example.com/x.png"'), 'pictures:')
  ) as x(name, brick, want) loop
    v_issue := private.creator_brick_issue(v_case.brick::jsonb);
    if v_issue is null or position(v_case.want in v_issue) <> 1 then
      raise exception 'FAIL: % should be refused with "%...", got %', v_case.name, v_case.want, coalesce(v_issue, 'no issue');
    end if;
  end loop;
  passed := passed || 'every wrong brick is refused in its field (7 cases)'::text;

  v_issue := private.creator_deck_issue(v_deck);
  if v_issue is null or position('bricks:' in v_issue) <> 1 then
    raise exception 'FAIL: a credit to a brick not on the shelf should be refused, got %', coalesce(v_issue, 'no issue');
  end if;
  passed := passed || 'a credit to a brick not on the shelf is refused'::text;

  select p.id into v_owner from public.profiles p where p.deleted_at is null and p.creator_status = 'visible' limit 1;
  if v_owner is null then
    raise exception 'FAIL: no profile to put a brick on the shelf under (sign in once on the dev project first)';
  end if;
  insert into public.bricks (id, title, creator, definition, status, submitted_by) values ('b-sqlbrick01', 'Coin run', 'kofi', v_brick || '{"creator":"kofi"}', 'published', v_owner);
  v_issue := private.creator_deck_issue(v_deck);
  if v_issue is not null then
    raise exception 'FAIL: a credit to the brick on the shelf should pass, got %', v_issue;
  end if;
  if private.creator_deck_issue(jsonb_set(v_deck, '{bricks,0,title}', '"Coin rush"')) is null then
    raise exception 'FAIL: a credit under another title should be refused';
  end if;
  passed := passed || 'a credit to a brick on the shelf passes under its title and creator, not another'::text;

  v_shelf := public.shelf_bricks(50);
  if not exists (select 1 from jsonb_array_elements(v_shelf) e where e ->> 'id' = 'b-sqlbrick01' and e ->> 'creator' = 'kofi' and (e -> 'brick' ->> 'title') = 'Coin run') then
    raise exception 'FAIL: the shelf should list the brick, got %', v_shelf;
  end if;
  passed := passed || 'the shelf lists it with its creator'::text;

  raise exception 'PASS: all % brick shelf checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
