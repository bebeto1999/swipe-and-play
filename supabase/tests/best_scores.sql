-- Global best scores with sensible checks (20261208040000_best_scores.sql: best_setting, the gate without the old engine,
-- records_for, claim_best, report_best, score_rank's rungs, my_creator_activity, best_review, release_best, drop_held,
-- remove_record, delete_my_data). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations, that
-- one last (it needs 20261127030000_records.sql, 20261127040000_creator_activity.sql and 20261208030000_reviews.sql first).
-- Never on prod. Written with the migration, NOT RUN yet: the owner runs it once the migration is applied (or pastes the
-- migration and this file as ONE query first: the closing error rolls both back, a dry run).
-- Since 20261210010000_records_counts.sql (the owner's feedback of 2026-12-09: the board from the first play, the first
-- claim with nothing to compare shown, any account's handle, records_for's new answer) this file is best_scores.sql's own
-- dry run only, like records.sql: supabase/tests/records_counts.sql checks the rules in force.
--
-- One DO block, as the editor's admin: it makes a creator account with a handle and a published game (Ana), a player account
-- with a handle and no game (Ben), three more adult accounts (Cy, Di, Eve), one for the daily limits (Lou), a teen creator
-- (Tia), a guest (an anonymous session, Gus) and a deleted account (Dex), build games past the plays gate and one under it,
-- play-start events and other players' bests, then calls the functions AS those players (the "authenticated" role with their
-- JWT claims, as PostgREST does) and as a caller without a session ("anon"), checking: the gate is the old one minus its
-- engine conditions (a build game keeps a best; 20 plays; never a teen's game); a request without a session claims and
-- reports nothing; only an account claims (a guest, an anonymous token, a deleted account read "account", nothing recorded);
-- a malformed claim is refused with 22023; the checks in order (gate, no-run: no play-start, an old one, another game's,
-- another player's; the run's window: 30 minutes, or its seconds plus 10 minutes, at most 3 hours; too-short under 3
-- seconds; not-better), each refusal recorded with its word; the first best is kept with its seconds and no run, "mine" for
-- the holder, no name without a creator page; a jump over 3 times the shown best is held (exactly 3 times is kept) and never
-- shown; with no best yet the reference is the 10th-best OTHER player's best (the best one's when fewer), and with nothing
-- above 0 to compare with (no other player's best, or one of 0) the claim is held too; the owner's list, release (best,
-- beaten), drop (a reason, once); reports (own, account, none, already) and 3 accounts hide a best everywhere (the reads, a
-- claim, the rungs, the creator's activity) until the owner shows it again (the reports closed) or removes it (the claim
-- marked removed, a reason); score_rank's rungs sit at or under the shown best; the 21st claim and the 21st report of a
-- rolling day read "limit"; no client reads the tables or reaches the owner's tools; the replay's functions are gone;
-- delete_my_data takes the caller's bests, claims and reports and the reports on its bests. The block ALWAYS ends with an
-- error on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL"
-- with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  x uuid := gen_random_uuid();
  v_result jsonb;
  v_word text; -- what an owner's tool answered: called in its own statement, as an if that also reads a table sees the table from before the call
  v_n integer;
  v_case record;
  v_id bigint;
  v_id2 bigint;
  v_id3 bigint;
  i integer;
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
  create function pg_temp.claim(p_admin text, p_user uuid, p_game text, p_score double precision, p_seconds double precision)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.claim_best(%L, %L::double precision, %L::double precision)', p_game, p_score, p_seconds)) $f$;
  create function pg_temp.report(p_admin text, p_user uuid, p_anonymous boolean, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select to_jsonb(public.report_best(%L))', p_game)) $f$;
  create function pg_temp.read(p_admin text, p_user uuid, p_games text[])
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select coalesce(jsonb_agg(to_jsonb(r) order by r.game), ''[]''::jsonb) from public.records_for(%L::text[]) r', p_games)) $f$;
  create function pg_temp.read_anon(p_admin text, p_games text[])
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce(jsonb_agg(to_jsonb(r) order by r.game), ''[]''::jsonb) from public.records_for(%L::text[]) r', p_games)) $f$;
  -- A play-start of a game by a player, received p_ago ago.
  create function pg_temp.started(p_user uuid, p_game text, p_ago interval)
  returns void language sql as $f$
    insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
    values ('sqlbest' || substr(md5(random()::text), 1, 12), p_user, 1, now() - p_ago, now() - p_ago, 'sqlbestwho', 'sqlbestsession', p_game, 'html5', 'play-start', '{}'::jsonb)
  $f$;
  -- A player's claims, oldest first: verdict[:reason], comma-separated.
  create function pg_temp.claims(p_user uuid) returns text language sql as $f$
    select coalesce(string_agg(c.verdict || coalesce(':' || c.reason, ''), ',' order by c.id), '') from private.record_claims c where c.user_id = p_user
  $f$;
  create function pg_temp.shown(p_game text) returns double precision language sql as $f$ select r.score from public.game_records r where r.game = p_game $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select u.id, 'authenticated', 'authenticated', u.anon
  from (values (a, false), (b, false), (c, false), (d, false), (e, false), (l, false), (t, false), (g, true), (x, false)) as u(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestBsA', 'account', 'adult', null, 'sqlbest_ana', 'visible'), (b, 'guestBsB', 'account', 'adult', null, 'sqlbest_ben', 'visible'),
    (c, 'guestBsC', 'account', 'adult', null, null, 'visible'), (d, 'guestBsD', 'account', 'adult', null, null, 'visible'),
    (e, 'guestBsE', 'account', 'adult', null, null, 'visible'), (l, 'guestBsL', 'account', 'adult', null, null, 'visible'),
    (t, 'guestBsT', 'account', 'teen', null, 'sqlbest_tia', 'visible'), (g, 'guestBsG', 'anon', null, null, null, 'visible'),
    (x, null, 'account', null, now(), null, 'visible');
  -- Build games (no definition: the old engine-only gate would have kept none of them): past the gate, one under it, Ana's
  -- own (her creator page), Tia's.
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, coalesce(v.handle, 'Swipe And Play'), v.handle, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.owner
  from (values
    ('sqlbest-open', 'Pond Hop', null::text, null::uuid), ('sqlbest-new', 'New Hop', null, null), ('sqlbest-first', 'First Hop', null, null),
    ('sqlbest-few', 'Few Hop', null, null), ('sqlbest-free', 'Free Hop', null, null), ('sqlbest-lone', 'Lone Hop', null, null),
    ('sqlbest-ladder', 'Ladder Hop', null, null), ('sqlbest-ana', 'Ana Hop', 'sqlbest_ana', a), ('sqlbest-tia', 'Tia Hop', 'sqlbest_tia', t)) as v(id, title, handle, owner);
  insert into public.event_hourly (game, hour, plays)
  select v.id, date_trunc('hour', now()), v.plays
  from (values ('sqlbest-open', 25), ('sqlbest-new', 19), ('sqlbest-first', 25), ('sqlbest-few', 25), ('sqlbest-free', 25), ('sqlbest-lone', 25),
    ('sqlbest-ladder', 25), ('sqlbest-ana', 30), ('sqlbest-tia', 40)) as v(id, plays);
  -- Other players' bests (folded from play-exit): Pond Hop's 10th best is 110, Ana Hop's best 100 (fewer than 10).
  insert into public.game_bests (game, user_id, best, at) select 'sqlbest-open', gen_random_uuid(), 100 + s * 10, now() from generate_series(1, 10) as s;
  insert into public.game_bests (game, user_id, best, at) select 'sqlbest-ana', gen_random_uuid(), s * 20, now() from generate_series(1, 5) as s;

  -- 1. The gate and the reads.
  if not private.record_gate('sqlbest-open') or private.record_gate('sqlbest-new') or private.record_gate('sqlbest-tia') or private.record_gate('sqlbest-none') then
    raise exception 'FAIL 1: the gate (a build game past 20 plays only, never a teen''s game)';
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlbest-open', 'sqlbest-new', 'sqlbest-tia', 'sqlbest-none']);
  if v_result is distinct from '[{"game":"sqlbest-open","score":null,"handle":null,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 1: a caller without a session read %', v_result;
  end if;
  passed := passed || 'the gate: any source, 20 plays, never a teen''s game; an open best reads a null score'::text;

  -- 2. Who may claim: no session calls nothing; a guest, an anonymous token, a deleted account read "account" (nothing
  --    recorded); a malformed claim is 22023.
  for v_case in select * from (values ('claim_best', 'select public.claim_best(''sqlbest-open'', 5, 10)'), ('report_best', 'select to_jsonb(public.report_best(''sqlbest-open''))')) as q(fn, stmt) loop
    v_result := pg_temp.anon(v_admin, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 2: % without a session gave %', v_case.fn, v_result;
    end if;
  end loop;
  perform pg_temp.started(g, 'sqlbest-open', interval '1 minute');
  perform pg_temp.started(x, 'sqlbest-open', interval '1 minute');
  for v_case in select * from (values ('a guest', g, true), ('an account''s profile with an anonymous token', b, true), ('a guest''s profile with a plain token', g, false), ('a deleted account', x, false)) as q(what, who, anon) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anon, 'select public.claim_best(''sqlbest-open'', 5, 10)');
    if v_result is distinct from '{"verdict":"refused","reason":"account"}'::jsonb then
      raise exception 'FAIL 2: % claimed: %', v_case.what, v_result;
    end if;
  end loop;
  if exists (select 1 from private.record_claims c where c.user_id in (g, b, x)) then
    raise exception 'FAIL 2: a refused account was recorded';
  end if;
  for v_case in select * from (values
      ('no game', 'select public.claim_best(null, 5, 10)'), ('a game id that is no id', 'select public.claim_best(''no such id!'', 5, 10)'),
      ('no score', 'select public.claim_best(''sqlbest-open'', null, 10)'), ('a score past 1e9', 'select public.claim_best(''sqlbest-open'', 2e9, 10)'),
      ('NaN', 'select public.claim_best(''sqlbest-open'', ''NaN''::double precision, 10)'), ('no seconds', 'select public.claim_best(''sqlbest-open'', 5, null)'),
      ('negative seconds', 'select public.claim_best(''sqlbest-open'', 5, -1)'), ('a day and a second', 'select public.claim_best(''sqlbest-open'', 5, 86401)')) as q(what, stmt) loop
    v_result := pg_temp.call(v_admin, b, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL 2: % gave %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'no session calls neither function (42501); a guest, an anonymous token and a deleted account read account, nothing recorded; 8 malformed claims are 22023'::text;

  -- 3. The checks in order, for Ben on Pond Hop; then the first best.
  for v_case in select * from (values ('sqlbest-new'), ('sqlbest-tia'), ('sqlbest-none')) as q(game) loop
    v_result := pg_temp.claim(v_admin, b, v_case.game, 50, 10);
    if v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb then
      raise exception 'FAIL 3: a claim on % gave %', v_case.game, v_result;
    end if;
  end loop;
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', 120, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"no-run"}'::jsonb then
    raise exception 'FAIL 3: a claim with no play-start gave %', v_result;
  end if;
  -- A play-start 31 minutes old, one of another game, another player's: no run for a 10-second claim (a 30-minute window).
  perform pg_temp.started(b, 'sqlbest-open', interval '31 minutes');
  perform pg_temp.started(b, 'sqlbest-ana', interval '1 minute');
  perform pg_temp.started(c, 'sqlbest-open', interval '1 minute');
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', 120, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"no-run"}'::jsonb then
    raise exception 'FAIL 3: an old play-start, another game''s or another player''s gave %', v_result;
  end if;
  -- A 25-minute run looks back 35 minutes: the same play-start is its run (the next check, not-better, is the word).
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', 0, 1500);
  if v_result is distinct from '{"verdict":"refused","reason":"not-better"}'::jsonb then
    raise exception 'FAIL 3: a 25-minute run with a 31-minute-old play-start gave %', v_result;
  end if;
  perform pg_temp.started(b, 'sqlbest-open', interval '29 minutes');
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', 120, 2.9);
  if v_result is distinct from '{"verdict":"refused","reason":"too-short"}'::jsonb then
    raise exception 'FAIL 3: 2.9 seconds gave %', v_result;
  end if;
  for v_case in select * from (values (0::double precision), (-5::double precision)) as q(score) loop
    v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', v_case.score, 10);
    if v_result is distinct from '{"verdict":"refused","reason":"not-better"}'::jsonb then
      raise exception 'FAIL 3: % on an open best gave %', v_case.score, v_result;
    end if;
  end loop;
  -- The first best: no best shown, the 10th-best other player's best is 110, so up to 330 is kept.
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-open', 120, 10);
  if v_result is distinct from '{"verdict":"best","best":{"game":"sqlbest-open","score":120,"handle":null,"house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 3: the first best gave %', v_result;
  end if;
  if pg_temp.claims(b) is distinct from 'refused:gate,refused:gate,refused:gate,refused:no-run,refused:no-run,refused:not-better,refused:too-short,refused:not-better,refused:not-better,record' then
    raise exception 'FAIL 3: Ben''s claims read %', pg_temp.claims(b);
  end if;
  if (select r.seconds::text || ':' || coalesce(r.run::text, 'no run') || ':' || (r.user_id = b)::text from public.game_records r where r.game = 'sqlbest-open') is distinct from '10:no run:true' then
    raise exception 'FAIL 3: the kept best is %', (select to_jsonb(r) from public.game_records r where r.game = 'sqlbest-open');
  end if;
  v_result := pg_temp.read(v_admin, a, array['sqlbest-open']);
  if v_result is distinct from '[{"game":"sqlbest-open","score":120,"handle":null,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 3: Ana read %', v_result;
  end if;
  if pg_temp.read(v_admin, b, array['sqlbest-open']) -> 0 ->> 'mine' is distinct from 'true' then
    raise exception 'FAIL 3: Ben does not read his own best';
  end if;
  -- 3b. The run's window for long runs (Di): never more than 3 hours back; the run's seconds plus 10 minutes otherwise.
  perform pg_temp.started(d, 'sqlbest-open', interval '185 minutes');
  v_result := pg_temp.claim(v_admin, d, 'sqlbest-open', 0, 86400);
  if v_result is distinct from '{"verdict":"refused","reason":"no-run"}'::jsonb then
    raise exception 'FAIL 3b: a play-start past 3 hours gave %', v_result;
  end if;
  perform pg_temp.started(d, 'sqlbest-open', interval '175 minutes');
  for v_case in select * from (values (10::double precision, 'no-run'), (9000::double precision, 'no-run'), (86400::double precision, 'not-better')) as q(seconds, word) loop
    v_result := pg_temp.claim(v_admin, d, 'sqlbest-open', 0, v_case.seconds);
    if v_result ->> 'reason' is distinct from v_case.word then
      raise exception 'FAIL 3b: a 175-minute-old play-start with % seconds gave % (expected %)', v_case.seconds, v_result, v_case.word;
    end if;
  end loop;
  passed := passed || 'the checks in order, each refusal recorded with its word: gate (under 20 plays, a teen''s game, no game), no-run (none, 31 minutes old for a short run, another game''s, another player''s), too-short (2.9 s), not-better (0 and below on an open best); the window is max(30 minutes, the seconds + 10 minutes), at most 3 hours (185 minutes: no run; 175 minutes: no run for 10 s or 150 min, a run for a day''s claim); the first best kept with its seconds and no run, mine for the holder, no name without a creator page'::text;

  -- 4. A shown best: equal is not better; over 3 times it is held and never shown; exactly 3 times is kept; Ana's page names her.
  perform pg_temp.started(a, 'sqlbest-open', interval '2 minutes');
  v_result := pg_temp.claim(v_admin, a, 'sqlbest-open', 120, 30);
  if v_result is distinct from '{"verdict":"refused","reason":"not-better"}'::jsonb then
    raise exception 'FAIL 4: an equal score gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, a, 'sqlbest-open', 361, 30);
  if v_result is distinct from '{"verdict":"held"}'::jsonb or pg_temp.shown('sqlbest-open') <> 120 or pg_temp.read(v_admin, c, array['sqlbest-open']) -> 0 ->> 'score' <> '120' then
    raise exception 'FAIL 4: a jump over 3 times gave % (shown %)', v_result, pg_temp.shown('sqlbest-open');
  end if;
  v_id := (select c2.id from private.record_claims c2 where c2.user_id = a and c2.verdict = 'held');
  v_result := pg_temp.claim(v_admin, a, 'sqlbest-open', 360, 30);
  if v_result is distinct from '{"verdict":"best","best":{"game":"sqlbest-open","score":360,"handle":"sqlbest_ana","house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 4: exactly 3 times gave %', v_result;
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlbest-open']);
  if v_result is distinct from '[{"game":"sqlbest-open","score":360,"handle":"sqlbest_ana","house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 4: a caller without a session read %', v_result;
  end if;
  passed := passed || 'on a shown best: equal is not better; over 3 times is held and never read; exactly 3 times is kept; a holder with a creator page is named by handle'::text;

  -- 5. No best yet: the reference is the 10th-best OTHER player's best (the best one's when fewer); with nothing above 0 to
  --    compare with (one other best of 0, or none at all; the claimer's own never counts) the claim is held.
  insert into public.game_bests (game, user_id, best, at) select 'sqlbest-first', gen_random_uuid(), s * 10, now() from generate_series(1, 12) as s;
  insert into public.game_bests (game, user_id, best, at) values ('sqlbest-first', e, 99999, now());
  insert into public.game_bests (game, user_id, best, at) values ('sqlbest-few', gen_random_uuid(), 50, now()), ('sqlbest-few', gen_random_uuid(), 7, now());
  insert into public.game_bests (game, user_id, best, at) values ('sqlbest-free', gen_random_uuid(), 0, now()), ('sqlbest-free', e, 50, now());
  for v_case in select * from (values ('sqlbest-first'), ('sqlbest-few'), ('sqlbest-free'), ('sqlbest-lone')) as q(game) loop
    perform pg_temp.started(e, v_case.game, interval '5 minutes');
  end loop;
  for v_case in select * from (values
      ('sqlbest-first', 91::double precision, 'held'), ('sqlbest-first', 90::double precision, 'best'),
      ('sqlbest-few', 151::double precision, 'held'), ('sqlbest-few', 150::double precision, 'best'),
      ('sqlbest-free', 1000000::double precision, 'held'), ('sqlbest-lone', 5::double precision, 'held')) as q(game, score, verdict) loop
    v_result := pg_temp.claim(v_admin, e, v_case.game, v_case.score, 20);
    if v_result ->> 'verdict' is distinct from v_case.verdict then
      raise exception 'FAIL 5: Eve''s % on % gave % (expected %)', v_case.score, v_case.game, v_result, v_case.verdict;
    end if;
  end loop;
  if pg_temp.shown('sqlbest-first') <> 90 or pg_temp.shown('sqlbest-few') <> 150 or pg_temp.shown('sqlbest-free') is not null or pg_temp.shown('sqlbest-lone') is not null then
    raise exception 'FAIL 5: the bests read %, %, %, %', pg_temp.shown('sqlbest-first'), pg_temp.shown('sqlbest-few'), pg_temp.shown('sqlbest-free'), pg_temp.shown('sqlbest-lone');
  end if;
  if pg_temp.read_anon(v_admin, array['sqlbest-free', 'sqlbest-lone']) is distinct from
    '[{"game":"sqlbest-free","score":null,"handle":null,"house":false,"mine":false},{"game":"sqlbest-lone","score":null,"handle":null,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 5: a held first best is read: %', pg_temp.read_anon(v_admin, array['sqlbest-free', 'sqlbest-lone']);
  end if;
  passed := passed || 'with no best yet the reference is the 10th-best other player''s best (30: 91 held, 90 kept; her own 99999 never counts), the best one''s when fewer (50: 151 held, 150 kept); nothing above 0 to compare with (one other best of 0 beside her own 50, or none) holds any score'::text;

  -- 6. The owner: the list, a release that beats the best, one that no longer does, one on a game with no best, a drop.
  if (select count(*) from private.best_review() r where r.kind = 'held' and r.player in (a, e)) <> 5 then
    raise exception 'FAIL 6: the list: %', (select jsonb_agg(to_jsonb(r)) from private.best_review() r);
  end if;
  v_result := (select to_jsonb(r) from private.best_review() r where r.claim = v_id);
  if v_result ->> 'game' <> 'sqlbest-open' or (v_result ->> 'score')::numeric <> 361 or (v_result ->> 'shown')::numeric <> 360 or v_result ->> 'handle' <> 'sqlbest_ana' or (v_result ->> 'seconds')::numeric <> 30 then
    raise exception 'FAIL 6: Ana''s held claim reads %', v_result;
  end if;
  perform pg_temp.started(b, 'sqlbest-few', interval '1 minute');
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-few', 200, 15);
  if v_result ->> 'verdict' is distinct from 'best' then
    raise exception 'FAIL 6: Ben''s 200 gave %', v_result;
  end if;
  v_id2 := (select c2.id from private.record_claims c2 where c2.user_id = e and c2.game = 'sqlbest-few' and c2.verdict = 'held');
  v_word := private.release_best(v_id2);
  if v_word <> 'beaten' or pg_temp.shown('sqlbest-few') <> 200 or (select c2.verdict from private.record_claims c2 where c2.id = v_id2) <> 'beaten' then
    raise exception 'FAIL 6: a held 151 under a shown 200 was not beaten';
  end if;
  v_word := private.release_best(v_id);
  if v_word <> 'best' or pg_temp.shown('sqlbest-open') <> 361 or (select r.claim from public.game_records r where r.game = 'sqlbest-open') <> v_id then
    raise exception 'FAIL 6: Ana''s held 361 was not released over 360';
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlbest-open']);
  if v_result -> 0 ->> 'score' <> '361' or v_result -> 0 ->> 'handle' <> 'sqlbest_ana' then
    raise exception 'FAIL 6: the released best reads %', v_result;
  end if;
  v_id3 := (select c2.id from private.record_claims c2 where c2.user_id = e and c2.game = 'sqlbest-free' and c2.verdict = 'held');
  v_word := private.release_best(v_id3);
  if v_word <> 'best' or pg_temp.shown('sqlbest-free') <> 1000000 or (select r.user_id from public.game_records r where r.game = 'sqlbest-free') <> e then
    raise exception 'FAIL 6: Eve''s held first best on Free Hop was not released';
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-few', 601, 15);
  if v_result is distinct from '{"verdict":"held"}'::jsonb then
    raise exception 'FAIL 6: Ben''s 601 over 200 gave %', v_result;
  end if;
  v_id2 := (select c2.id from private.record_claims c2 where c2.user_id = b and c2.verdict = 'held');
  begin
    perform private.drop_held(v_id2, ' ');
    raise exception 'FAIL 6: drop_held without a reason';
  exception when sqlstate '22023' then null;
  end;
  v_word := private.drop_held(v_id2, 'too good to be true');
  if v_word <> 'dropped' or (select c2.verdict || ':' || c2.note from private.record_claims c2 where c2.id = v_id2) <> 'dropped:too good to be true' then
    raise exception 'FAIL 6: the drop';
  end if;
  begin
    perform private.release_best(v_id2);
    raise exception 'FAIL 6: a dropped claim was released';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform private.drop_held(v_id2, 'again');
    raise exception 'FAIL 6: a claim was dropped twice';
  exception when sqlstate 'P0002' then null;
  end;
  begin
    perform private.release_best(-1);
    raise exception 'FAIL 6: no claim was released';
  exception when sqlstate 'P0002' then null;
  end;
  if exists (select 1 from private.best_review() r where r.kind = 'held' and r.claim in (v_id, v_id2, v_id3)) then
    raise exception 'FAIL 6: a released or dropped claim is still listed';
  end if;
  passed := passed || 'best_review lists the held claims (the score, the seconds, the shown best, the handle); release_best shows one that still beats the best, shows a held first best on a game with none, and reads beaten under a higher one; drop_held wants a reason and drops once; a dropped claim is not released'::text;

  -- 7. Reports: own, account, none, already; 3 accounts hide it everywhere until the owner looks; release, then removal.
  for v_case in select * from (values (a, false, 'sqlbest-open', 'own'), (g, true, 'sqlbest-open', 'account'), (c, false, 'sqlbest-new', 'none'), (c, false, 'sqlbest-none', 'none'),
      (b, false, 'sqlbest-open', 'reported'), (b, false, 'sqlbest-open', 'already'), (c, false, 'sqlbest-open', 'reported')) as q(who, anon, game, word) loop
    v_result := pg_temp.report(v_admin, v_case.who, v_case.anon, v_case.game);
    if v_result is distinct from to_jsonb(v_case.word) then
      raise exception 'FAIL 7: a report on % gave % (expected %)', v_case.game, v_result, v_case.word;
    end if;
  end loop;
  if (select r.hidden_at from public.game_records r where r.game = 'sqlbest-open') is not null then
    raise exception 'FAIL 7: two reports hid the best';
  end if;
  v_result := pg_temp.report(v_admin, d, false, 'sqlbest-open');
  if v_result is distinct from '"hidden"'::jsonb or (select r.hidden_at from public.game_records r where r.game = 'sqlbest-open') is null then
    raise exception 'FAIL 7: the third report gave %', v_result;
  end if;
  if pg_temp.read_anon(v_admin, array['sqlbest-open']) is distinct from '[]'::jsonb then
    raise exception 'FAIL 7: a hidden best is read: %', pg_temp.read_anon(v_admin, array['sqlbest-open']);
  end if;
  v_result := pg_temp.claim(v_admin, c, 'sqlbest-open', 400, 20);
  if v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb then
    raise exception 'FAIL 7: a claim on a hidden best gave %', v_result;
  end if;
  if pg_temp.report(v_admin, e, false, 'sqlbest-open') is distinct from '"hidden"'::jsonb then
    raise exception 'FAIL 7: a report on a hidden best';
  end if;
  v_result := (select to_jsonb(r) from private.best_review() r where r.kind = 'reported' and r.game = 'sqlbest-open');
  if (v_result ->> 'reports')::integer <> 3 or not (v_result ->> 'hidden')::boolean or (v_result ->> 'claim')::bigint <> v_id then
    raise exception 'FAIL 7: the owner''s list reads %', v_result;
  end if;
  v_word := private.release_best(v_id);
  if v_word <> 'shown' or pg_temp.read_anon(v_admin, array['sqlbest-open']) -> 0 ->> 'score' <> '361'
    or exists (select 1 from private.best_reports r where r.claim = v_id and r.closed_at is null) then
    raise exception 'FAIL 7: the owner''s release did not show it again';
  end if;
  if pg_temp.report(v_admin, b, false, 'sqlbest-open') is distinct from '"already"'::jsonb or pg_temp.report(v_admin, e, false, 'sqlbest-open') is distinct from '"reported"'::jsonb then
    raise exception 'FAIL 7: the reports after the owner looked';
  end if;
  v_result := (select to_jsonb(r) from private.best_review() r where r.kind = 'reported' and r.game = 'sqlbest-open');
  if (v_result ->> 'reports')::integer <> 1 or (v_result ->> 'hidden')::boolean then
    raise exception 'FAIL 7: the owner''s list after the release reads %', v_result;
  end if;
  begin
    perform private.remove_record('sqlbest-open', ' ');
    raise exception 'FAIL 7: remove_record without a reason';
  exception when sqlstate '22023' then null;
  end;
  v_n := private.remove_record('sqlbest-open', 'a test');
  if v_n <> 1 or (select c2.verdict || ':' || c2.note from private.record_claims c2 where c2.id = v_id) <> 'removed:a test'
    or exists (select 1 from private.best_reports r where r.game = 'sqlbest-open' and r.closed_at is null) then
    raise exception 'FAIL 7: the removal';
  end if;
  if pg_temp.read_anon(v_admin, array['sqlbest-open']) is distinct from '[{"game":"sqlbest-open","score":null,"handle":null,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 7: the removed best reads %', pg_temp.read_anon(v_admin, array['sqlbest-open']);
  end if;
  passed := passed || 'report_best: own, account (a guest), none (no best shown), reported once per account (already); the third account hides it (no read, a claim reads gate, a report reads hidden, the owner''s list shows 3); release_best shows it again and closes the reports (the same accounts stay spent); remove_record wants a reason, marks the claim removed, closes the reports and opens the best'::text;

  -- 8. score_rank's rungs at or under the shown best, none while it is hidden; the creator's activity never names a hidden best.
  insert into public.game_bests (game, user_id, best, at) select 'sqlbest-ladder', gen_random_uuid(), s * 10, now() from generate_series(1, 25) as s;
  insert into public.game_bests (game, user_id, best, at) values ('sqlbest-ladder', gen_random_uuid(), 99999, now());
  perform pg_temp.started(b, 'sqlbest-ladder', interval '1 minute');
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-ladder', 300, 40);
  if v_result ->> 'verdict' is distinct from 'best' then
    raise exception 'FAIL 8: Ben''s 300 on the ladder gave % (the reference is the 10th other best, 170)', v_result;
  end if;
  v_result := pg_temp.call(v_admin, c, false, 'select public.score_rank(''sqlbest-ladder'', 50)');
  if v_result is distinct from '{"players":26,"beaten":21,"record":300,"top3":230,"top10":160}'::jsonb then
    raise exception 'FAIL 8: score_rank gave %', v_result;
  end if;
  -- Ana Hop's other bests are 20 to 100 (fewer than 10: the best one's, 100, is the reference).
  v_result := pg_temp.claim(v_admin, b, 'sqlbest-ana', 50, 12);
  if v_result ->> 'verdict' is distinct from 'best' or not (pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(50)') @> '[{"kind":"record","game":"sqlbest-ana","score":50}]'::jsonb) then
    raise exception 'FAIL 8: Ben''s best on Ana''s game: % (her activity %)', v_result, pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(50)');
  end if;
  for v_case in select * from (values (c), (d), (e)) as q(who) loop
    perform pg_temp.report(v_admin, v_case.who, false, 'sqlbest-ladder');
    perform pg_temp.report(v_admin, v_case.who, false, 'sqlbest-ana');
  end loop;
  v_result := pg_temp.call(v_admin, c, false, 'select public.score_rank(''sqlbest-ladder'', 50)');
  if v_result is distinct from '{"players":26,"beaten":21}'::jsonb then
    raise exception 'FAIL 8: score_rank on a hidden best gave %', v_result;
  end if;
  if pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(50)') @> '[{"kind":"record","game":"sqlbest-ana"}]'::jsonb then
    raise exception 'FAIL 8: the creator''s activity names a hidden best';
  end if;
  passed := passed || 'score_rank''s rungs: the 3rd and 10th best at or under the shown best (a personal 99999 is no rung), none while reports hide it; the creator''s activity names a best on her game, never a hidden one'::text;

  -- 9. The daily limits (Lou): 20 claims a rolling day (refused ones count), the 21st reads limit and is not recorded; 20
  --    reports a rolling day, the 21st reads limit and is not recorded.
  for i in 1 .. 20 loop
    v_result := pg_temp.claim(v_admin, l, 'sqlbest-new', 10 + i, 10);
    if v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb then
      raise exception 'FAIL 9: Lou''s claim % gave %', i, v_result;
    end if;
  end loop;
  perform pg_temp.started(l, 'sqlbest-free', interval '1 minute');
  v_result := pg_temp.claim(v_admin, l, 'sqlbest-free', 2000000, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"limit"}'::jsonb or (select count(*) from private.record_claims c2 where c2.user_id = l) <> 20 or pg_temp.shown('sqlbest-free') <> 1000000 then
    raise exception 'FAIL 9: the 21st claim of a day gave %', v_result;
  end if;
  update private.record_claims c2 set at = now() - interval '25 hours' where c2.id = (select min(c3.id) from private.record_claims c3 where c3.user_id = l);
  v_result := pg_temp.claim(v_admin, l, 'sqlbest-free', 2000000, 10);
  if v_result ->> 'verdict' is distinct from 'best' or pg_temp.shown('sqlbest-free') <> 2000000 then
    raise exception 'FAIL 9: a claim after one left the day gave %', v_result;
  end if;
  -- 20 reports of the day already (stand-ins on other bests), then one on Eve's shown best.
  insert into private.best_reports (game, claim, reporter) select 'sqlbest-new', -s, l from generate_series(1, 20) as s;
  v_result := pg_temp.report(v_admin, l, false, 'sqlbest-first');
  if v_result is distinct from '"limit"'::jsonb or (select count(*) from private.best_reports r where r.reporter = l) <> 20 then
    raise exception 'FAIL 9: the 21st report of a day gave %', v_result;
  end if;
  update private.best_reports r set at = now() - interval '25 hours' where r.id = (select min(r2.id) from private.best_reports r2 where r2.reporter = l);
  if pg_temp.report(v_admin, l, false, 'sqlbest-first') is distinct from '"reported"'::jsonb then
    raise exception 'FAIL 9: a report after one left the day';
  end if;
  passed := passed || 'the 21st claim of a rolling day reads limit and is not recorded (refused claims count); one left 25 hours ago frees a place; the same for the 21st report'::text;

  -- 10. No client reads the tables or reaches the owner's tools; the replay's functions are gone.
  for v_case in select * from (values
      ('a read of game_records', 'select to_jsonb(count(*)) from public.game_records'),
      ('a read of record_claims', 'select to_jsonb(count(*)) from private.record_claims'),
      ('a read of best_reports', 'select to_jsonb(count(*)) from private.best_reports'),
      ('an insert of a best', format('insert into public.game_records (game, user_id, score, seconds, claim) values (''sqlbest-free'', %L, 1e9, 10, 1) returning to_jsonb(1)', a)),
      ('best_review', 'select to_jsonb(count(*)) from private.best_review()'),
      ('release_best', 'select to_jsonb(private.release_best(1))'),
      ('drop_held', 'select to_jsonb(private.drop_held(1, ''x''))'),
      ('remove_record', 'select to_jsonb(private.remove_record(''sqlbest-free'', ''x''))'),
      ('best_setting', 'select to_jsonb(private.best_setting(''jump_factor''))')) as q(what, stmt) loop
    v_result := pg_temp.call(v_admin, a, false, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 10: % by a client: %', v_case.what, v_result;
    end if;
  end loop;
  if to_regprocedure('public.open_record_claim(text, text, double precision)') is not null
    or to_regprocedure('public.close_record_claim(text, bigint, text, text, jsonb, double precision)') is not null then
    raise exception 'FAIL 10: the replay''s functions are still there';
  end if;
  passed := passed || 'no client reads game_records, record_claims or best_reports, writes a best, or calls best_review, release_best, drop_held, remove_record or best_setting (42501); open_record_claim and close_record_claim are gone'::text;

  -- 11. Delete my data takes Eve's best (the game's best is open again), her claims, her reports and the reports on her best.
  if pg_temp.report(v_admin, c, false, 'sqlbest-first') is distinct from '"reported"'::jsonb then
    raise exception 'FAIL 11: Cy''s report on Eve''s best';
  end if;
  v_result := pg_temp.call(v_admin, e, false, 'select public.delete_my_data()');
  if (v_result ->> 'records')::integer <> 1 or exists (select 1 from public.game_records r where r.user_id = e) or exists (select 1 from private.record_claims c2 where c2.user_id = e)
    or exists (select 1 from private.best_reports r where r.reporter = e) or exists (select 1 from private.best_reports r where r.game = 'sqlbest-first') then
    raise exception 'FAIL 11: delete_my_data gave %', v_result;
  end if;
  if pg_temp.read_anon(v_admin, array['sqlbest-first']) -> 0 ->> 'score' is not null then
    raise exception 'FAIL 11: Eve''s best still reads %', pg_temp.read_anon(v_admin, array['sqlbest-first']);
  end if;
  passed := passed || 'delete_my_data takes the caller''s best (open again), claims (the held one too), reports and the reports on its best'::text;

  raise exception 'PASS: all % best-score checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
