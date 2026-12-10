-- Weekly crowns and crown alerts (the owner's request of 2026-12-09: "a way to engage users that only play and put them
-- forward"). Every game with a board (the same private.record_gate) gets a weekly top 3 beside the all-time best that
-- already exists; it starts again every Monday at 00:00 UTC (Senegal is UTC+0). The player who loses this week's first place,
-- or the all-time best, finds "@x took your crown on <game>" in the Activity tab (in-app only: no push). A player's trophies
-- (crowns and bests held now, weekly top-3 finishes, the daily play streak) are readable for the profile part that comes later.
--
--   1. private.record_claims_per_day re-made: 60 claims a rolling day (it was 20), since a run that beats the player's OWN
--      best of the week is a claim too and those come more often. @sap/shared RECORD_CLAIMS_PER_DAY holds the same number.
--      private.record_claims takes a new verdict, week: a claim kept for the week's board only (below the all-time best).
--   2. public.weekly_bests (new; RLS on, no client grants): each account's best run of the week per game (game, week = the
--      Monday in UTC, user, score, seconds, the claim that set it). public.crown_alerts (new; RLS on, no client grants): the
--      latest crown each player lost on each game (who took it, the claim, week, best or both).
--   3. private.crown_week(at): the week a moment falls in (its Monday, UTC, whatever the session's time zone).
--      private.crown_open(game): the game shows a board (record_gate, and its best is not hidden by reports).
--      private.crown_board(game, week): that week's runs, ranked (score, then whoever got there first), deleted accounts left
--      out. private.crown_week_json(game, user): this week's top 3 (place, score, the holder as records_for names them:
--      handle and library avatar, or "a player"; mine) and the caller's own best of the week with its place (any place).
--   4. public.records_for DROPPED and re-made (records_counts' answer plus week, the jsonb above; the same grants).
--   5. public.claim_best re-made from 20261210010000_records_counts.sql's, same signature and grants. The SAME sense checks
--      decide for the week: a signed-in account, the 60 a day, the gate (a best hidden by reports closes the board, weekly
--      runs included), the play-start window, 3 seconds, the 3x jump hold (a held run is on no board and alerts no one). A run
--      is kept when it beats the all-time best (verdict best, as before, now with week) OR the caller's own best of the week
--      (verdict week: {verdict: 'week', week}); neither is not-better, as before. Ties keep the first. When the claim moves
--      this week's first place or the all-time best from another account, that account gets a crown alert (one row per player
--      and game, the newest; best and week together read both); taking one back clears the taker's own alert on that game.
--   6. private.release_best re-made: a held claim the owner shows goes on the board of the week it was claimed in too (a
--      held claim's release alerts no one). private.remove_record re-made: removing a best also removes its crown (the week
--      rows that claim set) and the alerts it caused. private.remove_crown(game, why) (new): the owner takes this week's
--      first place down (the same run's all-time best with it).
--   7. public.my_creator_activity re-made (best_scores' version, records_counts' comment): plus kind crown, the caller's
--      crown alerts (game, title, crown, by_handle, by_avatar, at), never on a closed board or for a removed claim.
--   8. public.player_trophies(handle) (new, anon and authenticated): crowns held now, all-time bests held now, weekly top-3
--      finishes (weeks that ended), and the daily play streak from metrics.player_days. The creator pages' rule for teens:
--      a teen's (or unknown band's) trophies show with the handle and library avatar only, never the streak.
--   9. public.delete_my_data re-made in full from 20261210020000_comments_social.sql's, plus the caller's weekly bests and
--      every crown alert it got or caused.
--
-- NOT APPLIED: it goes up with the owner's go. In name order AFTER 20261210010000_records_counts.sql and
-- 20261210020000_comments_social.sql (it re-makes their claim_best, records_for and delete_my_data); then
-- supabase/tests/weekly_crowns.sql must end in PASS (or paste this file and that one as ONE query first: the test's closing
-- error rolls both back, a dry run). The app reads both shapes: before this file it shows no crown and sends no weekly claim.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The daily claims, and the week's verdict.
-- ---------------------------------------------------------------------------------------------
create or replace function private.record_claims_per_day()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 60
$$;

