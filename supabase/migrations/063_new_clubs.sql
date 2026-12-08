-- New clubs added from "Start a club" requests, without a code change. The built-in list (lib/venues.ts) still holds
-- the clubs PadelTech started with; a club approved as new is saved here and the app adds it to that list (each app
-- update copies these in, and pages top up from here in between). Public facts only (name, city, address), so anyone
-- may read them; only the server writes (no write policy).
begin;

create table if not exists public.new_clubs (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
  name text not null check (length(name) between 2 and 80),
  country text not null,
  region text not null check (length(region) between 2 and 60),
  address text not null default '',
  courts integer not null default 0 check (courts between 0 and 40),
  request_id uuid,
  created_at timestamptz not null default now()
);
alter table public.new_clubs enable row level security;
drop policy if exists "Anyone can read new clubs" on public.new_clubs;
create policy "Anyone can read new clubs" on public.new_clubs for select using (true);
grant select on public.new_clubs to anon, authenticated;

-- Which country a club is in (for country-wide managers' permissions): the clubs PadelTech started with, as before,
-- then any new club from the table above. Now "stable", not "immutable", because it reads a table. Ten Australian
-- clubs that were missing from the list are added.
create or replace function public.venue_slug_country(p_venue_slug text)
returns text
language sql
stable
as $$
  select coalesce(
    case
      when p_venue_slug in (
        'auckland-albany','auckland-merton','auckland-takapuna','auckland-brownsbay',
        'wellington','christchurch'
      ) then 'New Zealand'
      when p_venue_slug in (
        'nelspruit-play360','nelspruit-padel24',
        'jhb-africa-sandton','jhb-rb-club','jhb-clubpadel-pirates','jhb-africa-dunkeld',
        'cpt-africa-campsbay','cpt-africa-claremont','cpt-atlantic-padel','cpt-rb-club',
        'dbn-africa-ballito','dbn-padel-nation','dbn-gayle-hillcrest',
        'pta-africa-olympus','pta-africa-brooklyn','pta-balwin-waterfall'
      ) then 'South Africa'
      when p_venue_slug in (
        'syd-racquet-club','syd-tribe-padel','syd-indoor-padel-alexandria',
        'mel-recess-padel','mel-g4p-docklands','mel-crown-racquet-club','mel-ipadel',
        'bri-padel-the-gap',
        'per-padel-perth-reabold','per-padelwest','per-west-coast-padel','per-padel-crush','per-padel360','per-padel-kennedy-bay',
        -- Listed in the app but missing here, so an Australia-wide manager couldn't manage them.
        'adl-padel-fit','mel-g4p-port-melbourne','mel-nordic-padel','syd-indoor-padel-cromer','syd-padel-club-aus',
        'syd-padel-point-bankstown','syd-padel-spot-minto','syd-play-nation','syd-racqueteer','syd-sidewall-social'
      ) then 'Australia'
    end,
    (select country from public.new_clubs where slug = p_venue_slug)
  )
$$;

commit;
