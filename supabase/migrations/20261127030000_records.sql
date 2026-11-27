-- v2.0 step 23 (srp0dt9): the best score per game, a REPLAY-VERIFIED record with a holder. One record per game that keeps
-- score: the holder, the score and the run's recording (its seed, its ticks, its input log), kept only after the web
-- origin's function replayed the run on the deterministic v2 runtime against the game's OWN definition (this table's
-- public.games row) and saw it end the same way with the same score (apps/api/src/records.ts, @sap/runtime/verify), so a
-- faked score never reaches a card. See docs/supabase.md "Records" and docs/engine-v2/README.md "What step 23 built".
--
-- NOT APPLIED by the build (v2.0 step 23 wrote it and tested it locally only): the owner applies it AFTER
-- 20261127020000_remix.sql (the ordered list in HANDOFF.md "Next"), with the records function's deploy.
--
--   1. public.game_records: one row per game (its holder, the score, the run's seconds and recording, when). No client
--      reads it: public.records_for() answers with the public fields only.
--   2. private.record_claims: every claim (pending, record, beaten, refused, error, with the refusal's word), for the
--      daily limit and the owner's review. Never the run.
--   3. private.record_gate(game): the game keeps a record a player may see: published, an engine game, not held with its
--      creator, from counts_min plays (the counts' gate), never a game by a creator who is not an adult (the counts' rule).
--   4. public.records_for(games): the records of up to 50 games past the gate, as every player may read them: the score,
--      the holder's handle ONLY when the holder has a public creator page (a visible account with a published game: the
--      card's own creator line shows no more), else none ("a player"), and whether the caller holds it; a game past the
--      gate with no record yet answers a null score (any score above 0 takes it).
--   5. public.open_record_claim(secret, game, score): the function opens a claim (the service secret, a signed-in
--      ACCOUNT, not deleted): the gate, a score above the record (above 0 on an open one), the daily limit
--      (private.record_claims_per_day, 20); answers the claim's id and the game's definition, the deck the run is
--      replayed on.
--   6. public.close_record_claim(secret, id, verdict, reason, run, seconds): 'verified' keeps the record when the score
--      still beats it (a higher one may have come in meanwhile: 'beaten'), with the run; 'refused' or 'error' records
--      why. Answers the record as every player now reads it, or the verdict.
--   7. public.score_rank re-made (v1.1 step 3's, its answer unchanged): plus the rungs of the same leaderboard, the 10th and
--      the 3rd best of the other players at or under the record and the record itself (a best above the verified record is
--      a device's word no replay backed: never a rung). Only from counts_min players, only when the game has a record.
--   8. private.remove_record(game, why): the owner's way to take a record down (the next claim sets it again).
--   9. public.delete_my_data re-made (step 16's): also the caller's records (the game's record is open again) and claims.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The records.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.game_records (
  game text primary key references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score double precision not null check (abs(score) <= 1000000000),
  seconds double precision not null check (seconds >= 0 and seconds <= 600),
  run jsonb not null check (jsonb_typeof(run) = 'object' and octet_length(run::text) <= 600000),
  claim bigint not null,
  at timestamptz not null default now()
);

comment on table public.game_records is 'v2.0 step 23: the best score per game, kept only after the records function replayed the run (run: its seed, ticks and input log) on the game''s own definition and saw the same score. No client reads it: public.records_for() answers with the public fields.';

create index if not exists game_records_user_idx on public.game_records (user_id);

alter table public.game_records enable row level security;
revoke all on table public.game_records from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The claims (the daily limit, the owner's review). Never the run.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.record_claims (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  game text not null,
  score double precision not null,
  at timestamptz not null default now(),
  verdict text not null default 'pending' check (verdict in ('pending', 'record', 'beaten', 'refused', 'error')),
  reason text check (reason is null or reason in ('run', 'replay', 'game')),
  closed_at timestamptz
);

comment on table private.record_claims is 'v2.0 step 23: every record claim the records function opened (pending), and how it closed: record, beaten (a higher record came first), refused (run, replay, game) or error. The daily limit counts them. Server only.';

create index if not exists record_claims_user_at_idx on private.record_claims (user_id, at desc);

alter table private.record_claims enable row level security;
revoke all on table private.record_claims from public, anon, authenticated;

-- Claims one account may send in 24 hours (each costs a replay on the server): @sap/shared RECORD_CLAIMS_PER_DAY.
create or replace function private.record_claims_per_day()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 20
$$;

revoke all on function private.record_claims_per_day() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The gate: a game whose record a player may see.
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
    where g.id = p_game and g.status = 'published' and g.source = 'engine' and g.definition is not null and not g.creator_hidden
      and (select coalesce(sum(h.plays), 0) from public.event_hourly h where h.game = g.id) >= private.counts_min()
      and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult')
  )
$$;

comment on function private.record_gate(text) is 'v2.0 step 23: a game keeps a record players may see: published, an engine game, not held, from counts_min plays, never a game by a creator under 16 (the counts'' gate).';

revoke all on function private.record_gate(text) from public, anon, authenticated;

-- The holder's handle as every player may read it: only a visible account that has a public creator page (a published
-- game that is not held); else null ("a player").
create or replace function private.record_handle(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.handle from public.profiles p
  where p.id = p_user and p.handle is not null and p.deleted_at is null and p.creator_status = 'visible'
    and exists (select 1 from public.games g where g.submitted_by = p.id and g.status = 'published' and not g.creator_hidden)
$$;

revoke all on function private.record_handle(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The records as every player reads them.
-- ---------------------------------------------------------------------------------------------
create or replace function public.records_for(p_games text[])
returns table (game text, score double precision, handle text, house boolean, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, r.score, case when r.user_id is null then null else private.record_handle(r.user_id) end, false,
    coalesce(r.user_id = auth.uid(), false)
  from (select distinct x.id from unnest((coalesce(p_games, '{}'::text[]))[1:50]) as x(id)) g
  left join public.game_records r on r.game = g.id
  where private.record_gate(g.id)
$$;

comment on function public.records_for(text[]) is 'v2.0 step 23: the records of up to 50 games past the gate: the score (null: none yet), the holder''s handle only when they have a public creator page, and whether the caller holds it.';

revoke all on function public.records_for(text[]) from public;
grant execute on function public.records_for(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. A claim opens (the records function, before its replay).
-- ---------------------------------------------------------------------------------------------
create or replace function public.open_record_claim(p_secret text, p_game text, p_score double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.record_claims_per_day();
  v_record double precision;
  v_definition jsonb;
  v_count integer;
  v_id bigint;
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_record_claim: only the records function opens a claim' using errcode = '42501';
  end if;
  if v_user is null or v_anonymous
    or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    raise exception 'record: account' using errcode = '42501';
  end if;
  if p_game is null or p_score is null or abs(p_score) > 1000000000 or not private.record_gate(p_game) then
    raise exception 'record: game' using errcode = '22023';
  end if;
  select g.definition into v_definition from public.games g where g.id = p_game;
  select r.score into v_record from public.game_records r where r.game = p_game;
  if (v_record is null and p_score <= 0) or (v_record is not null and p_score <= v_record) then
    raise exception 'record: not-a-record' using errcode = '22023';
  end if;
  -- One claim at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_record_claim:' || v_user::text, 0));
  select count(*) into v_count from private.record_claims c where c.user_id = v_user and c.at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'record limit: at most % record claims a day per player', v_limit
      using errcode = 'check_violation', constraint = 'record_claims_daily_limit';
  end if;
  insert into private.record_claims (user_id, game, score) values (v_user, p_game, p_score) returning id into v_id;
  return jsonb_build_object('id', v_id, 'game', p_game, 'definition', v_definition, 'record', v_record);
end;
$$;

comment on function public.open_record_claim(text, text, double precision) is 'v2.0 step 23: the records function opens a claim (the service secret, the caller''s token): a signed-in account, the gate, a score above the record (above 0 on an open one), the daily limit; answers the claim''s id and the game''s definition to replay the run on.';

revoke all on function public.open_record_claim(text, text, double precision) from public, anon;
grant execute on function public.open_record_claim(text, text, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. A claim closes (after the replay).
-- ---------------------------------------------------------------------------------------------
create or replace function public.close_record_claim(p_secret text, p_id bigint, p_verdict text, p_reason text default null, p_run jsonb default null, p_seconds double precision default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_claim private.record_claims%rowtype;
  v_record double precision;
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_record_claim: only the records function closes a claim' using errcode = '42501';
  end if;
  if v_user is null then
    raise exception 'record: account' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('verified', 'refused', 'error') then
    raise exception 'close_record_claim: verdict: verified, refused or error' using errcode = '22023';
  end if;
  select * into v_claim from private.record_claims c where c.id = p_id and c.user_id = v_user and c.verdict = 'pending' for update;
  if not found then
    raise exception 'close_record_claim: no open claim %', p_id using errcode = 'P0002';
  end if;
  if p_verdict <> 'verified' then
    update private.record_claims c set verdict = p_verdict, reason = case when p_reason in ('run', 'replay', 'game') then p_reason end, closed_at = pg_catalog.now()
    where c.id = v_claim.id;
    return jsonb_build_object('verdict', p_verdict);
  end if;
  if p_run is null or jsonb_typeof(p_run) <> 'object' or octet_length(p_run::text) > 600000
    or p_seconds is null or p_seconds < 0 or p_seconds > 600 then
    raise exception 'close_record_claim: run: the verified run and its seconds' using errcode = '22023';
  end if;
  -- One game's record at a time: two verified claims of the same game cannot both win.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.close_record_claim:' || v_claim.game, 0));
  select r.score into v_record from public.game_records r where r.game = v_claim.game;
  if not exists (select 1 from public.games g where g.id = v_claim.game and g.status = 'published')
    or (v_record is not null and v_claim.score <= v_record) then
    update private.record_claims c set verdict = 'beaten', closed_at = pg_catalog.now() where c.id = v_claim.id;
    return jsonb_build_object('verdict', 'beaten');
  end if;
  insert into public.game_records as r (game, user_id, score, seconds, run, claim, at)
  values (v_claim.game, v_user, v_claim.score, p_seconds, p_run, v_claim.id, pg_catalog.now())
  on conflict (game) do update set user_id = excluded.user_id, score = excluded.score, seconds = excluded.seconds, run = excluded.run, claim = excluded.claim, at = excluded.at
  where r.score < excluded.score;
  update private.record_claims c set verdict = 'record', closed_at = pg_catalog.now() where c.id = v_claim.id;
  return jsonb_build_object('verdict', 'record', 'record', jsonb_build_object(
    'game', v_claim.game, 'score', v_claim.score, 'handle', private.record_handle(v_user), 'house', false, 'mine', true));
end;
$$;

comment on function public.close_record_claim(text, bigint, text, text, jsonb, double precision) is 'v2.0 step 23: the records function closes the caller''s open claim: verified (the record kept with its run when the score still beats it, else beaten), refused (run, replay, game) or error.';

revoke all on function public.close_record_claim(text, bigint, text, text, jsonb, double precision) from public, anon;
grant execute on function public.close_record_claim(text, bigint, text, text, jsonb, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. score_rank re-made: plus the rungs of the same leaderboard.
-- ---------------------------------------------------------------------------------------------
create or replace function public.score_rank(p_game text, p_score double precision)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_players bigint;
  v_beaten bigint;
  v_record double precision;
  v_top3 double precision;
  v_top10 double precision;
begin
  if v_user is null then
    raise exception 'score_rank needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  if p_game is null or p_score is null
    or not exists (select 1 from public.games g where g.id = p_game and g.status = 'published' and not g.creator_hidden) then
    return null;
  end if;
  select count(*), count(*) filter (where b.best > p_score) into v_players, v_beaten
  from public.game_bests b
  where b.game = p_game and b.user_id <> v_user;
  if v_players < private.counts_min() then
    return null;
  end if;
  -- v2.0 step 23: the rungs, only under a verified record (a best above it is a device's word no replay backed).
  if private.record_gate(p_game) then
    select r.score into v_record from public.game_records r where r.game = p_game;
  end if;
  if v_record is not null then
    select b.best into v_top3 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best <= v_record order by b.best desc offset 2 limit 1;
    select b.best into v_top10 from public.game_bests b where b.game = p_game and b.user_id <> v_user and b.best <= v_record order by b.best desc offset 9 limit 1;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('players', v_players, 'beaten', v_beaten, 'record', v_record, 'top3', v_top3, 'top10', v_top10));
end;
$$;

comment on function public.score_rank(text, double precision) is 'v1.1 step 3: how many other players beat a score on a published game (their bests), from counts_min players; counts only. v2.0 step 23: plus the record and the 3rd and 10th best at or under it (the rungs).';

revoke all on function public.score_rank(text, double precision) from public, anon;
grant execute on function public.score_rank(text, double precision) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. The owner's way to take a record down (in the SQL editor): select private.remove_record('<game>', 'why');
-- ---------------------------------------------------------------------------------------------
create or replace function private.remove_record(p_game text, p_why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_why is null or char_length(trim(p_why)) = 0 then
    raise exception 'remove_record: say why' using errcode = '22023';
  end if;
  delete from public.game_records r where r.game = p_game;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

comment on function private.remove_record(text, text) is 'v2.0 step 23: the owner takes a game''s record down (the reason required; the next verified claim sets it again).';

revoke all on function private.remove_record(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Delete my data: step 16's, plus the caller's records and claims.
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
  v_bests integer;
  v_comments integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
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
  -- v2.0 step 23: the caller's records (each game's record is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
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
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
