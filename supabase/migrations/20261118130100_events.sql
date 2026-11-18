-- Step 23 (b8nb7q2): raw events and their hourly aggregates. See docs/supabase.md and docs/events.md.
--
-- Idempotent (see the first migration). Needs 20261118130000_profiles_games.sql.
--
-- Raw events are insert-only for clients, one row per event of the closed schema of
-- packages/shared/src/events.ts (the envelope as columns, "data" as jsonb), keyed on the event's
-- random id so a batch sent twice is stored once (the web sink inserts with ON CONFLICT DO NOTHING).
-- They are aggregated hourly into event_hourly and deleted after about 14 days (the jobs migration):
-- a million raw events is roughly 200 MB and the free tier has 500 MB.

create table if not exists public.events (
  -- The envelope's random id (12 base64url characters today; the validator allows 8 to 32).
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,32}$'),
  -- The verified owner: always the session's user (clients cannot write this column).
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  v smallint not null check (v = 1),
  -- When it happened, by the device clock.
  at timestamptz not null,
  -- When the server stored it (clients cannot write this column): the jobs work on it.
  received_at timestamptz not null default now(),
  -- What the device says: the guest id (profiles.former_guest_id), the account id after step 24.
  who text not null check (who ~ '^[A-Za-z0-9_-]{1,64}$'),
  session text not null check (session ~ '^[A-Za-z0-9_-]{4,32}$'),
  game text check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  template text check (template ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  -- EVENT_NAMES, closed: a new name needs a migration (apps/web/src/supabase/schema.test.ts checks the list).
  name text not null check (name in (
    'app-open', 'welcome-play', 'feed-order', 'variant', 'taste', 'impression', 'preview-watch',
    'skip', 'play-start', 'hold-20s', 'score', 'play-exit', 'replay', 'return', 'like', 'save',
    'share', 'challenge', 'best', 'report', 'settings', 'ad'
  )),
  -- The payload: an object of at most EVENT_MAX_BYTES (300) in its text form.
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 300)
);

comment on table public.events is 'Raw events (docs/events.md), insert-only for clients, aggregated hourly into event_hourly and kept about 14 days.';
comment on column public.events.user_id is 'The session user who stored it (verified). who is what the device says.';

-- Each user's own rows (the read-own policy, the cascade from profiles); the jobs' time windows.
create index if not exists events_user_id_idx on public.events (user_id);
create index if not exists events_received_at_idx on public.events (received_at);

alter table public.events enable row level security;

revoke all on table public.events from anon, authenticated;
grant select on table public.events to authenticated;
-- The envelope only: user_id and received_at always take their defaults.
grant insert (id, v, at, who, session, game, template, name, data) on table public.events to authenticated;

drop policy if exists "events: read own" on public.events;
create policy "events: read own" on public.events
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "events: insert own" on public.events;
create policy "events: insert own" on public.events
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- event_hourly: per game and hour (UTC, by the event's own time, never later than when it was
-- received), the counts the ranking of step 25 needs. Filled by private.aggregate_events_hourly()
-- only; no client reads or writes it (step 25's feed function reads it on the server).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.event_hourly (
  game text not null,
  hour timestamptz not null,
  impressions integer not null default 0,
  skips integer not null default 0,
  -- skip with under1s: the strong no of a flick past
  quick_skips integer not null default 0,
  -- play-start
  plays integer not null default 0,
  -- hold-20s: the run reached 20 s of play
  holds integer not null default 0,
  -- play-exit with swipeOutUnder5s
  quick_exits integer not null default 0,
  replays integer not null default 0,
  -- the sum of play-exit secondsPlayed
  play_seconds numeric(14, 1) not null default 0,
  returns integer not null default 0,
  likes integer not null default 0,
  unlikes integer not null default 0,
  saves integer not null default 0,
  unsaves integer not null default 0,
  -- share not cancelled
  shares integer not null default 0,
  challenges_sent integer not null default 0,
  challenges_opened integer not null default 0,
  challenge_beats integer not null default 0,
  challenge_ties integer not null default 0,
  challenge_misses integer not null default 0,
  reports integer not null default 0,
  -- every event about the game in that hour
  events integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game, hour)
);

comment on table public.event_hourly is 'Hourly counts per game for the ranking (step 25). Written by private.aggregate_events_hourly() only.';

-- Step 25 reads every game over a recent window.
create index if not exists event_hourly_hour_idx on public.event_hourly (hour);

alter table public.event_hourly enable row level security;
revoke all on table public.event_hourly from anon, authenticated;
