-- Step 33: first impressions. Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after
-- the migrations. Never on prod.
--
-- One DO block: it hides the project's own published games (inside the block only), pins the prior's
-- quality, makes 17 fixture games (10 proven: 300 impressions or more and a quality at least the
-- prior's; a known poor game; six in their trial, five of them ranked ABOVE every proven game and with
-- moods the opening would prefer) and three players, and deals their feeds AS those players (the
-- "authenticated" role with their JWT claims, as PostgREST does), checking: a new player's first 10
-- cards (rank_setting first_cards_proven) are proven games only, with no exploration slot, and the
-- trial pool gets its exploration slots after them; the not personalized feed the same; a returning
-- player is not protected (the trial games ranked above the proven ones come first); with few proven
-- games they come first and the page still fills; proven beats the creator cap; a deep link still
-- comes first. The
-- block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message
-- starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_new uuid := gen_random_uuid();
  v_back uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_n integer := private.rank_setting('first_cards_proven')::integer;
  v_proven text[] := array['sqltest-p01', 'sqltest-p02', 'sqltest-p03', 'sqltest-p04', 'sqltest-p05', 'sqltest-p06', 'sqltest-p07', 'sqltest-p08', 'sqltest-p09', 'sqltest-p10'];
  v_seed bigint;
  v_deal jsonb;
  v_ids text[];
  v_slots text[];
  v_keys text[];
  v_explore integer[];
  n bigint;
  passed text[] := '{}';
