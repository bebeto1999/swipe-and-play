-- The merge (2026-12-08): run in the SAME query as, and just before, 20261208010000_remove_engine_games.sql (the owner's
-- "keeps a data dump of those rows"). Tested in the dry runs of 2026-12-08 on the live project.
-- The copy the owner keeps of what 20261208010000_remove_engine_games.sql removes, taken in the same query, just before it.
-- A private schema the API does not expose; nobody but the database's admin can read it.
create schema if not exists backup_20261208;
revoke all on schema backup_20261208 from public, anon, authenticated;
create table backup_20261208.games as select * from public.games where source = 'engine';
create table backup_20261208.comments as select * from public.comments where game_id in (select id from backup_20261208.games);
create table backup_20261208.comment_reports as select * from public.comment_reports where comment_id in (select id from backup_20261208.comments);
create table backup_20261208.game_records as select * from public.game_records where game in (select id from backup_20261208.games);
create table backup_20261208.likes as select * from public.likes where game in (select id from backup_20261208.games);
create table backup_20261208.saves as select * from public.saves where game in (select id from backup_20261208.games);
create table backup_20261208.play_history as select * from public.play_history where game in (select id from backup_20261208.games);
create table backup_20261208.challenges as select * from public.challenges where game in (select id from backup_20261208.games);
create table backup_20261208.game_bests as select * from public.game_bests where game in (select id from backup_20261208.games);
create table backup_20261208.events as select * from public.events where game in (select id from backup_20261208.games);
create table backup_20261208.event_hourly as select * from public.event_hourly where game in (select id from backup_20261208.games);
create table backup_20261208.game_scores as select * from public.game_scores where game in (select id from backup_20261208.games);
create table backup_20261208.game_exit_hist as select * from public.game_exit_hist where game in (select id from backup_20261208.games);
alter table backup_20261208.games enable row level security;
alter table backup_20261208.comments enable row level security;
alter table backup_20261208.comment_reports enable row level security;
alter table backup_20261208.game_records enable row level security;
alter table backup_20261208.likes enable row level security;
alter table backup_20261208.saves enable row level security;
alter table backup_20261208.play_history enable row level security;
alter table backup_20261208.challenges enable row level security;
alter table backup_20261208.game_bests enable row level security;
alter table backup_20261208.events enable row level security;
alter table backup_20261208.event_hourly enable row level security;
alter table backup_20261208.game_scores enable row level security;
alter table backup_20261208.game_exit_hist enable row level security;
do $$
begin
  raise notice 'backup_20261208: % games, % comments, % likes, % play_history, % events', (select count(*) from backup_20261208.games),
    (select count(*) from backup_20261208.comments), (select count(*) from backup_20261208.likes),
    (select count(*) from backup_20261208.play_history), (select count(*) from backup_20261208.events);
end;
$$;
