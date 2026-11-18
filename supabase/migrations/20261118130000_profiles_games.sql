-- Step 23 (b8nb7q2): profiles and the games catalog mirror. See docs/supabase.md.
--
-- Idempotent: tables and indexes are created only when missing, grants are reset and policies are
-- dropped and recreated, so running the file again changes nothing. Applied through the dashboard's
-- SQL editor in step 23 (the Supabase CLI or MCP later: the file name is the migration version).
--
-- Roles: "anon" is a request without a session; "authenticated" is any signed-in user, and that
-- includes ANONYMOUS users (Supabase anonymous sign-ins: the JWT says "is_anonymous: true"). Every
-- table below has row level security on; a client gets only the grants and policies written here.

-- The schema for server-side jobs and their bookkeeping. Not exposed by the Data API.
create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- profiles: one row per auth user, nothing personal. "former_guest_id" is the device's random
-- guest id ("sap:guest", the "who" of its events) when the row was made: the mapping from the
-- local guest to the auth user. "kind" is "anon" for an anonymous user, "account" once step 24
-- links a real sign-in (Google) to it.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  former_guest_id text check (former_guest_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  kind text not null default 'anon' check (kind in ('anon', 'account'))
);

comment on table public.profiles is 'One row per auth user (anonymous or not). No personal data: the id, when it was made, the device guest id it maps to, and its kind.';
comment on column public.profiles.former_guest_id is 'The device guest id (sap:guest) this user was made for: the who of its events.';

-- Step 24 merges a guest's rows by its former guest id.
create index if not exists profiles_former_guest_id_idx on public.profiles (former_guest_id);

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, former_guest_id, kind) on table public.profiles to authenticated;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

-- A user makes its own row once; the kind must match the session (an anonymous JWT makes "anon").
-- No update or delete from clients: step 24 adds what the upgrade to "account" needs.
drop policy if exists "profiles: create own" on public.profiles;
create policy "profiles: create own" on public.profiles
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and kind = case
      when coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then 'anon'
      else 'account'
    end
  );

-- ---------------------------------------------------------------------------------------------
-- games: the catalog mirror. An engine game carries its JSON definition (5 to 50 KB); a submitted
-- or licensed game carries the path of its build on the game origin. Written by server jobs and
-- the review tools only (no client write grant); everyone reads the published ones.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.games (
  id text primary key check (id ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  source text not null check (source in ('engine', 'submitted', 'licensed')),
  template text not null check (template ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  title text not null check (char_length(title) between 1 and 80),
  creator text not null check (char_length(creator) between 1 and 80),
  category text not null check (category in ('timing', 'runner', 'physics')),
  moods text[] not null default '{}' check (
    cardinality(moods) <= 3
    and moods <@ array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly']::text[]
  ),
  length text not null check (length in ('short', 'medium')),
  definition jsonb check (
    definition is null
    or (jsonb_typeof(definition) = 'object' and octet_length(definition::text) <= 65536)
  ),
  build_url text check (build_url is null or build_url ~ '^/[A-Za-z0-9][A-Za-z0-9_./-]*$'),
  preview jsonb check (preview is null or jsonb_typeof(preview) = 'object'),
  handle_mode boolean not null default false,
  status text not null default 'review' check (status in ('published', 'hidden', 'review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint games_engine_has_definition check ((source = 'engine') = (definition is not null)),
  constraint games_build_has_url check ((source = 'engine') = (build_url is null))
);

comment on table public.games is 'The catalog mirror: engine games with their JSON definition, third-party games with their build path. Clients read published rows only.';

-- The feed reads the published games, newest first; step 33 filters by status; follows by creator.
create index if not exists games_published_created_idx on public.games (created_at desc) where status = 'published';
create index if not exists games_status_idx on public.games (status);
create index if not exists games_creator_idx on public.games (creator);

alter table public.games enable row level security;

revoke all on table public.games from anon, authenticated;
grant select on table public.games to anon, authenticated;

drop policy if exists "games: read published" on public.games;
create policy "games: read published" on public.games
  for select to anon, authenticated
  using (status = 'published');
