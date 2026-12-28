-- First bests: the check of 20261228010000_first_bests.sql (PASS 6 of 6 on production, 2026-12-28, rolled back). The closing error
-- rolls everything back, so nothing it makes is kept: it starts with PASS when every check held, or FAIL with the first one that
-- did not. Under the rule before that file it ends in FAIL 1.
do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_fn text := 'public.claim_best(text, double precision, double precision)';
  v_result jsonb;
  v_text text;
  v_held bigint;
  r record;
begin
  -- A claim as a player: the "authenticated" role with that player's JWT claims, as PostgREST does it.
  create function pg_temp.claim(p_admin text, p_user uuid, p_game text, p_score double precision)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
    perform set_config('role', 'authenticated', true);
    v_out := public.claim_best(p_game, p_score, 20);
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  create function pg_temp.shown(p_game text) returns double precision language sql as $f$ select x.score from public.game_records x where x.game = p_game $f$;
  create function pg_temp.week_of(p_game text, p_user uuid) returns double precision language sql as $f$
    select w.score from public.weekly_bests w where w.game = p_game and w.user_id = p_user and w.week = private.crown_week(now()) $f$;

  -- Two adult accounts, five games of the house with nobody on them, and a play-start of each player on each game.
  insert into auth.users (id, aud, role, is_anonymous) values (a, 'authenticated', 'authenticated', false), (b, 'authenticated', 'authenticated', false);
  insert into public.profiles (id, former_guest_id, kind, age_band, handle, avatar, creator_status)
  values (a, 'guestFbA', 'account', 'adult', 'sqlfb_ana', 'star-pink', 'visible'), (b, 'guestFbB', 'account', 'adult', 'sqlfb_ben', 'wave-pink', 'visible');
  insert into public.games (id, source, template, title, creator, category, moods, length, build_url, status)
  select 'sqlfb-' || v.id, 'submitted', 'html5', 'Hop ' || v.id, 'Swipe And Play', 'runner', '{}', 'short', '/u/sqlfb-' || v.id || '/', 'published'
  from (values ('new'), ('nine'), ('ten'), ('low'), ('none')) as v(id);
  insert into public.events (id, user_id, v, at, received_at, who, session, game, template, name, data)
  select 'sqlfb' || substr(md5(random()::text), 1, 12), p.who, 1, now() - interval '1 minute', now() - interval '1 minute', 'sqlfbwho', 'sqlfbsession', 'sqlfb-' || v.id, 'html5', 'play-start', '{}'::jsonb
  from (values ('new'), ('nine'), ('ten'), ('low'), ('none')) as v(id), (values (a), (b)) as p(who);
  -- The other players' own bests: nine at 100 and three at 0 (a 0 is nobody to compare with); ten at 100; ten at 100; twelve
  -- from 10 to 120 (the 10th-best is 30), with Ben's own 99,999, which never counts for him.
  insert into public.game_bests (game, user_id, best, at) select 'sqlfb-nine', gen_random_uuid(), case when n <= 9 then 100 else 0 end, now() from generate_series(1, 12) as n;
  insert into public.game_bests (game, user_id, best, at) select 'sqlfb-ten', gen_random_uuid(), 100, now() from generate_series(1, 10);
  insert into public.game_bests (game, user_id, best, at) select 'sqlfb-low', gen_random_uuid(), 100, now() from generate_series(1, 10);
  insert into public.game_bests (game, user_id, best, at) select 'sqlfb-none', gen_random_uuid(), n * 10, now() from generate_series(1, 12) as n;
  insert into public.game_bests (game, user_id, best, at) values ('sqlfb-none', b, 99999, now());

  -- 1. The finding: on a new game a first best of 4, then 13 by somebody else: kept, the best shown, and on the week's board.
  v_result := pg_temp.claim(v_admin, a, 'sqlfb-new', 4);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 1: the first 4 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-new', 13);
  if v_result ->> 'verdict' is distinct from 'best' or pg_temp.shown('sqlfb-new') is distinct from 13 or pg_temp.week_of('sqlfb-new', b) is distinct from 13 then
    raise exception 'FAIL 1: 13 over a first 4 gave % (shown %, the week %)', v_result, pg_temp.shown('sqlfb-new'), pg_temp.week_of('sqlfb-new', b);
  end if;

  -- 2. Nine other players are too few, and bests of 0 do not make them ten: nothing is held, with a best shown or none.
  v_result := pg_temp.claim(v_admin, a, 'sqlfb-nine', 1000);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 2: 1,000 with nine others at 100 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-nine', 5000);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 2: 5,000 over 1,000 with nine others gave %', v_result; end if;

  -- 3. Ten others at 100 and a best of 100: 1,000 is still held, on no board; 300 (exactly 3 times) is kept.
  v_result := pg_temp.claim(v_admin, a, 'sqlfb-ten', 100);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 3: 100 with ten others at 100 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-ten', 1000);
  if v_result is distinct from '{"verdict":"held"}'::jsonb or pg_temp.shown('sqlfb-ten') is distinct from 100 or pg_temp.week_of('sqlfb-ten', b) is not null then
    raise exception 'FAIL 3: 1,000 over 100 with ten others gave % (shown %, the week %)', v_result, pg_temp.shown('sqlfb-ten'), pg_temp.week_of('sqlfb-ten', b);
  end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-ten', 300);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 3: 300 over 100 with ten others gave %', v_result; end if;

  -- 4. Ten others at 100 and a low best of 4: the greater of the two is the reference, so 301 is held and 300 is kept.
  v_result := pg_temp.claim(v_admin, a, 'sqlfb-low', 4);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 4: 4 with ten others at 100 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-low', 301);
  if v_result is distinct from '{"verdict":"held"}'::jsonb then raise exception 'FAIL 4: 301 over a 4 with ten others at 100 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-low', 300);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 4: 300 over a 4 with ten others at 100 gave %', v_result; end if;

  -- 5. No best shown yet: the 10th-best OTHER player's best alone (30), as before; the owner can still release a held run.
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-none', 91);
  if v_result is distinct from '{"verdict":"held"}'::jsonb then raise exception 'FAIL 5: 91 with a 10th-best of 30 gave %', v_result; end if;
  v_result := pg_temp.claim(v_admin, b, 'sqlfb-none', 90);
  if v_result ->> 'verdict' is distinct from 'best' then raise exception 'FAIL 5: 90 with a 10th-best of 30 gave %', v_result; end if;
  select max(x.id) into v_held from private.record_claims x where x.user_id = b and x.game = 'sqlfb-none' and x.verdict = 'held';
  v_text := private.release_best(v_held);
  if v_text is distinct from 'best' or pg_temp.shown('sqlfb-none') is distinct from 91 then raise exception 'FAIL 5: the release gave % (shown %)', v_text, pg_temp.shown('sqlfb-none'); end if;

  -- 6. The function is still security definer with its search_path, for players with a session and for nobody else.
  select p.prosecdef, p.proconfig into r from pg_catalog.pg_proc p where p.oid = v_fn::regprocedure;
  if not r.prosecdef or r.proconfig is null then raise exception 'FAIL 6: claim_best is no longer security definer with its search_path'; end if;
  if not pg_catalog.has_function_privilege('authenticated', v_fn, 'execute') or pg_catalog.has_function_privilege('anon', v_fn, 'execute') then
    raise exception 'FAIL 6: who may call claim_best changed';
  end if;
  raise exception 'PASS 6 of 6 (rolled back): a low first best holds nobody back, nine others are too few, ten others still hold a wild jump, the greater reference counts, the 10th-best alone with no best yet, the grants';
end;
$test$;
