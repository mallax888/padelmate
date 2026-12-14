-- Two everyday helpers:
--
-- bookings.checked_in_at: the desk taps "Arrived" on Today as players walk in. Only a record of what happened;
--                         nothing is charged or refunded.
-- result_claims:          "Who won?" on a player's Home after a game. One player says who won (and the score if they
--                         like); it only counts once another player in the game taps Yes. No sends it back.
-- result_skips:           a player who tapped Skip on a game isn't asked about it again.
--
-- Only the server reads and writes these (through the app's own routes). Safe to re-run.
begin;

alter table public.bookings add column if not exists checked_in_at timestamptz;

create table if not exists public.result_claims (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references public.bookings(id) on delete cascade,
  team1         uuid[] not null,
  team2         uuid[] not null,
  sets          jsonb not null default '[]'::jsonb,
  winner_team   smallint not null check (winner_team in (1, 2)),
  claimed_by    uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'waiting' check (status in ('waiting', 'confirmed', 'rejected')),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  match_id      uuid references public.matches(id) on delete set null,
  created_at    timestamptz not null default now()
);
-- One result waiting per game at a time.
create unique index if not exists result_claims_one_waiting on public.result_claims (booking_id) where status = 'waiting';
create index if not exists result_claims_booking on public.result_claims (booking_id);
alter table public.result_claims enable row level security;
revoke all on public.result_claims from anon, authenticated;

-- No foreign keys here on purpose: a table keyed on (player, booking) with links to both would look to the database's
-- API like a join between bookings and profiles, and every "booking with its player's name" read in the app would
-- stop working ("more than one relationship found"). Old rows are harmless; nothing reads them once a game is past.
create table if not exists public.result_skips (
  user_id     uuid not null,
  booking_id  uuid not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, booking_id)
);
alter table public.result_skips drop constraint if exists result_skips_user_id_fkey;
alter table public.result_skips drop constraint if exists result_skips_booking_id_fkey;
alter table public.result_skips enable row level security;
revoke all on public.result_skips from anon, authenticated;

commit;
