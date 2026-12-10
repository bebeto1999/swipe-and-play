-- The owner's feedback of 2026-12-09, part 1: a game shows its best player, and the rail's counts work like Instagram's.
-- The owner's words: no game showed a record holder (a board waited for 20 plays, the first claim on a game was held for a
-- look, and the holder was named only with a public creator page), and the rail showed no number until a game had 20 plays.
-- What changes, and why:
--
--   1. private.record_gate re-made: a game keeps a board from its first play (no longer from private.counts_min() plays).
--      The rest stays: published, not held, never a game whose creator is under 16 or has an unknown age band; a best hidden
--      by reports stays hidden (records_for, claim_best and report_best still read game_records.hidden_at).
--   2. private.record_holder(user) (new): the holder as every player may read them: the handle of ANY account that picked
--      one (not deleted; not held or removed by creator reports: creator_status 'visible'), its library avatar, and whether
--      a public creator page goes with it (a published game that is not held: the old record_handle rule, now only the flag
--      the pill's menu needs to offer "@sam's page"). private.record_handle re-made over it (my_creator_activity's holder).
--   3. public.records_for DROPPED and re-made: its answer gains avatar and page (game, score, handle, avatar, page, house,
--      mine), the same grants (anon and authenticated). The app reads them by name (packages/shared parseGameRecord).
--   4. public.claim_best re-made (same signature and grants): the FIRST claim on a game, with no other player's best above 0
--      to compare, is SHOWN at once (it was held for the owner). Unchanged: signed-in accounts only; the play-start window
--      and the 3-second minimum; a claim over 3 times the shown best is held; with no best yet and other players' bests
--      above 0, the 10th-best other player's best (the best one's when fewer) is the reference and over 3 times it is held;
--      20 claims a day (refusals count), one at a time; 3 reports hide a best (report_best, untouched). The kept best's
--      answer carries the holder's avatar and page too.
--   5. public.game_counts DROPPED and re-made: real numbers from the first event (no plays floor), plus shares, which is the
--      game's shares plus its challenges sent (the rail's Share button: a share and a challenge both hand the game on).
--      Still never for a game whose creator is under 16 or has an unknown band; still for every caller (anon included).
--   6. public.comment_counts re-made (same columns and grants): from the first event too; comments still only where they
--      are on and still only for an adult account (comments are 16+); shares as in game_counts (the app now reads shares
--      from game_counts, for every player).
--
-- NOT changed: private.counts_min() stays 20. Creator pages (creator_page), "3 of 25 players beat this score" (score_rank)
-- and the creator advice keep their floor; only these RPCs drop it. Claims already HELD on production are NOT released here:
-- supabase/ops/release-first-claims.sql lists the ones the new rule would have shown, its release left for the owner.
--
-- NOT APPLIED: it goes up with the owner's go. In name order after 20261209040000_new_creators.sql (it needs
-- 20261208040000_best_scores.sql); then supabase/tests/records_counts.sql must end in PASS (or paste this file and that one
-- as ONE query first: the test's closing error rolls both back, a dry run). The app reads both shapes, so either may go first.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The gate: a game whose best players may see, from its first play.
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_gate(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g
    where g.id = p_game and g.status = 'published' and not g.creator_hidden
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
  )
$$;

comment on function private.record_gate(text) is 'The owner''s feedback of 2026-12-09: a game keeps a best players may see from its first play: published, not held, never a game by a creator under 16 or of an unknown band. (Global best scores of 2026-12-08 also wanted counts_min plays.)';

revoke all on function private.record_gate(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The holder: any account's handle, its avatar, and whether a creator page goes with it.
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_holder(p_user uuid)
returns table (handle text, avatar text, page boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle, p.avatar,
    exists (select 1 from public.games g where g.submitted_by = p.id and g.status = 'published' and not g.creator_hidden)
  from public.profiles p
  where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
$$;

comment on function private.record_holder(uuid) is 'The owner''s feedback of 2026-12-09: a best score''s holder as every player may read them: the handle of any account that picked one (not deleted, not held or removed by creator reports), its library avatar, and page: whether a public creator page goes with it (a published game that is not held). No row: "a player".';

revoke all on function private.record_holder(uuid) from public, anon, authenticated;

create or replace function private.record_handle(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select h.handle from private.record_holder(p_user) h
$$;

comment on function private.record_handle(uuid) is 'The holder''s handle as every player may read it (private.record_holder): since 2026-12-09 any account''s handle, no longer only with a public creator page; null: "a player".';

revoke all on function private.record_handle(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The bests as every player reads them: the holder's avatar and page added (a new answer: dropped and re-made).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.records_for(text[]);

create or replace function public.records_for(p_games text[])
returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, r.score, h.handle, h.avatar, coalesce(h.page, false), false, coalesce(r.user_id = auth.uid(), false)
  from (select distinct x.id from unnest((coalesce(p_games, '{}'::text[]))[1:50]) as x(id)) g
  left join public.game_records r on r.game = g.id
  left join lateral private.record_holder(r.user_id) h on true
  where private.record_gate(g.id) and r.hidden_at is null
$$;

comment on function public.records_for(text[]) is 'The owner''s feedback of 2026-12-09: the best scores of up to 50 games past the gate (from the first play): the score (null: none yet), the holder''s handle (any account that picked one; null: "a player"), its library avatar, page (a public creator page goes with it), house, and whether the caller holds it. A best hidden by reports leaves its game out.';

revoke all on function public.records_for(text[]) from public;
grant execute on function public.records_for(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The claim: the first one on a game, with nothing above 0 to compare, is shown.
-- ---------------------------------------------------------------------------------------------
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
  v_reference double precision;
  v_reason text;
  v_count integer;
  v_id bigint;
  v_handle text;
  v_avatar text;
  v_page boolean;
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
  -- 6. One claim at a time per player (two at once cannot both slip under the limit), at most 20 a day.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:' || v_user::text, 0));
  select count(*) into v_count from private.record_claims c where c.user_id = v_user and c.at > pg_catalog.now() - interval '1 day';
  if v_count >= private.record_claims_per_day() then
    return jsonb_build_object('verdict', 'refused', 'reason', 'limit');
  end if;
  -- One game's best at a time: two claims (or a claim and a report) on the same game never read a best the other changes.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || p_game, 0));
  select r.score, r.hidden_at into v_best, v_hidden from public.game_records r where r.game = p_game;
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
  elsif (v_best is null and p_score <= 0) or (v_best is not null and p_score <= v_best) then
    v_reason := 'not-better';
  end if;
  if v_reason is not null then
    insert into private.record_claims (user_id, game, score, seconds, verdict, reason, closed_at)
    values (v_user, p_game, p_score, p_seconds, 'refused', v_reason, pg_catalog.now());
    return jsonb_build_object('verdict', 'refused', 'reason', v_reason);
  end if;
  -- 5. No wild jump: the reference is the shown best; with no best yet, the 10th-best other player's best (the best one's
  --    when fewer) once another player has a best above 0. With nothing above 0 to compare (no other player's best, or only
  --    ones of 0 or less), this is the game's FIRST best and it is shown (the owner's request of 2026-12-09; it was held).
  if v_best is not null then
    v_reference := v_best;
  elsif exists (select 1 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best > 0) then
    select b.best into v_reference from public.game_bests b
    where b.game = p_game and b.user_id <> v_user
    order by b.best desc
    offset (private.best_setting('jump_rank')::integer - 1) limit 1;
    if v_reference is null then
      select max(b.best) into v_reference from public.game_bests b where b.game = p_game and b.user_id <> v_user;
    end if;
  end if;
  if v_reference is not null and (v_reference <= 0 or p_score > v_reference * private.best_setting('jump_factor')) then
    insert into private.record_claims (user_id, game, score, seconds, verdict)
    values (v_user, p_game, p_score, p_seconds, 'held');
    return jsonb_build_object('verdict', 'held');
  end if;
  -- Kept: the game's best, shown.
  insert into private.record_claims (user_id, game, score, seconds, verdict, closed_at)
  values (v_user, p_game, p_score, p_seconds, 'record', pg_catalog.now())
  returning id into v_id;
  insert into public.game_records as r (game, user_id, score, seconds, claim, at)
  values (p_game, v_user, p_score, p_seconds, v_id, pg_catalog.now())
  on conflict (game) do update
    set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = null, claim = excluded.claim, at = excluded.at, hidden_at = null
    where r.score < excluded.score;
  select h.handle, h.avatar, h.page into v_handle, v_avatar, v_page from private.record_holder(v_user) h;
  return jsonb_build_object('verdict', 'best', 'best', jsonb_build_object(
    'game', p_game, 'score', p_score, 'handle', v_handle, 'avatar', v_avatar, 'page', coalesce(v_page, false), 'house', false, 'mine', true));
end;
$$;

comment on function public.claim_best(text, double precision, double precision) is 'Global best scores (2026-12-08), the owner''s feedback of 2026-12-09: the caller''s run beat the best on a game (its score and the seconds played as the app measured them). Kept for a signed-in account, past the gate, with a play-start of the game received within max(30 minutes, the seconds + 10 minutes), at most 3 hours, 3 seconds or more, above the shown best; a wild jump (over 3 times the shown best, or with none yet over 3 times the 10th-best other player''s best once one is above 0) is held for the owner; the first best on a game with nothing above 0 to compare is shown; 20 claims a day (refusals count), one at a time. Answers {verdict: best, best} as every player now reads it (handle, avatar, page), {verdict: held} or {verdict: refused, reason}: account, limit, gate, no-run, too-short, not-better.';

revoke all on function public.claim_best(text, double precision, double precision) from public, anon;
grant execute on function public.claim_best(text, double precision, double precision) to authenticated;

comment on function public.my_creator_activity(integer) is 'v2.0 step 30: for the signed-in caller''s published games, newest first: each published remix of one of them (the remixer as the remix''s card names them) and each best score taken on one of them by someone else (the holder by handle as records_for names them, since 2026-12-09 any account''s; a teen''s game keeps none; never one hidden by reports). At most 100.';

-- ---------------------------------------------------------------------------------------------
-- 5. The rail's counts for everyone: from the first event, shares added (a new answer: dropped and re-made).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.game_counts(text[]);

create or replace function public.game_counts(p_games text[])
returns table (game text, plays bigint, likes bigint, saves bigint, shares bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, t.plays, greatest(t.likes, 0), greatest(t.saves, 0), greatest(t.shares, 0)
  from public.games g
  cross join lateral (
    select coalesce(sum(h.plays), 0)::bigint as plays,
      coalesce(sum(h.likes - h.unlikes), 0)::bigint as likes,
      coalesce(sum(h.saves - h.unsaves), 0)::bigint as saves,
      coalesce(sum(h.shares + h.challenges_sent), 0)::bigint as shares
    from public.event_hourly h
    where h.game = g.id
  ) t
  where g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
    and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
$$;

comment on function public.game_counts(text[]) is 'The owner''s feedback of 2026-12-09: plays, likes, saves and shares (shares plus challenges sent) of up to 50 published games from the hourly tables, real numbers from the first event (the app shows nothing while one is 0), never for a game by a creator under 16 or of an unknown band. (v1.1 step 3''s version waited for counts_min plays and had no shares.)';

revoke all on function public.game_counts(text[]) from public;
grant execute on function public.game_counts(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The comment counts, for adults: from the first event too.
-- ---------------------------------------------------------------------------------------------
create or replace function public.comment_counts(p_games text[])
returns table (game text, open boolean, plays bigint, comments bigint, shares bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, o.open, t.plays,
    case when o.open then (select count(*) from public.comments c where c.game_id = g.id and c.status = 'visible') end,
    case when not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult') then t.shares end
  from public.games g
  cross join lateral (select private.comments_on(g.id) as open) o
  cross join lateral (
    select coalesce(sum(h.plays), 0)::bigint as plays, coalesce(sum(h.shares + h.challenges_sent), 0)::bigint as shares
    from public.event_hourly h
    where h.game = g.id
  ) t
  where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean)
    and g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
$$;

comment on function public.comment_counts(text[]) is 'v1.1 step 6, the owner''s feedback of 2026-12-09: for an account of 16 and over only, per published game (at most 50): comments open or not, the visible comment count where they are open and the share count (shares plus challenges sent; never for a creator under 16 or of an unknown band), real numbers from the first event (no longer from counts_min plays).';

revoke all on function public.comment_counts(text[]) from public, anon;
grant execute on function public.comment_counts(text[]) to authenticated;

notify pgrst, 'reload schema';
