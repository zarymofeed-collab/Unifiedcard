begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); ra uuid; rb uuid; na uuid; nb uuid; p uuid; v uuid; batch uuid; card uuid; req uuid:=gen_random_uuid(); code text:=gen_random_uuid()::text; caught boolean:=false;
begin
insert into auth.users(id,email_confirmed_at,raw_user_meta_data)
select uid,now(),jsonb_build_object('full_name','acceptance','network','acceptance','phone','test','province','test','district','test','area','acceptance area','terms',true)
from unnest(array[a,b]) as t(uid);
if (select area from profiles where id=a) is distinct from 'acceptance area' then
  raise exception 'registration area was not saved';
end if;
select id into strict na from networks where owner_id=a;
select id into strict nb from networks where owner_id=b;
update networks set enabled=true where id in (na,nb);
insert into network_routers(network_id,name,version,address,enabled) values(na,'acceptance',7,'192.0.2.1',true) returning id into ra;
insert into network_routers(network_id,name,version,address,enabled) values(nb,'acceptance',6,'192.0.2.2',true) returning id into rb;
insert into plans(name) values('acceptance') returning id into p;
insert into plan_versions(plan_id,price,quota,validity,rate,bps) values(p,10,100001000000,600,0.2,2000) returning id into v;
insert into card_batches(version_id) values(v) returning id into batch;
update ur.launch_controls set enabled=false;
begin
 insert into cards(batch_id,code_hash,tail) values(batch,code,'test');
exception when insufficient_privilege then caught:=true; end;
if not caught then raise exception 'card issue enabled during preview'; end if;
caught:=false;
update ur.launch_controls set enabled=true where operation in ('issue','radius','withdraw','payout');
insert into cards(batch_id,code_hash,tail) values(batch,code,'test') returning id into card;
perform open_session('192.0.2.1',code,'device',a::text,'one');
begin
 perform open_session('192.0.2.2',code,'device',b::text,'two');
exception when raise_exception then caught:=sqlerrm='concurrent limit'; end;
if not caught then raise exception 'concurrent session accepted'; end if;
perform account_usage(a::text,40000000000,60000000000,10,false);
if account_usage(a::text,40000000000,60000000000,10,true)<>0 then raise exception 'duplicate'; end if;
perform open_session('192.0.2.2',code,'device',b::text,'two');
perform account_usage(b::text,1000000,0,1,true);
if (select available from wallets where owner_id=a)<>16000 or (select available from wallets where owner_id=b)<>0.16 then raise exception 'wallet'; end if;
caught:=false;
begin
 perform open_session('192.0.2.1',code,'device',req::text,'three');
exception when raise_exception then caught:=sqlerrm='exhausted'; end;
if not caught then raise exception 'balance'; end if;
perform set_config('request.jwt.claim.sub',a::text,true);
execute 'set local role authenticated';
if exists(select from wallets where owner_id=b) or exists(select from network_routers where id=rb) or not exists(select from wallets where owner_id=a) then raise exception 'RLS'; end if;
if jsonb_array_length(owner_portal()->'routers') <> 1
  or owner_portal()->'routers'->0->>'id' is distinct from ra::text then raise exception 'owner portal router isolation'; end if;
if (select sum(mb::numeric) from usage_report) is distinct from 100000::numeric
  then raise exception 'daily report consumption or owner isolation'; end if;
perform save_network_location(na,'{"latitude":15,"longitude":44,"description":"acceptance","consent":true}');
if owner_portal()->'networks'->0->'location'->>'description' is distinct from 'acceptance'
  then raise exception 'location not saved'; end if;
caught:=false;
begin
 perform save_network_location(nb,null);
exception when insufficient_privilege then caught:=true; end;
if not caught then raise exception 'cross-owner location access'; end if;
caught:=false;
begin
 perform owner_router_action(rb,'archive');
exception when insufficient_privilege then caught:=true; end;
if not caught then raise exception 'cross-owner router access'; end if;
perform save_network_location(na,null);
if owner_portal()->'networks'->0->'location' is distinct from 'null'::jsonb
  then raise exception 'location not removed'; end if;
perform owner_router_action(ra,'suspend');
if owner_portal()->'routers'->0->>'suspended' is distinct from 'true' then raise exception 'router not suspended'; end if;
perform perform_action('withdraw',jsonb_build_object('id',req,'amount',16000));
execute 'reset role';
insert into user_roles values(b,'accountant');
perform set_config('request.jwt.claim.sub',b::text,true);
perform perform_action('paid',jsonb_build_object('id',req));
caught:=false;
begin
 perform perform_action('paid',jsonb_build_object('id',req));
exception when no_data_found then caught:=true; end;
if not caught or (select paid from wallets where owner_id=a)<>16000 then raise exception 'settlement'; end if;
end$$;
rollback;
