-- v1.1 step 2 (soctabs): the bottom tab bar logs `nav {tab, from}` (packages/shared/src/events.ts,
-- docs/events.md). EVENT_NAMES is closed on the server too (20261118130100_events.sql): the events
-- table's name check gains 'nav'. Idempotent: the column check (Postgres names it events_name_check)
-- is dropped and added again with the whole list (apps/web/src/supabase/schema.test.ts compares the
-- last list in the migrations with EVENT_NAMES). Nothing else changes: the hourly aggregation counts
-- the game-level names it knows and leaves an app-level `nav` to the raw rows (14 days).

alter table public.events drop constraint if exists events_name_check;
alter table public.events add constraint events_name_check check (name in (
    'app-open', 'welcome-play', 'feed-order', 'variant', 'taste', 'impression', 'preview-watch',
    'skip', 'play-start', 'hold-20s', 'score', 'play-exit', 'replay', 'return', 'like', 'save',
    'share', 'challenge', 'best', 'report', 'settings', 'ad', 'nav'
  ));
