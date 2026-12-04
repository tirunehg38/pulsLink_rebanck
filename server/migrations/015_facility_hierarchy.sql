-- PulseLink Migration 015: Central Blood Bank, Mini Blood Banks & Hospital Hierarchy
-- Introduces hub-and-spoke facility typing, branch parenting, voluntary donor collection metadata,
-- extended RBAC roles ('central_admin', 'mini_bank_staff'), and automatic Central Blood Bank seeding.

begin;

-- 1. Extend public.hospitals with hierarchy & donor collection capabilities
alter table public.hospitals
  add column if not exists facility_type text not null default 'hospital'
  check (facility_type in ('central_blood_bank', 'mini_blood_bank', 'hospital'));

alter table public.hospitals
  add column if not exists parent_facility_id uuid references public.hospitals(id) on delete set null;

alter table public.hospitals
  add column if not exists accepts_voluntary_donors boolean not null default false;

alter table public.hospitals
  add column if not exists operating_hours jsonb not null
  default '{"mon_fri": "08:00-17:00", "sat": "08:00-13:00", "sun": "closed"}'::jsonb;

alter table public.hospitals
  add column if not exists daily_donor_capacity integer not null default 0
  check (daily_donor_capacity >= 0);

create index if not exists idx_hospitals_facility_type
  on public.hospitals(facility_type, verified, status);

create index if not exists idx_hospitals_parent_facility
  on public.hospitals(parent_facility_id);

-- 2. Extend public.profiles role constraint to support central_admin and mini_bank_staff
do $$
begin
  alter table public.profiles drop constraint if exists profiles_role_check;
  alter table public.profiles add constraint profiles_role_check
    check (role in ('donor', 'hospital_staff', 'mini_bank_staff', 'admin', 'central_admin', 'pending_staff'));
exception when others then
  null;
end $$;

-- 3. Seed or ensure a real Central Blood Bank facility row exists
do $$
declare
  v_central_id uuid;
  v_bt text;
  v_blood_types text[] := array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
begin
  select id into v_central_id
  from public.hospitals
  where facility_type = 'central_blood_bank'
  limit 1;

  if v_central_id is null then
    v_central_id := '00000000-0000-4000-8000-000000000001'::uuid;
    insert into public.hospitals (
      id,
      name,
      facility_type,
      parent_facility_id,
      accepts_voluntary_donors,
      daily_donor_capacity,
      operating_hours,
      license_number,
      official_email,
      contact_phone,
      address,
      verified,
      status,
      location,
      approved_at
    ) values (
      v_central_id,
      'Amhara Regional Central Blood Bank',
      'central_blood_bank',
      null,
      true,
      80,
      '{"mon_fri": "07:30-19:00", "sat": "08:00-16:00", "sun": "09:00-13:00"}'::jsonb,
      'MOH-CBB-BD-001',
      'central@pulselink.org',
      '+251582200001',
      'Bahir Dar Regional Blood Bank Hub, Amhara Region',
      true,
      'active',
      st_setsrid(st_point(37.3908, 11.5936), 4326)::geography,
      now()
    )
    on conflict (id) do update
    set facility_type = 'central_blood_bank',
        accepts_voluntary_donors = true,
        verified = true,
        status = 'active';
  end if;

  -- Initialize 8 blood groups in blood_inventory for the Central Blood Bank
  foreach v_bt in array v_blood_types loop
    insert into public.blood_inventory (hospital_id, blood_type, units_available, last_updated)
    values (v_central_id, v_bt, 0, now())
    on conflict (hospital_id, blood_type) do nothing;
  end loop;

  -- Link any existing admin / central_admin profiles without a hospital_id to the Central Blood Bank
  update public.profiles
  set hospital_id = v_central_id
  where role in ('admin', 'central_admin')
    and hospital_id is null;
end $$;

-- 4. Update search_nearby_hospitals RPC to support facility_type & voluntary donor filtering
drop function if exists public.search_nearby_hospitals(double precision, double precision, double precision, boolean);
drop function if exists public.search_nearby_hospitals(double precision, double precision, double precision, boolean, text, boolean);

create or replace function public.search_nearby_hospitals(
  p_latitude double precision,
  p_longitude double precision,
  p_radius_meters double precision default 15000,
  p_verified_only boolean default false,
  p_facility_type text default null,
  p_voluntary_only boolean default false
)
returns table(
  id uuid,
  name text,
  verified boolean,
  facility_type text,
  parent_facility_id uuid,
  accepts_voluntary_donors boolean,
  daily_donor_capacity integer,
  operating_hours jsonb,
  latitude double precision,
  longitude double precision,
  distance_meters double precision
)
language sql stable
set search_path = public, extensions
as $$
  select
    h.id,
    h.name,
    h.verified,
    h.facility_type,
    h.parent_facility_id,
    h.accepts_voluntary_donors,
    h.daily_donor_capacity,
    h.operating_hours,
    st_y(h.location::geometry) as latitude,
    st_x(h.location::geometry) as longitude,
    st_distance(h.location, st_setsrid(st_point(p_longitude, p_latitude), 4326)::geography) as distance_meters
  from public.hospitals h
  where (not p_verified_only or h.verified = true)
    and coalesce(h.status, 'active') = 'active'
    and (p_facility_type is null or h.facility_type = p_facility_type)
    and (not p_voluntary_only or h.accepts_voluntary_donors = true)
    and st_dwithin(h.location, st_setsrid(st_point(p_longitude, p_latitude), 4326)::geography, p_radius_meters)
  order by distance_meters asc;
