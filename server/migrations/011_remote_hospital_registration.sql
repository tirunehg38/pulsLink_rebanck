-- PulseLink Migration 011: Remote Hospital Registration & Admin Approval RPC
-- Supports remote facility registration, pending verification state, and atomic approval.

-- 1. Update public.profiles role constraint to allow 'pending_staff'
do $$
begin
  -- Drop pre-existing role check constraint if present
  alter table public.profiles drop constraint if exists profiles_role_check;
  alter table public.profiles add constraint profiles_role_check
    check (role in ('donor', 'hospital_staff', 'admin', 'pending_staff'));
exception when others then
  null;
end $$;

-- 2. Add hospital_id to public.profiles if not present
alter table public.profiles add column if not exists hospital_id uuid references public.hospitals(id) on delete set null;

-- 3. Alter public.hospitals to add registration and approval audit columns
alter table public.hospitals add column if not exists license_number text;
alter table public.hospitals add column if not exists official_email text;
alter table public.hospitals add column if not exists contact_person text;
alter table public.hospitals add column if not exists contact_phone text;
alter table public.hospitals add column if not exists address text;
alter table public.hospitals add column if not exists verified boolean default false;
alter table public.hospitals add column if not exists approved_at timestamptz;
alter table public.hospitals add column if not exists approved_by uuid references auth.users(id) on delete set null;
alter table public.hospitals add column if not exists applicant_user_id uuid references auth.users(id) on delete set null;
alter table public.hospitals add column if not exists created_at timestamptz default now();

-- Ensure unique constraint on license_number
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'hospitals_license_number_key' and conrelid = 'public.hospitals'::regclass
  ) then
    alter table public.hospitals add constraint hospitals_license_number_key unique (license_number);
  end if;
exception when others then
  null;
end $$;

-- 4. Atomic Approval RPC: approve_hospital_registration
create or replace function public.approve_hospital_registration(
  p_hospital_id uuid,
  p_admin_id uuid default null
)
returns table(
  success boolean,
  message text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hospital record;
  v_user_id uuid;
  v_blood_type text;
  v_blood_types text[] := array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
begin
  -- 1. Find the hospital
  select * into v_hospital from public.hospitals where id = p_hospital_id;
  if not found then
    raise exception 'Hospital not found' using errcode = 'P0002';
  end if;

  -- 2. Mark hospital as verified
  update public.hospitals
  set verified = true,
      approved_at = now(),
      approved_by = p_admin_id
  where id = p_hospital_id;

  -- 3. Find applicant user
  v_user_id := v_hospital.applicant_user_id;
  if v_user_id is null then
    select id into v_user_id from public.profiles where hospital_id = p_hospital_id limit 1;
  end if;

  if v_user_id is not null then
    -- Update profile role to hospital_staff
    update public.profiles
    set role = 'hospital_staff',
        hospital_id = p_hospital_id
    where id = v_user_id;

    -- Upsert into hospital_staff table
    insert into public.hospital_staff (user_id, hospital_id, staff_role)
    values (v_user_id, p_hospital_id, 'hospital_admin')
    on conflict (user_id) do update
    set hospital_id = excluded.hospital_id,
        staff_role = excluded.staff_role;
  end if;

  -- 4. Initialize 8 rows in public.blood_inventory for this hospital
  foreach v_blood_type in array v_blood_types loop
    insert into public.blood_inventory (hospital_id, blood_type, units_available, last_updated)
    values (p_hospital_id, v_blood_type, 0, now())
    on conflict (hospital_id, blood_type) do nothing;
  end loop;

  -- 5. Record audit log if table exists
  begin
    insert into public.auth_audit_logs (
      action,
      actor_id,
      target_user_id,
      target_hospital_id,
      details
    ) values (
      'approve_hospital_registration',
      p_admin_id,
      v_user_id,
      p_hospital_id,
      jsonb_build_object('hospital_name', v_hospital.name, 'license_number', v_hospital.license_number)
    );
  exception when others then
    -- Non-blocking
    null;
  end;

  return query select true, 'Hospital registration approved and inventory initialized.'::text;
end;
$$;

revoke all on function public.approve_hospital_registration(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_hospital_registration(uuid, uuid) to service_role;
