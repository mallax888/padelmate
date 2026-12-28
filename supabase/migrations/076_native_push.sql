-- Phone alerts in the iPhone (and later Android) app (076): each phone's alert code from Apple, so the server can
-- send alerts through Apple's service. Written and read only by the server.
create table if not exists public.native_push_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  token       text not null unique,
  platform    text not null default 'ios' check (platform in ('ios', 'android')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists native_push_tokens_user_idx on public.native_push_tokens(user_id);
alter table public.native_push_tokens enable row level security;
-- No policies: only the server (admin client) reads and writes these.
