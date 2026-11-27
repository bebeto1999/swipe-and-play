-- v2.0 step 30 (`kq0kpj0`): the creator page's remix count and the creator's activity (20261127040000_creator_activity.sql:
-- creator_page re-made with 'remixes', my_creator_activity). Run in the SQL editor of the DEV project (snlqgkthdmxovzfccoko)
-- after the migrations, 20261127030000_records.sql and 20261127040000_creator_activity.sql last. Never on prod. Written by
-- the build, NOT RUN there (no database write in step 30): the owner runs it once the migration is applied.
--
-- One DO block, as the editor's admin: it makes an adult creator with a handle and a published game past the plays gate
-- (Ana), an adult player with a handle who publishes a remix of Ana's game and holds its record (Ben), a teen creator whose
-- game is remixed by Ben and has a record by Ben too (Tia), and an adult with no game (Cal), then calls the functions AS
-- those players (the "authenticated" role with their JWT claims, as PostgREST does) and without a session ("anon"),
-- checking: Ana's page reads 3 figures (plays, followers under 20 so none, remixes 1); Tia's page reads no figure at all
-- (a teen); a creator under the plays gate reads no remix count; Ana's activity has Ben's remix and Ben's record, newest
-- first, Ben named by his handle (he has a public creator page); Tia's activity has the remix of her game and NO record
-- row (her game keeps no record); Ben's and Cal's activity are empty (nothing happened to their games; Ben's own remix is
-- not a remix OF his game); without a session 42501. The block ALWAYS ends with an error on purpose, so nothing it made or
-- changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first one that did not.

do $test$
declare
  v_admin text := current_user;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  v_def jsonb := '{"v":2,"id":"sqlact-ana","title":"Ana Hop","creator":"sqlact_ana","tags":["silly"],"length":"short","counts":[{"id":"score","label":"Score","start":0,"role":"score"}],"things":[],"cards":[]}';
  v_remix jsonb;
  v_result jsonb;
  passed text[] := '{}';
