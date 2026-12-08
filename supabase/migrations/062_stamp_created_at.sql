-- 062: when a player adds a booking, a share, a notification or an open game straight from their browser, the time
-- it was made is the database's clock, never one the browser sends. A booking stamped "made in 2030" was never seen
-- by the 20-minute release of unpaid bookings, so a court could be held without paying. Rows written by the server
-- (the service role) and by staff keep whatever time they give.
begin;

create or replace function public.stamp_created_at() returns trigger
language plpgsql as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    new.created_at := now();
  end if;
  return new;
end $$;

drop trigger if exists stamp_created_at on public.bookings;
create trigger stamp_created_at before insert on public.bookings for each row execute function public.stamp_created_at();
drop trigger if exists stamp_created_at on public.booking_splits;
create trigger stamp_created_at before insert on public.booking_splits for each row execute function public.stamp_created_at();
drop trigger if exists stamp_created_at on public.notifications;
create trigger stamp_created_at before insert on public.notifications for each row execute function public.stamp_created_at();
drop trigger if exists stamp_created_at on public.open_matches;
create trigger stamp_created_at before insert on public.open_matches for each row execute function public.stamp_created_at();

commit;
