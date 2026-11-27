-- v2.0 step 22 (`e2remix`): remix across games (20261127020000_remix.sql: remix_chain_now, remix_issue, publish_issue and
-- brick_publish_issue re-made, creator_games and shelf_bricks reading chains today, game_remix_counts, my_game_remixes).
-- Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, the step 14d to 21 ones and
-- 20261127020000_remix.sql first. Never on prod. Written by the build, NOT RUN there (no database write in step 22): the
-- owner runs it once the migration is applied. It needs one live profile on the project (sign in once first).
--
-- One DO block, as the editor's admin: a parent game and a parent brick are put up inside the block (under any live
-- profile); a remix crediting the parent as its card shows it passes remix_issue; each wrong credit is refused in its words
-- (no remix, taken down, another name, a made-up chain, a remix of itself, a chain that names the remix, a field that is not
-- a credit's); a remix of a remix carries the chain as it reads today and a credit whose game is down reads "a player";
-- creator_games hands every player that chain; the counts count a remix of a remix too; a brick's remix passes and fails the
-- same way over the shelf. The block ALWAYS ends with an error on purpose, so nothing is kept: the message starts with
-- "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_owner uuid;
  v_parent jsonb := '{"v":2,"id":"s-sqlremix01","title":"Pond Hop","creator":"kofi","tags":["silly"],"length":"short","pack":"jungle","things":[{"id":"frog","name":"Frog","look":{"art":"pack:hero"},"body":{"is":"falls"},"control":[{"on":"tap","does":"jump"}]}],"cards":[{"id":"run","kind":"run","put":[{"of":"frog","x":80,"y":520}]}]}';
  v_credit jsonb := '{"of":"s-sqlremix01","chain":[{"id":"s-sqlremix01","creator":"kofi","title":"Pond Hop"}]}';
  v_brick jsonb := '{"v":2,"brick":"b-sqlremix01","title":"Coin run","creator":"kofi","things":[{"id":"coin","name":"Coin","look":{"art":"pack:prop-1"},"body":{"is":"ghost"}}]}';
  v_case record;
  v_issue text;
  v_counts jsonb;
  v_read jsonb;
  passed text[] := '{}';
begin
  select p.id into v_owner from public.profiles p where p.deleted_at is null and p.creator_status = 'visible' limit 1;
  if v_owner is null then
    raise exception 'FAIL: no profile to put the parent games under (sign in once on the dev project first)';
  end if;

  -- 1. Nothing to remix yet: the parent is not up.
  v_issue := private.remix_issue(v_credit, 's-sqlremix02', false);
  if v_issue is distinct from 'remix: the game it remixes is not up any more' then
    raise exception 'FAIL 1: a parent that is not up gave %', coalesce(v_issue, 'nothing');
  end if;
  passed := passed || 'a parent not up is refused'::text;

  -- 2. The parent up: the credit as its card shows it passes; each wrong one refused in its words.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status, submitted_by)
  values ('s-sqlremix01', 'engine', 'deck-run', 'Pond Hop', 'kofi', 'runner', array['silly'], 'short', v_parent, 'published', v_owner);
  v_issue := private.remix_issue(v_credit, 's-sqlremix02', false);
  if v_issue is not null then raise exception 'FAIL 2: the parent''s credit gave %', v_issue; end if;
  for v_case in select * from (values
    ('another name', '{"of":"s-sqlremix01","chain":[{"id":"s-sqlremix01","creator":"someone","title":"Pond Hop"}]}', 's-sqlremix02', 'remix: the chain of credit'),
    ('a made-up chain', '{"of":"s-sqlremix01","chain":[{"id":"puff-flyer","creator":"Swipe And Play","title":"Puff Flyer"},{"id":"s-sqlremix01","creator":"kofi","title":"Pond Hop"}]}', 's-sqlremix02', 'remix: the chain of credit'),
    ('no chain', '{"of":"s-sqlremix01","chain":[]}', 's-sqlremix02', 'remix.chain: 1 to 16'),
    ('a remix of itself', v_credit::text, 's-sqlremix01', 'remix.of: a remix of itself'),
    ('a chain naming the remix', '{"of":"s-sqlremix01","chain":[{"id":"s-sqlremix02","creator":"a"},{"id":"s-sqlremix01","creator":"kofi","title":"Pond Hop"}]}', 's-sqlremix02', 'remix.chain: each credit'),
    ('another field', '{"of":"s-sqlremix01","chain":[{"id":"s-sqlremix01","creator":"kofi","title":"Pond Hop"}],"by":"x"}', 's-sqlremix02', 'remix.by: not part'),
    ('an id that is no game''s', '{"of":"Not An Id","chain":[{"id":"x","creator":"kofi"}]}', 's-sqlremix02', 'remix.of: the game it remixes')
  ) as x(name, credit, own, want) loop
    v_issue := private.remix_issue(v_case.credit::jsonb, v_case.own, false);
    if v_issue is null or position(v_case.want in v_issue) <> 1 then
      raise exception 'FAIL 2: % should be refused with "%...", got %', v_case.name, v_case.want, coalesce(v_issue, 'nothing');
    end if;
  end loop;
  passed := passed || 'a credit as the card shows it passes; 7 wrong ones refused in words'::text;

  -- 3. A remix of a remix: the chain as it reads today; the counts; every player's read.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status, submitted_by)
  values ('s-sqlremix02', 'engine', 'deck-run', 'Pond Hop Two', 'mira', 'runner', array['silly'], 'short', v_parent || jsonb_build_object('id', 's-sqlremix02', 'remix', v_credit), 'published', v_owner);
  v_issue := private.remix_issue('{"of":"s-sqlremix02","chain":[{"id":"s-sqlremix01","creator":"kofi","title":"Pond Hop"},{"id":"s-sqlremix02","creator":"mira","title":"Pond Hop Two"}]}', 's-sqlremix03', false);
  if v_issue is not null then raise exception 'FAIL 3: a remix of a remix gave %', v_issue; end if;
  v_counts := private.game_remix_counts('s-sqlremix01');
  if (v_counts ->> 'remixes')::int <> 1 or (v_counts ->> 'direct')::int <> 1 then raise exception 'FAIL 3: the counts %', v_counts; end if;
  select c.definition -> 'remix' into v_read from public.creator_games(array['s-sqlremix02']) c;
  if v_read is distinct from v_credit then raise exception 'FAIL 3: creator_games read the chain as %', v_read; end if;
  passed := passed || 'a remix of a remix passes; counted; read as it is today'::text;

  -- 4. The first parent taken down: its credit reads "a player"; the parent of a new remix is no longer up.
  update public.games g set status = 'hidden' where g.id = 's-sqlremix01';
  if private.remix_chain_now(v_credit -> 'chain', false) is distinct from '[{"id":"s-sqlremix01","creator":"a player"}]'::jsonb then
    raise exception 'FAIL 4: a credit whose game is down reads %', private.remix_chain_now(v_credit -> 'chain', false);
  end if;
  select c.definition #> '{remix,chain,0,creator}' into v_read from public.creator_games(array['s-sqlremix02']) c;
  if v_read is distinct from '"a player"'::jsonb then raise exception 'FAIL 4: creator_games read %', v_read; end if;
  v_issue := private.remix_issue('{"of":"s-sqlremix02","chain":[{"id":"s-sqlremix01","creator":"a player"},{"id":"s-sqlremix02","creator":"mira","title":"Pond Hop Two"}]}', 's-sqlremix03', false);
  if v_issue is not null then raise exception 'FAIL 4: a chain as it reads today gave %', v_issue; end if;
  passed := passed || 'a game that is down reads "a player"'::text;

  -- 5. No remix.
  update public.games g set definition = g.definition || '{"noRemix":true}' where g.id = 's-sqlremix02';
  v_issue := private.remix_issue('{"of":"s-sqlremix02","chain":[{"id":"s-sqlremix01","creator":"a player"},{"id":"s-sqlremix02","creator":"mira","title":"Pond Hop Two"}]}', 's-sqlremix03', false);
  if v_issue is distinct from 'remix: the game it remixes says no remix' then raise exception 'FAIL 5: no remix gave %', coalesce(v_issue, 'nothing'); end if;
  passed := passed || 'no remix is refused'::text;

  -- 6. A brick's remix over the shelf, the same rules.
  insert into public.bricks (id, title, creator, definition, status, submitted_by) values ('b-sqlremix01', 'Coin run', 'kofi', v_brick, 'published', v_owner);
  v_issue := private.remix_issue('{"of":"b-sqlremix01","chain":[{"id":"b-sqlremix01","creator":"kofi","title":"Coin run"}]}', 'b-sqlremix02', true);
  if v_issue is not null then raise exception 'FAIL 6: a brick''s remix gave %', v_issue; end if;
  update public.bricks b set definition = b.definition || '{"noRemix":true}' where b.id = 'b-sqlremix01';
  v_issue := private.remix_issue('{"of":"b-sqlremix01","chain":[{"id":"b-sqlremix01","creator":"kofi","title":"Coin run"}]}', 'b-sqlremix02', true);
  if v_issue is distinct from 'remix: the brick it remixes says no remix' then raise exception 'FAIL 6: a brick''s no remix gave %', coalesce(v_issue, 'nothing'); end if;
  if private.creator_brick_issue(v_brick || '{"remix":{"of":"x","chain":[]}}') is null then
    raise exception 'FAIL 6: creator_brick_issue alone should still refuse a remix field (brick_publish_issue takes it off first)';
  end if;
  passed := passed || 'a brick''s remix over the shelf'::text;

  raise exception 'PASS remix: % (nothing kept)', array_to_string(passed, '; ');
end;
$test$;
