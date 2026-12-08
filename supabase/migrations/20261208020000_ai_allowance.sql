-- The merge with the mMiner engine (docs/merge-mminer.md step 6; the owner's decisions of 2026-12-08: "everything is free"
-- on the platform side, the AI game maker runs on the owner's own Anthropic key, billed per use, and only signed-in accounts
-- make games). The AI function (apps/api/src/ai.ts, POST /api/ai/v1/messages) RESERVES each request's max_tokens on the
-- day BEFORE it sends anything to Anthropic: an account's share and the whole app's, so one account, or many new ones,
-- cannot run up the owner's bill. When the answer has streamed to its end, the function SETTLES the request with what it
-- really used (the answer's own usage: its output tokens, plus its input weighed at the input's price), so a build is
-- charged what it cost, not its cap. A request that is never settled (the stream cut, the function stopped) keeps its whole
-- reservation. An account has at most a few requests open at once, so a burst of requests cannot slip past the day's count
-- before they are settled. Days are UTC.
--
-- NOT APPLIED: it goes up with the merge's deploy, with the owner (docs/merge-mminer.md step 10).

create table if not exists private.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  tokens bigint not null default 0 check (tokens >= 0),
  primary key (user_id, day)
);

alter table private.ai_usage enable row level security;
revoke all on table private.ai_usage from public, anon, authenticated;
create index if not exists ai_usage_day_idx on private.ai_usage (day);

comment on table private.ai_usage is 'The merge (2026-12-08): the AI game maker''s tokens per account and UTC day: reserved by max_tokens before a request, settled to its real use after. No client reads it.';

-- The requests reserved and not settled yet: the ticket the AI function settles with.
create table if not exists private.ai_open (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  tokens integer not null check (tokens > 0),
  at timestamptz not null default now()
);

alter table private.ai_open enable row level security;
revoke all on table private.ai_open from public, anon, authenticated;
create index if not exists ai_open_user_idx on private.ai_open (user_id, at);

comment on table private.ai_open is 'The merge (2026-12-08): the AI game maker''s requests reserved and not settled yet (a ticket each). No client reads it.';

