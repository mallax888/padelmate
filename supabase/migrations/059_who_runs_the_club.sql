-- Owner set-up: who runs the club day to day. The owner answers once ("I do", "My manager does", "A bit of both"),
-- and the app opens on the screen that fits: Today for an owner at the desk, Money for an owner with a manager.
-- Null means not answered yet (the owner is asked when they first open the app).
--
-- Only the server writes this, through the app's own route. Safe to re-run.

begin;

alter table public.venue_settings add column if not exists run_by text;
alter table public.venue_settings drop constraint if exists venue_settings_run_by_check;
alter table public.venue_settings add constraint venue_settings_run_by_check check (run_by is null or run_by in ('me', 'manager', 'both'));

commit;
