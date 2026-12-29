-- Managers see the club's money from the start (takings, budget, who owes, busy times), and an investor can turn it off
-- for one person in Team. Profit, running costs, payback, payouts and PadelTech's fee stay with the investor: the app
-- never sends those to a manager. Safe to run again: the second time it changes nothing, so anyone switched off stays off.
do $$
begin
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'sees_money') is distinct from 'true' then
    alter table public.profiles alter column sees_money set default true;
    update public.profiles set sees_money = true where sees_money is distinct from true;
  end if;
end $$;
