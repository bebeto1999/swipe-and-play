-- Step 25: the feed API, public.feed_next. Run in the SQL editor of the DEV project
-- (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it hides the project's own published games (inside the block only), makes 15 fixture
-- games with known scores, six players (new, new with mood picks, returning, two opposite tastes, one
-- who reported a game) and deals their feeds page by page AS those players (the "authenticated" role
-- with their JWT claims, as PostgREST would), checking: paging (10 then the rest, no repeats, done),
-- the safety filter (a game reported by the player, or not published, never appears), the new-player
-- opening, diversity (no two neighbours of one template), the creator cap, the exploration slot's
-- cadence, already-seen games later, the deep link first, the non-personalized path ignoring taste
-- and history, and who may call it. Step 33's first-impressions rule (an opening session's first cards
-- are proven games) is tested in first_cards.sql: here the prior is pinned above every fixture's quality,
-- so no fixture game is proven and the rules of step 25 are checked alone. The block ALWAYS ends with
-- an error on purpose, so nothing it made
-- or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first
-- one that did not.

do $test$
declare
  v_admin text := current_user;
  v_new uuid := gen_random_uuid();
  v_picker uuid := gen_random_uuid();
  v_back uuid := gen_random_uuid();
  v_runner uuid := gen_random_uuid();
  v_tapper uuid := gen_random_uuid();
  v_reporter uuid := gen_random_uuid();
  v_page jsonb;
  v_again jsonb;
  v_all jsonb;
  v_other jsonb;
  v_ids text[];
  v_keys text[];
  v_pos integer[];
  v_seen text[] := array['sqltest-t1', 'sqltest-t2', 'sqltest-r1', 'sqltest-r2', 'sqltest-f1', 'sqltest-h1'];
  v_last_unseen integer;
  v_first_seen integer;
  n bigint;
  i integer;
  passed text[] := '{}';
