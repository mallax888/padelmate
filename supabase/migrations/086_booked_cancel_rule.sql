-- 086: a booking keeps the cancellation rule it was made under. The club's rule is copied onto each booking as it is
-- made, so changing the rule later only affects new bookings. Tournament entries keep their refund time the same way.
-- The database does the copying, whatever made the booking, and ignores anything a browser sends.
-- Games already booked get the club's rule as it is today. Safe to run again.
begin;

alter table public.bookings
  add column if not exists cancel_hours integer,
  add column if not exists cancel_after text;
alter table public.tournament_entries
  add column if not exists refund_hours integer;

create or replace function public.stamp_cancel_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select cr.free_hours, cr.after_action into r
    from public.cancellation_rules cr
    join public.courts c on c.venue_slug = cr.venue_slug
   where c.id = new.court_id;
  new.cancel_hours := coalesce(r.free_hours, 24);
  new.cancel_after := coalesce(r.after_action, 'half');
  return new;
end $$;
drop trigger if exists stamp_cancel_rule on public.bookings;
create trigger stamp_cancel_rule before insert on public.bookings
  for each row execute function public.stamp_cancel_rule();

-- Someone on the waiting list agrees to the rule when they take the spot, so it is copied again then.
create or replace function public.stamp_entry_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or (old.status in ('waiting', 'offered') and new.status in ('paying', 'paid')) then
    new.refund_hours := coalesce((select t.refund_hours from public.tournaments t where t.id = new.tournament_id), 24);
  end if;
  return new;
end $$;
drop trigger if exists stamp_entry_refund on public.tournament_entries;
create trigger stamp_entry_refund before insert or update on public.tournament_entries
  for each row execute function public.stamp_entry_refund();

update public.bookings b
   set cancel_hours = coalesce(cr.free_hours, 24), cancel_after = coalesce(cr.after_action, 'half')
  from public.courts c left join public.cancellation_rules cr on cr.venue_slug = c.venue_slug
 where c.id = b.court_id and b.cancel_hours is null and b.status <> 'cancelled' and b.date >= current_date - 1;
update public.tournament_entries e
   set refund_hours = coalesce(t.refund_hours, 24)
  from public.tournaments t
 where t.id = e.tournament_id and e.refund_hours is null and e.status in ('paying', 'paid', 'waiting', 'offered');

commit;
notify pgrst, 'reload schema';
