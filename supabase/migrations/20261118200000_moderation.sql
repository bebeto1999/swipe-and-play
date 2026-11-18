-- Step 33 (crqual9): quality is the creator's, safety is the platform's. See docs/safety.md
-- ("The server's part") and docs/supabase.md ("Moderation" and "The feed ranking").
--
-- Idempotent (see the first migration). Needs the migrations of steps 23 and 25.
--
-- No human quality gate: every published game gets its trial in the exploration slot and its own
-- numbers decide its reach (step 25). What the platform owns, and this file adds:
--   1. Pull on first report: a new report moves a PUBLISHED game to "review" for everyone (feed_next
--      and the games read policy deal published rows only). The threshold is a setting (1, the board's
--      rule; a separate knob for proven games, an owner decision). A hidden game stays hidden.
--   2. The abuse guard: at most 10 reports a day per player, refused in SQL with SQLSTATE 23514 (the
--      app's reports sync drops such a row for good); a player whose report on a game was dismissed
--      cannot pull that game again alone.
--   3. The review, from the SQL editor only (no client access, no admin UI yet): the view
--      private.review_queue, private.restore_game(id) and private.remove_game(id, reason), both logged
--      to private.moderation_log, as the trigger's pulls are.
--   4. First impressions: public.feed_next deals the first 10 cards of a new player (and of the
--      not personalized feed, which treats everyone as a first visit) from PROVEN games (enough
--      impressions and a quality at least the prior's) while any is left: never the trial pool, never
--      an exploration slot there.
--   5. The live check's clean-up: public.clear_check_reports() deletes the caller's own reports on the
--      reserved "sap-check-" game ids, which no game may use.
--
-- Every write below is qualified with WHERE: API requests run under pg_safeupdate (step 25's lesson).

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers.
-- ---------------------------------------------------------------------------------------------

-- The moderation knobs. Replace the function to change one (docs/safety.md "Owner decisions").
create or replace function private.moderation_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'pull_threshold' then 1          -- open reports from different players that pull a published game into review (the board: the first)
    when 'pull_threshold_proven' then 1   -- the same for a proven game: an owner decision to raise it (2 or 3) so one account cannot pull a hit
    when 'reports_per_day' then 10        -- reports one player may file in 24 hours; the next one is refused
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (step 33): the pull threshold, the threshold for proven games, the daily report limit. Replace the function to change one.';

-- Every number of the feed ranking: step 25's, plus step 33's three for first impressions. Step 26
-- replaces this function too: keep these names.
create or replace function private.rank_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    -- Game scores (private.score_games)
    when 'score_window_days' then 90          -- event_hourly rows older than this are not read
    when 'score_half_life_hours' then 336     -- 14 days: an hour's counts weigh half after two weeks (old hits fade)
    when 'prior_min_impressions' then 100     -- below this many (decayed) impressions in the catalog the defaults are the prior
    when 'prior_play_rate' then 0.35          -- the defaults: plays over impressions, holds over plays, replays over plays
    when 'prior_hold_rate' then 0.40
    when 'prior_replay_rate' then 0.10
    when 'strength_impressions' then 100      -- the prior weighs as much as this many impressions (play rate)
    when 'strength_plays' then 30             -- ... and this many plays (hold and replay rates)
    when 'confidence_z' then 1                -- a rate is its posterior mean minus this many standard deviations
    when 'trial_impressions' then 300         -- a game is new or low-data (the exploration pool) below this
    -- Player taste (private.score_players)
    when 'taste_window_days' then 14          -- raw events are kept 14 days
    when 'taste_half_life_days' then 7
    when 'taste_prior' then 3                 -- weight = (yes - no) / (yes + no + prior), in (-1, 1)
    when 'taste_strength' then 0.5            -- taste match = 1 + strength x mean(template, category, moods), clamped
    when 'taste_min' then 0.5
    when 'taste_max' then 1.5
    -- The feed (public.feed_next)
    when 'fresh_half_life_hours' then 48      -- a game seen an hour ago is near the floor, two days ago at half
    when 'fresh_floor' then 0.05
    when 'opening_size' then 5                -- new players: five deliberately different templates first
    when 'new_player_seen' then 5             -- a player who saw fewer published games than this is new
    when 'explore_gap_min' then 5             -- every 5th to 8th card is an exploration slot
    when 'explore_gap_max' then 8
    when 'creator_cap' then 3                 -- at most this many cards of one creator ...
    when 'creator_window' then 10             -- ... in any run of this many
    when 'page_max' then 30
    when 'cursor_max' then 1000               -- a session deals at most this many cards
    -- First impressions (step 33)
    when 'first_cards_proven' then 10         -- a new player's first cards (and the not personalized feed's): proven games only, no exploration slot
    when 'proven_min_impressions' then 300    -- proven: at least this many impressions (its trial is over) ...
    when 'proven_quality_ratio' then 1        -- ... and a quality at least this times the prior's (an untested game's)
  end;
  if v is null then
    raise exception 'private.rank_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.rank_setting(text) is 'Every number of the feed ranking (steps 25 and 33). Replace the function to tune.';

-- ---------------------------------------------------------------------------------------------
-- 2. Proven games: had their trial and did at least as well as an untested game is assumed to.
-- ---------------------------------------------------------------------------------------------

-- The quality an untested game gets: the scoring job's prior, or the defaults before its first run.
create or replace function private.prior_quality()
returns double precision
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select p.quality from private.feed_prior p where p.id),
    private.quality_score(
      private.smoothed(0, 0, private.rank_setting('prior_play_rate'), private.rank_setting('strength_impressions'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, private.rank_setting('prior_hold_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, private.rank_setting('prior_replay_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z'))))
$$;

create or replace function private.is_proven(p_impressions integer, p_quality double precision, p_prior double precision)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_impressions, 0) >= private.rank_setting('proven_min_impressions')
    and coalesce(p_quality, 0) >= private.rank_setting('proven_quality_ratio') * coalesce(p_prior, 0)
$$;

create or replace function private.game_is_proven(p_game text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select private.is_proven(s.impressions, s.quality, private.prior_quality()) from public.game_scores s where s.game = p_game), false)
$$;

-- How many players' open reports pull this game into review.
create or replace function private.pull_threshold(p_game text)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(1, (case when private.game_is_proven(p_game)
    then private.moderation_setting('pull_threshold_proven')
    else private.moderation_setting('pull_threshold') end)::integer)
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. The moderation log and the reserved check ids.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.moderation_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  game text not null,
  -- pull: a report pulled it (the trigger); restore, remove: the review (the SQL editor).
  action text not null check (action in ('pull', 'restore', 'remove')),
  from_status text,
  to_status text not null,
  -- The open reports of the game when it happened (a restore dismisses them, a remove upholds them).
  reports integer not null default 0,
  -- The report that pulled it.
  report text,
  -- remove: why (required); restore: an optional note.
  reason text,
  -- "first report" for a pull, else the database user who ran the review.
  actor text not null
);

comment on table private.moderation_log is 'Every pull, restore and remove of a game (step 33). Server only: not exposed, no client grant.';

create index if not exists moderation_log_game_idx on private.moderation_log (game, at desc);

alter table private.moderation_log enable row level security;
revoke all on table private.moderation_log from public, anon, authenticated;

-- "sap-check-..." ids are reserved for npm run check:supabase: no game may use one, so its reports
-- can never pull anything and clear_check_reports() can never delete a real report.
alter table public.games drop constraint if exists games_not_reserved;
alter table public.games add constraint games_not_reserved check (id not like 'sap-check-%');

-- ---------------------------------------------------------------------------------------------
-- 4. The triggers on reports.
-- ---------------------------------------------------------------------------------------------

-- Before a report is stored: at most reports_per_day a day per player. A report sent again (the same
-- id; ON CONFLICT DO NOTHING then skips it) is not counted, nor one written without a reporter (by
-- the server, never a player: the column defaults to auth.uid()).
create or replace function private.limit_reports()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := private.moderation_setting('reports_per_day')::integer;
  v_count integer;
begin
  if new.reporter is null or exists (select 1 from public.reports r where r.id = new.id) then
    return new;
  end if;
  -- One report at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('private.limit_reports:' || new.reporter::text, 0));
  select count(*) into v_count
  from public.reports r
  where r.reporter = new.reporter and r.received_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'report limit: at most % reports a day per player', v_limit
      using errcode = 'check_violation', constraint = 'reports_daily_limit',
        hint = 'The report is refused for good (the app drops it); the game stays hidden on the device.';
  end if;
  return new;
