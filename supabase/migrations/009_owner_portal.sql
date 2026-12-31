begin;

alter table public.network_routers add column suspended_at timestamptz;
alter table public.network_routers add column archived_at timestamptz;

create policy owner_session_events on public.usage_events for select to authenticated
using (exists (select from public.radacct session
  where session.radacctid = usage_events.session_id and session.owner_id = auth.uid()));

create or replace view public.usage_report with (security_invoker=true) as
select ledger.owner_id, date_trunc('day', ledger.created_at at time zone 'Asia/Aden')::date as day,
  sum(ledger.gross)::text as gross, sum(ledger.fee)::text as fee, sum(ledger.net)::text as net,
  (sum(event.bytes) * 0.000001)::text as mb, (sum(event.bytes) * 0.000000001)::text as gb
from public.usage_ledger ledger
join public.usage_events event on event.id = ledger.event_id
group by 1, 2;

create table public.network_locations (
  network_id uuid primary key references public.networks,
  latitude numeric(8,6) not null check (latitude between -90 and 90),
  longitude numeric(9,6) not null check (longitude between -180 and 180),
  description text not null check (length(description) <= 500),
  consent_at timestamptz not null
);
alter table public.network_locations enable row level security;
revoke all on public.network_locations from public, anon, authenticated;

create function public.save_network_location(target uuid, location jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if not ur.can('network') or not exists (
    select from public.networks where id = target and owner_id = actor
  ) then raise exception 'access denied' using errcode = '42501'; end if;
  if location is null then
    delete from public.network_locations where network_id = target;
  else
    if location->'consent' is distinct from 'true'::jsonb then
      raise exception 'consent required' using errcode = '22023';
    end if;
    insert into public.network_locations
      (network_id, latitude, longitude, description, consent_at)
    values (target, (location->>'latitude')::numeric, (location->>'longitude')::numeric,
      btrim(coalesce(location->>'description', '')), now())
    on conflict (network_id) do update set latitude = excluded.latitude,
      longitude = excluded.longitude, description = excluded.description, consent_at = excluded.consent_at;
  end if;
  insert into public.audit_logs(actor, action, entity)
  values (actor, case when location is null then 'location_removed' else 'location_saved' end, target);
end;
$$;

create function public.owner_portal() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  routers jsonb;
begin
  if not ur.can('network') then
    raise exception 'access denied' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', router.id, 'name', router.name, 'version', router.version,
    'network', network.name, 'suspended', router.suspended_at is not null,
    'provisioning', coalesce(provision.state, 'pending'),
    'verified_at', provision.verified_at, 'last_accounting', traffic.last_accounting,
    'bytes', coalesce(traffic.bytes, 0)::text,
    'accounting_recent', coalesce(traffic.last_accounting > now() - interval '3 minutes', false)
  ) order by network.name, router.name), '[]'::jsonb)
  into routers
  from public.network_routers router
  join public.networks network on network.id = router.network_id
  left join public.router_provisioning provision on provision.router_id = router.id
  left join lateral (
    select max(session.acctupdatetime) as last_accounting,
      sum(session.acctinputoctets::numeric + session.acctoutputoctets) as bytes
    from public.radacct session
    where session.router_id = router.id and session.owner_id = actor
  ) traffic on true
  where network.owner_id = actor and router.archived_at is null;

  return jsonb_build_object(
    'owner', (select full_name from public.profiles where id = actor),
    'networks', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name,
      'location', case when l.network_id is not null then jsonb_build_object(
        'latitude', l.latitude, 'longitude', l.longitude, 'description', l.description
      ) end) order by n.name), '[]'::jsonb)
      from public.networks n left join public.network_locations l on l.network_id = n.id
      where n.owner_id = actor),
    'routers', routers,
    'day', public.summary_report('day'),
    'month', public.summary_report('month'),
    'wallet', (select available::text from public.wallets where owner_id = actor)
  );
end;
$$;

create function public.owner_router_action(target uuid, operation text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  router public.network_routers;
begin
  if not ur.can('network') or operation is null or operation not in ('suspend', 'resume', 'archive') then
    raise exception 'access denied' using errcode = '42501';
  end if;
  select r.* into router
  from public.network_routers r join public.networks n on n.id = r.network_id
  where r.id = target and n.owner_id = actor and r.archived_at is null
  for update of r;
  if not found then
    raise exception 'record unavailable' using errcode = '42501';
  end if;
  if operation = 'resume' then
    if router.suspended_at is null
      or not exists (select from public.networks where id = router.network_id and enabled)
      or not exists (select from public.router_provisioning where router_id = target and verified_at is not null)
      or not exists (select from public.nas where router_id = target) then
      raise exception 'router not verified' using errcode = '22023';
    end if;
    update public.network_routers set enabled = true, suspended_at = null where id = target;
  elsif operation = 'archive' then
    update public.network_routers set enabled = false, archived_at = now() where id = target;
  else
    update public.network_routers set enabled = false, suspended_at = now() where id = target;
  end if;
  insert into public.audit_logs(actor, action, entity) values (actor, 'router_' || operation, target);
end;
$$;

revoke execute on function public.owner_portal(), public.owner_router_action(uuid, text),
  public.save_network_location(uuid, jsonb) from public, anon;
grant execute on function public.owner_portal(), public.owner_router_action(uuid, text),
  public.save_network_location(uuid, jsonb) to authenticated;

commit;