begin
  -- Helpers (temporary, rolled back with the rest), as in feed.sql: deal() is every page of a session.
  create function pg_temp.deal(p_admin text, p_user uuid, p_personal boolean, p_seed bigint, p_first text default null)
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
      v_page := public.feed_next(v_cursor, 10, p_personal, p_seed, p_first, null);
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
  create function pg_temp.slots(p_cards jsonb) returns text[] language sql as $f$
    select coalesce(array_agg(c.card ->> 'slot' order by c.ord), '{}') from jsonb_array_elements(p_cards) with ordinality as c(card, ord) $f$;
  create function pg_temp.keys(p_cards jsonb) returns text[] language sql as $f$
    select coalesce(array_agg(private.order_key(g.source, g.template) order by c.ord), '{}')
    from jsonb_array_elements(p_cards) with ordinality as c(card, ord) join public.games g on g.id = c.card ->> 'game' $f$;
  create function pg_temp.repeats(p_keys text[]) returns integer language sql as $f$
    select count(*)::integer from generate_subscripts(p_keys, 1) as s(i) where s.i > 1 and p_keys[s.i] = p_keys[s.i - 1] $f$;

  -- Only the fixtures are published inside this block; the prior's quality is 0.10.
  update public.games set status = 'hidden' where status = 'published';
  insert into private.feed_prior (id, play_rate, hold_rate, replay_rate, quality) values (true, 0.35, 0.40, 0.10, 0.10)
  on conflict (id) do update set quality = excluded.quality;

  insert into auth.users (id, aud, role, is_anonymous)
  select u, 'authenticated', 'authenticated', true from unnest(array[v_new, v_back, v_other]) as u;
  insert into public.profiles (id, former_guest_id, kind)
  select x.u, 'guestFirst' || x.k, 'anon' from unnest(array[v_new, v_back, v_other]) with ordinality as x(u, k);

  insert into public.games (id, source, template, title, creator, category, moods, length, definition, build_url, status)
  select x.id, x.source, x.template, x.id, x.creator, x.category, x.moods::text[], 'short',
    case when x.source = 'engine' then jsonb_build_object('id', x.id) end,
    case when x.source = 'engine' then null else '/builds/' || x.id || '/' end,
    'published'
  from (values
    ('sqltest-p01', 'engine', 'tap-timing', 'Ana', 'timing', '{rhythm}'),
    ('sqltest-p02', 'engine', 'tap-timing', 'Ben', 'timing', '{rhythm}'),
    ('sqltest-p03', 'engine', 'tap-timing', 'Cy', 'timing', '{rhythm}'),
    ('sqltest-p04', 'engine', 'runner', 'Dee', 'runner', '{chill}'),
    ('sqltest-p05', 'engine', 'runner', 'Eve', 'runner', '{chill}'),
    ('sqltest-p06', 'engine', 'runner', 'Fay', 'runner', '{chill}'),
    ('sqltest-p07', 'engine', 'flick', 'Gus', 'physics', '{aim}'),
    ('sqltest-p08', 'engine', 'flick', 'Hal', 'physics', '{aim}'),
    ('sqltest-p09', 'submitted', 'html5', 'Ivy', 'timing', '{silly}'),
    ('sqltest-p10', 'submitted', 'html5', 'Jo', 'timing', '{silly}'),
    ('sqltest-poor', 'engine', 'tap-timing', 'Kai', 'timing', '{brainy}'),
    ('sqltest-n01', 'engine', 'runner', 'Lu', 'runner', '{brainy}'),
    ('sqltest-n02', 'engine', 'tap-timing', 'Mo', 'timing', '{quick-reflex}'),
    ('sqltest-n03', 'engine', 'flick', 'Ned', 'physics', '{brainy}'),
    ('sqltest-n04', 'licensed', 'html5', 'Oz', 'physics', '{quick-reflex}'),
    ('sqltest-n05', 'engine', 'runner', 'Pat', 'runner', '{quick-reflex}'),
    ('sqltest-n06', 'engine', 'flick', 'Quin', 'physics', '{chill}')
  ) as x(id, source, template, creator, category, moods);

  -- Proven: 300 impressions or more and a quality of at least the prior's 0.10. Not proven: a known
  -- poor game (many impressions, below the prior) and the trial pool, most of it ranked above them all.
  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  select x.id, x.imp, 0.5, 0.5, 0.1, x.q, x.imp < 300
  from (values
    ('sqltest-p01', 2000, 0.30), ('sqltest-p02', 900, 0.22), ('sqltest-p03', 300, 0.10),
    ('sqltest-p04', 1500, 0.28), ('sqltest-p05', 700, 0.20), ('sqltest-p06', 400, 0.12),
    ('sqltest-p07', 1200, 0.26), ('sqltest-p08', 500, 0.15),
    ('sqltest-p09', 1100, 0.24), ('sqltest-p10', 600, 0.14),
    ('sqltest-poor', 5000, 0.09),
    ('sqltest-n01', 299, 0.60), ('sqltest-n02', 0, 0.55), ('sqltest-n03', 20, 0.50), ('sqltest-n04', 100, 0.45), ('sqltest-n05', 0, 0.40), ('sqltest-n06', 5, 0.05)
  ) as x(id, imp, q)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;

  -- The returning player saw five proven games three days ago.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestFc' || lpad(x.k::text, 3, '0'), v_back, 1, now() - interval '3 days', now() - interval '3 days', 'guestFirst2', 'sessFc01', x.g, 'x', 'impression', '{"position": 0}'
  from unnest(v_proven[1:5]) with ordinality as x(g, k);

  -- The proven rule agrees with the fixture.
  if (select count(*) from unnest(v_proven) as p(g) where private.game_is_proven(p.g)) <> 10
     or private.game_is_proven('sqltest-poor') or private.game_is_proven('sqltest-n01') or private.game_is_proven('sqltest-n02') then
    raise exception 'FAIL: the proven rule disagrees with the fixture';
  end if;
  passed := passed || format('proven = %s impressions or more and a quality of at least the prior''s (10 of the fixture''s 17)', private.rank_setting('proven_min_impressions'));

  -- A seed whose exploration slots include one inside the first 10 and one after them.
  select s into v_seed from generate_series(1, 500) as s
  where (private.explore_positions(s, 16))[1] < v_n and exists (select 1 from unnest(private.explore_positions(s, 16)) p where p between v_n and 15)
  order by s limit 1;
  v_explore := private.explore_positions(v_seed, 16);

  -- 1. A new player: the first 10 cards are proven games, no exploration slot among them, the opening
  --    still five different templates first; the trial pool gets its exploration slots after them.
  v_deal := pg_temp.deal(v_admin, v_new, true, v_seed);
  v_ids := pg_temp.ids(v_deal);
  v_slots := pg_temp.slots(v_deal);
  v_keys := pg_temp.keys(v_deal);
  if not (v_ids[1:v_n] <@ v_proven) or 'explore' = any (v_slots[1:v_n]) or cardinality(v_ids) <> 17 then
    raise exception 'FAIL: the new player''s deal is % (%)', v_ids, v_slots;
  end if;
  if (select count(distinct k) from unnest(v_keys[1:4]) as k) <> 4 or v_slots[1:5] <> array['opening', 'opening', 'opening', 'opening', 'opening'] or pg_temp.repeats(v_keys[1:v_n]) <> 0 then
    raise exception 'FAIL: the new player''s opening is % (%)', v_keys[1:5], v_slots[1:5];
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_deal) as c(card)
    where c.card ->> 'slot' = 'explore' and (c.card ->> 'position')::integer >= v_n and (c.card ->> 'position')::integer = any (v_explore)
  ) then
    raise exception 'FAIL: no exploration slot after the first cards: % (% at %)', v_ids, v_slots, v_explore;
  end if;
  passed := passed || format('a new player''s first %s cards are proven games (%s), no exploration slot among them; the trial pool''s slots follow (seed %s: %s)', v_n, array_to_string(v_slots[1:v_n], ' '), v_seed, array_to_string(v_explore, ', '));

  -- 2. The not personalized feed treats every session as a first visit: the same protection.
  v_deal := pg_temp.deal(v_admin, v_back, false, v_seed);
  if not ((pg_temp.ids(v_deal))[1:v_n] <@ v_proven) or 'explore' = any ((pg_temp.slots(v_deal))[1:v_n]) then
    raise exception 'FAIL: the not personalized deal is %', pg_temp.ids(v_deal);
  end if;
  passed := passed || 'the not personalized feed''s first cards are proven games too'::text;

  -- 3. A returning player is not protected: the trial games ranked above the proven ones come first.
  v_deal := pg_temp.deal(v_admin, v_back, true, v_seed);
  v_ids := pg_temp.ids(v_deal);
  v_slots := pg_temp.slots(v_deal);
  select count(*) into n from unnest(v_ids[1:v_n]) as d(id) where not (d.id = any (v_proven));
  if 'opening' = any (v_slots) or n < 5 or v_ids[1] <> 'sqltest-n01' then
    raise exception 'FAIL: the returning player''s deal is % (%)', v_ids, v_slots;
  end if;
  passed := passed || format('a returning player is not protected: %s games outside the proven pool in the first %s, by rank', n, v_n);

  -- 4. A deep link's game comes first, proven or not; the next cards are proven.
  v_deal := pg_temp.deal(v_admin, v_other, true, v_seed, 'sqltest-n02');
  v_ids := pg_temp.ids(v_deal);
  if v_ids[1] <> 'sqltest-n02' or v_deal -> 0 ->> 'slot' <> 'linked' or not (v_ids[2:v_n] <@ v_proven) then
    raise exception 'FAIL: the linked deal is %', v_ids;
  end if;
  passed := passed || 'a deep link''s game still comes first, the proven games after it'::text;

  -- 5. Few proven games: they come first (beating the creator cap: one creator owns all four), then the
  --    page fills from the rest, still without an exploration slot in the first 10.
  update public.games set status = 'hidden' where id = any (v_proven[5:10]);
  update public.games set creator = 'Ana' where id = any (v_proven[1:4]);
  v_deal := pg_temp.deal(v_admin, v_new, true, v_seed);
  v_ids := pg_temp.ids(v_deal);
  v_slots := pg_temp.slots(v_deal);
  if not (v_ids[1:4] <@ v_proven[1:4]) or cardinality(v_ids) <> 11 or 'explore' = any (v_slots[1:v_n]) then
    raise exception 'FAIL: with four proven games the deal is % (%)', v_ids, v_slots;
  end if;
  passed := passed || 'with only four proven games (one creator: the cap gives way) they come first, the page still fills, no exploration slot in the first 10'::text;

  raise exception 'PASS: all % first-impression checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
