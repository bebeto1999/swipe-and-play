-- First bests. The owner's word, 2026-12-28: "scors are set by who ever play it first", "and shown dont hold it".
-- APPLIED to production 2026-12-28 after a dry run with its test (PASS 6 of 6). The app reads the same answers either way.
--
-- What it is about. A score more than 3 times the shown best is HELD: it goes on no board until the owner releases it by hand
-- (private.best_review, private.release_best). On a new game the shown best is often one short first run: after a 4, an
-- honest 13 is held, and every better run after it. It happened: Meldrop 1,535 against 15, Traffic Rush 1,369 against 20.
--
--   1. public.claim_best re-made from 20261210030000_weekly_crowns.sql's, same signature and grants. ONLY check 5 (the wild
--      jump) changes; every other line is that file's:
--                               until now                                  with this file
--        holds when             any best is shown, or any other player     at least 10 OTHER players (jump_rank) have a best
--                               has a best above 0                         above 0 on the game
--        over 3 times           the shown best; none yet: the 10th-best    the greater of the shown best and the 10th-best
--                               other player's (the best one's if fewer)   other player's best
--      The numbers stay private.best_setting's (jump_factor 3, jump_rank 10).
--
-- WHAT IT COSTS: on a game with fewer than 10 other players with a best, a false score is shown at once, until 3 accounts
-- report it or the owner takes it down (private.remove_record). The other checks stay: an account, the gate, a play-start
-- of the game, 3 seconds, 60 claims a day.
--
-- Runs held before it stay held: select * from private.best_review(); then private.release_best(<claim>) for the real ones.
--
-- To try it again: this file and supabase/tests/first_bests.sql as ONE query (the closing error rolls both back). From now on
-- records_counts.sql and weekly_crowns.sql in supabase/tests are only their own migrations' dry runs (each expects a held run
-- under the old rule).
--
-- Idempotent. No table changes and no row is touched.

