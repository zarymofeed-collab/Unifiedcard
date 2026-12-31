begin;

-- Keep deployment controls outside the public Data API. The database owner
-- enables operations individually after the corresponding acceptance tests.
create table ur.launch_controls (
  operation text primary key check (operation in ('issue','sell','withdraw','payout','radius')),
  enabled boolean not null default false
);
revoke all on ur.launch_controls from public, anon, authenticated, service_role;
insert into ur.launch_controls(operation) values
  ('issue'),('sell'),('withdraw'),('payout'),('radius');

create function ur.require_launch_control() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from ur.launch_controls where operation = tg_argv[0] and enabled
  ) then
    raise exception 'operation disabled' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function ur.require_launch_control() from public, anon, authenticated;

create trigger launch_issue before insert on public.cards
  for each row execute function ur.require_launch_control('issue');
create trigger launch_sale before insert on public.sales_transactions
  for each row execute function ur.require_launch_control('sell');
create trigger launch_withdraw before insert on public.withdrawal_requests
  for each row execute function ur.require_launch_control('withdraw');
create trigger launch_payout before update of state on public.withdrawal_requests
  for each row when (new.state = 'paid') execute function ur.require_launch_control('payout');
create trigger launch_radius before insert on public.radacct
  for each row execute function ur.require_launch_control('radius');

commit;
