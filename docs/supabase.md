# Supabase: data, security rules and the event sink

Step 23 (`b8nb7q2`, "Decision, hosting and storage"). What was decided, what the database holds, who may read and write what, how the app talks to it, and how to change it. Step 25 (`rankpip`) added the feed ranking: the games mirror filled from the catalog, the scores and taste profiles, the 5-minute job and the feed API (see "The feed ranking"). Step 33 (`crqual9`) added moderation: pull on first report, the daily report limit, the review from the SQL editor, and first impressions from proven games (see "Moderation").

## The decision

- **Data and auth: Supabase.** Two free projects, dev and prod; the prod project moves to Pro at launch. Postgres holds the players' profiles, the games catalog mirror (engine games with their JSON definitions, 5 to 50 KB each), raw events and their hourly aggregates, likes, saves, follows and reports. Supabase Auth signs players in (anonymously now; Google in step 24).
- **Media: Cloudflare R2 behind a CDN** (step 28): clips, posters, art. Never in Supabase Storage.
- **The PWA: static files on Cloudflare** (step 42), talking to Supabase directly with the publishable key. Third-party games on their own origin. Live since 2026-11-18 at https://swipeandplay.pages.dev (game origin https://swipeandplay-games.pages.dev), built against the DEV project until the owner makes prod (`docs/deploy.md`).
- **The ranking's scoring job** (step 25) runs next to the data as plain SQL functions on `pg_cron` (every 5 minutes), not an Edge Function: no CLI, deploy or service key is needed, everything lives in `supabase/migrations/` and goes in through the SQL editor like the rest, and the job reads tables no client may read without leaving the database.
- **No Docker, no local Supabase stack.** Development runs against the hosted DEV project.

| Project | Ref | State |
| --- | --- | --- |
| swipeandplay-dev | `snlqgkthdmxovzfccoko` | Made by the owner; the four migrations of step 23, the one of step 25 and the one of step 33 applied on 2026-11-18, the games mirror filled (14 games); anonymous sign-ins on |
| prod | (none yet) | The owner makes it before launch (see "Open decisions") |

## Configuration

`apps/web/.env.local` (git-ignored; every name in `apps/web/.env.example`):

- `VITE_SUPABASE_URL`: `https://<ref>.supabase.co`.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable key (`sb_publishable_...`). It is meant for the browser: everything it can do is limited by the row level security below. There is no service-role or secret key in this project, anywhere.
- `VITE_SUPABASE_OFF=1`: off whatever the two values say.

With both values set the app talks to Supabase in every build it runs in, dev included. It never does when either value is missing, under `VITE_SUPABASE_OFF`, in a test or lint build (`MODE` test or lint), or in a dev build driven by automation (`navigator.webdriver`: Playwright, the design lint, the clip recorder). The e2e's dev servers set `VITE_SUPABASE_OFF=1` (`tests/e2e/playwright.config.ts`), so `npm test` never reaches the network. The rules live in `apps/web/src/supabase/client.ts` (`supabaseConfig`).

The connections the built pages may make: the feed's `index.html` carries `connect-src 'self' <the Supabase URL>` (`apps/web/vite.config.ts`, built pages only), and since step 42 its CSP header in `_headers` repeats it (`apps/web/src/hosting/headers.ts`); the game origin's policy adds the same URL to its `connect-src` (`apps/games/vite.config.ts`, reading `apps/web/.env.local` when `apps/games` has no value of its own). Nothing else was opened.

**Auth URLs** (step 42, for Google sign-in in step 24; the owner sets them in Authentication, URL Configuration): Site URL `https://swipeandplay.pages.dev`; Redirect URLs `https://swipeandplay.pages.dev/**` and `http://localhost:5173/**`. Anonymous sign-ins need neither.

## The schema

Migrations in `supabase/migrations/` (timestamped, applied in name order, each one idempotent: `create ... if not exists`, grants reset, policies dropped and recreated):

