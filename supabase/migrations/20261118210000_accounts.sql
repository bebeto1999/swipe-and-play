-- Step 24 (uk5ydpn): accounts. See docs/supabase.md "Accounts" and docs/safety.md "Accounts and age".
--
-- Idempotent (see the first migration). Needs every earlier migration.
--
-- A guest already has an ANONYMOUS Supabase user (step 23). "Continue with Google" links a Google
-- identity to that same user (supabase-js linkIdentity, "Allow manual linking" on), so the user id,
-- and every event, like, save, report and profile row under it, stays. Linking flips the user's
-- is_anonymous to false; this file only has to let the profile follow, and to give an account what a
-- guest keeps on its device. In this file:
--   1. profiles.age_band ('teen' = 13 to 15, 'adult' = 16 and over; the only age fact kept, never a
--      birthdate; under 13 makes no account and stores nothing) and profiles.deleted_at. A user may
--      UPDATE its own row, and only kind, age_band and deleted_at: kind must match the session (an
--      anonymous JWT cannot claim "account": the is_anonymous claim, as the insert policy does),
--      deleted_at can only be cleared (delete_my_data sets it), and a trigger keeps a teen band teen
--      against clients (only the owner, in the SQL editor, lifts it).
--   2. play_history and challenges: the profile's played games, bests and challenges for ACCOUNTS.
--      A guest's stay on its device (step 30's promise: "kept on this device until you sign in"): a
--      user reads and deletes only its own rows and an anonymous session writes none. Written through
--      public.push_history and public.push_challenges, upserts that keep the larger numbers (the
--      earlier first play, the later last, the larger counts, the higher best), so a resend is
--      harmless and two devices of one account never undo each other.
--   3. public.delete_my_data(): every row of the caller in every user table goes (events, likes,
--      saves, follows, play history, challenges, the taste profile); its reports stay for the review
--      WITHOUT a reporter and without the note (the step 23 rule for a deleted user); the profile is
--      marked deleted (deleted_at) and keeps no guest id and no age band. Deleting the auth user
--      itself needs an admin key: the owner's manual step in docs/safety.md.
--
-- Every UPDATE and DELETE below is qualified with WHERE: API requests run under pg_safeupdate.

-- ---------------------------------------------------------------------------------------------
-- 1. profiles: the age band, the deletion mark, the update rule.
-- ---------------------------------------------------------------------------------------------

alter table public.profiles add column if not exists age_band text;
alter table public.profiles add column if not exists deleted_at timestamptz;

alter table public.profiles drop constraint if exists profiles_age_band_check;
alter table public.profiles add constraint profiles_age_band_check check (age_band is null or age_band in ('teen', 'adult'));

comment on column public.profiles.age_band is 'Step 24: the age bracket the player gave before linking an account: teen (13 to 15) or adult (16 and over). Never a birthdate; under 13 makes no account.';
comment on column public.profiles.deleted_at is 'Step 24: when the player ran delete_my_data(). The auth user itself is deleted by the owner (docs/safety.md).';

-- The grants of step 23 (select; insert of id, former_guest_id, kind) stay; clients may update three columns.
revoke update on table public.profiles from anon, authenticated;
grant update (kind, age_band, deleted_at) on table public.profiles to authenticated;

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and deleted_at is null
    and kind = case
      when coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then 'anon'
      else 'account'
    end
  );

-- A client cannot lift a teen band (the creator limits of steps 36 and 37 rest on it). The owner can,
-- in the SQL editor, and delete_my_data (which runs as its owner) clears it.
create or replace function private.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.age_band = 'teen' and new.age_band is distinct from 'teen' and current_user in ('anon', 'authenticated') then
    raise exception 'profiles: a teen age band stays teen' using errcode = 'check_violation';
  end if;
  return new;
end
$$;

revoke all on function private.guard_profile() from public, anon, authenticated;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile();

-- ---------------------------------------------------------------------------------------------
-- 2. play_history and challenges: an account's games, bests and challenges.
-- ---------------------------------------------------------------------------------------------

create table if not exists public.play_history (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  first_at timestamptz not null,
  last_at timestamptz not null,
  plays integer not null check (plays >= 0),
  -- Time played over every finished run, pauses excluded, in seconds.
  seconds double precision not null check (seconds >= 0),
  best_score double precision,
  best_at timestamptz,
  best_held boolean not null default false,
  -- The game sent a live score (step 31: its bests can be friend challenges).
  scored boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, game),
  constraint play_history_best_has_time check ((best_score is null) = (best_at is null))
);

