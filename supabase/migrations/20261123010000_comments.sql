-- v1.1 step 6 (soctap): real text comments, only between signed-in accounts of 16 and over. See
-- docs/safety.md "Comments" and docs/supabase.md "Comments".
--
-- The owner's rule: a child never sees a comment. Comments are read and written only by ACCOUNTS (never
-- an anonymous session) whose profile says adult; guests and teens get zero rows (never an error that
-- tells them something exists). Comments are off on a game whose creator is not an adult (a kid's game
-- would collect talk the kid can neither see nor moderate); the house account's games are open.
--
-- A comment is written only by the web origin's function (POST /api/comments, apps/api), which verifies
-- the caller, opens the attempt here (the daily limit, BEFORE any filter runs), runs the filter (a word
-- list, patterns for links, emails, phone numbers and other apps' handles, then a Workers AI model; fail
-- closed) and closes it: passed, the body is stored and shown; refused or failed, the body is never stored.
-- Both calls carry the CALLER'S token (auth.uid() is the author) and the web functions' service secret
-- (step 37's: Supabase keeps only its SHA-256, private.photo_check_secrets).
--
--   1. private.moderation_setting + comments_per_day (30), comment_reports_per_day (10).
--   2. public.comments: one row per attempt; clients read only visible comments, only as an adult account,
--      only on open games (row level security), and only the public columns (no author id, no verdict).
--   3. private.comment_account, private.comments_on, public.comment_visible: the rules, in one place.
--   4. public.open_comment, public.close_comment (the service secret), public.delete_comment (the service
--      secret: the author, or the game's creator).
--   5. public.comment_reports, public.report_comment: the first report hides a comment pending review;
--      private.comment_log, private.comment_review_queue, private.restore_comment, private.remove_comment.
--   6. public.comment_counts: per game whether comments are open, and (from 20 plays) the comment and
--      share counts, for adult accounts only.
--   7. A profile's new handle or avatar reaches its comments (a trigger).
--   8. public.delete_my_data(): v1.1 step 3's, plus the caller's comments (its reports lose the reporter).
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The knobs: steps 33, 35, 37 and 41's, unchanged, and the two daily comment limits.
-- ---------------------------------------------------------------------------------------------
create or replace function private.moderation_setting(p_name text)
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  v double precision;
begin
  v := case p_name
    when 'pull_threshold' then 1          -- open reports from different players that pull a published game into review (the board: the first)
    when 'pull_threshold_proven' then 1   -- the same for a proven game: an owner decision to raise it (2 or 3) so one account cannot pull a hit
    when 'reports_per_day' then 10        -- reports one player may file in 24 hours; the next one is refused
    when 'submits_per_day' then 10        -- step 35: games one player may send for review in 24 hours; the next one is refused
    when 'photo_checks_per_day' then 20   -- step 37: pictures one player may have screened in 24 hours (each costs a model call); the next one is refused
    when 'build_submits_per_day' then 3   -- step 41: zipped builds one account may upload in 24 hours (up to 15 MB each); the next one is refused
    when 'comments_per_day' then 30       -- v1.1 step 6: comments one account may post in 24 hours (refused ones count: each costs a filter run)
    when 'comment_reports_per_day' then 10 -- v1.1 step 6: comment reports one account may file in 24 hours
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41 and v1.1 step 6): the pull threshold, the threshold for proven games, the daily report, submission, picture-check, build-upload, comment and comment-report limits. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The comments.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  game_id text not null references public.games (id) on delete cascade,
  author uuid not null references public.profiles (id) on delete cascade,
  author_handle text check (author_handle is null or author_handle ~ '^[a-z0-9_]{3,20}$'),
  author_avatar text,
  body text check (body is null or (char_length(body) between 1 and 300 and body = btrim(body))),
  created_at timestamptz not null default now(),
  status text not null default 'hidden' check (status in ('visible', 'hidden', 'deleted')),
  verdict text not null default 'pending' check (verdict in ('pending', 'passed', 'refused', 'error')),
  flags text[] not null default '{}' check (flags <@ array['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain']::text[]),
  model text check (model is null or char_length(model) <= 100),
  checked_at timestamptz,
  deleted_by text check (deleted_by is null or deleted_by in ('author', 'creator', 'review')),
  deleted_at timestamptz,
  constraint comments_shown_passed check (status <> 'visible' or (verdict = 'passed' and body is not null)),
  constraint comments_body_passed check (body is null or verdict = 'passed')
);

