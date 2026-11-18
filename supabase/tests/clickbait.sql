-- Step 26: rank on hold and return, not plays (the clickbait risk). Run in the SQL editor of the DEV
-- project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it empties the aggregates and scores and hides the project's own published games
-- (inside the block only), counts returns and comebacks from raw events, makes fixture games with
-- hourly counts and scores them, then checks: a clickbait-shaped game (high play rate, low hold, many
-- quick exits) ranks below a hold-shaped game (moderate play rate, high hold, returns) at equal
-- impressions, though step 25's formula would have put it first; 5 impressions with better raw rates
-- cannot beat 5,000; the penalty only kicks in above its thresholds and is capped; decay lowers an old
-- hit; the prior and the proven rule follow the new quality; the score ignores the game's own claims;
-- every number is a row of private.rank_config and an UPDATE there is read at once; feed_next deals the
-- hold-shaped game first (a new player, the not personalized feed, a returning player); and no client
-- reads the config or the scores, while a signed-in user (only) reads the job's status. The block
-- ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with
-- "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_now timestamptz := now();
  v_t uuid := gen_random_uuid();
  v_new uuid := gen_random_uuid();
  v_back uuid := gen_random_uuid();
  v_hour timestamptz := date_trunc('hour', now(), 'UTC') - interval '2 hours';
  v_old timestamptz := date_trunc('hour', now(), 'UTC') - interval '60 days';
  v_hold public.game_scores%rowtype;
  v_bait public.game_scores%rowtype;
  v_tiny public.game_scores%rowtype;
  v_tap public.game_scores%rowtype;
  v_fresh public.game_scores%rowtype;
  v_aged public.game_scores%rowtype;
  v_prior private.feed_prior%rowtype;
  v_row public.event_hourly%rowtype;
  v_gap double precision := private.rank_setting('clickbait_gap');
  v_qt double precision := private.rank_setting('quick_exit_threshold');
  v_max double precision := private.rank_setting('clickbait_max_penalty');
  v_z double precision := private.rank_setting('confidence_z');
  v_base double precision;
  v_q double precision;
  v_status jsonb;
  v_deal jsonb;
  v_ids text[];
  n bigint;
  passed text[] := '{}';
