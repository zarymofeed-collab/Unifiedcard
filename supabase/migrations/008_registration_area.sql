begin;

alter table public.profiles add column area text
  check (area is null or length(trim(area)) between 1 and 120);

create or replace function ur.register() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  metadata jsonb := new.raw_user_meta_data;
begin
  if new.email_confirmed_at is not null and metadata->>'terms' = 'true' then
    insert into profiles (id, full_name, phone, province, district, area)
    values (new.id, metadata->>'full_name', metadata->>'phone',
            metadata->>'province', metadata->>'district',
            nullif(trim(metadata->>'area'), ''))
    on conflict do nothing;
    if found then
      insert into user_roles values (new.id, 'owner');
      insert into network_owners values (new.id);
      insert into wallets (owner_id) values (new.id);
      insert into networks (owner_id, name) values (new.id, metadata->>'network');
    end if;
  end if;
  return new;
end;
$$;

commit;
