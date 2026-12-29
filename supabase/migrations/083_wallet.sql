-- Padel Wallet: one balance per club, made of the gift credit players already have (053) plus:
--   'cancel'  money back from a cancelled game, kept as credit          'change'  money back from moving to a cheaper time
--   'pack'    a pack bought at the club (pay $100, play with $110)      'mate'    credit another player sent
-- Also: the packs each club sells, and a record of every booking a player changed (what it cost or gave back).
-- Credit owed from late cancellations until now sat on the profile, where nothing could spend it: it moves in here.
-- Only the server reads and writes these. Safe to re-run.

begin;

alter table public.gift_cards drop constraint if exists gift_cards_source_check;
alter table public.gift_cards add constraint gift_cards_source_check check (source in ('sold', 'reward', 'pack', 'cancel', 'change', 'mate'));
alter table public.gift_cards drop constraint if exists gift_cards_amount_cents_check;
alter table public.gift_cards add constraint gift_cards_amount_cents_check check (amount_cents between 1 and 500000);
alter table public.gift_cards add column if not exists paid_cents integer;   -- a pack: what was paid (less than the credit)
alter table public.gift_cards add column if not exists booking_id uuid references public.bookings(id) on delete set null; -- the game it came from
alter table public.gift_cards add column if not exists warned_at timestamptz; -- told that it runs out soon
create unique index if not exists gift_cards_one_per_cancel on public.gift_cards (booking_id) where source = 'cancel';
create unique index if not exists gift_cards_one_per_pack on public.gift_cards (stripe_session_id) where source = 'pack';

alter table public.gift_card_uses drop constraint if exists gift_card_uses_status_check;
alter table public.gift_card_uses add constraint gift_card_uses_status_check check (status in ('held', 'used', 'released', 'sent'));
alter table public.gift_card_uses add column if not exists sent_to uuid references public.profiles(id) on delete set null;