begin
  -- Helpers (temporary, rolled back with the rest). deal(): every page of a session as one player.
  create function pg_temp.deal(p_admin text, p_user uuid, p_personal boolean, p_seed bigint, p_first text default null, p_taste integer default null, p_size integer default 10)
  returns jsonb language plpgsql as $f$
  declare
    v_cursor text := null;
    v_page jsonb;
    v_cards jsonb := '[]'::jsonb;
    v_pages integer := 0;
  begin
    loop
      v_pages := v_pages + 1;
      if v_pages > 20 then raise exception 'FAIL: the deal never ended' using errcode = 'P0001'; end if;
      perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', true)::text, true);
      perform set_config('role', 'authenticated', true);
      v_page := public.feed_next(v_cursor, p_size, p_personal, p_seed, p_first, p_taste);
      perform set_config('role', p_admin, true);
      perform set_config('request.jwt.claims', '', true);
      v_cards := v_cards || (v_page -> 'cards');
      v_cursor := v_page ->> 'cursor';
      exit when (v_page ->> 'done')::boolean or jsonb_array_length(v_page -> 'cards') = 0;
    end loop;
    return v_cards;
  end $f$;
  create function pg_temp.ids(p_cards jsonb) returns text[] language sql as $f$
    select coalesce(array_agg(c.card ->> 'game' order by c.ord), '{}') from jsonb_array_elements(p_cards) with ordinality as c(card, ord) $f$;
  create function pg_temp.keys(p_cards jsonb) returns text[] language sql as $f$
    select coalesce(array_agg(private.order_key(g.source, g.template) order by c.ord), '{}')
    from jsonb_array_elements(p_cards) with ordinality as c(card, ord) join public.games g on g.id = c.card ->> 'game' $f$;
  create function pg_temp.repeats(p_keys text[]) returns integer language sql as $f$
    select count(*)::integer from generate_subscripts(p_keys, 1) as s(i) where s.i > 1 and p_keys[s.i] = p_keys[s.i - 1] $f$;

  -- Only the fixtures are published inside this block.
  update public.games set status = 'hidden' where status = 'published';

  insert into auth.users (id, aud, role, is_anonymous)
  select u, 'authenticated', 'authenticated', true from unnest(array[v_new, v_picker, v_back, v_runner, v_tapper, v_reporter]) as u;
  insert into public.profiles (id, former_guest_id, kind)
  select x.u, 'guestFeed' || x.k, 'anon' from unnest(array[v_new, v_picker, v_back, v_runner, v_tapper, v_reporter]) with ordinality as x(u, k);

  -- 15 games: four templates (html5 for the builds), "Creator A" owns five of the best, seven are new
  -- or low-data (under 300 impressions), one is in review and one hidden.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, build_url, handle_mode, status)
  select x.id, x.source, x.template, x.id, x.creator, x.category, x.moods::text[], 'short',
    case when x.source = 'engine' then jsonb_build_object('id', x.id) end,
    case when x.source = 'engine' then null else '/builds/' || x.id || '/' end,
    x.handle, x.status
  from (values
    ('sqltest-t1', 'engine', 'tap-timing', 'Creator A', 'timing', '{rhythm}', false, 'published'),
    ('sqltest-t2', 'engine', 'tap-timing', 'Creator A', 'timing', '{rhythm,chill}', false, 'published'),
    ('sqltest-t3', 'engine', 'tap-timing', 'Kofi', 'timing', '{silly}', false, 'published'),
    ('sqltest-t4', 'engine', 'tap-timing', 'Mina', 'timing', '{quick-reflex}', false, 'published'),
    ('sqltest-r1', 'engine', 'runner', 'Creator A', 'runner', '{quick-reflex}', false, 'published'),
    ('sqltest-r2', 'engine', 'runner', 'Creator A', 'runner', '{chill}', false, 'published'),
    ('sqltest-r3', 'engine', 'runner', 'Mina', 'runner', '{silly}', false, 'published'),
    ('sqltest-r4', 'engine', 'runner', 'Kofi', 'runner', '{chill}', false, 'published'),
    ('sqltest-f1', 'engine', 'flick', 'Creator A', 'physics', '{aim}', false, 'published'),
    ('sqltest-f2', 'engine', 'flick', 'Ada', 'physics', '{aim,brainy}', false, 'published'),
    ('sqltest-f3', 'engine', 'flick', 'Ada', 'physics', '{aim}', true, 'published'),
    ('sqltest-h1', 'submitted', 'html5', 'Kite', 'timing', '{silly}', false, 'published'),
    ('sqltest-h2', 'licensed', 'html5', 'Orbit', 'physics', '{brainy}', false, 'published'),
    ('sqltest-x1', 'engine', 'flick', 'Ada', 'physics', '{aim}', false, 'review'),
    ('sqltest-x2', 'engine', 'runner', 'Mina', 'runner', '{chill}', false, 'hidden')
  ) as x(id, source, template, creator, category, moods, handle, status);

  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  select x.id, x.imp, 0.5, 0.5, 0.1, x.q, x.imp < 300
  from (values
    ('sqltest-t1', 1000, 0.30), ('sqltest-t2', 1000, 0.29), ('sqltest-t3', 50, 0.10), ('sqltest-t4', 0, 0.12),
    ('sqltest-r1', 1000, 0.28), ('sqltest-r2', 1000, 0.27), ('sqltest-r3', 20, 0.11), ('sqltest-r4', 0, 0.09),
    ('sqltest-f1', 1000, 0.26), ('sqltest-f2', 10, 0.13), ('sqltest-f3', 0, 0.08),
    ('sqltest-h1', 500, 0.20), ('sqltest-h2', 0, 0.07), ('sqltest-x1', 2000, 0.50), ('sqltest-x2', 2000, 0.50)
  ) as x(id, imp, q)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;

  -- The returning player saw six of them three days ago; two opposite tastes; a report (and a
  -- dismissed one, which does not hide the game).
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestFd' || lpad(x.k::text, 3, '0'), v_back, 1, now() - interval '3 days', now() - interval '3 days', 'guestFeed3', 'sessFd01', x.g, 'x', 'impression', '{"position": 0}'
  from unnest(v_seen) with ordinality as x(g, k);
  insert into public.player_taste (user_id, templates, categories, moods, signals) values
    (v_runner, '{"runner": 0.9, "tap-timing": -0.9}', '{"runner": 0.9, "timing": -0.9}', '{}', 20),
    (v_tapper, '{"runner": -0.9, "tap-timing": 0.9}', '{"runner": -0.9, "timing": 0.9}', '{}', 20);
  insert into public.reports (id, reporter, game, reason, status) values
    ('sqltestRepF1', v_reporter, 'sqltest-t1', 'broken', 'open'),
    ('sqltestRepF2', v_reporter, 'sqltest-r3', 'other', 'dismissed');
  -- Step 33: that first report pulled sqltest-t1 into review for everyone; publish it again (as if the
  -- threshold were higher) so the reporter's own filter is what keeps it out of the reporter's feed.
  update public.games set status = 'published' where id = 'sqltest-t1';
  -- No fixture game is proven (step 33, first_cards.sql): the prior's quality is above all of theirs.
  insert into private.feed_prior (id, play_rate, hold_rate, replay_rate, quality) values (true, 0.35, 0.40, 0.10, 0.35)
  on conflict (id) do update set quality = excluded.quality;

  -- Who may call it: a request without a session may not; any signed-in user may.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.feed_next();
    raise exception 'FAIL: a request without a session called feed_next' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  passed := passed || 'a request without a session cannot call it'::text;

  -- Paging: the first page is 10 cards, the next one the rest, then done; nothing twice.
  perform set_config('request.jwt.claims', json_build_object('sub', v_new, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);
  v_page := public.feed_next(null, 10, true, 7);
  v_again := public.feed_next(v_page ->> 'cursor', 10, true, 7);
  v_other := public.feed_next(v_page ->> 'cursor', 10, true, 7);
  begin
    perform public.feed_next('bogus', 10, true, 7);
    raise exception 'FAIL: a malformed cursor was accepted' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  if jsonb_array_length(v_page -> 'cards') <> 10 or (v_page ->> 'done')::boolean or jsonb_array_length(v_again -> 'cards') <> 3 or not (v_again ->> 'done')::boolean then
    raise exception 'FAIL: paging gave % then % cards (done %, %)', jsonb_array_length(v_page -> 'cards'), jsonb_array_length(v_again -> 'cards'), v_page ->> 'done', v_again ->> 'done';
  end if;
  if v_again is distinct from v_other then raise exception 'FAIL: the same cursor dealt a different page'; end if;
  v_all := (v_page -> 'cards') || (v_again -> 'cards');
  v_ids := pg_temp.ids(v_all);
  if (select count(distinct x) from unnest(v_ids) as x) <> 13 or not (v_ids @> array['sqltest-t1', 'sqltest-h2', 'sqltest-f3']) then
    raise exception 'FAIL: the deal is %', v_ids;
  end if;
  if exists (select 1 from jsonb_array_elements(v_all) with ordinality as c(card, ord) where (c.card ->> 'position')::integer <> c.ord - 1 or (c.card ->> 'score')::float8 <= 0) then
    raise exception 'FAIL: positions or scores are wrong: %', v_all;
  end if;
  passed := passed || 'pages of 10 then the rest, every published game once, the same cursor deals the same page, a malformed cursor is refused'::text;

  -- The safety filter: never a game in review or hidden; never a game this player reported (a
  -- dismissed report hides nothing); another player still gets the reported game.
  if v_ids && array['sqltest-x1', 'sqltest-x2'] then raise exception 'FAIL: an unpublished game was dealt: %', v_ids; end if;
  v_other := pg_temp.deal(v_admin, v_reporter, true, 7);
  v_ids := pg_temp.ids(v_other);
  if v_ids && array['sqltest-t1', 'sqltest-x1', 'sqltest-x2'] or not (v_ids @> array['sqltest-r3']) or cardinality(v_ids) <> 12 then
    raise exception 'FAIL: the reporter''s feed is %', v_ids;
  end if;
  v_other := pg_temp.deal(v_admin, v_reporter, false, 7, 'sqltest-t1');
  if pg_temp.ids(v_other) && array['sqltest-t1'] then raise exception 'FAIL: a deep link brought back a reported game'; end if;
  passed := passed || 'a game the player reported, or not published, never appears (not even by a deep link or with personalization off)'::text;

  -- The new-player opening: five cards of the variety rule, the four templates in the first four, the
  -- handle-mode game kept out of it.
  v_keys := pg_temp.keys(v_all);
  if (select count(*) from jsonb_array_elements(v_all) as c(card) where (c.card ->> 'position')::integer < 5 and c.card ->> 'slot' = 'opening') <> 5
     or (select count(distinct k) from unnest(v_keys[1:4]) as k) <> 4
     or 'sqltest-f3' = any ((pg_temp.ids(v_all))[1:5]) or not (v_page ->> 'opening')::boolean then
    raise exception 'FAIL: the opening is % (%)', (pg_temp.ids(v_all))[1:5], v_keys[1:5];
  end if;
  passed := passed || format('a new player opens on five deliberately different cards (%s)', array_to_string(v_keys[1:5], ', '));

  -- Diversity: never two of one template in a row, over the whole deal.
  if pg_temp.repeats(v_keys) <> 0 then raise exception 'FAIL: two neighbours share a template: %', v_keys; end if;
  passed := passed || 'no two neighbours share a template'::text;

  -- The creator cap: "Creator A" owns five of the six best games, yet at most three of any ten cards.
  select count(*) into n from unnest((pg_temp.ids(v_all))[1:10]) as d(id) join public.games g on g.id = d.id where g.creator = 'Creator A';
  if n > 3 then raise exception 'FAIL: % cards of one creator in the first ten', n; end if;
  passed := passed || format('at most 3 cards of one creator in ten (%s of Creator A''s 5 in the first page)', n);

  -- The exploration slot: every 5th to 8th card from the seed; each slot past a new player's first
  -- cards (step 33: first_cards_proven, 10) deals a new or low-data game while one is left; the gaps
  -- hold for any seed.
  for i in 1 .. 300 loop
    v_pos := private.explore_positions(i, 200);
    if v_pos[1] not between 4 and 7 or exists (select 1 from generate_subscripts(v_pos, 1) as s(j) where s.j > 1 and v_pos[s.j] - v_pos[s.j - 1] not between 5 and 8) then
      raise exception 'FAIL: seed % has exploration slots %', i, v_pos;
    end if;
  end loop;
  v_pos := private.explore_positions(7, 12);
  if exists (
    select 1 from jsonb_array_elements(v_all) as c(card)
    where ((c.card ->> 'slot') = 'explore') <> ((c.card ->> 'position')::integer = any (v_pos) and (c.card ->> 'position')::integer >= private.rank_setting('first_cards_proven'))
  ) or exists (
    select 1 from jsonb_array_elements(v_all) as c(card) join public.game_scores s on s.game = c.card ->> 'game'
    where c.card ->> 'slot' = 'explore' and not s.in_trial
  ) then
    raise exception 'FAIL: exploration slots at % but the deal is %', v_pos, v_all;
  end if;
  v_other := pg_temp.deal(v_admin, v_back, true, 7);
  v_pos := private.explore_positions(7, 12);
  if (select count(*) from jsonb_array_elements(v_other) as c(card) where c.card ->> 'slot' = 'explore') = 0
     or exists (select 1 from jsonb_array_elements(v_other) as c(card) where (c.card ->> 'slot' = 'explore') and not ((c.card ->> 'position')::integer = any (v_pos))) then
    raise exception 'FAIL: the returning player''s exploration slots: % in %', v_pos, v_other;
  end if;
  passed := passed || format('an exploration slot every 5th to 8th card deals a low-data game (seed 7: positions %s)', array_to_string(v_pos, ', '));

  -- Already seen games later, no opening for a returning player.
  v_ids := pg_temp.ids(v_other);
  select max(x.k) filter (where not (x.g = any (v_seen))), min(x.k) filter (where x.g = any (v_seen)) into v_last_unseen, v_first_seen
  from unnest(v_ids) with ordinality as x(g, k);
  if v_last_unseen > v_first_seen or cardinality(v_ids) <> 13 or exists (select 1 from jsonb_array_elements(v_other) as c(card) where c.card ->> 'slot' = 'opening') then
    raise exception 'FAIL: the returning player''s deal is %', v_ids;
  end if;
  if pg_temp.repeats(pg_temp.keys(v_other)) > 1 then raise exception 'FAIL: the returning player''s deal repeats templates: %', pg_temp.keys(v_other); end if;
  passed := passed || 'a returning player gets no opening and the games seen before come after the unseen ones'::text;

  -- A deep link's game first.
  v_other := pg_temp.deal(v_admin, v_new, true, 7, 'sqltest-h2');
  if v_other -> 0 ->> 'game' <> 'sqltest-h2' or v_other -> 0 ->> 'slot' <> 'linked' or jsonb_array_length(v_other) <> 13 then
    raise exception 'FAIL: the linked deal starts with %', v_other -> 0;
  end if;
  passed := passed || 'a deep link''s game comes first'::text;

  -- Mood picks (feed-order.taste: "aim" = 16) steer the opening: it starts on a game with that mood.
  v_other := pg_temp.deal(v_admin, v_picker, true, 7, null, 16);
  if not exists (select 1 from public.games g where g.id = v_other -> 0 ->> 'game' and 'aim' = any (g.moods)) then
    raise exception 'FAIL: the picks did not steer the opening: %', pg_temp.ids(v_other);
  end if;
  passed := passed || 'the mood picks steer the new player''s opening'::text;

  -- Taste: two opposite players get different personalized feeds, the same non-personalized one, which
  -- is also a first visitor's and a returning player's (nothing about the player is used).
  v_all := pg_temp.deal(v_admin, v_runner, true, 11);
  v_other := pg_temp.deal(v_admin, v_tapper, true, 11);
  if v_all = v_other then raise exception 'FAIL: opposite tastes got the same personalized feed'; end if;
  if (select avg(c.ord) from jsonb_array_elements(v_all) with ordinality as c(card, ord) join public.games g on g.id = c.card ->> 'game' where g.template = 'runner')
     >= (select avg(c.ord) from jsonb_array_elements(v_other) with ordinality as c(card, ord) join public.games g on g.id = c.card ->> 'game' where g.template = 'runner') then
    raise exception 'FAIL: the runner fan does not get runners earlier';
  end if;
  v_all := pg_temp.deal(v_admin, v_runner, false, 11);
  if v_all is distinct from pg_temp.deal(v_admin, v_tapper, false, 11) or v_all is distinct from pg_temp.deal(v_admin, v_new, false, 11)
     or v_all is distinct from pg_temp.deal(v_admin, v_back, false, 11) then
    raise exception 'FAIL: the non-personalized feed depends on the player';
  end if;
  if pg_temp.repeats(pg_temp.keys(v_all)) <> 0 or exists (select 1 from jsonb_array_elements(v_all) as c(card) where c.card ->> 'slot' not in ('opening', 'explore', 'ranked')) then
    raise exception 'FAIL: the non-personalized feed is %', v_all;
  end if;
  passed := passed || 'personalized feeds follow the taste; the non-personalized one is the same for every player (taste and history ignored), with the same rules'::text;

  raise exception 'PASS: all % feed checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
