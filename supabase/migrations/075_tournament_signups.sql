-- Tournament sign-ups and entry fees (075).
-- Players join (and pay) themselves; when it's full they join a waiting list.

-- Sign-up settings on the tournament, and a start time for the day.
alter table public.tournaments add column if not exists start_time        time;
alter table public.tournaments add column if not exists end_time          time;
alter table public.tournaments add column if not exists signup_open       boolean not null default false;
alter table public.tournaments add column if not exists entry_cents       integer not null default 0 check (entry_cents >= 0);
alter table public.tournaments add column if not exists max_players       integer check (max_players > 0);
alter table public.tournaments add column if not exists signup_closes_at  timestamptz;
alter table public.tournaments add column if not exists refund_hours      integer not null default 24 check (refund_hours >= 0);
alter table public.tournaments add column if not exists members_only      boolean not null default false;
alter table public.tournaments add column if not exists waitlist          boolean not null default true;
alter table public.tournaments add column if not exists prizes            text;
alter table public.tournaments add column if not exists cancelled_reason  text;

-- A tournament can now be cancelled (everyone refunded).
alter table public.tournaments drop constraint if exists tournaments_status_check;
alter table public.tournaments add constraint tournaments_status_check check (status in ('draft', 'in_progress', 'completed', 'cancelled'));

-- One row per player who joins or waits.
--   paying   : sent to pay, holding a spot for a short while
--   paid     : in (also has a row in tournament_players)
--   waiting  : on the waiting list (in order of joining)
--   offered  : a spot opened and is held for them until offered_until
--   left / removed / refunded / lapsed : no longer in
create table if not exists public.tournament_entries (
  id                  uuid primary key default gen_random_uuid(),
  tournament_id       uuid not null references public.tournaments(id) on delete cascade,
  user_id             uuid not null references public.profiles(id) on delete cascade,
  status              text not null check (status in ('paying', 'paid', 'waiting', 'offered', 'left', 'removed', 'refunded', 'lapsed')),
  amount_cents        integer not null default 0,
  offered_until       timestamptz,
  stripe_session_id   text,
  stripe_payment_id   text,
  tournament_player_id uuid references public.tournament_players(id) on delete set null,
  created_at          timestamptz not null default now(),
  paid_at             timestamptz,
  ended_at            timestamptz,
  reminded_at         timestamptz
);
create index if not exists tournament_entries_tournament_idx on public.tournament_entries(tournament_id, status, created_at);
-- Only one live entry per player per tournament.
create unique index if not exists tournament_entries_one_live on public.tournament_entries(tournament_id, user_id)
  where status in ('paying', 'paid', 'waiting', 'offered');
alter table public.tournament_entries enable row level security;
-- Read and written only by the server (admin client); no policies for players.
