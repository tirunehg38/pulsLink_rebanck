-- PulseLink Profiles & Hospital Staff Administration Schema

-- 1. Helper RPC for Atomic Staff Assignment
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
  v_hospital_exists boolean;
begin
  select exists(select 1 from public.profiles where id = p_user_id) into v_user_exists;
  if not v_user_exists then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  select exists(select 1 from public.hospitals where id = p_hospital_id) into v_hospital_exists;
  if not v_hospital_exists then
    raise exception 'Hospital not found' using errcode = 'P0002';
  end if;

  -- Update profile role to hospital_staff
  update public.profiles
  set role = 'hospital_staff'
  where id = p_user_id;

  -- Upsert into hospital_staff table
  insert into public.hospital_staff(user_id, hospital_id, staff_role)
  values (p_user_id, p_hospital_id, coalesce(p_staff_role, 'staff'))
  on conflict (user_id) do update
  set hospital_id = excluded.hospital_id,
      staff_role = excluded.staff_role;

  return query select true, 'Hospital staff assigned successfully.'::text;
end;
$$;

revoke all on function public.assign_hospital_staff(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.assign_hospital_staff(uuid, uuid, text) to service_role;

-- 2. Helper RPC for Removing Staff Assignment
create or replace function public.remove_hospital_staff(
  p_user_id uuid
)
returns table(
  success boolean,
  message text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not exists(select 1 from public.hospital_staff where user_id = p_user_id) then
    raise exception 'Staff assignment not found' using errcode = 'P0002';
  end if;

  delete from public.hospital_staff where user_id = p_user_id;

  -- Revert profile role back to donor
  update public.profiles
  set role = 'donor'
  where id = p_user_id;

  return query select true, 'Hospital staff assignment removed.'::text;
end;
$$;

revoke all on function public.remove_hospital_staff(uuid) from public, anon, authenticated;
grant execute on function public.remove_hospital_staff(uuid) to service_role;
