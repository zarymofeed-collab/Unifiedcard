begin;
create function public.card_operation(actor_id uuid,op text,vid uuid,point uuid,items jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v plan_versions; c cards; p sales_points; batch uuid; it jsonb;
begin
if op='issue' then
if not exists(select from user_roles u join profiles f on u.user_id=f.id join permissions pm using(role_name) where f.id=actor_id and f.enabled and pm.capability in ('*','issue')) then raise exception 'denied'; end if;
select pv.* into strict v from plan_versions pv join plans pl on pl.id=pv.plan_id where pv.id=vid and pl.enabled;
insert into card_batches(version_id,point_id) values(vid,point) returning id into batch;
for it in select * from jsonb_array_elements(items) loop
insert into cards(batch_id,code_hash,tail,expires_at) values(batch,it->>'hash',it->>'tail',case when not v.first_login then now()+make_interval(secs=>v.validity) end);
end loop;
insert into audit_logs(actor,action,entity) values(actor_id,op,batch);
return to_jsonb(batch);
end if;
select * into strict c from cards where code_hash=items->>'hash' and enabled and archived_at is null for update;
select pv.* into strict v from plan_versions pv join card_batches cb on cb.version_id=pv.id where cb.id=c.batch_id;
if op='lookup' then
return jsonb_build_object('used',c.used_bytes::text,'remaining',(v.quota+c.bonus-c.used_bytes)::text,'expiry',c.expires_at,'networks',(select jsonb_agg(name) from networks where enabled and (v.all_networks or id in(select network_id from plan_networks where version_id=v.id))));
elsif op='sell' then
select sp.* into strict p from sales_points sp join card_batches cb on cb.point_id=sp.id where cb.id=c.batch_id and sp.user_id=actor_id and sp.enabled and exists(select from user_roles u join profiles f on f.id=u.user_id join permissions pm using(role_name) where f.id=actor_id and f.enabled and pm.capability in ('*','sell'));
insert into sales_transactions values(c.id,p.id,v.price,v.price*p.bps*0.0001,now());
insert into audit_logs(actor,action,entity) values(actor_id,op,c.id);
return to_jsonb(v.price);
end if;
raise exception 'unknown';
end$$;
revoke execute on function card_operation(uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function card_operation(uuid,text,uuid,uuid,jsonb) to service_role;
commit;
