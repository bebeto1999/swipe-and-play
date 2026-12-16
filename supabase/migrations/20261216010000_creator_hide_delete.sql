-- A creator hides or deletes ONE of their own games (the owner, 2026-12-16: can a creator make one of their games private,
-- or remove it from the feed?). Until now a creator could do neither: only Delete my data took their games (all of them),
-- and the owner removed a single game by hand (supabase/ops/remove-game.sql). From now on, under Create, "Your games":
--
--   Hide        the game leaves the feed, Discover, search, the creator's profile and every share; only its creator sees
--               it, in Your games, and can show it again. Its likes, comments, saves, plays, best scores, crowns and
--               preview video are all kept.
--   Show again  back where it was.
--   Delete      gone for good, like remove-game.sql: the games row (its comments, best scores, weekly bests, crown
--               alerts, milestones, moments and its place on the shelves go with it, on delete cascade; a story that
--               tagged it stays, without the game), the likes, saves, play history, players' bests and challenges that
--               name it as text, and the reviews that published it. Its files in the media bucket (every build under
--               games/<build id>/, its preview under creator/<game id>/, the moments' videos and posters, the reviews'
--               zips) are deleted by DELETE /api/games/<id> (apps/api/src/gameDelete.ts), which calls delete_my_game with
--               the creator's own token and deletes what it answers.
--
-- A creator's hide is its OWN state, never moderation's, and one can never undo the other:
--   * a new games.status value, 'private' (every feed, shelf, search, profile, share and story already reads only
--     status = 'published', and RLS lets players read only those rows, so a private game is shown nowhere);
--   * hide only from 'published', show again only from 'private': a game a report holds ('review') or the owner took down
--     ('hidden') can be neither hidden nor shown by its creator (55000, hint held); it can still be deleted;
--   * moderation never shows a private game: a report does not pull it (the pull reads 'published' only) and the owner's
--     private.restore_game leaves a private game private (re-made below: its reports dismissed, the game unchanged), and
--     brings a game the owner took down while it was private back as private (the log says where it came from); the
--     owner's private.publish_game refuses a private game;
--   * showing it again brings it back as a report would have left it: if enough players reported it meanwhile (the pull's
--     own count and threshold), it goes to review instead of the feed;
--   * Publish again from the Studio takes no update for a private game (open_review and finish_review already refuse any
--     game that is not 'published', unchanged here: 55000 hint held, "not in the feed right now"), so a hidden game stays
--     hidden;
--   * a private game keeps its preview video: the trigger that clears a preview when a game leaves 'published' (from
--     20261210070000_previews.sql) is re-made to fire only when a game leaves 'published' or 'private' for 'review' or
--     'hidden' (a report or the owner), never on hide or show again.
-- Every hide, show again and delete is written to private.moderation_log (actor 'creator'), so the owner's trail stays
-- whole (reports and the log name a game by text and stay after a delete).
--
--   1. public.games: status may be 'private'.
--   2. private.moderation_log: the actions 'hide', 'show' and 'delete'.
--   3. public.hide_my_game(game), public.show_my_game(game), public.delete_my_game(game): signed-in callers, their own
--      Studio games (source 'submitted', submitted_by the caller) only; security definer, search_path ''.
--   4. private.restore_game, private.publish_game (the owner's): a private game stays private.
--   5. The preview trigger: hide and show again keep the preview.
-- public.my_games_reactions (Your games' list) already answers every game of the caller with its status: unchanged.
--
-- NOT APPLIED: it goes up with the owner's go, BEFORE the web deploy (the app's Hide, Show again and Delete call these
-- functions; before them, the buttons say it did not work and nothing changes). The test: supabase/tests/creator_hide_delete.sql.
-- TRIAL-RUN on production on 2026-12-16 (this file twice, then the test, as ONE query, rolled back by the test's closing
-- error): PASS, all 10 checks. A read afterwards found nothing left behind: none of the three functions, the status and
-- log checks and the preview trigger as before, no private game.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. A game its creator hid.
-- ---------------------------------------------------------------------------------------------
alter table public.games drop constraint if exists games_status_check;
alter table public.games add constraint games_status_check check (status in ('published', 'hidden', 'review', 'private'));

comment on column public.games.status is 'published (in the feed), review (a report pulled it; the owner decides), hidden (the owner took it down), private (its creator hid it, 2026-12-16: only they see it, in Your games, and only they show it again).';

-- ---------------------------------------------------------------------------------------------
-- 2. The creator's own actions in the moderation log.
-- ---------------------------------------------------------------------------------------------
alter table private.moderation_log drop constraint if exists moderation_log_action_check;
alter table private.moderation_log add constraint moderation_log_action_check check (action in ('pull', 'restore', 'remove', 'publish', 'withdraw', 'hide', 'show', 'delete'));

-- ---------------------------------------------------------------------------------------------
-- 3. The creator's three calls.
-- ---------------------------------------------------------------------------------------------

-- Hide: one of the caller's own Studio games leaves every list, only from the feed. Already private: answered as it is.
-- Refused: no session (42501), no such game of the caller (P0002), held by a report or taken down (55000, hint held).
create or replace function public.hide_my_game(p_game text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
begin
  if v_user is null then
    raise exception 'hide_my_game needs a signed-in user' using errcode = '42501';
  end if;
  select g.status into v_status
  from public.games g
  where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user
  for update;
  if v_status is null then
    raise exception 'hide_my_game: no game % of this player', coalesce(p_game, '(none)') using errcode = 'P0002';
  end if;
  if v_status = 'private' then
    return jsonb_build_object('game', p_game, 'status', 'private');
  end if;
  if v_status <> 'published' then
    raise exception 'hide_my_game: % is % and cannot be hidden by its creator', p_game, v_status using errcode = '55000', hint = 'held';
  end if;
  update public.games g set status = 'private', updated_at = pg_catalog.now()
  where g.id = p_game and g.status = 'published';
  insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
  values (p_game, 'hide', 'published', 'private', 0, 'creator');
  return jsonb_build_object('game', p_game, 'status', 'private');
end;
$$;

comment on function public.hide_my_game(text) is 'A creator hides one of their own Studio games (2026-12-16): published becomes private (off the feed, Discover, search, their profile and shares; likes, comments, scores and preview kept). Only from published; already private answers as it is; held or taken down: 55000 hint held. Logged.';

revoke all on function public.hide_my_game(text) from public, anon;
grant execute on function public.hide_my_game(text) to authenticated;

-- Show again: a game the caller hid goes back to the feed, or to review when enough players reported it meanwhile (the
-- pull's own count and threshold, as private.pull_reported_game). Already published: answered as it is. Refused: no
-- session (42501), no such game of the caller (P0002), held by a report or taken down (55000, hint held).
create or replace function public.show_my_game(p_game text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_open integer;
  v_to text := 'published';
begin
  if v_user is null then
    raise exception 'show_my_game needs a signed-in user' using errcode = '42501';
  end if;
  select g.status into v_status
  from public.games g
  where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user
  for update;
  if v_status is null then
    raise exception 'show_my_game: no game % of this player', coalesce(p_game, '(none)') using errcode = 'P0002';
  end if;
  if v_status = 'published' then
    return jsonb_build_object('game', p_game, 'status', 'published');
  end if;
  if v_status <> 'private' then
    raise exception 'show_my_game: % is % and only the review brings it back', p_game, v_status using errcode = '55000', hint = 'held';
  end if;
  select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
  from public.reports r
  where r.game = p_game and r.status = 'open'
    and not exists (
      select 1 from public.reports d
      where d.game = r.game and d.reporter = r.reporter and d.status = 'dismissed'
    );
  if v_open >= private.pull_threshold(p_game) then
    v_to := 'review';
  end if;
  update public.games g set status = v_to, updated_at = pg_catalog.now()
  where g.id = p_game and g.status = 'private';
  insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
  values (p_game, 'show', 'private', v_to, v_open, 'creator');
  return jsonb_build_object('game', p_game, 'status', v_to);
end;
$$;

comment on function public.show_my_game(text) is 'A creator shows again one of their own Studio games they hid (2026-12-16): private becomes published, or review when its open reports reach the pull threshold. Only from private; already published answers as it is; held or taken down: 55000 hint held. Logged.';

revoke all on function public.show_my_game(text) from public, anon;
grant execute on function public.show_my_game(text) to authenticated;

-- Delete: one of the caller's own Studio games goes for good, whatever its status, in one transaction (as
-- supabase/ops/remove-game.sql): the likes, saves, play history, players' bests and challenges that name it as text; the
-- caller's reviews that published it, and those still uploading or queued that would update it (else a passing update
-- would come back as a new game); then the games row (the rest on delete cascade; a story keeps its row, without the game).
-- Answers what the bucket still holds, for DELETE /api/games/<id> to delete: `builds`, the build ids whose files are under
-- games/<build id>/ (the game's own id and every build of a review that published it), and `media`, the keys of the
-- moments' videos and posters that went with it and of the deleted reviews' zips (the preview is under creator/<game id>/,
-- which the function deletes by the game's id). Refused: no session (42501), no such game of the caller (P0002).
create or replace function public.delete_my_game(p_game text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_builds jsonb;
  v_moments jsonb;
  v_zips jsonb;
begin
  if v_user is null then
    raise exception 'delete_my_game needs a signed-in user' using errcode = '42501';
  end if;
  select g.status into v_status
  from public.games g
  where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user
  for update;
  if v_status is null then
    raise exception 'delete_my_game: no game % of this player', coalesce(p_game, '(none)') using errcode = 'P0002';
  end if;

  -- What the bucket holds, read before the rows go.
  select coalesce(jsonb_agg(b.build order by b.build), '[]'::jsonb) into v_builds
  from (
    select p_game as build
    union
    select 'u-' || left(replace(r.id::text, '-', ''), 12)
    from public.reviews r
    where r.user_id = v_user and r.status = 'published' and r.game = p_game
  ) b;
  select coalesce(jsonb_agg(k.key order by k.key), '[]'::jsonb) into v_moments
  from (
    select m.video as key from public.moments m where m.game = p_game and m.video is not null
    union
    select m.poster from public.moments m where m.game = p_game and m.poster is not null
  ) k;

  delete from public.likes x where x.game = p_game;
  delete from public.saves x where x.game = p_game;
  delete from public.play_history x where x.game = p_game;
  delete from public.game_bests x where x.game = p_game;
  delete from public.challenges x where x.game = p_game;
  with gone as (
    delete from public.reviews r
    where r.user_id = v_user
      and ((r.status = 'published' and r.game = p_game) or (r.status in ('uploading', 'queued') and r.replaces = p_game))
    returning r.key
  )
  select coalesce(jsonb_agg(gone.key order by gone.key), '[]'::jsonb) into v_zips from gone;
  delete from public.games g where g.id = p_game and g.source = 'submitted' and g.submitted_by = v_user;
  insert into private.moderation_log (game, action, from_status, to_status, reports, actor)
  values (p_game, 'delete', v_status, 'deleted', 0, 'creator');
  return jsonb_build_object('game', p_game, 'deleted', true, 'builds', v_builds, 'media', v_moments || v_zips);
end;
$$;

comment on function public.delete_my_game(text) is 'A creator deletes one of their own Studio games for good (2026-12-16), whatever its status: the rows that name it as text, its published reviews and the updates of it still waiting, then the games row (the rest on delete cascade). Answers builds (games/<build id>/ in the bucket) and media (moments'' files, reviews'' zips) for DELETE /api/games/<id>. Logged.';

revoke all on function public.delete_my_game(text) from public, anon;
grant execute on function public.delete_my_game(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The owner's restore and publish never show a game its creator hid.
-- ---------------------------------------------------------------------------------------------

-- 20261118200000_moderation.sql's, copied whole; a private game stays private (its open reports are still dismissed),
-- and a game the owner took down while it was private comes back private (the last remove in the log says so).
create or replace function private.restore_game(p_game text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
  -- 2026-12-16 (a creator's hide): where it goes back to.
  v_to text := 'published';
begin
  select g.status into v_from from public.games g where g.id = p_game for update;
  if not found then
    raise exception 'restore_game: no game %', p_game using errcode = 'P0002';
  end if;
  if v_from = 'private' or (v_from = 'hidden' and (
    select l.from_status from private.moderation_log l
    where l.game = p_game and l.action = 'remove'
    order by l.at desc, l.id desc
    limit 1
  ) = 'private') then
    v_to := 'private';
  end if;
  update public.games g set status = v_to, updated_at = pg_catalog.now() where g.id = p_game;
  update public.reports r set status = 'dismissed' where r.game = p_game and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (p_game, 'restore', v_from, v_to, v_reports, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('game', p_game, 'action', 'restore', 'from', v_from, 'to', v_to, 'reports_dismissed', v_reports);
end;
$$;

revoke all on function private.restore_game(text, text) from public, anon, authenticated;

-- 20261118235000_creator_games.sql's, copied whole; refuses a game its creator hid.
create or replace function private.publish_game(p_game text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_by uuid;
begin
  select g.status, g.submitted_by into v_from, v_by from public.games g where g.id = p_game for update;
  if not found then
    raise exception 'publish_game: no game %', p_game using errcode = 'P0002';
  end if;
  if v_by is null then
    raise exception 'publish_game: % is not a creator game (catalog games come from supabase/seed/games.sql)', p_game using errcode = '22023';
  end if;
  if v_from = 'private' then
    raise exception 'publish_game: % is private: its creator hid it, and only they show it again', p_game using errcode = '55000';
  end if;
  update public.games g set status = 'published', updated_at = pg_catalog.now() where g.id = p_game;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (p_game, 'publish', v_from, 'published', 0, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('game', p_game, 'action', 'publish', 'from', v_from, 'to', 'published');
end;
$$;

revoke all on function private.publish_game(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Hide and show again keep the preview.
-- ---------------------------------------------------------------------------------------------
-- private.games_preview_hide() (20261210070000_previews.sql) is unchanged; only when it fires: a game leaving the feed or
-- its creator's hide for review or hidden (a report, the owner). Hide (published to private) and show again (private to
-- published or review: review fires it, as a report would have) keep the keys.
drop trigger if exists games_preview_hide on public.games;
create trigger games_preview_hide before update of status on public.games
  for each row when (old.status in ('published', 'private') and new.status not in ('published', 'private'))
  execute function private.games_preview_hide();

notify pgrst, 'reload schema';
