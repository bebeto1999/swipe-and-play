-- Weekly crowns and crown alerts (20261210030000_weekly_crowns.sql: the week from Monday 00:00 UTC, the weekly top 3 under
-- the best score's sense checks, the crown alerts, the owner's tools, the trophies, delete_my_data). Run in the SQL editor
-- after the migrations, that one last (it needs 20261210010000_records_counts.sql and 20261210020000_comments_social.sql and
-- everything before them). Written with the migration, NOT RUN yet: paste the migration and this file as ONE query first (the
-- closing error rolls both back, a dry run), then, once the owner says go, the migration alone and this file after it.
--
-- One DO block, as the editor's admin: adult accounts (Ana, Ben, Cy, Eve with handles and avatars; Di without a handle; Lou
-- for the daily limit), a teen player (Tia, a handle and an avatar, also the creator of a game) and a guest (Gus), house
-- games (Hop, Old, Hide, Rm, Tia's Hop at the house), Tia's own game, last week's boards, the player-days of a streak; then
-- the functions AS those players (the "authenticated" role with their JWT claims, as PostgREST does) and without a session
-- ("anon"), checking: the week starts Monday 00:00 UTC in any session time zone and last week's runs are on no board this
-- week; the top 3 (ties to the first, a teen's handle and avatar only, the caller's own place at any place), a run that beats
-- only the player's own best of the week (verdict week), not-better; the crown alerts (both, week alone, best alone; taking
-- it back clears one's own; none for a held claim, none on a hidden board, none when the owner releases a held claim; an
-- alert leaves the read while its board is hidden and comes back when the owner shows it); the trophies (crowns, bests,
-- podiums, the streak; a teen's without the streak; any caller); the owner's tools (remove_record takes its crown,
-- remove_crown, release_best); the 60 claims a day; delete_my_data; and the grants. The block ALWAYS ends with an error on
-- purpose, so nothing it made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the
-- first one that did not.

do $test$
declare
  v_admin text := current_user;
  v_tz text := current_setting('timezone');
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  g uuid := gen_random_uuid();
  v_week date := private.crown_week(now());
  v_last date := private.crown_week(now()) - 7;
  v_today date := (now() at time zone 'UTC')::date;
  v_claim bigint;
  v_held bigint;
  v_hide_claim bigint;
  v_text text;
  v_count integer;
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
  create function pg_temp.activity(p_admin text, p_user uuid)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, false, 'select public.my_creator_activity(50)') $f$;
  create function pg_temp.trophies(p_admin text, p_handle text)
  returns jsonb language sql as $f$ select pg_temp.anon(p_admin, format('select public.player_trophies(%L)', p_handle)) $f$;
  -- A play-start of a game by a player, received p_ago ago.
  create function pg_temp.started(p_user uuid, p_game text, p_ago interval)
  returns void language sql as $f$
    insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
    values ('sqlwc' || substr(md5(random()::text), 1, 12), p_user, 1, now() - p_ago, now() - p_ago, 'sqlwcwho', 'sqlwcsession', p_game, 'html5', 'play-start', '{}'::jsonb)
  $f$;
  -- A run on an earlier week's board (a claim kept for that week, Tuesday noon UTC of it).
  create function pg_temp.past(p_user uuid, p_game text, p_score double precision, p_week date)
  returns bigint language plpgsql as $f$
  declare
    v_at timestamptz := (p_week::timestamp + interval '1 day 12 hours') at time zone 'UTC';
    v_id bigint;
  begin
    insert into private.record_claims (user_id, game, score, seconds, verdict, at, closed_at) values (p_user, p_game, p_score, 20, 'week', v_at, v_at) returning id into v_id;
    insert into public.weekly_bests (game, week, user_id, score, seconds, claim, at) values (p_game, p_week, p_user, p_score, 20, v_id, v_at);
    return v_id;
  end $f$;
  create function pg_temp.alert(p_user uuid, p_game text)
  returns jsonb language sql as $f$ select jsonb_build_object('crown', x.crown, 'taker', x.taker) from public.crown_alerts x where x.user_id = p_user and x.game = p_game $f$;
  create function pg_temp.week_of(p_game text, p_user uuid)
  returns double precision language sql as $f$ select w.score from public.weekly_bests w where w.game = p_game and w.user_id = p_user and w.week = private.crown_week(now()) $f$;
  create function pg_temp.shown(p_game text) returns double precision language sql as $f$ select r.score from public.game_records r where r.game = p_game $f$;

  insert into auth.users (id, aud, role, is_anonymous)
  select v.id, 'authenticated', 'authenticated', v.anon
  from (values (a, false), (b, false), (c, false), (d, false), (e, false), (l, false), (t, false), (g, true)) as v(id, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, avatar, creator_status)
  values (a, 'guestWcA', 'account', 'adult', null, 'sqlwc_ana', 'star-pink', 'visible'),
    (b, 'guestWcB', 'account', 'adult', null, 'sqlwc_ben', 'wave-pink', 'visible'),
    (c, 'guestWcC', 'account', 'adult', null, 'sqlwc_cy', 'leaf-lime', 'visible'),
    (d, 'guestWcD', 'account', 'adult', null, null, null, 'visible'),
    (e, 'guestWcE', 'account', 'adult', null, 'sqlwc_eve', 'note-ink', 'visible'),
    (l, 'guestWcL', 'account', 'adult', null, null, null, 'visible'),
    (t, 'guestWcT', 'account', 'teen', null, 'sqlwc_tia', 'moon-paper', 'visible'),
    (g, 'guestWcG', 'anon', null, null, null, null, 'visible');
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, build_url, status, submitted_by)
  select v.id, 'submitted', 'html5', v.title, coalesce(v.handle, 'Swipe And Play'), v.handle, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', v.owner
  from (values
    ('sqlwc-hop', 'Hop', null::text, null::uuid), ('sqlwc-old', 'Old Hop', null, null), ('sqlwc-hide', 'Hide Hop', null, null),
    ('sqlwc-rm', 'Rm Hop', null, null), ('sqlwc-tia1', 'Tia''s Hop', null, null), ('sqlwc-lim', 'Lim Hop', null, null),
    ('sqlwc-teen', 'Teen Hop', 'sqlwc_tia', t)) as v(id, title, handle, owner);

  -- 1. The reset boundary: a week starts Monday 00:00 UTC (2026-12-07 and 2026-12-14 are Mondays), in any session time zone.
  for v_case in select * from (values ('UTC'), ('Pacific/Auckland'), ('America/New_York')) as q(zone) loop
    perform set_config('timezone', v_case.zone, true);
    if private.crown_week('2026-12-13 23:59:59.999+00') <> date '2026-12-07' or private.crown_week('2026-12-14 00:00:00+00') <> date '2026-12-14'
      or private.crown_week('2026-12-14 00:30:00+01') <> date '2026-12-07' or private.crown_week('2026-12-13 20:00:00-05') <> date '2026-12-14'
      or extract(isodow from private.crown_week(now())) <> 1 then
      raise exception 'FAIL 1: the week boundary in %', v_case.zone;
    end if;
  end loop;
  perform set_config('timezone', v_tz, true);
  passed := passed || 'a week starts Monday 00:00 UTC whatever the session''s time zone (Sunday 23:59:59 UTC is last week, Monday 00:00 UTC this one)'::text;

  -- 2. The top 3 on Hop (a house game, nobody yet): Ben 10 (the first best), Ana 20 (the best), Cy 15, Ben 12, Di 11 (the
  --    week alone), Ben 12 again (not-better), Tia 13 (a teen's handle and avatar only).
  for v_case in select * from (values (a), (b), (c), (d), (t)) as q(who) loop
    perform pg_temp.started(v_case.who, 'sqlwc-hop', interval '1 minute');
  end loop;
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-hop', 10, 20);
  if v_result ->> 'verdict' is distinct from 'best' or v_result -> 'week' is distinct from jsonb_build_object('week', v_week,
      'top', '[{"place":1,"score":10,"handle":"sqlwc_ben","avatar":"wave-pink","mine":true}]'::jsonb, 'mine', '{"place":1,"score":10}'::jsonb)
    or exists (select 1 from public.crown_alerts x where x.game = 'sqlwc-hop') then
    raise exception 'FAIL 2: Ben''s first best gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, a, 'sqlwc-hop', 20, 20);
  if v_result ->> 'verdict' is distinct from 'best' or v_result #>> '{week,mine,place}' is distinct from '1' then
    raise exception 'FAIL 2: Ana''s 20 gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, c, 'sqlwc-hop', 15, 20);
  if v_result is distinct from jsonb_build_object('verdict', 'week', 'week', jsonb_build_object('week', v_week,
      'top', '[{"place":1,"score":20,"handle":"sqlwc_ana","avatar":"star-pink","mine":false},{"place":2,"score":15,"handle":"sqlwc_cy","avatar":"leaf-lime","mine":true},{"place":3,"score":10,"handle":"sqlwc_ben","avatar":"wave-pink","mine":false}]'::jsonb,
      'mine', '{"place":2,"score":15}'::jsonb)) then
    raise exception 'FAIL 2: Cy''s 15 for the week gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-hop', 12, 20);
  if v_result ->> 'verdict' is distinct from 'week' or v_result -> 'week' -> 'mine' is distinct from '{"place":3,"score":12}'::jsonb then
    raise exception 'FAIL 2: Ben''s 12 over his own 10 gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, d, 'sqlwc-hop', 11, 20);
  if v_result ->> 'verdict' is distinct from 'week' or v_result -> 'week' -> 'mine' is distinct from '{"place":4,"score":11}'::jsonb
    or jsonb_array_length(v_result -> 'week' -> 'top') <> 3 then
    raise exception 'FAIL 2: Di''s 11 (4th) gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-hop', 12, 20);
  if v_result is distinct from '{"verdict":"refused","reason":"not-better"}'::jsonb then
    raise exception 'FAIL 2: Ben''s 12 again gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, t, 'sqlwc-hop', 13, 20);
  if v_result ->> 'verdict' is distinct from 'week' then
    raise exception 'FAIL 2: Tia''s 13 gave %', v_result;
  end if;
  v_result := pg_temp.read_anon(v_admin, array['sqlwc-hop']);
  if v_result is distinct from jsonb_build_array(jsonb_build_object('game', 'sqlwc-hop', 'score', 20, 'handle', 'sqlwc_ana', 'avatar', 'star-pink', 'page', false, 'house', false, 'mine', false,
      'week', jsonb_build_object('week', v_week, 'top', '[{"place":1,"score":20,"handle":"sqlwc_ana","avatar":"star-pink","mine":false},{"place":2,"score":15,"handle":"sqlwc_cy","avatar":"leaf-lime","mine":false},{"place":3,"score":13,"handle":"sqlwc_tia","avatar":"moon-paper","mine":false}]'::jsonb, 'mine', null))) then
    raise exception 'FAIL 2: records_for without a session read %', v_result;
  end if;
  if pg_temp.read(v_admin, b, array['sqlwc-hop']) -> 0 -> 'week' -> 'mine' is distinct from '{"place":4,"score":12}'::jsonb
    or pg_temp.read(v_admin, a, array['sqlwc-hop']) #>> '{0,week,top,0,mine}' is distinct from 'true' then
    raise exception 'FAIL 2: the callers'' own places: %', pg_temp.read(v_admin, b, array['sqlwc-hop']);
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(v_result #> '{0,week,top,2}') as k) is distinct from array['avatar', 'handle', 'mine', 'place', 'score'] then
    raise exception 'FAIL 2: a place on the board carries more than its handle and avatar: %', v_result #> '{0,week,top,2}';
  end if;
  passed := passed || 'the week''s top 3 ranks the players'' best runs of the week (a run that beats only the player''s own best of the week is verdict week, an equal one not-better), each with its handle and library avatar only (a teen''s too), and the caller''s own place at any place'::text;

  -- 3. The crowns that change hands on Hop: Ana took both from Ben; Cy 25 takes both from Ana; Ben 30 takes both from Cy and
  --    his own alert goes (taken back).
  if pg_temp.alert(b, 'sqlwc-hop') is distinct from jsonb_build_object('crown', 'both', 'taker', a) then
    raise exception 'FAIL 3: Ben''s alert after Ana''s 20 is %', pg_temp.alert(b, 'sqlwc-hop');
  end if;
  v_result := pg_temp.claim(v_admin, c, 'sqlwc-hop', 25, 20);
  if v_result ->> 'verdict' is distinct from 'best' or pg_temp.alert(a, 'sqlwc-hop') is distinct from jsonb_build_object('crown', 'both', 'taker', c) then
    raise exception 'FAIL 3: Cy''s 25 gave % (Ana''s alert %)', v_result, pg_temp.alert(a, 'sqlwc-hop');
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-hop', 30, 20);
  if v_result ->> 'verdict' is distinct from 'best' or pg_temp.alert(c, 'sqlwc-hop') is distinct from jsonb_build_object('crown', 'both', 'taker', b)
    or pg_temp.alert(b, 'sqlwc-hop') is not null or pg_temp.week_of('sqlwc-hop', b) <> 30 then
    raise exception 'FAIL 3: Ben''s 30 gave % (Cy''s alert %, his own %)', v_result, pg_temp.alert(c, 'sqlwc-hop'), pg_temp.alert(b, 'sqlwc-hop');
  end if;
  if not (pg_temp.activity(v_admin, a) @> '[{"kind":"crown","game":"sqlwc-hop","title":"Hop","crown":"both","by_handle":"sqlwc_cy","by_avatar":"leaf-lime"}]'::jsonb)
    or pg_temp.activity(v_admin, b) @> '[{"kind":"crown","game":"sqlwc-hop"}]'::jsonb then
    raise exception 'FAIL 3: the activity reads % / %', pg_temp.activity(v_admin, a), pg_temp.activity(v_admin, b);
  end if;
  passed := passed || 'a kept claim that takes the week''s first place and the all-time best from one player leaves them one alert (both, the taker, read in my_creator_activity as kind crown with the taker''s handle and avatar); taking it back clears one''s own'::text;

  -- 4. One crown alone, and the reset: on Old, Eve's 500 is the all-time best and last week's first place. Ana 50 is this
  --    week's first (no alert: last week's board is not this one), Ben 60 takes the week from Ana (week), Cy 600 takes the
  --    best from Eve (best) and the week from Ben (week).
  v_claim := pg_temp.past(e, 'sqlwc-old', 500, v_last);
  update private.record_claims x set verdict = 'record' where x.id = v_claim;
  insert into public.game_records (game, user_id, score, seconds, claim, at) values ('sqlwc-old', e, 500, 20, v_claim, (v_last::timestamp + interval '1 day 12 hours') at time zone 'UTC');
  for v_case in select * from (values (a), (b), (c)) as q(who) loop
    perform pg_temp.started(v_case.who, 'sqlwc-old', interval '2 minutes');
  end loop;
  v_result := pg_temp.read_anon(v_admin, array['sqlwc-old']);
  if v_result #> '{0,week,top}' is distinct from '[]'::jsonb or v_result #>> '{0,score}' is distinct from '500' then
    raise exception 'FAIL 4: last week''s run is on this week''s board: %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, a, 'sqlwc-old', 50, 20);
  if v_result ->> 'verdict' is distinct from 'week' or exists (select 1 from public.crown_alerts x where x.game = 'sqlwc-old') then
    raise exception 'FAIL 4: Ana''s 50 gave %', v_result;
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-old', 60, 20);
  if v_result ->> 'verdict' is distinct from 'week' or pg_temp.alert(a, 'sqlwc-old') is distinct from jsonb_build_object('crown', 'week', 'taker', b)
    or pg_temp.alert(e, 'sqlwc-old') is not null then
    raise exception 'FAIL 4: Ben''s 60 gave % (Ana''s alert %)', v_result, pg_temp.alert(a, 'sqlwc-old');
  end if;
  v_result := pg_temp.claim(v_admin, c, 'sqlwc-old', 600, 20);
  if v_result ->> 'verdict' is distinct from 'best' or pg_temp.alert(e, 'sqlwc-old') is distinct from jsonb_build_object('crown', 'best', 'taker', c)
    or pg_temp.alert(b, 'sqlwc-old') is distinct from jsonb_build_object('crown', 'week', 'taker', c) or pg_temp.alert(a, 'sqlwc-old') is distinct from jsonb_build_object('crown', 'week', 'taker', b) then
    raise exception 'FAIL 4: Cy''s 600 gave % (Eve %, Ben %, Ana %)', v_result, pg_temp.alert(e, 'sqlwc-old'), pg_temp.alert(b, 'sqlwc-old'), pg_temp.alert(a, 'sqlwc-old');
  end if;
  if pg_temp.read_anon(v_admin, array['sqlwc-old']) #> '{0,week,top}' is distinct from '[{"place":1,"score":600,"handle":"sqlwc_cy","avatar":"leaf-lime","mine":false},{"place":2,"score":60,"handle":"sqlwc_ben","avatar":"wave-pink","mine":false},{"place":3,"score":50,"handle":"sqlwc_ana","avatar":"star-pink","mine":false}]'::jsonb then
    raise exception 'FAIL 4: Old''s board reads %', pg_temp.read_anon(v_admin, array['sqlwc-old']);
  end if;
  passed := passed || 'last week''s runs are on no board this week (the first run of a week alerts no one); the week alone moving reads week, the all-time best alone best, each to its own holder'::text;

  -- 5. The jump hold: Di's 91 over Ben's 30 on Hop is held, on no board, and alerts no one; the owner's release shows it
  --    (best), puts it on its week's board, and still alerts no one.
  v_result := pg_temp.claim(v_admin, d, 'sqlwc-hop', 91, 20);
  if v_result is distinct from '{"verdict":"held"}'::jsonb or pg_temp.week_of('sqlwc-hop', d) <> 11 or pg_temp.shown('sqlwc-hop') <> 30
    or exists (select 1 from public.crown_alerts x where x.game = 'sqlwc-hop' and x.user_id = b) then
    raise exception 'FAIL 5: Di''s 91 gave % (her week %, the best %)', v_result, pg_temp.week_of('sqlwc-hop', d), pg_temp.shown('sqlwc-hop');
  end if;
  select max(x.id) into v_held from private.record_claims x where x.user_id = d and x.verdict = 'held';
  v_text := private.release_best(v_held);
  if v_text is distinct from 'best' or pg_temp.week_of('sqlwc-hop', d) <> 91 or pg_temp.shown('sqlwc-hop') <> 91
    or exists (select 1 from public.crown_alerts x where x.game = 'sqlwc-hop' and x.user_id = b) then
    raise exception 'FAIL 5: the release gave % (her week %, the best %)', v_text, pg_temp.week_of('sqlwc-hop', d), pg_temp.shown('sqlwc-hop');
  end if;
  if pg_temp.read_anon(v_admin, array['sqlwc-hop']) #> '{0,week,top,0}' is distinct from '{"place":1,"score":91,"handle":null,"avatar":null,"mine":false}'::jsonb then
    raise exception 'FAIL 5: Hop''s first place reads %', pg_temp.read_anon(v_admin, array['sqlwc-hop']);
  end if;
  passed := passed || 'a wild jump is held: on no board and no alert; the owner''s release_best shows it and puts it on its week''s board, alerting no one'::text;

  -- 6. A hidden board: on Hide, Ben takes both from Ana; 3 reports hide his best: the board is not read, Ana's alert leaves her
  --    activity, a claim reads gate and alerts no one. A teen creator's game takes no claim.
  perform pg_temp.started(a, 'sqlwc-hide', interval '1 minute');
  perform pg_temp.started(b, 'sqlwc-hide', interval '1 minute');
  perform pg_temp.claim(v_admin, a, 'sqlwc-hide', 10, 20);
  v_result := pg_temp.claim(v_admin, b, 'sqlwc-hide', 20, 20);
  select x.claim into v_hide_claim from public.game_records x where x.game = 'sqlwc-hide';
  if v_result ->> 'verdict' is distinct from 'best' or not (pg_temp.activity(v_admin, a) @> '[{"kind":"crown","game":"sqlwc-hide","crown":"both","by_handle":"sqlwc_ben"}]'::jsonb) then
    raise exception 'FAIL 6: Ben''s 20 on Hide gave % (Ana''s activity %)', v_result, pg_temp.activity(v_admin, a);
  end if;
  for v_case in select * from (values (c, 'reported'), (e, 'reported'), (d, 'hidden')) as q(who, word) loop
    if pg_temp.report(v_admin, v_case.who, 'sqlwc-hide') is distinct from to_jsonb(v_case.word) then
      raise exception 'FAIL 6: a report on Hide (expected %)', v_case.word;
    end if;
  end loop;
  perform pg_temp.started(c, 'sqlwc-hide', interval '1 minute');
  v_result := pg_temp.claim(v_admin, c, 'sqlwc-hide', 25, 20);
  if pg_temp.read_anon(v_admin, array['sqlwc-hide']) is distinct from '[]'::jsonb or pg_temp.activity(v_admin, a) @> '[{"kind":"crown","game":"sqlwc-hide"}]'::jsonb
    or v_result is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb or pg_temp.alert(b, 'sqlwc-hide') is not null or pg_temp.week_of('sqlwc-hide', c) is not null then
    raise exception 'FAIL 6: the hidden board: % (Ana''s activity %)', v_result, pg_temp.activity(v_admin, a);
  end if;
  perform pg_temp.started(b, 'sqlwc-teen', interval '1 minute');
  if pg_temp.claim(v_admin, b, 'sqlwc-teen', 5, 20) is distinct from '{"verdict":"refused","reason":"gate"}'::jsonb or pg_temp.week_of('sqlwc-teen', b) is not null then
    raise exception 'FAIL 6: a claim on a teen creator''s game';
  end if;
  passed := passed || 'a best hidden by 3 reports closes its board: no read, no claim (gate), no alert, and the alerts it caused leave the activity; a teen creator''s game keeps no board'::text;

  -- 7. The trophies. Last week's boards: Hop (Ben 40, Eve 30, Ana 20, Cy 10) and Hide (Ana 5, a closed board); Old's Eve 500
  --    above. Rm: Ana 10 then Ben 20 (Ben holds both). Tia's Hop: Tia 7 (a teen's crown and best). The player-days: Ben today,
  --    yesterday and the day before, none the day before that (a session without a play), one before it; Cy yesterday and the
  --    day before (today not rolled up yet); Eve two days ago; Tia today.
  perform pg_temp.past(b, 'sqlwc-hop', 40, v_last);
  perform pg_temp.past(e, 'sqlwc-hop', 30, v_last);
  perform pg_temp.past(a, 'sqlwc-hop', 20, v_last);
  perform pg_temp.past(c, 'sqlwc-hop', 10, v_last);
  perform pg_temp.past(a, 'sqlwc-hide', 5, v_last);
  perform pg_temp.started(a, 'sqlwc-rm', interval '1 minute');
  perform pg_temp.started(b, 'sqlwc-rm', interval '1 minute');
  perform pg_temp.started(t, 'sqlwc-tia1', interval '1 minute');
  perform pg_temp.claim(v_admin, a, 'sqlwc-rm', 10, 20);
  perform pg_temp.claim(v_admin, b, 'sqlwc-rm', 20, 20);
  perform pg_temp.claim(v_admin, t, 'sqlwc-tia1', 7, 20);
  insert into metrics.player_days (user_id, day, first_seen_day, sessions, games_played, plays)
  values (b, v_today, v_today - 30, 1, 1, 2), (b, v_today - 1, v_today - 30, 1, 1, 1), (b, v_today - 2, v_today - 30, 2, 2, 3),
    (b, v_today - 3, v_today - 30, 1, 0, 0), (b, v_today - 4, v_today - 30, 1, 1, 1),
    (c, v_today - 1, v_today - 30, 1, 1, 1), (c, v_today - 2, v_today - 30, 1, 1, 4),
    (e, v_today - 2, v_today - 30, 1, 1, 1), (t, v_today, v_today - 30, 1, 1, 5);
  for v_case in select * from (values
      ('sqlwc_ben', '{"handle":"sqlwc_ben","avatar":"wave-pink","crowns":1,"bests":1,"podiums":1,"streak":3}'),
      ('sqlwc_cy', '{"handle":"sqlwc_cy","avatar":"leaf-lime","crowns":1,"bests":1,"podiums":0,"streak":2}'),
      ('sqlwc_eve', '{"handle":"sqlwc_eve","avatar":"note-ink","crowns":0,"bests":0,"podiums":2,"streak":0}'),
      ('sqlwc_ana', '{"handle":"sqlwc_ana","avatar":"star-pink","crowns":0,"bests":0,"podiums":1,"streak":0}'),
      ('sqlwc_tia', '{"handle":"sqlwc_tia","avatar":"moon-paper","crowns":1,"bests":1,"podiums":0,"streak":null}')) as q(handle, want) loop
    v_result := pg_temp.trophies(v_admin, v_case.handle);
    if v_result is distinct from v_case.want::jsonb then
      raise exception 'FAIL 7: % has the trophies % (expected %)', v_case.handle, v_result, v_case.want;
    end if;
  end loop;
  if pg_temp.call(v_admin, a, false, 'select public.player_trophies(''sqlwc_ben'')') ->> 'crowns' is distinct from '1' then
    raise exception 'FAIL 7: a signed-in caller cannot read the trophies';
  end if;
  for v_case in select * from (values ('sqlwc_nobody'), ('Not A Handle'), ('swipeandplay')) as q(handle) loop
    if pg_temp.trophies(v_admin, v_case.handle) is not null and pg_temp.trophies(v_admin, v_case.handle) <> 'null'::jsonb then
      raise exception 'FAIL 7: % has trophies: %', v_case.handle, pg_temp.trophies(v_admin, v_case.handle);
    end if;
  end loop;
  passed := passed || 'player_trophies (any caller) counts the crowns and bests held now on open boards, the top-3 finishes of weeks that ended (never on a closed board) and the days in a row with a play up to today or yesterday; a teen''s carries its handle, avatar and trophies, never the streak; no visible account reads null'::text;

  -- 8. The owner's tools: remove_record takes Rm's best and its crown (Ben's week) and the alert it caused (Ana's); then
  --    remove_crown takes Ana's first place there; remove_crown on Old takes Cy's 600 with its best (the same run) and the
  --    alerts it caused; release_best shows Hide's best again and Ana's alert comes back.
  if pg_temp.alert(a, 'sqlwc-rm') is distinct from jsonb_build_object('crown', 'both', 'taker', b) then
    raise exception 'FAIL 8: Ana''s alert on Rm is %', pg_temp.alert(a, 'sqlwc-rm');
  end if;
  v_count := private.remove_record('sqlwc-rm', 'a test');
  if v_count <> 1 or pg_temp.shown('sqlwc-rm') is not null or pg_temp.week_of('sqlwc-rm', b) is not null
    or pg_temp.alert(a, 'sqlwc-rm') is not null or pg_temp.week_of('sqlwc-rm', a) <> 10 then
    raise exception 'FAIL 8: remove_record left %, Ben''s week %, Ana''s alert %', pg_temp.shown('sqlwc-rm'), pg_temp.week_of('sqlwc-rm', b), pg_temp.alert(a, 'sqlwc-rm');
  end if;
  v_count := private.remove_crown('sqlwc-rm', 'a test');
  if v_count <> 1 or pg_temp.read_anon(v_admin, array['sqlwc-rm']) #> '{0,week,top}' is distinct from '[]'::jsonb
    or not exists (select 1 from private.record_claims x where x.user_id = a and x.game = 'sqlwc-rm' and x.verdict = 'removed' and x.note = 'a test') then
    raise exception 'FAIL 8: remove_crown on Rm: %', pg_temp.read_anon(v_admin, array['sqlwc-rm']);
  end if;
  v_count := private.remove_crown('sqlwc-old', 'a test');
  if v_count <> 1 or pg_temp.shown('sqlwc-old') is not null or pg_temp.week_of('sqlwc-old', c) is not null
    or pg_temp.alert(e, 'sqlwc-old') is not null or pg_temp.alert(b, 'sqlwc-old') is not null or pg_temp.alert(a, 'sqlwc-old') is distinct from jsonb_build_object('crown', 'week', 'taker', b)
    or pg_temp.read_anon(v_admin, array['sqlwc-old']) #> '{0,week,top,0}' is distinct from '{"place":1,"score":60,"handle":"sqlwc_ben","avatar":"wave-pink","mine":false}'::jsonb then
    raise exception 'FAIL 8: remove_crown on Old: % (alerts %, %, %)', pg_temp.read_anon(v_admin, array['sqlwc-old']), pg_temp.alert(e, 'sqlwc-old'), pg_temp.alert(b, 'sqlwc-old'), pg_temp.alert(a, 'sqlwc-old');
  end if;
  v_count := private.remove_crown('sqlwc-lim', 'a test');
  if v_count <> 0 then
    raise exception 'FAIL 8: remove_crown on a game with no crown';
  end if;
  v_text := private.release_best(v_hide_claim);
  if v_text is distinct from 'shown' or pg_temp.read_anon(v_admin, array['sqlwc-hide']) #> '{0,week,top}' is distinct from '[{"place":1,"score":20,"handle":"sqlwc_ben","avatar":"wave-pink","mine":false},{"place":2,"score":10,"handle":"sqlwc_ana","avatar":"star-pink","mine":false}]'::jsonb
    or not (pg_temp.activity(v_admin, a) @> '[{"kind":"crown","game":"sqlwc-hide"}]'::jsonb) then
    raise exception 'FAIL 8: release_best on Hide gave % (%)', v_text, pg_temp.read_anon(v_admin, array['sqlwc-hide']);
  end if;
  passed := passed || 'remove_record takes the best, its crown and the alerts it caused; remove_crown takes this week''s first place (with the best when it is the same run) and its alerts, the next place moves up; release_best still shows a reported best, its board and alerts with it'::text;

  -- 9. 60 claims a rolling day (weekly ones count): the 60th is still answered, the 61st reads limit.
  if private.record_claims_per_day() <> 60 then
    raise exception 'FAIL 9: record_claims_per_day is %', private.record_claims_per_day();
  end if;
  insert into private.record_claims (user_id, game, score, verdict, reason, closed_at)
  select l, 'sqlwc-lim', 1, 'refused', 'not-better', now() from generate_series(1, 59);
  if pg_temp.claim(v_admin, l, 'sqlwc-lim', 5, 20) is distinct from '{"verdict":"refused","reason":"no-run"}'::jsonb
    or pg_temp.claim(v_admin, l, 'sqlwc-lim', 5, 20) is distinct from '{"verdict":"refused","reason":"limit"}'::jsonb then
    raise exception 'FAIL 9: the 60th and 61st claims of a day';
  end if;
  passed := passed || 'the daily claims are 60: the 60th is answered, the 61st reads limit'::text;

  -- 10. Delete my data (Ben): his weeks on every board (4: Hop this week and last, Old, Hide), the alerts he got and caused;
  --     the places under him move up.
  v_result := pg_temp.call(v_admin, b, false, 'select public.delete_my_data()');
  if (v_result ->> 'weeks')::integer is distinct from 4 or exists (select 1 from public.weekly_bests x where x.user_id = b)
    or exists (select 1 from public.crown_alerts x where x.user_id = b or x.taker = b) then
    raise exception 'FAIL 10: delete_my_data gave %', v_result;
  end if;
  if pg_temp.alert(c, 'sqlwc-hop') is not null or pg_temp.alert(a, 'sqlwc-old') is not null
    or pg_temp.read_anon(v_admin, array['sqlwc-hop']) #> '{0,week,top}' is distinct from '[{"place":1,"score":91,"handle":null,"avatar":null,"mine":false},{"place":2,"score":25,"handle":"sqlwc_cy","avatar":"leaf-lime","mine":false},{"place":3,"score":20,"handle":"sqlwc_ana","avatar":"star-pink","mine":false}]'::jsonb
    or pg_temp.week_of('sqlwc-old', a) <> 50 then
    raise exception 'FAIL 10: after Ben''s delete: Hop %', pg_temp.read_anon(v_admin, array['sqlwc-hop']);
  end if;
  passed := passed || 'delete_my_data takes the caller''s weeks on every board (counted) and the crown alerts it got or caused; the places under it move up; other players'' runs stay'::text;

  -- 11. The grants: no client reaches the week's helpers, the owner's tools or the two tables; a guest and an anonymous
  --     token claim nothing; any caller reads records_for and player_trophies; only a session reads the activity.
  for v_case in select * from (values
      ('select to_jsonb(private.crown_week(now()))'), ('select to_jsonb(private.crown_open(''sqlwc-hop''))'),
      ('select to_jsonb(count(*)) from private.crown_board(''sqlwc-hop'', current_date)'), ('select private.crown_week_json(''sqlwc-hop'', null)'),
      ('select to_jsonb(private.remove_crown(''sqlwc-hop'', ''x''))'), ('select to_jsonb(private.record_claims_per_day())'),
      ('select to_jsonb(count(*)) from public.weekly_bests'), ('select to_jsonb(count(*)) from public.crown_alerts')) as q(stmt) loop
    if pg_temp.call(v_admin, a, false, v_case.stmt) ->> 'code' is distinct from '42501' or pg_temp.anon(v_admin, v_case.stmt) ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 11: a client ran %', v_case.stmt;
    end if;
  end loop;
  perform pg_temp.started(g, 'sqlwc-lim', interval '1 minute');
  if pg_temp.call(v_admin, g, true, 'select public.claim_best(''sqlwc-lim'', 5, 20)') is distinct from '{"verdict":"refused","reason":"account"}'::jsonb
    or pg_temp.anon(v_admin, 'select public.claim_best(''sqlwc-lim'', 5, 20)') ->> 'code' is distinct from '42501'
    or pg_temp.anon(v_admin, 'select public.my_creator_activity(50)') ->> 'code' is distinct from '42501' then
    raise exception 'FAIL 11: a guest or no session claimed or read the activity';
  end if;
  if exists (select 1 from public.weekly_bests x where x.user_id = g) then
    raise exception 'FAIL 11: a guest''s refused claim left a weekly best';
  end if;
  if jsonb_typeof(pg_temp.read_anon(v_admin, array['sqlwc-hop']) #> '{0,week}') is distinct from 'object' or pg_temp.trophies(v_admin, 'sqlwc_cy') ->> 'handle' is distinct from 'sqlwc_cy' then
    raise exception 'FAIL 11: records_for or player_trophies without a session';
  end if;
  passed := passed || 'no client reaches crown_week, crown_open, crown_board, crown_week_json, remove_crown, record_claims_per_day, weekly_bests or crown_alerts (42501); a guest reads account, no session cannot claim or read the activity; records_for and player_trophies answer without a session'::text;

  raise exception 'PASS: all % weekly crowns checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