comment on function private.record_claims_per_day() is 'Claims one account may send in 24 hours (refused and held ones count; the limit itself is not a claim): @sap/shared RECORD_CLAIMS_PER_DAY. 60 since weekly crowns (2026-12-10): a run that beats the player''s own best of the week is a claim too.';

revoke all on function private.record_claims_per_day() from public, anon, authenticated;

alter table private.record_claims drop constraint if exists record_claims_verdict_check;
alter table private.record_claims add constraint record_claims_verdict_check
  check (verdict in ('record', 'week', 'beaten', 'refused', 'held', 'dropped', 'removed', 'pending', 'error'));

comment on table private.record_claims is 'Global best scores (2026-12-08), weekly crowns (2026-12-10): every claim past the daily limit and how it ended: record (the all-time best, shown), week (kept for the week''s board only), refused (gate, no-run, too-short, not-better), held (a wild jump, for the owner), dropped (the owner did not show a held one), beaten (released after a higher best), removed (the owner took it down; note says why). The daily limit counts them. Server only.';

-- ---------------------------------------------------------------------------------------------
-- 2. The tables: the week's bests and the crown alerts.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.weekly_bests (
  game text not null references public.games (id) on delete cascade,
  -- The week's Monday (UTC): private.crown_week.
  week date not null check (extract(isodow from week) = 1),
  user_id uuid not null references public.profiles (id) on delete cascade,
  score double precision not null check (score > 0 and score <= 1000000000),
  seconds double precision not null check (seconds >= 0 and seconds <= 86400),
  claim bigint not null references private.record_claims (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (game, week, user_id)
);

comment on table public.weekly_bests is 'Weekly crowns (2026-12-10): each account''s best run of the week per game, kept by public.claim_best under the best score''s sense checks (or private.release_best), the week from Monday 00:00 UTC. First place is the week''s crown. No client reads it: public.records_for answers the top 3.';

create index if not exists weekly_bests_board_idx on public.weekly_bests (game, week, score desc, at, claim);
create index if not exists weekly_bests_user_idx on public.weekly_bests (user_id, week);
create index if not exists weekly_bests_claim_idx on public.weekly_bests (claim);

alter table public.weekly_bests enable row level security;
revoke all on table public.weekly_bests from public, anon, authenticated;

