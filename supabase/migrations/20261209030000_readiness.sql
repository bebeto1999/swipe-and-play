-- The owner's polish plan, point 3 (2026-12-09): "Ready to publish?", a checklist that ADVISES and never blocks. The
-- owner wants polished games without forcing creators. The rules are written once, in the engine
-- (packages/mminer/src/export/readiness.ts): the studio shows them on its publish step before the creator uploads, and
-- the review job on the owner's server (tools/review) works them out again from the build it checked and sends them with
-- the published game. This migration stores them; see docs/supabase.md "Readiness".
--
--   1. public.games.readiness: {"score": 0 to 100, "passed": true or false, "checks": [{"id": text, "ok": true or false}]}
--      as the review worked it out; null for every game the automated review did not publish (the catalog, the old
--      creator games, a review job older than this). Players read it (a column grant), as they read the rest of a
--      published game: the app gives a published Studio game whose readiness passed `ready: true`
--      (apps/web/src/catalog/studioGames.ts).
--   2. private.review_readiness(readiness): the job's readiness made tidy (only score, passed and each check's id and ok),
--      or null when it does not read: readiness is advice and never stops a game.
--   3. public.finish_review: the same signature and grants, copied whole from 20261208030000_reviews.sql; the listing
--      (p_game) may carry `readiness`, which the listing's check (private.review_game_issue) never sees and the games
--      row stores. A broken or unsafe game is refused exactly as before. open_review and close_review are untouched.
--
-- NOT APPLIED. Either order works: a review job that sends readiness to a finish_review without this migration has the
-- field refused ("readiness: not a field of a published game") and finishes again without it (tools/review worker.ts
-- finishPublished); an older job keeps working with it (no readiness: null); the app reads the column only when it is
-- there (apps/web/src/supabase/studioGamesSource.ts). Readiness is stored once both are up.
--
-- Idempotent. Every UPDATE and DELETE is qualified with WHERE (API requests run under pg_safeupdate).

-- ---------------------------------------------------------------------------------------------
-- 1. The column.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists readiness jsonb;

alter table public.games drop constraint if exists games_readiness_shape;
-- coalesce: a missing field makes the test null, which a check would let through.
alter table public.games add constraint games_readiness_shape check (
  readiness is null or coalesce(
    jsonb_typeof(readiness) = 'object' and jsonb_typeof(readiness -> 'score') = 'number'
    and jsonb_typeof(readiness -> 'passed') = 'boolean' and jsonb_typeof(readiness -> 'checks') = 'array',
    false
  )
);

comment on column public.games.readiness is 'The polish plan, point 3 (2026-12-09): the published Studio game''s "Ready to publish?" as the review worked it out: {score 0..100, passed, checks: [{id, ok}]} (packages/mminer/src/export/readiness.ts). Advice only; null when the automated review did not publish the game.';

-- Players read it as they read the rest of a published game (20261119040000_creators.sql: every column but submitted_by).
grant select (readiness) on table public.games to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. The job's readiness, made tidy.
-- ---------------------------------------------------------------------------------------------