begin
  -- Helpers (temporary, rolled back with the rest), as in feed.sql: deal() is every page of a session.
  create function pg_temp.deal(p_admin text, p_user uuid, p_personal boolean, p_seed bigint)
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
      v_page := public.feed_next(v_cursor, 10, p_personal, p_seed, null, null);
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

  -- 1. Every number is a row of private.rank_config (step 25's, step 33's and step 26's), read through
  --    rank_setting; an UPDATE is read at once (no migration); an unknown name is refused.
  select count(*) into n from private.rank_config;
  if n < 41 or exists (
    select 1 from unnest(array['first_cards_proven', 'proven_min_impressions', 'proven_quality_ratio', 'weight_hold', 'weight_return', 'weight_replay',
      'weight_play', 'clickbait_gap', 'clickbait_gap_slope', 'quick_exit_threshold', 'quick_exit_slope', 'clickbait_max_penalty', 'strength_returns',
      'prior_return_rate', 'prior_quick_exit_rate']) as k(name)
    where not exists (select 1 from private.rank_config c where c.name = k.name)
  ) then
    raise exception 'FAIL: private.rank_config has % rows, or misses a name', n;
  end if;
  update private.rank_config set value = 0.9 where name = 'clickbait_gap';
  if private.rank_setting('clickbait_gap') <> 0.9 or private.clickbait_penalty(0.9, 0.3, 0) <> 0 then
    raise exception 'FAIL: an UPDATE of private.rank_config was not read (gap %)', private.rank_setting('clickbait_gap');
  end if;
  update private.rank_config set value = v_gap where name = 'clickbait_gap';
  begin
    perform private.rank_setting('no_such_number');
    raise exception 'FAIL: an unknown setting was answered' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  passed := passed || format('every number is a row of private.rank_config (%s), an UPDATE there is read at once, an unknown name is refused', n);

  -- 2. The penalty only kicks in above its thresholds, grows with the excess, and is capped.
  if private.clickbait_penalty(0.40 + v_gap - 0.01, 0.40, v_qt - 0.01) <> 0
     or abs(private.clickbait_penalty(0.40 + v_gap + 0.05, 0.40, 0) - private.rank_setting('clickbait_gap_slope') * 0.05) > 1e-9
     or abs(private.clickbait_penalty(0.30, 0.50, v_qt + 0.10) - private.rank_setting('quick_exit_slope') * 0.10) > 1e-9
     or private.clickbait_penalty(1, 0, 1) <> v_max then
    raise exception 'FAIL: the penalty below, above and at the cap: %, %, %, %', private.clickbait_penalty(0.40 + v_gap - 0.01, 0.40, v_qt - 0.01),
      private.clickbait_penalty(0.40 + v_gap + 0.05, 0.40, 0), private.clickbait_penalty(0.30, 0.50, v_qt + 0.10), private.clickbait_penalty(1, 0, 1);
  end if;
  v_base := private.rank_setting('weight_hold') * 0.6 + private.rank_setting('weight_return') * 0.5 + private.rank_setting('weight_replay') * 0.2 + private.rank_setting('weight_play') * 0.7;
  if abs(private.quality_score(0.7, 0.6, 0.2, 0.5, 0.1) - v_base) > 1e-9
     or abs(private.quality_score(0.9, 0.3, 0.2, 0.5, 0.1) - (private.rank_setting('weight_hold') * 0.3 + private.rank_setting('weight_return') * 0.5
        + private.rank_setting('weight_replay') * 0.2 + private.rank_setting('weight_play') * 0.9) * (1 - private.clickbait_penalty(0.9, 0.3, 0.1))) > 1e-9 then
    raise exception 'FAIL: quality_score is not the weighted mean times (1 - penalty)';
  end if;
  passed := passed || format('the penalty is 0 up to a play-rate lead of %s and a quick-exit rate of %s, grows past them, at most %s', v_gap, v_qt, v_max);

  -- A clean slate for the block (everything is rolled back at the end).
  delete from public.game_scores where true;
  delete from private.feed_prior where true;
  delete from public.event_hourly where true;
  update public.games set status = 'hidden' where status = 'published';

  insert into auth.users (id, aud, role, is_anonymous)
  select u, 'authenticated', 'authenticated', true from unnest(array[v_t, v_new, v_back]) as u;
  insert into public.profiles (id, former_guest_id, kind)
  select x.u, 'guestBait' || x.k, 'anon' from unnest(array[v_t, v_new, v_back]) with ordinality as x(u, k);

  -- 3. Returns and comebacks, counted from raw events. Session 1: the game came back after being
  --    played (return, played), the player played it twice (one comeback, not two). Session 2: it
  --    came back but had never been played (no chance to come back), then was played. Session 3:
  --    played without a return. Session 4: came back after being played, not played again.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestCb' || lpad(x.k::text, 3, '0'), v_t, 1, v_hour + make_interval(mins => x.k), v_now - interval '1 minute', 'guestBait1', x.s, 'sqltest-cb-agg', 'runner', x.name, x.data::jsonb
  from (values
    (1, 'sessCb01', 'impression', '{"position": 0}'),
    (2, 'sessCb01', 'return', '{"daysSince": 2, "played": true}'),
    (3, 'sessCb01', 'play-start', '{}'),
    (4, 'sessCb01', 'replay', '{}'),
    (5, 'sessCb01', 'play-start', '{}'),
    (6, 'sessCb02', 'impression', '{"position": 1}'),
    (7, 'sessCb02', 'return', '{"daysSince": 1}'),
    (8, 'sessCb02', 'play-start', '{}'),
    (9, 'sessCb03', 'impression', '{"position": 2}'),
    (10, 'sessCb03', 'play-start', '{}'),
    (11, 'sessCb04', 'impression', '{"position": 3}'),
    (12, 'sessCb04', 'return', '{"daysSince": 5, "played": true}'),
    (13, 'sessCb04', 'skip', '{"seconds": 2.1}')
  ) as x(k, s, name, data);
  perform private.aggregate_events_hourly(v_now);
  select * into v_row from public.event_hourly where game = 'sqltest-cb-agg' and hour = v_hour;
  if not found or (v_row.returns, v_row.played_returns, v_row.return_plays, v_row.plays) is distinct from (3, 2, 1, 4) then
    raise exception 'FAIL: returns and comebacks counted as %', row_to_json(v_row);
  end if;
  passed := passed || 'the aggregation counts the returns of a played game (2 of 3) and the comebacks: the first play of the game in such a session only (1)'::text;
  -- Only the fixtures' counts from here on.
  delete from public.event_hourly where true;

  -- 4. Fixture games. Equal impressions (5,000): hold-shaped (plays 35 %, holds 70 % of plays, replays
  --    20 %, quick exits 5 %, 60 % of returning players play it again) and clickbait-shaped (plays 90 %,
  --    holds 35 %, replays 5 %, quick exits 50 %, 10 % come back), and a tappable game that also holds
  --    (plays 70 %, holds 60 %). A typical game with 20,000 impressions keeps the catalog prior ordinary.
  --    Tiny: 5 impressions, every raw rate better than the hold-shaped game's. A hit, two hours old and
  --    the same counts 60 days old.
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  select x.id, 'engine', x.template, x.id, x.creator, x.category, x.moods::text[], 'short', jsonb_build_object('id', x.id), 'published'
  from (values
    ('sqltest-hold', 'runner', 'Ana', 'runner', '{chill}'),
    ('sqltest-bait', 'tap-timing', 'Ben', 'timing', '{quick-reflex}'),
    ('sqltest-tap', 'flick', 'Cy', 'physics', '{aim}'),
    ('sqltest-plain', 'tap-timing', 'Dee', 'timing', '{rhythm}'),
    ('sqltest-tiny', 'flick', 'Eve', 'physics', '{silly}'),
    ('sqltest-fresh', 'tap-timing', 'Fay', 'timing', '{brainy}'),
    ('sqltest-aged', 'flick', 'Gus', 'physics', '{brainy}')
  ) as x(id, template, creator, category, moods);

  insert into public.event_hourly (game, hour, impressions, plays, holds, replays, quick_exits, played_returns, return_plays) values
    ('sqltest-hold', v_hour, 5000, 1750, 1225, 350, 88, 400, 240),
    ('sqltest-bait', v_hour, 5000, 4500, 1575, 225, 2250, 400, 40),
    ('sqltest-tap', v_hour, 5000, 3500, 2100, 350, 350, 400, 120),
    ('sqltest-plain', v_hour, 20000, 7000, 2800, 700, 1400, 1000, 300),
    ('sqltest-tiny', v_hour, 5, 4, 4, 2, 0, 1, 1),
    ('sqltest-fresh', v_hour, 400, 140, 98, 28, 7, 40, 24),
    ('sqltest-aged', v_old, 400, 140, 98, 28, 7, 40, 24);

  perform private.score_games(v_now);
  select * into v_hold from public.game_scores where game = 'sqltest-hold';
  select * into v_bait from public.game_scores where game = 'sqltest-bait';
  select * into v_tap from public.game_scores where game = 'sqltest-tap';
  select * into v_tiny from public.game_scores where game = 'sqltest-tiny';
  select * into v_fresh from public.game_scores where game = 'sqltest-fresh';
  select * into v_aged from public.game_scores where game = 'sqltest-aged';
  select * into v_prior from private.feed_prior where id;
  if v_hold.game is null or v_bait.game is null or v_tiny.game is null or v_prior.id is null then
    raise exception 'FAIL: score_games wrote no row for a fixture';
  end if;
  if exists (select 1 from public.game_scores where formula <> 'hold-return-v1') then
    raise exception 'FAIL: a score was not written by the step 26 formula';
  end if;

  -- 5. Clickbait loses at equal impressions, though step 25's formula (play x hold x (1 + replay), on
  --    the same smoothed rates) would have ranked it first.
  if not (v_bait.quality < v_hold.quality and v_bait.play_rate > v_hold.play_rate
          and v_bait.play_rate * v_bait.hold_rate * (1 + v_bait.replay_rate) > v_hold.play_rate * v_hold.hold_rate * (1 + v_hold.replay_rate)) then
    raise exception 'FAIL: clickbait % against hold %', row_to_json(v_bait), row_to_json(v_hold);
  end if;
  passed := passed || format('at 5,000 impressions each the clickbait-shaped game (plays %s, holds %s, quick exits %s, penalty %s) scores %s, the hold-shaped one %s; step 25''s formula would have ranked them %s over %s',
    round(v_bait.play_rate::numeric, 3), round(v_bait.hold_rate::numeric, 3), round(v_bait.quick_exit_rate::numeric, 3), round(v_bait.clickbait_penalty::numeric, 3),
    round(v_bait.quality::numeric, 4), round(v_hold.quality::numeric, 4),
    round((v_bait.play_rate * v_bait.hold_rate * (1 + v_bait.replay_rate))::numeric, 4), round((v_hold.play_rate * v_hold.hold_rate * (1 + v_hold.replay_rate))::numeric, 4));

  -- 6. The penalty in the scores: the clickbait game pays it (its quality is the weighted mean times
  --    1 - penalty); the hold-shaped game and the tappable one that holds (a play-rate lead under the
  --    allowance) pay none.
  v_base := private.rank_setting('weight_hold') * v_bait.hold_rate + private.rank_setting('weight_return') * v_bait.return_rate
    + private.rank_setting('weight_replay') * v_bait.replay_rate + private.rank_setting('weight_play') * v_bait.play_rate;
  if not (v_bait.clickbait_penalty > 0.3 and abs(v_bait.quality - v_base * (1 - v_bait.clickbait_penalty)) < 1e-9
          and v_hold.clickbait_penalty = 0 and v_tap.clickbait_penalty = 0 and v_tap.play_rate - v_tap.hold_rate between 0 and v_gap
          and v_tap.quality > v_bait.quality) then
    raise exception 'FAIL: the penalty in the scores (bait %, hold %, tap %)', row_to_json(v_bait), row_to_json(v_hold), row_to_json(v_tap);
  end if;
  passed := passed || format('the clickbait game loses %s %% of its quality; a game that is tapped AND holds (plays %s, holds %s) loses nothing',
    round((100 * v_bait.clickbait_penalty)::numeric, 1), round(v_tap.play_rate::numeric, 3), round(v_tap.hold_rate::numeric, 3));

  -- 7. 5 impressions cannot beat 5,000 of similar quality: every raw rate of tiny is better, every
  --    smoothed rate and the quality are lower.
  if not (v_tiny.quality < v_hold.quality and v_tiny.hold_rate < v_hold.hold_rate and v_tiny.return_rate < v_hold.return_rate
          and v_tiny.in_trial and not v_hold.in_trial) then
    raise exception 'FAIL: 5 impressions beat 5,000 (tiny %, hold %)', row_to_json(v_tiny), row_to_json(v_hold);
  end if;
  passed := passed || format('5 impressions with better raw rates cannot beat 5,000 (quality %s < %s)', round(v_tiny.quality::numeric, 4), round(v_hold.quality::numeric, 4));

  -- 8. Decay: the same hit 60 days old weighs about 5 % and scores lower.
  if not (v_aged.weighted_impressions < 0.1 * v_aged.impressions and v_fresh.weighted_impressions > 0.99 * v_fresh.impressions
          and v_aged.quality < v_fresh.quality and v_aged.return_rate < v_fresh.return_rate) then
    raise exception 'FAIL: decay (fresh %, aged %)', row_to_json(v_fresh), row_to_json(v_aged);
  end if;
  passed := passed || format('time decay: the same hit 60 days old scores %s, two hours old %s', round(v_aged.quality::numeric, 4), round(v_fresh.quality::numeric, 4));

  -- 9. The prior: a game without data gets the formula on the catalog's smoothed means; the clickbait
  --    game is below it (not proven, step 33), the hold-shaped game above (proven).
  v_q := private.quality_score(
    private.smoothed(0, 0, v_prior.play_rate, private.rank_setting('strength_impressions'), v_z),
    private.smoothed(0, 0, v_prior.hold_rate, private.rank_setting('strength_plays'), v_z),
    private.smoothed(0, 0, v_prior.replay_rate, private.rank_setting('strength_plays'), v_z),
    private.smoothed(0, 0, v_prior.return_rate, private.rank_setting('strength_returns'), v_z),
    private.smoothed(0, 0, v_prior.quick_exit_rate, private.rank_setting('strength_plays'), v_z));
  if abs(v_prior.quality - v_q) > 1e-9 or abs(private.prior_quality() - v_q) > 1e-9
     or private.game_is_proven('sqltest-bait') or not private.game_is_proven('sqltest-hold') then
    raise exception 'FAIL: the prior % (expected %), proven bait %, hold %', row_to_json(v_prior), v_q, private.game_is_proven('sqltest-bait'), private.game_is_proven('sqltest-hold');
  end if;
  passed := passed || format('a game without data sits at the prior (%s); the clickbait game is below it and not proven, the hold-shaped game proven', round(v_q::numeric, 4));

  -- 10. The game's own claims count for nothing: rewrite everything the creator controls on the games
  --     row (definition with numbers in it, preview, length, tags, title) and score again: same quality.
  update public.games set definition = '{"id": "sqltest-bait", "quality": 1, "holdRate": 1, "plays": 999999}'::jsonb,
    preview = '{"seconds": 30, "holds": 1}'::jsonb, length = 'medium', moods = '{chill,aim,rhythm}', title = 'Best game ever, 100% hold'
  where id = 'sqltest-bait';
  perform private.score_games(v_now);
  if (select s.quality from public.game_scores s where s.game = 'sqltest-bait') is distinct from v_bait.quality then
    raise exception 'FAIL: the creator''s fields moved the score';
  end if;
  passed := passed || 'the score ignores the game''s own claims: its definition, preview, length, tags and title changed, its quality did not'::text;

  -- 11. feed_next deals the hold-shaped game first: a new player (proven first, step 33), the not
  --     personalized feed, and a returning player who has seen the other five (the two unseen games
  --     by rank: hold-shaped, then clickbait).
  v_deal := pg_temp.deal(v_admin, v_new, true, 7);
  v_ids := pg_temp.ids(v_deal);
  if v_ids[1] <> 'sqltest-hold' or array_position(v_ids, 'sqltest-bait') < 2 or cardinality(v_ids) <> 7 then
    raise exception 'FAIL: the new player''s deal is %', v_ids;
  end if;
  v_deal := pg_temp.deal(v_admin, v_back, false, 7);
  if (pg_temp.ids(v_deal))[1] <> 'sqltest-hold' then raise exception 'FAIL: the not personalized deal is %', pg_temp.ids(v_deal); end if;
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestCbS' || x.k, v_back, 1, v_now - interval '3 days', v_now - interval '3 days', 'guestBait3', 'sessCbS1', x.g, 'x', 'impression', '{"position": 0}'
  from unnest(array['sqltest-tap', 'sqltest-plain', 'sqltest-tiny', 'sqltest-fresh', 'sqltest-aged']) with ordinality as x(g, k);
  v_deal := pg_temp.deal(v_admin, v_back, true, 7);
  v_ids := pg_temp.ids(v_deal);
  if v_ids[1:2] <> array['sqltest-hold', 'sqltest-bait'] or v_deal -> 0 ->> 'slot' <> 'ranked'
     or (v_deal -> 0 ->> 'score')::float8 <= (v_deal -> 1 ->> 'score')::float8 then
    raise exception 'FAIL: the returning player''s deal is % (%)', v_ids, v_deal;
  end if;
  passed := passed || format('feed_next deals the hold-shaped game first: to a new player, with personalization off, and to a returning player (%s)', array_to_string(v_ids[1:2], ', '));

  -- 12. Who may read what: no client reads the config, the scores or calls the formula; a signed-in
  --     user (anonymous included) reads the job's status, a request without a session does not.
  perform set_config('request.jwt.claims', json_build_object('sub', v_new, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform count(*) from private.rank_config;
    raise exception 'FAIL: a client read private.rank_config' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.quality_score(0.5, 0.5, 0.1, 0.3, 0.1);
    raise exception 'FAIL: a client called quality_score' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.game_scores;
    raise exception 'FAIL: a client read game_scores' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  v_status := public.ranking_status();
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.ranking_status();
    raise exception 'FAIL: a request without a session read the ranking status' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.game_scores;
  if jsonb_typeof(v_status -> 'runs') <> 'array' or (v_status ->> 'scored')::bigint <> n or (v_status -> 'formulas' ->> 'hold-return-v1')::bigint <> n then
    raise exception 'FAIL: the ranking status is %', v_status;
  end if;
  passed := passed || format('no client reads the config or the scores or calls the formula; a signed-in user reads the job''s status (%s runs listed, %s scores by hold-return-v1), a request without a session cannot',
    jsonb_array_length(v_status -> 'runs'), n);

  raise exception 'PASS: all % clickbait checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