| File | What |
| --- | --- |
| `20261118130000_profiles_games.sql` | The `private` schema (not exposed by the API), `profiles`, `games` |
| `20261118130100_events.sql` | `events` (raw), `event_hourly` (aggregates) |
| `20261118130200_reactions_reports.sql` | `likes`, `saves`, `follows`, `reports` |
| `20261118130300_event_jobs.sql` | `pg_cron`, `private.job_state`, the two job functions and three schedules |
| `20261118170000_feed_ranking.sql` | Step 25: `event_hourly.explore_impressions` (the aggregation counts it), `game_scores`, `player_taste`, `private.feed_prior`, the scoring functions, `public.feed_next`, the `sap-feed-scores` schedule |
| `20261118200000_moderation.sql` | Step 33: the two triggers on `reports` (the daily limit, the pull), `private.moderation_log`, `private.review_queue`, `private.restore_game`/`remove_game`, `private.moderation_setting`, the proven rule (`private.prior_quality`, `is_proven`, `game_is_proven`, `pull_threshold`), `rank_setting` with three new numbers, `public.feed_next` with first impressions, `public.clear_check_reports`, the reserved `sap-check-` ids (`games_not_reserved`) |

Data, not schema: `supabase/seed/games.sql` fills the games mirror from the catalog (see "The games mirror").

