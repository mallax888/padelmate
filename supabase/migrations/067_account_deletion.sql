-- "Delete my account" (in the app and at /delete-account), as Google Play and the App Store require. The person's
-- details are removed (name, email, mobile, photo, alerts) and their login is closed for good. Bare booking and payment
-- records stay, under "Deleted player", because tax law needs them for 7 years and other players' match history uses them.
--
-- profiles.deleted_at: when the account was deleted. Deleted accounts are left out of player lists and search.
--
-- Safe to re-run.
begin;

alter table public.profiles add column if not exists deleted_at timestamptz;
grant select (deleted_at) on public.profiles to authenticated;
grant select (deleted_at) on public.profiles to anon;

commit;
