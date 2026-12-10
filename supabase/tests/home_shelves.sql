-- Home B's shelves (20261210100000_home_shelves.sql: private.home_day_games, private.home_day_ok, private.home_day_pick,
-- public.home_shelves). Run in the SQL editor after the migrations, that one last (it needs 20261210030000_weekly_crowns.sql,
-- 20261210080000_milestones.sql and everything before them). Written with the migration, NOT RUN yet (no Postgres on the
-- building PC): paste the migration and this file as ONE query first (the closing error rolls both back, a dry run), then,
-- once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: it makes adult accounts (Ana, verified with a photo; Ben; Cy, a creator; Lou), a teen
-- creator (Tia), a held creator (Hal) and a guest (Gus, no handle); games (two keepers of Cy's, a game catching on of Ana's,
-- Tia's, Hal's held one, one in review, an old engine game, one with too few plays, one played only 8 days ago, one whose
-- best is hidden, one Ben reported, two house games); hourly counts far past any real game's; bests, and Ben's crown of
-- this week; then reads home_shelves AS those players (the "authenticated" role with their JWT claims, as PostgREST does)
-- and as a caller without a session ("anon"), checking: everyone calls home_shelves and no client reaches the private
-- parts; the answer's shape and day; one game of the day for everyone, the best keeper, never a held, unpublished, engine,
-- teen's, too-little-played or out-of-window game, kept all day while the numbers move, picked again when it stops being
-- eligible, none for a caller who reported it; its best with the record pill's faces; the date turns the pick, a recent
-- pick waits, too little data gives a house game; Trending by plays with no number on a teen's game, the safety filters,
-- the caller's reports, the 7 days; Crowns up for grabs by plays, faces through record_holder, never the caller's own best
-- or this week's crown, never a hidden best, a held, teen's or engine game; security definer with an empty search_path.
-- The live database's own games, players and counts stay in the answers, so the checks look at the test's rows ("sqlshelf-")
-- and at positions only where the test's numbers decide them (they are far larger than a real week's). The game of the
-- day's numbers are set for the test (private.rank_config, rolled back): the best keeper alone (shelf_day_pool 1), and the
-- days the test looks at start with no kept pick.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: the message starts with "PASS"
-- when every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes (home_shelves keeps the day's pick) is its own statement before any IF that reads the
-- tables it wrote.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  h uuid := gen_random_uuid();
  gu uuid := gen_random_uuid();
  v_photo text;
  v_house text;
  v_today date := (now() at time zone 'UTC')::date;
  v_week date := private.crown_week(now());
  v_hour timestamptz := date_trunc('hour', now()) - interval '1 hour';
  v_claim bigint;
  v_min double precision;
  v_d date;
  v_g1 text;
  v_g2 text;
  v_w text;
  v_anon jsonb;
  v_gus jsonb;
  v_ben jsonb;
  v_ana jsonb;
  v_lou jsonb;
  v_one jsonb;
  v_ids text[];
  v_case record;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  -- A call without a session (the publishable key alone).
  create function pg_temp.anon(p_admin text, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('role', 'anon', true);
    begin
      execute p_sql into v_out;
    exception when others then
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm);
    end;
    perform set_config('role', p_admin, true);
    return v_out;
  end $f$;
  -- A shown best: its claim, then the best (hidden by reports when p_hidden).
  create function pg_temp.best(p_user uuid, p_game text, p_score double precision, p_hidden boolean)
  returns void language plpgsql as $f$
  declare v_id bigint;
  begin
    insert into private.record_claims (user_id, game, score, seconds, verdict, at, closed_at) values (p_user, p_game, p_score, 20, 'record', now(), now()) returning id into v_id;
    insert into public.game_records (game, user_id, score, seconds, claim, at, hidden_at) values (p_game, p_user, p_score, 20, v_id, now(), case when p_hidden then now() end);
  end $f$;
  -- The test's games of a list in an answer ("trending" or "crowns"), in order.
  create function pg_temp.ours(p_answer jsonb, p_list text)
  returns text[] language sql as $f$
    select coalesce(array_agg(e.x ->> 'game' order by e.o), '{}') from jsonb_array_elements(p_answer -> p_list) with ordinality as e(x, o) where e.x ->> 'game' like 'sqlshelf-%'
  $f$;
  -- One game's entry in a list of an answer, or null.
  create function pg_temp.entry(p_answer jsonb, p_list text, p_game text)
  returns jsonb language sql as $f$
    select e.x from jsonb_array_elements(p_answer -> p_list) as e(x) where e.x ->> 'game' = p_game limit 1
  $f$;

  -- The players.
  v_photo := 'photos/' || a::text || '/' || encode(sha256(convert_to('sqlshelf-ana-photo', 'UTF8')), 'hex') || '.webp';
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (l, false), (t, false), (h, false), (gu, true)) as v(id, anon);
  -- Tia is a teen: no photo, no name (profiles_adult_face).
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (a, 'guestShA', 'account', 'adult', null, 'sqlshelf_ana', 'star-pink', 'visible', v_photo, 'Ana Shelfson', true),
    (b, 'guestShB', 'account', 'adult', null, 'sqlshelf_ben', 'wave-pink', 'visible', null, null, false),
    (c, 'guestShC', 'account', 'adult', null, 'sqlshelf_cy', 'bolt-lime', 'visible', null, null, false),
    (l, 'guestShL', 'account', 'adult', null, 'sqlshelf_lou', 'moon-paper', 'visible', null, null, false),
    (t, 'guestShT', 'account', 'teen', null, 'sqlshelf_tia', 'note-ink', 'visible', null, null, false),
    (h, 'guestShH', 'account', 'adult', null, 'sqlshelf_hal', 'leaf-lime', 'review', null, null, false),
    (gu, 'guestShG', 'anon', 'adult', null, null, null, 'visible', null, null, false);

  -- The house account (the live one; a stand-in if the database has none).
  select hc.handle into v_house from private.house_creators hc order by hc.handle limit 1;
  if v_house is null then
    insert into private.house_creators (handle, name, avatar) values ('sqlshelfhouse', 'Swipe And Play', 'star-pink');
    v_house := 'sqlshelfhouse';
  end if;

  -- The games.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, v.hidden, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.owner,
    case when v.owner is null then null else now() - interval '20 days' end, now() - interval '20 days'
  from (values
    ('sqlshelf-top', 'Shelf Top', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-next', 'Shelf Next', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-hot', 'Shelf Hot', 'sqlshelf_ana', a, false, 'published'),
    ('sqlshelf-teen', 'Shelf Teen', 'sqlshelf_tia', t, false, 'published'),
    ('sqlshelf-held', 'Shelf Held', 'sqlshelf_hal', h, true, 'published'),
    ('sqlshelf-review', 'Shelf Review', 'sqlshelf_cy', c, false, 'review'),
    ('sqlshelf-few', 'Shelf Few', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-old', 'Shelf Old', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-hidden', 'Shelf Hidden Best', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-reported', 'Shelf Reported', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-gus', 'Shelf Gus', 'sqlshelf_cy', c, false, 'published'),
    ('sqlshelf-house1', 'Shelf House 1', v_house, null, false, 'published'),
    ('sqlshelf-house2', 'Shelf House 2', v_house, null, false, 'published')
  ) as v(id, title, handle, owner, hidden, status);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  values ('sqlshelf-engine', 'engine', 'runner', 'Shelf Engine', 'Swipe And Play', 'runner', '{}', 'short', '{}'::jsonb, 'published');

  -- The last 7 days. Keep score = (2 x holds + 2 x replays + 5 x return plays) / plays: Shelf Top 702, Shelf Next 335; every
  -- game that must never be picked keeps better (Teen 1250, Held 1428, Review 1666, Engine 1818, Few 1000 on 5 plays, Old
  -- 1052 but 8 days ago). Plays, for Trending: Hot 9M (keeps nothing), Teen 8M, Top 4M, Reported 3.5M, Next 3M, Hidden 2.5M,
  -- Gus 2M; Held 7M, Review 6M, Engine 5.5M and Old 9.5M (8 days ago) must not trend.
  insert into public.event_hourly (game, hour, plays, holds, replays, return_plays)
  values ('sqlshelf-top', v_hour, 4000000, 4000000, 0, 560000000),
    ('sqlshelf-next', v_hour, 3000000, 3000000, 0, 200000000),
    ('sqlshelf-hot', v_hour - interval '2 days', 9000000, 0, 0, 0),
    ('sqlshelf-teen', v_hour, 8000000, 0, 0, 2000000000),
    ('sqlshelf-held', v_hour, 7000000, 0, 0, 2000000000),
    ('sqlshelf-review', v_hour, 6000000, 0, 0, 2000000000),
    ('sqlshelf-engine', v_hour, 5500000, 0, 0, 2000000000),
    ('sqlshelf-few', v_hour, 5, 0, 0, 1000),
    ('sqlshelf-old', v_hour - interval '8 days', 9500000, 0, 0, 2000000000),
    ('sqlshelf-reported', v_hour - interval '6 days', 3500000, 0, 0, 0),
    ('sqlshelf-hidden', v_hour, 2500000, 0, 0, 0),
    ('sqlshelf-gus', v_hour, 2000000, 0, 0, 0)
  on conflict (game, hour) do update set plays = excluded.plays, holds = excluded.holds, replays = excluded.replays, return_plays = excluded.return_plays;

  -- The bests: Ana's on Top (the game of the day), Reported, Teen's, Held, Hidden (hidden by reports), Review and Engine;
  -- Tia's (a teen holder) on Hot; Ben's on Next; Gus's (no handle) on Gus. Ben holds this week's crown on Hot.
  perform pg_temp.best(a, 'sqlshelf-top', 1110, false);
  perform pg_temp.best(a, 'sqlshelf-reported', 700, false);
  perform pg_temp.best(a, 'sqlshelf-teen', 50, false);
  perform pg_temp.best(a, 'sqlshelf-held', 50, false);
  perform pg_temp.best(a, 'sqlshelf-hidden', 50, true);
  perform pg_temp.best(a, 'sqlshelf-review', 50, false);
  perform pg_temp.best(a, 'sqlshelf-engine', 50, false);
  perform pg_temp.best(t, 'sqlshelf-hot', 1300, false);
  perform pg_temp.best(b, 'sqlshelf-next', 500, false);
  perform pg_temp.best(gu, 'sqlshelf-gus', 300, false);
  insert into private.record_claims (user_id, game, score, seconds, verdict, at, closed_at) values (b, 'sqlshelf-hot', 900, 20, 'week', now(), now()) returning id into v_claim;
  insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values ('sqlshelf-hot', v_week, b, 900, 20, v_claim, now());

  -- Reports (upheld: no pull, still the caller's): Ben reported Shelf Reported, Lou reported Shelf Top.
  insert into public.reports (id, reporter, game, reason, status) values ('sqlshelfRep1', b, 'sqlshelf-reported', 'broken', 'upheld'), ('sqlshelfRep2', l, 'sqlshelf-top', 'broken', 'upheld');

  -- The game of the day's numbers for the test: the best keeper alone; no kept pick on the days the test looks at.
  update private.rank_config set value = 1 where name = 'shelf_day_pool';
  delete from private.home_day_games where day >= v_today - 30;

  -- 1. Everyone calls home_shelves (the first call keeps today's pick); no client reaches the private parts.
  v_anon := pg_temp.anon(v_admin, 'select public.home_shelves()');
  v_gus := pg_temp.call(v_admin, gu, true, 'select public.home_shelves()');
  v_ben := pg_temp.call(v_admin, b, false, 'select public.home_shelves()');
  v_ana := pg_temp.call(v_admin, a, false, 'select public.home_shelves()');
  v_lou := pg_temp.call(v_admin, l, false, 'select public.home_shelves()');
  if v_anon ? 'code' or v_gus ? 'code' or v_ben ? 'code' or v_ana ? 'code' or v_lou ? 'code' then
    raise exception 'FAIL 1: a caller cannot call home_shelves: % / % / % / % / %', left(v_anon::text, 200), left(v_gus::text, 200), left(v_ben::text, 200), left(v_ana::text, 200), left(v_lou::text, 200);
  end if;
  for v_case in select * from (values ('select to_jsonb(private.home_day_ok(''sqlshelf-top''::text))'),
    ('select to_jsonb(p) from private.home_day_pick(current_date) p'),
    ('select to_jsonb(count(*)) from private.home_day_games')) as q(stmt) loop
    v_one := pg_temp.anon(v_admin, v_case.stmt);
    if coalesce(v_one ->> 'code', '') <> '42501' then
      raise exception 'FAIL 1: anon reaches "%": %', v_case.stmt, v_one;
    end if;
    v_one := pg_temp.call(v_admin, b, false, v_case.stmt);
    if coalesce(v_one ->> 'code', '') <> '42501' then
      raise exception 'FAIL 1: an account reaches "%": %', v_case.stmt, v_one;
    end if;
  end loop;
  passed := passed || 'anon, a guest and accounts call home_shelves; nobody reaches home_day_ok, home_day_pick or home_day_games'::text;

  -- 2. The shape: v 1, today's UTC day, the game of the day, two lists.
  if (v_anon ->> 'v') is distinct from '1' or (v_anon ->> 'day') is distinct from to_char(v_today, 'YYYY-MM-DD')
    or jsonb_typeof(v_anon -> 'game_of_day') is distinct from 'object' or jsonb_typeof(v_anon -> 'trending') is distinct from 'array'
    or jsonb_typeof(v_anon -> 'crowns') is distinct from 'array' then
    raise exception 'FAIL 2: the answer reads %', left(v_anon::text, 400);
  end if;
  passed := passed || 'the answer: v 1, the UTC day, game_of_day, trending, crowns'::text;

  -- 3. One game of the day for everyone: the best keeper, kept; none for Lou, who reported it.
  for v_one in select x from unnest(array[v_anon, v_gus, v_ben, v_ana]) as x loop
    if (v_one -> 'game_of_day' ->> 'game') is distinct from 'sqlshelf-top' or (v_one -> 'game_of_day' ->> 'why') is distinct from 'played' then
      raise exception 'FAIL 3: the game of the day reads % (Shelf Top, the best keeper, for everyone)', v_one -> 'game_of_day';
    end if;
  end loop;
  if jsonb_typeof(v_lou -> 'game_of_day') is distinct from 'null' then
    raise exception 'FAIL 3: Lou reported the game of the day and still gets it: %', v_lou -> 'game_of_day';
  end if;
  select d.game, d.why into v_g1, v_w from private.home_day_games d where d.day = v_today;
  if v_g1 is distinct from 'sqlshelf-top' or v_w is distinct from 'played' then
    raise exception 'FAIL 3: today''s kept pick is % (%)', v_g1, v_w;
  end if;
  if not private.home_day_ok('sqlshelf-top') or not private.home_day_ok('sqlshelf-house1') or private.home_day_ok('sqlshelf-teen')
    or private.home_day_ok('sqlshelf-held') or private.home_day_ok('sqlshelf-review') or private.home_day_ok('sqlshelf-engine') then
    raise exception 'FAIL 3: home_day_ok lets in a teen''s, held, in-review or engine game, or keeps out a fine one';
  end if;
  passed := passed || 'one game of the day for everyone (the best keeper; never a teen''s, held, in-review, engine, too-little-played or 8-day-old game), kept; none for a caller who reported it'::text;

  -- 4. Its best, with the record pill's faces: Ana's photo and badge; "mine" for Ana alone.
  v_one := v_anon -> 'game_of_day' -> 'best';
  if (v_one ->> 'score')::numeric is distinct from 1110 or (v_one ->> 'handle') is distinct from 'sqlshelf_ana' or (v_one ->> 'avatar') is distinct from 'star-pink'
    or (v_one ->> 'photo') is distinct from v_photo or (v_one ->> 'verified') is distinct from 'true' or (v_one ->> 'mine') is distinct from 'false' then
    raise exception 'FAIL 4: the game of the day''s best reads %', v_one;
  end if;
  if (v_ana -> 'game_of_day' -> 'best' ->> 'mine') is distinct from 'true' or (v_ben -> 'game_of_day' -> 'best' ->> 'mine') is distinct from 'false' then
    raise exception 'FAIL 4: "mine" reads % for Ana, % for Ben', v_ana -> 'game_of_day' -> 'best' ->> 'mine', v_ben -> 'game_of_day' -> 'best' ->> 'mine';
  end if;
  if exists (select 1 from jsonb_object_keys(v_one) as k(key) where k.key not in ('score', 'handle', 'avatar', 'photo', 'verified', 'mine')) then
    raise exception 'FAIL 4: the best says more than the pill: %', v_one;
  end if;
  passed := passed || 'the game of the day''s best: score, handle, avatar, the adult''s photo and badge, mine for the holder only'::text;

  -- 5. The date turns the pick, a recent pick waits (only yesterday's when every one is recent); too little data: a house
  --    game, turned too. (Days far ahead: no kept pick near them.)
  update private.rank_config set value = 2 where name = 'shelf_day_pool';
  v_d := date '2100-01-04';
  if ((v_d - date '2000-01-03') % 2) <> 0 then
    v_d := v_d + 1;
  end if;
  select p.game, p.why into v_g1, v_w from private.home_day_pick(v_d) p;
  select p.game into v_g2 from private.home_day_pick(v_d + 1) p;
  if v_g1 is distinct from 'sqlshelf-top' or v_g2 is distinct from 'sqlshelf-next' or v_w is distinct from 'played' then
    raise exception 'FAIL 5: two days in a row pick % (%) and % (Shelf Top then Shelf Next)', v_g1, v_w, v_g2;
  end if;
  insert into private.home_day_games (day, game, why) values (v_d + 1, 'sqlshelf-top', 'played');
  select p.game into v_g1 from private.home_day_pick(v_d + 2) p;
  if v_g1 is distinct from 'sqlshelf-next' then
    raise exception 'FAIL 5: yesterday''s pick comes back at once: %', v_g1;
  end if;
  insert into private.home_day_games (day, game, why) values (v_d + 2, 'sqlshelf-next', 'played');
  select p.game into v_g1 from private.home_day_pick(v_d + 3) p;
  if v_g1 is distinct from 'sqlshelf-top' then
    raise exception 'FAIL 5: with every keeper picked lately, yesterday''s should wait: %', v_g1;
  end if;
  select r.value into v_min from private.rank_config r where r.name = 'shelf_day_min_plays';
  update private.rank_config set value = 1e15 where name = 'shelf_day_min_plays';
  select p.game, p.why into v_g1, v_w from private.home_day_pick(v_d + 10) p;
  select p.game into v_g2 from private.home_day_pick(v_d + 11) p;
  if v_w is distinct from 'house' or v_g1 is not distinct from v_g2
    or not exists (select 1 from public.games g where g.id = v_g1 and g.submitted_by is null and g.status = 'published' and not g.creator_hidden
      and g.creator_handle in (select hc.handle from private.house_creators hc)) then
    raise exception 'FAIL 5: too little data picks % (%) then %: a house game, another tomorrow', v_g1, v_w, v_g2;
  end if;
  update private.rank_config set value = v_min where name = 'shelf_day_min_plays';
  update private.rank_config set value = 1 where name = 'shelf_day_pool';
  passed := passed || 'the date turns the pick; a recent pick waits (yesterday''s at least); too little data: a house game'::text;

  -- 6. Kept all day: Shelf Next now keeps far better, the fresh pick would change, the day's does not.
  update public.event_hourly set return_plays = 2000000000 where game = 'sqlshelf-next' and hour = v_hour;
  select p.game into v_g1 from private.home_day_pick(v_today) p;
  if v_g1 is distinct from 'sqlshelf-next' then
    raise exception 'FAIL 6: the fresh pick should now be Shelf Next: %', v_g1;
  end if;
  v_one := pg_temp.anon(v_admin, 'select public.home_shelves()');
  if (v_one -> 'game_of_day' ->> 'game') is distinct from 'sqlshelf-top' then
    raise exception 'FAIL 6: the game of the day changed during the day: %', v_one -> 'game_of_day';
  end if;
  passed := passed || 'the day''s pick holds while the numbers move'::text;

  -- 7. Trending this week: by plays; a teen's game listed without its number; never held, in review, engine or 8 days old;
  --    the caller's reports out for the caller only.
  v_ids := pg_temp.ours(v_anon, 'trending');
  if v_ids[1:7] is distinct from array['sqlshelf-hot', 'sqlshelf-teen', 'sqlshelf-top', 'sqlshelf-reported', 'sqlshelf-next', 'sqlshelf-hidden', 'sqlshelf-gus']::text[] then
    raise exception 'FAIL 7: trending for anon reads %', v_ids;
  end if;
  if (v_anon -> 'trending' -> 0 ->> 'game') is distinct from 'sqlshelf-hot' then
    raise exception 'FAIL 7: the most played game is not first: %', v_anon -> 'trending' -> 0;
  end if;
  if (pg_temp.entry(v_anon, 'trending', 'sqlshelf-hot') ->> 'plays')::bigint is distinct from 9000000
    or (pg_temp.entry(v_anon, 'trending', 'sqlshelf-top') ->> 'plays')::bigint is distinct from 4000000
    or jsonb_typeof(pg_temp.entry(v_anon, 'trending', 'sqlshelf-teen') -> 'plays') is distinct from 'null' then
    raise exception 'FAIL 7: the plays read % / % / % (a teen''s game: null)', pg_temp.entry(v_anon, 'trending', 'sqlshelf-hot'), pg_temp.entry(v_anon, 'trending', 'sqlshelf-top'), pg_temp.entry(v_anon, 'trending', 'sqlshelf-teen');
  end if;
  if v_ids && array['sqlshelf-held', 'sqlshelf-review', 'sqlshelf-engine', 'sqlshelf-old', 'sqlshelf-house1', 'sqlshelf-house2']::text[] then
    raise exception 'FAIL 7: trending lists a held, in-review, engine, 8-day-old or unplayed game: %', v_ids;
  end if;
  if pg_temp.ours(v_ben, 'trending') && array['sqlshelf-reported']::text[] or not (pg_temp.ours(v_ben, 'trending') && array['sqlshelf-top']::text[])
    or pg_temp.ours(v_lou, 'trending') && array['sqlshelf-top']::text[] or not (pg_temp.ours(v_lou, 'trending') && array['sqlshelf-reported']::text[]) then
    raise exception 'FAIL 7: a caller''s reports: Ben % / Lou %', pg_temp.ours(v_ben, 'trending'), pg_temp.ours(v_lou, 'trending');
  end if;
  if jsonb_array_length(v_anon -> 'trending') > private.rank_setting('shelf_trending_max') then
    raise exception 'FAIL 7: % trending games', jsonb_array_length(v_anon -> 'trending');
  end if;
  passed := passed || 'trending: by 7 days of plays, no number on a teen''s game, the safety filters, the caller''s reports, at most shelf_trending_max'::text;

  -- 8. Crowns up for grabs: by plays; faces through record_holder; never the caller's own best or this week's crown, never a
  --    hidden best, a held, in-review, teen's or engine game.
  v_ids := pg_temp.ours(v_anon, 'crowns');
  if v_ids[1:5] is distinct from array['sqlshelf-hot', 'sqlshelf-top', 'sqlshelf-reported', 'sqlshelf-next', 'sqlshelf-gus']::text[] then
    raise exception 'FAIL 8: crowns for anon read %', v_ids;
  end if;
  if v_ids && array['sqlshelf-hidden', 'sqlshelf-held', 'sqlshelf-review', 'sqlshelf-teen', 'sqlshelf-engine']::text[] then
    raise exception 'FAIL 8: a hidden best, or a held, in-review, teen''s or engine game is up for grabs: %', v_ids;
  end if;
  v_one := pg_temp.entry(v_anon, 'crowns', 'sqlshelf-hot');
  if (v_one ->> 'score')::numeric is distinct from 1300 or (v_one ->> 'handle') is distinct from 'sqlshelf_tia' or (v_one ->> 'avatar') is distinct from 'note-ink'
    or jsonb_typeof(v_one -> 'photo') is distinct from 'null' or (v_one ->> 'verified') is distinct from 'false' then
    raise exception 'FAIL 8: a teen holder reads %', v_one;
  end if;
  v_one := pg_temp.entry(v_anon, 'crowns', 'sqlshelf-top');
  if (v_one ->> 'handle') is distinct from 'sqlshelf_ana' or (v_one ->> 'photo') is distinct from v_photo or (v_one ->> 'verified') is distinct from 'true' then
    raise exception 'FAIL 8: an adult holder reads %', v_one;
  end if;
  v_one := pg_temp.entry(v_anon, 'crowns', 'sqlshelf-gus');
  if jsonb_typeof(v_one -> 'handle') is distinct from 'null' or jsonb_typeof(v_one -> 'avatar') is distinct from 'null' or jsonb_typeof(v_one -> 'photo') is distinct from 'null' then
    raise exception 'FAIL 8: a holder without a handle reads % ("a player")', v_one;
  end if;
  if exists (select 1 from jsonb_array_elements(v_anon -> 'crowns') as e(x), jsonb_object_keys(e.x) as k(key)
    where k.key not in ('game', 'score', 'handle', 'avatar', 'photo', 'verified')) then
    raise exception 'FAIL 8: a crown says more than the game, the score and the face';
  end if;
  if (pg_temp.ours(v_ben, 'crowns'))[1:2] is distinct from array['sqlshelf-top', 'sqlshelf-gus']::text[]
    or pg_temp.ours(v_ben, 'crowns') && array['sqlshelf-hot', 'sqlshelf-next', 'sqlshelf-reported']::text[] then
    raise exception 'FAIL 8: Ben (his crown of the week on Hot, his best on Next, his report on Reported) gets %', pg_temp.ours(v_ben, 'crowns');
  end if;
  if (pg_temp.ours(v_ana, 'crowns'))[1:3] is distinct from array['sqlshelf-hot', 'sqlshelf-next', 'sqlshelf-gus']::text[]
    or pg_temp.ours(v_ana, 'crowns') && array['sqlshelf-top', 'sqlshelf-reported']::text[] then
    raise exception 'FAIL 8: Ana (her bests on Top and Reported) gets %', pg_temp.ours(v_ana, 'crowns');
  end if;
  if jsonb_array_length(v_anon -> 'crowns') > private.rank_setting('shelf_crowns_max') then
    raise exception 'FAIL 8: % crowns', jsonb_array_length(v_anon -> 'crowns');
  end if;
  passed := passed || 'crowns: by plays, faces through record_holder (a teen''s drawing only, "a player" without a handle), never the caller''s best or week''s crown, never a hidden best, a held, in-review, teen''s or engine game'::text;

  -- 9. The day's game held: picked again at the next call, the same new pick for everyone; out of the shelves too.
  update public.games set creator_hidden = true where id = 'sqlshelf-top';
  v_anon := pg_temp.anon(v_admin, 'select public.home_shelves()');
  v_ben := pg_temp.call(v_admin, b, false, 'select public.home_shelves()');
  if (v_anon -> 'game_of_day' ->> 'game') is distinct from 'sqlshelf-next' or (v_ben -> 'game_of_day' ->> 'game') is distinct from 'sqlshelf-next' then
    raise exception 'FAIL 9: after the hold the game of the day reads % / %', v_anon -> 'game_of_day', v_ben -> 'game_of_day';
  end if;
  select d.game into v_g1 from private.home_day_games d where d.day = v_today;
  if v_g1 is distinct from 'sqlshelf-next' then
    raise exception 'FAIL 9: the kept pick is still %', v_g1;
  end if;
  if pg_temp.ours(v_anon, 'trending') && array['sqlshelf-top']::text[] or pg_temp.ours(v_anon, 'crowns') && array['sqlshelf-top']::text[] then
    raise exception 'FAIL 9: the held game stays on a shelf';
  end if;
  passed := passed || 'a held game of the day is picked again at once, for everyone, and leaves every shelf'::text;

  -- 10. Security definer with an empty search_path, every one; home_shelves volatile (it keeps the pick), the rest not.
  for v_case in select p.proname, p.prosecdef, p.proconfig, p.provolatile from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname = 'home_shelves') or (n.nspname = 'private' and p.proname in ('home_day_ok', 'home_day_pick')) loop
    if not v_case.prosecdef or not coalesce(v_case.proconfig @> array['search_path=""'], false) then
      raise exception 'FAIL 10: % is not security definer with an empty search_path', v_case.proname;
    end if;
    if (v_case.proname = 'home_shelves') <> (v_case.provolatile = 'v') then
      raise exception 'FAIL 10: % is volatility %', v_case.proname, v_case.provolatile;
    end if;
  end loop;
  passed := passed || 'security definer, empty search_path; home_shelves volatile'::text;

  raise exception 'PASS: all % Home shelves checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