comment on table public.comments is 'v1.1 step 6: one row per comment attempt (written by open_comment and close_comment only). The body is stored only once the filter passed it; clients read visible comments as adult accounts on open games, public columns only.';

create index if not exists comments_game_visible_idx on public.comments (game_id, created_at desc) where status = 'visible';
create index if not exists comments_author_at_idx on public.comments (author, created_at desc);

alter table public.comments enable row level security;
revoke all on table public.comments from public, anon, authenticated;
-- The public columns only (no author id, status or verdict). A request without a session may ask too and
-- gets zero rows (no policy is for it), like a guest or a teen: nothing tells anyone a comment exists.
grant select (id, game_id, author_handle, author_avatar, body, created_at) on table public.comments to anon, authenticated;

-- Every hide (the first report), restore and remove (the review) and delete (the author or the game's creator).
create table if not exists private.comment_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  comment_id bigint not null,
  game text,
  action text not null check (action in ('hide', 'restore', 'remove', 'delete')),
  from_status text,
  to_status text,
  reports integer not null default 0,
  reason text,
  actor text not null
);

comment on table private.comment_log is 'v1.1 step 6: every hide (first report), restore, remove (the review) and delete (the author or the game''s creator) of a comment. Server only.';

alter table private.comment_log enable row level security;
revoke all on table private.comment_log from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The rules: who may read and write comments, and on which games.
-- ---------------------------------------------------------------------------------------------

