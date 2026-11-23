# Metrics: time to first play, games per session, D1/D7 retention

Step 27 (`65346l7`). Time to first play measures the friction the product sets out to cut; D1 and D7 retention show whether the habit forms. The board's success criterion: most new players play several games in their first session and come back daily, because the feed always serves something fun within seconds. Launch is gated on these beta numbers (and on ad approval), and the swipe-versus-grid test compares them per arm.

## Where the numbers are

- **Every player, on the server**: the `metrics` schema of the Supabase project (today the DEV project `snlqgkthdmxovzfccoko`; the prod project gets the same migration). The owner reads it in the dashboard's SQL editor (`https://supabase.com/dashboard/project/snlqgkthdmxovzfccoko/sql/new`), with the queries below. No client can read any of it: the schema is not exposed by the Data API and no client role has a grant (`npm run check:supabase` proves it with the publishable key).
- **One phone**: `/?results=1` (step 18, `docs/swipe-vs-grid-test.md`) still shows that phone's own sessions from its event queue, for a tester in the room. It points here for the rest.
- **No admin page in the app.** There is no admin role yet: accounts exist (step 24), but nothing marks one as the owner's, and an in-app page would need an allowlist of account ids, a `security definer` read that checks it (signed in, not anonymous), and a screen through the design lint. The SQL editor is already behind the owner's Supabase login, as the moderation review is (step 33). Revisit when an admin role exists.

## How they are made

1. The app's events (`docs/events.md`) reach `public.events`, where raw rows are kept 14 days.
2. Every hour at 12 minutes past (pg_cron `sap-player-days`, after the hourly aggregation at :05), `private.rollup_player_days()` finds the sessions with events received since its last run and recomputes those players' days into **`metrics.player_days`**: one small row per player and UTC day, kept for good. It merges by keeping the larger count and the quicker first play, so a re-run changes nothing.
3. Retention (`private.delete_old_events`, daily at 03:17) never deletes a raw event the rollup has not seen, so nothing reaches the views late or not at all.
4. Five views read the table: `metrics.time_to_first_play`, `metrics.games_per_session`, `metrics.engagement`, `metrics.retention`, `metrics.summary`.

A `player_days` row: `user_id` (the Supabase user of the events: a random id, the same after a Google link), `day`, `first_seen_day`, `arm` (`swipe`, `grid` or null), `sessions`, `games_played`, `plays`, `first_play_seconds_min`, `holds`, `quick_exits`, `updated_at`. Nothing personal: no name, no guest id, no game, no time of day. Delete my data removes the player's rows.

## What each number means

All days are **UTC** days. A **session** is one app open (an `app-open` event: one page load of the welcome, feed, grid, Saved or profile; the dev and tool routes log none), counted on the day it started even when it runs past midnight. A **player** is a Supabase user: Clear everything, a private tab or a new phone makes a new one.

