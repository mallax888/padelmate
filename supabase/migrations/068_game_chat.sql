-- Game chat: a chat on every booking for the people playing it (lib/chat-server.ts, /chat/<booking id>).
--
-- game_chat_messages: what was said. user_id is empty for game updates the app posts itself ("Ben paid his share",
--                     "Dan joined the game"). kind 'rematch' is a "Same time next week?" question; the yes/no answers
--                     are in game_chat_votes. hidden_at hides a message after two players report it.
-- game_chat_state:    per player and game: when they last read it (for "Seen by" and the unread count), when they were
--                     last alerted (one alert per game every 10 minutes), and whether they muted it.
-- game_chat_votes:    answers to "Same time next week?".
-- game_chat_reports:  reported messages. The club's owners and managers are told about these only; they never read chats.
--
-- Only the server reads or writes these (players go through /api/chat), so everyone else is locked out.
-- No foreign keys from the state, vote or report tables to profiles or bookings on purpose: a table keyed on
-- (player, booking) with links to both makes the database's API see a second path between bookings and profiles,
-- and every "booking with its player's name" read in the app would stop working (see 065). Messages link to their
-- booking only, so they go when a booking is deleted.
--
-- Safe to re-run.
begin;

create table if not exists public.game_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  user_id     uuid,
  kind        text not null default 'text' check (kind in ('text', 'update', 'rematch')),
  body        text not null check (char_length(body) between 1 and 1000),
  meta        jsonb,
  hidden_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists game_chat_messages_booking on public.game_chat_messages (booking_id, created_at);
alter table public.game_chat_messages enable row level security;
revoke all on public.game_chat_messages from anon, authenticated;

create table if not exists public.game_chat_state (
  user_id       uuid not null,
  booking_id    uuid not null,
  last_read_at  timestamptz,
  alerted_at    timestamptz,
  muted         boolean not null default false,
  primary key (user_id, booking_id)
);
alter table public.game_chat_state drop constraint if exists game_chat_state_user_id_fkey;
alter table public.game_chat_state drop constraint if exists game_chat_state_booking_id_fkey;
alter table public.game_chat_state enable row level security;
revoke all on public.game_chat_state from anon, authenticated;

create table if not exists public.game_chat_votes (
  message_id  uuid not null,
  user_id     uuid not null,
  yes         boolean not null,
  created_at  timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.game_chat_votes enable row level security;
revoke all on public.game_chat_votes from anon, authenticated;

create table if not exists public.game_chat_reports (
  message_id   uuid not null,
  reported_by  uuid not null,
  created_at   timestamptz not null default now(),
  primary key (message_id, reported_by)
);
alter table public.game_chat_reports enable row level security;
revoke all on public.game_chat_reports from anon, authenticated;

commit;
