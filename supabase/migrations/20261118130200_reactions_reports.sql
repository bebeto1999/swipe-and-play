-- Step 23 (b8nb7q2): likes, saves, creator follows and reports. See docs/supabase.md.
--
-- Idempotent (see the first migration). Needs 20261118130000_profiles_games.sql.
--
-- likes and saves hold the CURRENT state per user and game (the like and save events are the
-- history): the web app's ReactionsSync inserts an "on" (ON CONFLICT DO NOTHING) and deletes an off.
-- Game ids are not foreign keys: the games mirror is filled by a later job, and a like must not
-- wait for it.

create table if not exists public.likes (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, game)
);

create table if not exists public.saves (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, game)
);

-- Creator follows (for later: no client code uses it yet). "creator" is the catalog's creator name
-- until creator accounts exist.
create table if not exists public.follows (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  creator text not null check (char_length(creator) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, creator)
);

comment on table public.likes is 'Current likes per user and game (the like events are the history).';
comment on table public.saves is 'Current saves per user and game (the save events are the history).';
comment on table public.follows is 'Creator follows per user (later steps).';

-- Per-game and per-creator counts on the server (the primary keys already serve per-user reads).
create index if not exists likes_game_idx on public.likes (game);
create index if not exists saves_game_idx on public.saves (game);
create index if not exists follows_creator_idx on public.follows (creator);

alter table public.likes enable row level security;
alter table public.saves enable row level security;
alter table public.follows enable row level security;

revoke all on table public.likes, public.saves, public.follows from anon, authenticated;
grant select, delete on table public.likes, public.saves, public.follows to authenticated;
grant insert (game, created_at) on table public.likes, public.saves to authenticated;
grant insert (creator, created_at) on table public.follows to authenticated;

drop policy if exists "likes: read own" on public.likes;
create policy "likes: read own" on public.likes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "likes: insert own" on public.likes;
create policy "likes: insert own" on public.likes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "likes: delete own" on public.likes;
create policy "likes: delete own" on public.likes for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "saves: read own" on public.saves;
create policy "saves: read own" on public.saves for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "saves: insert own" on public.saves;
create policy "saves: insert own" on public.saves for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "saves: delete own" on public.saves;
create policy "saves: delete own" on public.saves for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "follows: read own" on public.follows;
create policy "follows: read own" on public.follows for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "follows: insert own" on public.follows;
create policy "follows: insert own" on public.follows for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "follows: delete own" on public.follows;
create policy "follows: delete own" on public.follows for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- reports: what the report sheet queued on a device (moderation/reports.ts), keyed on the report's
-- random id so a resent queue is stored once. The optional note is free text from a player who
-- may be a minor: only the reporter can read it back through the API; the review (step 33) works
-- on the server. A report outlives its reporter's deletion (the reporter becomes null).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.reports (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,32}$'),
  reporter uuid default auth.uid() references public.profiles (id) on delete set null,
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  -- REPORT_REASONS, closed (apps/web/src/supabase/schema.test.ts checks the list).
  reason text not null check (reason in ('broken', 'scary', 'hateful', 'sexual', 'copied', 'other')),
  note text check (note is null or char_length(note) between 1 and 200),
  -- When the player reported it (the device clock).
  created_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'upheld', 'dismissed'))
);

comment on table public.reports is 'Player reports (step 32 sheet, step 33 review). Clients insert their own and read only their own.';

-- Step 33: a game's open reports (pull on first report), the review queue oldest first.
create index if not exists reports_game_status_idx on public.reports (game, status);
create index if not exists reports_open_queue_idx on public.reports (received_at) where status = 'open';
create index if not exists reports_reporter_idx on public.reports (reporter);

alter table public.reports enable row level security;

revoke all on table public.reports from anon, authenticated;
grant select on table public.reports to authenticated;
grant insert (id, game, reason, note, created_at) on table public.reports to authenticated;

drop policy if exists "reports: read own" on public.reports;
create policy "reports: read own" on public.reports
  for select to authenticated
  using (reporter = (select auth.uid()));

drop policy if exists "reports: insert own" on public.reports;
create policy "reports: insert own" on public.reports
  for insert to authenticated
  with check (reporter = (select auth.uid()) and status = 'open');