| Number | Where | Meaning |
| --- | --- | --- |
| Time to first play | `time_to_first_play` | Per session: seconds from the home showing (the session's Play as guest when the welcome was up, else the app open) to its first Play. Per player and day, the quickest session; the view gives the median and the 75th percentile over the player-days with a play (`players_with_play` of `players`), and the median of first-day players alone. |
| Games per session | `games_per_session` | Distinct games played in each session, summed, over sessions. Every app open counts, so a visit that left on the welcome counts as 0 (the device's results page counts only sessions that reached the feed or the grid: its number is higher). `new_players_games_per_session` is the same for players on their first day: the board's "several games in their first session". |
| Held past 20 s | `engagement.held_share` | `hold-20s` over `play-start`: runs that reached 20 s of play, pauses excluded. |
| Quick exits under 5 s | `engagement.quick_exit_share` | `play-exit` with `swipeOutUnder5s` over `play-start`: runs left before the end within 5 s, not replayed. |
| D1, D7 | `retention` | Of the players first seen on a day (the cohort), the share with a session exactly 1 day (D1) or 7 days (D7) later. `null` until that day is over and rolled up. A player's arm is the one of its first day. |
| The week | `summary` | One row: the last 7 complete UTC days. D1 is pooled over the cohorts whose day 1 fell in those days, D7 over those whose day 7 did; `rolled_until` says how fresh the table is. |

Every view has a row per day (or cohort day) and arm (`swipe`, `grid`, `unknown`) plus one with arm `all`.

## Copy-paste queries

```sql
-- The headline numbers of the last 7 complete days.
select * from metrics.summary;

-- Day by day, the last two weeks (all players, then each arm).
select * from metrics.time_to_first_play where day >= current_date - 14 order by day desc, arm;
select * from metrics.games_per_session where day >= current_date - 14 order by day desc, arm;
select * from metrics.engagement where day >= current_date - 14 order by day desc, arm;

-- Retention by first-seen day.
select * from metrics.retention where cohort_day >= current_date - 30 order by cohort_day desc, arm;

-- Retention by first-seen WEEK: pools small daily cohorts.
select date_trunc('week', cohort_day)::date as week, arm, sum(cohort_size) as players,
  round(sum(d1_players)::numeric / nullif(sum(cohort_size) filter (where d1 is not null), 0), 3) as d1,
  round(sum(d7_players)::numeric / nullif(sum(cohort_size) filter (where d7 is not null), 0), 3) as d7,
  sum(cohort_size) filter (where d7 is not null) as d7_cohort
from metrics.retention where arm <> 'all' group by 1, 2 order by 1 desc, 2;

-- Is the rollup running? (the last runs, and how far it got)
select d.status, d.start_time, d.return_message from cron.job_run_details d join cron.job j using (jobid)
where j.jobname = 'sap-player-days' order by d.start_time desc limit 5;
select job, watermark, ran_at, rows from private.job_state where job like 'player_days%';
```

## Comparing swipe and grid

Compare the arms over the same dates, pooled (sums over the whole period, not an average of daily numbers), and only once each arm has 30 players or more:

```sql
-- Swipe against grid over a period (set the two dates).
select arm, count(distinct user_id) as players, sum(sessions) as sessions,
  round(sum(games_played)::numeric / nullif(sum(sessions), 0), 2) as games_per_session,
  round((percentile_cont(0.5) within group (order by first_play_seconds_min))::numeric, 1) as first_play_median_s,
  round(sum(holds)::numeric / nullif(sum(plays), 0), 3) as held_share,
  round(sum(quick_exits)::numeric / nullif(sum(plays), 0), 3) as quick_exit_share
from metrics.player_days
where day between date '2026-12-01' and date '2026-12-14' and arm in ('swipe', 'grid')
group by arm;

-- D1 and D7 per arm over the same cohorts, with the noise band of the difference.
with a as (
  select arm,
    sum(cohort_size) filter (where d1 is not null) as n1, sum(d1_players) as b1,
    sum(cohort_size) filter (where d7 is not null) as n7, sum(d7_players) as b7
  from metrics.retention
  where arm in ('swipe', 'grid') and cohort_day between date '2026-12-01' and date '2026-12-14'
  group by arm
)
select s.n1 as swipe_n, g.n1 as grid_n,
  round(s.b1::numeric / s.n1, 3) as swipe_d1, round(g.b1::numeric / g.n1, 3) as grid_d1,
  -- a gap smaller than this is noise (about 95 %: twice the standard error of the difference)
  round(2 * sqrt(((s.b1 + g.b1)::numeric / (s.n1 + g.n1)) * (1 - (s.b1 + g.b1)::numeric / (s.n1 + g.n1)) * (1.0 / s.n1 + 1.0 / g.n1)), 3) as d1_noise,
  round(s.b7::numeric / nullif(s.n7, 0), 3) as swipe_d7, round(g.b7::numeric / nullif(g.n7, 0), 3) as grid_d7
from a s, a g where s.arm = 'swipe' and g.arm = 'grid';
```

Read them with the rules of `docs/swipe-vs-grid-test.md` (decided before the test): swipe wins when its games per session are at least 1.5 times the grid's, its median time to first play is lower, and its held share is no more than 10 points below the grid's. Retention is the tie-breaker the room test could not measure: a swipe arm that plays more but comes back less has not won. Both arms see the same welcome, catalog order, ads and card, so the home is the only difference; a player keeps the arm of its first day, and a `?variant=` link fixes a tester's arm (its sessions are still real sessions).

## Before and after the mood card (v1.1 step 5)

Until v1.1 step 5 a new player met the mood-and-session screen between Play as guest and the home (both arms), and time to first play counted it. Since that deploy (2026-11-23) Play as guest goes straight to the home and the question is a card in the feed (the 4th, swipe arm only), and every `app-open` carries `flow: 'taste-card'` (`docs/events.md`). The views' columns are unchanged; two queries compare the flows per arm.

```sql
-- From the raw events (kept 14 days): every session with an app-open, by flow and arm. Time to first
-- play as the rollup counts it (the session's welcome-play when the welcome was up, else app-open, to
-- its first play-start, on the device's clock). new_players: sessions whose app-open says visit 'first'.
with s as (
  select e.user_id, e.session,
    coalesce((array_agg(e.data ->> 'flow' order by e.at) filter (where e.name = 'app-open'))[1], 'gate') as flow,
    coalesce((array_agg(e.data ->> 'arm' order by e.at) filter (where e.name = 'variant'))[1],
             (array_agg(e.data ->> 'arm' order by e.at) filter (where e.name = 'app-open'))[1], 'unknown') as arm,
    bool_or(e.name = 'app-open' and e.data ->> 'visit' = 'first') as first_visit,
    min(e.at) filter (where e.name = 'app-open') as opened_at,
    min(e.at) filter (where e.name = 'welcome-play') as welcome_at,
    min(e.at) filter (where e.name = 'play-start') as played_at
  from public.events e
  group by e.user_id, e.session
), t as (
  select flow, arm, first_visit, played_at is not null as played,
    extract(epoch from played_at - case when welcome_at <= played_at then welcome_at else opened_at end) as seconds
  from s where opened_at is not null
)
select flow, arm, count(*) as sessions, count(*) filter (where first_visit) as new_players, count(*) filter (where played) as with_play,
  round((percentile_cont(0.5) within group (order by seconds) filter (where played))::numeric, 1) as first_play_median_s,
  round((percentile_cont(0.75) within group (order by seconds) filter (where played))::numeric, 1) as first_play_p75_s,
  round((percentile_cont(0.5) within group (order by seconds) filter (where played and first_visit))::numeric, 1) as new_player_median_s
from t group by flow, arm order by flow, arm;

-- For longer than 14 days: a dated cut of the rollup (the deploy day itself mixes both flows: left out).
select case when day < date '2026-11-23' then 'gate' else 'taste-card' end as flow, arm,
  count(distinct user_id) as players, count(first_play_seconds_min) as player_days_with_play,
  round((percentile_cont(0.5) within group (order by first_play_seconds_min))::numeric, 1) as first_play_median_s
from metrics.player_days
where day <> date '2026-11-23' and day >= date '2026-11-23' - 28 and day < date '2026-11-23' + 28
group by 1, 2 order by 1, 2;
```

Read them with "Small numbers" below (30 sessions or players per row, or pool both arms). The mood card is an accelerator, not a requirement: the grid arm gets no mood prompt in v1.1, so both arms reach their first game equally fast (fair for time to first play); the trade-off is that the grid's order has no picks to steer it until the ranking learns from plays. The e2e measures the device side on every run (`mood.spec.ts`, annotation `time-to-first-card-ms`: Play as guest to the first card's Play pill, automated, about 66 ms against 126 ms through the gate with an instant Skip).

## Small numbers

- **Fewer than 30 players (or plays): do not read the number at all.** Every view flags it (`small_sample`, `small_cohort`, `d1_small_cohort`, `d7_small_cohort`). With 10 players one return moves D1 by 10 points: the number is noise, not a direction. Pool instead: whole weeks (the weekly query above), or both arms (`arm = 'all'`), until a cohort reaches 30.
- Even at 30 or more, a difference between arms smaller than the `d1_noise` column is not a difference.

## A good first target (rough reference points, not facts)

These are guesses to start from, from commonly quoted figures for casual mobile and web games and from this project's own priors. They are not measurements of this product or of its audience. Replace each with the beta's own baseline once the first cohorts of 30 or more are in, and then aim to beat that baseline.

| Number | First target | Why that figure |
| --- | --- | --- |
| Time to first play, median | under 10 s (75th percentile under 20 s) | The card is already playing its preview: one tap. A portal's own page load, ads and loading bars often take longer than that alone. |
| Games per session, new players | 3 or more | "Several games in the first session" (the board). |
| Held past 20 s | 40 % of plays or more | The ranking's own prior for the hold rate (`private.rank_config`). |
| Quick exits under 5 s | under 20 % of plays | The ranking's prior; above 35 % a game is penalised as clickbait. |
| D1 | 20 % or more | Casual mobile games are often quoted around 25 to 40 % D1 and 10 to 20 % D7 for installed apps; a web portal with nothing installed usually retains less. |
| D7 | 8 % or more | As above. |

## What the numbers cannot tell

- **The DEV project's numbers include testing.** Every `npm run e2e:live` run leaves two anonymous players with real events, and the owner's own visits count. (`npm run check:supabase` removes its player with Delete my data.) Read real numbers from the prod project, or from the beta's dates only.
- **A player is a device's anonymous user.** Clear everything, a private tab, another browser or a second phone count as new players (more new players, lower retention); a Google link keeps the same player.
- **UTC days.** A player who plays at 23:30 and again at 00:30 UTC came back "the next day". For players in the Americas evening play spills into the next UTC day.
- **Late sessions.** A phone offline for more than 14 days sends a session whose day's raw events are already gone: that day's row keeps the larger of the old and new counts instead of their sum.
- **A rewarded continue** (step 34, placeholder ads today) logs a second `play-start` for the same run; plays and the shares count it.
- **Delete my data** removes the player's rows, so the player leaves past cohorts. The owner's clean-up of old anonymous users (an open decision, `docs/supabase.md`) does not: `player_days` has no foreign key on purpose, so past cohorts stay as they were.
- **Before the rollup.** The table starts from the raw events kept when the step 27 migration ran (`private.job_state` row `player_days_since`); a cohort before that day is left out of `retention`, and a player whose profile is older than that day never joins a later cohort.

## Size

One row per active player per day, about 150 bytes with its indexes: 1,000 daily players for a year is about 55 MB. Watch it with `select pg_size_pretty(pg_total_relation_size('metrics.player_days'));`. If it ever matters, trimming rows older than 400 days keeps every D7 (but a player who returns after that would count as new).

## Changing a definition

The table, job and views are in `supabase/migrations/20261118230000_metrics.sql`; a change is a new, later migration (views with `create or replace view`, the job with `create or replace function`). After changing how a day is computed, recompute the days whose raw events are all still kept (older rows keep their numbers; the merge keeps the larger counts, so delete before recomputing):

```sql
delete from metrics.player_days where day >= coalesce((select (watermark at time zone 'UTC')::date + 1 from private.job_state where job = 'event_retention'), '-infinity'::date);
delete from private.job_state where job = 'player_days';
select private.rollup_player_days();
```

Run the three together (until the last one runs, retention deletes nothing). `supabase/tests/metrics.sql` checks every number above on fixture events (rolled back) and must PASS after any change.

## Creator stats (step 39)

The numbers above are the owner's, about the product. Creators get their own, per game, in the app: Create, then the Stats pill on a published game's row ("Your game’s stats", `apps/web/src/create/Stats.tsx`). If quality is the creator's responsibility, the creator must see why a game sank, without the team reviewing anything.

- **Where from**: `public.my_game_stats(p_id)` (one game) and `public.my_games_stats()` (all), the caller's own games only (`games.submitted_by`), counted from the durable per-game aggregates (`event_hourly`, and `game_exit_hist` for where runs ended), never from raw events and never per player (`docs/supabase.md` "Creator stats"). Two windows: the last 7 and the last 28 UTC days, today included, from the day the game reached the server. Updated every 5 minutes (the scoring job runs the aggregation first).
- **The funnel**: saw it (impressions), tapped Play (plays minus replays; the play rate is over impressions, at most 100 %), held past 20 s (holds; the hold rate is over all runs, Play again included, as the ranking's), came back (comebacks: the first play of the game in a later session where it showed again after being played; over those returns).
- **The rest**: the preview's mean watched share, played again at once (replays over runs), left within 5 s (quick exits over runs: the ranking's clickbait signal), likes and saves (net of take-backs), and where runs ended: per bucket 0-1, 1-2, 2-3, 3-5, 5-10, 10-20, 20-30, 30-60 and 60+ seconds of play, runs the player left before the end (the chart) and runs that reached game over (the table).
- **Small numbers**: a rate is shown only once the count it is a share of reaches **20** (impressions, runs, return visits or preview watches); below that the screen says "Not enough plays yet" and gives the count. The advice waits for 20 impressions or runs, and a rule about where players left waits for 20 runs left early (or 20 game overs).
- **The advice** (one or two sentences, the first rules that hold, funnel order; every figure in it is a rate the server sent): most who leave do so in the first 3 seconds (more than half of 20 or more), most game overs within 5 seconds, a play rate under 20 %, a hold rate under 25 %, a quick-exit rate over 35 % (the ranking's penalty threshold), else a hold rate of 50 % or more ("players stay"), else "nothing stands out yet". The thresholds are the ranking's priors (`private.rank_config`) and the first targets above; tune them in `apps/web/src/create/gameStats.ts` (`ADVICE_LIMITS`).
- **What they cannot tell yet**: other players' apps do not deal creator games until they load published creator games from the server, so today a creator's numbers are mostly their own plays (the screen says so: `STATS_REACH_NOTE`, to drop then). A creator's own plays always count, as anyone's. A run continued after a rewarded ad logs a second play.
