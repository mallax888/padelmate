-- Leagues that run themselves (lib/leagues.ts, lib/leagues-server.ts, /leagues).
--
-- leagues:        one league at one club: the night and times it's played, the date it starts, how many pairs in a
--                 division, the entry fee per pair, and the courts it uses. Status: signup -> running -> finished.
-- league_teams:   a pair entered in a league. Paid entries are 'paid' (free leagues go straight to 'paid'); 'unpaid'
--                 is waiting on the card payment; 'withdrawn' left before it started. division is set at the start.
-- league_matches: one fixture: the round, the two pairs, the court booked for it (booking_id) and the result
--                 (winner 1 or 2, or 'draw'). subs records anyone standing in for a player that night.
--
-- Only the server reads or writes these (players go through /api/leagues), so everyone else is locked out.
-- Player ids are kept without foreign keys to profiles on purpose (see 065): links between these tables and
-- profiles/bookings could give the database's API a second path between bookings and profiles.
--
-- Safe to re-run.
begin;

create table if not exists public.leagues (
  id              uuid primary key default gen_random_uuid(),
  venue_slug      text not null,
  name            text not null check (char_length(name) between 2 and 60),
  night           int not null check (night between 0 and 6),        -- 0 Sunday ... 6 Saturday
  start_time      time not null,
  end_time        time not null,
  match_minutes   int not null default 90 check (match_minutes between 45 and 180),
  starts_on       date not null,
  division_size   int not null default 6 check (division_size between 3 and 12),
  entry_cents     int not null default 0 check (entry_cents >= 0),
  court_ids       uuid[] not null default '{}',
  status          text not null default 'signup' check (status in ('signup', 'running', 'finished', 'cancelled')),
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index if not exists leagues_venue on public.leagues (venue_slug, status);
alter table public.leagues enable row level security;
revoke all on public.leagues from anon, authenticated;

create table if not exists public.league_teams (
  id                 uuid primary key default gen_random_uuid(),
  league_id          uuid not null references public.leagues(id) on delete cascade,
  player1            uuid not null,
  player2            uuid not null,
  status             text not null default 'unpaid' check (status in ('unpaid', 'paid', 'withdrawn')),
  division           int,
  stripe_session_id  text,
  stripe_payment_id  text,
  created_at         timestamptz not null default now(),
  check (player1 <> player2)
);
create index if not exists league_teams_league on public.league_teams (league_id);
alter table public.league_teams enable row level security;
revoke all on public.league_teams from anon, authenticated;

create table if not exists public.league_matches (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references public.leagues(id) on delete cascade,
  division    int not null,
  round       int not null,
  team1       uuid not null,
  team2       uuid not null,
  date        date not null,
  start_time  time not null,
  court_id    uuid,
  booking_id  uuid,
  winner      text check (winner in ('1', '2', 'draw')),
  subs        jsonb not null default '{}',
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists league_matches_league on public.league_matches (league_id, round);
create index if not exists league_matches_booking on public.league_matches (booking_id) where booking_id is not null;
alter table public.league_matches enable row level security;
revoke all on public.league_matches from anon, authenticated;

commit;
