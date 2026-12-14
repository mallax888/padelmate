-- Profile photos. A player adds a photo on their profile; the phone shrinks it to a small square first (about 40 KB),
-- so it is kept here rather than in a separate file store. The app shows it at /api/photo/<player id>.
--
-- profiles.avatar_url (already there; Google sign-in fills it with the Google photo): where the photo is shown from,
--                     null = initials. It changes with each new photo, so phones fetch the new one.
-- profile_photos:     the photo itself. Only the server reads and writes it. The club team can remove a photo.
--
-- Safe to re-run.
begin;

create table if not exists public.profile_photos (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  data        text not null check (length(data) <= 400000),
  updated_at  timestamptz not null default now()
);
alter table public.profile_photos enable row level security;
revoke all on public.profile_photos from anon, authenticated;

commit;
