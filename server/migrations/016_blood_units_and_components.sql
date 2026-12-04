-- PulseLink Migration 016: Cold-Chain Blood Bag Ledger, Component Separation & FIFO Expiry
-- Upgrades blood_inventory to support component-scoped uniqueness and introduces
-- bag/batch-level tracking in public.blood_units with atomic separation & expiry RPCs.

begin;

-- 1. Upgrade public.blood_inventory uniqueness to (hospital_id, blood_type, blood_component)
alter table public.blood_inventory
  add column if not exists blood_component text not null default 'whole_blood';

do $$
begin
  alter table public.blood_inventory drop constraint if exists blood_inventory_component_check;
  alter table public.blood_inventory add constraint blood_inventory_component_check
    check (blood_component in ('whole_blood', 'red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate'));
exception when others then
  null;
end $$;

do $$
begin
  alter table public.blood_inventory drop constraint if exists blood_inventory_hospital_id_blood_type_key;
  alter table public.blood_inventory drop constraint if exists blood_inventory_hospital_blood_type_key;
  if not exists (
    select 1 from pg_constraint
    where conname = 'blood_inventory_hospital_type_component_key'
      and conrelid = 'public.blood_inventory'::regclass
  ) then
    alter table public.blood_inventory
      add constraint blood_inventory_hospital_type_component_key
      unique (hospital_id, blood_type, blood_component);
  end if;
exception when others then
  null;
end $$;

