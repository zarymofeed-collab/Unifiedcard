begin;
create table card_devices(card_id uuid references cards,device_hash text,primary key(card_id,device_hash));
alter table card_devices enable row level security;
revoke all on card_devices from public,anon,authenticated;
alter table radacct add column reserved_bytes bigint,add column reserved_seconds bigint;
create function public.open_session(nas_ip inet,code_digest text,device_digest text,session_key text,account_key text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r network_routers; n networks; c cards; v plan_versions; t timestamptz:=clock_timestamp(); used int; left_bytes bigint; left_time bigint; pct int; old radacct;
begin
select * into strict r from network_routers where address=nas_ip and enabled;
select * into strict n from networks where id=r.network_id and enabled;
if not exists(select from profiles where id=n.owner_id and enabled) or nullif(device_digest,'') is null then raise exception 'denied'; end if;
select * into strict c from cards where code_hash=code_digest and enabled and archived_at is null for update;
select pv.* into strict v from plan_versions pv join card_batches cb on pv.id=cb.version_id join plans pl on pv.plan_id=pl.id where cb.id=c.batch_id and pl.enabled;
if not v.all_networks and not exists(select from plan_networks where version_id=v.id and network_id=n.id) then raise exception 'network denied'; end if;
t:=clock_timestamp();
c.expires_at:=coalesce(c.expires_at,t+make_interval(secs=>v.validity));
if c.expires_at<=t then raise exception 'expired'; end if;
select * into old from radacct where acctuniqueid=session_key;
if found then raise exception 'existing session'; end if;
insert into card_devices values(c.id,device_digest) on conflict do nothing;
if (select count(*) from card_devices where card_id=c.id)>v.devices then raise exception 'device limit'; end if;
select count(*),v.quota+c.bonus-c.used_bytes-coalesce(sum(greatest(0,reserved_bytes-case v.direction when 'up' then acctinputoctets when 'down' then acctoutputoctets else acctinputoctets+acctoutputoctets end)),0),
v.seconds-c.used_seconds-coalesce(sum(greatest(0,reserved_seconds-acctsessiontime)),0)
into used,left_bytes,left_time from radacct where card_id=c.id and acctstoptime is null;
if used>=v.concurrent then raise exception 'concurrent limit'; end if;
left_bytes:=left_bytes/(v.concurrent-used);
left_time:=least(left_time/(v.concurrent-used),floor(extract(epoch from c.expires_at-t))::bigint);
if left_bytes<=0 or left_time<=0 then raise exception 'exhausted'; end if;
select coalesce((select bps from commission_rules where network_id=n.id),v.bps,bps) into strict pct from system_settings;
update cards set first_at=coalesce(first_at,t),last_at=t,expires_at=c.expires_at where id=c.id;
insert into radacct(acctuniqueid,acctsessionid,username,nasipaddress,card_id,router_id,owner_id,bps,reserved_bytes,reserved_seconds)
values(session_key,account_key,c.id::text,nas_ip,c.id,r.id,n.owner_id,pct,left_bytes,left_time);
return jsonb_build_object('timeout',left_time,'bytes',left_bytes::text,'upload',v.upload,'download',v.download,'direction',v.direction);
end$$;
revoke execute on function open_session(inet,text,text,text,text) from public,anon,authenticated;
grant execute on function open_session(inet,text,text,text,text) to service_role;
commit;
