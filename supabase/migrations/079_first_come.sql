-- First come, first serve: an open spot on a game (a booking_splits row with an invite link and no player yet) is
-- only taken by paying. While someone is on the payment page the spot is held for them for 10 minutes, so two people
-- can't pay for the same last spot; if the hold runs out and someone else takes it, a late payment is refunded.
alter table public.booking_splits add column if not exists held_by uuid references public.profiles(id) on delete set null;
alter table public.booking_splits add column if not exists held_until timestamptz;
