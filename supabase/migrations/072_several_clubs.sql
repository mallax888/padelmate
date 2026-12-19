-- 072: one login, several clubs.
-- club_access lists every club a team member (investor or manager) can run. The club they are looking at right now
-- stays in profiles.managed_venue_slug, so every existing "only your club" rule keeps working unchanged; switching
-- clubs just changes that column, and only to a club listed here. Safe to run more than once.
create table if not exists public.club_access (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  venue_slug  text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, venue_slug)
);
create index if not exists club_access_venue on public.club_access (venue_slug);
alter table public.club_access enable row level security;
revoke all on public.club_access from anon, authenticated;
grant all on public.club_access to service_role;

-- Everyone already on a club team keeps their club.
insert into public.club_access (user_id, venue_slug)
  select id, managed_venue_slug from public.profiles
  where role in ('admin', 'staff') and managed_venue_slug is not null
on conflict do nothing;

-- "Add another club": a request from an investor who already has an account, and the club to copy the set-up from.
alter table public.club_requests add column if not exists requested_by uuid;
alter table public.club_requests add column if not exists copy_from text;
