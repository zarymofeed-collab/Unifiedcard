begin;
create function public.account_usage(sid text,u bigint,d bigint,elapsed bigint,finished boolean) returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare s radacct; c cards; v plan_versions; b bigint; eid bigint; g numeric; f numeric;
begin
select * into strict s from radacct where acctuniqueid=sid for update;
if u is null or d is null or elapsed is null then raise exception 'missing counter'; end if;
if s.acctstoptime is not null or u<s.acctinputoctets or d<s.acctoutputoctets or elapsed<s.acctsessiontime then return 0; end if;
select * into strict c from cards where id=s.card_id for update;
select pv.* into strict v from plan_versions pv join card_batches cb on cb.version_id=pv.id where cb.id=c.batch_id;
b:=case when v.direction='down' then 0 else u-s.acctinputoctets end+case when v.direction='up' then 0 else d-s.acctoutputoctets end;
update radacct set acctinputoctets=u,acctoutputoctets=d,acctsessiontime=elapsed,acctupdatetime=now(),acctstoptime=case when finished then now() end where radacctid=s.radacctid;
update cards set used_bytes=used_bytes+b,used_seconds=used_seconds+(elapsed-s.acctsessiontime) where id=c.id;
if b=0 then return 0; end if;
g:=b::numeric*v.rate*0.000001;
f:=g*s.bps*0.0001;
insert into usage_events(session_id,up_total,down_total,bytes) values(s.radacctid,u,d,b) returning id into eid;
insert into usage_ledger(event_id,owner_id,gross,fee) values(eid,s.owner_id,g,f);
update wallets set available=available+g-f where owner_id=s.owner_id;
if not found then raise exception 'wallet missing'; end if;
insert into wallet_transactions(owner_id,delta,kind,ref) values(s.owner_id,g-f,'usage',eid);
return b;
end$$;
revoke execute on function account_usage(text,bigint,bigint,bigint,boolean) from public,anon,authenticated;
grant execute on function account_usage(text,bigint,bigint,bigint,boolean) to service_role;
commit;
