-- v2.0 step 16 (crdraw0): a report path for the brick shelf. Step 15 put bricks on a shelf that anyone reads (guests too,
-- public.shelf_bricks) and left no way to report one: the owner could only hide a brick by hand. The house rule for games
-- holds here too (docs/safety.md "The server's part"): the FIRST report pulls the item, pending the owner's review.
-- See docs/safety.md "The brick shelf" and docs/supabase.md "The brick shelf". NOT APPLIED by the build (v2.0 step 16 built
-- and tested locally only): the owner applies it AFTER 20261126010000_studio_decks.sql and 20261126020000_brick_shelf.sql.
--
--   1. public.bricks.status gains 'review' (pulled by a report, off the shelf until the review): published, review, hidden.
--   2. public.brick_reports: one row a report (the brick, who, a reason of the report sheet's closed list, open, upheld or
--      dismissed); one report a player a brick; no client reads or writes the table.
--   3. public.report_brick(brick, reason): any signed-in player (an anonymous guest session too, as for a game's report)
--      reports a brick on the shelf that is not their own; at most reports_per_day (10) brick reports a day (23514, the
--      constraint brick_reports_daily_limit); the first open report from a player whose report on that brick was never
--      dismissed (the pull threshold, 1) moves it to review: shelf_bricks drops it for everyone at once; logged in
--      private.moderation_log as 'brick:<id>'.
--   4. The review (the SQL editor, as the owner): private.brick_review_queue, private.restore_brick (back on the shelf, its
--      open reports dismissed), private.remove_brick (hidden for good, upheld, the reason required).
--   5. private.brick_publish_issue re-made (step 15's): a brick waiting for its review cannot be put on the shelf again
--      (paused), a hidden one stays removed.
--   6. private.creator_deck_issue re-made (step 15's): a deck's credit may name a brick that is published OR waiting for
--      its review (the credit is a name the shelf checked; a brick removed after the review is no credit).
--   7. public.delete_my_data re-made (step 15's): the caller's brick reports keep no reporter.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE.

-- ---------------------------------------------------------------------------------------------
-- 1. A brick pulled by a report waits for the review.
-- ---------------------------------------------------------------------------------------------
alter table public.bricks drop constraint if exists bricks_status_check;
alter table public.bricks add constraint bricks_status_check check (status in ('published', 'review', 'hidden'));

-- ---------------------------------------------------------------------------------------------
-- 2. The reports.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.brick_reports (
  id bigint generated always as identity primary key,
  brick text not null references public.bricks (id) on delete cascade,
  reporter uuid references public.profiles (id) on delete set null,
  -- REPORT_REASONS, closed (apps/web/src/supabase/schema.test.ts checks the list).
  reason text not null check (reason in ('broken', 'scary', 'hateful', 'sexual', 'copied', 'other')),
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'upheld', 'dismissed')),
  constraint brick_reports_once unique (brick, reporter)
);

comment on table public.brick_reports is 'v2.0 step 16: reports on bricks of the shelf (report_brick only). The first open report pulls the brick into review. Server only.';

create index if not exists brick_reports_reporter_at_idx on public.brick_reports (reporter, created_at desc);
create index if not exists brick_reports_open_idx on public.brick_reports (brick) where status = 'open';

alter table public.brick_reports enable row level security;
revoke all on table public.brick_reports from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Report a brick: any signed-in player (a guest's anonymous session too), never the brick's own creator.
-- ---------------------------------------------------------------------------------------------
create or replace function public.report_brick(p_brick text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := private.moderation_setting('reports_per_day')::integer;
  v_owner uuid;
  v_status text;
  v_count integer;
  v_open integer;
  v_id bigint;
  v_pulled boolean := false;
begin
  if v_user is null or not exists (select 1 from public.profiles p where p.id = v_user and p.deleted_at is null) then
    raise exception 'report_brick needs a signed-in player' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('broken', 'scary', 'hateful', 'sexual', 'copied', 'other') then
    raise exception 'report_brick: reason: broken, scary, hateful, sexual, copied or other' using errcode = '22023';
  end if;
  select b.submitted_by, b.status into v_owner, v_status from public.bricks b where b.id = p_brick;
  if not found or v_status = 'hidden' then
    raise exception 'report_brick: no brick % on the shelf', p_brick using errcode = 'P0002';
  end if;
  if v_owner = v_user then
    raise exception 'report_brick: the brick % is your own', p_brick using errcode = '42501';
  end if;
  -- One report at a time per player: two at once cannot both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.report_brick:' || v_user::text, 0));
  -- The same player's second report on the same brick changes nothing and is not counted.
  if exists (select 1 from public.brick_reports r where r.brick = p_brick and r.reporter = v_user) then
    return jsonb_build_object('brick', p_brick, 'reported', true, 'pulled', v_status = 'review');
  end if;
  select count(*) into v_count from public.brick_reports r where r.reporter = v_user and r.created_at > pg_catalog.now() - interval '1 day';
  if v_count >= v_limit then
    raise exception 'brick report limit: at most % brick reports a day per player', v_limit
      using errcode = 'check_violation', constraint = 'brick_reports_daily_limit',
        hint = 'The report is refused for good (the app drops it); the brick stays hidden on the device.';
  end if;
  insert into public.brick_reports (brick, reporter, reason) values (p_brick, v_user, p_reason) returning id into v_id;
  -- The first open report (from players whose report on this brick was never dismissed) pulls it for everyone.
  select count(distinct coalesce(r.reporter::text, 'report:' || r.id)) into v_open
  from public.brick_reports r
  where r.brick = p_brick and r.status = 'open'
    and not exists (
      select 1 from public.brick_reports d
      where d.brick = r.brick and d.reporter = r.reporter and d.status = 'dismissed'
    );
  update public.bricks b
  set status = 'review', updated_at = pg_catalog.now()
  where b.id = p_brick and b.status = 'published' and v_open >= greatest(1, private.moderation_setting('pull_threshold')::integer);
  if found then
    v_pulled := true;
    insert into private.moderation_log (game, action, from_status, to_status, reports, report, actor)
    values ('brick:' || p_brick, 'pull', 'published', 'review', v_open, v_id::text, 'first report');
  end if;
  return jsonb_build_object('brick', p_brick, 'reported', true, 'pulled', v_pulled or v_status = 'review');
end;
$$;

comment on function public.report_brick(text, text) is 'v2.0 step 16: a signed-in player (a guest too) reports a brick on the shelf that is not their own; the first report pulls it into review (off the shelf for everyone); at most reports_per_day a day.';

revoke all on function public.report_brick(text, text) from public, anon;
grant execute on function public.report_brick(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The review (the SQL editor, as the owner; docs/safety.md "The brick shelf").
-- ---------------------------------------------------------------------------------------------
create or replace view private.brick_review_queue as
select
  b.id as brick,
  b.title,
  b.creator,
  b.status,
  count(r.id) filter (where r.status = 'open')::integer as open_reports,
  count(distinct r.reporter) filter (where r.status = 'open')::integer as reporters,
  array_remove(array_agg(distinct r.reason) filter (where r.status = 'open'), null) as reasons,
  min(r.created_at) filter (where r.status = 'open') as first_report,
  max(r.created_at) filter (where r.status = 'open') as last_report,
  b.definition
from public.bricks b
join public.brick_reports r on r.brick = b.id
group by b.id
having b.status = 'review' or count(r.id) filter (where r.status = 'open') > 0
order by (b.status = 'review') desc, min(r.created_at) filter (where r.status = 'open');

comment on view private.brick_review_queue is 'v2.0 step 16: bricks pulled by a report (review) and bricks with open reports, pulled first, oldest first. The owner''s, in the SQL editor.';

revoke all on table private.brick_review_queue from public, anon, authenticated;

-- Fine: back on the shelf; its open reports are dismissed (their reporters cannot pull it again alone).
create or replace function private.restore_brick(p_brick text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
begin
  select b.status into v_from from public.bricks b where b.id = p_brick for update;
  if not found then
    raise exception 'restore_brick: no brick %', p_brick using errcode = 'P0002';
  end if;
  update public.bricks b set status = 'published', updated_at = pg_catalog.now() where b.id = p_brick;
  update public.brick_reports r set status = 'dismissed' where r.brick = p_brick and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('brick:' || p_brick, 'restore', v_from, 'published', v_reports, nullif(btrim(p_note), ''), session_user);
  return jsonb_build_object('brick', p_brick, 'action', 'restore', 'from', v_from, 'to', 'published', 'reports_dismissed', v_reports);
end;
$$;

-- Not fine: off the shelf for good; its open reports are upheld. The reason is required and logged.
create or replace function private.remove_brick(p_brick text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
  v_reports integer;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'remove_brick: say why (the reason is logged)' using errcode = '22023';
  end if;
  select b.status into v_from from public.bricks b where b.id = p_brick for update;
  if not found then
    raise exception 'remove_brick: no brick %', p_brick using errcode = 'P0002';
  end if;
  update public.bricks b set status = 'hidden', updated_at = pg_catalog.now() where b.id = p_brick;
  update public.brick_reports r set status = 'upheld' where r.brick = p_brick and r.status = 'open';
  get diagnostics v_reports = row_count;
  insert into private.moderation_log (game, action, from_status, to_status, reports, reason, actor)
  values ('brick:' || p_brick, 'remove', v_from, 'hidden', v_reports, btrim(p_reason), session_user);
  return jsonb_build_object('brick', p_brick, 'action', 'remove', 'from', v_from, 'to', 'hidden', 'reports_upheld', v_reports);
end;
$$;

comment on function private.restore_brick(text, text) is 'v2.0 step 16: the review puts a reported brick back on the shelf; its open reports are dismissed.';
comment on function private.remove_brick(text, text) is 'v2.0 step 16: the review takes a brick off the shelf for good; its open reports are upheld; the reason is logged.';

revoke all on function private.restore_brick(text, text) from public, anon, authenticated;
revoke all on function private.remove_brick(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. What stops a caller putting a brick on the shelf: step 15's, plus a brick waiting for its review.
-- ---------------------------------------------------------------------------------------------
create or replace function private.brick_publish_issue(p_user uuid, p_anonymous boolean, p_brick jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_deleted timestamptz;
  v_creator_status text;
  v_issue text;
  v_id text;
  v_owner uuid;
  v_status text;
  v_exists boolean;
begin
  select p.kind, p.deleted_at, p.creator_status into v_kind, v_deleted, v_creator_status
  from public.profiles p where p.id = p_user;
  if not found or coalesce(p_anonymous, false) or v_kind is distinct from 'account' or v_deleted is not null then
    return 'account: the shelf is for signed-in accounts';
  end if;
  v_issue := private.creator_brick_issue(p_brick);
  if v_issue is not null then
    return case when v_issue like 'pictures:%' then 'picture: ' else 'game: ' end || v_issue;
  end if;
  v_id := p_brick ->> 'brick';
  select b.submitted_by, b.status into v_owner, v_status from public.bricks b where b.id = v_id;
  v_exists := found;
  if v_exists and v_owner <> p_user then
    return format('owner: the brick %s belongs to another player', v_id);
  end if;
  if v_exists and v_status = 'hidden' then
    return format('removed: the brick %s was taken off the shelf', v_id);
  end if;
  -- v2.0 step 16: a brick a report pulled waits for the review; it cannot be put back by sending it again.
  if v_exists and v_status = 'review' then
    return format('paused: the brick %s waits for the review of a report', v_id);
  end if;
  if v_creator_status is distinct from 'visible' then
    return 'paused: the creator''s games wait for the review of a report';
  end if;
  return null;
end;
$$;

comment on function private.brick_publish_issue(uuid, boolean, jsonb) is 'v2.0 step 15: what stops a player putting a brick on the shelf (a message led by its category: account, game, picture, owner, removed, paused), or null. v2.0 step 16: a brick in review is paused.';

revoke all on function private.brick_publish_issue(uuid, boolean, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. A creator's deck (step 15's), its credits to a brick published or waiting for its review.
-- ---------------------------------------------------------------------------------------------
create or replace function private.creator_deck_issue(p_game jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['v', 'id', 'source', 'title', 'creator', 'tags', 'length', 'pack', 'tier', 'seed', 'daily', 'noRemix', 'lite', 'dials', 'counts', 'things', 'paths', 'beats', 'cards', 'bricks'];
  v_moods constant text[] := array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];
  v_kinds constant text[] := array['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress'];
  v_photo constant text := '^photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(webp|png)$';
  v_key text;
  v_value jsonb;
  v_art text;
  v_credit jsonb;
begin
  if p_game is null or jsonb_typeof(p_game) <> 'object' then
    return 'the game is not a JSON object';
  end if;
  -- The function holds the deck's JSON to 64 KB; jsonb's text form spaces it out, so SQL allows half as much again.
  if octet_length(p_game::text) > 98304 then
    return 'the game is over 64 KB';
  end if;
  for v_key in select jsonb_object_keys(p_game) loop
    if not (v_key = any (v_allowed)) then
      return format('%s: not a field of a game made in Studio (no preview or remix yet)', v_key);
    end if;
  end loop;
  if jsonb_typeof(p_game -> 'v') is distinct from 'number' or (p_game ->> 'v') <> '2' then
    return 'v: a deck says v: 2';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'id'), '') <> 'string' or (p_game ->> 'id') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'id: lower-case letters, digits and dashes, starting with a letter';
  end if;
  if p_game ? 'source' and p_game ->> 'source' is distinct from 'engine' then
    return 'source: a game made in Studio is an engine game';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'title'), '') <> 'string' or char_length(p_game ->> 'title') not between 1 and 60 then
    return 'title: 1 to 60 characters';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'tags'), '') <> 'array' or jsonb_array_length(p_game -> 'tags') > 3 then
    return 'tags: at most 3 moods';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'tags') loop
    if coalesce(jsonb_typeof(v_value), '') <> 'string' or not ((v_value #>> '{}') = any (v_moods)) then
      return 'tags: a mood of the vocabulary';
    end if;
  end loop;
  if (select count(distinct t) from jsonb_array_elements_text(p_game -> 'tags') t) <> jsonb_array_length(p_game -> 'tags') then
    return 'tags: a mood is listed twice';
  end if;
  if coalesce(p_game ->> 'length', '') not in ('short', 'medium') then
    return 'length: short or medium';
  end if;
  if p_game ? 'tier' and coalesce(p_game ->> 'tier', '') not in ('free', 'studio') then
    return 'tier: free or studio';
  end if;
  if p_game ? 'pack' and coalesce(p_game ->> 'pack', '') !~ '^[a-z][a-z0-9-]{0,39}$' then
    return 'pack: a pack''s id';
  end if;
  if coalesce(jsonb_typeof(p_game -> 'cards'), '') <> 'array' or jsonb_array_length(p_game -> 'cards') not between 1 and 50 then
    return 'cards: 1 to 50 cards';
  end if;
  for v_value in select jsonb_array_elements(p_game -> 'cards') loop
    if jsonb_typeof(v_value) <> 'object' or not (coalesce(v_value ->> 'kind', '') = any (v_kinds)) then
      return 'cards: each card one of the seven kinds';
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_game -> 'things'), '') <> 'array' or jsonb_array_length(p_game -> 'things') > 200 then
    return 'things: at most 200 things';
  end if;
  -- Every picture: the pack's slot, a checked picture's key (publish_issue checks whose and its screening) or a library picture.
  for v_art in select private.deck_pictures(p_game) loop
    if v_art is null or not (
      v_art ~ '^pack:[a-z][a-z0-9-]{0,39}$'
      or v_art ~ v_photo
      or v_art ~ '^/library/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*/[a-z][a-z0-9-]*\.svg$'
    ) then
      return 'pictures: a picture is the pack''s, a checked one or the library''s';
    end if;
  end loop;
  -- v2.0 step 15: the bricks it credits, each one on the shelf under that title and that creator's name; since v2.0 step 16
  -- one waiting for the review of a report still counts (a brick removed after the review does not).
  if p_game ? 'bricks' then
    if jsonb_typeof(p_game -> 'bricks') <> 'array' or jsonb_array_length(p_game -> 'bricks') > 16 then
      return 'bricks: at most 16 credits';
    end if;
    for v_credit in select jsonb_array_elements(p_game -> 'bricks') loop
      if jsonb_typeof(v_credit) <> 'object' or not exists (
        select 1 from public.bricks b
        where b.id = v_credit ->> 'id' and b.status in ('published', 'review') and b.title = v_credit ->> 'title' and b.creator = v_credit ->> 'creator'
      ) then
        return 'bricks: a credit is a brick on the shelf, its title and its creator''s name';
      end if;
    end loop;
  end if;
  return null;
end;
$$;

comment on function private.creator_deck_issue(jsonb) is 'v2.0 step 14d: the first thing wrong with a creator''s deck as far as SQL can check it (its fields, version, id, title, moods, length, tier, cards, things, pack and pictures), or null. The rest is the publish function''s (@sap/deck validateCreatorDeck). v2.0 step 15: a deck may credit bricks, each a published brick on the shelf under that title and creator; since step 16 a brick waiting for its review counts too.';

revoke all on function private.creator_deck_issue(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Delete my data: step 15's, plus the caller's brick reports keep no reporter.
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
  v_publishes integer;
  v_bricks integer;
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
  delete from public.game_bests where user_id = v_user;
  get diagnostics v_bests = row_count;
  update public.reports set reporter = null, note = null where reporter = v_user;
  get diagnostics v_reports = row_count;
  update public.profiles set deleted_at = now(), former_guest_id = null, age_band = null where id = v_user;
  update public.profiles set handle = null, avatar = null where id = v_user;
  return jsonb_build_object(
    'events', v_events, 'likes', v_likes, 'saves', v_saves, 'follows', v_follows, 'followers', v_followers,
    'history', v_history, 'challenges', v_challenges, 'taste', v_taste, 'days', v_days, 'games', v_games,
    'photos', v_photos, 'submissions', v_submissions, 'bests', v_bests, 'comments', v_comments, 'reports', v_reports,
    'publishes', v_publishes, 'bricks', v_bricks
  );
end
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

notify pgrst, 'reload schema';
