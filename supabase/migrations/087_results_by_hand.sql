-- 087: a score typed in by hand (a game that wasn't booked here) waits for another player's Yes too, like one from a
-- booking. The result can stand without a booking, keeps its note, and the same submission can't be saved twice.
-- Until this is run, scores typed in by hand count straight away, as before. Safe to run again.
begin;

alter table public.result_claims alter column booking_id drop not null;
alter table public.result_claims
  add column if not exists notes text,
  add column if not exists client_key text;
create unique index if not exists result_claims_client_key on public.result_claims (client_key) where client_key is not null;

notify pgrst, 'reload schema';

commit;
