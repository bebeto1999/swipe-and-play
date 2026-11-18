# Supabase: data, security rules and the event sink

Step 23 (`b8nb7q2`, "Decision, hosting and storage"). What was decided, what the database holds, who may read and write what, how the app talks to it, and how to change it.

## The decision

- **Data and auth: Supabase.** Two free projects, dev and prod; the prod project moves to Pro at launch. Postgres holds the players' profiles, the games catalog mirror (engine games with their JSON definitions, 5 to 50 KB each), raw events and their hourly aggregates, likes, saves, follows and reports. Supabase Auth signs players in (anonymously now; Google in step 24).
- **Media: Cloudflare R2 behind a CDN** (step 28): clips, posters, art. Never in Supabase Storage.
- **The PWA: static files on Cloudflare** (step 42), talking to Supabase directly with the publishable key. Third-party games on their own origin.
- **The ranking's scoring job** (step 25) runs next to the data: a SQL function on `pg_cron`, or an Edge Function on a cron.
- **No Docker, no local Supabase stack.** Development runs against the hosted DEV project.

| Project | Ref | State |
| --- | --- | --- |
| swipeandplay-dev | `snlqgkthdmxovzfccoko` | Made by the owner; the four migrations of step 23 applied on 2026-11-18; anonymous sign-ins on |
| prod | (none yet) | The owner makes it before launch (see "Open decisions") |

## Configuration

`apps/web/.env.local` (git-ignored; every name in `apps/web/.env.example`):

- `VITE_SUPABASE_URL`: `https://<ref>.supabase.co`.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable key (`sb_publishable_...`). It is meant for the browser: everything it can do is limited by the row level security below. There is no service-role or secret key in this project, anywhere.
- `VITE_SUPABASE_OFF=1`: off whatever the two values say.

With both values set the app talks to Supabase in every build it runs in, dev included. It never does when either value is missing, under `VITE_SUPABASE_OFF`, in a test or lint build (`MODE` test or lint), or in a dev build driven by automation (`navigator.webdriver`: Playwright, the design lint, the clip recorder). The e2e's dev servers set `VITE_SUPABASE_OFF=1` (`tests/e2e/playwright.config.ts`), so `npm test` never reaches the network. The rules live in `apps/web/src/supabase/client.ts` (`supabaseConfig`).

The connections the built pages may make: the feed's `index.html` carries `connect-src 'self' <the Supabase URL>` (`apps/web/vite.config.ts`, built pages only; the feed has no other CSP directive yet); the game origin's policy adds the same URL to its `connect-src` (`apps/games/vite.config.ts`, reading `apps/web/.env.local` when `apps/games` has no value of its own). Nothing else was opened.

## The schema

Migrations in `supabase/migrations/` (timestamped, applied in name order, each one idempotent: `create ... if not exists`, grants reset, policies dropped and recreated):

| File | What |
| --- | --- |
| `20261118130000_profiles_games.sql` | The `private` schema (not exposed by the API), `profiles`, `games` |
| `20261118130100_events.sql` | `events` (raw), `event_hourly` (aggregates) |
| `20261118130200_reactions_reports.sql` | `likes`, `saves`, `follows`, `reports` |
| `20261118130300_event_jobs.sql` | `pg_cron`, `private.job_state`, the two job functions and three schedules |

