-- Launch checklist (Platform admin → Launch checklist): which hand-ticked steps are done, who ticked them and when.
-- Steps the app can check for itself (keys set, club live, Stripe connected) are worked out live and never stored.
create table if not exists public.launch_checklist (
  key          text primary key,
  done         boolean not null default false,
  done_by      uuid references auth.users(id) on delete set null,
  done_by_name text,
  done_at      timestamptz
);
alter table public.launch_checklist enable row level security;
-- No policies: only the server (platform admins, through the app) reads or writes it.