- **`profiles`**: one row per auth user, nothing personal. `id` (= `auth.uid()`), `created_at`, `former_guest_id` (the device's random guest id, `sap:guest`, the `who` of its events: the mapping step 24 merges by), `kind` (`anon` for an anonymous user, `account` once a real sign-in is linked).
- **`games`**: the catalog mirror. `id`, `source` (engine, submitted, licensed), `template` (`html5` for a build), `title`, `creator`, `category`, `moods` (up to 3 of the vocabulary), `length` (short, medium), `definition` (jsonb, engine games, at most 64 KB) or `build_url` (third-party), `preview` (jsonb), `handle_mode`, `status` (`published`, `hidden`, `review`; new rows start in review), `created_at`, `updated_at`. Filled from the catalog by `supabase/seed/games.sql` (step 25); the feed API deals `published` rows only.
- **`events`**: one row per event of the closed schema (`docs/events.md`): the envelope as columns (`id`, `v`, `at`, `who`, `session`, `game`, `template`, `name`) and `data` as jsonb, at most 300 bytes in its text form (the client's budget). The primary key is the event's random id: a resent batch is stored once. `user_id` (the session's user, the verified owner) and `received_at` are the server's: clients cannot write them. `name` is checked against the closed list: a new event name needs a migration (`apps/web/src/supabase/schema.test.ts` fails when the lists differ).
- **`event_hourly`**: per game and UTC hour, the counts the ranking needs: impressions (and, step 25, `explore_impressions`: those an exploration slot dealt), skips, quick skips (under a second), plays (`play-start`), holds (`hold-20s`), quick exits (`play-exit` with `swipeOutUnder5s`), replays, play seconds, returns, likes and un-likes, saves and un-saves, shares (not cancelled), challenges sent, opened, beaten, tied and missed, reports, and every event about the game.
- **`likes`, `saves`**: the current state, one row per user and game (the events stay the history). **`follows`**: one row per user and creator (for later; nothing uses it yet).
- **`reports`**: `id` (the device's random report id), `reporter` (the session's user; null if that user is deleted, the report stays), `game`, `reason` (the closed list of `REPORT_REASONS`), `note` (optional, at most 200 characters), `created_at` (the device's time), `received_at`, `status` (`open`, `upheld`, `dismissed`). Step 33: two triggers, `reports_daily_limit` (BEFORE INSERT: the 11th report of a player in 24 hours is refused, SQLSTATE 23514) and `reports_pull_game` (AFTER INSERT: the pull on first report); `upheld` and `dismissed` are set by the review (see "Moderation").
- **`private.moderation_log`** (step 33): every pull (`actor` "first report", the report that did it), restore and remove (`actor` the database user, the reason or note), with the game's status before and after and its open reports then. **`private.review_queue`** (a view): games in review or with open reports. Server only.
- Indexes for the expected reads: events by owner and by received time (the jobs), aggregates by hour, likes and saves by game, follows by creator, reports by game and status, the open review queue, published games newest first, games by status and creator, profiles by former guest id.
- **`game_scores`** (step 25): per game, rewritten every 5 minutes: raw counts over 90 days (`impressions`, `plays`, `holds`, `replays`, `trial_impressions` = impressions from exploration slots), the same counts time-decayed (`weighted_*`), the smoothed `play_rate`, `hold_rate`, `replay_rate`, `quality`, `in_trial` (under 300 impressions), `updated_at`. **`private.feed_prior`**: the catalog means the rates were smoothed toward and the quality of a game without data. **`player_taste`** (step 25): per auth user (`events.user_id`), weights in (-1, 1) per order key (`templates`), `categories` and `moods`, how many `signals` they come from, `updated_at`.
- Play history and friend challenges have NO tables yet: they stay on the device (`HistorySync` and `ChallengesSync` wait for step 24's accounts, which make cross-device history meaningful).

## Who can do what (row level security)

Every table has row level security on. Supabase gives an anonymous user the same `authenticated` role as any signed-in user; the JWT's `is_anonymous` claim tells them apart, and it matters in one place today (a profile's `kind`).

- **A request without a session** (`anon`) reads published games, and nothing else.
- **Any signed-in user, anonymous or not**:
  - reads published games;
  - makes its own profile row once (its own id; `kind` must match the session: an anonymous session makes `anon`), and reads only that row;
  - inserts events, which are always its own (the owner column is not writable), and reads back only its own;
  - inserts and deletes its own likes, saves and follows, and reads only its own;
  - inserts its own reports (always `open`; at most 10 a day, step 33), and reads back only its own;
  - (step 33) calls `public.clear_check_reports()`, which deletes only its own reports on the reserved `sap-check-` game ids (no game may take one): `npm run check:supabase` cleans up after itself with it.
- **Any signed-in user** (step 25) may also call `public.feed_next`, the feed API (a request without a session may not). It is the one thing step 25 opened: it runs as its owner (`security definer`, empty `search_path`) and returns only the caller's own next cards.
- **Nobody** reads another user's events, reports, likes, saves, follows or profile through the API, or the review queue and the moderation log (step 33: `private`, not exposed); no client updates or deletes an event or a report; no client writes `games` or `event_hourly`, and no client reads `event_hourly`, `game_scores` or `player_taste` (row level security on, no grant; the feed API reads them on the server); no client can call the job or scoring functions (the `private` schema is not exposed and not granted).

Checked by `supabase/tests/rls.sql` (40 checks since step 33, run in the dev project on 2026-11-18: all PASS), `supabase/tests/moderation.sql` and by the live check below.

## How the app uses it

All in `apps/web/src/supabase/`:

- **`client.ts`**: the config rules above; the client (loaded with a dynamic import, its own chunk, only when configured; the session kept under `sap:auth`, a `sap:` key, so Settings' "Clear everything" removes it with the guest); event inserts go with `keepalive` so a batch sent at `pagehide` can finish (sent again without it if a browser refuses).
- **`session.ts`**: on start, an anonymous session for the guest (`signInAnonymously` once, then the stored one) and its profile row with `former_guest_id` = the guest id. The guest id stays the stable local id: the guest store's `upgrade()` is NOT called for an anonymous user (step 24 calls it when Google is linked to the same user). The mapping is kept on the device (`sap:cloud`), so a normal start costs no request. A stored session made for another guest is signed out and a new anonymous user is made (nothing links a rotated guest to the old one).
- **`sink.ts`**: the `EventSink` the tracker uses when Supabase is configured (`events/app.ts`; the dev sink otherwise). One insert per batch, ignoring ids already stored; any failure rejects and the flusher retries with its backoff; a row the table refuses for good (an event name newer than the table) is dropped rather than blocking the queue forever (`rows.ts`); a session problem resets the session.
- **`events/archive.ts`**: what the sink sent is copied to the device (`sap:sent`, the newest 600 of the names the results page reads), so the swipe-versus-grid results page (`/?results=1`) keeps working after the queue empties.
- **`reactionsSync.ts`**: likes and saves (`ReactionsSync`). Every toggle goes into a durable outbox on the device (`sap:outbox:reactions`) and leaves it only once stored. At start, the two-way merge: the outbox goes first (an un-like made offline wins over the server's copy), then games the server has and the device lacks are merged in (a fresh device is filled), and games only the device has are pushed. A change made while the merge reads the server wins. An un-like made on another device does not travel (no common base); the guest is one device until step 24.
- **`reportsSync.ts`**: the report queue (`ReportsSync`), keyed on the report id; the device drops what was stored, the note with it.
- **`feed/ranked.ts`** (step 25): `supabaseFeedNext` calls `feed_next` through the same client once the session is ready; the feed and the grid deal from it (see "The feed ranking").
- **`cloud.ts`**: wires them (`appCloud()`, null when not configured) and `startCloud()`, which `main.tsx` calls after the first render: the session, the reactions' merge, the reports left queued. Offline it all waits on the device.

## The jobs (pg_cron)

- **`sap-event-hourly`** (`5 * * * *`, UTC): `private.aggregate_events_hourly()` counts the events RECEIVED since its last run (up to two minutes ago, so an insert still committing is not skipped) and adds them to their game and hour. Every event is counted exactly once; a late event (a phone that was offline) lands in the hour it happened (its own time, never later than when it was received, never more than 30 days before); app-level events are not aggregated; a malformed number in `data` cannot stop the job. Its watermark is in `private.job_state`.
- **`sap-event-retention`** (`17 3 * * *`): `private.delete_old_events()` deletes raw events received more than 14 days ago, never one the hourly job has not counted.
- **`sap-cron-history`** (`27 3 * * *`): keeps a week of `cron.job_run_details`.
- **`sap-feed-scores`** (`*/5 * * * *`, step 25): `private.refresh_feed_scores()` runs the aggregation above first (so the scores see events up to two minutes old, not just whole hours), then `private.score_games()` and `private.score_players()` (see "The feed ranking"). Its watermark is `private.job_state` `feed_scores`.

Every job function is `security definer` with an empty `search_path` (every name schema-qualified), in the `private` schema, executable by no client role. `supabase/tests/aggregate.sql` checks them (8 checks, run on 2026-11-18: all PASS). To see the runs: `select * from cron.job_run_details order by start_time desc limit 20;`.

## The feed ranking (step 25)

v0.2 is plain SQL in `20261118170000_feed_ranking.sql`. Three scoring steps every 5 minutes, one API on request:

1. **Aggregate** (`private.aggregate_events_hourly`, step 23's, now also counting `impression` with `slot = explore`).
2. **Score the games** (`private.score_games`): for every game of the mirror (and every game with counts), its `event_hourly` rows of the last 90 days, each hour weighted `0.5 ^ (age / 14 days)` (old hits fade). Three rates, each Bayesian-smoothed: a Beta prior at the catalog's own decayed mean (plays over impressions, holds over plays, replays over plays; the defaults 0.35, 0.40, 0.10 until the catalog has 100 decayed impressions), worth 100 impressions for the play rate and 30 plays for the others, and the rate is the posterior mean MINUS one posterior standard deviation: a small sample sits below the mean, a large one at its own rate, so 5 impressions cannot outrank 5,000 with a similar rate. `quality = play_rate x hold_rate x (1 + replay_rate)` (`private.quality_score`). A game under 300 impressions is `in_trial`.
3. **Profile the players** (`private.score_players`): for each player with events since the last run, their own raw events of the last 14 days (`events.user_id`, the verified owner, never `who`), each weighted `0.5 ^ (age / 7 days)` and signed by `private.taste_signal` (play +1, hold +1, replay +0.5, like +1, save +1.5, share +1, un-like and un-save the opposite, skip -0.5, a skip under 1 s -1, a quick exit -0.5), summed per order key (template; `html5` for a build), category and mood: `weight = (yes - no) / (yes + no + 3)`.
4. **The feed API** `public.feed_next(after_cursor, page_size = 10, personalized = true, seed, first_game, taste)` returns `{v, cards: [{game, slot, score, position}], cursor, done, opening, personalized}`:
   - **Candidates**: `games.status = 'published'`, not dealt yet in this session (the cursor is `v1:` and the ids dealt so far, so the server keeps no session state and a repeated cursor deals the same page), not reported by this player (unless the review dismissed the report). The safety filter holds in both modes and for a deep link.
   - **Rank** = quality x taste match x freshness. Taste match = `1 + 0.5 x mean(template, category, moods weights)`, clamped to 0.5 to 1.5 (1 without a profile). Freshness = 1 for a game the player never saw, else `1 - 0.5 ^ (hours since its last impression / 48)`, at least 0.05; and every game seen before comes after every unseen one.
   - **Slots**, position by position: `linked` (a deep link's game, first), `opening` (a new player, fewer than 5 published games seen: five cards round-robin over the order keys in rank order, within a key unseen first, no handle mode, the mood picks of `taste` (step 20's code), the fewest moods already shown: v0.1's rule), `explore` (every 5th to 8th card, the gaps drawn from the seed: the in-trial game with the fewest impressions, so each upload gets its fair trial of about 300 impressions and then its own numbers decide), `ranked` (the best rank).
   - **First impressions** (step 33): in a session that gets the opening (a new player, or Personalized feed off), the first 10 cards (`first_cards_proven`) are proven games while any is left (at least `proven_min_impressions` 300 impressions and a quality of at least `proven_quality_ratio` 1 x the prior's), before the creator cap and the template spread (which then apply among them), and no exploration slot is dealt there; the opening keeps its round-robin among the proven games. A deep link still comes first. When no proven game is left the page fills from the rest.
   - **Re-ranking**: never two neighbours with the same order key while the remaining games allow it (v0.1's look-ahead), at most 3 cards of one creator in any 10 (relaxed only when nothing else is left).
   - **Not personalized** (Settings' Personalized feed off): no taste, no seen games, no picks; the global quality order with the same safety, diversity, creator and exploration rules and the variety opening for everyone (v0.1's non-personalized order was a first visit's too). Two players with the same seed get the same feed (`supabase/tests/feed.sql`).
   - Callable by `authenticated` only (anonymous users included); it reads `game_scores`, `player_taste`, `events` and `reports` as its owner.

**Every number** is in `private.rank_setting(name)` (replace that one function to tune; step 33 added `first_cards_proven`, `proven_min_impressions`, `proven_quality_ratio`: a later replacement keeps them). **Step 26** (rank on hold and return, penalise clickbait) replaces `private.quality_score` (and `private.taste_signal` if the taste should reweigh), adds what it needs to `score_games` (return visits are in `event_hourly.returns`, quick exits in `quick_exits`), and its SQL test puts a clickbait-shaped game against a hold-shaped one. **v0.5's learned ranker** is one more scoring step: a column of `game_scores` (or a table per player) written by its own job, multiplied into the rank in `feed_next`'s candidate query. Nothing else is rebuilt.

**The client** (`apps/web/src/feed/ranked.ts`, `useRanked.ts`; events in `docs/events.md`): with Supabase configured the feed and the grid ask `feed_next` for 10 cards, show the finding note until the first page (at most 2.5 s), ask for the next 10 four cards before the end, and log `feed-order {algo: 'ranked-v1'}` and each impression's `slot` and `score`. Offline, on an error, after 2.5 s without a first page, under `?order=hand`, in tests and in the e2e: the device's v0.1 order, exactly as before; a later page that fails leaves the dealt cards and appends the rest in the device's order. Both arms of the swipe-versus-grid test read the same deal; a reload in the tab continues it (`sap:ranked` in `sessionStorage`).

**Reading the scores** (SQL editor):

```sql
-- The games, best first, with their numbers.
select game, quality, play_rate, hold_rate, replay_rate, impressions, plays, holds, replays, trial_impressions, in_trial, updated_at
from public.game_scores order by quality desc;
-- What a game without data gets, and the catalog means.
select * from private.feed_prior;
-- A player's taste (the user id from profiles.former_guest_id = the guest id).
select t.* from public.player_taste t join public.profiles p on p.id = t.user_id where p.former_guest_id = '<guest id>';
-- The job's runs.
select status, start_time, return_message from cron.job_run_details where command like '%refresh_feed_scores%' order by start_time desc limit 10;
-- A feed as a player would get it: run as that user in a rolled-back block, as supabase/tests/feed.sql does.
```

## Moderation (step 33)

The rules, the abuse guard, its known gap and the owner's knob are in `docs/safety.md` ("The server's part"), with the review's SQL ("How to review"). In the database (`20261118200000_moderation.sql`):

- **Pull on first report**: `reports_pull_game`, AFTER INSERT on `reports`, runs `private.pull_reported_game()` (security definer): it counts the players with open reports on the game (not those whose report on it was dismissed), and when they reach `private.pull_threshold(game)` (1; `pull_threshold_proven` for a proven game, also 1) it moves a `published` game to `review` and logs the pull. Its UPDATE always runs (on no row when nothing is due), so the live check proves it under `pg_safeupdate`.
- **The daily limit**: `reports_daily_limit`, BEFORE INSERT, `private.limit_reports()`: a per-player advisory lock, then the player's reports received in the last 24 hours; at `reports_per_day` (10) the insert fails with SQLSTATE 23514 (`check_violation`, constraint name `reports_daily_limit`), which `rows.ts` counts as refused for good (the sync drops the row). A resend of a stored report id passes untouched (ON CONFLICT DO NOTHING skips it); a row without a reporter (written by the server) is not limited.
- **The review**: `private.review_queue` (view), `private.restore_game(id, note?)` (published, open reports dismissed), `private.remove_game(id, reason)` (hidden, open reports upheld, reason required), both logging to `private.moderation_log`. The `private` schema is not exposed and no client role is granted anything in it, so all of it runs from the SQL editor only.
- **The knobs**: `private.moderation_setting(name)`: `pull_threshold` 1, `pull_threshold_proven` 1, `reports_per_day` 10 (replace the function in a new migration to change one).
- **Reserved ids**: a game id may not start with `sap-check-` (`games_not_reserved`); `public.clear_check_reports()` (signed-in users) deletes the caller's own reports on such ids and nothing else.

## The games mirror

The ranking deals from `public.games`, which no client may write and which has no service key behind it, so it is filled by SQL: `npm run games:sql` turns `apps/web/public/catalog/index.json` (and each engine game's JSON, the row's `definition`) into `supabase/seed/games.sql`, one idempotent upsert (deterministic: index order, no timestamps, no secrets). Paste it into the SQL editor and Run; its last query lists the rows. Step 33, the technical floor: `npm run games:sql` writes nothing (exit 1) unless the catalog passes `npm run catalog:check` and every game's JSON passes the engine's validator (`docs/safety.md`). A new game goes in `published`; an existing one is updated only when a field changed, and its `status` is never touched (a moderator's `hidden` or `review` stands). **Run it again (and apply it) whenever the catalog changes**: `npm run catalog` rewrites the file with the catalog and `npm run catalog:check` (and a unit test) fail while it is stale. A game taken out of the catalog stays in the mirror (the app skips ids its catalog lacks): hide it by hand, `update public.games set status = 'hidden' where id = '<id>';`.

## Applying migrations

Now: the dashboard's SQL editor of the DEV project, one file at a time, in name order:

1. Open `https://supabase.com/dashboard/project/snlqgkthdmxovzfccoko/sql/new`.
2. Paste the whole file and Run. The editor warns about "destructive operations" (the `drop policy if exists` and `revoke` lines that make the file idempotent): choose Run query. A file that creates a table without row level security would get a second warning; none of these does.
3. Check: `select table_name from information_schema.tables where table_schema = 'public';`, the Table Editor (every table shows RLS enabled), `select jobname, schedule, active from cron.job;`.
4. Then run `supabase/tests/rls.sql` and `supabase/tests/aggregate.sql` (and, step 25, `scores.sql` and `feed.sql`; step 33, `moderation.sql` and `first_cards.sql`): each ends with an error ON PURPOSE (it rolls the test back); the message must start with `PASS`.
5. Step 25: apply `supabase/seed/games.sql` (and again whenever the catalog changes), then `npm run check:supabase`.

How the files went in (steps 23, 25 and 33): each file's text was put into the editor's Monaco model from the desktop app's browser pane and its SHA-256 compared with the file's before Run. A lesson from step 25: API requests run under `pg_safeupdate` (a `DELETE` or `UPDATE` without `WHERE` is refused, even inside a function) while the SQL editor does not, so a function a client calls must be checked through the API too (`npm run check:supabase`), not only in the editor.

Later: the Supabase CLI (`npx supabase link --project-ref <ref>` then `npx supabase db push`, which applies the files of `supabase/migrations/` not yet recorded) or the Supabase MCP server in `.mcp.json` (`apply_migration`) once it is signed in. The files applied by hand are not in the project's migration history table: before the first `db push`, mark them applied (`npx supabase migration repair --status applied 20261118130000 20261118130100 20261118130200 20261118130300 20261118170000 20261118200000`). A new change is always a NEW file with a later timestamp; never edit an applied one. The prod project gets the same files, in order.

## Tests

- Unit (hermetic, mocked client, `apps/web/src/test/supabase.ts`): `supabase/*.test.ts` (config, the absent-env path, the session, the sink with the flusher's retry, the reactions merge, the reports, `startCloud`, the schema lists) and `events/archive.test.ts`.
- SQL (by hand, in the dev project's SQL editor, after the migrations): `supabase/tests/rls.sql`, `supabase/tests/aggregate.sql`; step 25: `supabase/tests/scores.sql` (smoothing, decay, the trial, exploration impressions, a taste profile, the job, the schedule, no client reads; 10 checks) and `supabase/tests/feed.sql` (paging and the cursor, the safety filter, the opening, diversity, the creator cap, the exploration cadence, seen games later, the deep link, the picks, taste versus the non-personalized path, who may call it; 11 checks). They also pass on PGlite (`@electric-sql/pglite`, an in-memory Postgres in WebAssembly) with stubs for `auth`, the roles and `cron`: a way to check SQL before the dashboard (not part of the repo).
- Unit (step 25): `feed/ranked.test.ts`, `feed/Feed.ranked.test.tsx`, the grid's ranked test, `supabase/schema.test.ts` (the functions' `search_path` and grants, the moods and slots the SQL spells out), `tools/catalog-form/src/games-sql.test.ts` (the generator, and that the committed file is the catalog's).
- Step 33: `supabase/tests/moderation.sql` (10 checks: the pull and its log, a hidden game, a game already in review, the queue, the daily limit with a batch and a resend, restore, a dismissed reporter, remove, no client access, the reserved ids and the clean-up, the proven knob) and `supabase/tests/first_cards.sql` (6 checks: the proven rule, a new player's first 10 proven without an exploration slot and the trial pool after them, the not personalized feed, a returning player unprotected, a deep link, few proven games beating the creator cap); `feed.sql` pins the prior above its fixtures (no game proven) and moves the new player's exploration check past the first 10; `rls.sql` reports a game of its own. Unit: `schema.test.ts` (every UPDATE and DELETE in the migrations has a WHERE: a static `pg_safeupdate` check; the triggers, the limit's SQLSTATE the app drops, the knobs), `reportsSync.test.ts` (a report refused for the day is dropped, the rest stored), `games-sql.test.ts` (the floor).
- Live: `npm run check:supabase` (not part of `npm test`): with only the publishable key of `apps/web/.env.local`, through the app's own session and sink code, it signs in anonymously, makes the profile row, inserts one event, sends it again (stored once), reads it back, reads `events` without a filter (its own row only), checks it can neither write games nor read the aggregates, and (step 25) calls `feed_next`: 10 cards then the rest with nothing twice, 10 with Personalized feed off, and no read of `game_scores` or `player_taste`; (step 33) it files 11 reports through the app's reports sync on reserved `sap-check-` ids (a report on a real game would now pull it from every feed): 10 stored with both triggers run through the API, the 11th refused (23514) and dropped, the published count unchanged, the review queue, the moderation log and `restore_game` out of reach, then `clear_check_reports()` removes the 10; then it signs out. One PASS or FAIL line per check (15), never the key. Each run leaves one anonymous user, its profile and one event in the DEV project, and no report (before step 33 each run left one on a real game: the two open reports on backyard-hoops in dev predate the pull and wait in the review queue).

## Free-tier limits and the two rules

At the time of writing the free plan gives each project a 500 MB database, 5 GB of egress a month, 50,000 monthly active users (anonymous users count), two active projects per organization, and it PAUSES a project after a week without activity (check supabase.com/pricing before relying on a number).

1. **Raw events are aggregated hourly and kept about 14 days.** A million raw events is roughly 200 MB with their indexes; the free tier has 500 MB. Watch the size: `select pg_size_pretty(pg_total_relation_size('public.events'));`. If it grows past about 300 MB before launch, shorten the retention (`private.delete_old_events(interval '7 days')` in the schedule) or move to Pro.
2. **Keep the prod project alive weekly before launch, or move it to Pro.** A paused project does not answer: the app keeps everything queued on the device, but nothing ranks. Before launch someone opens the prod dashboard (or runs `npm run check:supabase` against prod) at least once a week; at launch prod moves to Pro.

## Open decisions for the owner

- **Captcha for anonymous sign-ins.** Supabase recommends it: anyone can create anonymous users with the publishable key (the default rate limit is 30 anonymous sign-ins an hour per IP). Turning it on (Cloudflare Turnstile or hCaptcha in Auth settings) needs a token from a captcha widget at `signInAnonymously({ options: { captchaToken } })`: a small client change and a visible or invisible widget. Not set up.
- **The prod project before launch.** Make it (free, then Pro at launch), apply the six migrations in order (then `supabase/seed/games.sql`), turn on anonymous sign-ins, set its Auth URLs, and give the production build its URL and publishable key (the env `npm run deploy` reads, `docs/deploy.md`). Until then the live site at https://swipeandplay.pages.dev uses the DEV project: every visitor there is an anonymous user in dev.
- **Old anonymous users.** Every guest that ever opened the app (and every "Clear everything") leaves an anonymous user; a periodic clean-up of users inactive for, say, 30 days (deleting them deletes their profile, events, likes, saves and follows; their reports stay without a reporter) keeps the auth table and the MAU count small. Needs a server job with admin rights (an Edge Function with the service role, set up by the owner) or the dashboard.
- **How long a report's note is kept** after review, and **the pull threshold for proven games** (step 33; `docs/safety.md`).
- **Step 25.** The Personalized feed is still on by default (`PERSONALIZED_DEFAULT`, `docs/safety.md`); for a player under 16 it may need to be off once step 24 knows ages. `feed_next` builds a small temporary table per call: fine at this scale, worth replacing by an array-based pass if the API ever serves thousands of requests a minute.
