-- The club's starter pack: "Your first week", five launch steps with a tick each. Some tick themselves from the club's
-- own data (an open play game, an offer sent); the rest are ticked by the owner or a manager. One row per club per step.
--
-- Only the server reads and writes this, through the app's own route. Safe to re-run.

begin;

create table if not exists public.starter_pack (
  venue_slug  text not null,
  step        text not null check (step in ('message', 'poster', 'open-play', 'offer', 'week')),
  done_at     timestamptz not null default now(),
  done_by     uuid references public.profiles(id) on delete set null,
  primary key (venue_slug, step)
);
alter table public.starter_pack enable row level security;
revoke all on public.starter_pack from anon, authenticated;

commit;
