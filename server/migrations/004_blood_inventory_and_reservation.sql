-- PulseLink Blood Inventory & Atomic Reservation Schema
-- Idempotent migration compatible with fresh installs and pre-existing tables/functions.

-- 1. Create table if it doesn't already exist
create table if not exists public.blood_inventory (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  blood_type text not null check (blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  units_available integer not null default 0 check (units_available >= 0),
  last_updated timestamptz not null default now(),
  unique(hospital_id, blood_type)
);

-- 2. If table already existed previously, ensure missing columns are added
alter table public.blood_inventory add column if not exists units_available integer default 0;
alter table public.blood_inventory add column if not exists last_updated timestamptz default now();

-- Ensure any null last_updated values are populated and set defaults/not null
update public.blood_inventory set last_updated = now() where last_updated is null;
alter table public.blood_inventory alter column last_updated set default now();
alter table public.blood_inventory alter column last_updated set not null;

-- 3. Ensure unique constraint on (hospital_id, blood_type) for ON CONFLICT upserts
do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname = 'public'
      and t.relname = 'blood_inventory'
      and c.contype = 'u'
      and (
        select array_agg(a.attname::text order by array_position(c.conkey, a.attnum))
        from pg_attribute a
        where a.attrelid = t.oid and a.attnum = any(c.conkey)
      ) = array['hospital_id', 'blood_type']
  ) then
    begin
      alter table public.blood_inventory add constraint blood_inventory_hospital_blood_type_key unique (hospital_id, blood_type);
    exception when others then
      null;
    end;
  end if;
end $$;

create index if not exists idx_blood_inventory_hospital on public.blood_inventory(hospital_id);

-- 4. Enable Row Level Security and grant permissions to service_role
alter table public.blood_inventory enable row level security;
revoke all on table public.blood_inventory from anon, authenticated;
grant all on table public.blood_inventory to service_role;

-- 5. Migrate any pre-existing records from legacy hospital_stock if present
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'hospital_stock') then
    insert into public.blood_inventory (hospital_id, blood_type, units_available, last_updated)
    select hospital_id, blood_type, units_available, now()
    from public.hospital_stock
    on conflict (hospital_id, blood_type) do update
    set units_available = excluded.units_available,
        last_updated = now();
  end if;
end $$;

-- 6. Atomic Blood Unit Reservation RPC Function
-- Drop pre-existing function signature to allow changing return types/out parameters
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
  v_current_units integer;
  v_remaining_units integer;
begin
  if p_units_to_reserve <= 0 then
    return query select false, 'Units to reserve must be greater than zero.'::text, 0, p_hospital_id, p_blood_type;
    return;
  end if;

  -- Row-level lock on inventory entry to prevent race conditions
  select units_available into v_current_units
  from public.blood_inventory
  where blood_inventory.hospital_id = p_hospital_id
    and blood_inventory.blood_type = p_blood_type
  for update;

  if not found then
    return query select false, 'Blood inventory record not found for this hospital and blood type.'::text, 0, p_hospital_id, p_blood_type;
    return;
  end if;

  if v_current_units < p_units_to_reserve then
    return query select false, format('Insufficient blood units available: requested %s, available %s.', p_units_to_reserve, v_current_units)::text, v_current_units, p_hospital_id, p_blood_type;
    return;
  end if;

  update public.blood_inventory
  set units_available = units_available - p_units_to_reserve,
      last_updated = now()
  where blood_inventory.hospital_id = p_hospital_id
    and blood_inventory.blood_type = p_blood_type
  returning units_available into v_remaining_units;

  return query select true, 'Stock reserved successfully.'::text, v_remaining_units, p_hospital_id, p_blood_type;
end;
$$;

revoke all on function public.reserve_blood_units(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_blood_units(uuid, text, integer) to service_role;