begin
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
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

  insert into auth.users (id, aud, role, is_anonymous)
  select x.u, 'authenticated', 'authenticated', false from (values (a), (b), (t), (c)) as x(u);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at)
  values (a, 'guestAcA', 'account', 'adult', null), (b, 'guestAcB', 'account', 'adult', null), (t, 'guestAcT', 'account', 'teen', null), (c, 'guestAcC', 'account', 'adult', null);
  update public.profiles set handle = 'sqlact_ana', avatar = 'star-pink' where id = a;
  update public.profiles set handle = 'sqlact_ben', avatar = 'bolt-lime' where id = b;
  update public.profiles set handle = 'sqlact_tia', avatar = 'leaf-lime' where id = t;
  update public.profiles set handle = 'sqlact_cal', avatar = 'moon-paper' where id = c;

  -- Ana's game (past the plays gate), Tia's (a teen's, past the gate too), and Ben's remixes of both (a remix of Tia's a
  -- day older than the one of Ana's, Ana's the newest), his own game beside them.
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, definition, status, submitted_by, published_at)
  values
    ('sqlact-ana', 'engine', 'deck-run', 'Ana Hop', 'sqlact_ana', 'sqlact_ana', 'runner', '{}', 'short', v_def, 'published', a, now() - interval '3 days'),
    ('sqlact-tia', 'engine', 'deck-run', 'Tia Hop', 'sqlact_tia', 'sqlact_tia', 'runner', '{}', 'short', jsonb_set(jsonb_set(v_def, '{id}', '"sqlact-tia"'), '{title}', '"Tia Hop"'), 'published', t, now() - interval '3 days'),
    ('sqlact-cal', 'engine', 'deck-run', 'Cal Hop', 'sqlact_cal', 'sqlact_cal', 'runner', '{}', 'short', jsonb_set(v_def, '{id}', '"sqlact-cal"'), 'published', c, now() - interval '3 days');
  v_remix := jsonb_set(jsonb_set(v_def, '{id}', '"sqlact-ben-ana"'), '{title}', '"Ana Hop"') || jsonb_build_object('remix', jsonb_build_object('of', 'sqlact-ana', 'chain', jsonb_build_array(jsonb_build_object('id', 'sqlact-ana', 'creator', 'sqlact_ana', 'title', 'Ana Hop'))));
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, definition, status, submitted_by, published_at)
  values ('sqlact-ben-ana', 'engine', 'deck-run', 'Ana Hop', 'sqlact_ben', 'sqlact_ben', 'runner', '{}', 'short', v_remix, 'published', b, now() - interval '1 hour');
  v_remix := jsonb_set(jsonb_set(v_def, '{id}', '"sqlact-ben-tia"'), '{title}', '"Tia Hop"') || jsonb_build_object('remix', jsonb_build_object('of', 'sqlact-tia', 'chain', jsonb_build_array(jsonb_build_object('id', 'sqlact-tia', 'creator', 'sqlact_tia', 'title', 'Tia Hop'))));
  insert into public.games (id, source, template, title, creator, creator_handle, category, moods, length, definition, status, submitted_by, published_at)
  values ('sqlact-ben-tia', 'engine', 'deck-run', 'Tia Hop', 'sqlact_ben', 'sqlact_ben', 'runner', '{}', 'short', v_remix, 'published', b, now() - interval '1 day');
  insert into public.event_hourly (game, hour, plays) values ('sqlact-ana', date_trunc('hour', now()), 25), ('sqlact-tia', date_trunc('hour', now()), 40), ('sqlact-cal', date_trunc('hour', now()), 5);
  -- Ben's records on Ana's and Tia's games (as the records function would keep them, a day ago).
  insert into public.game_records (game, user_id, score, seconds, run, claim, at)
  values ('sqlact-ana', b, 120, 10, '{"seed":0,"ticks":600,"log":[]}', 0, now() - interval '2 days'), ('sqlact-tia', b, 80, 10, '{"seed":0,"ticks":600,"log":[]}', 0, now() - interval '2 days');

  -- 1. The creator page's third figure, under the plays gate and the teen rule.
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''sqlact_ana'')');
  if v_result -> 'plays' is distinct from '25'::jsonb or v_result -> 'followers' is distinct from 'null'::jsonb or v_result -> 'remixes' is distinct from '1'::jsonb then
    raise exception 'FAIL 1: Ana''s page read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''sqlact_tia'')');
  if v_result -> 'plays' is distinct from 'null'::jsonb or v_result -> 'remixes' is distinct from 'null'::jsonb then
    raise exception 'FAIL 1: a teen''s page read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''sqlact_cal'')');
  if v_result -> 'plays' is distinct from 'null'::jsonb or v_result -> 'remixes' is distinct from 'null'::jsonb then
    raise exception 'FAIL 1: a page under the plays gate read %', v_result;
  end if;
  -- Ben's page: his own games are remixes, nobody remixed his; past no gate, so null either way.
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''sqlact_ben'')');
  if v_result -> 'remixes' is distinct from 'null'::jsonb or jsonb_array_length(v_result -> 'games') <> 2 then
    raise exception 'FAIL 1: Ben''s page read %', v_result;
  end if;
  passed := passed || 'creator_page: remixes beside plays, under the plays gate, never a teen''s'::text;

  -- 2. Ana's activity: Ben's remix (newest), then Ben's record; Ben named by his handle (a public creator page).
  v_result := pg_temp.call(v_admin, a, 'select public.my_creator_activity(50)');
  if jsonb_typeof(v_result) is distinct from 'array' or jsonb_array_length(v_result) <> 2 then raise exception 'FAIL 2: Ana''s activity read %', v_result; end if;
  if v_result -> 0 ->> 'kind' is distinct from 'remix' or v_result -> 0 ->> 'game' is distinct from 'sqlact-ana' or v_result -> 0 ->> 'title' is distinct from 'Ana Hop'
    or v_result -> 0 ->> 'remix' is distinct from 'sqlact-ben-ana' or v_result -> 0 ->> 'by_handle' is distinct from 'sqlact_ben' or v_result -> 0 ->> 'by_name' is distinct from 'sqlact_ben' then
    raise exception 'FAIL 2: the remix row read %', v_result -> 0;
  end if;
  if v_result -> 1 ->> 'kind' is distinct from 'record' or v_result -> 1 ->> 'game' is distinct from 'sqlact-ana' or v_result -> 1 ->> 'by_handle' is distinct from 'sqlact_ben' or v_result -> 1 -> 'score' is distinct from '120'::jsonb then
    raise exception 'FAIL 2: the record row read %', v_result -> 1;
  end if;
  passed := passed || 'my_creator_activity: a remix row and a record row, newest first, the handle named'::text;

  -- 3. Tia's activity: the remix of her game, never a record row (a teen's game keeps no record).
  v_result := pg_temp.call(v_admin, t, 'select public.my_creator_activity(50)');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'kind' is distinct from 'remix' or v_result -> 0 ->> 'game' is distinct from 'sqlact-tia' then
    raise exception 'FAIL 3: Tia''s activity read %', v_result;
  end if;
  passed := passed || 'a teen''s rows: the remix, no record'::text;

  -- 4. Ben's and Cal's: nothing happened to their games; a remix is not a remix of itself. The limit holds. No session: 42501.
  v_result := pg_temp.call(v_admin, b, 'select public.my_creator_activity(50)');
  if v_result is distinct from '[]'::jsonb then raise exception 'FAIL 4: Ben''s activity read %', v_result; end if;
  v_result := pg_temp.call(v_admin, c, 'select public.my_creator_activity(50)');
  if v_result is distinct from '[]'::jsonb then raise exception 'FAIL 4: Cal''s activity read %', v_result; end if;
  v_result := pg_temp.call(v_admin, a, 'select public.my_creator_activity(1)');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'kind' is distinct from 'remix' then raise exception 'FAIL 4: the limit read %', v_result; end if;
  v_result := pg_temp.anon(v_admin, 'select public.my_creator_activity(50)');
  if v_result ->> 'code' is distinct from '42501' then raise exception 'FAIL 4: without a session %', v_result; end if;
  passed := passed || 'empty for the others, the limit, 42501 without a session'::text;

  -- 5. The holder unnamed without a public creator page: Ben's games hidden, his handle leaves the record row.
  update public.games set status = 'hidden' where submitted_by = b;
  v_result := pg_temp.call(v_admin, a, 'select public.my_creator_activity(50)');
  if jsonb_array_length(v_result) <> 1 or v_result -> 0 ->> 'kind' is distinct from 'record' or v_result -> 0 -> 'by_handle' is distinct from 'null'::jsonb then
    raise exception 'FAIL 5: with Ben''s games hidden, Ana''s activity read %', v_result;
  end if;
  v_result := pg_temp.anon(v_admin, 'select public.creator_page(''sqlact_ana'')');
  if v_result -> 'remixes' is distinct from '0'::jsonb then raise exception 'FAIL 5: Ana''s remixes with Ben''s games hidden read %', v_result -> 'remixes'; end if;
  passed := passed || 'a holder without a public page is unnamed; a hidden remix is not counted'::text;

  raise exception 'PASS creator_activity: % (nothing kept)', array_to_string(passed, '; ');
end $test$;
