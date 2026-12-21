-- Live scoring for Americano and Mexicano (074).
-- The running score of a match while it is being played, point by point, from the court's scoring phone.
-- The final score still goes in team1_score / team2_score when the match is confirmed.
alter table public.tournament_matches add column if not exists live_team1   integer check (live_team1 >= 0);
alter table public.tournament_matches add column if not exists live_team2   integer check (live_team2 >= 0);
alter table public.tournament_matches add column if not exists live_version integer not null default 0;
alter table public.tournament_matches add column if not exists live_by      uuid references public.profiles(id) on delete set null;
alter table public.tournament_matches add column if not exists live_at      timestamptz;
