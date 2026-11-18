-- Step 25 (rankpip): the feed ranking pipeline, v0.2 in plain SQL. See docs/supabase.md
-- "The feed ranking".
--
-- Idempotent (see the first migration). Needs the four migrations of step 23.
--
-- Every five minutes (pg_cron "sap-feed-scores", private.refresh_feed_scores()):
--   1. private.aggregate_events_hourly()  brings event_hourly up to two minutes ago (it now also
--                                         counts the impressions an exploration slot dealt);
--   2. private.score_games()              one quality score per game     -> public.game_scores;
--   3. private.score_players()            one taste profile per player   -> public.player_taste.
-- On request (a signed-in client, anonymous included):
--   4. public.feed_next(...)              the next cards for the session's player: rank = quality x
--                                         taste match x freshness, re-ranked for diversity and creator
--                                         caps, with the exploration slot and the new-player opening,
--                                         behind the safety filter.
--
-- The numbers live in private.rank_setting(); the quality formula is private.quality_score() alone and
-- the taste signals are private.taste_signal() alone, so step 26 (rank on hold and return, penalise
-- clickbait) replaces those functions and nothing else; the learned ranker of v0.5 is one more scoring
-- step between 2 and 4 (it writes a column of game_scores that feed_next multiplies in).
--
-- Clients get EXECUTE on public.feed_next and nothing else new: game_scores and player_taste have row
-- level security on and no grant, the scoring functions live in "private".

-- ---------------------------------------------------------------------------------------------
-- 1. event_hourly counts the impressions dealt by an exploration slot (impression.slot = explore,
--    step 25): the fair trial each game had. The aggregation is step 23's, plus that one count.
-- ---------------------------------------------------------------------------------------------
alter table public.event_hourly add column if not exists explore_impressions integer not null default 0;
comment on column public.event_hourly.explore_impressions is 'impression with data.slot = explore (step 25): impressions dealt by an exploration slot';

