-- "Tell me when a game opens" on Open play. A player who switches it on gets a bell notice and a phone alert when a new
-- open game appears at their home club around their level: at most one a day. open_matches.alerted_at marks a game
-- whose alert has gone out, so each game is announced once.
--
-- Only the server reads and writes these. Safe to re-run.

begin;

alter table public.profiles add column if not exists open_play_alerts boolean not null default false;
alter table public.open_matches add column if not exists alerted_at timestamptz;
create index if not exists open_matches_to_alert on public.open_matches (created_at) where alerted_at is null;

commit;