-- {score: an integer 0 to 100, passed: true or false, checks: 1 to 16 of {id: a lower-case id (a letter, then letters,
-- digits or dashes, at most 32), each once, ok: true or false}}, in the job's order, any other field left out; null for
-- anything else (readiness is advice: what does not read is not stored, and the game is published all the same).
create or replace function private.review_readiness(p_readiness jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_ids text[] := '{}';
  v_checks jsonb := '[]'::jsonb;
  v_score numeric;
begin
  if p_readiness is null or jsonb_typeof(p_readiness) <> 'object' then
    return null;
  end if;
  if jsonb_typeof(p_readiness -> 'score') is distinct from 'number' or jsonb_typeof(p_readiness -> 'passed') is distinct from 'boolean'
    or jsonb_typeof(p_readiness -> 'checks') is distinct from 'array' then
    return null;
  end if;
  v_score := (p_readiness ->> 'score')::numeric;
  if v_score <> trunc(v_score) or v_score < 0 or v_score > 100 then
    return null;
  end if;
  if jsonb_array_length(p_readiness -> 'checks') not between 1 and 16 then
    return null;
  end if;
  for v_item in select e.value from jsonb_array_elements(p_readiness -> 'checks') with ordinality as e(value, i) order by e.i loop
    if jsonb_typeof(v_item) is distinct from 'object' or jsonb_typeof(v_item -> 'id') is distinct from 'string'
      or jsonb_typeof(v_item -> 'ok') is distinct from 'boolean' or (v_item ->> 'id') !~ '^[a-z][a-z0-9-]{0,31}$'
      or (v_item ->> 'id') = any (v_ids) then
      return null;
    end if;
    v_ids := v_ids || (v_item ->> 'id');
    v_checks := v_checks || jsonb_build_array(jsonb_build_object('id', v_item ->> 'id', 'ok', (v_item ->> 'ok')::boolean));
  end loop;
  return jsonb_build_object('score', v_score::integer, 'passed', (p_readiness ->> 'passed')::boolean, 'checks', v_checks);
end;
$$;

comment on function private.review_readiness(jsonb) is 'The polish plan, point 3 (2026-12-09): a published game''s readiness as the review job sent it, made tidy ({score 0..100, passed, checks: 1..16 of {id, ok}}), or null when it does not read (never an error: readiness is advice).';

revoke all on function private.review_readiness(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. finish_review: 20261208030000_reviews.sql's, copied whole; the readiness stored with a published game.
-- ---------------------------------------------------------------------------------------------

-- Finishes a review the job holds (reviewing only): published, refused (with at least one reason) or error. The title the
-- job read is kept either way (p_game null when it could read none). Published: the listing checked
-- (private.review_game_issue), then, in the same transaction, the games row: id u- and the first 12 hex digits of the
-- review id, source submitted, template html5 (as every build game), build_url /u/<id>/, the publisher as the creator (its
-- handle, else its first name: the name on the card as close_publish writes it), submitted_by the publisher (its Delete
-- my data takes the game; its age band keeps counts off a teen's game), published now. A publisher that may no longer
-- publish (deleted, under 13 or no band, held by a report) makes it refused with the reason account instead.
-- 2026-12-09 (the polish plan, point 3): the listing may also carry the game's readiness ({score, passed, checks}, the
-- job's "Ready to publish?"): it is left out of the listing's check and stored as games.readiness made tidy by
-- private.review_readiness, or null when it does not read. Readiness never refuses a game nor fails the finish.
create or replace function public.finish_review(p_secret text, p_id uuid, p_verdict text, p_reasons jsonb default null, p_game jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_status text;
  v_reasons jsonb;
  v_issue text;
  v_title text;
  v_kind text;
  v_band text;
  v_deleted timestamptz;
  v_creator_status text;
  v_handle text;
  v_creator text;
  v_game text;
  v_verdict text := p_verdict;
  v_at timestamptz := pg_catalog.now();
begin
  if not private.review_job_secret_ok(p_secret) then
    raise exception 'finish_review: only the review job finishes a review' using errcode = '42501';
  end if;
  if v_verdict is null or v_verdict not in ('published', 'refused', 'error') then
    raise exception 'finish_review: unknown verdict % (published, refused, error)', coalesce(v_verdict, '(none)') using errcode = '22023';
  end if;
  select r.user_id, r.status into v_user, v_status from public.reviews r where r.id = p_id for update;
  if v_status is null then
    raise exception 'finish_review: no review %', p_id using errcode = 'P0002';
  end if;
  if v_status <> 'reviewing' then
    raise exception 'finish_review: % is %, not reviewing', p_id, v_status using errcode = '22023';
  end if;
  v_reasons := private.review_reasons(p_reasons);
  if v_verdict = 'refused' and jsonb_array_length(v_reasons) = 0 then
    raise exception 'finish_review: a refusal needs at least one reason' using errcode = '22023';
  end if;
  if v_verdict <> 'refused' and jsonb_array_length(v_reasons) > 0 then
    raise exception 'finish_review: only a refusal has reasons' using errcode = '22023';
  end if;
  if v_verdict = 'published' then
    v_issue := private.review_game_issue(case when jsonb_typeof(p_game) = 'object' then p_game - 'readiness' else p_game end);
    if v_issue is not null then
      raise exception 'finish_review: game: %', v_issue using errcode = '22023';
    end if;
    v_title := btrim(p_game ->> 'title');
  elsif p_game is not null and jsonb_typeof(p_game) <> 'null' then
    if jsonb_typeof(p_game) <> 'object' or (p_game ? 'title' and jsonb_typeof(p_game -> 'title') not in ('string', 'null')) then
      raise exception 'finish_review: game: an object with the title the job read' using errcode = '22023';
    end if;
    v_title := nullif(btrim(left(btrim(regexp_replace(coalesce(p_game ->> 'title', ''), '[[:cntrl:]]+', ' ', 'g')), 60)), '');
  end if;

  if v_verdict = 'published' then
    -- The publisher as of now (claim_review said it at the claim; minutes may have passed).
    select p.kind, p.age_band, p.deleted_at, p.creator_status, p.handle into v_kind, v_band, v_deleted, v_creator_status, v_handle
    from public.profiles p where p.id = v_user;
    if v_kind is distinct from 'account' or v_deleted is not null or v_band is null or v_band not in ('adult', 'teen') or v_creator_status is distinct from 'visible' then
      v_verdict := 'refused';
      v_reasons := '[{"reason":"account"}]'::jsonb;
    else
      v_game := 'u-' || left(replace(p_id::text, '-', ''), 12);   -- @sap/shared studioGameId
      v_creator := coalesce(v_handle, private.creator_name(v_user, false));
      insert into public.games (id, source, template, title, creator, creator_handle, creator_hidden, category, moods, length, definition, build_url, preview, handle_mode, status, submitted_by, published_at, created_at, updated_at, readiness)
      values (
        v_game, 'submitted', 'html5', v_title, v_creator, v_handle, false, p_game ->> 'category',
        array(select jsonb_array_elements_text(p_game -> 'moods')), p_game ->> 'length', null, '/u/' || v_game || '/', null,
        coalesce((p_game ->> 'handleMode')::boolean, false), 'published', v_user, v_at, v_at, v_at,
        private.review_readiness(p_game -> 'readiness')
      );
    end if;
  end if;

  update public.reviews r
  set status = v_verdict, reasons = v_reasons, game = v_game, title = coalesce(v_title, r.title), finished_at = v_at
  where r.id = p_id and r.status = 'reviewing';
  return (
    select jsonb_build_object('id', r.id, 'status', r.status, 'game', r.game, 'title', r.title, 'reasons', r.reasons)
    from public.reviews r where r.id = p_id
  );
end;
$$;

comment on function public.finish_review(text, uuid, text, jsonb, jsonb) is 'The merge, step 7: the review job finishes a review it holds: published (the games row added in the same transaction: u-<12 hex>, submitted, /u/<id>/, the publisher''s, with its readiness when the job sent one that reads), refused with calm reasons, or error; refused without the job''s secret. 2026-12-09: games.readiness.';

revoke all on function public.finish_review(text, uuid, text, jsonb, jsonb) from public;
grant execute on function public.finish_review(text, uuid, text, jsonb, jsonb) to anon, authenticated;
