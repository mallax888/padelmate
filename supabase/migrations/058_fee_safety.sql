-- Fee safety. PadelMate's fee for a club can only change on notice: a change is scheduled for a date (at least 30 days
-- out by default), the club owner is told straight away, and the new fee starts by itself on that date. Every change
-- is kept here for good, as the club's fee history (who, from what, to what, announced when, started when).
--
-- Also lowers the most PadelMate's fee can ever be from 20% to 10%, so a slip of the finger can't do much harm.
-- Only the server reads or writes these (no policies for players or owners; owners see their history through the app).
--
-- Safe to re-run.

begin;

create table if not exists public.club_fee_changes (
  id            uuid primary key default gen_random_uuid(),
  venue_slug    text not null,
  old_percent   numeric(5,2) not null,
  old_fixed     numeric(6,2) not null default 0,
  new_percent   numeric(5,2) not null check (new_percent >= 0 and new_percent <= 10),
  new_fixed     numeric(6,2) not null default 0 check (new_fixed >= 0 and new_fixed <= 5),
  starts_at     timestamptz not null,           -- when the new fee applies (payments from then on)
  announced_at  timestamptz not null default now(),
  applied_at    timestamptz,                    -- when it was switched on (null: still to come)
  cancelled_at  timestamptz,                    -- called off before it started
  changed_by    uuid references public.profiles(id) on delete set null,
  note          text check (note is null or char_length(note) <= 300),
  created_at    timestamptz not null default now()
);
create index if not exists club_fee_changes_venue on public.club_fee_changes (venue_slug, created_at desc);
create index if not exists club_fee_changes_due on public.club_fee_changes (starts_at) where applied_at is null and cancelled_at is null;
-- One change waiting per club at a time.
create unique index if not exists club_fee_changes_one_waiting on public.club_fee_changes (venue_slug) where applied_at is null and cancelled_at is null;
alter table public.club_fee_changes enable row level security;
revoke all on public.club_fee_changes from anon, authenticated;

-- The fee itself can never go above 10% (it was 20%).
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.club_stripe_accounts'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%fee_percent%'
  loop
    execute format('alter table public.club_stripe_accounts drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.club_stripe_accounts add constraint club_stripe_accounts_fee_percent_check check (fee_percent >= 0 and fee_percent <= 10);

commit;
