-- The Instagram-style Home (20261210060000_home.sql: private.home_person, public.home_feed, public.rising_creators,
-- public.player_of_week, public.search_players). Run in the SQL editor after the migrations, that one last (it needs
-- 20261210050000_profiles_social.sql and 20261210030000_weekly_crowns.sql and everything before them). Written with the
-- migration, NOT RUN yet (no Postgres on the building PC): paste the migration and this file as ONE query first (the closing
-- error rolls both back, a dry run), then, once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: it makes adult accounts (Ana, a verified creator with a photo and a name; Ben, who
-- follows Ana and Tia; Cy, a creator of new games; Lou, a crown holder), a teen creator (Tia), a held creator (Hal) and a
-- guest (Gus, an anonymous session); games for them (new, old and catching on, in their trial, held, in review, reported);
-- follows, hourly counts, weekly crowns; then reads the Home functions AS those players (the "authenticated" role with their
-- JWT claims, as PostgREST does) and as a caller without a session ("anon"), checking: everyone may call the four functions
-- and no client calls private.home_person; a whole scroll never repeats a game and keeps to the page size; a followed
-- creator's new game leads, for the follower only; every 4th post is a game in its trial, the least shown first; catching on
-- before the rest; the safety filters (held, in review, reported by the caller, the old engine's games); the teen rule (no
-- photo, no name, no counts); rising creators by real numbers; the player of the week by crowns, then improvement, and null
-- when nobody holds a crown; players search by handle and by an adult's name, escaped, with the caller's follow.
-- The live database's own games, players and counts stay in the answers, so the checks look at the test's rows and at
-- positions only where the test's rows decide them (the test's numbers are far larger than a real week's).
-- Part 6 (20261210090000_moments.sql): once players' moments are live, about one post in five is a moment
-- ({kind: 'moment', why: 'followed' | 'popular', moment: {id, ...}}, no "game"); the checks take them as well as games
-- (posts before that migration have no "kind": a game). Only this test changed for that, not the migrations.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept (the crowns it deletes at the end
-- included): the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  h uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_photo text;
  v_week date := private.crown_week(now());
  v_hour timestamptz := date_trunc('hour', now()) - interval '1 hour';
  v_claim bigint;
  v_ben jsonb;
  v_gus jsonb;
  v_anon jsonb;
  v_page jsonb;
  v_list jsonb;
  v_one jsonb;
  v_ids text[];
  v_n integer;
  v_i integer;
  v_k integer;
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
  -- A whole scroll of the Home page as one caller (null: no session), page by page; an error's {"code"} as it came, or
  -- {"code": "SIZE"} when a page is longer than asked.
  create function pg_temp.scroll(p_admin text, p_user uuid, p_anonymous boolean, p_limit integer)
  returns jsonb language plpgsql as $f$
  declare
    v_cursor text := null;
    v_page jsonb;
    v_all jsonb := '[]'::jsonb;
    v_pages integer := 0;
    v_sql text;
  begin
    loop
      v_sql := format('select public.home_feed(%L, %s)', v_cursor, p_limit);
      v_page := case when p_user is null then pg_temp.anon(p_admin, v_sql) else pg_temp.call(p_admin, p_user, p_anonymous, v_sql) end;
      if v_page ? 'code' then
        return v_page;
      end if;
      if jsonb_array_length(v_page -> 'posts') > p_limit then
        return jsonb_build_object('code', 'SIZE', 'message', v_page::text);
      end if;
      v_all := v_all || (v_page -> 'posts');
      exit when (v_page ->> 'done')::boolean;
      v_cursor := v_page ->> 'cursor';
      v_pages := v_pages + 1;
      exit when v_pages > 400;
    end loop;
    return v_all;
  end $f$;
  -- Where a game is in a scroll (0 first), or null.
  create function pg_temp.at(p_list jsonb, p_game text)
  returns integer language sql as $f$
    select (min(e.o) - 1)::integer from jsonb_array_elements(p_list) with ordinality as e(p, o) where e.p ->> 'game' = p_game
  $f$;
  -- A game's post in a scroll, or null.
  create function pg_temp.post(p_list jsonb, p_game text)
  returns jsonb language sql as $f$
    select e.p from jsonb_array_elements(p_list) as e(p) where e.p ->> 'game' = p_game limit 1
  $f$;

  -- The players.
  v_photo := 'photos/' || a::text || '/' || encode(sha256(convert_to('sqlhome-ana-photo', 'UTF8')), 'hex') || '.webp';
  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (l, false), (t, false), (h, false), (g, true)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status, photo, display_name, verified)
  values (a, 'guestHmA', 'account', 'adult', null, 'sqlhome_ana', 'star-pink', 'visible', v_photo, 'Ana Sqlhomeson', true),
    (b, 'guestHmB', 'account', 'adult', null, 'sqlhome_ben', 'wave-pink', 'visible', null, null, false),
    (c, 'guestHmC', 'account', 'adult', null, 'sqlhome_cy', 'bolt-lime', 'visible', null, null, false),
    (l, 'guestHmL', 'account', 'adult', null, 'sqlhome_lou', 'moon-paper', 'visible', null, null, false),
    (t, 'guestHmT', 'account', 'teen', null, 'sqlhome_tia', 'note-ink', 'visible', null, null, false),
    (h, 'guestHmH', 'account', 'adult', null, 'sqlhome_hal', 'leaf-lime', 'review', null, null, false),
    (g, 'guestHmG', 'anon', 'adult', null, null, null, 'visible', null, null, false);

  -- The games: Ana's new one (a day old: new for her followers, in its trial for everyone else) and her old one (catching on);
  -- Tia's (the rest); Cy's two in their trial (the less shown first) and six with crowns; Hal's (held); one in review; one
  -- Ben reported (upheld: out for him only) and one he reported that was dismissed (back for him); an old engine game.
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, v.handle, v.handle, v.hidden, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.owner,
    now() - make_interval(hours => v.age_hours), now() - make_interval(hours => v.age_hours)
  from (values
    ('sqlhome-ana-new', 'Ana New', 'sqlhome_ana', a, false, 'published', 24),
    ('sqlhome-ana-old', 'Ana Old', 'sqlhome_ana', a, false, 'published', 24 * 30),
    ('sqlhome-tia', 'Tia Hop', 'sqlhome_tia', t, false, 'published', 24 * 20),
    ('sqlhome-trial1', 'Cy One', 'sqlhome_cy', c, false, 'published', 48),
    ('sqlhome-trial2', 'Cy Two', 'sqlhome_cy', c, false, 'published', 72),
    ('sqlhome-hal', 'Hal Hop', 'sqlhome_hal', h, true, 'published', 24),
    ('sqlhome-review', 'In Review', 'sqlhome_cy', c, false, 'review', 24),
    ('sqlhome-reported', 'Reported', 'sqlhome_cy', c, false, 'published', 24 * 40),
    ('sqlhome-dismissed', 'Dismissed', 'sqlhome_cy', c, false, 'published', 24 * 41),
    ('sqlhome-crown1', 'Crown 1', 'sqlhome_cy', c, false, 'published', 24 * 50),
    ('sqlhome-crown2', 'Crown 2', 'sqlhome_cy', c, false, 'published', 24 * 50),
    ('sqlhome-crown3', 'Crown 3', 'sqlhome_cy', c, false, 'published', 24 * 50),
    ('sqlhome-crown4', 'Crown 4', 'sqlhome_cy', c, false, 'published', 24 * 50),
    ('sqlhome-crown5', 'Crown 5', 'sqlhome_cy', c, false, 'published', 24 * 50),
    ('sqlhome-crown6', 'Crown 6', 'sqlhome_cy', c, false, 'published', 24 * 50)
  ) as v(id, title, handle, owner, hidden, status, age_hours);
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  values ('sqlhome-engine', 'engine', 'runner', 'Old Engine Game', 'Swipe And Play', 'runner', '{}', 'short', '{}'::jsonb, 'published');

  -- Showings (the trial's measure): the old games long past it; Cy's two in it, trial1 the less shown.
  insert into public.game_scores (game, impressions, holds, weighted_impressions, weighted_holds, play_rate, hold_rate, replay_rate, quality, updated_at)
  select v.game, v.shown, 0, v.shown, 0, 0.35, 0.4, 0.1, 0.2, now()
  from (values ('sqlhome-ana-old', 900), ('sqlhome-tia', 900), ('sqlhome-trial1', 10), ('sqlhome-trial2', 50), ('sqlhome-reported', 900), ('sqlhome-dismissed', 900),
    ('sqlhome-crown1', 900), ('sqlhome-crown2', 900), ('sqlhome-crown3', 900), ('sqlhome-crown4', 900), ('sqlhome-crown5', 900), ('sqlhome-crown6', 900)) as v(game, shown)
  on conflict (game) do update set weighted_impressions = excluded.weighted_impressions, impressions = excluded.impressions;

  -- The last hours: Ana's old game is catching on (far past any real game), Tia's game is played a lot this week too; Hal's
  -- is played but held.
  insert into public.event_hourly (game, hour, plays, likes, shares)
  values ('sqlhome-ana-old', v_hour, 100000, 5000, 900), ('sqlhome-tia', v_hour - interval '3 days', 60000, 0, 0), ('sqlhome-hal', v_hour, 900000, 0, 0)
  on conflict (game, hour) do update set plays = excluded.plays, likes = excluded.likes, shares = excluded.shares;

  -- Follows: Ben follows Ana and Tia; Cy follows Ana; Gus (a guest) is not an account, so his does not count.
  insert into public.follows (user_id, creator, created_at) values (b, 'sqlhome_ana', now() - interval '1 day'), (b, 'sqlhome_tia', now() - interval '1 day'), (c, 'sqlhome_ana', now() - interval '2 days'), (g, 'sqlhome_tia', now());
  insert into public.reports (id, reporter, game, reason, status) values ('sqlhomeRep1', b, 'sqlhome-reported', 'broken', 'upheld'), ('sqlhomeRep2', b, 'sqlhome-dismissed', 'broken', 'dismissed');

  -- 1. Everyone calls the four functions; no client calls the private face.
  for v_case in select * from (values ('home_feed', 'select public.home_feed()'), ('rising_creators', 'select public.rising_creators()'),
    ('player_of_week', 'select coalesce(public.player_of_week(), ''{}''::jsonb)'), ('search_players', 'select public.search_players(''sqlhome'')')) as q(fn, stmt) loop
    v_one := pg_temp.anon(v_admin, v_case.stmt);
    if v_one ? 'code' then
      raise exception 'FAIL 1: anon cannot call %: %', v_case.fn, v_one;
    end if;
    v_one := pg_temp.call(v_admin, g, true, v_case.stmt);
    if v_one ? 'code' then
      raise exception 'FAIL 1: a guest cannot call %: %', v_case.fn, v_one;
    end if;
  end loop;
  v_one := pg_temp.anon(v_admin, 'select private.home_person(''sqlhome_ana'')');
  if coalesce(v_one ->> 'code', '') <> '42501' then
    raise exception 'FAIL 1: anon reaches private.home_person: %', v_one;
  end if;
  v_one := pg_temp.call(v_admin, b, false, 'select private.home_person(''sqlhome_ana'')');
  if coalesce(v_one ->> 'code', '') <> '42501' then
    raise exception 'FAIL 1: an account reaches private.home_person: %', v_one;
  end if;
  passed := passed || 'anon and a guest call the four functions; nobody calls private.home_person'::text;

  -- 2. Whole scrolls: Ben's in pages of 7, the guest's in pages of 30, a caller without a session in pages of 30.
  v_ben := pg_temp.scroll(v_admin, b, false, 7);
  v_gus := pg_temp.scroll(v_admin, g, true, 30);
  v_anon := pg_temp.scroll(v_admin, null, false, 30);
  if jsonb_typeof(v_ben) <> 'array' or jsonb_typeof(v_gus) <> 'array' or jsonb_typeof(v_anon) <> 'array' then
    raise exception 'FAIL 2: a scroll did not read: % / % / %', left(v_ben::text, 300), left(v_gus::text, 300), left(v_anon::text, 300);
  end if;
  for v_list in select x from unnest(array[v_ben, v_gus, v_anon]) as x loop
    select count(*), count(distinct e.p ->> 'game') into v_n, v_i
    from jsonb_array_elements(v_list) as e(p) where coalesce(e.p ->> 'kind', 'game') = 'game';
    if v_n <> v_i then
      raise exception 'FAIL 2: a game came twice in one scroll (% posts, % games)', v_n, v_i;
    end if;
    -- A live moment (part 6) once at most, never two in a row.
    select count(*), count(distinct e.p #>> '{moment,id}') into v_n, v_i
    from jsonb_array_elements(v_list) as e(p) where e.p ->> 'kind' = 'moment';
    if v_n <> v_i then
      raise exception 'FAIL 2: a moment came twice in one scroll (% posts, % moments)', v_n, v_i;
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_list) with ordinality as e(p, o)
      join jsonb_array_elements(v_list) with ordinality as f(p, o) on f.o = e.o + 1
      where e.p ->> 'kind' = 'moment' and f.p ->> 'kind' = 'moment'
    ) then
      raise exception 'FAIL 2: two moments in a row';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_list) as e(p)
      where case coalesce(e.p ->> 'kind', 'game')
        when 'game' then coalesce(e.p ->> 'why', '') not in ('followed', 'hot', 'trial', 'recent') or e.p ->> 'game' is null
        when 'moment' then coalesce(e.p ->> 'why', '') not in ('followed', 'popular') or jsonb_typeof(e.p -> 'moment') is distinct from 'object'
        else true
      end
    ) then
      raise exception 'FAIL 2: a post''s kind or why does not read';
    end if;
    if jsonb_array_length(v_list) > 300 then
      raise exception 'FAIL 2: a scroll went past home_cursor_max (%)', jsonb_array_length(v_list);
    end if;
  end loop;
  passed := passed || 'a whole scroll never repeats a game and keeps to the page size'::text;

  -- 3. The followed group: Ana's new game first for Ben, as followed, with her face; the guest has no followed group.
  v_one := v_ben -> 0;
  if v_one ->> 'game' <> 'sqlhome-ana-new' or v_one ->> 'why' <> 'followed' then
    raise exception 'FAIL 3: Ben''s first post is %', v_one;
  end if;
  if v_one #>> '{creator,handle}' <> 'sqlhome_ana' or v_one #>> '{creator,photo}' is distinct from v_photo or v_one #>> '{creator,name}' <> 'Ana Sqlhomeson'
    or (v_one #> '{creator,verified}') <> 'true'::jsonb or (v_one #> '{creator,adult}') <> 'true'::jsonb or (v_one #> '{creator,house}') <> 'false'::jsonb then
    raise exception 'FAIL 3: Ana''s face reads %', v_one -> 'creator';
  end if;
  if exists (select 1 from jsonb_array_elements(v_gus) as e(p) where e.p ->> 'why' = 'followed') then
    raise exception 'FAIL 3: the guest has a followed post';
  end if;
  if pg_temp.post(v_gus, 'sqlhome-ana-new') ->> 'why' <> 'trial' then
    raise exception 'FAIL 3: for the guest Ana''s new game reads %', pg_temp.post(v_gus, 'sqlhome-ana-new');
  end if;
  passed := passed || 'a followed creator''s new game leads, for the follower only (a trial game for others)'::text;

  -- 4. The fair first audience: posts 4 and 8 are trial games (there are at least three for everyone); the less shown first.
  -- A live moment may take post 8's place (part 6: a moment where the posts so far leave 2 in 5 comes first).
  for v_list in select x from unnest(array[v_ben, v_gus]) as x loop
    if not coalesce(v_list -> 3 ->> 'why' = 'trial', false)
      or not coalesce(v_list -> 7 ->> 'why' = 'trial' or v_list -> 7 ->> 'kind' = 'moment', false) then
      raise exception 'FAIL 4: posts 4 and 8 are % and %', v_list -> 3, v_list -> 7;
    end if;
    if pg_temp.at(v_list, 'sqlhome-trial1') is null or pg_temp.at(v_list, 'sqlhome-trial2') is null
      or pg_temp.at(v_list, 'sqlhome-trial1') > pg_temp.at(v_list, 'sqlhome-trial2') then
      raise exception 'FAIL 4: the less shown trial game is not first (% then %)', pg_temp.at(v_list, 'sqlhome-trial1'), pg_temp.at(v_list, 'sqlhome-trial2');
    end if;
  end loop;
  passed := passed || 'every 4th post is a game in its trial, the least shown first'::text;

  -- 5. Catching on before the rest; the publish time on each post.
  if pg_temp.post(v_gus, 'sqlhome-ana-old') ->> 'why' <> 'hot' or pg_temp.post(v_gus, 'sqlhome-tia') ->> 'why' <> 'recent' then
    raise exception 'FAIL 5: catching on and the rest read % and %', pg_temp.post(v_gus, 'sqlhome-ana-old'), pg_temp.post(v_gus, 'sqlhome-tia');
  end if;
  if pg_temp.at(v_gus, 'sqlhome-ana-old') > pg_temp.at(v_gus, 'sqlhome-tia') then
    raise exception 'FAIL 5: a game catching on comes after the rest';
  end if;
  if (pg_temp.post(v_gus, 'sqlhome-ana-old') ->> 'at')::timestamptz > now() - interval '29 days' then
    raise exception 'FAIL 5: the post''s time is not its publish time: %', pg_temp.post(v_gus, 'sqlhome-ana-old');
  end if;
  passed := passed || 'catching on before the rest; each post carries its publish time'::text;

  -- 6. The safety filters.
  for v_list in select x from unnest(array[v_ben, v_gus, v_anon]) as x loop
    for v_case in select * from (values ('sqlhome-hal'), ('sqlhome-review'), ('sqlhome-engine')) as q(game) loop
      if pg_temp.at(v_list, v_case.game) is not null then
        raise exception 'FAIL 6: % is on the Home page', v_case.game;
      end if;
    end loop;
  end loop;
  if pg_temp.at(v_ben, 'sqlhome-reported') is not null or pg_temp.at(v_ben, 'sqlhome-dismissed') is null then
    raise exception 'FAIL 6: Ben''s reports: upheld at %, dismissed at %', pg_temp.at(v_ben, 'sqlhome-reported'), pg_temp.at(v_ben, 'sqlhome-dismissed');
  end if;
  if pg_temp.at(v_gus, 'sqlhome-reported') is null then
    raise exception 'FAIL 6: Ben''s report took the game from the guest too';
  end if;
  select array_agg(coalesce(e.p ->> 'game', 'm.' || (e.p #>> '{moment,id}')) order by e.o) into v_ids from jsonb_array_elements(v_gus) with ordinality as e(p, o);
  if v_ids is distinct from (
    select array_agg(coalesce(e.p ->> 'game', 'm.' || (e.p #>> '{moment,id}')) order by e.o) from jsonb_array_elements(v_anon) with ordinality as e(p, o)
  ) then
    raise exception 'FAIL 6: a guest and a caller without a session get different orders';
  end if;
  passed := passed || 'never a held creator''s, a game in review, an engine game, or one the caller reported; a guest''s order is anon''s'::text;

  -- 7. The teen rule on a post: Tia's face is her handle and drawn avatar.
  v_one := pg_temp.post(v_gus, 'sqlhome-tia') -> 'creator';
  if v_one ->> 'handle' <> 'sqlhome_tia' or v_one ->> 'avatar' <> 'note-ink' or (v_one -> 'adult') <> 'false'::jsonb
    or jsonb_typeof(coalesce(v_one -> 'photo', 'null'::jsonb)) <> 'null' or jsonb_typeof(coalesce(v_one -> 'name', 'null'::jsonb)) <> 'null' then
    raise exception 'FAIL 7: a teen''s face reads %', v_one;
  end if;
  passed := passed || 'a teen''s face is the handle and the drawn avatar'::text;

  -- 8. The page size and the cursor.
  v_page := pg_temp.call(v_admin, g, true, 'select public.home_feed(null, 100)');
  if jsonb_array_length(v_page -> 'posts') > 30 then
    raise exception 'FAIL 8: a page of % posts', jsonb_array_length(v_page -> 'posts');
  end if;
  v_page := pg_temp.call(v_admin, g, true, 'select public.home_feed(null, 0)');
  if jsonb_array_length(v_page -> 'posts') <> 1 or left(v_page ->> 'cursor', 3) <> 'h1:' then
    raise exception 'FAIL 8: a page of 0 reads %', v_page;
  end if;
  v_page := pg_temp.call(v_admin, g, true, 'select public.home_feed(''x1:nope'', 10)');
  if coalesce(v_page ->> 'code', '') <> '22023' then
    raise exception 'FAIL 8: a cursor that does not read answers %', v_page;
  end if;
  passed := passed || 'pages of 1 to 30; a cursor that does not read is refused'::text;

  -- 9. Rising creators: Ana (two new followers, her plays) before Tia (one follower: Gus is a guest; her plays); Tia without
  -- counts; Hal never (held).
  v_list := pg_temp.anon(v_admin, 'select public.rising_creators()');
  if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) > 10 then
    raise exception 'FAIL 9: rising creators read %', left(v_list::text, 300);
  end if;
  select min(e.o) filter (where e.p ->> 'handle' = 'sqlhome_ana'), min(e.o) filter (where e.p ->> 'handle' = 'sqlhome_tia'),
    count(*) filter (where e.p ->> 'handle' = 'sqlhome_hal')
  into v_n, v_i, v_k
  from jsonb_array_elements(v_list) with ordinality as e(p, o);
  if v_n is null or v_i is null or v_n > v_i or v_k > 0 then
    raise exception 'FAIL 9: Ana at %, Tia at %, Hal % times', v_n, v_i, v_k;
  end if;
  v_one := v_list -> (v_n - 1);
  if (v_one -> 'followers') <> '2'::jsonb or (v_one -> 'plays') <> '100000'::jsonb or v_one ->> 'photo' is distinct from v_photo then
    raise exception 'FAIL 9: Ana reads %', v_one;
  end if;
  v_one := v_list -> (v_i - 1);
  if jsonb_typeof(coalesce(v_one -> 'followers', 'null'::jsonb)) <> 'null' or jsonb_typeof(coalesce(v_one -> 'plays', 'null'::jsonb)) <> 'null'
    or jsonb_typeof(coalesce(v_one -> 'photo', 'null'::jsonb)) <> 'null' or (v_one -> 'adult') <> 'false'::jsonb then
    raise exception 'FAIL 9: Tia (a teen) reads %', v_one;
  end if;
  passed := passed || 'rising creators by real numbers; a teen without counts or photo; never a held creator'::text;

  -- 10. No crown this week (the live crowns of this week and the last set aside; rolled back below): no player of the week.
  delete from public.weekly_bests where week in (v_week, v_week - 7);
  v_one := pg_temp.anon(v_admin, 'select public.player_of_week()');
  if v_one is not null then
    raise exception 'FAIL 10: with no crown this week the player of the week is %', v_one;
  end if;
  passed := passed || 'no crown this week: no player of the week'::text;

  -- 11. Player of the week: Ben holds three crowns this week (Crown 1 to 3) and none last week; Lou holds three this week
  -- (Crown 4 to 6) and held three last week (Crown 1 to 3), so both have three and Ben is the more improved. Lou's fourth
  -- crown of the week is on the teen's game, whose board is closed: it counts for nobody.
  for v_i in 1 .. 6 loop
    insert into private.record_claims (user_id, game, score, verdict, at, closed_at)
    values (case when v_i <= 3 then b else l end, 'sqlhome-crown' || v_i, 900, 'week', now(), now()) returning id into v_claim;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at)
    values ('sqlhome-crown' || v_i, v_week, case when v_i <= 3 then b else l end, 900, 30, v_claim, now() - make_interval(mins => v_i));
    -- Second place on each board: the other player.
    insert into private.record_claims (user_id, game, score, verdict, at, closed_at)
    values (case when v_i <= 3 then l else b end, 'sqlhome-crown' || v_i, 500, 'week', now(), now()) returning id into v_claim;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at)
    values ('sqlhome-crown' || v_i, v_week, case when v_i <= 3 then l else b end, 500, 30, v_claim, now() - make_interval(mins => v_i));
  end loop;
  for v_i in 1 .. 3 loop
    insert into private.record_claims (user_id, game, score, verdict, at, closed_at)
    values (l, 'sqlhome-crown' || v_i, 700, 'week', now() - interval '7 days', now() - interval '7 days') returning id into v_claim;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at)
    values ('sqlhome-crown' || v_i, v_week - 7, l, 700, 30, v_claim, now() - interval '7 days');
  end loop;
  insert into private.record_claims (user_id, game, score, verdict, at, closed_at) values (l, 'sqlhome-tia', 999, 'week', now(), now()) returning id into v_claim;
  insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values ('sqlhome-tia', v_week, l, 999, 30, v_claim, now());
  v_one := pg_temp.anon(v_admin, 'select coalesce(public.player_of_week(), ''{}''::jsonb)');
  if v_one ->> 'handle' is distinct from 'sqlhome_ben' or (v_one -> 'crowns') <> '3'::jsonb or (v_one -> 'improved') <> '3'::jsonb
    or (v_one -> 'adult') <> 'true'::jsonb then
    raise exception 'FAIL 11: the player of the week reads %', v_one;
  end if;
  passed := passed || 'the player of the week: the most crowns, then the most improved; a closed board counts for nobody'::text;

  -- 12. Players search.
  v_list := pg_temp.anon(v_admin, 'select public.search_players(''sqlhome_ana'')');
  if v_list -> 0 ->> 'handle' is distinct from 'sqlhome_ana' or (v_list -> 0 -> 'following') <> 'false'::jsonb then
    raise exception 'FAIL 12: an exact handle reads %', left(v_list::text, 300);
  end if;
  v_list := pg_temp.call(v_admin, b, false, 'select public.search_players(''@SQLHOME_'')');
  select array_agg(e.p ->> 'handle' order by e.p ->> 'handle') into v_ids from jsonb_array_elements(v_list) as e(p) where e.p ->> 'handle' like 'sqlhome\_%';
  if v_ids is distinct from array['sqlhome_ana', 'sqlhome_ben', 'sqlhome_cy', 'sqlhome_lou', 'sqlhome_tia'] then
    raise exception 'FAIL 12: "@SQLHOME_" finds %', v_ids;
  end if;
  select e.p into v_one from jsonb_array_elements(v_list) as e(p) where e.p ->> 'handle' = 'sqlhome_ana';
  if (v_one -> 'following') <> 'true'::jsonb then
    raise exception 'FAIL 12: Ben follows Ana, the search says %', v_one;
  end if;
  select e.p into v_one from jsonb_array_elements(v_list) as e(p) where e.p ->> 'handle' = 'sqlhome_tia';
  if jsonb_typeof(coalesce(v_one -> 'photo', 'null'::jsonb)) <> 'null' or jsonb_typeof(coalesce(v_one -> 'name', 'null'::jsonb)) <> 'null' then
    raise exception 'FAIL 12: the teen reads %', v_one;
  end if;
  v_list := pg_temp.anon(v_admin, 'select public.search_players(''sqlhomeson'')');
  if not exists (select 1 from jsonb_array_elements(v_list) as e(p) where e.p ->> 'handle' = 'sqlhome_ana' and e.p ->> 'name' = 'Ana Sqlhomeson') then
    raise exception 'FAIL 12: an adult''s name does not find her: %', left(v_list::text, 300);
  end if;
  for v_case in select * from (values ('%%%'), (''), ('   '), ('@')) as q(text) loop
    v_list := pg_temp.anon(v_admin, format('select public.search_players(%L)', v_case.text));
    if v_list <> '[]'::jsonb then
      raise exception 'FAIL 12: "%" finds %', v_case.text, left(v_list::text, 300);
    end if;
  end loop;
  v_list := pg_temp.anon(v_admin, 'select public.search_players(''a'')');
  if jsonb_array_length(v_list) > 20 then
    raise exception 'FAIL 12: % players for one letter', jsonb_array_length(v_list);
  end if;
  passed := passed || 'players search: an exact handle first, a prefix with an @ and capitals, an adult''s name, the caller''s follow, a teen''s face, wildcards escaped, at most 20'::text;

  -- 13. Security definer with an empty search_path, every one.
  for v_case in select p.proname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in ('home_feed', 'rising_creators', 'player_of_week', 'search_players')) or (n.nspname = 'private' and p.proname = 'home_person') loop
    if not v_case.prosecdef or not coalesce(v_case.proconfig @> array['search_path=""'], false) then
      raise exception 'FAIL 13: % is not security definer with an empty search_path', v_case.proname;
    end if;
  end loop;
  passed := passed || 'security definer, empty search_path'::text;

  raise exception 'PASS: all % Home checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
