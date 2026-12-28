-- Return on investment on Numbers: what the club cost to set up, and (optional) the profit it had already made before
-- it joined PadelTech. Owners only (Club settings → Budget). Empty means not set.
alter table public.venue_settings add column if not exists setup_cost numeric;
alter table public.venue_settings add column if not exists profit_before numeric;
