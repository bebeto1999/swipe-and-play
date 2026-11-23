-- v1.2 step 1: the publish loop (open_publish, close_publish, set_creator_clip, the media in creator_games and
-- my_games, the exploration slot, the review's functions on a pulled game, delete_my_data). Run in the SQL
-- editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it adds a TEST service secret's hash and a TEST review secret's hash (the real ones are never
-- needed here), makes accounts (Ana and Ben, adults with handles; Tia, a teen; Lou for the limit), an
-- anonymous player who declared 16 and over, a deleted account and a reporter, then calls the functions AS
-- those players (the "authenticated" role with their JWT claims, as PostgREST does) and as a caller without a
-- session ("anon"), checking: the service secret is required; only a signed-in account publishes (an
-- anonymous session, an account's anonymous token, a deleted account refused; a teen publishes library
-- games, never a picture); the game's shape and its pictures (the caller's own, approved) are checked before
-- anything is opened; a passed attempt is published at once with its poster and the server's name, a refused
-- one publishes nothing and keeps its reason only; the id is the sender's; an edit republishes with a new
-- poster and no clip; a pulled game cannot republish itself, the review restores it (then it can) or removes
-- it (then never); a held creator cannot publish; the 11th attempt of a day is refused (23514); the published
-- game is dealt in the exploration slot to a returning player at once and never among a new player's first
-- proven cards; the owner's recorder marks a clip ready with the review secret only (a stale version and bad
-- keys refused), which my_games and creator_games then show; no client reads the attempts or writes games;
-- delete_my_data takes the attempts. The block ALWAYS ends with an error on purpose, so nothing it made or
-- changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that
-- did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  v_review text := 'sqltest-review-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  r uuid := gen_random_uuid();
  v_new uuid := gen_random_uuid();
  v_back uuid := gen_random_uuid();
  v_game jsonb := '{"id":"sqltest-pub1","template":"runner","version":"1.1.0","title":"Publish Run","creator":"someone","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{"speed":6.5,"coins":true,"theme":"dusk"},"texts":{"title":"Publish Run"},"levels":[{"pattern":"flat","seed":1}]}';
  v_sha text := repeat('ab', 32);
  v_proven text[] := array['sqltest-pv01', 'sqltest-pv02', 'sqltest-pv03', 'sqltest-pv04', 'sqltest-pv05', 'sqltest-pv06', 'sqltest-pv07', 'sqltest-pv08', 'sqltest-pv09', 'sqltest-pv10', 'sqltest-pv11', 'sqltest-pv12'];
  v_n integer := private.rank_setting('first_cards_proven')::integer;
  v_seed bigint;
  v_cards jsonb;
  v_result jsonb;
  v_case record;
  v_id bigint;
  v_at timestamptz;
  i integer;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ..., "constraint": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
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
  create function pg_temp.open(p_admin text, p_user uuid, p_anonymous boolean, p_secret text, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.open_publish(%L, %L::jsonb)', p_secret, p_game)) $f$;
  create function pg_temp.close(p_admin text, p_user uuid, p_secret text, p_id bigint, p_verdict text, p_reason text default null, p_poster text default null)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.close_publish(%L, %s, %L, %L, %L)', p_secret, p_id, p_verdict, p_reason, p_poster)) $f$;
  -- Open then close passed; the close's answer (or the first refusal).
  create function pg_temp.publish(p_admin text, p_user uuid, p_secret text, p_game jsonb, p_poster text default null)
  returns jsonb language plpgsql as $f$
  declare v_open jsonb;
  begin
    v_open := pg_temp.open(p_admin, p_user, false, p_secret, p_game);
    if v_open ->> 'id' is null then return v_open; end if;
    return pg_temp.close(p_admin, p_user, p_secret, (v_open ->> 'id')::bigint, 'passed', null, p_poster);
  end $f$;
  -- Every page of a feed session (as feed.sql and first_cards.sql deal).
  create function pg_temp.deal(p_admin text, p_user uuid, p_personal boolean, p_seed bigint)
  returns jsonb language plpgsql as $f$
  declare v_cursor text := null; v_page jsonb; v_cards jsonb := '[]'::jsonb; v_pages integer := 0;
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

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into private.review_secrets (hash, note) values (encode(sha256(convert_to(v_review, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', x.anon
  from (values (a, false), (b, false), (t, false), (l, false), (y, true), (d, false), (r, true), (v_new, true), (v_back, true)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestPbA', 'account', 'adult', null), (b, 'guestPbB', 'account', 'adult', null), (t, 'guestPbT', 'account', 'teen', null),
    (l, 'guestPbL', 'account', 'adult', null), (y, 'guestPbY', 'anon', 'adult', null), (d, null, 'account', null, now()),
    (r, 'guestPbR', 'anon', null, null), (v_new, 'guestPbN', 'anon', null, null), (v_back, 'guestPbK', 'anon', null, null);
  update public.profiles set handle = 'sqlpb_ana', avatar = 'star-pink' where id = a;
  update public.profiles set handle = 'sqlpb_ben', avatar = 'bolt-lime' where id = b;
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  values ('sqltest-pub-cat', 'engine', 'runner', 'Catalog game', 'SQL test', 'runner', '{}', 'short', '{"id": "sqltest-pub-cat"}', 'published');

  -- 1. No session: neither call; the recorder's call wants the review secret.
  v_result := pg_temp.anon(v_admin, format('select public.open_publish(%L, %L::jsonb)', v_secret, v_game));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL: a request without a session opened a publish: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format('select public.close_publish(%L, 1, %L)', v_secret, 'error'));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL: a request without a session closed a publish: %', v_result; end if;
  passed := passed || 'a request without a session calls neither open_publish nor close_publish (42501)'::text;

  -- 2. The service secret: wrong, short, missing or the hash itself opens nothing.
  for v_case in select * from (values ('a wrong secret', 'sqltest-' || repeat('x', 40)), ('a short secret', 'short'), ('no secret', null::text), ('the hash itself', encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'))) as x(what, secret) loop
    v_result := pg_temp.open(v_admin, a, false, v_case.secret, v_game);
    if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL: % opened a publish: %', v_case.what, v_result; end if;
  end loop;
  if exists (select 1 from private.game_publishes x where x.user_id = a) then raise exception 'FAIL: a refused call opened an attempt'; end if;
  passed := passed || 'the service secret is required: a wrong, short or missing secret, or its hash, opens nothing'::text;

  -- 3. Only a signed-in account: an anonymous player (even 16 and over), an account's anonymous token, a deleted account.
  for v_case in select * from (values ('an anonymous player', y, true), ('an anonymous token', a, true), ('a deleted account', d, false)) as x(what, who, anon) loop
    v_result := pg_temp.open(v_admin, v_case.who, v_case.anon, v_secret, v_game);
    if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%account:%' then raise exception 'FAIL: % opened a publish: %', v_case.what, v_result; end if;
  end loop;
  passed := passed || 'only a signed-in account publishes: an anonymous player (16 and over too), an account''s anonymous token and a deleted account are refused (42501 account)'::text;

  -- 4. The game's shape and its pictures, before anything is opened.
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_game || '{"preview": {"clip": "x.mp4"}}');
  if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%game:%' then raise exception 'FAIL: a game with a clip: %', v_result; end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_game, '{assets,runner}', to_jsonb('photos/' || a::text || '/' || v_sha || '.webp')));
  if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%picture:%' then raise exception 'FAIL: an unscreened picture: %', v_result; end if;
  insert into public.photo_checks (user_id, key, sha256, verdict) values (b, 'photos/' || b::text || '/' || v_sha || '.webp', v_sha, 'approved');
  v_result := pg_temp.open(v_admin, a, false, v_secret, jsonb_set(v_game, '{assets,runner}', to_jsonb('photos/' || b::text || '/' || v_sha || '.webp')));
  if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%another player%' then raise exception 'FAIL: another player''s picture: %', v_result; end if;
  insert into public.photo_checks (user_id, key, sha256, verdict) values (t, 'photos/' || t::text || '/' || v_sha || '.webp', v_sha, 'approved');
  v_result := pg_temp.open(v_admin, t, false, v_secret, jsonb_set(v_game || '{"id": "sqltest-pub-teen"}', '{assets,runner}', to_jsonb('photos/' || t::text || '/' || v_sha || '.webp')));
  if v_result ->> 'code' is distinct from '22023' or v_result ->> 'message' not like '%16 and over%' then raise exception 'FAIL: a teen''s picture: %', v_result; end if;
  if exists (select 1 from private.game_publishes x where x.user_id in (a, t)) then raise exception 'FAIL: a refused game opened an attempt'; end if;
  v_result := pg_temp.publish(v_admin, t, v_secret, v_game || '{"id": "sqltest-pub-teen"}');
  if v_result ->> 'status' is distinct from 'published' then raise exception 'FAIL: a teen''s library game: %', v_result; end if;
  passed := passed || 'the shape (a clip refused) and the pictures (unscreened, another player''s, a teen''s) are refused (22023) before an attempt opens; a teen publishes a library game'::text;

  -- 5. A passed attempt: published at once, the poster, the server's name, logged; the attempt closed and emptied.
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_game);
  v_id := (v_result ->> 'id')::bigint;
  if v_id is null then raise exception 'FAIL: open_publish: %', v_result; end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed', null, 'creator/sqltest-pub1/poster.0123abcd.webp');
  if v_result ->> 'status' is distinct from 'published' or v_result ->> 'creator' is distinct from 'sqlpb_ana' then raise exception 'FAIL: close_publish passed: %', v_result; end if;
  if (select g.status || ' ' || g.creator_handle || ' ' || (g.definition ->> 'creator') || ' ' || (g.preview ->> 'poster') || ' ' || (g.published_at is not null)::text from public.games g where g.id = 'sqltest-pub1')
     is distinct from 'published sqlpb_ana sqlpb_ana creator/sqltest-pub1/poster.0123abcd.webp true' then
    raise exception 'FAIL: the published row: %', (select to_jsonb(g) from public.games g where g.id = 'sqltest-pub1');
  end if;
  if (select x.verdict || ' ' || (x.definition is null)::text from private.game_publishes x where x.id = v_id) <> 'passed true'
     or not exists (select 1 from private.moderation_log m where m.game = 'sqltest-pub1' and m.action = 'publish' and m.actor = 'publish checks') then
    raise exception 'FAIL: the attempt or the log after a pass';
  end if;
  v_result := pg_temp.close(v_admin, a, v_secret, v_id, 'passed');
  if v_result ->> 'code' is distinct from 'P0002' then raise exception 'FAIL: an attempt closed twice: %', v_result; end if;
  v_result := pg_temp.call(v_admin, a, false, 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.my_games() x');
  if (v_result -> 0 ->> 'status') is distinct from 'published' or (v_result -> 0 ->> 'clip_ready')::boolean or (v_result -> 0 -> 'preview' ->> 'poster') is null then
    raise exception 'FAIL: my_games after the publish: %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.creator_games(array[''sqltest-pub1'']) x');
  if (v_result -> 0 -> 'preview' ->> 'poster') is distinct from 'creator/sqltest-pub1/poster.0123abcd.webp' or (v_result -> 0 ->> 'published_at') is null then
    raise exception 'FAIL: creator_games after the publish: %', v_result;
  end if;
  passed := passed || 'a passed attempt is published at once (the poster in preview, the handle as the name, published_at, logged by the publish checks), closes once, and shows in my_games (no clip yet) and creator_games'::text;

  -- 6. A refused attempt publishes nothing and keeps its reason, never the game; a refusal needs its reason.
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_game || '{"id": "sqltest-pub2"}');
  v_id := (v_result ->> 'id')::bigint;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, 'refused');
  if v_result ->> 'code' is distinct from '22023' then raise exception 'FAIL: a refusal without a reason: %', v_result; end if;
  v_result := pg_temp.close(v_admin, b, v_secret, v_id, 'refused', 'title');
  if v_result ->> 'verdict' is distinct from 'refused' or exists (select 1 from public.games g where g.id = 'sqltest-pub2')
     or (select x.reason || ' ' || (x.definition is null)::text from private.game_publishes x where x.id = v_id) <> 'title true' then
    raise exception 'FAIL: a refused attempt: %', v_result;
  end if;
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_game || '{"id": "sqltest-pub3"}');
  v_result := pg_temp.close(v_admin, b, v_secret, (v_result ->> 'id')::bigint, 'passed', null, 'creator/sqltest-pub1/poster.0123abcd.webp');
  if v_result ->> 'code' is distinct from '22023' then raise exception 'FAIL: another game''s poster key: %', v_result; end if;
  passed := passed || 'a refused attempt publishes nothing and keeps its reason (title), never the game; a refusal needs a reason; another game''s poster key is refused'::text;

  -- 7. The id is the sender's: another account cannot publish over a game, nor take a catalog game's id.
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_game);
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%owner:%' then raise exception 'FAIL: another account over a game: %', v_result; end if;
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_game || '{"id": "sqltest-pub-cat"}');
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%owner:%' then raise exception 'FAIL: a catalog id: %', v_result; end if;
  passed := passed || 'the id is the sender''s: another account cannot publish over a creator game or take a catalog id (42501 owner)'::text;

  -- 8. An edit republishes: new title, new poster, no clip; published_at moves on.
  update public.games g set preview = preview || '{"clips": ["creator/sqltest-pub1/preview.11111111.mp4", "creator/sqltest-pub1/preview.22222222.webm"], "still": "creator/sqltest-pub1/still.33333333.webp", "seconds": 7}', published_at = now() - interval '1 hour' where g.id = 'sqltest-pub1';
  v_result := pg_temp.publish(v_admin, a, v_secret, jsonb_set(v_game, '{title}', '"Publish Run Two"'), 'creator/sqltest-pub1/poster.4567cdef.webp');
  if v_result ->> 'status' is distinct from 'published' or (select g.title || ' ' || (g.preview ->> 'poster') || ' ' || (g.preview ? 'clips')::text || ' ' || (g.published_at > now() - interval '1 minute')::text from public.games g where g.id = 'sqltest-pub1')
     is distinct from 'Publish Run Two creator/sqltest-pub1/poster.4567cdef.webp false true' then
    raise exception 'FAIL: an edit republished: %', (select to_jsonb(g) from public.games g where g.id = 'sqltest-pub1');
  end if;
  passed := passed || 'an edit republishes at once with its new poster and without the old clip (recorded again)'::text;

  -- 9. Pulled by a report: it cannot republish itself; the review restores it (then it can) or removes it (then never); a held creator cannot publish.
  v_result := pg_temp.call(v_admin, r, true, 'insert into public.reports (id, game, reason) values (''sqltestPbR1'', ''sqltest-pub1'', ''other'') returning to_jsonb(id)');
  if (select g.status from public.games g where g.id = 'sqltest-pub1') <> 'review' then raise exception 'FAIL: the report did not pull the game: %', v_result; end if;
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_game);
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%paused:%' then raise exception 'FAIL: a pulled game republished itself: %', v_result; end if;
  perform private.restore_game('sqltest-pub1', 'sql test');
  if (select g.status from public.games g where g.id = 'sqltest-pub1') <> 'published' then raise exception 'FAIL: restore_game on a creator game'; end if;
  v_result := pg_temp.publish(v_admin, a, v_secret, v_game);
  if v_result ->> 'status' is distinct from 'published' then raise exception 'FAIL: a restored game could not republish: %', v_result; end if;
  perform private.remove_game('sqltest-pub1', 'sql test');
  v_result := pg_temp.open(v_admin, a, false, v_secret, v_game);
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%removed:%' then raise exception 'FAIL: a removed game republished: %', v_result; end if;
  update public.profiles set creator_status = 'review' where id = b;
  v_result := pg_temp.open(v_admin, b, false, v_secret, v_game || '{"id": "sqltest-pub4"}');
  if v_result ->> 'code' is distinct from '42501' or v_result ->> 'message' not like '%paused:%' then raise exception 'FAIL: a held creator published: %', v_result; end if;
  update public.profiles set creator_status = 'visible' where id = b;
  passed := passed || 'a game pulled by a report cannot republish itself (42501 paused); restore_game publishes it again and then it can; remove_game takes it down for good (42501 removed); a held creator cannot publish'::text;

  -- 10. The daily limit: the 11th attempt of a day is refused (23514), refused attempts count too.
  for i in 1 .. private.moderation_setting('publishes_per_day')::integer loop
    v_result := pg_temp.open(v_admin, l, false, v_secret, v_game || jsonb_build_object('id', 'sqltest-publ' || i));
    if v_result ->> 'id' is null then raise exception 'FAIL: attempt % of the day: %', i, v_result; end if;
  end loop;
  v_result := pg_temp.open(v_admin, l, false, v_secret, v_game || '{"id": "sqltest-publ99"}');
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'games_publish_daily_limit' then raise exception 'FAIL: the daily limit: %', v_result; end if;
  passed := passed || format('the %sth publish attempt of a day is refused (23514 games_publish_daily_limit)', private.moderation_setting('publishes_per_day')::integer + 1);

  -- 11. The exploration slot: only fixtures and a new creator game published; proven games beat it in a new
  --     player's first cards, a returning player gets it in an exploration slot at once.
  update public.games set status = 'hidden' where status = 'published';
  insert into private.feed_prior (id, play_rate, hold_rate, replay_rate, quality) values (true, 0.35, 0.40, 0.10, 0.10)
  on conflict (id) do update set quality = excluded.quality;
  insert into public.games (id, source, template, title, creator, category, moods, length, definition, status)
  -- Tap-timing and flick only: the runner creator game never has a neighbour of its own template (the spread).
  select p.g, 'engine', (array['tap-timing', 'flick'])[1 + (p.k::integer % 2)], p.g, 'Fixture ' || p.k, (array['timing', 'physics'])[1 + (p.k::integer % 2)], '{chill}', 'short', jsonb_build_object('id', p.g), 'published'
  from unnest(v_proven) with ordinality as p(g, k);
  insert into public.game_scores (game, impressions, play_rate, hold_rate, replay_rate, quality, in_trial)
  select p.g, 1000 + p.k::integer, 0.5, 0.5, 0.1, 0.3, false from unnest(v_proven) with ordinality as p(g, k)
  on conflict (game) do update set impressions = excluded.impressions, quality = excluded.quality, in_trial = excluded.in_trial;
  v_result := pg_temp.publish(v_admin, b, v_secret, v_game || '{"id": "sqltest-pub5", "title": "Fresh Run", "texts": {"title": "Fresh Run"}}');
  if v_result ->> 'status' is distinct from 'published' then raise exception 'FAIL: publish for the feed check: %', v_result; end if;
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqltestPb' || lpad(x.k::text, 3, '0'), v_back, 1, now() - interval '3 days', now() - interval '3 days', 'guestPbK', 'sessPb01', x.g, 'x', 'impression', '{"position": 0}'
  from unnest(v_proven[1:6]) with ordinality as x(g, k);
  select s into v_seed from generate_series(1, 500) as s where (private.explore_positions(s, 12))[1] < 8 order by s limit 1;
  v_cards := pg_temp.deal(v_admin, v_back, true, v_seed);
  if not exists (select 1 from jsonb_array_elements(v_cards) c where c ->> 'game' = 'sqltest-pub5' and c ->> 'slot' = 'explore' and (c ->> 'position')::integer < 10) then
    raise exception 'FAIL: a returning player''s first page has no exploration slot with the new game: %', v_cards;
  end if;
  v_cards := pg_temp.deal(v_admin, v_new, true, v_seed);
  if exists (select 1 from jsonb_array_elements(v_cards) c where c ->> 'game' = 'sqltest-pub5' and (c ->> 'position')::integer < v_n)
     or not exists (select 1 from jsonb_array_elements(v_cards) c where c ->> 'game' = 'sqltest-pub5') then
    raise exception 'FAIL: a new player met the new game among the first % proven cards (or never): %', v_n, v_cards;
  end if;
  passed := passed || format('the new game is dealt at once: in an exploration slot of a returning player''s first page, and to a new player only after the first %s proven cards', v_n);

  -- 12. The owner's recorder: the review secret only, the version it recorded, this game's keys; then the clip shows.
  select g.published_at into v_at from public.games g where g.id = 'sqltest-pub5';
  v_result := pg_temp.call(v_admin, b, false, format('select public.set_creator_clip(%L, %L, %L::timestamptz, %L::jsonb)', v_secret, 'sqltest-pub5', v_at,
    '{"clips": ["creator/sqltest-pub5/preview.aaaaaaaa.mp4", "creator/sqltest-pub5/preview.bbbbbbbb.webm"], "still": "creator/sqltest-pub5/still.cccccccc.webp", "seconds": 7}'));
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL: the service secret (or a creator) set a clip: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format('select public.set_creator_clip(%L, %L, %L::timestamptz, %L::jsonb)', v_review, 'sqltest-pub5', v_at - interval '1 second',
    '{"clips": ["creator/sqltest-pub5/preview.aaaaaaaa.mp4", "creator/sqltest-pub5/preview.bbbbbbbb.webm"], "still": "creator/sqltest-pub5/still.cccccccc.webp", "seconds": 7}'));
  if (v_result ->> 'stale')::boolean is distinct from true then raise exception 'FAIL: a stale version set a clip: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format('select public.set_creator_clip(%L, %L, %L::timestamptz, %L::jsonb)', v_review, 'sqltest-pub5', v_at,
    '{"clips": ["creator/sqltest-pub1/preview.aaaaaaaa.mp4", "creator/sqltest-pub5/preview.bbbbbbbb.webm"], "still": "creator/sqltest-pub5/still.cccccccc.webp", "seconds": 7}'));
  if v_result ->> 'code' is distinct from '22023' then raise exception 'FAIL: another game''s clip key: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, format('select public.set_creator_clip(%L, %L, %L::timestamptz, %L::jsonb)', v_review, 'sqltest-pub5', v_at,
    '{"clips": ["creator/sqltest-pub5/preview.aaaaaaaa.mp4", "creator/sqltest-pub5/preview.bbbbbbbb.webm"], "still": "creator/sqltest-pub5/still.cccccccc.webp", "seconds": 7}'));
  if (v_result ->> 'clip')::boolean is distinct from true then raise exception 'FAIL: the recorder''s clip: %', v_result; end if;
  v_result := pg_temp.call(v_admin, b, false, 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.my_games() x where x.id = ''sqltest-pub5''');
  if (v_result -> 0 ->> 'clip_ready')::boolean is distinct from true or (v_result -> 0 -> 'preview' ->> 'poster') is not null then raise exception 'FAIL: my_games after the clip: %', v_result; end if;
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.creator_games(array[''sqltest-pub5'']) x');
  if (v_result -> 0 -> 'preview' -> 'clips' ->> 0) is distinct from 'creator/sqltest-pub5/preview.aaaaaaaa.mp4' or (v_result -> 0 -> 'preview' ->> 'still') is null then
    raise exception 'FAIL: creator_games after the clip: %', v_result;
  end if;
  passed := passed || 'the owner''s recorder marks a clip ready with the review secret only (the service secret refused), for the version it recorded (a stale one changes nothing) and this game''s keys (22023 otherwise); my_games says clip ready, creator_games hands the clips out'::text;

  -- 13. No client reads the attempts or writes games.
  for v_case in select * from (values ('read the attempts', 'select to_jsonb(count(*)) from private.game_publishes'), ('insert a game', 'insert into public.games (id, source, template, title, creator, category, length, definition, status) values (''sqltest-pubX'', ''engine'', ''runner'', ''x'', ''x'', ''runner'', ''short'', ''{}'', ''published'') returning to_jsonb(id)')) as x(what, stmt) loop
    v_result := pg_temp.call(v_admin, a, false, v_case.stmt);
    if v_result ->> 'code' is null then raise exception 'FAIL: a client could %: %', v_case.what, v_result; end if;
  end loop;
  passed := passed || 'no client reads the publish attempts or writes games'::text;

  -- 14. delete_my_data takes the attempts.
  v_result := pg_temp.call(v_admin, l, false, 'select public.delete_my_data()');
  if (v_result ->> 'publishes')::integer <> private.moderation_setting('publishes_per_day')::integer or exists (select 1 from private.game_publishes x where x.user_id = l) then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s publish attempts (and says how many)'::text;

  raise exception 'PASS: all % publish checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
