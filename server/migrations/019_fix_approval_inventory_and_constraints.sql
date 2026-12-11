-- PulseLink Migration 019: Fix approve_hospital_registration blood_inventory conflict target after migration 016
-- Ensures approving a Mini Blood Bank or Hospital cleanly initializes component-scoped blood_inventory rows.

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
  v_has_component boolean;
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
      status = 'active',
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

  select exists(
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'blood_inventory' and column_name = 'blood_component'
  ) into v_has_component;

  foreach v_blood_type in array v_blood_types loop
    if v_has_component then
      insert into public.blood_inventory (hospital_id, blood_type, blood_component, units_available, last_updated)
      values (p_hospital_id, v_blood_type, 'whole_blood', 0, now())
      on conflict (hospital_id, blood_type, blood_component) do nothing;
    else
      insert into public.blood_inventory (hospital_id, blood_type, units_available, last_updated)
      values (p_hospital_id, v_blood_type, 0, now())
      on conflict (hospital_id, blood_type) do nothing;
    end if;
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
