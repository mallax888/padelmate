-- 088: an on-time clock. The app's timed jobs (the 2-hour reminder, letting go of unpaid courts, share reminders, rain
-- alerts, the morning summary) had a free outside timer that often ran hours late, and older database timers that were
-- kept nowhere in the code. This is the one set, started from the database. The database makes its own private key, so there is no key to copy. Safe to run again.
begin;

-- Where the app is, and the key the database shows it. Only the server can read this.
create table if not exists public.app_timer (
  id boolean primary key default true check (id),
  url text not null default 'https://padelclub-nz.vercel.app',
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.app_timer (id) values (true) on conflict (id) do nothing;

-- When each job last ran, so the app can say if the clock ever stops.
create table if not exists public.timer_runs (
  job text primary key,
  last_at timestamptz not null default now(),
  told_at timestamptz
);

alter table public.app_timer enable row level security;
alter table public.timer_runs enable row level security;
revoke all on public.app_timer, public.timer_runs from public, anon, authenticated;
grant select on public.app_timer, public.timer_runs to service_role;

-- A job has started. A backup call is told to stand down while the clock is working; a long gap is reported once a day.
create or replace function public.timer_beat(p_job text, p_backup boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare was timestamptz; gap integer; tell boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('timer_beat'));
  select last_at into was from public.timer_runs where job = p_job;
  gap := coalesce(floor(extract(epoch from (now() - was)) / 60), 0);
  if p_backup and was is not null and gap < 20 then
    return jsonb_build_object('run', false, 'late', false, 'gap', gap);
  end if;
  if gap > 90 and not exists (select 1 from public.timer_runs where told_at > now() - interval '20 hours') then
    tell := true;
  end if;
  insert into public.timer_runs (job, last_at, told_at) values (p_job, now(), case when tell then now() end)
    on conflict (job) do update set last_at = now(), told_at = case when tell then now() else public.timer_runs.told_at end;
  return jsonb_build_object('run', true, 'late', tell, 'gap', gap);
end $$;
revoke all on function public.timer_beat(text, boolean) from public, anon, authenticated;
grant execute on function public.timer_beat(text, boolean) to service_role;

-- Starts one of the app's jobs. Only the database's own clock may use it.
create or replace function public.run_app_job(p_job text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.app_timer;
begin
  if p_job not in ('booking-reminders', 'release-unpaid-bookings', 'split-reminders', 'morning-briefing', 'monthly-report') then
    raise exception 'Unknown job';
  end if;
  select * into t from public.app_timer where id;
  perform net.http_get(url := t.url || '/api/cron/' || p_job, headers := jsonb_build_object('x-timer-key', t.key), timeout_milliseconds := 55000);
end $$;
revoke all on function public.run_app_job(text) from public, anon, authenticated, service_role;

-- A game moved to another day or time gets a fresh reminder.
create or replace function public.reset_game_reminder() returns trigger language plpgsql set search_path = '' as $$
begin
  new.reminder_sent_at := null;
  return new;
end $$;
drop trigger if exists reset_game_reminder on public.bookings;
create trigger reset_game_reminder before update of date, start_time on public.bookings
  for each row when (old.date is distinct from new.date or old.start_time is distinct from new.start_time)
  execute function public.reset_game_reminder();

-- The clock itself.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
  end if;
  if to_regnamespace('cron') is not null then
    perform cron.schedule('app: unpaid courts', '*/5 * * * *', 'select public.run_app_job(''release-unpaid-bookings'')');
    perform cron.schedule('app: game reminders', '1-59/15 * * * *', 'select public.run_app_job(''booking-reminders'')');
    perform cron.schedule('app: share reminders', '8-59/15 * * * *', 'select public.run_app_job(''split-reminders'')');
    perform cron.schedule('app: morning summary', '3 * * * *', 'select public.run_app_job(''morning-briefing'')');
    perform cron.schedule('app: monthly report', '33 * 28-31,1-3 * *', 'select public.run_app_job(''monthly-report'')');
    perform cron.schedule('app: tidy clock log', '40 3 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''7 days''');
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
