-- Text reminders. A player who owes a share can get a text as well as the app notification: when the club presses
-- Remind, and the last call before the game. Texts are about a booking the player is in (no yes needed, unlike texts
-- about specials in 052), but every text carries a link to stop them, recorded here.
--
-- profiles.sms_reminders: false once the player has stopped reminder texts. Only the server reads or writes it.
-- sms_log: every text sent or tried, so the same reminder is never texted twice in a short time and the cost can be
-- counted. Only the server reads or writes it (no policies for players).
--
-- Safe to re-run.

begin;

alter table public.profiles add column if not exists sms_reminders boolean not null default true;

create table if not exists public.sms_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,
  venue_slug  text,
  kind        text not null,             -- 'share-remind' (the club pressed Remind), 'share-last-call'
  ref_id      text,                      -- what it was about (the share)
  status      text not null,             -- 'sent', 'failed', 'test'
  segments    integer not null default 1,
  provider_id text,
  error       text,
  created_at  timestamptz not null default now()
);
create index if not exists sms_log_ref on public.sms_log (kind, ref_id, created_at desc);
create index if not exists sms_log_venue on public.sms_log (venue_slug, created_at desc);
alter table public.sms_log enable row level security;
revoke all on public.sms_log from anon, authenticated;

commit;
