-- The owner's feedback of 2026-12-09, the comments part: "make the same comment panel as Instagram". The thread gains replies
-- (one level), likes on a comment with a small heart, "liked by the creator", and ONE pinned comment per game that its creator
-- chooses; the sheet shows the pinned comment first, then the most liked, then the newest. Every rule of v1.1 step 6 stays
-- (docs/safety.md "Comments"): comments are read, written, liked and counted by signed-in ACCOUNTS of 16 and over only; every
-- comment AND reply goes through the same web function, the same text filter and the same daily limit; reports and the
-- review work as before; a guest, a teen or an unknown band gets zero rows and nothing tells them a comment exists.
--
--   1. private.moderation_setting: every earlier knob unchanged (20261209040000_new_creators.sql's), plus
--      comment_likes_per_day (300).
--   2. public.comments.parent_id: null (a comment) or a COMMENT of the same game (a reply; never a reply to a reply: the
--      app and open_comment attach a reply to a reply to its comment). A trigger holds the rule; the column is readable like
--      the other public columns. A reply whose comment is not visible (reported, deleted, removed) is hidden with it: in the
--      row level security (public.comment_parent_visible), the thread, the counts, likes and pins.
--   3. private.comment_readable(id): a comment the thread shows (visible, its game's comments on, its comment visible).
--   4. public.comment_likes (comment, user, created_at), RLS on, no client grants: public.like_comment and
--      public.unlike_comment, accounts of 16 and over only, one like per player per comment, comment_likes_per_day a day
--      (23514 comment_likes_daily_limit).
--   5. public.comment_pins: one per game (its primary key), set by public.pin_comment and cleared by public.unpin_comment,
--      only by the game's creator (games.submitted_by; the house's catalog games have none, so nobody pins there), only a
--      comment (not a reply). A new pin replaces the old one.
--   6. public.comment_thread(game): what the sheet reads, for accounts of 16 and over on open games (anyone else: no rows):
--      up to 50 comments (pinned first, then most liked, then newest) and up to 50 replies under each (oldest first), each
--      with its like count, whether the caller liked it, whether the game's creator liked it (and then the creator's
--      library avatar) and whether it is pinned.
--   7. public.open_comment re-made with p_parent (default null, so a call without it is the old call): a reply's comment must
--      be visible on the same game; a reply to a reply attaches to its comment. A body that starts with "@handle " on a reply
--      answers that handle in "mention" when it is the comment's author or a reply's in that thread (the web function then
--      screens the words after it; anything else is screened whole, and the filter refuses an @name). Same checks, same
--      daily limit, the same service secret. Answers {id, parent, mention}.
--   8. public.comment_counts re-made (records_counts' columns and grants): a reply under a hidden comment is not counted.
--   9. private.comment_review_queue re-made: the same columns, plus reply_to (the comment a reported reply answers).
--  10. public.delete_my_data re-made in full from 20261208040000_best_scores.sql's, plus the caller's comment likes and pins.
--      (Its comments still go: their likes and pins, and the replies under them, go with them by cascade.)
--
-- NOT APPLIED: it goes up with the owner's go. In name order AFTER 20261210010000_records_counts.sql (it re-makes that file's
-- comment_counts); then supabase/tests/comments_social.sql must end in PASS (or paste this file and that one as ONE query
-- first: the test's closing error rolls both back, a dry run). Before it is applied the app reads the thread the old way
-- (no hearts, no replies, no pins) and the web function posts comments as before.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The knobs: every earlier one, and the daily comment likes.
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
    when 'publishes_per_day' then 10      -- v1.2 step 1: publish attempts one account may make in 24 hours (each costs the text filter's model calls)
    when 'reviews_per_day' then 5         -- the merge, step 7: studio builds one account may send for review in 24 hours (each may cost up to 12 picture screenings)
    when 'reviews_per_day_new' then 2     -- 2026-12-09, the polish plan's point 5: the same for a new creator (no published game out for new_creator_days yet)
    when 'new_creator_days' then 7        -- 2026-12-09: days a creator's first published game must be out before reviews_per_day applies
    when 'comment_likes_per_day' then 300 -- 2026-12-09, comments like Instagram: comment likes one account may give in 24 hours (likes it took back do not count)
  end;
  if v is null then
    raise exception 'private.moderation_setting: unknown setting %', p_name using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.moderation_setting(text) is 'The moderation knobs (steps 33, 35, 37, 41, v1.1 step 6, v1.2 step 1, the merge''s step 7 and the owner''s requests of 2026-12-09): the pull threshold, the threshold for proven games, the daily report, submission, picture-check, build-upload, comment, comment-report, publish and review limits, the new creator''s review limit and how long a creator is new, and the daily comment likes. Replace the function to change one.';

revoke all on function private.moderation_setting(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Replies: one level, on the same game.
-- ---------------------------------------------------------------------------------------------
alter table public.comments add column if not exists parent_id bigint references public.comments (id) on delete cascade;
alter table public.comments drop constraint if exists comments_parent_not_self;
alter table public.comments add constraint comments_parent_not_self check (parent_id is null or parent_id <> id);

comment on column public.comments.parent_id is 'The owner''s feedback of 2026-12-09: null for a comment; for a reply, the comment (never a reply) of the same game it answers. Deleting a comment''s row takes its replies; a comment that is not visible hides them.';

create index if not exists comments_parent_idx on public.comments (parent_id, created_at) where parent_id is not null;

-- Readable like the other public columns (rows still only through the policy's rule).
grant select (parent_id) on table public.comments to anon, authenticated;

-- A reply's parent is a comment (not a reply) on the same game: open_comment checks it first; the trigger holds it for any writer.
create or replace function private.comment_parent_ok()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.comments p where p.id = new.parent_id and p.game_id = new.game_id and p.parent_id is null
  ) then
    raise exception 'comments: a reply answers a comment (not a reply) on the same game' using errcode = '23503';
  end if;
  return new;
end;
$$;

revoke all on function private.comment_parent_ok() from public, anon, authenticated;

drop trigger if exists comments_parent_ok on public.comments;
create trigger comments_parent_ok before insert or update of parent_id, game_id on public.comments
  for each row execute function private.comment_parent_ok();

-- The policy's question for a reply: is its comment visible? Only for an account that may read comments at all (anyone else:
-- false, so nothing tells them a comment exists).
create or replace function public.comment_parent_visible(p_parent bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean)
    and exists (select 1 from public.comments p where p.id = p_parent and p.status = 'visible')
$$;

comment on function public.comment_parent_visible(bigint) is 'The owner''s feedback of 2026-12-09: true when the caller (an account of 16 and over) may read comments and the comment a reply answers is visible. The comments'' row level security: a reply under a hidden comment is hidden with it.';

revoke all on function public.comment_parent_visible(bigint) from public, anon;
grant execute on function public.comment_parent_visible(bigint) to authenticated;

drop policy if exists "comments: adults read visible ones on open games" on public.comments;
create policy "comments: adults read visible ones on open games" on public.comments
  for select to authenticated
  using (status = 'visible' and public.comment_visible(game_id) and (parent_id is null or public.comment_parent_visible(parent_id)));

-- ---------------------------------------------------------------------------------------------
-- 3. A comment the thread shows: visible, on a game whose comments are on, and (a reply) under a visible comment.
-- ---------------------------------------------------------------------------------------------
create or replace function private.comment_readable(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.comments c
    where c.id = p_id and c.status = 'visible' and private.comments_on(c.game_id)
      and (c.parent_id is null or exists (select 1 from public.comments p where p.id = c.parent_id and p.status = 'visible'))
  )
$$;

revoke all on function private.comment_readable(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Likes on a comment.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.comment_likes (
  comment_id bigint not null references public.comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

comment on table public.comment_likes is 'The owner''s feedback of 2026-12-09: one like per account per comment (like_comment and unlike_comment only). The thread reads the counts; no client reads the rows.';

create index if not exists comment_likes_user_at_idx on public.comment_likes (user_id, created_at desc);

alter table public.comment_likes enable row level security;
revoke all on table public.comment_likes from public, anon, authenticated;

-- Likes a comment the caller can see (an account of 16 and over): once per comment (a second like answers as the first);
-- at most comment_likes_per_day a day. A comment the caller cannot see: P0002. Answers {id, liked, likes}.
create or replace function public.like_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_limit integer := private.moderation_setting('comment_likes_per_day')::integer;
  v_count integer;
begin
  if v_user is null or not private.comment_account(v_user, v_anonymous) then
    raise exception 'like_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  if p_id is null or not private.comment_readable(p_id) then
    raise exception 'like_comment: no comment %', p_id using errcode = 'P0002';
  end if;
  -- One like at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.like_comment:' || v_user::text, 0));
  if not exists (select 1 from public.comment_likes l where l.comment_id = p_id and l.user_id = v_user) then
    select count(*) into v_count from public.comment_likes l where l.user_id = v_user and l.created_at > pg_catalog.now() - interval '1 day';
    if v_count >= v_limit then
      raise exception 'comment like limit: at most % comment likes a day per player', v_limit
        using errcode = 'check_violation', constraint = 'comment_likes_daily_limit';
    end if;
    insert into public.comment_likes (comment_id, user_id) values (p_id, v_user) on conflict do nothing;
  end if;
  return jsonb_build_object('id', p_id, 'liked', true, 'likes', (select count(*) from public.comment_likes l where l.comment_id = p_id));
end;
$$;

comment on function public.like_comment(bigint) is 'The owner''s feedback of 2026-12-09: an account of 16 and over likes a comment it can see, once; at most comment_likes_per_day a day. Answers {id, liked, likes}.';

revoke all on function public.like_comment(bigint) from public, anon;
grant execute on function public.like_comment(bigint) to authenticated;

-- Takes the caller's like back (none: answers the same). A comment the caller cannot see: P0002. Answers {id, liked, likes}.
create or replace function public.unlike_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
begin
  if v_user is null or not private.comment_account(v_user, v_anonymous) then
    raise exception 'unlike_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  if p_id is null or not private.comment_readable(p_id) then
    raise exception 'unlike_comment: no comment %', p_id using errcode = 'P0002';
  end if;
  delete from public.comment_likes l where l.comment_id = p_id and l.user_id = v_user;
  return jsonb_build_object('id', p_id, 'liked', false, 'likes', (select count(*) from public.comment_likes l where l.comment_id = p_id));
end;
$$;

comment on function public.unlike_comment(bigint) is 'The owner''s feedback of 2026-12-09: an account of 16 and over takes its like on a comment it can see back. Answers {id, liked, likes}.';

revoke all on function public.unlike_comment(bigint) from public, anon;
grant execute on function public.unlike_comment(bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. The pinned comment: one per game, the game's creator's choice.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.comment_pins (
  game_id text primary key references public.games (id) on delete cascade,
  comment_id bigint not null unique references public.comments (id) on delete cascade,
  pinned_by uuid not null references public.profiles (id) on delete cascade,
  pinned_at timestamptz not null default now()
);

comment on table public.comment_pins is 'The owner''s feedback of 2026-12-09: the one comment a game''s creator pinned on it (pin_comment and unpin_comment only). The thread reads it; no client reads the rows.';

alter table public.comment_pins enable row level security;
revoke all on table public.comment_pins from public, anon, authenticated;

-- Pins a comment (not a reply) the caller can see on the caller's own game (an account of 16 and over, the game's
-- submitted_by); it replaces the game's pin. Not the caller's game, not there or not visible: P0002 (nothing said about
-- which); a reply: 22023. Answers {game, pinned}.
create or replace function public.pin_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_game text;
  v_parent bigint;
  v_creator uuid;
begin
  if v_user is null or not private.comment_account(v_user, v_anonymous) then
    raise exception 'pin_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  select c.game_id, c.parent_id, g.submitted_by into v_game, v_parent, v_creator
  from public.comments c
  join public.games g on g.id = c.game_id
  where c.id = p_id;
  if v_game is null or v_creator is distinct from v_user or not private.comment_readable(p_id) then
    raise exception 'pin_comment: no comment % on your game', p_id using errcode = 'P0002';
  end if;
  if v_parent is not null then
    raise exception 'pin_comment: a reply is not pinned, only a comment' using errcode = '22023';
  end if;
  -- One pin at a time per game: the new one replaces the old.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.pin_comment:' || v_game, 0));
  delete from public.comment_pins p where p.game_id = v_game;
  insert into public.comment_pins (game_id, comment_id, pinned_by) values (v_game, p_id, v_user);
  return jsonb_build_object('game', v_game, 'pinned', p_id);
end;
$$;

comment on function public.pin_comment(bigint) is 'The owner''s feedback of 2026-12-09: a game''s creator (an account of 16 and over) pins one comment (not a reply) on it, replacing the last pin. Answers {game, pinned}.';

revoke all on function public.pin_comment(bigint) from public, anon;
grant execute on function public.pin_comment(bigint) to authenticated;

-- Clears the pin when it is this comment, for the game's creator (not pinned: answers the same). Not the caller's game or not
-- there: P0002. Answers {game, pinned: null}.
create or replace function public.unpin_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_game text;
  v_creator uuid;
begin
  if v_user is null or not private.comment_account(v_user, v_anonymous) then
    raise exception 'unpin_comment: comments are for signed-in players of 16 and over' using errcode = '42501';
  end if;
  select c.game_id, g.submitted_by into v_game, v_creator
  from public.comments c
  join public.games g on g.id = c.game_id
  where c.id = p_id;
  if v_game is null or v_creator is distinct from v_user then
    raise exception 'unpin_comment: no comment % on your game', p_id using errcode = 'P0002';
  end if;
  delete from public.comment_pins p where p.game_id = v_game and p.comment_id = p_id;
  return jsonb_build_object('game', v_game, 'pinned', null);
end;
$$;

comment on function public.unpin_comment(bigint) is 'The owner''s feedback of 2026-12-09: a game''s creator takes the pin off a comment on it. Answers {game, pinned: null}.';

revoke all on function public.unpin_comment(bigint) from public, anon;
grant execute on function public.unpin_comment(bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The thread as the sheet reads it.
-- ---------------------------------------------------------------------------------------------
-- For an account of 16 and over on a game whose comments are on (anyone else: no rows): up to 50 visible comments, pinned
-- first, then most liked, then newest, and up to 50 visible replies under each, oldest first. Each row: its id, the comment it
-- answers (null: a comment), the author's handle and library avatar, the words, when, its like count, whether the caller
-- liked it, whether the game's creator liked it (the house's games have no player creator: never) with the creator's
-- library avatar, and whether it is the pinned one. No author id, status or verdict.
create or replace function public.comment_thread(p_game text)
returns table (id bigint, parent bigint, handle text, avatar text, body text, created_at timestamptz, likes bigint, liked boolean, by_creator boolean, creator_avatar text, pinned boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select (select auth.uid()) as uid
    where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean) and private.comments_on(p_game)
  ),
  maker as (
    select g.submitted_by as uid, cp.avatar
    from public.games g
    left join public.profiles cp on cp.id = g.submitted_by and cp.deleted_at is null
    where g.id = p_game
  ),
  shown as (
    select c.id, c.parent_id, c.author_handle, c.author_avatar, c.body, c.created_at,
      (select count(*) from public.comment_likes l where l.comment_id = c.id) as likes,
      exists (select 1 from public.comment_likes l join viewer v on v.uid = l.user_id where l.comment_id = c.id) as liked,
      exists (select 1 from public.comment_likes l join maker m on m.uid = l.user_id where l.comment_id = c.id) as by_creator,
      exists (select 1 from public.comment_pins p where p.game_id = p_game and p.comment_id = c.id) as pinned
    from public.comments c
    where c.game_id = p_game and c.status = 'visible' and c.body is not null and exists (select 1 from viewer)
  ),
  tops as (
    select s.* from shown s
    where s.parent_id is null
    order by s.pinned desc, s.likes desc, s.created_at desc, s.id desc
    limit 50
  ),
  answers as (
    select r.*, row_number() over (partition by r.parent_id order by r.created_at, r.id) as n
    from shown r
    join tops t on t.id = r.parent_id
  )
  select t.id, null::bigint, t.author_handle, t.author_avatar, t.body, t.created_at, t.likes, t.liked, t.by_creator,
    case when t.by_creator then (select m.avatar from maker m) end, t.pinned
  from tops t
  union all
  select a.id, a.parent_id, a.author_handle, a.author_avatar, a.body, a.created_at, a.likes, a.liked, a.by_creator,
    case when a.by_creator then (select m.avatar from maker m) end, false
  from answers a
  where a.n <= 50
$$;

comment on function public.comment_thread(text) is 'The owner''s feedback of 2026-12-09: a game''s thread for an account of 16 and over on a game whose comments are on (anyone else: no rows): up to 50 comments (pinned first, then most liked, then newest) and up to 50 replies under each, with like counts, the caller''s likes, the creator''s likes (with the creator''s library avatar) and the pin. Public columns only.';

revoke all on function public.comment_thread(text) from public, anon;
grant execute on function public.comment_thread(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Opening a comment, or a reply (the comment function's call: the caller's token and the service secret).
-- ---------------------------------------------------------------------------------------------
-- v1.1 step 6's checks unchanged: an account of 16 and over with a handle, a game whose comments are on, a body of 1 to 300
-- characters (trimmed), at most comments_per_day a day (every attempt counts, replies too). With p_parent: the comment it
-- answers must be visible on the same game (else P0002, "reply"); a reply to a reply answers that reply's comment. On a
-- reply, a body that starts with "@handle " names that handle in "mention" when the handle is the comment's author or one of
-- its replies' (the web function screens the words after it); otherwise "mention" is null and the whole body is screened.
-- The row holds no body yet. Answers {id, parent, mention}.
drop function if exists public.open_comment(text, text, text);

create or replace function public.open_comment(p_secret text, p_game text, p_body text, p_parent bigint default null)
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
  v_parent bigint;
  v_parent_of bigint;
  v_mention text;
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
  if p_parent is not null then
    -- A reply to a reply answers that reply's comment (one level).
    select c.parent_id into v_parent_of from public.comments c where c.id = p_parent;
    v_parent := coalesce(v_parent_of, p_parent);
    -- What it answers is visible on this game: the comment, and the reply named when there is one.
    if not exists (select 1 from public.comments c where c.id = v_parent and c.game_id = p_game and c.parent_id is null and c.status = 'visible')
      or not exists (select 1 from public.comments c where c.id = p_parent and c.game_id = p_game and c.status = 'visible') then
      raise exception 'open_comment: no comment % to reply to', p_parent using errcode = 'P0002';
    end if;
    v_mention := substring(p_body from '^@([a-z0-9_]{3,20}) ');
    if v_mention is not null and not exists (
      select 1 from public.comments m
      where m.status = 'visible' and m.game_id = p_game and (m.id = v_parent or m.parent_id = v_parent) and m.author_handle = v_mention
    ) then
      v_mention := null;
    end if;
  end if;
  -- One comment at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.open_comment:' || v_user::text, 0));
  select count(*) into v_count from public.comments c where c.author = v_user and c.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'comment limit: at most % comments a day per player', v_limit
      using errcode = 'check_violation', constraint = 'comments_daily_limit',
        hint = 'Nothing was stored; comments can be posted again tomorrow.';
  end if;
  insert into public.comments (game_id, author, author_handle, author_avatar, parent_id)
  values (p_game, v_user, v_handle, v_avatar, v_parent)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'parent', v_parent, 'mention', v_mention);
end;
$$;

comment on function public.open_comment(text, text, text, bigint) is 'v1.1 step 6, the owner''s feedback of 2026-12-09: the comment function opens a comment, or a reply (p_parent: a visible comment of the same game; a reply to a reply answers its comment), for the calling account (16 and over, with a handle) before its filter runs; refused without the service''s secret; at most comments_per_day a day, replies included. Answers {id, parent, mention}: mention is the "@handle " a reply starts with when that handle is in the thread (the filter screens the words after it).';

revoke all on function public.open_comment(text, text, text, bigint) from public, anon;
grant execute on function public.open_comment(text, text, text, bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8. The comment counts (20261210010000_records_counts.sql's), a reply under a hidden comment left out.
-- ---------------------------------------------------------------------------------------------
create or replace function public.comment_counts(p_games text[])
returns table (game text, open boolean, plays bigint, comments bigint, shares bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, o.open, t.plays,
    case when o.open then (
      select count(*) from public.comments c
      where c.game_id = g.id and c.status = 'visible'
        and (c.parent_id is null or exists (select 1 from public.comments p where p.id = c.parent_id and p.status = 'visible'))
    ) end,
    case when not exists (select 1 from public.profiles p where p.id = g.submitted_by and coalesce(p.age_band, 'teen') <> 'adult') then t.shares end
  from public.games g
  cross join lateral (select private.comments_on(g.id) as open) o
  cross join lateral (
    select coalesce(sum(h.plays), 0)::bigint as plays, coalesce(sum(h.shares + h.challenges_sent), 0)::bigint as shares
    from public.event_hourly h
    where h.game = g.id
  ) t
  where private.comment_account((select auth.uid()), ((select auth.jwt()) ->> 'is_anonymous')::boolean)
    and g.id = any ((coalesce(p_games, '{}'::text[]))[1:50]) and g.status = 'published' and not g.creator_hidden
$$;

comment on function public.comment_counts(text[]) is 'v1.1 step 6, the owner''s feedback of 2026-12-09: for an account of 16 and over only, per published game (at most 50): comments open or not, the visible comments and replies where they are open (a reply under a hidden comment is not counted) and the share count (shares plus challenges sent; never for a creator under 16 or of an unknown band), real numbers from the first event.';

revoke all on function public.comment_counts(text[]) from public, anon;
grant execute on function public.comment_counts(text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. The review queue: the same columns, plus the comment a reported reply answers.
-- ---------------------------------------------------------------------------------------------
create or replace view private.comment_review_queue as
select c.id, c.game_id as game, g.title, c.author_handle, c.body, c.created_at, c.status,
  count(r.id) filter (where r.status = 'open') as open_reports,
  min(r.created_at) as first_report, max(r.created_at) as last_report,
  c.parent_id as reply_to
from public.comments c
join public.games g on g.id = c.game_id
join public.comment_reports r on r.comment_id = c.id
where c.status = 'hidden' and c.verdict = 'passed'
group by c.id, g.title
having count(r.id) filter (where r.status = 'open') > 0
order by min(r.created_at);

revoke all on table private.comment_review_queue from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 10. Delete my data: 20261208040000_best_scores.sql's, plus the caller's comment likes and pins.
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
  v_reviews integer;
  v_bests integer;
  v_comments integer;
  v_comment_likes integer;
  v_pins integer;
  v_reports integer;
  v_publishes integer;
  v_bricks integer;
  v_records integer;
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
  -- Global best scores (2026-12-08): the caller's reports on other players' bests, and the reports on the caller's own
  -- bests (before its claims go).
  delete from private.best_reports where reporter = v_user;
  delete from private.best_reports b where b.claim in (select c.id from private.record_claims c where c.user_id = v_user);
  -- v2.0 step 23: the caller's records (each game's best is open again) and its claims; before its games, which take
  -- their own records with them.
  delete from public.game_records where user_id = v_user;
  get diagnostics v_records = row_count;
  delete from private.record_claims where user_id = v_user;
  -- 2026-12-09, comments like Instagram: the caller's likes on comments and the pins it set on its games (before its
  -- comments and games, which take the likes and pins on them, and the replies under its comments, with them).
  delete from public.comment_likes where user_id = v_user;
  get diagnostics v_comment_likes = row_count;
  delete from public.comment_pins where pinned_by = v_user;
  get diagnostics v_pins = row_count;
  -- v1.1 step 6: the caller's comments (before its games, whose comments go with them).
  delete from public.comments where author = v_user;
  get diagnostics v_comments = row_count;
  update public.comment_reports set reporter = null where reporter = v_user;
  delete from public.games where submitted_by = v_user;
  get diagnostics v_games = row_count;
  delete from private.game_submissions where user_id = v_user;
  -- v1.2 step 1: the caller's publish attempts (the app first deletes its games' posters and clips).
  delete from private.game_publishes where user_id = v_user;
  get diagnostics v_publishes = row_count;
  -- v2.0 step 16: the caller's reports on other players' bricks keep no reporter (the reports stay for the review).
  update public.brick_reports set reporter = null where reporter = v_user;
  -- v2.0 step 15: the caller's bricks on the shelf (their reports go with them) and its attempts to put one there.
  delete from public.bricks where submitted_by = v_user;
  get diagnostics v_bricks = row_count;
  delete from private.brick_publishes where user_id = v_user;
  delete from public.photo_checks where user_id = v_user;
  get diagnostics v_photos = row_count;
  delete from public.submissions where user_id = v_user;
  get diagnostics v_submissions = row_count;
  -- The merge, step 7: the caller's reviews (the app first deletes the zips through DELETE /api/reviews; its published
  -- studio games went with its games above).
  delete from public.reviews where user_id = v_user;
  get diagnostics v_reviews = row_count;
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'reviews', v_reviews, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks, 'records', v_records, 'comment_likes', v_comment_likes, 'pins', v_pins
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
