-- The five starter ideas on the owner's Ideas page (lib/ideas.ts): welcome drink, happy hour, last-minute deals,
-- bring a friend and weekly regulars. An owner taps "Try it" and the idea runs four weeks, then they keep it or it
-- stops by itself (the same as a price test). Happy hour is saved as a price test (050) and only linked from here.
--
-- club_ideas:       one row per idea a club is trying or has kept. settings holds its amounts (percent, credit...).
-- idea_suggestions: a manager's "Suggest to owner"; the owner sees it on Ideas and gets a note.
-- referrals:        bring a friend: who brought whom to which club, and when both were given their credit.
-- idea_nudges:      which player was already told about what, so nobody is messaged twice.
-- gift_cards.source: 'sold' for gift cards people bought, 'reward' for bring-a-friend credit (kept out of sales).
--
-- Only the server reads and writes these (through the app's own routes). Safe to re-run.
begin;

create table if not exists public.club_ideas (
  id          uuid primary key default gen_random_uuid(),
  venue_slug  text not null,
  kind        text not null check (kind in ('welcome', 'happy_hour', 'last_minute', 'bring_friend', 'weekly')),
  settings    jsonb not null default '{}'::jsonb,
  status      text not null default 'trying' check (status in ('trying', 'kept', 'stopped')),
  starts_on   date not null,
  ends_on     date,
  price_test_id uuid references public.price_tests(id) on delete set null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists club_ideas_venue on public.club_ideas (venue_slug) where status in ('trying', 'kept');
alter table public.club_ideas enable row level security;
revoke all on public.club_ideas from anon, authenticated;

create table if not exists public.idea_suggestions (
  id            uuid primary key default gen_random_uuid(),
  venue_slug    text not null,
  kind          text not null,
  suggested_by  uuid references public.profiles(id) on delete set null,
  status        text not null default 'waiting' check (status in ('waiting', 'done', 'dismissed')),
  created_at    timestamptz not null default now()
);
create index if not exists idea_suggestions_venue on public.idea_suggestions (venue_slug) where status = 'waiting';
alter table public.idea_suggestions enable row level security;
revoke all on public.idea_suggestions from anon, authenticated;

create table if not exists public.referrals (
  id           uuid primary key default gen_random_uuid(),
  venue_slug   text not null,
  referrer_id  uuid not null references public.profiles(id) on delete cascade,
  friend_id    uuid not null unique references public.profiles(id) on delete cascade,
  status       text not null default 'waiting' check (status in ('waiting', 'rewarded')),
  rewarded_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (referrer_id <> friend_id)
);
create index if not exists referrals_waiting on public.referrals (venue_slug) where status = 'waiting';
alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;

create table if not exists public.idea_nudges (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  key         text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.idea_nudges enable row level security;
revoke all on public.idea_nudges from anon, authenticated;

alter table public.gift_cards add column if not exists source text not null default 'sold';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'gift_cards_source_check') then
    alter table public.gift_cards add constraint gift_cards_source_check check (source in ('sold', 'reward'));
  end if;
end $$;

commit;
