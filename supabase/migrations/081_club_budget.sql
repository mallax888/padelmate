-- The club's monthly revenue plan (Club settings → Budget), for "revenue against budget" on Numbers and in the
-- monthly investor email: { "2027-02": 85000, ... }. Empty means no budget set.
alter table public.venue_settings add column if not exists budget jsonb;
