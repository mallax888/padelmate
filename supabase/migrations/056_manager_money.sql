-- "Can see today's money": an owner can let a manager see the Money tab (today's and this week's takings, how people
-- paid, who still owes). Off for every manager until an owner turns it on in Team. Only the server changes it (the
-- column is not in the players' update grant, so nobody can switch it on for themselves). Safe to re-run.
alter table public.profiles add column if not exists sees_money boolean not null default false;
