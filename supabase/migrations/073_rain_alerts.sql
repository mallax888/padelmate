-- Rain alerts for outdoor games (073).
-- One row per booking once a rain alert has gone out: when, how wet, and what the booker chose.
create table if not exists public.rain_alerts (
  booking_id     uuid primary key references public.bookings(id) on delete cascade,
  rain_pct       int not null,
  first_sent_at  timestamptz not null default now(),
  second_sent_at timestamptz,
  choice         text check (choice in ('keep', 'indoor', 'moved', 'cancelled')),
  chosen_at      timestamptz
);
alter table public.rain_alerts enable row level security;
-- Read and written only by the server (admin client); no policies for players.

-- Each club decides whether a game cancelled because of rain is refunded in full (on unless the club turns it off).
alter table public.cancellation_rules add column if not exists rain_refund boolean not null default true;