end;
$$;

-- After a report is stored: pull a published game into review once enough different players have
-- open reports on it (private.pull_threshold: 1 by default, the first report). A player whose report
-- on this game was dismissed by the review does not count again: one account cannot pull a restored
-- game back on its own. The UPDATE always runs (on no row when nothing is due), so the live check
-- proves it passes pg_safeupdate through the API.
create or replace function private.pull_reported_game()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open integer;
begin
  if new.status <> 'open' then
    return null;
  end if;
  select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
  from public.reports r
  where r.game = new.game and r.status = 'open'
    and not exists (
      select 1 from public.reports d
      where d.game = r.game and d.reporter = r.reporter and d.status = 'dismissed'
    );
  update public.games g
  set status = 'review', updated_at = pg_catalog.now()
  where g.id = new.game and g.status = 'published' and v_open >= private.pull_threshold(new.game);
  if found then
    insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
    values (new.game, 'pull', 'published', 'review', v_open, new.id, 'first report');
  end if;
  return null;
end;
$$;

drop trigger if exists reports_daily_limit on public.reports;
create trigger reports_daily_limit before insert on public.reports
  for each row execute function private.limit_reports();

drop trigger if exists reports_pull_game on public.reports;
create trigger reports_pull_game after insert on public.reports
  for each row execute function private.pull_reported_game();

