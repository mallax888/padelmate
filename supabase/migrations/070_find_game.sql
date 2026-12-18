-- Find me a game: a player says when they're free (and where, and friendly or competitive); the app finds three more
-- at a similar level, holds a court and books it once all four have paid their share.
--
-- game_requests: one "find me a game" per player while it's live (looking, or offered a game).
-- game_matches: a game the app found: the club, time, the held booking, and how long it's held for.
-- game_match_players: the four in a found game and their answer ("out" = can't make it; "in" is worked out from
--   payments on the held booking, so it can never disagree with what was actually paid).
-- No foreign keys to profiles or bookings (a table pointing at both breaks PostgREST's bookings->profiles links).

create table if not exists public.game_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  venues text[] not null default '{}',
  slots jsonb not null default '[]'::jsonb,            -- [{ "date": "2026-12-19", "part": "morning" }, ...]
  kind text not null default 'friendly' check (kind in ('friendly', 'competitive')),
  level numeric,
  status text not null default 'looking' check (status in ('looking', 'offered', 'matched', 'stopped')),
  match_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists game_requests_one_live on public.game_requests (user_id) where status in ('looking', 'offered');
create index if not exists game_requests_status on public.game_requests (status);

create table if not exists public.game_matches (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid,
  venue_slug text not null,
  court_id uuid,
  date date not null,
  start_time time not null,
  part text not null,
  kind text not null,
  status text not null default 'offered' check (status in ('offered', 'booked', 'fell_through')),
  hold_until timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists game_matches_status on public.game_matches (status);
create index if not exists game_matches_booking on public.game_matches (booking_id);

create table if not exists public.game_match_players (
  match_id uuid not null references public.game_matches(id) on delete cascade,
  user_id uuid not null,
  request_id uuid,
  answer text not null default 'waiting' check (answer in ('waiting', 'out')),
  primary key (match_id, user_id)
);
create index if not exists game_match_players_user on public.game_match_players (user_id);

-- Read and written only by the server (service role); nothing is exposed to the browser directly.
alter table public.game_requests enable row level security;
alter table public.game_matches enable row level security;
alter table public.game_match_players enable row level security;
grant all on public.game_requests, public.game_matches, public.game_match_players to service_role;

notify pgrst, 'reload schema';