-- The allowance's knobs. Replace the function to change one (the owner's money: 100,000 tokens is one request's cap).
create or replace function private.ai_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'tokens_per_account_day' then 300000   -- an account's day, settled: several builds (a build reserves 100,000 at a time)
    when 'tokens_all_day' then 3000000          -- the whole app's day, whatever the number of accounts
    when 'tokens_per_request' then 100000       -- the most one request may reserve (the studio's build and review)
    when 'tokens_per_answer' then 1000000       -- the most one settled answer may count (a 1M-token input weighs 200,000)
    when 'open_per_account' then 4              -- an account's requests reserved and not settled yet, at once
    when 'open_minutes' then 60                 -- after this a request that was never settled stops counting as open (its reservation stays)
  end;
  if v is null then
    raise exception 'ai_setting: no setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

revoke all on function private.ai_setting(text) from public, anon, authenticated;
comment on function private.ai_setting(text) is 'The merge (2026-12-08): the AI game maker''s daily allowance (per account, for the whole app, per request, per answer, open at once). Replace the function to change one.';

-- Reserves p_tokens on the caller's day, or refuses: only the AI function (the service secret), only a signed-in account
-- (not a guest, not deleted; accounts are 13 and over), at most open_per_account requests open at once, at most
-- tokens_per_request a request, tokens_per_account_day an account and tokens_all_day for everyone. One take at a time for
-- the whole app, so two at once cannot both slip under a limit. Answers {tokens, left, day, ticket}: the caller's day so
-- far, what is left of it, the day, and the ticket that settles this request.
create or replace function public.take_ai_tokens(p_secret text, p_tokens integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_day date := (pg_catalog.now() at time zone 'utc')::date;
  v_per bigint := private.ai_setting('tokens_per_account_day')::bigint;
  v_all_cap bigint := private.ai_setting('tokens_all_day')::bigint;
  v_open_cap integer := private.ai_setting('open_per_account')::integer;
  v_open integer;
  v_mine bigint;
  v_all bigint;
  v_ticket uuid;
begin
  if v_user is null then
    raise exception 'take_ai_tokens needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'take_ai_tokens: only the AI function takes tokens' using errcode = '42501';
  end if;
  if v_anonymous or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    raise exception 'take_ai_tokens: the AI game maker is for signed-in accounts' using errcode = '42501';
  end if;
  if p_tokens is null or p_tokens < 1 or p_tokens > private.ai_setting('tokens_per_request')::integer then
    raise exception 'take_ai_tokens: tokens (1 to %)', private.ai_setting('tokens_per_request')::integer using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.take_ai_tokens', 0));
  -- A request never settled stops counting as open after open_minutes; its reservation stays on its day.
  delete from private.ai_open o
  where o.user_id = v_user and o.at < pg_catalog.now() - pg_catalog.make_interval(mins => private.ai_setting('open_minutes')::integer);
  select count(*) into v_open from private.ai_open o where o.user_id = v_user;
  if v_open >= v_open_cap then
    raise exception 'ai busy: at most % AI requests at a time per account', v_open_cap
      using errcode = 'check_violation', constraint = 'ai_open_limit',
        hint = 'Nothing was sent; try again when one has finished.';
  end if;
  select coalesce(sum(u.tokens), 0) into v_all from private.ai_usage u where u.day = v_day;
  select coalesce(sum(u.tokens), 0) into v_mine from private.ai_usage u where u.day = v_day and u.user_id = v_user;
  if v_mine + p_tokens > v_per then
    raise exception 'ai limit: at most % tokens a day per account', v_per
      using errcode = 'check_violation', constraint = 'ai_account_daily_limit',
        hint = 'Nothing was sent; the AI game maker is back tomorrow (UTC).';
  end if;
  if v_all + p_tokens > v_all_cap then
    raise exception 'ai limit: the app''s AI tokens for the day are used up'
      using errcode = 'check_violation', constraint = 'ai_daily_limit',
        hint = 'Nothing was sent; the AI game maker is back tomorrow (UTC).';
  end if;
  insert into private.ai_usage as u (user_id, day, calls, tokens)
  values (v_user, v_day, 1, p_tokens)
  on conflict (user_id, day) do update set calls = u.calls + 1, tokens = u.tokens + excluded.tokens;
  insert into private.ai_open (user_id, day, tokens) values (v_user, v_day, p_tokens) returning id into v_ticket;
  return jsonb_build_object('tokens', v_mine + p_tokens, 'left', v_per - v_mine - p_tokens, 'day', v_day, 'ticket', v_ticket);
end;
$$;

comment on function public.take_ai_tokens(text, integer) is 'The merge (2026-12-08): the AI function reserves a request''s max_tokens on the calling account''s UTC day before it sends it; refused without the service''s secret, for a guest, with too many requests open, over the account''s or the app''s day.';

revoke all on function public.take_ai_tokens(text, integer) from public, anon;
grant execute on function public.take_ai_tokens(text, integer) to authenticated;

-- Settles a request once its answer has streamed: its reservation is replaced by p_used, what the answer really used (the
-- AI function reads the answer's usage). Only the AI function (the service secret). It needs no session: the player's
-- token may have run out during a long answer, so the ticket names the request (a random id only the function was given).
-- A ticket settles once; an unknown or settled one answers {settled: false}. Answers {settled, reserved, used, tokens}.
create or replace function public.settle_ai_tokens(p_secret text, p_ticket uuid, p_used integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_day date;
  v_reserved integer;
  v_tokens bigint;
begin
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'settle_ai_tokens: only the AI function settles a request' using errcode = '42501';
  end if;
  if p_ticket is null or p_used is null or p_used < 0 or p_used > private.ai_setting('tokens_per_answer')::integer then
    raise exception 'settle_ai_tokens: a ticket and the tokens used (0 to %)', private.ai_setting('tokens_per_answer')::integer using errcode = '22023';
  end if;
  delete from private.ai_open o where o.id = p_ticket returning o.user_id, o.day, o.tokens into v_user, v_day, v_reserved;
  if not found then
    return jsonb_build_object('settled', false);
  end if;
  update private.ai_usage u set tokens = greatest(u.tokens - v_reserved + p_used, 0)
  where u.user_id = v_user and u.day = v_day
  returning u.tokens into v_tokens;
  return jsonb_build_object('settled', true, 'reserved', v_reserved, 'used', p_used, 'tokens', v_tokens);
end;
$$;

comment on function public.settle_ai_tokens(text, uuid, integer) is 'The merge (2026-12-08): the AI function replaces a request''s reservation with what its answer really used, once, by the ticket take_ai_tokens gave; refused without the service''s secret.';

revoke all on function public.settle_ai_tokens(text, uuid, integer) from public;
grant execute on function public.settle_ai_tokens(text, uuid, integer) to anon, authenticated;

-- What is left of the calling account's UTC day (the studio shows it; /api/ai/health and every AI answer carry it as
-- x-ai-left). Requests still streaming count at their reservation. Reads only the caller's own row; a guest or a deleted
-- account has nothing to read. Answers {left, day}.
create or replace function public.ai_tokens_left()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_day date := (pg_catalog.now() at time zone 'utc')::date;
  v_mine bigint;
begin
  if v_user is null or v_anonymous or not exists (select 1 from public.profiles p where p.id = v_user and p.kind = 'account' and p.deleted_at is null) then
    raise exception 'ai_tokens_left: the AI game maker is for signed-in accounts' using errcode = '42501';
  end if;
  select coalesce(sum(u.tokens), 0) into v_mine from private.ai_usage u where u.day = v_day and u.user_id = v_user;
  return jsonb_build_object('left', greatest(private.ai_setting('tokens_per_account_day')::bigint - v_mine, 0), 'day', v_day);
end;
$$;

comment on function public.ai_tokens_left() is 'The merge (2026-12-08): the AI game maker''s tokens left today (UTC) for the calling account.';

revoke all on function public.ai_tokens_left() from public, anon;
grant execute on function public.ai_tokens_left() to authenticated;
