-- Step 26 (clkbait): rank on hold and return, not plays. See docs/supabase.md ("The quality score").
--
-- Idempotent (see the first migration). Needs the migrations of steps 23, 25, 33 and 24.
--
-- The risk (the board): a preview that oversells gets the Play tap and loses the player in five
-- seconds; a feed that ranks on plays would push exactly those games. Step 25's quality was
-- play rate x hold rate x (1 + replay rate), so a game that many people tap and few keep playing could
-- outrank a game fewer people tap and most keep playing. This file changes the quality score only:
--   1. event_hourly counts two more things: "played_returns" (a "return" event of a game the player
--      had played in an earlier session: a chance to come back) and "return_plays" (the first
--      play-start of that game in such a session: the player came back to it). Return rate =
--      return_plays over played_returns.
--   2. game_scores keeps quick exits (play-exit under 5 s), the returns, their decayed counts and two
--      more smoothed rates (return_rate, quick_exit_rate), the clickbait penalty applied, and which
--      formula wrote the row (formula = 'hold-return-v1').
--   3. private.quality_score(play, hold, replay, return, quick_exit) (THE formula, replacing the
--      three-argument one) = a weighted mean built mainly on the hold rate and the return rate, the
--      replay and play rates as minor terms, times (1 - private.clickbait_penalty(...)): the penalty
--      grows with the play rate's lead over the hold rate beyond an allowance, and with the quick-exit
--      rate beyond a threshold. Every rate is step 25's Bayesian-smoothed, time-decayed rate.
--   4. Every number now lives in ONE table, private.rank_config (name, value, note): a weight or a
--      threshold is tuned with an UPDATE in the SQL editor, read by the next job run, no migration.
--      private.rank_setting(name) reads it (stable, no longer immutable: a cached plan must never keep
--      an old value; the two immutable functions that call it are made stable too). Step 25's and
--      step 33's names are kept.
--   5. public.ranking_status(): the scoring job's last runs and which formula wrote the scores, for
--      the live check (signed-in users; no game's numbers, nothing about a player).
-- feed_next is unchanged: it reads game_scores.quality as before.
--
-- Every write below is qualified with WHERE: API requests run under pg_safeupdate (step 25's lesson).

-- ---------------------------------------------------------------------------------------------
-- 1. The numbers: one table, tuned without a migration.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.rank_config (
  name text primary key check (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  value double precision not null check (value <> 'NaN'::double precision and value > '-Infinity'::double precision and value < 'Infinity'::double precision),
  -- What the number does, in plain words.
  note text not null
);

comment on table private.rank_config is 'Every number of the feed ranking (steps 25, 33 and 26), read through private.rank_setting(name). Tune with UPDATE in the SQL editor: the next scoring run (5 minutes) and every feed_next call use the new value. Server only.';

alter table private.rank_config enable row level security;
revoke all on table private.rank_config from public, anon, authenticated;

-- The defaults. Re-applying this file keeps a value the owner tuned (do nothing on conflict).
insert into private.rank_config (name, value, note) values
  -- Game scores (private.score_games): the window, the decay, the catalog prior and the smoothing.
  ('score_window_days', 90, 'event_hourly rows older than this many days are not read'),
  ('score_half_life_hours', 336, 'time decay: an hour''s counts weigh half after this many hours (14 days: old hits fade)'),
  ('prior_min_impressions', 100, 'below this many decayed impressions in the catalog, the prior play rate is the default below'),
  ('prior_play_rate', 0.35, 'default catalog play rate (plays over impressions)'),
  ('prior_hold_rate', 0.40, 'default catalog hold rate (holds past 20 s over plays)'),
  ('prior_replay_rate', 0.10, 'default catalog replay rate (replays over plays)'),
  ('prior_return_rate', 0.30, 'default catalog return rate (comebacks over returns of a played game; step 26)'),
  ('prior_quick_exit_rate', 0.20, 'default catalog quick-exit rate (exits under 5 s over plays; step 26)'),
  ('strength_impressions', 100, 'the prior weighs as much as this many impressions (play rate)'),
  ('strength_plays', 30, 'the prior weighs as much as this many plays (hold, replay and quick-exit rates)'),
  ('strength_returns', 20, 'the prior weighs as much as this many returns of a played game (return rate; step 26)'),
  ('confidence_z', 1, 'every rate is its posterior mean minus this many posterior standard deviations'),
  ('trial_impressions', 300, 'a game under this many impressions is in its trial (the exploration pool)'),
  -- The quality score (private.quality_score, step 26): a weighted mean of the smoothed rates ...
  ('weight_hold', 0.55, 'quality weight of the hold rate (held past 20 s over plays): the key signal'),
  ('weight_return', 0.25, 'quality weight of the return rate (players who came back to it in a later session)'),
  ('weight_replay', 0.10, 'quality weight of the replay rate (a minor term)'),
  ('weight_play', 0.10, 'quality weight of the play rate (a minor term: the preview still has to earn the tap)'),
  -- ... times (1 - the clickbait penalty, private.clickbait_penalty).
  ('clickbait_gap', 0.20, 'the play rate may exceed the hold rate by this much before the penalty starts'),
  ('clickbait_gap_slope', 1, 'penalty per point of play rate beyond that allowance'),
  ('quick_exit_threshold', 0.35, 'quick-exit rate (under 5 s, over plays) above which the penalty starts'),
  ('quick_exit_slope', 1, 'penalty per point of quick-exit rate beyond that threshold'),
  ('clickbait_max_penalty', 0.80, 'the penalty never takes more than this share of the quality'),
  -- Player taste (private.score_players).
  ('taste_window_days', 14, 'raw events are kept 14 days'),
  ('taste_half_life_days', 7, 'a taste signal weighs half after this many days'),
  ('taste_prior', 3, 'weight = (yes - no) / (yes + no + this), in (-1, 1)'),
  ('taste_strength', 0.5, 'taste match = 1 + this x mean(template, category, moods weights), clamped'),
  ('taste_min', 0.5, 'lowest taste match'),
  ('taste_max', 1.5, 'highest taste match'),
  -- The feed (public.feed_next).
  ('fresh_half_life_hours', 48, 'a game seen an hour ago is near the floor, two days ago at half'),
  ('fresh_floor', 0.05, 'lowest freshness of a game seen before'),
  ('opening_size', 5, 'new players: five deliberately different templates first'),
  ('new_player_seen', 5, 'a player who saw fewer published games than this is new'),
  ('explore_gap_min', 5, 'every 5th to 8th card is an exploration slot (smallest gap)'),
  ('explore_gap_max', 8, 'largest gap between exploration slots'),
  ('creator_cap', 3, 'at most this many cards of one creator ...'),
  ('creator_window', 10, '... in any run of this many'),
  ('page_max', 30, 'largest page feed_next deals'),
  ('cursor_max', 1000, 'a session deals at most this many cards'),
  -- First impressions (step 33).
  ('first_cards_proven', 10, 'a new player''s first cards (and the not personalized feed''s): proven games only, no exploration slot'),
  ('proven_min_impressions', 300, 'proven: at least this many impressions (its trial is over) ...'),
  ('proven_quality_ratio', 1, '... and a quality at least this times the prior''s (an untested game''s)')
on conflict (name) do nothing;

-- Every number of the feed ranking, by name: a row of private.rank_config. Stable (it reads a table):
-- a plan cached in a pooled connection re-reads it, so an UPDATE takes effect at once.
create or replace function private.rank_setting(p_name text)
returns double precision
language plpgsql
stable
set search_path = ''
as $$
declare
  v double precision;
begin
  select c.value into v from private.rank_config c where c.name = p_name;
  if v is null then
    raise exception 'private.rank_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.rank_setting(text) is 'Every number of the feed ranking (steps 25, 33 and 26): the row of private.rank_config. Tune the table, not this function.';

-- Step 25's and step 33's functions that read a number were immutable; reading a table they must not be.
alter function private.is_proven(integer, double precision, double precision) stable;
alter function private.explore_positions(bigint, integer) stable;

-- ---------------------------------------------------------------------------------------------
-- 2. The counts: returns of a played game and comebacks (event_hourly), and what the scores keep.
-- ---------------------------------------------------------------------------------------------
alter table public.event_hourly add column if not exists played_returns integer not null default 0;
alter table public.event_hourly add column if not exists return_plays integer not null default 0;
comment on column public.event_hourly.played_returns is 'return with data.played = true (step 26): a game the player had played in an earlier session is on screen again, a chance to come back';
comment on column public.event_hourly.return_plays is 'the first play-start of a game in a session where it came back after being played in an earlier one (step 26): the player came back to it';

alter table public.game_scores add column if not exists quick_exits integer not null default 0;
alter table public.game_scores add column if not exists played_returns integer not null default 0;
alter table public.game_scores add column if not exists return_plays integer not null default 0;
alter table public.game_scores add column if not exists weighted_quick_exits double precision not null default 0;
alter table public.game_scores add column if not exists weighted_played_returns double precision not null default 0;
alter table public.game_scores add column if not exists weighted_return_plays double precision not null default 0;
alter table public.game_scores add column if not exists return_rate double precision not null default 0;
alter table public.game_scores add column if not exists quick_exit_rate double precision not null default 0;
alter table public.game_scores add column if not exists clickbait_penalty double precision not null default 0;
-- Which formula wrote the row: 'plays-v1' (step 25; the default for the rows already there) or 'hold-return-v1'.
alter table public.game_scores add column if not exists formula text not null default 'plays-v1';
comment on column public.game_scores.return_rate is 'Smoothed return_plays over played_returns (step 26)';
comment on column public.game_scores.quick_exit_rate is 'Smoothed quick_exits (play-exit under 5 s) over plays (step 26)';
comment on column public.game_scores.clickbait_penalty is 'The share of the quality the clickbait penalty took (0 to clickbait_max_penalty; step 26)';
comment on column public.game_scores.formula is 'The quality formula that wrote the row: plays-v1 (step 25) or hold-return-v1 (step 26)';

alter table private.feed_prior add column if not exists return_rate double precision not null default 0;
alter table private.feed_prior add column if not exists quick_exit_rate double precision not null default 0;

-- The aggregation of step 25, plus the returns of a played game and the comebacks. A comeback is
-- counted on the play-start: the first one of the game in its session (by the device clock, then
-- the id), when the same user's same session has a "return" with played for it (the client sends the
-- return right after the card's impression, so it is stored first). Both lookups go through the
-- events of that user (events_user_id_idx); raw events are kept 14 days, sessions last minutes.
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
      e.data,
      case when e.name = 'play-start' then
        exists (
          select 1 from public.events r
          where r.user_id = e.user_id and r.session = e.session and r.game = e.game
            and r.name = 'return' and r.data ->> 'played' = 'true'
        )
        and not exists (
          select 1 from public.events p
          where p.user_id = e.user_id and p.session = e.session and p.game = e.game
            and p.name = 'play-start' and (p.at, p.id) < (e.at, e.id)
        )
      else false end as comeback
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
      count(*) filter (where f.name = 'return' and f.data ->> 'played' = 'true') as played_returns,
      count(*) filter (where f.comeback) as return_plays,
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
    returns, played_returns, return_plays, likes, unlikes, saves, unsaves, shares, challenges_sent, challenges_opened,
    challenge_beats, challenge_ties, challenge_misses, reports, events, updated_at
  )
  select
    c.game, c.hour, c.impressions, c.explore_impressions, c.skips, c.quick_skips, c.plays, c.holds, c.quick_exits, c.replays, c.play_seconds,
    c.returns, c.played_returns, c.return_plays, c.likes, c.unlikes, c.saves, c.unsaves, c.shares, c.challenges_sent, c.challenges_opened,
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
    played_returns = h.played_returns + excluded.played_returns,
    return_plays = h.return_plays + excluded.return_plays,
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

comment on function private.aggregate_events_hourly(timestamptz) is 'Adds the events received since the last run to event_hourly (pg_cron: hourly, and every 5 minutes before the scores); step 26 adds the returns of a played game and the comebacks. Returns the rows written.';

-- ---------------------------------------------------------------------------------------------
-- 3. THE quality formula (step 26).
-- ---------------------------------------------------------------------------------------------

-- The clickbait penalty: a share of the quality (0 to clickbait_max_penalty) that grows with the play
-- rate's lead over the hold rate beyond the allowance (players tap far more than they stay) and with
-- the quick-exit rate beyond its threshold (players leave within 5 s). Nothing below both.
create or replace function private.clickbait_penalty(p_play_rate double precision, p_hold_rate double precision, p_quick_exit_rate double precision)
returns double precision
language sql
stable
set search_path = ''
as $$
  select least(
    greatest(least(private.rank_setting('clickbait_max_penalty'), 1), 0),
    private.rank_setting('clickbait_gap_slope') * greatest(coalesce(p_play_rate, 0) - coalesce(p_hold_rate, 0) - private.rank_setting('clickbait_gap'), 0)
      + private.rank_setting('quick_exit_slope') * greatest(coalesce(p_quick_exit_rate, 0) - private.rank_setting('quick_exit_threshold'), 0)
  )
$$;

-- quality = (weight_hold x hold + weight_return x return + weight_replay x replay + weight_play x play)
--           x (1 - clickbait penalty), every rate step 25's smoothed, time-decayed one. Never negative.
create or replace function private.quality_score(p_play_rate double precision, p_hold_rate double precision, p_replay_rate double precision, p_return_rate double precision, p_quick_exit_rate double precision)
returns double precision
language sql
stable
set search_path = ''
as $$
  select greatest(0::double precision,
    (private.rank_setting('weight_hold') * coalesce(p_hold_rate, 0)
      + private.rank_setting('weight_return') * coalesce(p_return_rate, 0)
      + private.rank_setting('weight_replay') * coalesce(p_replay_rate, 0)
      + private.rank_setting('weight_play') * coalesce(p_play_rate, 0))
    * (1 - private.clickbait_penalty(p_play_rate, p_hold_rate, p_quick_exit_rate)))
$$;

comment on function private.quality_score(double precision, double precision, double precision, double precision, double precision) is 'THE quality formula (step 26): built mainly on the hold rate and the return rate, the replay and play rates minor, times (1 - the clickbait penalty). Weights in private.rank_config.';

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
      private.smoothed(0, 0, private.rank_setting('prior_replay_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, private.rank_setting('prior_return_rate'), private.rank_setting('strength_returns'), private.rank_setting('confidence_z')),
      private.smoothed(0, 0, private.rank_setting('prior_quick_exit_rate'), private.rank_setting('strength_plays'), private.rank_setting('confidence_z'))))
$$;

-- Scores every game (every row of games, and every game with counts in the window) from event_hourly:
-- step 25's pass (decayed counts, Beta-smoothed rates minus one standard deviation, the trial), with
-- the return and quick-exit rates and the step 26 quality. Only player events count: nothing of the
-- games row (the creator's definition, preview, length or tags) enters the score.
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
  v_k_ret double precision := private.rank_setting('strength_returns');
  v_z double precision := private.rank_setting('confidence_z');
  v_trial double precision := private.rank_setting('trial_impressions');
  v_wi double precision;
  v_wp double precision;
  v_wh double precision;
  v_wr double precision;
  v_wq double precision;
  v_wret double precision;
  v_wback double precision;
  v_play double precision;
  v_hold double precision;
  v_replay double precision;
  v_return double precision;
  v_quick double precision;
  v_rows integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.score_games'));

  -- The catalog's means, decayed like the games' own counts: the prior every game is smoothed toward.
  select coalesce(sum(d.w * h.impressions), 0), coalesce(sum(d.w * h.plays), 0), coalesce(sum(d.w * h.holds), 0), coalesce(sum(d.w * h.replays), 0),
    coalesce(sum(d.w * h.quick_exits), 0), coalesce(sum(d.w * h.played_returns), 0), coalesce(sum(d.w * h.return_plays), 0)
    into v_wi, v_wp, v_wh, v_wr, v_wq, v_wret, v_wback
  from public.event_hourly h
  cross join lateral (select power(0.5::double precision, greatest(extract(epoch from (p_now - h.hour))::double precision, 0) / 3600.0 / v_half) as w) d
  where h.hour > p_now - v_window;

  v_play := case when v_wi >= v_min then least(greatest(v_wp / v_wi, 0.01), 0.99) else private.rank_setting('prior_play_rate') end;
  v_hold := case when v_wp >= v_k_play then least(greatest(v_wh / v_wp, 0.01), 0.99) else private.rank_setting('prior_hold_rate') end;
  v_replay := case when v_wp >= v_k_play then least(greatest(v_wr / v_wp, 0.01), 0.99) else private.rank_setting('prior_replay_rate') end;
  v_quick := case when v_wp >= v_k_play then least(greatest(v_wq / v_wp, 0.01), 0.99) else private.rank_setting('prior_quick_exit_rate') end;
  v_return := case when v_wret >= v_k_ret then least(greatest(v_wback / v_wret, 0.01), 0.99) else private.rank_setting('prior_return_rate') end;

  insert into private.feed_prior as p (id, play_rate, hold_rate, replay_rate, return_rate, quick_exit_rate, quality, weighted_impressions, updated_at)
  values (
    true, v_play, v_hold, v_replay, v_return, v_quick,
    private.quality_score(
      private.smoothed(0, 0, v_play, v_k_imp, v_z), private.smoothed(0, 0, v_hold, v_k_play, v_z), private.smoothed(0, 0, v_replay, v_k_play, v_z),
      private.smoothed(0, 0, v_return, v_k_ret, v_z), private.smoothed(0, 0, v_quick, v_k_play, v_z)),
    v_wi, p_now
  )
  on conflict (id) do update set
    play_rate = excluded.play_rate, hold_rate = excluded.hold_rate, replay_rate = excluded.replay_rate,
    return_rate = excluded.return_rate, quick_exit_rate = excluded.quick_exit_rate,
    quality = excluded.quality, weighted_impressions = excluded.weighted_impressions, updated_at = excluded.updated_at;

  with per_game as (
    select
      h.game,
      sum(h.impressions) as impressions,
      sum(h.plays) as plays,
      sum(h.holds) as holds,
      sum(h.replays) as replays,
      sum(h.quick_exits) as quick_exits,
      sum(h.played_returns) as played_returns,
      sum(h.return_plays) as return_plays,
      sum(h.explore_impressions) as trial_impressions,
      sum(d.w * h.impressions) as wi,
      sum(d.w * h.plays) as wp,
      sum(d.w * h.holds) as wh,
      sum(d.w * h.replays) as wr,
      sum(d.w * h.quick_exits) as wq,
      sum(d.w * h.played_returns) as wret,
      sum(d.w * h.return_plays) as wback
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
      coalesce(pg.quick_exits, 0) as quick_exits,
      coalesce(pg.played_returns, 0) as played_returns,
      coalesce(pg.return_plays, 0) as return_plays,
      coalesce(pg.trial_impressions, 0) as trial_impressions,
      coalesce(pg.wi, 0) as wi,
      coalesce(pg.wp, 0) as wp,
      coalesce(pg.wh, 0) as wh,
      coalesce(pg.wr, 0) as wr,
      coalesce(pg.wq, 0) as wq,
      coalesce(pg.wret, 0) as wret,
      coalesce(pg.wback, 0) as wback,
      private.smoothed(coalesce(pg.wp, 0), coalesce(pg.wi, 0), v_play, v_k_imp, v_z) as play_rate,
      private.smoothed(coalesce(pg.wh, 0), coalesce(pg.wp, 0), v_hold, v_k_play, v_z) as hold_rate,
      private.smoothed(coalesce(pg.wr, 0), coalesce(pg.wp, 0), v_replay, v_k_play, v_z) as replay_rate,
      private.smoothed(coalesce(pg.wback, 0), coalesce(pg.wret, 0), v_return, v_k_ret, v_z) as return_rate,
      private.smoothed(coalesce(pg.wq, 0), coalesce(pg.wp, 0), v_quick, v_k_play, v_z) as quick_exit_rate
    from every_game e
    left join per_game pg on pg.game = e.game
  )
  insert into public.game_scores as s (
    game, impressions, plays, holds, replays, quick_exits, played_returns, return_plays, trial_impressions,
    weighted_impressions, weighted_plays, weighted_holds, weighted_replays, weighted_quick_exits, weighted_played_returns, weighted_return_plays,
    play_rate, hold_rate, replay_rate, return_rate, quick_exit_rate, clickbait_penalty, quality, formula, in_trial, updated_at
  )
  select
    r.game, least(r.impressions, 2147483647)::integer, least(r.plays, 2147483647)::integer, least(r.holds, 2147483647)::integer,
    least(r.replays, 2147483647)::integer, least(r.quick_exits, 2147483647)::integer, least(r.played_returns, 2147483647)::integer,
    least(r.return_plays, 2147483647)::integer, least(r.trial_impressions, 2147483647)::integer,
    r.wi, r.wp, r.wh, r.wr, r.wq, r.wret, r.wback,
    r.play_rate, r.hold_rate, r.replay_rate, r.return_rate, r.quick_exit_rate,
    private.clickbait_penalty(r.play_rate, r.hold_rate, r.quick_exit_rate),
    private.quality_score(r.play_rate, r.hold_rate, r.replay_rate, r.return_rate, r.quick_exit_rate),
    'hold-return-v1',
    r.impressions < v_trial, p_now
  from rated r
  on conflict (game) do update set
    impressions = excluded.impressions, plays = excluded.plays, holds = excluded.holds, replays = excluded.replays,
    quick_exits = excluded.quick_exits, played_returns = excluded.played_returns, return_plays = excluded.return_plays,
    trial_impressions = excluded.trial_impressions,
    weighted_impressions = excluded.weighted_impressions, weighted_plays = excluded.weighted_plays,
    weighted_holds = excluded.weighted_holds, weighted_replays = excluded.weighted_replays,
    weighted_quick_exits = excluded.weighted_quick_exits, weighted_played_returns = excluded.weighted_played_returns,
    weighted_return_plays = excluded.weighted_return_plays,
    play_rate = excluded.play_rate, hold_rate = excluded.hold_rate, replay_rate = excluded.replay_rate,
    return_rate = excluded.return_rate, quick_exit_rate = excluded.quick_exit_rate, clickbait_penalty = excluded.clickbait_penalty,
    quality = excluded.quality, formula = excluded.formula, in_trial = excluded.in_trial, updated_at = excluded.updated_at;
  get diagnostics v_rows = row_count;

  -- A game neither in the mirror nor with counts in the window has no score any more.
  delete from public.game_scores s where s.updated_at is distinct from p_now;

  return v_rows;
end;
$$;

comment on function private.score_games(timestamptz) is 'Rewrites public.game_scores (and private.feed_prior) from event_hourly: decayed counts, smoothed rates, the step 26 quality (hold and return, clickbait penalty). Returns the rows written.';

-- Step 25's three-argument formula (plays x holds x a replay bonus) is gone: since the two functions
-- above were replaced nothing calls it.
drop function if exists private.quality_score(double precision, double precision, double precision);

-- ---------------------------------------------------------------------------------------------
-- 4. The live check's window on the job (signed-in users): no game's numbers, nothing about a player.
-- ---------------------------------------------------------------------------------------------
-- {v, now, runs: [{status, start, end}] (the last 3 finished runs of sap-feed-scores, newest first),
--  scored (rows of game_scores), scored_at (their newest updated_at), formulas: {formula: rows}}
create or replace function public.ranking_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_runs jsonb;
  v_formulas jsonb;
begin
  if auth.uid() is null then
    raise exception 'ranking_status needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('status', r.status, 'start', r.start_time, 'end', r.end_time) order by r.start_time desc), '[]'::jsonb)
    into v_runs
  from (
    select d.status, d.start_time, d.end_time
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname = 'sap-feed-scores' and d.status in ('succeeded', 'failed')
    order by d.start_time desc
    limit 3
  ) r;
  select coalesce(jsonb_object_agg(f.formula, f.n), '{}'::jsonb) into v_formulas
  from (select s.formula, count(*) as n from public.game_scores s group by s.formula) f;
  return jsonb_build_object(
    'v', 1,
    'now', pg_catalog.now(),
    'runs', v_runs,
    'scored', (select count(*) from public.game_scores),
    'scored_at', (select max(s.updated_at) from public.game_scores s),
    'formulas', v_formulas
  );
end;
$$;

comment on function public.ranking_status() is 'The feed scoring job''s last finished runs and which formula wrote the scores (step 26), for npm run check:supabase. Signed-in users only; no per-game numbers.';

-- ---------------------------------------------------------------------------------------------
-- 5. Grants: the new private functions are the server's; ranking_status for signed-in users.
-- ---------------------------------------------------------------------------------------------
revoke all on function private.rank_setting(text) from public, anon, authenticated;
revoke all on function private.clickbait_penalty(double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.quality_score(double precision, double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.prior_quality() from public, anon, authenticated;
revoke all on function private.aggregate_events_hourly(timestamptz) from public, anon, authenticated;
revoke all on function private.score_games(timestamptz) from public, anon, authenticated;

revoke all on function public.ranking_status() from public, anon;
grant execute on function public.ranking_status() to authenticated;