create or replace function private.aggregate_events_hourly(p_until timestamptz default now() - interval '2 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_rows integer := 0;
begin
  -- One run at a time.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.aggregate_events_hourly'));

  select s.watermark into v_from from private.job_state s where s.job = 'event_hourly';
  v_from := coalesce(v_from, '-infinity'::timestamptz);
  if p_until <= v_from then
    return 0;
  end if;

  with fresh as (
    select
      e.game,
      pg_catalog.date_trunc('hour', greatest(least(e.at, e.received_at), e.received_at - interval '30 days'), 'UTC') as hour,
      e.name,
      e.data
    from public.events e
    where e.received_at > v_from
      and e.received_at <= p_until
      and e.game is not null
  ),
  counted as (
    select
      f.game,
      f.hour,
      count(*) filter (where f.name = 'impression') as impressions,
      count(*) filter (where f.name = 'impression' and f.data ->> 'slot' = 'explore') as explore_impressions,
      count(*) filter (where f.name = 'skip') as skips,
      count(*) filter (where f.name = 'skip' and f.data ->> 'under1s' = 'true') as quick_skips,
      count(*) filter (where f.name = 'play-start') as plays,
      count(*) filter (where f.name = 'hold-20s') as holds,
      count(*) filter (where f.name = 'play-exit' and f.data ->> 'swipeOutUnder5s' = 'true') as quick_exits,
      count(*) filter (where f.name = 'replay') as replays,
      coalesce(sum(
        case when pg_catalog.jsonb_typeof(f.data -> 'secondsPlayed') = 'number'
          then least(greatest((f.data ->> 'secondsPlayed')::numeric, 0), 86400)
        end
      ) filter (where f.name = 'play-exit'), 0) as play_seconds,
      count(*) filter (where f.name = 'return') as returns,
      count(*) filter (where f.name = 'like' and f.data ->> 'undo' is distinct from 'true') as likes,
      count(*) filter (where f.name = 'like' and f.data ->> 'undo' = 'true') as unlikes,
      count(*) filter (where f.name = 'save' and f.data ->> 'undo' is distinct from 'true') as saves,
      count(*) filter (where f.name = 'save' and f.data ->> 'undo' = 'true') as unsaves,
      count(*) filter (where f.name = 'share' and f.data ->> 'cancelled' is distinct from 'true') as shares,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'sent' and f.data ->> 'cancelled' is distinct from 'true') as challenges_sent,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'opened') as challenges_opened,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'beat') as challenge_beats,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'tied') as challenge_ties,
      count(*) filter (where f.name = 'challenge' and f.data ->> 'act' = 'missed') as challenge_misses,
      count(*) filter (where f.name = 'report') as reports,
      count(*) as events
    from fresh f
    group by f.game, f.hour
  )
  insert into public.event_hourly as h (
    game, hour, impressions, explore_impressions, skips, quick_skips, plays, holds, quick_exits, replays, play_seconds,
    returns, likes, unlikes, saves, unsaves, shares, challenges_sent, challenges_opened,
    challenge_beats, challenge_ties, challenge_misses, reports, events, updated_at
  )
  select
    c.game, c.hour, c.impressions, c.explore_impressions, c.skips, c.quick_skips, c.plays, c.holds, c.quick_exits, c.replays, c.play_seconds,
    c.returns, c.likes, c.unlikes, c.saves, c.unsaves, c.shares, c.challenges_sent, c.challenges_opened,
    c.challenge_beats, c.challenge_ties, c.challenge_misses, c.reports, c.events, pg_catalog.now()
  from counted c
  on conflict (game, hour) do update set
    impressions = h.impressions + excluded.impressions,
    explore_impressions = h.explore_impressions + excluded.explore_impressions,
    skips = h.skips + excluded.skips,
    quick_skips = h.quick_skips + excluded.quick_skips,
    plays = h.plays + excluded.plays,
    holds = h.holds + excluded.holds,
    quick_exits = h.quick_exits + excluded.quick_exits,
    replays = h.replays + excluded.replays,
    play_seconds = h.play_seconds + excluded.play_seconds,
    returns = h.returns + excluded.returns,
    likes = h.likes + excluded.likes,
    unlikes = h.unlikes + excluded.unlikes,
    saves = h.saves + excluded.saves,
    unsaves = h.unsaves + excluded.unsaves,
    shares = h.shares + excluded.shares,
    challenges_sent = h.challenges_sent + excluded.challenges_sent,
    challenges_opened = h.challenges_opened + excluded.challenges_opened,
    challenge_beats = h.challenge_beats + excluded.challenge_beats,
    challenge_ties = h.challenge_ties + excluded.challenge_ties,
    challenge_misses = h.challenge_misses + excluded.challenge_misses,
    reports = h.reports + excluded.reports,
    events = h.events + excluded.events,
    updated_at = pg_catalog.now();
  get diagnostics v_rows = row_count;

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('event_hourly', p_until, pg_catalog.now(), v_rows)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_rows;
end;
$$;

comment on function private.aggregate_events_hourly(timestamptz) is 'Adds the events received since the last run to event_hourly (pg_cron: hourly, and every 5 minutes before the scores). Returns the rows written.';

-- ---------------------------------------------------------------------------------------------
-- 2. The numbers. One place, so a change is one "create or replace" (step 26 tunes here).
-- ---------------------------------------------------------------------------------------------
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
  end;
  if v is null then
    raise exception 'private.rank_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.rank_setting(text) is 'Every number of the feed ranking (step 25). Replace the function to tune.';

