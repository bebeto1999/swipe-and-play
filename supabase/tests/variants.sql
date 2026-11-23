-- v1.2 step 3 (`crvarnt`): template variants (template_shape's variants, private.game_variant and
-- variant_key, the generated public.games.variant, creator_game_issue on the variant params, feed_next's
-- spread counting template plus variant). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko)
-- after the migrations and supabase/seed/games.sql. Never on prod.
--
-- One DO block, as the editor's admin: the shapes list the variants with their defaults; game_variant names the
-- values off their defaults in the manifest's order ('' on the defaults, for a template without variants, for
-- no params); variant_key joins it to the order key; a creator game with variants passes creator_game_issue and
-- one with a made-up move, a "yes" for hold notes or a number for wind is refused in its field; the games
-- mirror's generated variant follows a row's definition, is '' for every catalog game made before the variants
-- and names the four variant games of the seed; and feed_next, dealing only fixtures (the project's own games
-- hidden inside the block) to a new player: one tap game and six runners (three plain, three that duck) come
-- with no two neighbours of the same template and variant, where the old spread put the three plain runners
-- in a row; three tap games and three runners still alternate by template. The block ALWAYS ends with an error
-- on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or
-- "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_player uuid := gen_random_uuid();
  v_runner jsonb := '{"id":"c-sqlvar0001","template":"runner","version":"1.1.0","title":"Duck Dash","creator":"Ana","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{"move":"double-jump","powerup":"shield"},"texts":{"title":"Duck Dash"},"levels":[{"pattern":"flat","seed":1}]}';
  v_tap jsonb := '{"id":"c-sqlvar0002","template":"tap-timing","version":"1.1.0","title":"Lanes","creator":"Ana","source":"engine","tags":["rhythm"],"length":"short","assets":{"hero":"/library/tap-timing/hero/beach.svg","target":"/library/tap-timing/target/beach.svg","hit":"/library/tap-timing/hit/soft.wav"},"params":{"lanes":"three","holds":true},"texts":{"title":"Lanes"},"levels":[{"pattern":"steady","seed":1}]}';
  v_flick jsonb := '{"id":"c-sqlvar0003","template":"flick","version":"1.1.0","title":"Gusts","creator":"Ana","source":"engine","tags":["aim"],"length":"short","assets":{"puck":"/library/flick/puck/desert.svg","goal":"/library/flick/goal/desert.svg","score":"/library/flick/score/chip.wav"},"params":{"moving":true,"wind":true},"texts":{"title":"Gusts"},"levels":[{"pattern":"open","seed":1}]}';
  v_case record;
  v_issue text;
  v_cards jsonb;
  v_vkeys text[];
  v_keys text[];
  v_count integer;
  passed text[] := '{}';