create or replace function public.claim_best(p_game text, p_score double precision, p_seconds double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_window interval;
  v_best double precision;
  v_hidden timestamptz;
  v_holder uuid;
  v_reference double precision;
  v_reason text;
  v_count integer;
  v_id bigint;
  v_handle text;
  v_avatar text;
  v_page boolean;
  v_week date := private.crown_week(pg_catalog.now());
  v_week_best double precision;
  v_takes_best boolean;
  v_takes_week boolean;
  v_crowned uuid;
  v_on_top boolean := false;
  v_lost_week uuid;
  v_lost_best uuid;
begin
  -- 1. An account, never a guest (nothing is recorded for one).
  if v_user is null or v_anonymous
    or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    return jsonb_build_object('verdict', 'refused', 'reason', 'account');
  end if;
  -- The app never sends these (NaN sorts above every number in Postgres, so it fails the bounds too).
  if p_game is null or p_game !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$' or p_score is null or abs(p_score) > 1000000000
    or p_seconds is null or p_seconds < 0 or p_seconds > 86400 then
    raise exception 'claim_best: a game id, a score of at most 1e9 either way and the run''s seconds (0 to 86400)' using errcode = '22023';
  end if;
  -- The run's window: 30 minutes, or the run's own seconds plus 10 minutes when that is longer (a long run), at most 3 hours.
  v_window := least(
    greatest(
      pg_catalog.make_interval(mins => private.best_setting('run_window_minutes')::integer),
      pg_catalog.make_interval(secs => p_seconds) + pg_catalog.make_interval(mins => private.best_setting('run_window_slack_minutes')::integer)),
    pg_catalog.make_interval(mins => private.best_setting('run_window_max_minutes')::integer));
  -- 6. One claim at a time per player (two at once cannot both slip under the limit), at most 60 a day (weekly ones count).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:' || v_user::text, 0));
  select count(*) into v_count from private.record_claims c where c.user_id = v_user and c.at > pg_catalog.now() - interval '1 day';
  if v_count >= private.record_claims_per_day() then
    return jsonb_build_object('verdict', 'refused', 'reason', 'limit');
  end if;
  -- One game's boards at a time: two claims (or a claim and a report) on the same game never read a best the other changes.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || p_game, 0));
  select r.score, r.hidden_at, r.user_id into v_best, v_hidden, v_holder from public.game_records r where r.game = p_game;
  select w.score into v_week_best from public.weekly_bests w where w.game = p_game and w.week = v_week and w.user_id = v_user;
  -- What the run would take: the all-time best (above it, or above 0 with none), or the caller's own best of the week.
  v_takes_best := (v_best is null and p_score > 0) or (v_best is not null and p_score > v_best);
  v_takes_week := p_score > 0 and (v_week_best is null or p_score > v_week_best);
  -- 2 to 4, the first that fails is the word (each refusal is recorded: it counts for the limit and the owner's review).
  if not private.record_gate(p_game) or v_hidden is not null then
    v_reason := 'gate';
  elsif not exists (
    select 1 from public.events e
    where e.user_id = v_user and e.game = p_game and e.name = 'play-start' and e.received_at > pg_catalog.now() - v_window
  ) then
    v_reason := 'no-run';
  elsif p_seconds < private.best_setting('min_seconds') then
    v_reason := 'too-short';
  elsif not v_takes_best and not v_takes_week then
    v_reason := 'not-better';
  end if;
  if v_reason is not null then
    insert into private.record_claims (user_id, game, score, seconds, verdict, reason, closed_at)
    values (v_user, p_game, p_score, p_seconds, 'refused', v_reason, pg_catalog.now());
    return jsonb_build_object('verdict', 'refused', 'reason', v_reason);
  end if;
  -- 5. No wild jump, once enough others have played: with a best above 0 from at least jump_rank (10) OTHER players, the
  --    reference is the greater of the shown best and the 10th-best other player's best. With fewer there is nothing fair to
  --    compare with (a first best of 4 says little about a game), so the run is kept, whatever its score.
  --    A run for the week alone is at or under the shown best, so it is never a jump; a held run goes on no board.
  select b.best into v_reference from public.game_bests b
  where b.game = p_game and b.user_id <> v_user and b.best > 0
  order by b.best desc
  offset (private.best_setting('jump_rank')::integer - 1) limit 1;
  -- (greatest leaves a null out: with no best shown yet it is the 10th-best alone.)
  if v_reference is not null and p_score > greatest(v_reference, v_best) * private.best_setting('jump_factor') then
    insert into private.record_claims (user_id, game, score, seconds, verdict)
    values (v_user, p_game, p_score, p_seconds, 'held');
    return jsonb_build_object('verdict', 'held');
  end if;
  -- Kept. This week's crown before it (its holder hears when it changes hands).
  select b.user_id into v_crowned from private.crown_board(p_game, v_week) b where b.place = 1;
  insert into private.record_claims (user_id, game, score, seconds, verdict, closed_at)
  values (v_user, p_game, p_score, p_seconds, case when v_takes_best then 'record' else 'week' end, pg_catalog.now())
  returning id into v_id;
  if v_takes_best then
    insert into public.game_records as r (game, user_id, score, seconds, claim, at)
    values (p_game, v_user, p_score, p_seconds, v_id, pg_catalog.now())
    on conflict (game) do update
      set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = null, claim = excluded.claim, at = excluded.at, hidden_at = null
      where r.score < excluded.score;
    if v_holder is not null and v_holder <> v_user then
      v_lost_best := v_holder;
    end if;
    v_on_top := true;
  end if;
  if v_takes_week then
    insert into public.weekly_bests as w (game, week, user_id, score, seconds, claim, at)
    values (p_game, v_week, v_user, p_score, p_seconds, v_id, pg_catalog.now())
    on conflict (game, week, user_id) do update
      set score = excluded.score, seconds = excluded.seconds, claim = excluded.claim, at = excluded.at
      where w.score < excluded.score;
  end if;
  if exists (select 1 from private.crown_board(p_game, v_week) b where b.place = 1 and b.user_id = v_user) then
    v_on_top := true;
    if v_crowned is distinct from v_user then
      v_lost_week := v_crowned;
    end if;
  end if;
  -- The crowns that changed hands: whoever lost one hears (one row per player and game, the newest), never the taker.
  insert into public.crown_alerts as a (user_id, game, taker, claim, crown, at)
  select x.who, p_game, v_user, v_id,
    case when count(*) > 1 then 'both' else min(x.crown) end, pg_catalog.now()
  from (values (v_lost_week, 'week'), (v_lost_best, 'best')) as x(who, crown)
  where x.who is not null and x.who <> v_user
    and exists (select 1 from public.profiles p where p.id = x.who and p.deleted_at is null)
  group by x.who
  on conflict (user_id, game) do update
    set taker = excluded.taker, claim = excluded.claim, crown = excluded.crown, at = excluded.at;
  -- Taken back: the caller's own alert on this game has had its answer.
  if v_on_top then
    delete from public.crown_alerts a where a.user_id = v_user and a.game = p_game;
  end if;
  if v_takes_best then
    select h.handle, h.avatar, h.page into v_handle, v_avatar, v_page from private.record_holder(v_user) h;
    return jsonb_build_object('verdict', 'best', 'best', jsonb_build_object(
      'game', p_game, 'score', p_score, 'handle', v_handle, 'avatar', v_avatar, 'page', coalesce(v_page, false), 'house', false, 'mine', true),
      'week', private.crown_week_json(p_game, v_user));
  end if;
  return jsonb_build_object('verdict', 'week', 'week', private.crown_week_json(p_game, v_user));
end;
$$;

comment on function public.claim_best(text, double precision, double precision) is 'Global best scores (2026-12-08), weekly crowns (2026-12-10), first bests (2026-12-28): the caller''s run beat the best on a game, or the caller''s own best of the week there (its score and the seconds played as the app measured them). Kept for a signed-in account, past the gate (a best hidden by reports closes the board), with a play-start of the game received within max(30 minutes, the seconds + 10 minutes), at most 3 hours, 3 seconds or more; a wild jump (once 10 other players have a best above 0: over 3 times the greater of the shown best and the 10th-best other player''s best) is held for the owner and goes on no board; with fewer other players nothing is held; 60 claims a day (refusals count), one at a time. A kept claim that takes this week''s first place or the all-time best from another account leaves that account a crown alert. Answers {verdict: best, best, week}, {verdict: week, week} (kept for the week''s board only), {verdict: held} or {verdict: refused, reason}: account, limit, gate, no-run, too-short, not-better.';

revoke all on function public.claim_best(text, double precision, double precision) from public, anon;
grant execute on function public.claim_best(text, double precision, double precision) to authenticated;
