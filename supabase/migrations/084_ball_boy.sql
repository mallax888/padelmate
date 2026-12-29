-- Ball Boy: one place where anyone can tell their club anything (something's broken, a booking or money question, lost
-- or found, an idea, another player, something else), and see what happens to it.
--
-- ball_boy_jobs:   one line on the club's list. Several people telling the club about the same net make one job.
--                  scope 'padeltech' is a club's own question to the people running PadelTech.
-- ball_boy_tells:  who told us (one row per person per job).
-- ball_boy_notes:  what was said: by a player (only they and the club see it) or by the club (everyone who told us sees it).
-- ball_boy_photos: a photo with a note. Deleted 30 days after the job is sorted.
--
-- Only the server reads and writes these (through the app's own routes). Safe to re-run.
begin;

create table if not exists public.ball_boy_jobs (
  id          uuid primary key default gen_random_uuid(),
  venue_slug  text not null,
  scope       text not null default 'club' check (scope in ('club', 'padeltech')),
  kind        text not null check (kind in ('fix', 'money', 'lost', 'idea', 'player', 'else')),
  what        text,
  court_id    uuid references public.courts(id) on delete set null,
  booking_id  uuid references public.bookings(id) on delete set null,
  title       text not null check (char_length(title) between 1 and 120),
  urgent      boolean not null default false,          -- people can't play
  status      text not null default 'new' check (status in ('new', 'seen', 'on_it', 'sorted')),
  taken_by    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  seen_at     timestamptz,
  taken_at    timestamptz,
  sorted_at   timestamptz
);
create index if not exists ball_boy_jobs_open on public.ball_boy_jobs (venue_slug, created_at desc) where status <> 'sorted';
create index if not exists ball_boy_jobs_sorted on public.ball_boy_jobs (sorted_at) where status = 'sorted';
-- The same thing broken on the same court is one job until it is sorted, even if two people tell us in the same second.
create unique index if not exists ball_boy_jobs_one_fix on public.ball_boy_jobs (court_id, what)
  where kind = 'fix' and status <> 'sorted' and what <> 'other';
alter table public.ball_boy_jobs enable row level security;
revoke all on public.ball_boy_jobs from anon, authenticated;

create table if not exists public.ball_boy_tells (
  job_id      uuid not null references public.ball_boy_jobs(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (job_id, user_id)
);
create index if not exists ball_boy_tells_user on public.ball_boy_tells (user_id, created_at desc);
alter table public.ball_boy_tells enable row level security;
revoke all on public.ball_boy_tells from anon, authenticated;

create table if not exists public.ball_boy_notes (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.ball_boy_jobs(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  from_club   boolean not null default false,
  body        text not null default '' check (char_length(body) <= 600),
  created_at  timestamptz not null default now()
);
create index if not exists ball_boy_notes_job on public.ball_boy_notes (job_id, created_at);
create index if not exists ball_boy_notes_user on public.ball_boy_notes (user_id, created_at desc);
alter table public.ball_boy_notes enable row level security;
revoke all on public.ball_boy_notes from anon, authenticated;

create table if not exists public.ball_boy_photos (
  note_id     uuid primary key references public.ball_boy_notes(id) on delete cascade,
  jpeg        text not null check (char_length(jpeg) <= 700000), -- base64, made small on the phone first
  created_at  timestamptz not null default now()
);
alter table public.ball_boy_photos enable row level security;
revoke all on public.ball_boy_photos from anon, authenticated;

commit;
