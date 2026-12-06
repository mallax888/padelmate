-- Lessons (version 1: private lessons). A club's coaches, each with what they teach, their prices for 30, 60 and 90
-- minutes, and their weekly hours. A lesson is a booking like any other (it holds a court, shows on the board, is paid,
-- cancelled and refunded the same way) with coach_id set to the coach. The server makes lesson bookings and sets their
-- price from the coach's prices; players can't insert one themselves. A coach can't be in two lessons at once.
-- Safe to re-run.

begin;

create table if not exists public.coaches (
  id          uuid primary key default gen_random_uuid(),
  venue_slug  text not null,
  name        text not null check (char_length(name) between 1 and 60),
  focus       text check (char_length(focus) <= 80),
  price_30    numeric(10,2) check (price_30 is null or price_30 > 0),
  price_60    numeric(10,2) check (price_60 is null or price_60 > 0),
  price_90    numeric(10,2) check (price_90 is null or price_90 > 0),
  hours       jsonb,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists coaches_venue on public.coaches (venue_slug) where active;
alter table public.coaches enable row level security;
revoke all on public.coaches from anon, authenticated;
grant select on public.coaches to authenticated;
drop policy if exists "Players can see active coaches" on public.coaches;
create policy "Players can see active coaches" on public.coaches for select to authenticated using (active);

alter table public.bookings add column if not exists coach_id uuid references public.coaches(id) on delete set null;
create index if not exists bookings_coach on public.bookings (coach_id, date) where coach_id is not null;

-- A coach is in one lesson at a time.
alter table public.bookings drop constraint if exists bookings_coach_no_overlap;
alter table public.bookings add constraint bookings_coach_no_overlap
  exclude using gist (coach_id with =, period with &&)
  where (coach_id is not null and status in ('pending', 'confirmed'));

-- Players still start only plain, unpaid court bookings (045, 053): never a lesson.
drop policy if exists "Users can create bookings" on public.bookings;
create policy "Users can create bookings" on public.bookings for insert with check (
  auth.uid() = user_id
  and date >= (current_date - interval '1 day') and date <= (current_date + interval '180 days')
  and status = 'confirmed' and payment_method = 'card'
  and stripe_payment_id is null and paid_cents is null and pay_by is null and regular_id is null and refund_cents is null
  and gift_cents is null and coach_id is null
);

commit;
