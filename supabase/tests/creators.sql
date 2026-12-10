-- v1.1 step 3: creators are people (handles, avatars, follows, the creator page, real counts, creator
-- reports, published creator games for everyone). Run in the SQL editor of the DEV project
-- (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
-- Since 20261210010000_records_counts.sql (the owner's feedback of 2026-12-09: game_counts from the first event, with
-- shares) check 5's game counts hold only as a dry run of the migrations before it; supabase/tests/records_counts.sql checks
-- the counts in force (the creator page's 20-play and 20-follower floors are unchanged).
--
-- One DO block: it makes an adult account (A, a creator), a second adult account (B, a player), a teen
-- account (T, a creator), an anonymous guest (G) and a stranger (S), then calls the functions AS those
-- players (the "authenticated" role with their JWT claims, as PostgREST does) or as a request without a
-- session, and the review as the owner, checking: the handle rules (short, characters, reserved, the house
-- account's look-alikes, a bad word, taken, a guest, no session, a photo or unknown avatar); follows are
-- each player's own; the creators view shows only the public fields and only creators with a published
-- game (and the house account); a creator's games carry the handle; feed_next deals a published creator
-- game and ranks it higher once its creator is followed; creator_games hands out its definition; the counts
-- wait for 20 plays (and followers for 20), never for a teen; how many players beat a score, from 20
-- players, folded from play-exit; a creator report holds the creator's page and games pending review (the
-- house account's waits), restore and remove; delete_my_data frees the handle. The block ALWAYS ends with an
-- error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check
-- held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  s uuid := gen_random_uuid();
  v_def jsonb := '{"id":"sqltest-cr-a1","template":"runner","version":"1.1.0","title":"Creator Run","creator":"Ana","source":"engine","tags":["silly"],"length":"short","assets":{},"params":{},"texts":{},"levels":[]}';
  v_result jsonb;
  v_case record;
  v_score1 numeric;
  v_score2 numeric;
  v_fans uuid[];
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
  -- The same without a session.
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
  create function pg_temp.identity(p_admin text, p_user uuid, p_anonymous boolean, p_handle text, p_avatar text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.set_creator_identity(%L, %L)', p_handle, p_avatar)) $f$;
  create function pg_temp.dealt(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$
    select (c.card) from jsonb_array_elements(pg_temp.call(p_admin, p_user, false, format('select public.feed_next(null, 10, true, 7, %L, null)', p_game)) -> 'cards') as c(card)
    where c.card ->> 'game' = p_game
  $f$;

  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', x.anon, '{}'::jsonb
  from (values (a, false), (b, false), (t, false), (g, true), (s, false)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band)
  values (a, 'guestCrA', 'account', 'adult'), (b, 'guestCrB', 'account', 'adult'), (t, 'guestCrT', 'account', 'teen'),
    (g, 'guestCrG', 'anon', null), (s, 'guestCrS', 'account', 'adult');

  -- 1. The handle rules.
  for v_case in select * from (values
      ('ab', 'star-pink', '22023', 'handle: short'),
      ('Ana_Plays', 'star-pink', '22023', 'handle: characters'),
      ('___', 'star-pink', '22023', 'handle: characters'),
      ('swipeandplay', 'star-pink', '22023', 'handle: reserved'),
      ('admin', 'star-pink', '22023', 'handle: reserved'),
      ('swipe_and_play_tv', 'star-pink', '22023', 'handle: house'),
      ('the0fficial', 'star-pink', '22023', 'handle: house'),
      ('xfuckx', 'star-pink', '22023', 'handle: blocked'),
      ('big_ass', 'star-pink', '22023', 'handle: blocked'),
      ('ana_plays', 'mark', '22023', 'avatar:'),
      ('ana_plays', 'photo:p-1234567890', '22023', 'avatar:')
    ) as x(handle, avatar, code, message)
  loop
    v_result := pg_temp.identity(v_admin, a, false, v_case.handle, v_case.avatar);
    if v_result ->> 'code' is distinct from v_case.code or v_result ->> 'message' not like v_case.message || '%' then
      raise exception 'FAIL: the handle % with %: %', v_case.handle, v_case.avatar, v_result;
    end if;
  end loop;
  if exists (select 1 from public.profiles p where p.id = a and p.handle is not null) then
    raise exception 'FAIL: a refused handle was stored';
  end if;
  v_result := pg_temp.identity(v_admin, a, false, 'ana_plays', 'star-pink');
  if v_result ->> 'handle' is distinct from 'ana_plays' or (select p.avatar from public.profiles p where p.id = a) <> 'star-pink' then
    raise exception 'FAIL: an account picks its handle: %', v_result;
  end if;
  v_result := pg_temp.identity(v_admin, b, false, 'ana_plays', 'bolt-lime');
  if v_result ->> 'code' is distinct from '23505' then
    raise exception 'FAIL: a taken handle: %', v_result;
  end if;
  v_result := pg_temp.identity(v_admin, g, true, 'guest_one', 'bolt-lime');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a guest picked a handle: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.set_creator_identity(''nobody_here'', ''bolt-lime'')');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a request without a session picked a handle: %', v_result;
  end if;
  if pg_temp.call(v_admin, b, false, 'select to_jsonb(public.check_handle(''ana_plays''))') #>> '{}' <> 'taken'
    or pg_temp.call(v_admin, a, false, 'select to_jsonb(public.check_handle(''ana_plays''))') #>> '{}' is not null
    or pg_temp.call(v_admin, b, false, 'select to_jsonb(public.check_handle(''swipeandplay''))') #>> '{}' <> 'reserved'
    or pg_temp.call(v_admin, b, false, 'select to_jsonb(public.check_handle(''ben_b''))') #>> '{}' is not null then
    raise exception 'FAIL: check_handle';
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'update public.profiles set handle = ''ben_direct'' where id = auth.uid() returning to_jsonb(handle)');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client wrote its handle without the rules: %', v_result;
  end if;
  perform pg_temp.identity(v_admin, b, false, 'ben_b', 'bolt-lime');
  perform pg_temp.identity(v_admin, t, false, 'tia_t', 'heart-ink');
  passed := passed || 'handles: an account picks one with a library avatar; short, characters, reserved, the house account''s look-alikes, bad words, a taken one, a guest, no session and a non-library avatar refused; check_handle; no direct write'::text;

  -- 2. Creator games carry the handle; the creators view shows only the public fields.
  v_result := pg_temp.call(v_admin, a, false, format('select public.submit_game(%L::jsonb)', '{"id":"sqltest-cr-a1","template":"runner","version":"1.1.0","title":"Creator Run","creator":"Mallory","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{},"texts":{"title":"Creator Run"},"levels":[{"pattern":"flat"}]}'));
  if v_result ->> 'creator' is distinct from 'ana_plays' or (select g2.creator_handle from public.games g2 where g2.id = 'sqltest-cr-a1') <> 'ana_plays' then
    raise exception 'FAIL: submit_game writes the handle: %', v_result;
  end if;
  if (select count(*) from public.creators c where c.handle = 'ana_plays') <> 0 then
    raise exception 'FAIL: a creator without a published game is listed';
  end if;
  perform private.publish_game('sqltest-cr-a1', 'sql test');
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, definition, status, submitted_by)
  values ('sqltest-cr-t1', 'engine', 'runner', 'Teen Run', 'tia_t', 'tia_t', 'runner', '{}', 'short', v_def, 'published', t),
    ('sqltest-cr-h1', 'engine', 'runner', 'House Run', 'Swipe And Play', 'swipeandplay', 'runner', '{}', 'short', v_def, 'published', null);
  if (select array_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'creators') <> array['handle', 'name', 'avatar', 'house'] then
    raise exception 'FAIL: the creators view has other columns than the public fields';
  end if;
  v_result := pg_temp.anon(v_admin, 'select jsonb_agg(to_jsonb(c) order by c.handle) from public.creators c where c.handle in (''ana_plays'', ''swipeandplay'', ''ben_b'', ''tia_t'')');
  if v_result <> '[{"name": "ana_plays", "house": false, "avatar": "star-pink", "handle": "ana_plays"}, {"name": "Swipe And Play", "house": true, "avatar": "mark", "handle": "swipeandplay"}, {"name": "tia_t", "house": false, "avatar": "heart-ink", "handle": "tia_t"}]'::jsonb then
    raise exception 'FAIL: the creators view: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('select to_jsonb(count(*)) from public.profiles p where p.id = %L', a));
  if (v_result #>> '{}')::integer <> 0 then
    raise exception 'FAIL: a player read another player''s profile';
  end if;
  v_result := pg_temp.anon(v_admin, 'select to_jsonb(count(submitted_by)) from public.games');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read games.submitted_by: %', v_result;
  end if;
  passed := passed || 'a creator game carries its creator''s handle; public.creators shows handle, name, avatar and house only, the house account and creators with a published game; profiles and games.submitted_by stay private'::text;

  -- 3. Follows: each player's own; the feed ranks a followed creator's games higher.
  v_score1 := (pg_temp.dealt(v_admin, b, 'sqltest-cr-a1') ->> 'score')::numeric;
  if v_score1 is null then
    raise exception 'FAIL: feed_next did not deal the published creator game';
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'insert into public.follows (creator) values (''ana_plays'') returning to_jsonb(user_id)');
  if v_result #>> '{}' is distinct from b::text then
    raise exception 'FAIL: a player follows a creator: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, format('insert into public.follows (user_id, creator) values (%L, ''swipeandplay'') returning to_jsonb(user_id)', s));
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a player wrote another player''s follow: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'insert into public.follows (creator) values (''Not A Handle'') returning to_jsonb(user_id)');
  if v_result ->> 'code' is distinct from '23514' then
    raise exception 'FAIL: a follow of something that is not a handle: %', v_result;
  end if;
  perform pg_temp.call(v_admin, s, false, 'insert into public.follows (creator) values (''swipeandplay'') returning to_jsonb(user_id)');
  if (pg_temp.call(v_admin, b, false, 'select to_jsonb(count(*)) from public.follows') #>> '{}')::integer <> 1 then
    raise exception 'FAIL: a player reads only its own follows';
  end if;
  v_score2 := (pg_temp.dealt(v_admin, b, 'sqltest-cr-a1') ->> 'score')::numeric;
  if v_score2 is null or abs(v_score2 / nullif(v_score1, 0) - private.rank_setting('follow_boost')) > 0.01 then
    raise exception 'FAIL: the follow boost: % then %', v_score1, v_score2;
  end if;
  if (pg_temp.call(v_admin, b, false, 'select public.creator_page(''ana_plays'')') ->> 'following')::boolean is not true then
    raise exception 'FAIL: creator_page says whether the caller follows';
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'delete from public.follows where creator = ''ana_plays'' returning to_jsonb(creator)');
  if v_result #>> '{}' is distinct from 'ana_plays' or (pg_temp.call(v_admin, b, false, 'select public.creator_page(''ana_plays'')') ->> 'following')::boolean then
    raise exception 'FAIL: unfollow: %', v_result;
  end if;
  perform pg_temp.call(v_admin, b, false, 'insert into public.follows (creator) values (''ana_plays'') returning to_jsonb(user_id)');
  passed := passed || 'follows: a player inserts, reads and deletes its own only, a handle only; feed_next deals the published creator game and ranks it follow_boost times higher once followed'::text;

  -- 4. Published creator games reach every app: their definitions, with the name on the card.
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(c)), ''[]'') from public.creator_games(array[''sqltest-cr-a1'', ''sqltest-cr-h1'']) c');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'id' <> 'sqltest-cr-a1' or v_result -> 0 ->> 'avatar' <> 'star-pink'
    or v_result -> 0 -> 'definition' ->> 'creator' <> 'ana_plays' or v_result -> 0 -> 'definition' ->> 'template' <> 'runner' then
    raise exception 'FAIL: creator_games: %', v_result;
  end if;
  passed := passed || 'creator_games hands every app a published creator game''s definition (the catalog''s are not in it), with the handle and avatar'::text;

  -- 5. Real counts from 20 plays, never for a teen; followers from 20 accounts.
  insert into public.event_hourly (game, hour, plays, likes, unlikes, saves, unsaves)
  values ('sqltest-cr-a1', date_trunc('hour', now()) - interval '2 hours', 12, 6, 1, 3, 0),
    ('sqltest-cr-a1', date_trunc('hour', now()) - interval '1 hour', 7, 2, 0, 1, 0),
    ('sqltest-cr-t1', date_trunc('hour', now()) - interval '1 hour', 40, 9, 0, 4, 0),
    ('sqltest-cr-h1', date_trunc('hour', now()) - interval '1 hour', 25, 5, 0, 2, 0);
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(c) order by c.game), ''[]'') from public.game_counts(array[''sqltest-cr-a1'', ''sqltest-cr-t1'', ''sqltest-cr-h1'']) c');
  if v_result <> '[{"game": "sqltest-cr-h1", "likes": 5, "plays": 25, "saves": 2}]'::jsonb then
    raise exception 'FAIL: the counts under 20 plays or of a teen''s game: %', v_result;
  end if;
  insert into public.event_hourly (game, hour, plays) values ('sqltest-cr-a1', date_trunc('hour', now()), 1);
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(c)), ''[]'') from public.game_counts(array[''sqltest-cr-a1'']) c');
  if v_result <> '[{"game": "sqltest-cr-a1", "likes": 7, "plays": 20, "saves": 4}]'::jsonb then
    raise exception 'FAIL: the counts at 20 plays: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''ana_plays'')');
  if (v_result ->> 'plays')::integer <> 20 or v_result ->> 'followers' is not null or jsonb_array_length(v_result -> 'games') <> 1 then
    raise exception 'FAIL: the creator page under 20 followers: %', v_result;
  end if;
  v_fans := array(select gen_random_uuid() from generate_series(1, 20));
  insert into auth.users (id, aud, role, is_anonymous) select f, 'authenticated', 'authenticated', false from unnest(v_fans) as f;
  insert into public.profiles (id, kind, age_band) select f, 'account', 'adult' from unnest(v_fans) as f;
  insert into public.follows (user_id, creator) select f, x.handle from unnest(v_fans) as f cross join (values ('ana_plays'), ('tia_t')) as x(handle);
  insert into public.follows (user_id, creator) values (g, 'ana_plays');
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''ana_plays'')');
  if (v_result ->> 'followers')::integer <> 21 then
    raise exception 'FAIL: followers counted for accounts only, from 20: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''tia_t'')');
  if v_result ->> 'plays' is not null or v_result ->> 'followers' is not null or v_result ->> 'handle' <> 'tia_t' or v_result ->> 'avatar' <> 'heart-ink' or jsonb_array_length(v_result -> 'games') <> 1 then
    raise exception 'FAIL: a teen creator''s page shows counts: %', v_result;
  end if;
  passed := passed || 'counts: plays, likes and saves (net) only from 20 plays, never for a teen''s game; a creator page''s plays from 20, followers from 20 accounts (a guest''s follow not counted); a teen''s page shows the handle, avatar and games only'::text;

  -- 6. How many players beat a score: folded from play-exit, from 20 players.
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data) values
    ('sqltestCrE01', b, 1, now(), now(), 'guestCrB', 'sessCrB1', 'sqltest-cr-h1', 'runner', 'play-exit', '{"reason": "over", "secondsPlayed": 10, "exitSecond": 10, "score": 5}'),
    ('sqltestCrE02', b, 1, now(), now(), 'guestCrB', 'sessCrB1', 'sqltest-cr-h1', 'runner', 'play-exit', '{"reason": "over", "secondsPlayed": 12, "exitSecond": 12, "score": 9}'),
    ('sqltestCrE03', b, 1, now(), now(), 'guestCrB', 'sessCrB1', 'sqltest-cr-h1', 'runner', 'play-exit', '{"reason": "swipe", "secondsPlayed": 2, "exitSecond": 2}');
  perform private.fold_game_bests(now() + interval '1 second');
  if (select gb.best from public.game_bests gb where gb.game = 'sqltest-cr-h1' and gb.user_id = b) <> 9 then
    raise exception 'FAIL: the fold keeps the best play-exit score';
  end if;
  insert into public.game_bests (game, user_id, best, at) select 'sqltest-cr-h1', gen_random_uuid(), i, now() from generate_series(1, 18) as i;
  if pg_temp.call(v_admin, s, false, 'select public.score_rank(''sqltest-cr-h1'', 10)') is not null then
    raise exception 'FAIL: score_rank under 20 players';
  end if;
  insert into public.game_bests (game, user_id, best, at) values ('sqltest-cr-h1', gen_random_uuid(), 30, now());
  v_result := pg_temp.call(v_admin, s, false, 'select public.score_rank(''sqltest-cr-h1'', 10)');
  if v_result <> '{"beaten": 9, "players": 20}'::jsonb then
    raise exception 'FAIL: score_rank: %', v_result;
  end if;
  if pg_temp.anon(v_admin, 'select public.score_rank(''sqltest-cr-h1'', 10)') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: score_rank without a session';
  end if;
  if pg_temp.call(v_admin, b, false, 'select to_jsonb(count(*)) from public.game_bests') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a client read the bests table';
  end if;
  passed := passed || 'bests folded from play-exit (the larger kept); score_rank says how many other players beat a score from 20 players only; the bests unreadable'::text;

  -- 7. A creator report holds the page and every game pending review; the house account's waits.
  v_result := pg_temp.call(v_admin, s, false, 'insert into public.reports (id, creator, reason) values (''sqltestCrR1'', ''ana_plays'', ''hateful'') returning to_jsonb(id)');
  if v_result #>> '{}' is distinct from 'sqltestCrR1' then
    raise exception 'FAIL: a creator report: %', v_result;
  end if;
  if (select p.creator_status from public.profiles p where p.id = a) <> 'review' or not (select g2.creator_hidden from public.games g2 where g2.id = 'sqltest-cr-a1')
    or pg_temp.anon(v_admin, 'select public.creator_page(''ana_plays'')') is not null
    or (pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.games where id = ''sqltest-cr-a1''') #>> '{}')::integer <> 0
    or (pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.creators where handle = ''ana_plays''') #>> '{}')::integer <> 0
    or pg_temp.dealt(v_admin, b, 'sqltest-cr-a1') is not null
    or jsonb_array_length(pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(c.id), ''[]'') from public.creator_games(array[''sqltest-cr-a1'']) c')) <> 0 then
    raise exception 'FAIL: the first creator report did not hold the page and games';
  end if;
  if not exists (select 1 from private.creator_review_queue q where q.handle = 'ana_plays' and q.status = 'review' and q.open_reports = 1)
    or not exists (select 1 from private.moderation_log l where l.game = '@ana_plays' and l.action = 'pull') then
    raise exception 'FAIL: the creator review queue or the log';
  end if;
  v_result := pg_temp.call(v_admin, s, false, 'insert into public.reports (id, creator, game, reason) values (''sqltestCrR2'', ''ana_plays'', ''sqltest-cr-h1'', ''other'') returning to_jsonb(id)');
  if v_result ->> 'code' is distinct from '23514' then
    raise exception 'FAIL: a report on a game and a creator at once: %', v_result;
  end if;
  perform pg_temp.call(v_admin, s, false, 'insert into public.reports (id, creator, reason) values (''sqltestCrR3'', ''swipeandplay'', ''other'') returning to_jsonb(id)');
  if (select g2.status from public.games g2 where g2.id = 'sqltest-cr-h1') <> 'published' or (select g2.creator_hidden from public.games g2 where g2.id = 'sqltest-cr-h1')
    or not exists (select 1 from private.creator_review_queue q where q.handle = 'swipeandplay' and q.open_reports = 1) then
    raise exception 'FAIL: a report on the house account hid something, or was not queued';
  end if;
  v_result := private.restore_creator('ana_plays', 'fine');
  if (select p.creator_status from public.profiles p where p.id = a) <> 'visible' or (select g2.creator_hidden from public.games g2 where g2.id = 'sqltest-cr-a1')
    or (select r.status from public.reports r where r.id = 'sqltestCrR1') <> 'dismissed' then
    raise exception 'FAIL: restore_creator: %', v_result;
  end if;
  perform private.restore_creator('swipeandplay', 'fine');
  begin
    perform private.remove_creator('swipeandplay', 'no');
    raise exception 'FAIL: the house account was removed' using errcode = 'P0001';
  exception when invalid_parameter_value then null;
  end;
  v_result := private.remove_creator('tia_t', 'sql test');
  if (select p.creator_status from public.profiles p where p.id = t) <> 'hidden' or not (select g2.creator_hidden from public.games g2 where g2.id = 'sqltest-cr-t1') then
    raise exception 'FAIL: remove_creator: %', v_result;
  end if;
  if pg_temp.call(v_admin, b, false, 'select to_jsonb(count(*)) from private.creator_review_queue') ->> 'code' is null then
    raise exception 'FAIL: a client read the creator review queue';
  end if;
  passed := passed || 'a creator report holds the creator''s page and games pending review everywhere (feed, table, view, creator_games), queued and logged; one report names one target; the house account''s reports wait and hide nothing; restore and remove (never the house account); the queue is the owner''s'::text;

  -- 8. Delete my data frees the handle and its followers' rows, and the bests.
  v_result := pg_temp.call(v_admin, a, false, 'select public.delete_my_data()');
  if (v_result ->> 'followers')::integer <> 22 or (select p.handle from public.profiles p where p.id = a) is not null
    or exists (select 1 from public.follows f where f.creator = 'ana_plays') then
    raise exception 'FAIL: delete_my_data and the handle: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.delete_my_data()');
  if (v_result ->> 'bests')::integer <> 1 or exists (select 1 from public.game_bests gb where gb.user_id = b) then
    raise exception 'FAIL: delete_my_data and the bests: %', v_result;
  end if;
  if pg_temp.identity(v_admin, s, false, 'ana_plays', 'star-pink') ->> 'handle' is distinct from 'ana_plays' then
    raise exception 'FAIL: a freed handle can be taken again';
  end if;
  passed := passed || 'delete_my_data frees the handle (and deletes its followers'' rows) and deletes the caller''s bests'::text;

  raise exception 'PASS: all % creator checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