-- ---------------------------------------------------------------------------------------------
-- 5. The review (the SQL editor; docs/safety.md "How to review").
-- ---------------------------------------------------------------------------------------------

-- Games in review (pulled by a report, or new and waiting) and games with open reports, the pulled
-- ones first, oldest report first: open reports, how many players, reasons with counts, first and
-- last report, when it was pulled, the notes (free text from players who may be minors: read them
-- here, never copy them elsewhere).
create or replace view private.review_queue as
select
  g.id as game,
  g.title,
  g.creator,
  g.source,
  g.status,
  q.open_reports,
  q.reporters,
  rs.reasons,
  q.first_report,
  q.last_report,
  pl.pulled_at,
  q.notes
from public.games g
cross join lateral (
  select
    count(*)::integer as open_reports,
    count(distinct coalesce(r.reporter::text, 'report:' || r.id))::integer as reporters,
    min(r.received_at) as first_report,
    max(r.received_at) as last_report,
    coalesce(array_agg(r.note order by r.received_at) filter (where r.note is not null), '{}') as notes
  from public.reports r
  where r.game = g.id and r.status = 'open'
) q
cross join lateral (
  select coalesce(jsonb_object_agg(x.reason, x.n order by x.reason), '{}'::jsonb) as reasons
  from (select r.reason, count(*) as n from public.reports r where r.game = g.id and r.status = 'open' group by r.reason) x
) rs
left join lateral (
  select max(l.at) as pulled_at from private.moderation_log l where l.game = g.id and l.action = 'pull'
) pl on true
where g.status = 'review' or q.open_reports > 0
order by (g.status = 'review') desc, q.first_report nulls last, g.id;

comment on view private.review_queue is 'The review queue (step 33): games in review or with open reports, with counts, reasons and times. SQL editor only.';

revoke all on table private.review_queue from public, anon, authenticated;