create table if not exists public.wallet_packs (
  id           uuid primary key default gen_random_uuid(),
  venue_slug   text not null,
  pay_cents    integer not null check (pay_cents between 1000 and 100000),
  credit_cents integer not null check (credit_cents >= pay_cents and credit_cents <= pay_cents * 3 / 2),
  is_on        boolean not null default true,
  position     integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists wallet_packs_venue on public.wallet_packs (venue_slug, position);
alter table public.wallet_packs enable row level security;
revoke all on public.wallet_packs from anon, authenticated;

create table if not exists public.booking_changes (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid not null references public.bookings(id) on delete cascade,
  user_id           uuid references public.profiles(id) on delete set null,
  from_date date not null, from_start time not null, from_court uuid not null,
  to_date   date not null, to_start   time not null, to_court   uuid not null,
  price_nzd         numeric not null,             -- the court's price at the new time
  cents             integer not null,             -- the booker pays this much more (or gets it back, below zero)
  card_cents        integer not null default 0,   -- the part of that paid by card
  card_left_cents   integer not null default 0,   -- ...that hasn't been given back since
  status            text not null default 'waiting' check (status in ('waiting', 'done', 'refunded', 'dropped')),
  stripe_payment_id text,
  created_at        timestamptz not null default now(),
  done_at           timestamptz
);
create index if not exists booking_changes_booking on public.booking_changes (booking_id);
create index if not exists booking_changes_waiting on public.booking_changes (created_at) where status = 'waiting';
alter table public.booking_changes enable row level security;
revoke all on public.booking_changes from anon, authenticated;

-- As in 053, and credit sent to a mate has left the wallet too.
create or replace function public.gift_hold(p_user uuid, p_venue text, p_booking uuid, p_due integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  bal integer; want integer; rest integer; part integer; c record;
begin
  update gift_card_uses set status = 'released' where booking_id = p_booking and status = 'held';
  perform 1 from gift_cards where redeemed_by = p_user and venue_slug = p_venue and status = 'paid' for update;
  select coalesce(sum(left_cents), 0) into bal from (
    select g.amount_cents - coalesce((select sum(u.amount_cents) from gift_card_uses u where u.gift_card_id = g.id and u.status in ('held', 'used', 'sent')), 0) as left_cents
      from gift_cards g
     where g.redeemed_by = p_user and g.venue_slug = p_venue and g.status = 'paid' and (g.expires_on is null or g.expires_on >= current_date)
  ) x;
  if bal <= 0 or p_due <= 0 then return 0; end if;
  want := case when bal >= p_due then p_due else greatest(0, least(bal, p_due - 50)) end;
  rest := want;
  for c in
    select g.id, g.amount_cents - coalesce((select sum(u.amount_cents) from gift_card_uses u where u.gift_card_id = g.id and u.status in ('held', 'used', 'sent')), 0) as left_cents
      from gift_cards g
     where g.redeemed_by = p_user and g.venue_slug = p_venue and g.status = 'paid' and (g.expires_on is null or g.expires_on >= current_date)
     order by g.expires_on nulls last, g.redeemed_at
  loop
    exit when rest <= 0;
    part := least(c.left_cents, rest);
    if part > 0 then
      insert into gift_card_uses (gift_card_id, booking_id, user_id, amount_cents, status) values (c.id, p_booking, p_user, part, 'held');
      rest := rest - part;
    end if;
  end loop;
  return want - rest;
end $$;
revoke execute on function public.gift_hold(uuid, text, uuid, integer) from public, anon, authenticated;

-- Sends credit from one player to another at one club, all of it or nothing. It keeps the date it runs out (soonest
-- first), so passing credit on never shortens or stretches it. Returns the cents sent, 0 if there isn't enough.
create or replace function public.wallet_send(p_from uuid, p_to uuid, p_venue text, p_cents integer, p_message text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  bal integer; rest integer; part integer; c record; sender text; receiver record;
begin
  if p_cents <= 0 or p_from = p_to then return 0; end if;
  select split_part(trim(coalesce(nullif(nickname, ''), full_name, '')), ' ', 1) into sender from profiles where id = p_from;
  select full_name, email into receiver from profiles where id = p_to;
  if not found then return 0; end if;
  perform 1 from gift_cards where redeemed_by = p_from and venue_slug = p_venue and status = 'paid' for update;
  select coalesce(sum(g.amount_cents - coalesce((select sum(u.amount_cents) from gift_card_uses u where u.gift_card_id = g.id and u.status in ('held', 'used', 'sent')), 0)), 0) into bal
    from gift_cards g where g.redeemed_by = p_from and g.venue_slug = p_venue and g.status = 'paid' and (g.expires_on is null or g.expires_on >= current_date);
  if bal < p_cents then return 0; end if;
  rest := p_cents;
  for c in
    select g.id, g.expires_on, g.currency, g.amount_cents - coalesce((select sum(u.amount_cents) from gift_card_uses u where u.gift_card_id = g.id and u.status in ('held', 'used', 'sent')), 0) as left_cents
      from gift_cards g
     where g.redeemed_by = p_from and g.venue_slug = p_venue and g.status = 'paid' and (g.expires_on is null or g.expires_on >= current_date)
     order by g.expires_on nulls last, g.redeemed_at
  loop
    exit when rest <= 0;
    part := least(c.left_cents, rest);
    if part > 0 then
      insert into gift_card_uses (gift_card_id, user_id, amount_cents, status, sent_to) values (c.id, p_from, part, 'sent', p_to);
      insert into gift_cards (code, venue_slug, amount_cents, currency, buyer_id, buyer_name, to_name, to_email, message, status, paid_at, sent_at, redeemed_by, redeemed_at, expires_on, source)
        values ('WL-' || replace(gen_random_uuid()::text, '-', ''), p_venue, part, c.currency, p_from, sender, coalesce(receiver.full_name, 'Player'), coalesce(receiver.email, ''), p_message, 'paid', now(), now(), p_to, now(), c.expires_on, 'mate');
      rest := rest - part;
    end if;
  end loop;
  return p_cents - rest;
end $$;
revoke execute on function public.wallet_send(uuid, uuid, text, integer, text) from public, anon, authenticated;

-- Credit owed from late cancellations, moved from the profile (where it couldn't be spent) into the wallet at the club
-- it came from, good for a year from today. Each one moves once, however often this runs.
with moved as (
  insert into public.gift_cards (code, venue_slug, amount_cents, to_name, to_email, status, paid_at, sent_at, redeemed_by, redeemed_at, expires_on, source, booking_id)
  select 'WL-' || replace(gen_random_uuid()::text, '-', ''), c.venue_slug, b.refund_cents, coalesce(p.full_name, 'Player'), coalesce(p.email, ''), 'paid', now(), now(), b.user_id, now(), current_date + interval '1 year', 'cancel', b.id
    from public.bookings b join public.courts c on c.id = b.court_id join public.profiles p on p.id = b.user_id
   where b.refund_kind = 'credit' and b.refund_cents > 0
  on conflict (booking_id) where source = 'cancel' do nothing
  returning redeemed_by, amount_cents
)
update public.profiles p set credits = greatest(0, p.credits - m.dollars)
  from (select redeemed_by, round(sum(amount_cents) / 100.0)::int as dollars from moved group by redeemed_by) m where p.id = m.redeemed_by;

commit;