-- 2. Create public.blood_units (Bag / Batch Cold-Chain Ledger)
create table if not exists public.blood_units (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  bag_code text not null unique,
  blood_type text not null check (blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  blood_component text not null default 'whole_blood'
    check (blood_component in ('whole_blood', 'red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate')),
  units integer not null default 1 check (units > 0),
  collection_date date not null default current_date,
  expiry_date date not null,
  source_type text not null default 'manual_entry'
    check (source_type in ('voluntary_donor', 'emergency_donor', 'central_intake', 'component_separation', 'transfer', 'manual_entry')),
  source_unit_id uuid references public.blood_units(id) on delete set null,
  donor_id uuid references public.donors(id) on delete set null,
  status text not null default 'available'
    check (status in ('available', 'reserved', 'in_transit', 'transfused', 'separated', 'expired', 'discarded')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blood_units_fifo
  on public.blood_units(hospital_id, status, expiry_date asc);

create index if not exists idx_blood_units_type_component
  on public.blood_units(hospital_id, blood_type, blood_component, status);

alter table public.blood_units enable row level security;
revoke all on table public.blood_units from anon, authenticated;
grant all on table public.blood_units to service_role;

-- 3. Helper RPC: Reconcile or increment component inventory cleanly
create or replace function public.adjust_component_inventory(
  p_hospital_id uuid,
  p_blood_type text,
  p_blood_component text,
  p_delta integer
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_new_units integer;
begin
  insert into public.blood_inventory (hospital_id, blood_type, blood_component, units_available, last_updated)
  values (p_hospital_id, p_blood_type, coalesce(p_blood_component, 'whole_blood'), greatest(0, p_delta), now())
  on conflict (hospital_id, blood_type, blood_component) do update
  set units_available = greatest(0, public.blood_inventory.units_available + p_delta),
      last_updated = now()
  returning units_available into v_new_units;

  return v_new_units;
end;
$$;

revoke all on function public.adjust_component_inventory(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.adjust_component_inventory(uuid, text, text, integer) to service_role;

-- 4. Atomic Whole-Blood Component Separation RPC
-- Marks a whole_blood batch as 'separated', creates component bags (RBC 42d, Platelets 5d, Plasma 365d, Cryo 365d),
-- decrements whole_blood stock, and increments target component stocks.
create or replace function public.separate_blood_unit(
  p_unit_id uuid,
  p_target_components text[] default array['red_blood_cells', 'plasma'],
  p_actor_id uuid default null
)
returns table(
  success boolean,
  message text,
  created_count integer
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_unit public.blood_units;
  v_comp text;
  v_expiry date;
  v_created integer := 0;
  v_suffix text;
begin
  select * into v_unit from public.blood_units where id = p_unit_id for update;
  if not found then
    raise exception 'Blood bag record not found' using errcode = 'P0002';
  end if;
  if v_unit.blood_component <> 'whole_blood' then
    raise exception 'Only whole_blood bags can be separated into components' using errcode = '22023';
  end if;
  if v_unit.status <> 'available' then
    raise exception 'Blood bag is not available for separation (status: %)', v_unit.status using errcode = 'P0003';
  end if;
  if v_unit.expiry_date < current_date then
    raise exception 'Cannot separate an expired blood bag' using errcode = 'P0003';
  end if;

  update public.blood_units
  set status = 'separated',
      updated_at = now()
  where id = v_unit.id;

  perform public.adjust_component_inventory(v_unit.hospital_id, v_unit.blood_type, 'whole_blood', -v_unit.units);

  foreach v_comp in array p_target_components loop
    if v_comp in ('red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate') then
      v_expiry := case v_comp
        when 'red_blood_cells' then v_unit.collection_date + 42
        when 'platelets' then v_unit.collection_date + 5
        when 'plasma' then v_unit.collection_date + 365
        when 'cryoprecipitate' then v_unit.collection_date + 365
      end;
      v_suffix := case v_comp
        when 'red_blood_cells' then 'RBC'
        when 'platelets' then 'PLT'
        when 'plasma' then 'PLS'
        when 'cryoprecipitate' then 'CRY'
      end;

      insert into public.blood_units (
        hospital_id,
        bag_code,
        blood_type,
        blood_component,
        units,
        collection_date,
        expiry_date,
        source_type,
        source_unit_id,
        donor_id,
        status,
        notes,
        created_by
      ) values (
        v_unit.hospital_id,
        v_unit.bag_code || '-' || v_suffix || '-' || substr(gen_random_uuid()::text, 1, 4),
        v_unit.blood_type,
        v_comp,
        v_unit.units,
        v_unit.collection_date,
        v_expiry,
        'component_separation',
        v_unit.id,
        v_unit.donor_id,
        case when v_expiry < current_date then 'expired' else 'available' end,
        format('Separated from whole blood bag %s', v_unit.bag_code),
        p_actor_id
      );

      if v_expiry >= current_date then
        perform public.adjust_component_inventory(v_unit.hospital_id, v_unit.blood_type, v_comp, v_unit.units);
      end if;

      v_created := v_created + 1;
    end if;
  end loop;

  if v_created = 0 then
    raise exception 'At least one valid target component is required' using errcode = '22023';
  end if;

  return query select true, format('Separated %s into %s component batch(es).', v_unit.bag_code, v_created), v_created;
end;
$$;

revoke all on function public.separate_blood_unit(uuid, text[], uuid) from public, anon, authenticated;
grant execute on function public.separate_blood_unit(uuid, text[], uuid) to service_role;

-- 5. Quarantine / Expire Stale Units RPC
create or replace function public.expire_stale_blood_units(
  p_hospital_id uuid default null
)
returns table(
  expired_batches integer,
  expired_units integer
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r record;
  v_batches integer := 0;
  v_units integer := 0;
begin
  for r in
    select id, hospital_id, blood_type, blood_component, units
    from public.blood_units
    where status = 'available'
      and expiry_date < current_date
      and (p_hospital_id is null or hospital_id = p_hospital_id)
    for update
  loop
    update public.blood_units
    set status = 'expired',
        updated_at = now()
    where id = r.id;

    perform public.adjust_component_inventory(r.hospital_id, r.blood_type, r.blood_component, -r.units);
    v_batches := v_batches + 1;
    v_units := v_units + r.units;
  end loop;

  return query select v_batches, v_units;
end;
$$;

revoke all on function public.expire_stale_blood_units(uuid) from public, anon, authenticated;
grant execute on function public.expire_stale_blood_units(uuid) to service_role;

-- 6. Make reserve_blood_units component-safe (defaults to whole_blood, or any available component)
drop function if exists public.reserve_blood_units(uuid, text, integer);
create or replace function public.reserve_blood_units(
  p_hospital_id uuid,
  p_blood_type text,
  p_units_to_reserve integer
)
returns table(
  success boolean,
  message text,
  remaining_units integer,
  hospital_id uuid,
  blood_type text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row record;
  v_remaining_units integer;
begin
  if p_units_to_reserve <= 0 then
    return query select false, 'Units to reserve must be greater than zero.'::text, 0, p_hospital_id, p_blood_type;
    return;
  end if;

  select id, units_available into v_row
  from public.blood_inventory
  where blood_inventory.hospital_id = p_hospital_id
    and blood_inventory.blood_type = p_blood_type
    and blood_inventory.units_available >= p_units_to_reserve
  order by case when blood_component = 'whole_blood' then 0 else 1 end, units_available desc
  limit 1
  for update;

  if not found then
    return query select false, 'Insufficient blood units available for reservation.'::text, 0, p_hospital_id, p_blood_type;
    return;
  end if;

  update public.blood_inventory
  set units_available = units_available - p_units_to_reserve,
      last_updated = now()
  where id = v_row.id
  returning units_available into v_remaining_units;

  return query select true, 'Units reserved successfully.'::text, v_remaining_units, p_hospital_id, p_blood_type;
end;
$$;

revoke all on function public.reserve_blood_units(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_blood_units(uuid, text, integer) to service_role;

notify pgrst, 'reload schema';
commit;