create table if not exists public.crown_alerts (
  -- Who lost the crown (the Activity tab's reader).
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null references public.games (id) on delete cascade,
  -- Who took it, and with which claim (a claim removed or hidden later takes the alert out of the read).
  taker uuid not null references public.profiles (id) on delete cascade,
  claim bigint not null references private.record_claims (id) on delete cascade,
  -- What changed hands: this week's first place, the all-time best, or both.
  crown text not null check (crown in ('week', 'best', 'both')),
  at timestamptz not null default now(),
  primary key (user_id, game)
);

comment on table public.crown_alerts is 'Weekly crowns (2026-12-10): the latest crown each player lost on each game (week: this week''s first place, best: the all-time best, both), written by public.claim_best when a kept claim takes it from another account; taking it back clears the row. Read through public.my_creator_activity (kind crown) only. In-app only: nothing is pushed.';

create index if not exists crown_alerts_user_at_idx on public.crown_alerts (user_id, at desc);
create index if not exists crown_alerts_taker_idx on public.crown_alerts (taker);
create index if not exists crown_alerts_claim_idx on public.crown_alerts (claim);

alter table public.crown_alerts enable row level security;
revoke all on table public.crown_alerts from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The week, the open board, the ranking and the week as the app reads it.
-- ---------------------------------------------------------------------------------------------
create or replace function private.crown_week(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select pg_catalog.date_trunc('week', p_at at time zone 'UTC')::date
$$;

comment on function private.crown_week(timestamptz) is 'Weekly crowns (2026-12-10): the week a moment falls in, as its Monday in UTC (a week starts Monday 00:00 UTC; Senegal is UTC+0), whatever the session''s time zone.';

revoke all on function private.crown_week(timestamptz) from public, anon, authenticated;

create or replace function private.crown_open(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.record_gate(p_game)
    and not exists (select 1 from public.game_records r where r.game = p_game and r.hidden_at is not null)
$$;

comment on function private.crown_open(text) is 'Weekly crowns (2026-12-10): a game shows its boards (the all-time best and the week''s): past private.record_gate, and its best not hidden by reports (hidden, the board waits for the owner, as claim_best''s gate does).';

revoke all on function private.crown_open(text) from public, anon, authenticated;

create or replace function private.crown_board(p_game text, p_week date)
returns table (place integer, user_id uuid, score double precision, seconds double precision, claim bigint, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select (row_number() over (order by w.score desc, w.at, w.claim))::integer, w.user_id, w.score, w.seconds, w.claim, w.at
  from public.weekly_bests w
  join public.profiles p on p.id = w.user_id and p.deleted_at is null
  where w.game = p_game and w.week = p_week
  order by 1
$$;

comment on function private.crown_board(text, date) is 'Weekly crowns (2026-12-10): one game''s runs of one week, ranked: the higher score first, a tie to whoever got there first. Place 1 is the crown. Deleted accounts left out.';

revoke all on function private.crown_board(text, date) from public, anon, authenticated;

create or replace function private.crown_week_json(p_game text, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (select * from private.crown_board(p_game, private.crown_week(pg_catalog.now())))
  select jsonb_build_object(
    'week', private.crown_week(pg_catalog.now()),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('place', b.place, 'score', b.score, 'handle', h.handle, 'avatar', h.avatar, 'mine', coalesce(b.user_id = p_user, false)) order by b.place)
      from b
      left join lateral private.record_holder(b.user_id) h on true
      where b.place <= 3
    ), '[]'::jsonb),
    'mine', (select jsonb_build_object('place', b.place, 'score', b.score) from b where b.user_id = p_user))
$$;

comment on function private.crown_week_json(text, uuid) is 'Weekly crowns (2026-12-10): this week''s board as the app reads it: week (its Monday), top (up to 3: place, score, the holder''s handle and library avatar as records_for names them, null: "a player"; mine) and mine (the given player''s best of the week and its place, any place; null without one). No photo: a 16-and-over profile photo is a later part.';

revoke all on function private.crown_week_json(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The bests as every player reads them, with this week's board (a new answer: dropped and re-made).
-- ---------------------------------------------------------------------------------------------
drop function if exists public.records_for(text[]);

create or replace function public.records_for(p_games text[])
returns table (game text, score double precision, handle text, avatar text, page boolean, house boolean, mine boolean, week jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, r.score, h.handle, h.avatar, coalesce(h.page, false), false, coalesce(r.user_id = auth.uid(), false),
    private.crown_week_json(g.id, auth.uid())
  from (select distinct x.id from unnest((coalesce(p_games, '{}'::text[]))[1:50]) as x(id)) g
  left join public.game_records r on r.game = g.id
  left join lateral private.record_holder(r.user_id) h on true
  where private.record_gate(g.id) and r.hidden_at is null
$$;

comment on function public.records_for(text[]) is 'Weekly crowns (2026-12-10): the best scores of up to 50 games past the gate (from the first play): the score (null: none yet), the holder''s handle (any account that picked one; null: "a player"), its library avatar, page (a public creator page goes with it), house, whether the caller holds it, and week: this week''s top 3 and the caller''s own best of the week with its place. A best hidden by reports leaves its game out (its week with it).';

revoke all on function public.records_for(text[]) from public;
grant execute on function public.records_for(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The claim: the all-time best or the caller's own best of the week, under the same checks; the crowns that move.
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
  -- 5. No wild jump: the reference is the shown best; with no best yet, the 10th-best other player's best (the best one's
  --    when fewer) once another player has a best above 0. With nothing above 0 to compare, the game's FIRST best is shown.
  --    A run for the week alone is at or under the shown best, so it is never a jump; a held run goes on no board.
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

comment on function public.claim_best(text, double precision, double precision) is 'Global best scores (2026-12-08), weekly crowns (2026-12-10): the caller''s run beat the best on a game, or the caller''s own best of the week there (its score and the seconds played as the app measured them). Kept for a signed-in account, past the gate (a best hidden by reports closes the board), with a play-start of the game received within max(30 minutes, the seconds + 10 minutes), at most 3 hours, 3 seconds or more; a wild jump (over 3 times the shown best, or with none yet over 3 times the 10th-best other player''s best once one is above 0) is held for the owner and goes on no board; the first best on a game with nothing above 0 to compare is shown; 60 claims a day (refusals count), one at a time. A kept claim that takes this week''s first place or the all-time best from another account leaves that account a crown alert. Answers {verdict: best, best, week}, {verdict: week, week} (kept for the week''s board only), {verdict: held} or {verdict: refused, reason}: account, limit, gate, no-run, too-short, not-better.';

revoke all on function public.claim_best(text, double precision, double precision) from public, anon;
grant execute on function public.claim_best(text, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The owner's tools: a released claim counts for its week; a removed best takes its crown; a crown taken down.
--      select private.release_best(<claim>);          -- as before; a held claim also goes on its week's board
--      select private.remove_record('<game>', 'why');  -- as before; its crown (the week rows its claim set) goes too
--      select private.remove_crown('<game>', 'why');   -- this week's first place down (with its all-time best when the same run)
-- ---------------------------------------------------------------------------------------------
create or replace function private.release_best(p_claim bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim private.record_claims%rowtype;
  v_best double precision;
  v_shown bigint;
begin
  select * into v_claim from private.record_claims c where c.id = p_claim for update;
  if not found then
    raise exception 'release_best: no claim %', p_claim using errcode = 'P0002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || v_claim.game, 0));
  if v_claim.verdict = 'held' then
    if not exists (select 1 from public.games g where g.id = v_claim.game)
      or not exists (select 1 from public.profiles p where p.id = v_claim.user_id and p.deleted_at is null) then
      update private.record_claims c set verdict = 'dropped', note = 'the game or the player is gone', closed_at = pg_catalog.now() where c.id = v_claim.id;
      return 'gone';
    end if;
    -- Weekly crowns (2026-12-10): the run the owner looked at counts for the week it was claimed in (no alert is sent).
    if v_claim.score > 0 then
      insert into public.weekly_bests as w (game, week, user_id, score, seconds, claim, at)
      values (v_claim.game, private.crown_week(v_claim.at), v_claim.user_id, v_claim.score, coalesce(v_claim.seconds, 0), v_claim.id, v_claim.at)
      on conflict (game, week, user_id) do update
        set score = excluded.score, seconds = excluded.seconds, claim = excluded.claim, at = excluded.at
        where w.score < excluded.score;
    end if;
    select r.score into v_best from public.game_records r where r.game = v_claim.game;
    if v_best is not null and v_claim.score <= v_best then
      update private.record_claims c set verdict = 'beaten', closed_at = pg_catalog.now() where c.id = v_claim.id;
      return 'beaten';
    end if;
    insert into public.game_records as r (game, user_id, score, seconds, claim, at)
    values (v_claim.game, v_claim.user_id, v_claim.score, coalesce(v_claim.seconds, 0), v_claim.id, v_claim.at)
    on conflict (game) do update
      set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = null, claim = excluded.claim, at = excluded.at, hidden_at = null;
    update private.record_claims c set verdict = 'record', closed_at = pg_catalog.now() where c.id = v_claim.id;
    return 'best';
  end if;
  select r.claim into v_shown from public.game_records r where r.game = v_claim.game;
  if v_shown is not distinct from v_claim.id then
    update private.best_reports b set closed_at = pg_catalog.now() where b.claim = v_claim.id and b.closed_at is null;
    update public.game_records r set hidden_at = null where r.game = v_claim.game and r.claim = v_claim.id;
    return 'shown';
  end if;
  raise exception 'release_best: claim % is neither held nor the best shown on its game (it is %)', p_claim, v_claim.verdict using errcode = '22023';
end;
$$;

comment on function private.release_best(bigint) is 'Global best scores (2026-12-08), weekly crowns (2026-12-10): the owner looked. A held claim: shown (best) when it still beats the game''s best, else beaten (gone: its game or player is gone); either way it goes on the board of the week it was claimed in, and nobody gets an alert for it. The best shown on its game: its open reports closed and, if they hid it, shown again (shown). Anything else: 22023.';

revoke all on function private.release_best(bigint) from public, anon, authenticated;

create or replace function private.remove_record(p_game text, p_why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim bigint;
  v_rows integer;
begin
  if p_why is null or char_length(trim(p_why)) = 0 then
    raise exception 'remove_record: say why' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || coalesce(p_game, ''), 0));
  delete from public.game_records r where r.game = p_game returning r.claim into v_claim;
  get diagnostics v_rows = row_count;
  if v_claim is not null then
    update private.record_claims c set verdict = 'removed', note = left(trim(p_why), 500) where c.id = v_claim;
    update private.best_reports b set closed_at = pg_catalog.now() where b.claim = v_claim and b.closed_at is null;
    -- Weekly crowns (2026-12-10): the same run's crown (every week row its claim set) and the alerts it caused go too.
    delete from public.weekly_bests w where w.claim = v_claim;
    delete from public.crown_alerts a where a.claim = v_claim;
  end if;
  return v_rows;
end;
$$;

comment on function private.remove_record(text, text) is 'v2.0 step 23, global best scores (2026-12-08), weekly crowns (2026-12-10): the owner takes a game''s shown best down (the reason required, kept on its claim, now removed; its open reports closed), and with it the crown that run held (its week rows) and the crown alerts it caused; the next claim sets the best again.';

revoke all on function private.remove_record(text, text) from public, anon, authenticated;

create or replace function private.remove_crown(p_game text, p_why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim bigint;
  v_rows integer;
begin
  if p_why is null or char_length(trim(p_why)) = 0 then
    raise exception 'remove_crown: say why' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.claim_best:game:' || coalesce(p_game, ''), 0));
  select b.claim into v_claim from private.crown_board(p_game, private.crown_week(pg_catalog.now())) b where b.place = 1;
  if v_claim is null then
    return 0;
  end if;
  -- The same run holds the all-time best: both go (remove_record takes its crown with it).
  if exists (select 1 from public.game_records r where r.game = p_game and r.claim = v_claim) then
    perform private.remove_record(p_game, p_why);
    return 1;
  end if;
  delete from public.weekly_bests w where w.claim = v_claim;
  get diagnostics v_rows = row_count;
  update private.record_claims c set verdict = 'removed', note = left(trim(p_why), 500) where c.id = v_claim;
  delete from public.crown_alerts a where a.claim = v_claim;
  return v_rows;
end;
$$;

comment on function private.remove_crown(text, text) is 'Weekly crowns (2026-12-10): the owner takes this week''s first place on a game down (the reason required, kept on its claim, now removed): its week rows and the crown alerts it caused go; when the same run holds the all-time best, private.remove_record takes both. The next place moves up.';

revoke all on function private.remove_crown(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. The activity: the caller's crown alerts beside the creator's rows (best_scores' function, records_counts' comment).
-- ---------------------------------------------------------------------------------------------
create or replace function public.my_creator_activity(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows jsonb;
begin
  if v_user is null then
    raise exception 'my_creator_activity needs a signed-in user' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(s.row order by s.at desc), '[]'::jsonb) into v_rows
  from (
    (
      select jsonb_build_object(
          'kind', 'remix', 'game', g.id, 'title', g.title, 'remix', r.id, 'remix_title', r.title,
          'by_handle', r.creator_handle, 'by_name', r.creator, 'at', coalesce(r.published_at, r.updated_at)) as row,
        coalesce(r.published_at, r.updated_at) as at
      from public.games g
      join public.games r on r.definition #>> '{remix,of}' = g.id
      where g.submitted_by = v_user and g.status = 'published'
        and r.status = 'published' and r.source = 'engine' and not r.creator_hidden
        and r.submitted_by is distinct from v_user
    )
    union all
    (
      select jsonb_build_object(
          'kind', 'record', 'game', g.id, 'title', g.title,
          'by_handle', private.record_handle(gr.user_id), 'score', gr.score, 'at', gr.at) as row,
        gr.at as at
      from public.game_records gr
      join public.games g on g.id = gr.game
      where g.submitted_by = v_user and gr.user_id <> v_user and gr.hidden_at is null and private.record_gate(g.id)
    )
    union all
    (
      -- Weekly crowns (2026-12-10): a crown the caller lost (this week's first place, the all-time best, or both), and who
      -- took it as records_for names them; never on a closed board, never for a claim the owner removed.
      select jsonb_build_object(
          'kind', 'crown', 'game', g.id, 'title', g.title, 'crown', a.crown,
          'by_handle', h.handle, 'by_avatar', h.avatar, 'at', a.at) as row,
        a.at as at
      from public.crown_alerts a
      join public.games g on g.id = a.game
      join private.record_claims c on c.id = a.claim and c.verdict in ('record', 'week')
      left join lateral private.record_holder(a.taker) h on true
      where a.user_id = v_user and private.crown_open(g.id)
    )
    order by at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) s;
  return v_rows;
end;
$$;

comment on function public.my_creator_activity(integer) is 'v2.0 step 30, weekly crowns (2026-12-10): for the signed-in caller, newest first: each published remix of one of its games (the remixer as the remix''s card names them), each best score taken on one of its games by someone else (the holder by handle as records_for names them; a teen''s game keeps none; never one hidden by reports), and each crown it lost (kind crown: game, title, crown week, best or both, by_handle and by_avatar as records_for names the taker; never on a closed board or for a removed claim). At most 100.';

revoke all on function public.my_creator_activity(integer) from public, anon;
grant execute on function public.my_creator_activity(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. A player's trophies, for the profile part that comes later.
-- ---------------------------------------------------------------------------------------------
-- The creator pages' rule for teens: an account whose band is not adult (a teen, or unknown) shows its handle, its library
-- avatar and its trophies (crowns, bests, top-3 weeks: what the boards already show of it), never the daily streak (how
-- often it plays is about the player, not a board). A handle nobody holds, a deleted account or one held by creator reports:
-- null. The house account plays no runs: null.
create or replace function public.player_trophies(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_avatar text;
  v_adult boolean;
  v_week date := private.crown_week(pg_catalog.now());
  v_today date := (pg_catalog.now() at time zone 'UTC')::date;
  v_crowns integer;
  v_bests integer;
  v_podiums integer;
  v_last date;
  v_streak integer;
begin
  if p_handle is null or p_handle !~ '^[a-z0-9_]{3,20}$' then
    return null;
  end if;
  select p.id, p.avatar, coalesce(p.age_band, 'teen') = 'adult' into v_user, v_avatar, v_adult
  from public.profiles p
  where p.handle = p_handle and p.kind = 'account' and p.deleted_at is null and p.creator_status = 'visible';
  if v_user is null then
    return null;
  end if;
  -- Crowns held now: this week's first place on a game whose board shows.
  select count(*) into v_crowns
  from public.weekly_bests w
  where w.user_id = v_user and w.week = v_week and private.crown_open(w.game)
    and exists (select 1 from private.crown_board(w.game, v_week) b where b.place = 1 and b.user_id = v_user);
  -- All-time bests held now (records_for's: past the gate, not hidden).
  select count(*) into v_bests
  from public.game_records r
  where r.user_id = v_user and r.hidden_at is null and private.record_gate(r.game);
  -- Weekly top-3 finishes: weeks that ended with the player in the top 3, on games whose board shows.
  select count(*) into v_podiums
  from public.weekly_bests w
  where w.user_id = v_user and w.week < v_week and private.crown_open(w.game)
    and exists (select 1 from private.crown_board(w.game, w.week) b where b.place <= 3 and b.user_id = v_user);
  -- The daily play streak (adults only): the UTC days in a row with a play, up to today or yesterday (the player-days are
  -- rolled up within the hour, so today may not be in yet); 0 once a whole day was missed.
  if v_adult then
    select max(d.day) into v_last from metrics.player_days d where d.user_id = v_user and d.plays > 0 and d.day <= v_today;
    if v_last is null or v_last < v_today - 1 then
      v_streak := 0;
    else
      select count(*) into v_streak
      from (
        select d.day, row_number() over (order by d.day desc) as n
        from metrics.player_days d
        where d.user_id = v_user and d.plays > 0 and d.day <= v_last
      ) s
      where s.day = v_last - (s.n - 1)::integer;
    end if;
  end if;
  return jsonb_build_object(
    'handle', p_handle, 'avatar', v_avatar, 'crowns', v_crowns, 'bests', v_bests, 'podiums', v_podiums,
    'streak', case when v_adult then v_streak end);
end;
$$;

comment on function public.player_trophies(text) is 'Weekly crowns (2026-12-10): a player''s trophies by handle, for any caller: crowns (this week''s first places held now), bests (all-time bests held now), podiums (weeks that ended in the top 3) and streak (the UTC days in a row with a play, from metrics.player_days, up to today or yesterday). The creator pages'' rule for teens: a teen''s or an unknown band''s answer carries the handle, the library avatar and the trophies, never the streak (null). Null: no such visible account.';

revoke all on function public.player_trophies(text) from public;
grant execute on function public.player_trophies(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Delete my data: 20261210020000_comments_social.sql's, plus the caller's weeks and crown alerts.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_handle text;
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_followers integer := 0;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_submissions integer;
  v_reviews integer;
  v_bests integer;
  v_comments integer;
  v_comment_likes integer;
  v_pins integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
  v_weeks integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  if v_handle is not null then
    -- The handle is freed: nobody may follow whoever takes it next by accident.
    delete from public.follows where creator = v_handle;
    get diagnostics v_followers = row_count;
  end if;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  -- Global best scores (2026-12-08): the caller's reports on other players' bests, and the reports on the caller's own
  -- bests (before its claims go).
  delete from private.best_reports where reporter = v_user;
  delete from private.best_reports b where b.claim in (select c.id from private.record_claims c where c.user_id = v_user);
  -- Weekly crowns (2026-12-10): the crown alerts the caller got and the ones its runs caused, and its weeks on every board
  -- (the places under it move up); before its claims, which they point at.
  delete from public.crown_alerts where user_id = v_user;
  delete from public.crown_alerts a where a.taker = v_user;
  delete from public.weekly_bests where user_id = v_user;
  get diagnostics v_weeks = row_count;
  -- v2.0 step 23: the caller's records (each game's best is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- 2026-12-09, comments like Instagram: the caller's likes on comments and the pins it set on its games (before its
  -- comments and games, which take the likes and pins on them, and the replies under its comments, with them).
  delete from public.comment_likes where user_id = v_user;
  get diagnostics v_comment_likes = row_count;
  delete from public.comment_pins where pinned_by = v_user;
  get diagnostics v_pins = row_count;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  -- v1.2 step 1: the caller's publish attempts (the app first deletes its games' posters and clips).
  delete from private.game_publishes where user_id = v_user;
  get diagnostics v_publishes = row_count;
  -- v2.0 step 16: the caller's reports on other players' bricks keep no reporter (the reports stay for the review).
  update public.brick_reports set reporter = null where reporter = v_user;
  -- v2.0 step 15: the caller's bricks on the shelf (their reports go with them) and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  -- The merge, step 7: the caller's reviews (the app first deletes the zips through DELETE /api/reviews; its published
  -- studio games went with its games above).
  delete from public.reviews where user_id = v_user;
  get diagnostics v_reviews = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reviews', v_reviews, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records, 'comment_likes', v_comment_likes, 'pins', v_pins, 'weeks', v_weeks
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
