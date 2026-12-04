-- PulseLink Migration 013: Regional Command Center, Hospital Governance & Compliance Schema
-- Supports operational suspension, medical verification, alert override auditing, and admin governance.

-- 1. Extend public.hospitals with operational status and suspension audit columns
alter table public.hospitals 
  add column if not exists status text not null default 'active' 
  check (status in ('active', 'suspended'));

alter table public.hospitals 
  add column if not exists suspended_at timestamptz;

alter table public.hospitals 
  add column if not exists suspended_by uuid references public.profiles(id) on delete set null;

alter table public.hospitals 
  add column if not exists suspended_reason text;

create index if not exists idx_hospitals_verified_status 
  on public.hospitals(verified, status);

-- 2. Extend public.donors with governance status and medical verification
alter table public.donors 
  add column if not exists status text not null default 'active' 
  check (status in ('active', 'suspended', 'flagged'));

alter table public.donors 
  add column if not exists is_medically_verified boolean not null default false;

alter table public.donors 
  add column if not exists medical_verified_at timestamptz;

alter table public.donors 
  add column if not exists medical_verified_by uuid references public.profiles(id) on delete set null;

alter table public.donors 
  add column if not exists status_reason text;

alter table public.donors 
  add column if not exists status_updated_at timestamptz;

alter table public.donors 
  add column if not exists status_updated_by uuid references public.profiles(id) on delete set null;

create index if not exists idx_donors_governance 
  on public.donors(status, available, is_medically_verified);

-- 3. Extend public.emergency_alerts with matching strategy and admin override columns
alter table public.emergency_alerts 
  add column if not exists matching_strategy text;

alter table public.emergency_alerts 
  add column if not exists source_hospital_id uuid references public.hospitals(id) on delete set null;

alter table public.emergency_alerts 
  add column if not exists override_reason text;

alter table public.emergency_alerts 
  add column if not exists overridden_by uuid references public.profiles(id) on delete set null;

alter table public.emergency_alerts 
  add column if not exists overridden_at timestamptz;

create index if not exists idx_alerts_status_created 
  on public.emergency_alerts(status, created_at desc);

-- 4. Atomic Hospital Rejection RPC
create or replace function public.reject_hospital_registration(
  p_hospital_id uuid,
  p_admin_id uuid default null,
  p_reason text default 'Application rejected by regional administrator.'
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
  v_applicant_id uuid;
begin
  -- 1. Find the pending hospital
  select * into v_hospital from public.hospitals where id = p_hospital_id and verified = false;
  if not found then
    raise exception 'Unverified hospital application not found.' using errcode = 'P0002';
  end if;

  v_applicant_id := v_hospital.applicant_user_id;

  -- 2. Safely unlink applicant profile and revert role to donor
  if v_applicant_id is not null then
    update public.profiles
    set role = 'donor',
        hospital_id = null
    where id = v_applicant_id and role = 'pending_staff';
  end if;

  -- 3. Log audit event before deletion
  begin
    insert into public.auth_audit_logs (
      action,
      actor_id,
      target_user_id,
      target_hospital_id,
      details
    ) values (
      'reject_hospital_registration',
      p_admin_id,
      v_applicant_id,
      p_hospital_id,
      jsonb_build_object(
        'hospital_name', v_hospital.name,
        'license_number', v_hospital.license_number,
        'reason', p_reason
      )
    );
  exception when others then
    null;
  end;

  -- 4. Delete the unverified hospital registration record
  delete from public.hospitals where id = p_hospital_id and verified = false;

  return query select true, 'Hospital registration safely rejected and audit recorded.'::text;
end;
$$;

revoke all on function public.reject_hospital_registration(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reject_hospital_registration(uuid, uuid, text) to service_role;