-- ---------------------------------------------------------------------------------------------
-- 3. The scores and the profiles. Server-side only: RLS on, no grant to any client role.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.game_scores (
  game text primary key,
  -- Raw counts over the score window (event_hourly, 90 days).
  impressions integer not null default 0,
  plays integer not null default 0,
  holds integer not null default 0,
  replays integer not null default 0,
  -- Impressions an exploration slot dealt: the fair trial the game had.
  trial_impressions integer not null default 0,
  -- The same counts time-decayed (half-life 14 days).
  weighted_impressions double precision not null default 0,
  weighted_plays double precision not null default 0,
  weighted_holds double precision not null default 0,
  weighted_replays double precision not null default 0,
  -- Smoothed rates (Bayesian toward the catalog mean, minus one posterior standard deviation).
  play_rate double precision not null,
  hold_rate double precision not null,
  replay_rate double precision not null,
  -- private.quality_score(play_rate, hold_rate, replay_rate).
  quality double precision not null,
  -- Fewer than trial_impressions (300) impressions: an exploration slot may deal it.
  in_trial boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.game_scores is 'Per game quality for the feed ranking (step 25), rewritten every 5 minutes by private.score_games(). Not readable by clients.';

create index if not exists game_scores_quality_idx on public.game_scores (quality desc);

alter table public.game_scores enable row level security;
revoke all on table public.game_scores from anon, authenticated;

-- The catalog's means the scores were smoothed toward, and the quality a game without data gets.
create table if not exists private.feed_prior (
  id boolean primary key default true check (id),
  play_rate double precision not null,
  hold_rate double precision not null,
  replay_rate double precision not null,
  quality double precision not null,
  weighted_impressions double precision not null default 0,
  updated_at timestamptz not null default now()
);

alter table private.feed_prior enable row level security;
revoke all on table private.feed_prior from public, anon, authenticated;

create table if not exists public.player_taste (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- order key (template; html5 for a third-party build) -> weight in (-1, 1)
  templates jsonb not null default '{}'::jsonb,
  -- category (timing, runner, physics) -> weight
  categories jsonb not null default '{}'::jsonb,
  -- mood -> weight
  moods jsonb not null default '{}'::jsonb,
  -- how many signals (events) the weights come from
  signals integer not null default 0,
  updated_at timestamptz not null default now()
);

comment on table public.player_taste is 'Per player taste for the feed ranking (step 25), from what the player played versus skipped in the last 14 days (events.user_id). Not readable by clients.';

alter table public.player_taste enable row level security;
revoke all on table public.player_taste from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The scoring steps.
-- ---------------------------------------------------------------------------------------------

-- A rate of hits over trials, Bayesian-smoothed toward "p_prior" (a Beta prior worth "p_strength"
-- trials) and lowered by "p_z" posterior standard deviations: a small sample sits below the catalog
-- mean, a large one at its own rate, so 5 impressions cannot outrank 5,000 with a similar rate.
create or replace function private.smoothed(p_hits double precision, p_trials double precision, p_prior double precision, p_strength double precision, p_z double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select case
    when s.a + s.b <= 0 then p_prior
    else greatest(0::double precision, s.a / (s.a + s.b) - p_z * sqrt(s.a * s.b / ((s.a + s.b) * (s.a + s.b) * (s.a + s.b + 1))))
  end
  from (
    select
      greatest(least(p_hits, p_trials), 0) + p_strength * p_prior as a,
      greatest(p_trials - greatest(least(p_hits, p_trials), 0), 0) + p_strength * (1 - p_prior) as b
  ) s
$$;

-- THE quality formula (v0.2): plays over impressions x holds past 20 s over plays x a replay bonus.
-- Step 26 replaces this function (rank on hold and return, penalise a high play rate with a low hold).
create or replace function private.quality_score(p_play_rate double precision, p_hold_rate double precision, p_replay_rate double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select p_play_rate * p_hold_rate * (1 + p_replay_rate)
$$;

-- What one event says about the player's taste for its game: positive for a yes (play, hold, replay,
-- like, save, share), negative for a no (a skip, a quick exit, an un-like). Step 26 may reweigh.
create or replace function private.taste_signal(p_name text, p_data jsonb)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select case p_name
    when 'play-start' then 1.0
    when 'hold-20s' then 1.0
    when 'replay' then 0.5
    when 'like' then case when p_data ->> 'undo' = 'true' then -1.0 else 1.0 end
    when 'save' then case when p_data ->> 'undo' = 'true' then -1.5 else 1.5 end
    when 'share' then case when p_data ->> 'cancelled' = 'true' then 0.0 else 1.0 end
    when 'skip' then case when p_data ->> 'under1s' = 'true' then -1.0 else -0.5 end
    when 'play-exit' then case when p_data ->> 'swipeOutUnder5s' = 'true' then -0.5 else 0.0 end
    else 0.0
  end::double precision
$$;

-- The variety key (v0.1's orderKey): an engine game's template, "html5" for every third-party build.
create or replace function private.order_key(p_source text, p_template text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_source = 'engine' then p_template else 'html5' end
$$;

-- Scores every game (every row of games, and every game with counts in the window) from event_hourly.
create or replace function private.score_games(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window interval := make_interval(days => private.rank_setting('score_window_days')::integer);
  v_half double precision := private.rank_setting('score_half_life_hours');
  v_min double precision := private.rank_setting('prior_min_impressions');
  v_k_imp double precision := private.rank_setting('strength_impressions');
  v_k_play double precision := private.rank_setting('strength_plays');
  v_z double precision := private.rank_setting('confidence_z');
  v_trial double precision := private.rank_setting('trial_impressions');
  v_wi double precision;
  v_wp double precision;
  v_wh double precision;
  v_wr double precision;
  v_play double precision;
  v_hold double precision;
  v_replay double precision;
  v_rows integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.score_games'));

  -- The catalog's means, decayed like the games' own counts: the prior every game is smoothed toward.
  select coalesce(sum(d.w * h.impressions), 0), coalesce(sum(d.w * h.plays), 0), coalesce(sum(d.w * h.holds), 0), coalesce(sum(d.w * h.replays), 0)
    into v_wi, v_wp, v_wh, v_wr
  from public.event_hourly h
  cross join lateral (select power(0.5::double precision, greatest(extract(epoch from (p_now - h.hour))::double precision, 0) / 3600.0 / v_half) as w) d
  where h.hour > p_now - v_window;

  v_play := case when v_wi >= v_min then least(greatest(v_wp / v_wi, 0.01), 0.99) else private.rank_setting('prior_play_rate') end;
  v_hold := case when v_wp >= v_k_play then least(greatest(v_wh / v_wp, 0.01), 0.99) else private.rank_setting('prior_hold_rate') end;
  v_replay := case when v_wp >= v_k_play then least(greatest(v_wr / v_wp, 0.01), 0.99) else private.rank_setting('prior_replay_rate') end;

  insert into private.feed_prior as p (id, play_rate, hold_rate, replay_rate, quality, weighted_impressions, updated_at)
  values (
    true, v_play, v_hold, v_replay,
    private.quality_score(private.smoothed(0, 0, v_play, v_k_imp, v_z), private.smoothed(0, 0, v_hold, v_k_play, v_z), private.smoothed(0, 0, v_replay, v_k_play, v_z)),
    v_wi, p_now
  )
  on conflict (id) do update set
    play_rate = excluded.play_rate, hold_rate = excluded.hold_rate, replay_rate = excluded.replay_rate,
    quality = excluded.quality, weighted_impressions = excluded.weighted_impressions, updated_at = excluded.updated_at;

  with per_game as (
    select
      h.game,
      sum(h.impressions) as impressions,
      sum(h.plays) as plays,
      sum(h.holds) as holds,
      sum(h.replays) as replays,
      sum(h.explore_impressions) as trial_impressions,
      sum(d.w * h.impressions) as wi,
      sum(d.w * h.plays) as wp,
      sum(d.w * h.holds) as wh,
      sum(d.w * h.replays) as wr
    from public.event_hourly h
    cross join lateral (select power(0.5::double precision, greatest(extract(epoch from (p_now - h.hour))::double precision, 0) / 3600.0 / v_half) as w) d
    where h.hour > p_now - v_window
    group by h.game
  ),
  every_game as (
    select g.id as game from public.games g
    union
    select pg.game from per_game pg
  ),
  rated as (
    select
      e.game,
      coalesce(pg.impressions, 0) as impressions,
      coalesce(pg.plays, 0) as plays,
      coalesce(pg.holds, 0) as holds,
      coalesce(pg.replays, 0) as replays,
      coalesce(pg.trial_impressions, 0) as trial_impressions,
      coalesce(pg.wi, 0) as wi,
      coalesce(pg.wp, 0) as wp,
      coalesce(pg.wh, 0) as wh,
      coalesce(pg.wr, 0) as wr,
      private.smoothed(coalesce(pg.wp, 0), coalesce(pg.wi, 0), v_play, v_k_imp, v_z) as play_rate,
      private.smoothed(coalesce(pg.wh, 0), coalesce(pg.wp, 0), v_hold, v_k_play, v_z) as hold_rate,
      private.smoothed(coalesce(pg.wr, 0), coalesce(pg.wp, 0), v_replay, v_k_play, v_z) as replay_rate
    from every_game e
    left join per_game pg on pg.game = e.game
  )
  insert into public.game_scores as s (
    game, impressions, plays, holds, replays, trial_impressions,
    weighted_impressions, weighted_plays, weighted_holds, weighted_replays,
    play_rate, hold_rate, replay_rate, quality, in_trial, updated_at
  )
  select
    r.game, least(r.impressions, 2147483647)::integer, least(r.plays, 2147483647)::integer, least(r.holds, 2147483647)::integer,
    least(r.replays, 2147483647)::integer, least(r.trial_impressions, 2147483647)::integer,
    r.wi, r.wp, r.wh, r.wr,
    r.play_rate, r.hold_rate, r.replay_rate, private.quality_score(r.play_rate, r.hold_rate, r.replay_rate),
    r.impressions < v_trial, p_now
  from rated r
  on conflict (game) do update set
    impressions = excluded.impressions, plays = excluded.plays, holds = excluded.holds, replays = excluded.replays,
    trial_impressions = excluded.trial_impressions,
    weighted_impressions = excluded.weighted_impressions, weighted_plays = excluded.weighted_plays,
    weighted_holds = excluded.weighted_holds, weighted_replays = excluded.weighted_replays,
    play_rate = excluded.play_rate, hold_rate = excluded.hold_rate, replay_rate = excluded.replay_rate,
    quality = excluded.quality, in_trial = excluded.in_trial, updated_at = excluded.updated_at;
  get diagnostics v_rows = row_count;

  -- A game neither in the mirror nor with counts in the window has no score any more.
  delete from public.game_scores s where s.updated_at is distinct from p_now;

  return v_rows;
end;
$$;

comment on function private.score_games(timestamptz) is 'Rewrites public.game_scores (and private.feed_prior) from event_hourly: decayed counts, smoothed rates, quality. Returns the rows written.';

-- The taste profiles of the players with events received since "p_since" (every player with events
-- in the window when null), from their own raw events (events.user_id, the verified owner) of the
-- last 14 days, joined with the games mirror for each game's template, category and moods.
create or replace function private.score_players(p_since timestamptz default null, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window interval := make_interval(days => private.rank_setting('taste_window_days')::integer);
  v_half double precision := private.rank_setting('taste_half_life_days');
  v_prior double precision := private.rank_setting('taste_prior');
  v_rows integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.score_players'));

  with players as (
    select distinct e.user_id
    from public.events e
    where e.received_at > coalesce(p_since, p_now - v_window)
      and e.received_at <= p_now
  ),
  signals as (
    select
      e.user_id,
      private.order_key(g.source, g.template) as key,
      g.category,
      g.moods,
      power(0.5::double precision, greatest(extract(epoch from (p_now - least(e.at, e.received_at)))::double precision, 0) / 86400.0 / v_half)
        * private.taste_signal(e.name, e.data) as v
    from public.events e
    join players p on p.user_id = e.user_id
    join public.games g on g.id = e.game
    where e.received_at > p_now - v_window
      and e.received_at <= p_now
      and e.game is not null
  ),
  dims as (
    select s.user_id, 'templates' as dim, s.key as name, s.v from signals s where s.v <> 0
    union all
    select s.user_id, 'categories', s.category, s.v from signals s where s.v <> 0
    union all
    select s.user_id, 'moods', m.mood, s.v from signals s cross join lateral unnest(s.moods) as m(mood) where s.v <> 0
  ),
  weights as (
    select d.user_id, d.dim, d.name,
      (sum(greatest(d.v, 0)) - sum(greatest(-d.v, 0))) / (sum(abs(d.v)) + v_prior) as w
    from dims d
    group by d.user_id, d.dim, d.name
  ),
  profiles as (
    select
      p.user_id,
      coalesce(jsonb_object_agg(w.name, round(w.w::numeric, 3)) filter (where w.dim = 'templates'), '{}'::jsonb) as templates,
      coalesce(jsonb_object_agg(w.name, round(w.w::numeric, 3)) filter (where w.dim = 'categories'), '{}'::jsonb) as categories,
      coalesce(jsonb_object_agg(w.name, round(w.w::numeric, 3)) filter (where w.dim = 'moods'), '{}'::jsonb) as moods,
      (select count(*) from signals s where s.user_id = p.user_id and s.v <> 0)::integer as signals
    from players p
    left join weights w on w.user_id = p.user_id
    group by p.user_id
  )
  insert into public.player_taste as t (user_id, templates, categories, moods, signals, updated_at)
  select pr.user_id, pr.templates, pr.categories, pr.moods, pr.signals, p_now
  from profiles pr
  on conflict (user_id) do update set
    templates = excluded.templates, categories = excluded.categories, moods = excluded.moods,
    signals = excluded.signals, updated_at = excluded.updated_at;
  get diagnostics v_rows = row_count;

  return v_rows;
end;
$$;

comment on function private.score_players(timestamptz, timestamptz) is 'Rewrites the taste profiles (public.player_taste) of the players with events received since p_since. Returns the rows written.';

-- The job: aggregate, score the games, profile the players who did something since the last run.
create or replace function private.refresh_feed_scores()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_since timestamptz;
  v_games integer;
  v_players integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.refresh_feed_scores'));
  select s.watermark into v_since from private.job_state s where s.job = 'feed_scores';

  perform private.aggregate_events_hourly();
  v_games := private.score_games(v_now);
  -- Two minutes back, like the aggregation: an insert still committing at the last run is not missed.
  v_players := private.score_players(v_since - interval '2 minutes', v_now);

  insert into private.job_state as s (job, watermark, ran_at, rows)
  values ('feed_scores', v_now, pg_catalog.now(), v_games + v_players)
  on conflict (job) do update set watermark = excluded.watermark, ran_at = excluded.ran_at, rows = excluded.rows;

  return v_games + v_players;
end;
$$;

comment on function private.refresh_feed_scores() is 'The feed ranking job (pg_cron sap-feed-scores, every 5 minutes): aggregate, score the games, profile the players. Returns the rows written.';

-- ---------------------------------------------------------------------------------------------
-- 5. The feed.
-- ---------------------------------------------------------------------------------------------

-- The exploration slots of a session (0-based positions up to "p_upto"): the first is the 5th to 8th
-- card, then every 5th to 8th card after it, the gaps drawn from the session's seed.
create or replace function private.explore_positions(p_seed bigint, p_upto integer)
returns integer[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_min integer := private.rank_setting('explore_gap_min')::integer;
  v_span integer := private.rank_setting('explore_gap_max')::integer - private.rank_setting('explore_gap_min')::integer + 1;
  v_out integer[] := '{}';
  v_at integer := -1;
  v_k integer := 0;
begin
  loop
    v_k := v_k + 1;
    v_at := v_at + v_min + (((hashtextextended(p_seed::text || ':explore:' || v_k::text, 0) % v_span) + v_span) % v_span)::integer;
    exit when v_at > p_upto;
    v_out := v_out || v_at;
  end loop;
  return v_out;
end;
$$;

-- The next cards of the signed-in player's session. "after_cursor" is null for the first page, then
-- the "cursor" the previous page returned ("v1:" and the ids dealt so far); "seed" is the session's
-- (the client's feed seed); "personalized" false is Settings' "Personalized feed" off: nothing about
-- the player (taste, seen games, picks) shapes the order, only the global quality, the same rules of
-- safety, diversity and exploration, and the variety opening for everyone; "first_game" is a deep
-- link's game (first when it may be shown); "taste" the mood-and-session picks as feed-order.taste's
-- code (step 20; the new-player opening only). Returns
--   {v, cards: [{game, slot (linked|opening|explore|ranked), score, position}], cursor, done, opening, personalized}
-- Every published game at most once per session (until the cursor is dropped); "done" when none is left.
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
  v_prior double precision;
  v_profile public.player_taste%rowtype;
  v_has_profile boolean := false;
  v_seen_count integer := 0;
  v_opening boolean;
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
  v_opening := not v_personal or v_seen_count < private.rank_setting('new_player_seen');

  select p.quality into v_prior from private.feed_prior p where p.id;
  v_prior := coalesce(v_prior, private.quality_score(
    private.smoothed(0, 0, private.rank_setting('prior_play_rate'), private.rank_setting('strength_impressions'), private.rank_setting('confidence_z')),
    private.smoothed(0, 0, private.rank_setting('prior_hold_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z')),
    private.smoothed(0, 0, private.rank_setting('prior_replay_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z'))));

  if v_start >= private.rank_setting('cursor_max') then
    return jsonb_build_object('v', 1, 'cards', v_cards, 'cursor', 'v1:' || array_to_string(v_all, ','), 'done', true, 'opening', v_opening, 'personalized', v_personal);
  end if;

  -- The candidates: published, not dealt yet, not reported by this player (unless the review dismissed
  -- the report), each with its rank = quality x taste match x freshness (the last two personalized only).
  create temp table if not exists feed_cands (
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
    tiebreak bigint not null,
    taken boolean not null default false
  ) on commit drop;
  -- Truncate, not a bare delete: API requests run under pg_safeupdate, which refuses DELETE without WHERE.
  truncate pg_temp.feed_cands;

  insert into pg_temp.feed_cands (game, key, category, creator, moods, len, handle, rank, seen, impressions, trial, tiebreak)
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
    exit when not exists (select 1 from pg_temp.feed_cands c where not c.taken);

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
    v_group_seen := v_personal and not exists (select 1 from pg_temp.feed_cands c where not c.taken and not c.seen);
    -- v0.1's spread: the keys that, placed here, still leave an order without two neighbours alike.
    select count(*)::integer - 1 into v_rest from pg_temp.feed_cands c where not c.taken and c.seen = v_group_seen;
    with counts as (
      select c.key, count(*)::integer as n from pg_temp.feed_cands c where not c.taken and c.seen = v_group_seen group by c.key
    )
    select coalesce(array_agg(k.key), '{}') into v_allowed
    from counts k
    where not exists (
      select 1 from counts k2
      where (k2.key = k.key and k2.n - 1 > v_rest / 2) or (k2.key <> k.key and k2.n > (v_rest + 1) / 2)
    );

    v_pick := null;
    v_slot := null;

    -- 1. A deep link's game goes first.
    if v_pos = 0 and feed_next.first_game is not null then
      select c.game into v_pick from pg_temp.feed_cands c where c.game = feed_next.first_game and not c.taken;
      if v_pick is not null then v_slot := 'linked'; end if;
    end if;

    -- 2. The opening (v0.1's rule): the keys round-robin, in the order the ranking meets them (with
    --    picks that steer, the key with the best fitting card first); within a key unseen first, then
    --    no handle mode, then the picks, then the fewest moods already shown, then the rank.
    if v_pick is null and v_opening and v_pos < v_opening_size then
      if v_keys is null then
        select coalesce(array_agg(k.key order by k.cost, k.best desc, k.tie), '{}') into v_keys
        from (
          select c.key,
            min(case when v_steer then
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + 100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
              + (case when v_short and c.len <> 'short' then 10 else 0 end)
            else 0 end) as cost,
            max(c.rank) as best,
            min(c.tiebreak) as tie
          from pg_temp.feed_cands c
          where not c.taken
          group by c.key
        ) k;
      end if;
      for v_try in 1 .. 2 loop
        foreach v_key in array v_keys loop
          continue when v_key = any (v_round) or v_key is not distinct from v_prev;
          for v_level in 0 .. 1 loop
            select c.game into v_pick
            from pg_temp.feed_cands c
            where not c.taken and c.key = v_key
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
        v_round := v_round || (select c.key from pg_temp.feed_cands c where c.game = v_pick);
        v_shown := v_shown || coalesce((select c.moods from pg_temp.feed_cands c where c.game = v_pick), '{}');
      end if;
    end if;

    -- 3. The exploration slot: a new or low-data game (fewest impressions first), every 5th to 8th card.
    if v_pick is null and v_pos = any (v_explore) then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_cands c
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
    --    without the cap; then the most frequent other key (the fewest repeats); then anything left.
    if v_pick is null then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_cands c
        where not c.taken and c.seen = v_group_seen
          and (v_level >= 3 or c.key is distinct from v_prev)
          and (v_level >= 2 or c.key = any (v_allowed))
          and (v_level >= 1 or not (c.creator = any (v_capped)))
        order by
          case when v_level = 2 then (select count(*) from pg_temp.feed_cands c2 where not c2.taken and c2.seen = v_group_seen and c2.key = c.key) else 0 end desc,
          c.rank desc, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      v_slot := 'ranked';
    end if;

    exit when v_pick is null;
    update pg_temp.feed_cands c set taken = true where c.game = v_pick returning c.rank into v_score;
    v_all := v_all || v_pick;
    v_cards := v_cards || jsonb_build_array(jsonb_build_object('game', v_pick, 'slot', v_slot, 'score', round(v_score::numeric, 4), 'position', v_pos));
  end loop;

  return jsonb_build_object(
    'v', 1,
    'cards', v_cards,
    'cursor', 'v1:' || array_to_string(v_all, ','),
    'done', not exists (select 1 from pg_temp.feed_cands c where not c.taken),
    'opening', v_opening,
    'personalized', v_personal
  );
end;
$$;

comment on function public.feed_next(text, integer, boolean, bigint, text, integer) is 'The feed API (step 25): the next cards of the signed-in player''s session, ranked. Callable by signed-in users (anonymous included).';

-- ---------------------------------------------------------------------------------------------
-- 6. Grants and the schedule.
-- ---------------------------------------------------------------------------------------------
revoke all on function private.rank_setting(text) from public, anon, authenticated;
revoke all on function private.smoothed(double precision, double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.quality_score(double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.taste_signal(text, jsonb) from public, anon, authenticated;
revoke all on function private.order_key(text, text) from public, anon, authenticated;
revoke all on function private.score_games(timestamptz) from public, anon, authenticated;
revoke all on function private.score_players(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.refresh_feed_scores() from public, anon, authenticated;
revoke all on function private.explore_positions(bigint, integer) from public, anon, authenticated;
revoke all on function private.aggregate_events_hourly(timestamptz) from public, anon, authenticated;

-- The one new thing a client may do: ask for the next cards (a session is required: not anon).
revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;
grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;

-- Every 5 minutes (UTC). cron.schedule with a job name replaces that job, so this is idempotent.
select cron.schedule('sap-feed-scores', '*/5 * * * *', 'select private.refresh_feed_scores()');