$$;

revoke all on function public.search_nearby_hospitals(double precision, double precision, double precision, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.search_nearby_hospitals(double precision, double precision, double precision, boolean, text, boolean) to service_role;

-- 5. Update approve_hospital_registration RPC to assign facility-appropriate role & parent branch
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
  v_central_id uuid;
  v_target_role text;
  v_target_staff_role text;
  v_blood_type text;
  v_blood_types text[] := array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
begin
  select * into v_hospital from public.hospitals where id = p_hospital_id;
  if not found then
    raise exception 'Hospital not found' using errcode = 'P0002';
  end if;

  if v_hospital.facility_type = 'mini_blood_bank' and v_hospital.parent_facility_id is null then
    select id into v_central_id
    from public.hospitals
    where facility_type = 'central_blood_bank'
    limit 1;
  else
    v_central_id := v_hospital.parent_facility_id;
  end if;

  update public.hospitals
  set verified = true,
      parent_facility_id = coalesce(parent_facility_id, v_central_id),
      accepts_voluntary_donors = case
        when facility_type in ('central_blood_bank', 'mini_blood_bank') then true
        else accepts_voluntary_donors
      end,
      approved_at = now(),
      approved_by = p_admin_id
  where id = p_hospital_id;

  v_target_role := case
    when v_hospital.facility_type = 'mini_blood_bank' then 'mini_bank_staff'
    else 'hospital_staff'
  end;
  v_target_staff_role := case
    when v_hospital.facility_type = 'mini_blood_bank' then 'mini_bank_admin'
    else 'hospital_admin'
  end;

  v_user_id := v_hospital.applicant_user_id;
  if v_user_id is null then
    select id into v_user_id from public.profiles where hospital_id = p_hospital_id limit 1;
  end if;

  if v_user_id is not null then
    update public.profiles
    set role = v_target_role,
        hospital_id = p_hospital_id
    where id = v_user_id;

    insert into public.hospital_staff (user_id, hospital_id, staff_role)
    values (v_user_id, p_hospital_id, v_target_staff_role)
    on conflict (user_id) do update
    set hospital_id = excluded.hospital_id,
        staff_role = excluded.staff_role;
  end if;

  foreach v_blood_type in array v_blood_types loop
    insert into public.blood_inventory (hospital_id, blood_type, units_available, last_updated)
    values (p_hospital_id, v_blood_type, 0, now())
    on conflict (hospital_id, blood_type) do nothing;
  end loop;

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
      jsonb_build_object(
        'hospital_name', v_hospital.name,
        'facility_type', v_hospital.facility_type,
        'license_number', v_hospital.license_number
      )
    );
  exception when others then
    null;
  end;

  return query select true, 'Facility registration approved and inventory initialized.'::text;
end;
$$;

revoke all on function public.approve_hospital_registration(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_hospital_registration(uuid, uuid) to service_role;

-- 6. Update assign_hospital_staff RPC to assign mini_bank_staff for mini_blood_bank facilities
create or replace function public.assign_hospital_staff(
  p_user_id uuid,
  p_hospital_id uuid,
  p_staff_role text default 'staff'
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
  v_user_exists boolean;
  v_facility_type text;
  v_profile_role text;
begin
  select exists(select 1 from public.profiles where id = p_user_id) into v_user_exists;
  if not v_user_exists then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  select facility_type into v_facility_type from public.hospitals where id = p_hospital_id;
  if not found then
    raise exception 'Hospital not found' using errcode = 'P0002';
  end if;

  v_profile_role := case
    when v_facility_type = 'mini_blood_bank' then 'mini_bank_staff'
    when v_facility_type = 'central_blood_bank' then 'central_admin'
    else 'hospital_staff'
  end;

  update public.profiles
  set role = v_profile_role,
      hospital_id = p_hospital_id
  where id = p_user_id;

  insert into public.hospital_staff(user_id, hospital_id, staff_role)
  values (p_user_id, p_hospital_id, coalesce(p_staff_role, 'staff'))
  on conflict (user_id) do update
  set hospital_id = excluded.hospital_id,
      staff_role = excluded.staff_role;

  return query select true, 'Facility staff assigned successfully.'::text;
end;
$$;

revoke all on function public.assign_hospital_staff(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.assign_hospital_staff(uuid, uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