-- An ACCOUNT (not an anonymous session: the JWT decides, and the profile must say account) of 16 and over, not deleted.
create or replace function private.comment_account(p_user uuid, p_anonymous boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and not coalesce(p_anonymous, false)
    and exists (select 1 from public.profiles p where p.id = p_user and p.kind = 'account' and p.age_band = 'adult' and p.deleted_at is null)
$$;

revoke all on function private.comment_account(uuid, boolean) from public, anon, authenticated;

-- Comments are on for a published game that is not held, made by the house account (no sender) or by an
-- adult (an unknown band counts as a teen's, as for the counts).
create or replace function private.comments_on(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g
    where g.id = p_game and g.status = 'published' and not g.creator_hidden
      and (g.submitted_by is null or exists (select 1 from public.profiles c where c.id = g.submitted_by and c.age_band = 'adult' and c.deleted_at is null))
  )
$$;

revoke all on function private.comments_on(text) from public, anon, authenticated;

-- What the comments' row level security asks for each row: the caller may read comments and they are on
-- for this game. False for everyone else, so a guest or a teen gets zero rows, never an error.
create or replace function public.comment_visible(p_game text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean) and private.comments_on(p_game)
$$;

comment on function public.comment_visible(text) is 'v1.1 step 6: true when the caller (an account of 16 and over) may read comments on this game (published, by the house account or an adult). The comments'' row level security.';

revoke all on function public.comment_visible(text) from public, anon;
grant execute on function public.comment_visible(text) to authenticated;

drop policy if exists "comments: adults read visible ones on open games" on public.comments;
create policy "comments: adults read visible ones on open games" on public.comments
  for select to authenticated
  using (status = 'visible' and public.comment_visible(game_id));

-- ---------------------------------------------------------------------------------------------
-- 4. The comment function's calls (the caller's token and the web functions' service secret).
-- ---------------------------------------------------------------------------------------------

-- Opens a comment before the filter runs: an account of 16 and over with a handle, a game whose comments
-- are on, a body of 1 to 300 characters (trimmed); at most comments_per_day a day (every attempt counts).
-- The row holds no body yet. Answers {id}.
create or replace function public.open_comment(p_secret text, p_game text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('comments_per_day')::integer;
  v_handle text;
  v_avatar text;
  v_count integer;
  v_id bigint;
begin
  if v_user is null then
    raise exception 'open_comment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'open_comment: only the comment function opens a comment' using errcode = '42501';
  end if;
  if not private.comment_account(v_user, v_anonymous) then
    raise exception 'open_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  select p.handle, p.avatar into v_handle, v_avatar from public.profiles p where p.id = v_user;
  if v_handle is null then
    raise exception 'open_comment: handle (pick a handle first)' using errcode = '22023';
  end if;
  if p_body is null or p_body <> btrim(p_body) or char_length(p_body) not between 1 and 300 then
    raise exception 'open_comment: body (1 to 300 characters, trimmed)' using errcode = '22023';
  end if;
  if p_game is null or not private.comments_on(p_game) then
    raise exception 'open_comment: no game with comments' using errcode = 'P0002';
  end if;
  -- One comment at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_comment:' || v_user::text, 0));
  select count(*) into v_count from public.comments c where c.author = v_user and c.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'comment limit: at most % comments a day per player', v_limit
      using errcode = 'check_violation', constraint = 'comments_daily_limit',
        hint = 'Nothing was stored; comments can be posted again tomorrow.';
  end if;
  insert into public.comments (game_id, author, author_handle, author_avatar)
  values (p_game, v_user, v_handle, v_avatar)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

comment on function public.open_comment(text, text, text) is 'v1.1 step 6: the comment function opens a comment for the calling account (16 and over, with a handle) before its filter runs; refused without the service''s secret; at most comments_per_day a day.';

revoke all on function public.open_comment(text, text, text) from public, anon;
grant execute on function public.open_comment(text, text, text) to authenticated;

-- Closes the caller's open comment with the filter's verdict: passed stores the body and shows it (the
-- caller and the game are checked again); refused keeps what was flagged and never the body; error (the
-- filter could not answer) keeps nothing. Answers {id, status, verdict, created_at}.
create or replace function public.close_comment(p_secret text, p_id bigint, p_verdict text, p_body text default null, p_flags text[] default '{}', p_model text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_game text;
  v_status text;
  v_at timestamptz;
begin
  if v_user is null then
    raise exception 'close_comment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'close_comment: only the comment function closes a comment' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('passed', 'refused', 'error') then
    raise exception 'close_comment: unknown verdict %', p_verdict using errcode = '22023';
  end if;
  if p_flags is null or not (p_flags <@ array['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain']::text[]) then
    raise exception 'close_comment: unknown flag in %', p_flags using errcode = '22023';
  end if;
  if (p_verdict = 'refused') <> (cardinality(p_flags) > 0) then
    raise exception 'close_comment: a refusal names what was flagged, nothing else does' using errcode = '22023';
  end if;
  select c.game_id into v_game from public.comments c where c.id = p_id and c.author = v_user and c.verdict = 'pending';
  if v_game is null then
    raise exception 'close_comment: no open comment %', p_id using errcode = 'P0002';
  end if;
  if p_verdict = 'passed' then
    if p_body is null or p_body <> btrim(p_body) or char_length(p_body) not between 1 and 300 then
      raise exception 'close_comment: body (1 to 300 characters, trimmed)' using errcode = '22023';
    end if;
    if not private.comment_account(v_user, v_anonymous) or not private.comments_on(v_game) then
      raise exception 'close_comment: comments are not open to this player on this game' using errcode = '42501';
    end if;
    update public.comments c
    set body = p_body, status = 'visible', verdict = 'passed', model = p_model, checked_at = pg_catalog.now(), created_at = pg_catalog.now()
    where c.id = p_id and c.author = v_user and c.verdict = 'pending'
    returning c.status, c.created_at into v_status, v_at;
  else
    update public.comments c
    set verdict = p_verdict, flags = p_flags, model = p_model, checked_at = pg_catalog.now()
    where c.id = p_id and c.author = v_user and c.verdict = 'pending'
    returning c.status, c.created_at into v_status, v_at;
  end if;
  return jsonb_build_object('id', p_id, 'status', v_status, 'verdict', p_verdict, 'created_at', v_at);
end;
$$;

comment on function public.close_comment(text, bigint, text, text, text[], text) is 'v1.1 step 6: the comment function closes the caller''s open comment: passed stores and shows the body, refused keeps the flags only, error nothing; refused without the service''s secret.';

revoke all on function public.close_comment(text, bigint, text, text, text[], text) from public, anon;
grant execute on function public.close_comment(text, bigint, text, text, text[], text) to authenticated;

-- Deletes a comment for its author, or for the creator of the game it is on (the house account's games:
-- the author and the owner's review only). Kept for the review, readable by nobody; Delete my data erases
-- the author's. Not the caller's to delete, or not there: P0002 (nothing said about which).
create or replace function public.delete_comment(p_secret text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_author uuid;
  v_creator uuid;
  v_game text;
  v_status text;
  v_by text;
begin
  if v_user is null then
    raise exception 'delete_comment needs a signed-in user' using errcode = '42501';
  end if;
  if not private.photo_check_secret_ok(p_secret) then
    raise exception 'delete_comment: only the comment function deletes a comment' using errcode = '42501';
  end if;
  select c.author, c.game_id, c.status, g.submitted_by into v_author, v_game, v_status, v_creator
  from public.comments c
  join public.games g on g.id = c.game_id
  where c.id = p_id;
  if v_author is null or v_status = 'deleted' or (v_author <> v_user and v_creator is distinct from v_user) then
    raise exception 'delete_comment: no comment % of yours or on your game', p_id using errcode = 'P0002';
  end if;
  v_by := case when v_author = v_user then 'author' else 'creator' end;
  update public.comments c
  set status = 'deleted', deleted_by = v_by, deleted_at = pg_catalog.now()
  where c.id = p_id and c.status <> 'deleted';
  insert into private.comment_log (comment_id, game, action, from_status, to_status, reports, reason, actor)
  values (p_id, v_game, 'delete', v_status, 'deleted', 0, v_by, v_by);
  return jsonb_build_object('id', p_id, 'status', 'deleted', 'by', v_by);
end;
$$;

comment on function public.delete_comment(text, bigint) is 'v1.1 step 6: the comment function deletes a comment for its author or for the creator of its game; refused without the service''s secret.';

revoke all on function public.delete_comment(text, bigint) from public, anon;
grant execute on function public.delete_comment(text, bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Reports on a comment and the owner's review.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.comment_reports (
  id bigint generated always as identity primary key,
  comment_id bigint not null references public.comments (id) on delete cascade,
  reporter uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'upheld', 'dismissed')),
  constraint comment_reports_once unique (comment_id, reporter)
);

comment on table public.comment_reports is 'v1.1 step 6: reports on comments (report_comment only). The first open report hides the comment pending review. Server only.';

create index if not exists comment_reports_reporter_at_idx on public.comment_reports (reporter, created_at desc);
create index if not exists comment_reports_open_idx on public.comment_reports (comment_id) where status = 'open';

alter table public.comment_reports enable row level security;
revoke all on table public.comment_reports from public, anon, authenticated;

-- Reports a comment the caller can see (an account of 16 and over on an open game): stored once per
-- reporter; at most comment_reports_per_day a day; the first open report (pull_threshold) hides it for
-- everyone, pending review. A comment the caller cannot see: P0002. Answers {reported, hidden}.
create or replace function public.report_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('comment_reports_per_day')::integer;
  v_game text;
  v_status text;
  v_count integer;
  v_open integer;
begin
  if v_user is null or not private.comment_account(v_user, v_anonymous) then
    raise exception 'report_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  select c.game_id, c.status into v_game, v_status from public.comments c where c.id = p_id;
  if v_game is null or v_status <> 'visible' or not private.comments_on(v_game) then
    raise exception 'report_comment: no comment %', p_id using errcode = 'P0002';
  end if;
  -- One report at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.report_comment:' || v_user::text, 0));
  if exists (select 1 from public.comment_reports r where r.comment_id = p_id and r.reporter = v_user) then
    return jsonb_build_object('reported', true, 'hidden', false);
  end if;
  select count(*) into v_count from public.comment_reports r where r.reporter = v_user and r.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'comment report limit: at most % comment reports a day per player', v_limit
      using errcode = 'check_violation', constraint = 'comment_reports_daily_limit';
  end if;
  insert into public.comment_reports (comment_id, reporter) values (p_id, v_user);
  select count(*) into v_open from public.comment_reports r where r.comment_id = p_id and r.status = 'open';
  if v_open >= private.moderation_setting('pull_threshold')::integer then
    update public.comments c set status = 'hidden' where c.id = p_id and c.status = 'visible';
    insert into private.comment_log (comment_id, game, action, from_status, to_status, reports, actor)
    values (p_id, v_game, 'hide', 'visible', 'hidden', v_open, 'first report');
    return jsonb_build_object('reported', true, 'hidden', true);
  end if;
  return jsonb_build_object('reported', true, 'hidden', false);
end;
$$;

comment on function public.report_comment(bigint) is 'v1.1 step 6: an account of 16 and over reports a comment it can see; the first report hides it pending review; at most comment_reports_per_day a day.';

revoke all on function public.report_comment(bigint) from public, anon;
grant execute on function public.report_comment(bigint) to authenticated;

-- The review (the SQL editor): comments hidden with open reports, oldest report first.
create or replace view private.comment_review_queue as
select c.id, c.game_id as game, g.title, c.author_handle, c.body, c.created_at, c.status,
  count(r.id) filter (where r.status = 'open') as open_reports,
  min(r.created_at) as first_report, max(r.created_at) as last_report
from public.comments c
join public.games g on g.id = c.game_id
join public.comment_reports r on r.comment_id = c.id
where c.status = 'hidden' and c.verdict = 'passed'
group by c.id, g.title
having count(r.id) filter (where r.status = 'open') > 0
order by min(r.created_at);

revoke all on table private.comment_review_queue from public, anon, authenticated;

-- Fine: shown again; its open reports dismissed (those reporters cannot hide it again: one report each).
create or replace function private.restore_comment(p_id bigint, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game text;
  v_status text;
  v_reports integer;
begin
  select c.game_id, c.status into v_game, v_status from public.comments c where c.id = p_id and c.verdict = 'passed';
  if v_game is null or v_status = 'deleted' then
    raise exception 'restore_comment: no comment % to restore', p_id using errcode = 'P0002';
  end if;
  update public.comment_reports r set status = 'dismissed' where r.comment_id = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  update public.comments c set status = 'visible' where c.id = p_id and c.status = 'hidden';
  insert into private.comment_log (comment_id, game, action, from_status, to_status, reports, reason, actor)
  values (p_id, v_game, 'restore', v_status, 'visible', v_reports, p_note, current_user);
  return jsonb_build_object('id', p_id, 'status', 'visible', 'dismissed', v_reports);
end;
$$;

revoke all on function private.restore_comment(bigint, text) from public, anon, authenticated;

-- Not fine: gone for good (kept for the record, readable by nobody); its open reports upheld. The reason is required.
create or replace function private.remove_comment(p_id bigint, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game text;
  v_status text;
  v_reports integer;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'remove_comment: say why, in a few words' using errcode = '22023';
  end if;
  select c.game_id, c.status into v_game, v_status from public.comments c where c.id = p_id;
  if v_game is null then
    raise exception 'remove_comment: no comment %', p_id using errcode = 'P0002';
  end if;
  update public.comment_reports r set status = 'upheld' where r.comment_id = p_id and r.status = 'open';
  get diagnostics v_reports = row_count;
  update public.comments c set status = 'deleted', deleted_by = 'review', deleted_at = pg_catalog.now() where c.id = p_id and c.status <> 'deleted';
  insert into private.comment_log (comment_id, game, action, from_status, to_status, reports, reason, actor)
  values (p_id, v_game, 'remove', v_status, 'deleted', v_reports, p_reason, current_user);
  return jsonb_build_object('id', p_id, 'status', 'deleted', 'upheld', v_reports);
end;
$$;

revoke all on function private.remove_comment(bigint, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Counts for the rail: whether comments are on, and the real comment and share counts.
-- ---------------------------------------------------------------------------------------------

-- For an account of 16 and over (anyone else: no rows), per published game asked for (at most 50):
-- whether comments are on, and from counts_min plays the visible comments (only where they are on) and the
-- shares (never for a game by a creator under 16).
create or replace function public.comment_counts(p_games text[])
returns table (game text, open boolean, plays bigint, comments bigint, shares bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, o.open, t.plays,
    case when o.open and t.plays >= private.counts_min() then (select count(*) from public.comments c where c.game_id = g.id and c.status = 'visible') end,
    case when t.plays >= private.counts_min() and not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult') then t.shares end
  from public.games g
  cross join lateral (select private.comments_on(g.id) as open) o
  cross join lateral (
    select coalesce(sum(h.plays), 0)::bigint as plays, coalesce(sum(h.shares), 0)::bigint as shares
    from public.event_hourly h
    where h.game = g.id
  ) t
  where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean)
    and g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
$$;

comment on function public.comment_counts(text[]) is 'v1.1 step 6: for an account of 16 and over only, per published game (at most 50): comments open or not, and from counts_min plays the visible comment count and the share count (never for a creator under 16).';

revoke all on function public.comment_counts(text[]) from public, anon;
grant execute on function public.comment_counts(text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. A profile's new handle or avatar reaches its comments.
-- ---------------------------------------------------------------------------------------------
create or replace function private.sync_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.handle is distinct from old.handle or new.avatar is distinct from old.avatar then
    update public.comments c set author_handle = new.handle, author_avatar = new.avatar where c.author = new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_comment_author() from public, anon, authenticated;

drop trigger if exists profiles_sync_comment_author on public.profiles;
create trigger profiles_sync_comment_author after update of handle, avatar on public.profiles
  for each row execute function private.sync_comment_author();

-- ---------------------------------------------------------------------------------------------
-- 8. Delete my data: v1.1 step 3's, plus the caller's comments (its comment reports lose the reporter).
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_handle text;
  v_events integer;
  v_likes integer;
  v_saves integer;
  v_follows integer;
  v_followers integer := 0;
  v_history integer;
  v_challenges integer;
  v_taste integer;
  v_days integer;
  v_games integer;
  v_photos integer;
  v_submissions integer;
  v_bests integer;
  v_comments integer;
  v_reports integer;
begin
  if v_user is null then
    raise exception 'delete_my_data needs a signed-in user' using errcode = '42501';
  end if;
  select p.handle into v_handle from public.profiles p where p.id = v_user;
  delete from public.events where user_id = v_user;
  get diagnostics v_events = row_count;
  delete from public.likes where user_id = v_user;
  get diagnostics v_likes = row_count;
  delete from public.saves where user_id = v_user;
  get diagnostics v_saves = row_count;
  delete from public.follows where user_id = v_user;
  get diagnostics v_follows = row_count;
  if v_handle is not null then
    -- The handle is freed: nobody may follow whoever takes it next by accident.
    delete from public.follows where creator = v_handle;
    get diagnostics v_followers = row_count;
  end if;
  delete from public.play_history where user_id = v_user;
  get diagnostics v_history = row_count;
  delete from public.challenges where user_id = v_user;
  get diagnostics v_challenges = row_count;
  delete from public.player_taste where user_id = v_user;
  get diagnostics v_taste = row_count;
  delete from metrics.player_days where user_id = v_user;
  get diagnostics v_days = row_count;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