begin
  -- Helpers (temporary, rolled back with the rest): one whole non-personalized session as the player.
  create function pg_temp.deal(p_admin text, p_user uuid) returns jsonb language plpgsql as $f$
  declare
    v_page jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', true)::text, true);
    perform set_config('role', 'authenticated', true);
    v_page := public.feed_next(null, 20, false, 11);
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_page -> 'cards';
  end $f$;
  create function pg_temp.keys(p_cards jsonb, p_variant boolean) returns text[] language sql as $f$
    select coalesce(array_agg(case when p_variant then private.variant_key(g.source, g.template, g.variant) else private.order_key(g.source, g.template) end order by c.ord), '{}')
    from jsonb_array_elements(p_cards) with ordinality as c(card, ord) join public.games g on g.id = c.card ->> 'game' $f$;
  create function pg_temp.repeats(p_keys text[]) returns integer language sql as $f$
    select count(*)::integer from generate_subscripts(p_keys, 1) as s(i) where s.i > 1 and p_keys[s.i] = p_keys[s.i - 1] $f$;

  -- 1. The shapes.
  if private.template_shape('runner') -> 'variants' <> '[{"id":"move","default":"jump"},{"id":"obstacles","default":"crates"},{"id":"powerup","default":"none"}]'::jsonb
    or private.template_shape('tap-timing') -> 'variants' <> '[{"id":"lanes","default":"one"},{"id":"holds","default":false}]'::jsonb
    or private.template_shape('flick') -> 'variants' <> '[{"id":"moving","default":false},{"id":"wind","default":false}]'::jsonb
    or private.template_shape('quiz') ? 'variants'
    or private.template_shape('runner') #>> '{params,move,type}' <> 'choice' or private.template_shape('tap-timing') #>> '{params,holds,type}' <> 'boolean' then
    raise exception 'FAIL: template_shape variants: %, %, %', private.template_shape('runner') -> 'variants', private.template_shape('tap-timing') -> 'variants', private.template_shape('flick') -> 'variants';
  end if;
  passed := passed || 'template_shape lists each action template''s variants with their defaults (none for quiz)'::text;

  -- 2. game_variant and variant_key.
  for v_case in
    select * from (values
      ('runner', '{}'::jsonb, ''),
      ('runner', '{"move":"jump","obstacles":"crates","powerup":"none","speed":9}'::jsonb, ''),
      ('runner', '{"powerup":"shield","move":"double-jump"}'::jsonb, 'double-jump+shield'),
      ('runner', '{"move":"duck","obstacles":"towers","powerup":"magnet"}'::jsonb, 'duck+towers+magnet'),
      ('runner', '{"move":3}'::jsonb, ''),
      ('tap-timing', '{"lanes":"three","holds":true}'::jsonb, 'three+holds'),
      ('tap-timing', '{"holds":false,"lanes":"two"}'::jsonb, 'two'),
      ('flick', '{"moving":true,"wind":true}'::jsonb, 'moving+wind'),
      ('quiz', '{"timer":5}'::jsonb, ''),
      ('html5', null::jsonb, '')
    ) as t(template, params, expected)
  loop
    if private.game_variant(v_case.template, v_case.params) is distinct from v_case.expected then
      raise exception 'FAIL: game_variant(%, %) = %, expected %', v_case.template, v_case.params, private.game_variant(v_case.template, v_case.params), v_case.expected;
    end if;
  end loop;
  if private.variant_key('engine', 'runner', 'duck') <> 'runner:duck' or private.variant_key('engine', 'runner', '') <> 'runner' or private.variant_key('submitted', 'html5', null) <> 'html5' then
    raise exception 'FAIL: variant_key: %, %', private.variant_key('engine', 'runner', 'duck'), private.variant_key('engine', 'runner', '');
  end if;
  passed := passed || 'game_variant names the values off their defaults in order (empty on the defaults, for quiz and for a build) and variant_key joins it to the order key'::text;

  -- 3. A creator game's variant params are checked like any param.
  v_issue := coalesce(private.creator_game_issue(v_runner), private.creator_game_issue(v_tap), private.creator_game_issue(v_flick));
  if v_issue is not null then raise exception 'FAIL: a double-jump runner with a shield, a three-lane tap game with hold notes or a windy flick game with moving goals was refused: %', v_issue; end if;
  for v_case in
    select * from (values
      ('a made-up move', jsonb_set(v_runner, '{params,move}', '"fly"'), 'params.move: one of its choices'),
      ('a laser power-up', jsonb_set(v_runner, '{params,powerup}', '"laser"'), 'params.powerup: one of its choices'),
      ('hold notes "yes"', jsonb_set(v_tap, '{params,holds}', '"yes"'), 'params.holds: true or false'),
      ('four lanes', jsonb_set(v_tap, '{params,lanes}', '"four"'), 'params.lanes: one of its choices'),
      ('wind 1', jsonb_set(v_flick, '{params,wind}', '1'), 'params.wind: true or false')
    ) as t(what, game, expected)
  loop
    v_issue := private.creator_game_issue(v_case.game);
    if v_issue is null or position(v_case.expected in v_issue) = 0 then
      raise exception 'FAIL: %: expected "%", got %', v_case.what, v_case.expected, coalesce(v_issue, 'nothing');
    end if;
  end loop;
  passed := passed || 'creator_game_issue takes a double-jump runner with a shield, a three-lane tap game with hold notes and a windy flick game with moving goals, and refuses a made-up move or power-up, hold notes "yes", four lanes and wind 1 in their fields'::text;

  -- 4. The generated column follows the definition; the seed's games carry theirs.
  insert into public.games (id, source, template, title, creator, category, length, definition, status)
  values ('sqltest-var', 'engine', 'runner', 'V', 'T', 'runner', 'short', v_runner, 'review');
  if (select variant from public.games where id = 'sqltest-var') <> 'double-jump+shield' then raise exception 'FAIL: the generated variant of a new row'; end if;
  update public.games set definition = jsonb_set(definition, '{params}', '{"move":"duck"}') where id = 'sqltest-var';
  if (select variant from public.games where id = 'sqltest-var') <> 'duck' then raise exception 'FAIL: the generated variant after an update'; end if;
  select count(*) into v_count from public.games g
  where g.submitted_by is null and g.status = 'published' and (
    (g.id = 'candy-limbo' and g.variant = 'duck+magnet') or (g.id = 'lava-leap' and g.variant = 'double-jump+towers+shield')
    or (g.id = 'tide-lanes' and g.variant = 'three+holds') or (g.id = 'mesa-gusts' and g.variant = 'moving+wind'));
  if v_count <> 4 then raise exception 'FAIL: the catalog mirror has % of the four variant games with their variants (apply supabase/seed/games.sql)', v_count; end if;
  select count(*) into v_count from public.games g
  where g.submitted_by is null and g.id in ('neon-metronome', 'ring-of-fire', 'bouncy-bongo', 'disco-drops', 'dune-dash', 'midnight-rooftops', 'dusk-dino', 'moon-hop', 'backyard-hoops', 'ice-puck-panic', 'sandcastle-siege', 'pinball-alley', 'rope-drop', 'planet-pop-quiz', 'pop-parade')
    and g.variant = '';
  if v_count <> 15 then raise exception 'FAIL: % of 15 catalog games made before the variants have an empty variant', v_count; end if;
  passed := passed || 'games.variant follows each row''s definition (insert and update), is empty for the catalog games made before and names the four variant games'::text;

  -- 5. The feed: only fixtures are published inside this block; none is proven (the prior is above them all)
  --    and none is a trial game, so the opening and the ranked slot alone deal them.
  update public.games set status = 'hidden' where status = 'published';
  insert into private.feed_prior (id, play_rate, hold_rate, replay_rate, quality) values (true, 0.35, 0.40, 0.10, 0.35)
  on conflict (id) do update set quality = excluded.quality;
  insert into auth.users (id, aud, role, is_anonymous) values (v_player, 'authenticated', 'authenticated', true);
  insert into public.profiles (id, former_guest_id, kind) values (v_player, 'guestVariant1', 'anon');
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  select x.id, 'engine', x.template, x.id, x.creator, x.category, '{silly}'::text[], 'short', jsonb_build_object('id', x.id, 'params', x.params::jsonb), 'published'
  from (values
    ('sqltest-v-t1', 'tap-timing', 'Ada', 'timing', '{}'),
    ('sqltest-v-p1', 'runner', 'Bea', 'runner', '{}'),
    ('sqltest-v-p2', 'runner', 'Cy', 'runner', '{}'),
    ('sqltest-v-p3', 'runner', 'Dee', 'runner', '{"move":"jump"}'),
    ('sqltest-v-d1', 'runner', 'Eli', 'runner', '{"move":"duck"}'),
    ('sqltest-v-d2', 'runner', 'Fay', 'runner', '{"move":"duck"}'),
    ('sqltest-v-d3', 'runner', 'Gus', 'runner', '{"move":"duck"}')
  ) as x(id, template, creator, category, params);
  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  select x.id, 1000, 0.5, 0.5, 0.1, x.q, false
  from (values ('sqltest-v-t1', 0.30), ('sqltest-v-p1', 0.29), ('sqltest-v-p2', 0.28), ('sqltest-v-p3', 0.27), ('sqltest-v-d1', 0.20), ('sqltest-v-d2', 0.19), ('sqltest-v-d3', 0.18)) as x(id, q)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;

  v_cards := pg_temp.deal(v_admin, v_player);
  v_vkeys := pg_temp.keys(v_cards, true);
  if jsonb_array_length(v_cards) <> 7 or pg_temp.repeats(v_vkeys) <> 0 then
    raise exception 'FAIL: one tap game and six runners (three plain, three ducking): % repeats of template plus variant in %', pg_temp.repeats(v_vkeys), v_vkeys;
  end if;
  passed := passed || format('one tap game and six runners (three plain, three ducking) come with no two neighbours of one template and variant (%s)', array_to_string(v_vkeys, ', '));

  -- Template spacing first: three tap games and three runners (one ducking) alternate by template.
  update public.games set status = 'hidden' where id in ('sqltest-v-p3', 'sqltest-v-d2', 'sqltest-v-d3');
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  select x.id, 'engine', 'tap-timing', x.id, x.creator, 'timing', '{silly}'::text[], 'short', jsonb_build_object('id', x.id, 'params', '{"lanes":"two"}'::jsonb), 'published'
  from (values ('sqltest-v-t2', 'Hal'), ('sqltest-v-t3', 'Ivy')) as x(id, creator);
  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  select x.id, 1000, 0.5, 0.5, 0.1, x.q, false from (values ('sqltest-v-t2', 0.25), ('sqltest-v-t3', 0.24)) as x(id, q)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;
  v_cards := pg_temp.deal(v_admin, v_player);
  v_keys := pg_temp.keys(v_cards, false);
  if jsonb_array_length(v_cards) <> 6 or pg_temp.repeats(v_keys) <> 0 then
    raise exception 'FAIL: three tap games and three runners: % template repeats in %', pg_temp.repeats(v_keys), v_keys;
  end if;
  passed := passed || 'three tap games and three runners still alternate by template'::text;

  raise exception 'PASS: all % variant checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end
$test$;
