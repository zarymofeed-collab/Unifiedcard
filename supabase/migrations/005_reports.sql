begin;
create index networks_owner on networks(owner_id);
create index routers_network on network_routers(network_id);
create index events_session on usage_events(session_id);
create index sales_point_date on sales_transactions(point_id,created_at);
create index sessions_router on radacct(router_id,acctupdatetime);
create index requests_owner on withdrawal_requests(owner_id,created_at);
create view public.usage_report with (security_invoker=true) as
select owner_id,date_trunc('day',created_at at time zone 'Asia/Aden')::date as day,
sum(gross)::text as gross,sum(fee)::text as fee,sum(net)::text as net
from usage_ledger group by 1,2;
grant select on usage_report to authenticated;
create function public.summary_report(span text) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare start_at timestamptz; manager boolean:=ur.can('manage') or ur.can('pay'); result jsonb;
begin
if span not in ('day','week','month','year') or not(manager or ur.can('network')) then raise exception 'denied'; end if;
start_at:=date_trunc(span,now() at time zone 'Asia/Aden') at time zone 'Asia/Aden';
select jsonb_build_object('mb',(coalesce(sum(e.bytes),0)*0.000001)::text,'gross',coalesce(sum(l.gross),0)::text,'fee',coalesce(sum(l.fee),0)::text,'net',coalesce(sum(l.net),0)::text,
'online',(select count(*) from radacct where acctstoptime is null and acctupdatetime>now()-interval '3 minutes' and (manager or owner_id=auth.uid())),
'sales',case when manager then (select coalesce(sum(amount),0)::text from sales_transactions where created_at>=start_at) end)
into result from usage_ledger l join usage_events e on e.id=l.event_id where l.created_at>=start_at and (manager or l.owner_id=auth.uid());
return result;
end$$;
create function public.correct_credit(original bigint,reason text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare entry wallet_transactions;
begin
if not ur.can('pay') or nullif(trim(reason),'') is null then raise exception 'denied'; end if;
select * into strict entry from wallet_transactions where id=original and kind='usage' for update;
update wallets set available=available-entry.delta where owner_id=entry.owner_id;
insert into wallet_transactions(owner_id,delta,kind,ref,reversal_of) values(entry.owner_id,-entry.delta,'reverse',original::text,original);
insert into audit_logs(actor,action,entity) values(auth.uid(),'reverse '||original||' '||reason,entry.owner_id);
end$$;
create function public.card_inventory() returns table(id uuid,tail text,batch_id uuid,used_bytes bigint,expires_at timestamptz,enabled boolean,first_at timestamptz,last_at timestamptz,sold boolean)
language sql stable security definer set search_path=public,pg_temp as $$
select c.id,c.tail,c.batch_id,c.used_bytes,c.expires_at,c.enabled,c.first_at,c.last_at,s.card_id is not null from cards c
join card_batches b on b.id=c.batch_id left join sales_points sp on sp.id=b.point_id left join sales_transactions s on s.card_id=c.id
where c.archived_at is null and (ur.can('manage') or (ur.can('sell') and sp.enabled and sp.user_id=auth.uid()))
$$;
create function public.change_card(target uuid,operation text,quantity bigint default 0) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c cards;
begin
if not ur.can('manage') then raise exception 'denied'; end if;
select * into strict c from cards where id=target and archived_at is null for update;
if exists(select from radacct where card_id=target and acctstoptime is null) then raise exception 'active session'; end if;
case operation
when 'archive' then update cards set enabled=false,archived_at=now() where id=target;
when 'toggle' then update cards set enabled=not enabled where id=target;
when 'reset' then update cards set used_bytes=0,used_seconds=0 where id=target;
when 'bonus' then
if quantity is null or quantity<=0 then raise exception 'invalid amount'; end if;
update cards set bonus=bonus+quantity where id=target;
when 'extend' then
if quantity is null or quantity<=0 or c.expires_at is null then raise exception 'invalid duration'; end if;
update cards set expires_at=greatest(now(),expires_at)+make_interval(secs=>quantity) where id=target;
else raise exception 'invalid action';
end case;
insert into card_events(card_id,kind) values(target,operation);
insert into audit_logs(actor,action,entity) values(auth.uid(),operation||' '||quantity,target);
end$$;
revoke execute on function summary_report(text),correct_credit(bigint,text),card_inventory(),change_card(uuid,text,bigint) from public,anon;
grant execute on function summary_report(text),correct_credit(bigint,text),card_inventory(),change_card(uuid,text,bigint) to authenticated;
commit;
