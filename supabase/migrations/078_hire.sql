-- Racket and ball hire. A club turns it on and sets its prices (Club settings › Hire); after booking, players add gear
-- and pay for it as a small second payment; the front desk sees what to hand out (Today › Hire today).
create table if not exists public.club_hire (
  venue_slug    text primary key,
  enabled       boolean not null default false,
  racket_price  numeric(8,2),          -- null: rackets not offered
  racket_stock  integer not null default 0 check (racket_stock between 0 and 200),
  balls_price   numeric(8,2),          -- null: balls not offered (a tube, the player keeps it)
  updated_at    timestamptz not null default now()
);

create table if not exists public.booking_hires (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid not null references public.bookings(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,
  venue_slug        text not null,
  rackets           integer not null default 0 check (rackets between 0 and 8),
  balls             integer not null default 0 check (balls between 0 and 6),
  amount            numeric(8,2) not null check (amount >= 0),
  currency          text not null default 'nzd',
  status            text not null default 'pending' check (status in ('pending', 'paid', 'refunded', 'cancelled')),
  stripe_session_id text,
  stripe_payment_id text,
  created_at        timestamptz not null default now(),
  paid_at           timestamptz,
  handed_out_at     timestamptz,
  returned_at       timestamptz,
  check (rackets + balls > 0)
);
create index if not exists booking_hires_booking on public.booking_hires (booking_id);
create index if not exists booking_hires_venue on public.booking_hires (venue_slug, status);

alter table public.club_hire enable row level security;
alter table public.booking_hires enable row level security;
-- No policies: the server reads and writes both, after checking who is asking.