- **`profiles`**: one row per auth user, nothing personal. `id` (= `auth.uid()`), `created_at`, `former_guest_id` (the device's random guest id, `sap:guest`, the `who` of its events: the mapping step 24 merges by), `kind` (`anon` for an anonymous user, `account` once a real sign-in is linked).
- **`games`**: the catalog mirror. `id`, `source` (engine, submitted, licensed), `template` (`html5` for a build), `title`, `creator`, `category`, `moods` (up to 3 of the vocabulary), `length` (short, medium), `definition` (jsonb, engine games, at most 64 KB) or `build_url` (third-party), `preview` (jsonb), `handle_mode`, `status` (`published`, `hidden`, `review`; new rows start in review), `created_at`, `updated_at`. Filled by a server job later (nothing writes it yet).
- **`events`**: one row per event of the closed schema (`docs/events.md`): the envelope as columns (`id`, `v`, `at`, `who`, `session`, `game`, `template`, `name`) and `data` as jsonb, at most 300 bytes in its text form (the client's budget). The primary key is the event's random id: a resent batch is stored once. `user_id` (the session's user, the verified owner) and `received_at` are the server's: clients cannot write them. `name` is checked against the closed list: a new event name needs a migration (`apps/web/src/supabase/schema.test.ts` fails when the lists differ).
- **`event_hourly`**: per game and UTC hour, the counts the ranking needs: impressions, skips, quick skips (under a second), plays (`play-start`), holds (`hold-20s`), quick exits (`play-exit` with `swipeOutUnder5s`), replays, play seconds, returns, likes and un-likes, saves and un-saves, shares (not cancelled), challenges sent, opened, beaten, tied and missed, reports, and every event about the game.
- **`likes`, `saves`**: the current state, one row per user and game (the events stay the history). **`follows`**: one row per user and creator (for later; nothing uses it yet).
- **`reports`**: `id` (the device's random report id), `reporter` (the session's user; null if that user is deleted, the report stays), `game`, `reason` (the closed list of `REPORT_REASONS`), `note` (optional, at most 200 characters), `created_at` (the device's time), `received_at`, `status` (`open`, `upheld`, `dismissed`).
- Indexes for the expected reads: events by owner and by received time (the jobs), aggregates by hour, likes and saves by game, follows by creator, reports by game and status, the open review queue, published games newest first, games by status and creator, profiles by former guest id.
- Play history and friend challenges have NO tables yet: they stay on the device (`HistorySync` and `ChallengesSync` wait for step 24's accounts, which make cross-device history meaningful).

## Who can do what (row level security)

Every table has row level security on. Supabase gives an anonymous user the same `authenticated` role as any signed-in user; the JWT's `is_anonymous` claim tells them apart, and it matters in one place today (a profile's `kind`).

- **A request without a session** (`anon`) reads published games, and nothing else.
- **Any signed-in user, anonymous or not**:
  - reads published games;
  - makes its own profile row once (its own id; `kind` must match the session: an anonymous session makes `anon`), and reads only that row;
  - inserts events, which are always its own (the owner column is not writable), and reads back only its own;
  - inserts and deletes its own likes, saves and follows, and reads only its own;
  - inserts its own reports (always `open`), and reads back only its own.
- **Nobody** reads another user's events, reports, likes, saves, follows or profile through the API; no client updates or deletes an event or a report; no client writes `games` or `event_hourly`, and no client reads `event_hourly` (step 25's feed function will read it on the server); no client can call the job functions (the `private` schema is not exposed and not granted).

Checked by `supabase/tests/rls.sql` (39 checks, run in the dev project on 2026-11-18: all PASS) and by the live check below.

## How the app uses it

All in `apps/web/src/supabase/`:

- **`client.ts`**: the config rules above; the client (loaded with a dynamic import, its own chunk, only when configured; the session kept under `sap:auth`, a `sap:` key, so Settings' "Clear everything" removes it with the guest); event inserts go with `keepalive` so a batch sent at `pagehide` can finish (sent again without it if a browser refuses).
- **`session.ts`**: on start, an anonymous session for the guest (`signInAnonymously` once, then the stored one) and its profile row with `former_guest_id` = the guest id. The guest id stays the stable local id: the guest store's `upgrade()` is NOT called for an anonymous user (step 24 calls it when Google is linked to the same user). The mapping is kept on the device (`sap:cloud`), so a normal start costs no request. A stored session made for another guest is signed out and a new anonymous user is made (nothing links a rotated guest to the old one).
- **`sink.ts`**: the `EventSink` the tracker uses when Supabase is configured (`events/app.ts`; the dev sink otherwise). One insert per batch, ignoring ids already stored; any failure rejects and the flusher retries with its backoff; a row the table refuses for good (an event name newer than the table) is dropped rather than blocking the queue forever (`rows.ts`); a session problem resets the session.
- **`events/archive.ts`**: what the sink sent is copied to the device (`sap:sent`, the newest 600 of the names the results page reads), so the swipe-versus-grid results page (`/?results=1`) keeps working after the queue empties.
- **`reactionsSync.ts`**: likes and saves (`ReactionsSync`). Every toggle goes into a durable outbox on the device (`sap:outbox:reactions`) and leaves it only once stored. At start, the two-way merge: the outbox goes first (an un-like made offline wins over the server's copy), then games the server has and the device lacks are merged in (a fresh device is filled), and games only the device has are pushed. A change made while the merge reads the server wins. An un-like made on another device does not travel (no common base); the guest is one device until step 24.
- **`reportsSync.ts`**: the report queue (`ReportsSync`), keyed on the report id; the device drops what was stored, the note with it.
- **`cloud.ts`**: wires them (`appCloud()`, null when not configured) and `startCloud()`, which `main.tsx` calls after the first render: the session, the reactions' merge, the reports left queued. Offline it all waits on the device.

## The jobs (pg_cron)

- **`sap-event-hourly`** (`5 * * * *`, UTC): `private.aggregate_events_hourly()` counts the events RECEIVED since its last run (up to two minutes ago, so an insert still committing is not skipped) and adds them to their game and hour. Every event is counted exactly once; a late event (a phone that was offline) lands in the hour it happened (its own time, never later than when it was received, never more than 30 days before); app-level events are not aggregated; a malformed number in `data` cannot stop the job. Its watermark is in `private.job_state`.
- **`sap-event-retention`** (`17 3 * * *`): `private.delete_old_events()` deletes raw events received more than 14 days ago, never one the hourly job has not counted.
- **`sap-cron-history`** (`27 3 * * *`): keeps a week of `cron.job_run_details`.

Both functions are `security definer` with an empty `search_path` (every name schema-qualified), in the `private` schema, executable by no client role. `supabase/tests/aggregate.sql` checks them (8 checks, run on 2026-11-18: all PASS). To see the runs: `select * from cron.job_run_details order by start_time desc limit 20;`.

## Applying migrations

Now: the dashboard's SQL editor of the DEV project, one file at a time, in name order:

1. Open `https://supabase.com/dashboard/project/snlqgkthdmxovzfccoko/sql/new`.
2. Paste the whole file and Run. The editor warns about "destructive operations" (the `drop policy if exists` and `revoke` lines that make the file idempotent): choose Run query. A file that creates a table without row level security would get a second warning; none of these does.
3. Check: `select table_name from information_schema.tables where table_schema = 'public';`, the Table Editor (every table shows RLS enabled), `select jobname, schedule, active from cron.job;`.
4. Then run `supabase/tests/rls.sql` and `supabase/tests/aggregate.sql`: each ends with an error ON PURPOSE (it rolls the test back); the message must start with `PASS`.

Later: the Supabase CLI (`npx supabase link --project-ref <ref>` then `npx supabase db push`, which applies the files of `supabase/migrations/` not yet recorded) or the Supabase MCP server in `.mcp.json` (`apply_migration`) once it is signed in. The files applied by hand are not in the project's migration history table: before the first `db push`, mark them applied (`npx supabase migration repair --status applied 20261118130000 20261118130100 20261118130200 20261118130300`). A new change is always a NEW file with a later timestamp; never edit an applied one. The prod project gets the same files, in order.

## Tests

- Unit (hermetic, mocked client, `apps/web/src/test/supabase.ts`): `supabase/*.test.ts` (config, the absent-env path, the session, the sink with the flusher's retry, the reactions merge, the reports, `startCloud`, the schema lists) and `events/archive.test.ts`.
- SQL (by hand, in the dev project's SQL editor, after the migrations): `supabase/tests/rls.sql`, `supabase/tests/aggregate.sql`.
- Live: `npm run check:supabase` (not part of `npm test`): with only the publishable key of `apps/web/.env.local`, through the app's own session and sink code, it signs in anonymously, makes the profile row, inserts one event, sends it again (stored once), reads it back, reads `events` without a filter (its own row only), checks it can neither write games nor read the aggregates, and signs out. One PASS or FAIL line per check, never the key. Each run leaves one anonymous user, its profile and one event in the DEV project.

## Free-tier limits and the two rules

At the time of writing the free plan gives each project a 500 MB database, 5 GB of egress a month, 50,000 monthly active users (anonymous users count), two active projects per organization, and it PAUSES a project after a week without activity (check supabase.com/pricing before relying on a number).

1. **Raw events are aggregated hourly and kept about 14 days.** A million raw events is roughly 200 MB with their indexes; the free tier has 500 MB. Watch the size: `select pg_size_pretty(pg_total_relation_size('public.events'));`. If it grows past about 300 MB before launch, shorten the retention (`private.delete_old_events(interval '7 days')` in the schedule) or move to Pro.
2. **Keep the prod project alive weekly before launch, or move it to Pro.** A paused project does not answer: the app keeps everything queued on the device, but nothing ranks. Before launch someone opens the prod dashboard (or runs `npm run check:supabase` against prod) at least once a week; at launch prod moves to Pro.

## Open decisions for the owner

- **Captcha for anonymous sign-ins.** Supabase recommends it: anyone can create anonymous users with the publishable key (the default rate limit is 30 anonymous sign-ins an hour per IP). Turning it on (Cloudflare Turnstile or hCaptcha in Auth settings) needs a token from a captcha widget at `signInAnonymously({ options: { captchaToken } })`: a small client change and a visible or invisible widget. Not set up.
- **The prod project before launch.** Make it (free, then Pro at launch), apply the four migrations in order, turn on anonymous sign-ins, and give the production build its URL and publishable key.
- **Old anonymous users.** Every guest that ever opened the app (and every "Clear everything") leaves an anonymous user; a periodic clean-up of users inactive for, say, 30 days (deleting them deletes their profile, events, likes, saves and follows; their reports stay without a reporter) keeps the auth table and the MAU count small. Needs a server job with admin rights (an Edge Function with the service role, set up by the owner) or the dashboard.
- **How long a report's note is kept** after review (step 33; `docs/safety.md`).