-- Back to the feed: published again, its open reports dismissed (their reporters cannot pull it again
-- alone), logged.
create or replace function private.restore_game(p_game text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
begin
  select g.status into v_from from public.games g where g.id = p_game for update;
  if not found then
    raise exception 'restore_game: no game %', p_game using errcode = 'P0002';
  end if;
  update public.games g set status = 'published', updated_at = pg_catalog.now() where g.id = p_game;
  update public.reports r set status = 'dismissed' where r.game = p_game and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (p_game, 'restore', v_from, 'published', v_reports, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('game', p_game, 'action', 'restore', 'from', v_from, 'to', 'published', 'reports_dismissed', v_reports);
end;
$$;

-- Out of every feed for good: hidden, its open reports upheld, logged with the reason (required).
create or replace function private.remove_game(p_game text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'remove_game: say why (the reason is logged)' using errcode = '22023';
  end if;
  select g.status into v_from from public.games g where g.id = p_game for update;
  if not found then
    raise exception 'remove_game: no game %', p_game using errcode = 'P0002';
  end if;
  update public.games g set status = 'hidden', updated_at = pg_catalog.now() where g.id = p_game;
  update public.reports r set status = 'upheld' where r.game = p_game and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values (p_game, 'remove', v_from, 'hidden', v_reports, btrim(p_reason), session_user);
  return jsonb_build_object('game', p_game, 'action', 'remove', 'from', v_from, 'to', 'hidden', 'reports_upheld', v_reports);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6. The live check's clean-up: the caller's own reports on reserved "sap-check-" ids, nothing else.
-- ---------------------------------------------------------------------------------------------
create or replace function public.clear_check_reports()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_rows integer;
begin
  if v_user is null then
    raise exception 'clear_check_reports needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.reports r where r.reporter = v_user and r.game like 'sap-check-%';
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

comment on function public.clear_check_reports() is 'npm run check:supabase cleans up after itself: deletes the caller''s own reports on reserved sap-check- game ids (step 33).';

-- ---------------------------------------------------------------------------------------------
-- 7. The feed: step 25's feed_next with first impressions protected (search "step 33").
-- ---------------------------------------------------------------------------------------------
create or replace function public.feed_next(
  after_cursor text default null,
  page_size integer default 10,
  personalized boolean default true,
  seed bigint default 0,
  first_game text default null,
  taste integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_size integer;
  v_personal boolean := coalesce(feed_next.personalized, true);
  v_seed bigint := coalesce(feed_next.seed, 0);
  v_dealt text[] := '{}';
  v_all text[];
  v_start integer;
  v_trial double precision := private.rank_setting('trial_impressions');
  v_t_min double precision := private.rank_setting('taste_min');
  v_t_max double precision := private.rank_setting('taste_max');
  v_t_strength double precision := private.rank_setting('taste_strength');
  v_f_half double precision := private.rank_setting('fresh_half_life_hours');
  v_f_floor double precision := private.rank_setting('fresh_floor');
  v_opening_size integer := private.rank_setting('opening_size')::integer;
  v_cap integer := private.rank_setting('creator_cap')::integer;
  v_window integer := private.rank_setting('creator_window')::integer;
  v_first_n integer := private.rank_setting('first_cards_proven')::integer;
  v_prior double precision := private.prior_quality();
  v_profile public.player_taste%rowtype;
  v_has_profile boolean := false;
  v_seen_count integer := 0;
  v_opening boolean;
  v_protect boolean;
  v_guard boolean;
  v_picks text[] := '{}';
  v_short boolean := false;
  v_steer boolean := false;
  v_explore integer[];
  v_pos integer;
  v_prev text;
  v_group_seen boolean;
  v_rest integer;
  v_allowed text[];
  v_capped text[];
  v_keys text[];
  v_round text[] := '{}';
  v_shown text[] := '{}';
  v_key text;
  v_pick text;
  v_slot text;
  v_score double precision;
  v_level integer;
  v_try integer;
  v_cards jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'feed_next needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  v_size := least(greatest(coalesce(feed_next.page_size, 10), 1), private.rank_setting('page_max')::integer);

  -- The cursor: "v1:" then the ids dealt so far, in order.
  if feed_next.after_cursor is not null and feed_next.after_cursor <> '' then
    if left(feed_next.after_cursor, 3) <> 'v1:' or length(feed_next.after_cursor) > 70000 then
      raise exception 'feed_next: unknown cursor' using errcode = '22023';
    end if;
    v_dealt := array_remove(string_to_array(substr(feed_next.after_cursor, 4), ','), '');
  end if;
  v_start := cardinality(v_dealt);
  v_all := v_dealt;

  -- The player (personalized only): the taste profile, the published games seen before, the picks.
  if v_personal then
    select * into v_profile from public.player_taste t where t.user_id = v_user;
    v_has_profile := found;
    select count(distinct e.game) into v_seen_count
    from public.events e
    join public.games g on g.id = e.game and g.status = 'published'
    where e.user_id = v_user and e.name = 'impression';
    if feed_next.taste between 1 and 255 then
      select coalesce(array_agg(m.mood order by m.i), '{}') into v_picks
      from unnest(array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly']) with ordinality as m(mood, i)
      where ((feed_next.taste / 4) >> (m.i::integer - 1)) & 1 = 1;
      v_short := feed_next.taste % 4 = 1;
      v_steer := cardinality(v_picks) > 0 or v_short;
    end if;
  end if;
  -- The variety opening: new players, and everyone when not personalized (v0.1: a first visit's order).
  -- Step 33: the same sessions get their first cards from proven games.
  v_opening := not v_personal or v_seen_count < private.rank_setting('new_player_seen');

  if v_start >= private.rank_setting('cursor_max') then
    return jsonb_build_object('v', 1, 'cards', v_cards, 'cursor', 'v1:' || array_to_string(v_all, ','), 'done', true, 'opening', v_opening, 'personalized', v_personal);
  end if;

  -- The candidates: published, not dealt yet, not reported by this player (unless the review dismissed
  -- the report), each with its rank = quality x taste match x freshness (the last two personalized only)
  -- and (step 33) whether it is proven. A new name (step 25's was feed_cands): a temp table of the old
  -- shape may still exist in the session.
  create temp table if not exists feed_pool (
    game text primary key,
    key text not null,
    category text,
    creator text,
    moods text[],
    len text,
    handle boolean,
    rank double precision not null,
    seen boolean not null,
    impressions integer not null,
    trial boolean not null,
    proven boolean not null,
    tiebreak bigint not null,
    taken boolean not null default false
  ) on commit drop;
  -- Truncate, not a bare delete: API requests run under pg_safeupdate, which refuses DELETE without WHERE.
  truncate pg_temp.feed_pool;

  insert into pg_temp.feed_pool (game, key, category, creator, moods, len, handle, rank, seen, impressions, trial, proven, tiebreak)
  select
    g.id,
    private.order_key(g.source, g.template),
    g.category,
    g.creator,
    g.moods,
    g.length,
    g.handle_mode,
    coalesce(sc.quality, v_prior) * tm.match * fr.fresh,
    s.game is not null,
    coalesce(sc.impressions, 0),
    coalesce(sc.impressions, 0) < v_trial,
    private.is_proven(coalesce(sc.impressions, 0), coalesce(sc.quality, v_prior), v_prior),
    hashtextextended(g.id || ':' || v_seed::text, 0)
  from public.games g
  left join public.game_scores sc on sc.game = g.id
  left join (
    select e.game, max(least(e.at, e.received_at)) as seen_at
    from public.events e
    where e.user_id = v_user and e.name = 'impression' and e.game is not null
    group by e.game
  ) s on v_personal and s.game = g.id
  cross join lateral (
    select case when v_has_profile then least(v_t_max, greatest(v_t_min, 1 + v_t_strength * (
      coalesce((v_profile.templates ->> private.order_key(g.source, g.template))::double precision, 0)
      + coalesce((v_profile.categories ->> g.category)::double precision, 0)
      + coalesce((select avg((v_profile.moods ->> mm.mood)::double precision) from unnest(g.moods) as mm(mood)), 0)
    ) / 3)) else 1 end as match
  ) tm
  cross join lateral (
    select case when s.game is null then 1::double precision
      else greatest(v_f_floor, 1 - power(0.5::double precision, greatest(extract(epoch from (now() - s.seen_at))::double precision, 0) / 3600.0 / v_f_half))
    end as fresh
  ) fr
  where g.status = 'published'
    and not (g.id = any (v_dealt))
    and not exists (
      select 1 from public.reports r
      where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'
    );

  v_explore := private.explore_positions(v_seed, v_start + v_size);

  for v_pos in v_start .. v_start + v_size - 1 loop
    exit when not exists (select 1 from pg_temp.feed_pool c where not c.taken);

    -- Step 33, first impressions: in the first cards of an opening session only proven games are dealt
    -- while one is left (the guard: it beats the creator cap and the spread, which then apply among the
    -- proven games), and no exploration slot is dealt there at all.
    v_protect := v_opening and v_pos < v_first_n;
    v_guard := v_protect and exists (select 1 from pg_temp.feed_pool c where not c.taken and c.proven);

    -- The neighbour to differ from, and the creators already at their cap in the last cards.
    select private.order_key(g.source, g.template) into v_prev from public.games g where g.id = v_all[cardinality(v_all)];
    if cardinality(v_all) = 0 then v_prev := null; end if;
    select coalesce(array_agg(x.creator), '{}') into v_capped
    from (
      select g.creator
      from unnest(v_all[greatest(cardinality(v_all) - v_window + 2, 1):cardinality(v_all)]) as d(id)
      join public.games g on g.id = d.id
      group by g.creator
      having count(*) >= v_cap
    ) x;

    -- The group dealt now: the unseen games, then (personalized) the games seen before.
    v_group_seen := v_personal and not exists (select 1 from pg_temp.feed_pool c where not c.taken and not c.seen and (not v_guard or c.proven));
    -- v0.1's spread: the keys that, placed here, still leave an order without two neighbours alike.
    select count(*)::integer - 1 into v_rest from pg_temp.feed_pool c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven);
    with counts as (
      select c.key, count(*)::integer as n from pg_temp.feed_pool c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven) group by c.key
    )
    select coalesce(array_agg(k.key), '{}') into v_allowed
    from counts k
    where not exists (
      select 1 from counts k2
      where (k2.key = k.key and k2.n - 1 > v_rest / 2) or (k2.key <> k.key and k2.n > (v_rest + 1) / 2)
    );

    v_pick := null;
    v_slot := null;

    -- 1. A deep link's game goes first (the player asked for it: proven or not).
    if v_pos = 0 and feed_next.first_game is not null then
      select c.game into v_pick from pg_temp.feed_pool c where c.game = feed_next.first_game and not c.taken;
      if v_pick is not null then v_slot := 'linked'; end if;
    end if;

    -- 2. The opening (v0.1's rule): the keys round-robin, in the order the ranking meets them (with
    --    picks that steer, the key with the best fitting card first; step 33: keys with a proven game
    --    first); within a key unseen first, then no handle mode, then the picks, then the fewest moods
    --    already shown, then the rank.
    if v_pick is null and v_opening and v_pos < v_opening_size then
      if v_keys is null then
        select coalesce(array_agg(k.key order by k.ineligible, k.cost, k.best desc, k.tie), '{}') into v_keys
        from (
          select c.key,
            min(case when not v_guard or c.proven then 0 else 1 end) as ineligible,
            min(case when v_steer then
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + 100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
              + (case when v_short and c.len <> 'short' then 10 else 0 end)
            else 0 end) as cost,
            max(c.rank) as best,
            min(c.tiebreak) as tie
          from pg_temp.feed_pool c
          where not c.taken
          group by c.key
        ) k;
      end if;
      for v_try in 1 .. 2 loop
        foreach v_key in array v_keys loop
          continue when v_key = any (v_round) or v_key is not distinct from v_prev;
          for v_level in 0 .. 1 loop
            select c.game into v_pick
            from pg_temp.feed_pool c
            where not c.taken and c.key = v_key
              and (not v_guard or c.proven)
              and (v_level >= 1 or not (c.creator = any (v_capped)))
            order by
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + (case when v_steer then
                  100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
                  + (case when v_short and c.len <> 'short' then 10 else 0 end)
                else 0 end)
              + (select count(*) from unnest(c.moods) as m(mood) where m.mood = any (v_shown)),
              c.rank desc, c.tiebreak
            limit 1;
            exit when v_pick is not null;
          end loop;
          exit when v_pick is not null;
        end loop;
        exit when v_pick is not null;
        -- Every key had its turn this round: the next round.
        v_round := '{}';
      end loop;
      if v_pick is not null then
        v_slot := 'opening';
        v_round := v_round || (select c.key from pg_temp.feed_pool c where c.game = v_pick);
        v_shown := v_shown || coalesce((select c.moods from pg_temp.feed_pool c where c.game = v_pick), '{}');
      end if;
    end if;

    -- 3. The exploration slot: a new or low-data game (fewest impressions first), every 5th to 8th card;
    --    never among an opening session's first cards (step 33).
    if v_pick is null and not v_protect and v_pos = any (v_explore) then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_pool c
        where not c.taken and c.trial
          and c.key is distinct from v_prev
          and (v_level >= 3 or not (c.creator = any (v_capped)))
          and (v_level >= 2 or c.seen = v_group_seen)
          and (v_level >= 1 or c.key = any (v_allowed))
        order by c.seen, c.impressions, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      if v_pick is not null then v_slot := 'explore'; end if;
    end if;

    -- 4. The ranked slot: the best rank of the group that keeps the spread and the creator cap; then
    --    without the cap; then the most frequent other key (the fewest repeats); then anything left
    --    (step 33: among the proven games while the guard holds).
    if v_pick is null then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_pool c
        where not c.taken and c.seen = v_group_seen
          and (not v_guard or c.proven)
          and (v_level >= 3 or c.key is distinct from v_prev)
          and (v_level >= 2 or c.key = any (v_allowed))
          and (v_level >= 1 or not (c.creator = any (v_capped)))
        order by
          case when v_level = 2 then (select count(*) from pg_temp.feed_pool c2 where not c2.taken and c2.seen = v_group_seen and (not v_guard or c2.proven) and c2.key = c.key) else 0 end desc,
          c.rank desc, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      v_slot := 'ranked';
    end if;

    exit when v_pick is null;
    update pg_temp.feed_pool c set taken = true where c.game = v_pick returning c.rank into v_score;
    v_all := v_all || v_pick;
    v_cards := v_cards || jsonb_build_array(jsonb_build_object('game', v_pick, 'slot', v_slot, 'score', round(v_score::numeric, 4), 'position', v_pos));
  end loop;

  return jsonb_build_object(
    'v', 1,
    'cards', v_cards,
    'cursor', 'v1:' || array_to_string(v_all, ','),
    'done', not exists (select 1 from pg_temp.feed_pool c where not c.taken),
    'opening', v_opening,
    'personalized', v_personal
  );
end;
$$;

comment on function public.feed_next(text, integer, boolean, bigint, text, integer) is 'The feed API (steps 25 and 33): the next cards of the signed-in player''s session, ranked; an opening session''s first cards are proven games. Callable by signed-in users (anonymous included).';

-- ---------------------------------------------------------------------------------------------
-- 8. Grants: nothing new for clients but clear_check_reports(); the review is the owner's alone.
-- ---------------------------------------------------------------------------------------------
revoke all on function private.moderation_setting(text) from public, anon, authenticated;
revoke all on function private.rank_setting(text) from public, anon, authenticated;
revoke all on function private.prior_quality() from public, anon, authenticated;
revoke all on function private.is_proven(integer, double precision, double precision) from public, anon, authenticated;
revoke all on function private.game_is_proven(text) from public, anon, authenticated;
revoke all on function private.pull_threshold(text) from public, anon, authenticated;
revoke all on function private.limit_reports() from public, anon, authenticated;
revoke all on function private.pull_reported_game() from public, anon, authenticated;
revoke all on function private.restore_game(text, text) from public, anon, authenticated;
revoke all on function private.remove_game(text, text) from public, anon, authenticated;

revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;
grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;

revoke all on function public.clear_check_reports() from public, anon;
grant execute on function public.clear_check_reports() to authenticated;
