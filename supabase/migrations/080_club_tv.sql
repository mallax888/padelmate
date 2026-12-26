-- Club TV address: what the club's TV shows between tournaments (upcoming events, free courts, QR code to book).
-- Empty means everything on.
alter table public.venue_settings add column if not exists tv_screen jsonb;
