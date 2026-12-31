begin;

create function public.manage_catalog(action text, target uuid, details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  label text := nullif(btrim(details->>'name'), '');
  active boolean := (details->>'enabled')::boolean;
begin
  case action
    when 'network_name' then
      if not (ur.can('manage') or ur.can('network')) then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.networks set name = label
      where id = target and (owner_id = actor or ur.can('manage'));
    when 'router_name' then
      if not (ur.can('manage') or ur.can('network')) then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.network_routers as router set name = label
      from public.networks as network
      where router.id = target and network.id = router.network_id
        and (network.owner_id = actor or ur.can('manage'));
    when 'plan_name' then
      if not ur.can('manage') then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.plans set name = label where id = target;
    when 'plan_enabled' then
      if not ur.can('manage') then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.plans set enabled = active where id = target;
    when 'point_enabled' then
      if not ur.can('manage') then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.sales_points set enabled = active where id = target;
    when 'user_enabled' then
      if not ur.can('*') or actor = target or exists (
        select from public.user_roles where user_id = target and role_name = 'super_admin'
      ) then
        raise exception 'access denied' using errcode = '42501';
      end if;
      update public.profiles set enabled = active where id = target;
    else
      raise exception 'unknown operation' using errcode = '22023';
  end case;
  if not found then
    raise exception 'record unavailable' using errcode = '42501';
  end if;
  insert into public.audit_logs(actor, action, entity) values (actor, manage_catalog.action, target);
end;
$$;
revoke execute on function public.manage_catalog(text, uuid, jsonb) from public, anon;
grant execute on function public.manage_catalog(text, uuid, jsonb) to authenticated;

commit;
