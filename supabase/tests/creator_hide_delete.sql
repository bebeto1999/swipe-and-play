-- A creator hides or deletes one of their own games (20261216010000_creator_hide_delete.sql): public.hide_my_game,
-- public.show_my_game, public.delete_my_game; games.status 'private'; private.restore_game and private.publish_game
-- re-made; the preview trigger fires only when a game leaves the feed or its creator's hide for review or hidden. Run in
-- the SQL editor after the migration, as ONE query: the closing error rolls everything back (a dry run), on any project.
-- Written with the migration.
-- TRIAL-RUN on production on 2026-12-16 (the migration twice, then this test, as ONE query, rolled back by the closing
-- error): PASS, all 10 checks, on the second run. The first stopped in the setup on comments_body_passed (a comment with
-- a body needs verdict 'passed'), so Bo's comment now says status 'visible', verdict 'passed'. A read afterwards found
-- nothing left behind.
--
-- One DO block, as the editor's admin. It adds a TEST service secret (a hash only; the real one is never needed) and makes
-- four adult accounts: Ana (the creator, with five Studio games: g1 hidden and shown again, g2 taken down while hidden, g3
-- deleted, g4 held by a report, g5 shown again after reports), Bo (a player with a like, a save, a comment, a moment and
-- a story on Ana's game) and two reporters. Checks:
--   1. hide: a published game becomes private, its preview kept, logged; players read nothing of it (RLS), Ana's own
--      list (my_games_reactions) still has it, as private; hiding it again answers as it is;
--   2. refused out loud, nothing changed: without a session, somebody else's game, a game that is not there, a game with
--      no creator (catalog), a game a report holds or the owner took down (55000 held), for hide and for show again;
--   3. moderation never shows a private game: a report does not pull it; the owner's restore_game dismisses the report
--      and leaves it private; publish_game refuses it;
--   4. Publish again takes no update for a private game (open_review: 55000 held);
--   5. show again: back in the feed, its preview kept, logged; showing it again answers as it is;
--   6. taken down while private: the preview goes (as any take-down), the creator cannot show it, the owner's restore
--      brings it back PRIVATE (the log says where it came from), then the creator shows it again;
--   7. show again with a report that came while it was hidden: it goes to review, as a report would have left it;
--   8. delete: somebody else cannot; the creator's call removes the game and every row that names it (likes, saves,
--      play history, players' bests, challenges, the comment and the moment by cascade, the reviews that published it
--      and the update still queued), keeps the story (without the game), the refused review, the reports and the log;
--      it answers the builds (the game's own and its update's) and the media keys (the moment's video and poster, the
--      deleted reviews' zips); deleting it again is P0002;
--   9. a held game can still be deleted by its creator;
--  10. the table and the grants: status takes 'private' and nothing new beyond it; no client calls the three without a
--      session.
-- The block ALWAYS ends with an error on purpose, so nothing it made or changed is kept: "PASS" when every check held,
-- or "FAIL" with the first one that did not.
--
-- Mind the order: a call that writes is its own statement before any IF that reads the tables it wrote.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqlsvc-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  x uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  g1 text := 'u-a1a1a1a1a1a1';
  g2 text := 'u-a2a2a2a2a2a2';
  g3 text;
  g4 text := 'u-a4a4a4a4a4a4';
  g5 text := 'u-a5a5a5a5a5a5';
  v_catalog text := 'sqlhd-catalog';
  v_video text := 'creator/u-a1a1a1a1a1a1/preview.0123abcd.mp4';
  v_poster text := 'creator/u-a1a1a1a1a1a1/poster.0123abcd.webp';
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  r3 uuid := gen_random_uuid();
  r4 uuid := gen_random_uuid();
  v_moment uuid := gen_random_uuid();
  v_story uuid;
  v_result jsonb;
  v_case record;
  v_n bigint;
  passed text[] := '{}';
begin
  -- A call as a signed-in player; returns the call's jsonb, or {"code": <SQLSTATE>, "message", "hint"}.
  create function pg_temp.call(p_admin text, p_user uuid, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_hint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'hint', v_hint);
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
  create function pg_temp.hide(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.hide_my_game(%L)', p_game)) $f$;
  create function pg_temp.show(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.show_my_game(%L)', p_game)) $f$;
  create function pg_temp.del(p_admin text, p_user uuid, p_game text)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, format('select public.delete_my_game(%L)', p_game)) $f$;
  create function pg_temp.status(p_game text) returns text language sql as $f$ select g.status from public.games g where g.id = p_game $f$;
  -- How many rows of public.games a player reads (RLS) for this id.
  create function pg_temp.seen(p_admin text, p_user uuid, p_game text)
  returns bigint language sql as $f$ select (pg_temp.call(p_admin, p_user, format('select to_jsonb(count(*)) from public.games g where g.id = %L', p_game)))::text::bigint $f$;
  -- The status Ana's own list gives a game (null: not listed).
  create function pg_temp.listed(p_admin text, p_user uuid, p_game text)
  returns text language sql as $f$
    select e ->> 'status' from jsonb_array_elements(pg_temp.call(p_admin, p_user, 'select public.my_games_reactions()') -> 'games') e where e ->> 'game' = p_game
  $f$;
  create function pg_temp.logged(p_game text, p_action text, p_to text) returns boolean language sql as $f$
    select exists (select 1 from private.moderation_log l where l.game = p_game and l.action = p_action and l.to_status = p_to)
  $f$;
  create function pg_temp.sha(p_n integer) returns text language sql as $f$ select lpad(to_hex(p_n), 64, 'e') $f$;
  create function pg_temp.build_of(p_id uuid) returns text language sql as $f$ select 'u-' || left(replace(p_id::text, '-', ''), 12) $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  values (a, 'authenticated', 'authenticated', false, '{"given_name":"Ana"}'::jsonb),
    (b, 'authenticated', 'authenticated', false, '{"given_name":"Bo"}'::jsonb),
    (x, 'authenticated', 'authenticated', false, '{"given_name":"Xe"}'::jsonb),
    (y, 'authenticated', 'authenticated', false, '{"given_name":"Yu"}'::jsonb);
  insert into public.profiles (id, former_guest_id, kind, age_band, deleted_at, handle, creator_status)
  values (a, 'guestHdA', 'account', 'adult', null, 'sqlhd_ana', 'visible'),
    (b, 'guestHdB', 'account', 'adult', null, 'sqlhd_bo', 'visible'),
    (x, 'guestHdX', 'account', 'adult', null, 'sqlhd_xe', 'visible'),
    (y, 'guestHdY', 'account', 'adult', null, 'sqlhd_yu', 'visible');
  -- g3's first build and its update are reviews of Ana's (the game's id is its first review's build id).
  g3 := pg_temp.build_of(r1);
  insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, build_url, status, submitted_by, published_at, created_at)
  select v.id, 'submitted', 'html5', v.title, 'sqlhd_ana', 'sqlhd_ana', false, 'runner', '{}', 'short', '/u/' || v.id || '/', 'published', a, now() - interval '10 days', now() - interval '10 days'
  from (values (g1, 'Hide Me'), (g2, 'Taken Down'), (g3, 'Delete Me'), (g4, 'Held'), (g5, 'Reported Meanwhile')) as v(id, title);
  insert into public.games (id, source, template, title, creator, category, moods, length, build_url, status, published_at, created_at)
  values (v_catalog, 'submitted', 'html5', 'A House Game', 'Swipe & Play', 'runner', '{}', 'short', '/u/' || v_catalog || '/', 'published', now(), now());
  update public.games g set preview_video = v_video, preview_poster = v_poster where g.id = g1;
  update public.games g set preview_video = 'creator/' || g2 || '/preview.0123abcd.mp4', preview_poster = 'creator/' || g2 || '/poster.0123abcd.webp' where g.id = g2;

  -- 1. Hide: off every list, its preview kept, logged; still in Ana's own list.
  if pg_temp.seen(v_admin, b, g1) <> 1 then
    raise exception 'FAIL 1: Bo does not read the published game to begin with';
  end if;
  v_result := pg_temp.hide(v_admin, a, g1);
  if v_result is distinct from jsonb_build_object('game', g1, 'status', 'private') then
    raise exception 'FAIL 1: hide answered %', v_result;
  end if;
  if pg_temp.status(g1) is distinct from 'private'
    or not exists (select 1 from public.games g where g.id = g1 and g.preview_video = v_video and g.preview_poster = v_poster) then
    raise exception 'FAIL 1: the hidden game: %', (select to_jsonb(g) from public.games g where g.id = g1);
  end if;
  if not pg_temp.logged(g1, 'hide', 'private') then
    raise exception 'FAIL 1: the hide was not logged';
  end if;
  if pg_temp.seen(v_admin, b, g1) <> 0 or pg_temp.seen(v_admin, a, g1) <> 0 or (pg_temp.anon(v_admin, format('select to_jsonb(count(*)) from public.games g where g.id = %L', g1)))::text <> '0' then
    raise exception 'FAIL 1: a player still reads the hidden game';
  end if;
  if pg_temp.listed(v_admin, a, g1) is distinct from 'private' then
    raise exception 'FAIL 1: Ana''s own list gives the hidden game as %', pg_temp.listed(v_admin, a, g1);
  end if;
  v_result := pg_temp.hide(v_admin, a, g1);
  if v_result is distinct from jsonb_build_object('game', g1, 'status', 'private') then
    raise exception 'FAIL 1: hiding it again answered %', v_result;
  end if;
  passed := passed || 'hide: published to private, preview kept, logged, read by no player, still in the creator''s own list'::text;

  -- 2. Refused out loud, nothing changed.
  update public.games g set status = 'review' where g.id = g4;
  for v_case in select * from (values
    ('somebody else''s game', b, g5, 'P0002', null),
    ('a game that is not there', a, 'u-000000000000', 'P0002', null),
    ('no game at all', a, null, 'P0002', null),
    ('a game with no creator', a, v_catalog, 'P0002', null),
    ('a game a report holds', a, g4, '55000', 'held')
  ) as t(what, who, game, code, hint) loop
    v_result := pg_temp.hide(v_admin, v_case.who, v_case.game);
    if v_result ->> 'code' is distinct from v_case.code or (v_case.hint is not null and v_result ->> 'hint' is distinct from v_case.hint) then
      raise exception 'FAIL 2: hiding % was not refused with % %: %', v_case.what, v_case.code, v_case.hint, v_result;
    end if;
    v_result := pg_temp.show(v_admin, v_case.who, v_case.game);
    if v_result ->> 'code' is distinct from v_case.code or (v_case.hint is not null and v_result ->> 'hint' is distinct from v_case.hint) then
      raise exception 'FAIL 2: showing % again was not refused with % %: %', v_case.what, v_case.code, v_case.hint, v_result;
    end if;
  end loop;
  update public.games g set status = 'hidden' where g.id = g4;
  v_result := pg_temp.show(v_admin, a, g4);
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'held' then
    raise exception 'FAIL 2: showing a game the owner took down: %', v_result;
  end if;
  v_result := pg_temp.hide(v_admin, a, g4);
  if v_result ->> 'code' is distinct from '55000' then
    raise exception 'FAIL 2: hiding a game the owner took down: %', v_result;
  end if;
  for v_case in select * from (values ('hide', 'select public.hide_my_game(%L)'), ('show', 'select public.show_my_game(%L)'), ('delete', 'select public.delete_my_game(%L)')) as t(what, sql) loop
    v_result := pg_temp.anon(v_admin, format(v_case.sql, g5));
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL 2: % without a session: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.status(g4) is distinct from 'hidden' or pg_temp.status(g5) is distinct from 'published' or pg_temp.status(v_catalog) is distinct from 'published' then
    raise exception 'FAIL 2: a refused call changed a game';
  end if;
  passed := passed || 'refused: no session, somebody else''s, not there, no creator, held or taken down (55000 held); nothing changed'::text;

  -- 3. Moderation never shows a private game.
  insert into public.reports (id, reporter, game, reason) values ('sqlhdrep0001', x, g1, 'broken');
  if pg_temp.status(g1) is distinct from 'private' then
    raise exception 'FAIL 3: a report pulled the private game to %', pg_temp.status(g1);
  end if;
  v_result := private.restore_game(g1, 'sql test');
  if v_result ->> 'to' is distinct from 'private' or (v_result ->> 'reports_dismissed')::integer <> 1 then
    raise exception 'FAIL 3: restore_game answered %', v_result;
  end if;
  if pg_temp.status(g1) is distinct from 'private' or exists (select 1 from public.reports r where r.game = g1 and r.status = 'open') then
    raise exception 'FAIL 3: after restore_game the game is % (open reports: %)', pg_temp.status(g1), (select count(*) from public.reports r where r.game = g1 and r.status = 'open');
  end if;
  begin
    perform private.publish_game(g1, 'sql test');
    raise exception 'FAIL 3: publish_game published a private game' using errcode = 'P0001';
  exception when object_not_in_prerequisite_state then null;
  end;
  if pg_temp.status(g1) is distinct from 'private' then
    raise exception 'FAIL 3: publish_game changed the private game to %', pg_temp.status(g1);
  end if;
  passed := passed || 'moderation never shows a private game: a report does not pull it, restore_game keeps it private, publish_game refuses it'::text;

  -- 4. Publish again takes no update for a private game.
  v_n := (select count(*) from public.reviews r where r.user_id = a);
  v_result := pg_temp.call(v_admin, a, format('select public.open_review(%L, %L::jsonb)', v_secret, jsonb_build_object('sha256', pg_temp.sha(1), 'bytes', 2048, 'replaces', g1)));
  if v_result ->> 'code' is distinct from '55000' or v_result ->> 'hint' is distinct from 'held' then
    raise exception 'FAIL 4: an update of a private game: %', v_result;
  end if;
  if (select count(*) from public.reviews r where r.user_id = a) <> v_n or pg_temp.status(g1) is distinct from 'private' then
    raise exception 'FAIL 4: a refused update stored a review or changed the game';
  end if;
  passed := passed || 'Publish again takes no update for a private game (55000 held), nothing stored'::text;

  -- 5. Show again: back in the feed, preview kept, logged.
  v_result := pg_temp.show(v_admin, a, g1);
  if v_result is distinct from jsonb_build_object('game', g1, 'status', 'published') then
    raise exception 'FAIL 5: show again answered %', v_result;
  end if;
  if not exists (select 1 from public.games g where g.id = g1 and g.status = 'published' and g.preview_video = v_video and g.preview_poster = v_poster) then
    raise exception 'FAIL 5: the game shown again: %', (select to_jsonb(g) from public.games g where g.id = g1);
  end if;
  if not pg_temp.logged(g1, 'show', 'published') or pg_temp.seen(v_admin, b, g1) <> 1 then
    raise exception 'FAIL 5: not logged, or Bo does not read it again';
  end if;
  v_result := pg_temp.show(v_admin, a, g1);
  if v_result is distinct from jsonb_build_object('game', g1, 'status', 'published') then
    raise exception 'FAIL 5: showing it again a second time answered %', v_result;
  end if;
  passed := passed || 'show again: private to published, preview kept, logged, read again; again answers as it is'::text;

  -- 6. Taken down while private: back to private by the owner's restore, then shown by its creator.
  v_result := pg_temp.hide(v_admin, a, g2);
  v_result := private.remove_game(g2, 'sql test: taken down while hidden');
  if pg_temp.status(g2) is distinct from 'hidden'
    or exists (select 1 from public.games g where g.id = g2 and (g.preview_video is not null or g.preview_poster is not null)) then
    raise exception 'FAIL 6: the take-down of a private game: %', (select to_jsonb(g) from public.games g where g.id = g2);
  end if;
  v_result := pg_temp.show(v_admin, a, g2);
  if v_result ->> 'code' is distinct from '55000' or pg_temp.status(g2) is distinct from 'hidden' then
    raise exception 'FAIL 6: the creator showed a game the owner took down: %', v_result;
  end if;
  v_result := private.restore_game(g2, 'sql test');
  if v_result ->> 'from' is distinct from 'hidden' or v_result ->> 'to' is distinct from 'private' or pg_temp.status(g2) is distinct from 'private' then
    raise exception 'FAIL 6: restore_game of a game taken down while private: %', v_result;
  end if;
  v_result := pg_temp.show(v_admin, a, g2);
  if v_result ->> 'status' is distinct from 'published' or pg_temp.status(g2) is distinct from 'published' then
    raise exception 'FAIL 6: the creator could not show it again after the restore: %', v_result;
  end if;
  passed := passed || 'taken down while private: preview gone, the creator cannot show it, restore_game brings it back private, then the creator shows it'::text;

  -- 7. A report that came while it was hidden: show again sends it to review.
  v_result := pg_temp.hide(v_admin, a, g5);
  insert into public.reports (id, reporter, game, reason) values ('sqlhdrep0002', y, g5, 'scary');
  v_result := pg_temp.show(v_admin, a, g5);
  if v_result ->> 'status' is distinct from 'review' or pg_temp.status(g5) is distinct from 'review' or not pg_temp.logged(g5, 'show', 'review') then
    raise exception 'FAIL 7: show again with an open report: % (now %)', v_result, pg_temp.status(g5);
  end if;
  if pg_temp.seen(v_admin, b, g5) <> 0 then
    raise exception 'FAIL 7: Bo reads a game in review';
  end if;
  passed := passed || 'show again with a report from while it was hidden goes to review, as the report would have left it'::text;

  -- 8. Delete: everything that names the game goes; the story, the refused review, the reports and the log stay.
  insert into public.reviews (id, user_id, key, sha256, bytes, status, game, replaces, claims, claimed_at, finished_at, created_at, reasons)
  values (r1, a, 'reviews/' || a::text || '/' || pg_temp.sha(11) || '.zip', pg_temp.sha(11), 2048, 'published', g3, null, 1, now() - interval '10 days', now() - interval '10 days', now() - interval '10 days', '[]'::jsonb),
    (r2, a, 'reviews/' || a::text || '/' || pg_temp.sha(12) || '.zip', pg_temp.sha(12), 2048, 'published', g3, g3, 1, now() - interval '5 days', now() - interval '5 days', now() - interval '5 days', '[]'::jsonb),
    (r3, a, 'reviews/' || a::text || '/' || pg_temp.sha(13) || '.zip', pg_temp.sha(13), 2048, 'queued', null, g3, 0, null, null, now() - interval '1 minute', '[]'::jsonb),
    (r4, a, 'reviews/' || a::text || '/' || pg_temp.sha(14) || '.zip', pg_temp.sha(14), 2048, 'refused', null, g3, 1, now() - interval '2 days', now() - interval '2 days', now() - interval '2 days', '[{"reason":"words"}]'::jsonb);
  update public.games g set build_url = '/u/' || pg_temp.build_of(r2) || '/' where g.id = g3;
  insert into public.likes (user_id, game) values (b, g3);
  insert into public.saves (user_id, game) values (b, g3);
  insert into public.play_history (user_id, game, first_at, last_at, plays, seconds) values (b, g3, now() - interval '1 day', now(), 3, 42);
  insert into public.game_bests (game, user_id, best, at) values (g3, b, 99, now());
  insert into public.challenges (user_id, kind, id, game, target, at) values (b, 'sent', 'sqlhdchal1', g3, 99, now());
  insert into public.comments (game_id, author, author_handle, body, status, verdict) values (g3, b, 'sqlhd_bo', 'Nice one', 'visible', 'passed');
  insert into public.moments (id, user_id, game, kind, score, caption, video, poster, status)
  values (v_moment, b, g3, 'best', 99, 'My best', 'moments/' || b::text || '/' || v_moment::text || '.0123abcd.mp4', 'moments/' || b::text || '/' || v_moment::text || '.0123abcd.webp', 'error');
  insert into public.teasers (user_id, game, source) values (b, g3, 'import') returning id into v_story;
  insert into public.reports (id, reporter, game, reason) values ('sqlhdrep0003', x, g3, 'copied');
  -- Somebody else cannot delete it.
  v_result := pg_temp.del(v_admin, b, g3);
  if v_result ->> 'code' is distinct from 'P0002' or pg_temp.status(g3) is null then
    raise exception 'FAIL 8: Bo deleted Ana''s game: %', v_result;
  end if;
  v_result := pg_temp.del(v_admin, a, g3);
  if v_result ->> 'game' is distinct from g3 or (v_result ->> 'deleted')::boolean is distinct from true then
    raise exception 'FAIL 8: delete answered %', v_result;
  end if;
  if v_result -> 'builds' is distinct from (select jsonb_agg(s order by s) from unnest(array[g3, pg_temp.build_of(r2)]) s) then
    raise exception 'FAIL 8: the builds to delete: %', v_result -> 'builds';
  end if;
  if (select array_agg(e order by e) from jsonb_array_elements_text(v_result -> 'media') e) is distinct from (select array_agg(s order by s) from unnest(array[
      'moments/' || b::text || '/' || v_moment::text || '.0123abcd.mp4', 'moments/' || b::text || '/' || v_moment::text || '.0123abcd.webp',
      'reviews/' || a::text || '/' || pg_temp.sha(11) || '.zip', 'reviews/' || a::text || '/' || pg_temp.sha(12) || '.zip', 'reviews/' || a::text || '/' || pg_temp.sha(13) || '.zip']) s) then
    raise exception 'FAIL 8: the media keys to delete: %', v_result -> 'media';
  end if;
  if pg_temp.status(g3) is not null
    or exists (select 1 from public.likes l where l.game = g3) or exists (select 1 from public.saves s where s.game = g3)
    or exists (select 1 from public.play_history h where h.game = g3) or exists (select 1 from public.game_bests gb where gb.game = g3)
    or exists (select 1 from public.challenges c where c.game = g3) or exists (select 1 from public.comments c where c.game_id = g3)
    or exists (select 1 from public.moments m where m.id = v_moment) or exists (select 1 from public.reviews r where r.id in (r1, r2, r3)) then
    raise exception 'FAIL 8: a row that names the deleted game is left';
  end if;
  if not exists (select 1 from public.teasers t where t.id = v_story and t.game is null) or not exists (select 1 from public.reviews r where r.id = r4)
    or not exists (select 1 from public.reports r where r.id = 'sqlhdrep0003') or not pg_temp.logged(g3, 'delete', 'deleted') then
    raise exception 'FAIL 8: the story, the refused review, the report or the log went with the game';
  end if;
  v_result := pg_temp.del(v_admin, a, g3);
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL 8: deleting it again: %', v_result;
  end if;
  passed := passed || 'delete: only by its creator; every row that names it goes, the story stays without it; answers its builds and media keys'::text;

  -- 9. A held game can still be deleted.
  v_result := pg_temp.del(v_admin, a, g4);
  if (v_result ->> 'deleted')::boolean is distinct from true or pg_temp.status(g4) is not null or v_result -> 'builds' is distinct from jsonb_build_array(g4) then
    raise exception 'FAIL 9: deleting a game the owner took down: %', v_result;
  end if;
  passed := passed || 'a game the owner took down can still be deleted by its creator'::text;

  -- 10. The table's own guard.
  begin
    update public.games g set status = 'gone' where g.id = g1;
    raise exception 'FAIL 10: games.status took an unknown value' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'games.status takes private and nothing else new'::text;

  raise exception 'PASS: all % creator hide and delete checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