create table if not exists public.challenges (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('sent', 'received')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,32}$'),
  game text not null check (game ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  target bigint not null check (abs(target) <= 1000000000),
  -- Sent: when it was made. Received: when it was first opened.
  at timestamptz not null,
  -- Received only: when the friend made it.
  issued_at timestamptz,
  tries integer not null default 0 check (tries >= 0),
  best double precision,
  last_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

comment on table public.play_history is 'Step 24: an account''s played games and personal bests (a guest''s stay on its device). Written through push_history.';
comment on table public.challenges is 'Step 24: an account''s friend challenges, sent and received (a guest''s stay on its device). Written through push_challenges.';

alter table public.play_history enable row level security;
alter table public.challenges enable row level security;

revoke all on table public.play_history, public.challenges from anon, authenticated;
grant select, delete on table public.play_history, public.challenges to authenticated;
grant insert (game, first_at, last_at, plays, seconds, best_score, best_at, best_held, scored) on table public.play_history to authenticated;
grant update (first_at, last_at, plays, seconds, best_score, best_at, best_held, scored, updated_at) on table public.play_history to authenticated;
grant insert (kind, id, game, target, at, issued_at, tries, best, last_at) on table public.challenges to authenticated;
grant update (at, issued_at, tries, best, last_at, updated_at) on table public.challenges to authenticated;

drop policy if exists "play_history: read own" on public.play_history;
create policy "play_history: read own" on public.play_history for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "play_history: insert own, accounts only" on public.play_history;
create policy "play_history: insert own, accounts only" on public.play_history for insert to authenticated
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));
drop policy if exists "play_history: update own, accounts only" on public.play_history;
create policy "play_history: update own, accounts only" on public.play_history for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));
drop policy if exists "play_history: delete own" on public.play_history;
create policy "play_history: delete own" on public.play_history for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "challenges: read own" on public.challenges;
create policy "challenges: read own" on public.challenges for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "challenges: insert own, accounts only" on public.challenges;
create policy "challenges: insert own, accounts only" on public.challenges for insert to authenticated
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));
drop policy if exists "challenges: update own, accounts only" on public.challenges;
create policy "challenges: update own, accounts only" on public.challenges for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));
drop policy if exists "challenges: delete own" on public.challenges;
create policy "challenges: delete own" on public.challenges for delete to authenticated using (user_id = (select auth.uid()));

-- The device's records, as the web app's HistorySync sends them (profile/history.ts PlayRecord: times
-- in epoch ms). Runs as the caller, so the policies above decide: an anonymous session is refused.
create or replace function public.push_history(p_records jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_records is null or jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then
    raise exception 'push_history takes an array of at most 200 records' using errcode = '22023';
  end if;
  insert into public.play_history as h (game, first_at, last_at, plays, seconds, best_score, best_at, best_held, scored)
  select distinct on (r.game)
    r.game,
    to_timestamp(r.first_ms / 1000.0),
    to_timestamp(r.last_ms / 1000.0),
    r.plays,
    r.seconds,
    r.best_score,
    case when r.best_score is null then null else to_timestamp(coalesce(r.best_ms, r.last_ms) / 1000.0) end,
    r.best_score is not null and coalesce(r.best_held, false),
    coalesce(r.scored, false)
  from jsonb_to_recordset(p_records) as r(game text, first_ms double precision, last_ms double precision, plays integer, seconds double precision, best_score double precision, best_ms double precision, best_held boolean, scored boolean)
  order by r.game, r.last_ms desc
  on conflict (user_id, game) do update set
    first_at = least(h.first_at, excluded.first_at),
    last_at = greatest(h.last_at, excluded.last_at),
    plays = greatest(h.plays, excluded.plays),
    seconds = greatest(h.seconds, excluded.seconds),
    best_score = case when excluded.best_score is not null and (h.best_score is null or excluded.best_score > h.best_score) then excluded.best_score else h.best_score end,
    best_at = case when excluded.best_score is not null and (h.best_score is null or excluded.best_score > h.best_score) then excluded.best_at else h.best_at end,
    best_held = case when excluded.best_score is not null and (h.best_score is null or excluded.best_score > h.best_score) then excluded.best_held else h.best_held end,
    scored = h.scored or excluded.scored,
    updated_at = now();
  get diagnostics v_rows = row_count;
  return v_rows;
end
$$;

-- The device's challenges (social/challenges.ts ChallengeRecord: times in epoch ms), the same way.
create or replace function public.push_challenges(p_records jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_records is null or jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then
    raise exception 'push_challenges takes an array of at most 200 records' using errcode = '22023';
  end if;
  insert into public.challenges as c (kind, id, game, target, at, issued_at, tries, best, last_at)
  select distinct on (r.kind, r.id)
    r.kind,
    r.id,
    r.game,
    r.target,
    to_timestamp(r.at_ms / 1000.0),
    case when r.issued_ms is null then null else to_timestamp(r.issued_ms / 1000.0) end,
    coalesce(r.tries, 0),
    r.best,
    case when r.last_ms is null then null else to_timestamp(r.last_ms / 1000.0) end
  from jsonb_to_recordset(p_records) as r(kind text, id text, game text, target bigint, at_ms double precision, issued_ms double precision, tries integer, best double precision, last_ms double precision)
  order by r.kind, r.id, r.tries desc
  on conflict (user_id, kind, id) do update set
    at = least(c.at, excluded.at),
    issued_at = coalesce(c.issued_at, excluded.issued_at),
    tries = greatest(c.tries, excluded.tries),
    best = greatest(c.best, excluded.best),
    last_at = greatest(c.last_at, excluded.last_at),
    updated_at = now();
  get diagnostics v_rows = row_count;
  return v_rows;
end
$$;

revoke all on function public.push_history(jsonb) from public, anon;
grant execute on function public.push_history(jsonb) to authenticated;
revoke all on function public.push_challenges(jsonb) from public, anon;
grant execute on function public.push_challenges(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Delete my data.
-- ---------------------------------------------------------------------------------------------

-- The caller's rows go from every user table; reports stay for the review without a reporter or a
-- note; the profile is marked deleted. Returns what went, per table. The app then signs the device
-- out; the auth user is deleted by the owner (an admin key: docs/safety.md "Delete my data").
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_reports integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
