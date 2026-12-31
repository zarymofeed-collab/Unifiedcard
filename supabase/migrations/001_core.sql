begin;
create schema ur;
revoke all on schema ur from public;
grant usage on schema ur to authenticated;
create table profiles(id uuid primary key references auth.users, full_name text not null, phone text not null, province text not null,district text not null,accepted_at timestamptz not null default now(),enabled boolean not null default true);
create table roles(name text primary key);
insert into roles values ('super_admin'),('admin'),('accountant'),('support'),('owner'),('manager'),('distributor'),('pos'),('customer');
create table permissions(role_name text references roles, capability text,primary key(role_name,capability));
insert into permissions values ('super_admin','*'),('admin','manage'),('admin','issue'),('accountant','pay'),('owner','network'),('pos','sell'),('distributor','sell'),('support','tickets');
create table user_roles(user_id uuid references profiles,role_name text references roles,primary key(user_id,role_name));
create table network_owners(id uuid primary key references profiles);
create table networks(id uuid primary key default gen_random_uuid(),owner_id uuid not null references network_owners,name text not null check(length(trim(name)) between 1 and 100),enabled boolean not null default false,unique(id,owner_id));
create table branches(id uuid primary key default gen_random_uuid(),network_id uuid not null references networks,name text not null,unique(id,network_id));
create sequence ur.addresses start 2 maxvalue 65534;
create table network_routers(id uuid primary key default gen_random_uuid(),network_id uuid not null references networks,branch_id uuid,name text not null,version int not null check(version in (6,7)),address inet unique not null default (inet '10.89.0.0'+nextval('ur.addresses')),enabled boolean default false,foreign key(branch_id,network_id) references branches(id,network_id),unique(network_id,name));
create table router_provisioning(router_id uuid primary key references network_routers,state text default 'pending',vault_ref text,rotated_at timestamptz,verified_at timestamptz);
create table nas(id serial primary key,router_id uuid unique references network_routers,nasname text unique not null,shortname text not null,type text default 'mikrotik',ports int,secret text not null,server text,community text,description text);
create table plans(id uuid primary key default gen_random_uuid(),name text not null,enabled boolean not null default true);
create table plan_versions(id uuid primary key default gen_random_uuid(),plan_id uuid not null references plans,created_at timestamptz default now(),price numeric(16,2) not null check(price>=0),quota bigint check(quota>0),upload int check(upload>0),download int check(download>0),seconds int check(seconds>0),validity int not null check(validity>0),first_login boolean not null default true,devices int not null default 1 check(devices>0),concurrent int not null default 1 check(concurrent>0),rate numeric(15,6) not null check(rate>=0),bps int check(bps between 0 and 10000),direction text not null default 'both' check(direction in ('both','up','down')),all_networks boolean not null default true);
create table plan_networks(version_id uuid references plan_versions,network_id uuid references networks,primary key(version_id,network_id));
create table commission_rules(network_id uuid primary key references networks,bps int not null check(bps between 0 and 10000));
create table system_settings(id boolean primary key default true check(id),bps int not null check(bps between 0 and 10000));
insert into system_settings(bps) values(2000);
create table sales_points(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles,name text not null,bps int default 0 check(bps between 0 and 10000),enabled boolean default true);
create table card_batches(id uuid primary key default gen_random_uuid(),version_id uuid not null references plan_versions,point_id uuid references sales_points,created_at timestamptz default now());
create table cards(id uuid primary key default gen_random_uuid(),batch_id uuid not null references card_batches,code_hash text unique not null,tail text not null,used_bytes bigint not null default 0,used_seconds bigint not null default 0,bonus bigint not null default 0,enabled boolean not null default true,first_at timestamptz,last_at timestamptz,expires_at timestamptz,archived_at timestamptz);
create index cards_batch on cards(batch_id);
create table card_events(id bigint generated always as identity primary key,card_id uuid references cards,kind text,created_at timestamptz default now());
create table sales_transactions(card_id uuid primary key references cards,point_id uuid references sales_points,amount numeric not null,commission numeric not null,created_at timestamptz default now());
create table radcheck(id serial primary key,username text not null,attribute text not null,op varchar(2) not null default ':=',value text not null);
create table radreply(like radcheck including all);
create index on radcheck(username);
create index on radreply(username);
create table radpostauth(id bigserial primary key,username text,reply text,authdate timestamptz default now(),router_id uuid references network_routers);
create table radacct(radacctid bigserial primary key,acctuniqueid text unique not null,acctsessionid text not null,username text,nasipaddress inet,acctstarttime timestamptz default now(),acctupdatetime timestamptz default now(),acctstoptime timestamptz,acctinputoctets bigint not null default 0,acctoutputoctets bigint not null default 0,acctsessiontime bigint not null default 0,card_id uuid not null references cards,router_id uuid not null references network_routers,owner_id uuid not null references network_owners,bps int not null check(bps between 0 and 10000));
create index on radacct(card_id) where acctstoptime is null;
create index on radacct(owner_id,acctstarttime);
create table usage_events(id bigserial primary key,session_id bigint not null references radacct,up_total bigint not null,down_total bigint not null,bytes bigint not null check(bytes>0),created_at timestamptz not null default now(),unique(session_id,up_total,down_total));
create table usage_ledger(event_id bigint primary key references usage_events,owner_id uuid not null references network_owners,gross numeric not null,fee numeric not null,net numeric generated always as(gross-fee) stored,created_at timestamptz default now());
create index on usage_ledger(owner_id,created_at);
create table wallets(owner_id uuid primary key references profiles,available numeric not null default 0 check(available>=0),held numeric not null default 0 check(held>=0),paid numeric not null default 0 check(paid>=0));
create table withdrawal_requests(id uuid primary key,owner_id uuid not null references wallets,amount numeric(16,2) not null check(amount>0),state text default 'pending' check(state in ('pending','paid','rejected')),created_at timestamptz default now());
create table wallet_transactions(id bigserial primary key,owner_id uuid not null references wallets,delta numeric not null,kind text not null,ref text not null,reversal_of bigint unique references wallet_transactions,created_at timestamptz default now(),unique(kind,ref));
create index on wallet_transactions(owner_id,created_at);
create table settlements(id uuid primary key default gen_random_uuid(),owner_id uuid references wallets,request_id uuid unique references withdrawal_requests,created_at timestamptz default now());
create table invoices(id uuid primary key default gen_random_uuid(),settlement_id uuid references settlements,owner_id uuid references wallets,amount numeric not null,created_at timestamptz default now());
create table notifications(id bigserial primary key,owner_id uuid references profiles,body text,created_at timestamptz default now());
create table support_tickets(id bigserial primary key,owner_id uuid references profiles,body text,reply text,created_at timestamptz default now());
create table audit_logs(id bigserial primary key,actor uuid,action text,entity uuid,created_at timestamptz default now());
create table system_health(id bigserial primary key,service text,healthy boolean,created_at timestamptz default now());
create function ur.can(cap text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.user_roles u join public.permissions p using(role_name) join public.profiles f on f.id=u.user_id where u.user_id=auth.uid() and f.enabled and p.capability in ('*',cap))
$$;
create function ur.immutable() returns trigger language plpgsql as $$begin raise exception 'append only'; end$$;
do $$
declare t text;
begin
foreach t in array string_to_array('profiles roles permissions user_roles network_owners networks branches network_routers router_provisioning nas plans plan_versions plan_networks commission_rules system_settings sales_points card_batches cards card_events sales_transactions radcheck radreply radpostauth radacct usage_events usage_ledger wallets withdrawal_requests wallet_transactions settlements invoices notifications support_tickets audit_logs system_health',' ') loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from public,anon,authenticated',t);
if t not in ('nas','radcheck','radreply','router_provisioning','cards') then
execute format('grant select on public.%I to authenticated',t);
execute format('create policy manage_read on public.%I for select to authenticated using (ur.can(''manage''))',t);
end if;
end loop;
foreach t in array string_to_array('networks wallets wallet_transactions withdrawal_requests invoices settlements usage_ledger notifications support_tickets radacct',' ') loop
execute format('create policy own on public.%I for select to authenticated using (owner_id=auth.uid() and ur.can(''network''))',t);
end loop;
foreach t in array string_to_array('usage_events usage_ledger wallet_transactions plan_versions sales_transactions audit_logs',' ') loop
execute format('create trigger immutable before update or delete on public.%I for each row execute function ur.immutable()',t);
end loop;
end$$;
create policy self on profiles for select to authenticated using(id=auth.uid());
create policy self on user_roles for select to authenticated using(user_id=auth.uid());
create policy own on network_routers for select to authenticated using(network_id in(select id from networks));
create policy own on branches for select to authenticated using(network_id in(select id from networks));
create policy own on sales_points for select to authenticated using(user_id=auth.uid());
create policy own on sales_transactions for select to authenticated using(point_id in(select id from sales_points));
create policy finance on withdrawal_requests for select to authenticated using(ur.can('pay'));
create policy help on support_tickets for select to authenticated using(ur.can('tickets'));
create function ur.register() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare m jsonb:=new.raw_user_meta_data;
begin
if new.email_confirmed_at is not null and m->>'terms'='true' then
insert into profiles(id,full_name,phone,province,district) values(new.id,m->>'full_name',m->>'phone',m->>'province',m->>'district') on conflict do nothing;
if found then
insert into user_roles values(new.id,'owner');
insert into network_owners values(new.id);
insert into wallets(owner_id) values(new.id);
insert into networks(owner_id,name) values(new.id,m->>'network');
end if;
end if;
return new;
end$$;
create trigger register_verified after insert or update of email_confirmed_at on auth.users for each row execute function ur.register();

