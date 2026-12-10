-- The owner's feedback of 2026-12-09, part 1 (20261210010000_records_counts.sql: the gate from the first play, any account's
-- handle with its avatar and page, records_for's new answer, the first claim shown, game_counts with shares from the first
-- event, comment_counts from the first event). Run in the SQL editor after the migrations, that one last (it needs
-- 20261208040000_best_scores.sql and everything before it). Written with the migration, NOT RUN yet: paste the migration and
-- this file as ONE query first (the closing error rolls both back, a dry run), then, once the owner says go, the migration
-- alone and this file after it.
-- Since 20261210030000_weekly_crowns.sql (claim_best's answer carries the week, records_for a week column, 60 claims a day)
-- this file is records_counts' own dry run only, run before that migration: supabase/tests/weekly_crowns.sql checks the
-- claim's rules in force.
--
-- One DO block, as the editor's admin: it makes adult accounts (Ana, a creator with a handle, an avatar and a published
-- game; Ben, a handle and an avatar, no game; Cy and Eve, no handle; Di, a handle held by creator reports; Lou, for the
-- daily limit), a teen creator (Tia), a creator of unknown band (Una), a teen viewer (Max), a guest (an anonymous session,
-- Gus) and a deleted account (Dex), house games with no plays at all, Ana's, Tia's, Una's, a held one, one in review, and
-- other players' bests, then calls the functions AS those players (the "authenticated" role with their JWT claims, as
-- PostgREST does) and as a caller without a session ("anon"), checking: the gate keeps a board from the first play (never a
-- teen's, an unknown band's, a held or an unpublished game); records_for's answer is game, score, handle, avatar, page,
-- house, mine; only an account claims (a guest, an anonymous token, a deleted account read "account"); no-run, too-short and
-- not-better hold as before; the FIRST claim with nothing above 0 to compare is shown (no other best, or only a 0) and named
-- by any account's handle with its avatar (page false without a published game, true with one; "a player" without a handle
-- or while creator reports hold it); over 3 times the shown best is held and exactly 3 times kept; with no best yet the
-- 10th-best other player's best (the best one's when fewer) still holds a jump, and a 10th best of 0 still holds; the 21st
-- claim of a day reads "limit"; 3 reports hide a best (no read, a claim reads gate); the creator's activity names a holder
-- without a creator page; game_counts answers everyone from the first event with shares (shares plus challenges sent),
-- never a teen's or an unknown band's game; comment_counts answers adults only, from the first event; counts_min is still
-- 20 and score_rank still waits for it; no client reaches record_holder or record_gate. The block ALWAYS ends with an error
-- on purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with
-- the first one that did not.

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
  u uuid := gen_random_uuid();
  m uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  x uuid := gen_random_uuid();
  v_result jsonb;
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
  create function pg_temp.claim(p_admin text, p_user uuid, p_game text, p_score double precision, p_seconds double precision)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select public.claim_best(%L, %L::double precision, %L::double precision)', p_game, p_score, p_seconds)) $f$;
  create function pg_temp.report(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select to_jsonb(public.report_best(%L))', p_game)) $f$;
  create function pg_temp.read(p_admin text, p_user uuid, p_games text[])
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, format('select coalesce(jsonb_agg(to_jsonb(r) order by r.game), ''[]''::jsonb) from public.records_for(%L::text[]) r', p_games)) $f$;
  create function pg_temp.read_anon(p_admin text, p_games text[])
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select coalesce(jsonb_agg(to_jsonb(r) order by r.game), ''[]''::jsonb) from public.records_for(%L::text[]) r', p_games)) $f$;
  -- A play-start of a game by a player, received p_ago ago.
  create function pg_temp.started(p_user uuid, p_game text, p_ago interval)
  returns void language sql as $f$
    insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
    values ('sqlrc' || substr(md5(random()::text), 1, 12), p_user, 1, now() - p_ago, now() - p_ago, 'sqlrcwho', 'sqlrcsession', p_game, 'html5', 'play-start', '{}'::jsonb)
  $f$;
  create function pg_temp.shown(p_game text) returns double precision language sql as $f$ select r.score from public.game_records r where r.game = p_game $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (d, false), (e, false), (l, false), (t, false), (u, false), (m, false), (g, true), (x, false)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status)
  values (a, 'guestRcA', 'account', 'adult', null, 'sqlrc_ana', 'star-pink', 'visible'),
    (b, 'guestRcB', 'account', 'adult', null, 'sqlrc_ben', 'wave-pink', 'visible'),
    (c, 'guestRcC', 'account', 'adult', null, null, null, 'visible'),
    (d, 'guestRcD', 'account', 'adult', null, 'sqlrc_di', 'leaf-lime', 'review'),
    (e, 'guestRcE', 'account', 'adult', null, null, null, 'visible'),
    (l, 'guestRcL', 'account', 'adult', null, null, null, 'visible'),
    (t, 'guestRcT', 'account', 'teen', null, 'sqlrc_tia', 'moon-paper', 'visible'),
    (u, 'guestRcU', 'account', null, null, 'sqlrc_una', 'note-ink', 'visible'),
    (m, 'guestRcM', 'account', 'teen', null, null, null, 'visible'),
    (g, 'guestRcG', 'anon', null, null, null, null, 'visible'),
    (x, null, 'account', null, now(), null, null, 'visible');
  -- Build games: the house's (no event at all yet), Ana's (her creator page), Tia's, Una's, one held, one in review.
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, coalesce(v.handle, 'Swipe And Play'), v.handle, 'runner', '{}', 'short', '/u/' || v.id || '/', v.status, v.owner
  from (values
    ('sqlrc-new', 'New Hop', null::text, null::uuid, 'published'), ('sqlrc-zero', 'Zero Hop', null, null, 'published'),
    ('sqlrc-ref', 'Ref Hop', null, null, 'published'), ('sqlrc-few', 'Few Hop', null, null, 'published'),
    ('sqlrc-low', 'Low Hop', null, null, 'published'), ('sqlrc-di', 'Di Hop', null, null, 'published'),
    ('sqlrc-open', 'Open Hop', null, null, 'published'), ('sqlrc-ana', 'Ana Hop', 'sqlrc_ana', a, 'published'),
    ('sqlrc-tia', 'Tia Hop', 'sqlrc_tia', t, 'published'), ('sqlrc-una', 'Una Hop', 'sqlrc_una', u, 'published'),
    ('sqlrc-held', 'Held Hop', null, null, 'published'), ('sqlrc-draft', 'Draft Hop', null, null, 'review')) as v(id, title, handle, owner, status);
  update public.games set creator_hidden = true where id = 'sqlrc-held';
  -- Other players' bests: Ref Hop's 10th best is 30 (twelve of 10 to 120), Few Hop's best 50 (fewer than 10), Zero Hop's
  -- only other best is 0 (beside Eve's own 50), Low Hop's 10th best is 0 though one is 50.
  insert into public.game_bests (game, user_id, best, at) select 'sqlrc-ref', gen_random_uuid(), s * 10, now() from generate_series(1, 12) as s;
  insert into public.game_bests (game, user_id, best, at) values ('sqlrc-few', gen_random_uuid(), 50, now()), ('sqlrc-few', gen_random_uuid(), 7, now());
  insert into public.game_bests (game, user_id, best, at) values ('sqlrc-zero', gen_random_uuid(), 0, now()), ('sqlrc-zero', e, 50, now());
  insert into public.game_bests (game, user_id, best, at) select 'sqlrc-low', gen_random_uuid(), 0, now() from generate_series(1, 10);
  insert into public.game_bests (game, user_id, best, at) values ('sqlrc-low', gen_random_uuid(), 50, now());

  -- 1. The gate from the first play: no plays floor; never a teen's, an unknown band's, a held or an unpublished game.
  if not private.record_gate('sqlrc-new') or not private.record_gate('sqlrc-ana') or private.record_gate('sqlrc-tia') or private.record_gate('sqlrc-una')
    or private.record_gate('sqlrc-held') or private.record_gate('sqlrc-draft') or private.record_gate('sqlrc-none') then
    raise exception 'FAIL 1: the gate';
  end if;
  if exists (select 1 from public.event_hourly h where h.game = 'sqlrc-new') then
    raise exception 'FAIL 1: New Hop has plays';
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlrc-new', 'sqlrc-tia', 'sqlrc-una', 'sqlrc-held', 'sqlrc-draft', 'sqlrc-none']);
  if v_result is distinct from '[{"game":"sqlrc-new","score":null,"handle":null,"avatar":null,"page":false,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 1: a caller without a session read %', v_result;
  end if;
  passed := passed || 'the gate keeps a board from the first play, never a teen''s, an unknown band''s, a held or an unpublished game; records_for answers game, score, handle, avatar, page, house, mine'::text;

  -- 2. Who may claim, and the checks that stay: no session (42501), a guest, an anonymous token, a deleted account (account);
  --    no-run, too-short, not-better.
  v_result := pg_temp.anon(v_admin, 'select public.claim_best(''sqlrc-new'', 5, 10)');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 2: claim_best without a session gave %', v_result;
  end if;
  perform pg_temp.started(g, 'sqlrc-new', interval '1 minute');
  perform pg_temp.started(x, 'sqlrc-new', interval '1 minute');
  for v_case in select * from (values ('a guest', g, true), ('an account''s profile with an anonymous token', b, true), ('a deleted account', x, false)) as q(what, who, anon) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anon, 'select public.claim_best(''sqlrc-new'', 5, 10)');
    if v_result is distinct from '{"verdict":"refused","reason":"account"}'::jsonb then
      raise exception 'FAIL 2: % claimed: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-new', 5, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"no-run"}'::jsonb then
    raise exception 'FAIL 2: a claim with no play-start gave %', v_result;
  end if;
  perform pg_temp.started(b, 'sqlrc-new', interval '1 minute');
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-new', 5, 2.9);
  if v_result is distinct from '{"verdict":"refused","reason":"too-short"}'::jsonb then
    raise exception 'FAIL 2: 2.9 seconds gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-new', 0, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"not-better"}'::jsonb then
    raise exception 'FAIL 2: 0 on an open best gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-tia', 5, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb then
    raise exception 'FAIL 2: a claim on a teen''s game gave %', v_result;
  end if;
  passed := passed || 'no session claims nothing (42501); a guest, an anonymous token and a deleted account read account; no-run, too-short (2.9 s), not-better (0) and gate (a teen''s game) hold as before'::text;

  -- 3. The FIRST claim with nothing above 0 to compare is shown, named by any account's handle with its avatar.
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-new', 5, 10);
  if v_result is distinct from '{"verdict":"best","best":{"game":"sqlrc-new","score":5,"handle":"sqlrc_ben","avatar":"wave-pink","page":false,"house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 3: the first claim on a game with no other best gave %', v_result;
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlrc-new']);
  if v_result is distinct from '[{"game":"sqlrc-new","score":5,"handle":"sqlrc_ben","avatar":"wave-pink","page":false,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 3: a caller without a session read %', v_result;
  end if;
  if pg_temp.read(v_admin, b, array['sqlrc-new']) -> 0 ->> 'mine' is distinct from 'true' then
    raise exception 'FAIL 3: Ben does not read his own best';
  end if;
  -- Zero Hop: the only other best is 0 (Eve's own 50 never counts): any first score is shown; no handle reads "a player".
  perform pg_temp.started(e, 'sqlrc-zero', interval '5 minutes');
  v_result := pg_temp.claim(v_admin, e, 'sqlrc-zero', 1000000, 20);
  if v_result is distinct from '{"verdict":"best","best":{"game":"sqlrc-zero","score":1000000,"handle":null,"avatar":null,"page":false,"house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 3: the first claim beside a best of 0 gave %', v_result;
  end if;
  -- Di's handle is held by creator reports: her best is shown, her name is not.
  perform pg_temp.started(d, 'sqlrc-di', interval '2 minutes');
  v_result := pg_temp.claim(v_admin, d, 'sqlrc-di', 7, 20);
  if v_result -> 'best' ->> 'handle' is not null or pg_temp.read_anon(v_admin, array['sqlrc-di']) is distinct from
    '[{"game":"sqlrc-di","score":7,"handle":null,"avatar":null,"page":false,"house":false,"mine":false}]'::jsonb then
    raise exception 'FAIL 3: a held creator''s best reads % / %', v_result, pg_temp.read_anon(v_admin, array['sqlrc-di']);
  end if;
  passed := passed || 'the first claim with nothing above 0 to compare (no other best, or only a 0 beside the claimer''s own) is shown at once; the holder is any account''s handle with its avatar (page false without a game), a player without a handle or while creator reports hold it'::text;

  -- 4. The jump holds that stay: over 3 times the shown best is held, exactly 3 times is kept (Ana: her page); with no best
  --    yet the 10th-best other player's best (30 on Ref Hop), the best one's when fewer (50 on Few Hop); a 10th best of 0
  --    beside a 50 still holds (Low Hop).
  perform pg_temp.started(a, 'sqlrc-new', interval '2 minutes');
  v_result := pg_temp.claim(v_admin, a, 'sqlrc-new', 16, 30);
  if v_result is distinct from '{"verdict":"held"}'::jsonb or pg_temp.shown('sqlrc-new') <> 5 then
    raise exception 'FAIL 4: over 3 times the shown best gave % (shown %)', v_result, pg_temp.shown('sqlrc-new');
  end if;
  v_result := pg_temp.claim(v_admin, a, 'sqlrc-new', 15, 30);
  if v_result is distinct from '{"verdict":"best","best":{"game":"sqlrc-new","score":15,"handle":"sqlrc_ana","avatar":"star-pink","page":true,"house":false,"mine":true}}'::jsonb then
    raise exception 'FAIL 4: exactly 3 times gave %', v_result;
  end if;
  for v_case in select * from (values ('sqlrc-ref', 91::double precision, 'held'), ('sqlrc-ref', 90::double precision, 'best'),
      ('sqlrc-few', 151::double precision, 'held'), ('sqlrc-few', 150::double precision, 'best'), ('sqlrc-low', 5::double precision, 'held')) as q(game, score, verdict) loop
    perform pg_temp.started(c, v_case.game, interval '3 minutes');
    v_result := pg_temp.claim(v_admin, c, v_case.game, v_case.score, 20);
    if v_result ->> 'verdict' is distinct from v_case.verdict then
      raise exception 'FAIL 4: Cy''s % on % gave % (expected %)', v_case.score, v_case.game, v_result, v_case.verdict;
    end if;
  end loop;
  if pg_temp.shown('sqlrc-ref') <> 90 or pg_temp.shown('sqlrc-few') <> 150 or pg_temp.shown('sqlrc-low') is not null then
    raise exception 'FAIL 4: the bests read %, %, %', pg_temp.shown('sqlrc-ref'), pg_temp.shown('sqlrc-few'), pg_temp.shown('sqlrc-low');
  end if;
  passed := passed || 'a jump is still held: over 3 times the shown best (exactly 3 times kept, named with the creator page), over 3 times the 10th-best other best (91 over 30) or the best one''s when fewer (151 over 50), any score while the 10th best is 0'::text;

  -- 5. 20 claims a day: the 21st reads limit.
  insert into private.record_claims (user_id, game, score, verdict, reason, closed_at)
  select l, 'sqlrc-open', 1, 'refused', 'not-better', now() from generate_series(1, 20);
  perform pg_temp.started(l, 'sqlrc-open', interval '1 minute');
  v_result := pg_temp.claim(v_admin, l, 'sqlrc-open', 5, 10);
  if v_result is distinct from '{"verdict":"refused","reason":"limit"}'::jsonb or pg_temp.shown('sqlrc-open') is not null then
    raise exception 'FAIL 5: the 21st claim of a day gave %', v_result;
  end if;
  passed := passed || 'the 21st claim of a rolling day reads limit'::text;

  -- 6. 3 reports from different accounts hide a best: no read, a claim reads gate.
  for v_case in select * from (values (b, 'reported'), (c, 'reported'), (e, 'hidden')) as q(who, word) loop
    v_result := pg_temp.report(v_admin, v_case.who, 'sqlrc-new');
    if v_result is distinct from to_jsonb(v_case.word) then
      raise exception 'FAIL 6: a report gave % (expected %)', v_result, v_case.word;
    end if;
  end loop;
  if pg_temp.read_anon(v_admin, array['sqlrc-new']) is distinct from '[]'::jsonb then
    raise exception 'FAIL 6: a hidden best is read: %', pg_temp.read_anon(v_admin, array['sqlrc-new']);
  end if;
  perform pg_temp.started(c, 'sqlrc-new', interval '1 minute');
  v_result := pg_temp.claim(v_admin, c, 'sqlrc-new', 20, 20);
  if v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb then
    raise exception 'FAIL 6: a claim on a hidden best gave %', v_result;
  end if;
  passed := passed || 'three accounts'' reports hide a best: it is not read and a claim on it reads gate'::text;

  -- 7. The creator's activity names a holder without a creator page by handle (Ben on Ana's game).
  perform pg_temp.started(b, 'sqlrc-ana', interval '1 minute');
  v_result := pg_temp.claim(v_admin, b, 'sqlrc-ana', 40, 12);
  if v_result ->> 'verdict' is distinct from 'best'
    or not (pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(50)') @> '[{"kind":"record","game":"sqlrc-ana","score":40,"by_handle":"sqlrc_ben"}]'::jsonb) then
    raise exception 'FAIL 7: Ben''s best on Ana''s game: % (her activity %)', v_result, pg_temp.call(v_admin, a, false, 'select public.my_creator_activity(50)');
  end if;
  passed := passed || 'the creator''s activity names the holder by handle without a creator page'::text;

  -- 8. game_counts for everyone from the first event, shares = shares + challenges sent; never a teen's or an unknown band's.
  insert into public.event_hourly (game, hour, plays, likes, unlikes, saves, unsaves, shares, challenges_sent)
  values ('sqlrc-zero', date_trunc('hour', now()) - interval '1 hour', 1, 1, 0, 0, 0, 2, 3),
    ('sqlrc-ana', date_trunc('hour', now()) - interval '1 hour', 2, 1, 2, 1, 0, 0, 0),
    ('sqlrc-tia', date_trunc('hour', now()) - interval '1 hour', 40, 9, 0, 4, 0, 6, 1),
    ('sqlrc-una', date_trunc('hour', now()) - interval '1 hour', 5, 1, 0, 0, 0, 1, 0),
    ('sqlrc-held', date_trunc('hour', now()) - interval '1 hour', 3, 1, 0, 0, 0, 0, 0);
  v_result := pg_temp.anon(v_admin, 'select coalesce(jsonb_agg(to_jsonb(k) order by k.game), ''[]'') from public.game_counts(array[''sqlrc-zero'', ''sqlrc-open'', ''sqlrc-ana'', ''sqlrc-tia'', ''sqlrc-una'', ''sqlrc-held'', ''sqlrc-draft'']) k');
  if v_result is distinct from '[{"game":"sqlrc-ana","plays":2,"likes":0,"saves":1,"shares":0},{"game":"sqlrc-open","plays":0,"likes":0,"saves":0,"shares":0},{"game":"sqlrc-zero","plays":1,"likes":1,"saves":0,"shares":5}]'::jsonb then
    raise exception 'FAIL 8: game_counts without a session: %', v_result;
  end if;
  v_result := pg_temp.call(v_admin, m, false, 'select coalesce(jsonb_agg(to_jsonb(k)), ''[]'') from public.game_counts(array[''sqlrc-zero'']) k');
  if v_result is distinct from '[{"game":"sqlrc-zero","plays":1,"likes":1,"saves":0,"shares":5}]'::jsonb then
    raise exception 'FAIL 8: game_counts for a teen viewer: %', v_result;
  end if;
  passed := passed || 'game_counts answers every caller from the first event (a game with none reads zeros), shares are shares plus challenges sent, likes never below 0, never a teen''s, an unknown band''s, a held or an unpublished game'::text;

  -- 9. comment_counts for adults only, from the first event (no longer from 20 plays).
  insert into public.comments (game_id, author, body, status, verdict) values ('sqlrc-zero', b, 'Nice one', 'visible', 'passed'), ('sqlrc-zero', b, null, 'hidden', 'refused');
  v_result := pg_temp.call(v_admin, b, false, 'select jsonb_object_agg(k.game, jsonb_build_array(k.open, k.comments, k.shares)) from public.comment_counts(array[''sqlrc-zero'', ''sqlrc-open'', ''sqlrc-tia'', ''sqlrc-draft'']) k');
  if v_result is distinct from '{"sqlrc-zero": [true, 1, 5], "sqlrc-open": [true, 0, 0], "sqlrc-tia": [false, null, null]}'::jsonb then
    raise exception 'FAIL 9: comment_counts for an adult: %', v_result;
  end if;
  for v_case in select * from (values ('a guest', g, true), ('a teen', m, false), ('an account of unknown band', u, false)) as q(what, who, anon) loop
    v_result := pg_temp.call(v_admin, v_case.who, v_case.anon, 'select to_jsonb(count(*)) from public.comment_counts(array[''sqlrc-zero''])');
    if v_result is distinct from '0'::jsonb then
      raise exception 'FAIL 9: comment_counts answered %: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.anon(v_admin, 'select to_jsonb(count(*)) from public.comment_counts(array[''sqlrc-zero''])') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 9: comment_counts without a session';
  end if;
  passed := passed || 'comment_counts answers adult accounts only (a guest, a teen, an unknown band: no rows; no session: 42501), the visible comments and the shares from the first event, nothing for a teen creator''s game'::text;

  -- 10. What stays: counts_min is 20 and score_rank waits for it (Ref Hop has 12 other players); no client reaches the
  --     holder or the gate.
  if private.counts_min() <> 20 then
    raise exception 'FAIL 10: counts_min is %', private.counts_min();
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select public.score_rank(''sqlrc-ref'', 50)');
  if v_result is not null and v_result <> 'null'::jsonb then
    raise exception 'FAIL 10: score_rank under 20 players gave %', v_result;
  end if;
  for v_case in select * from (values ('select to_jsonb(count(*)) from private.record_holder(gen_random_uuid())'), ('select to_jsonb(private.record_gate(''sqlrc-zero''))')) as q(stmt) loop
    if pg_temp.call(v_admin, b, false, v_case.stmt) ->> 'code' is distinct from '42501' or pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 10: a client ran %', v_case.stmt;
    end if;
  end loop;
  passed := passed || 'counts_min stays 20 and score_rank still waits for 20 players; no client calls record_holder or record_gate (42501)'::text;

  raise exception 'PASS: all % records and counts checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