create function public.perform_action(op text,d jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); k uuid:=(d->>'id')::uuid; n uuid:=(d->>'network_id')::uuid; a numeric(16,2):=(d->>'amount')::numeric; w withdrawal_requests; p sales_points; v plan_versions;
begin
if op='network' and ur.can('network') then
insert into networks(owner_id,name) values(uid,d->>'name') returning id into k;
elsif op in ('router','branch') and ur.can('network') and exists(select from networks where id=n and owner_id=uid) then
if op='router' then
insert into network_routers(network_id,name,version) values(n,d->>'name',(d->>'version')::int) returning id into k;
insert into router_provisioning(router_id) values(k);
else insert into branches(network_id,name) values(n,d->>'name') returning id into k;
end if;
elsif op='activate' and ur.can('manage') then
update networks set enabled=not enabled where id=k;
if not found then raise exception 'missing'; end if;
elsif op='plan' and ur.can('manage') then
if k is null then insert into plans(name) values(d->>'name') returning id into k; end if;
insert into plan_versions(plan_id,price,quota,validity,rate,bps,upload,download,seconds,devices,concurrent,first_login,direction)
values(k,(d->>'price')::numeric,nullif(d->>'quota','')::bigint,(d->>'validity')::int,(d->>'rate')::numeric,nullif(d->>'bps','')::int,nullif(d->>'upload','')::int,nullif(d->>'download','')::int,nullif(d->>'seconds','')::int,(d->>'devices')::int,(d->>'concurrent')::int,(d->>'first_login')::boolean,d->>'direction');
elsif op='ticket' and ur.can('network') then
insert into support_tickets(owner_id,body) values(uid,d->>'body');
elsif op='point' and ur.can('manage') then
insert into sales_points(user_id,name,bps) values((d->>'user_id')::uuid,d->>'name',(d->>'bps')::int) returning id into k;
elsif op='withdraw' and ur.can('network') and a>0 then
update wallets set available=available-a,held=held+a where owner_id=uid and available>=a;
if not found then raise exception 'insufficient'; end if;
insert into withdrawal_requests(id,owner_id,amount) values(k,uid,a);
insert into wallet_transactions(owner_id,delta,kind,ref) values(uid,-a,'hold',k);
elsif op in ('paid','rejected') and ur.can('pay') then
select * into strict w from withdrawal_requests where id=k and state='pending' for update;
update withdrawal_requests set state=op where id=k;
update wallets set held=held-w.amount,available=available+case when op='rejected' then w.amount else 0 end,paid=paid+case when op='paid' then w.amount else 0 end where owner_id=w.owner_id;
insert into wallet_transactions(owner_id,delta,kind,ref) values(w.owner_id,case when op='rejected' then w.amount else 0 end,op,k);
if op='paid' then
insert into settlements(owner_id,request_id) values(w.owner_id,k) returning id into n;
insert into invoices(owner_id,settlement_id,amount) values(w.owner_id,n,w.amount);
end if;
else raise exception 'denied'; end if;
insert into audit_logs(actor,action,entity) values(uid,op,k);
return k;
end$$;
revoke execute on function perform_action(text,jsonb) from public,anon;
grant execute on function perform_action(text,jsonb) to authenticated;
commit;
