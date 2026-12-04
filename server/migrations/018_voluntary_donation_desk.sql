-- PulseLink Migration 018: Voluntary Donor -> Nearest Mini Blood Bank Pipeline & Staff Desk
-- Extends donor_appointments and donor_screenings with staff check-in, clinical screening review,
-- voluntary donation completion, and daily slot capacity checks.

begin;

-- 1. Extend public.donor_appointments for check-in & voluntary donation completion
alter table public.donor_appointments
  add column if not exists units_donated integer not null default 1 check (units_donated >= 0);

alter table public.donor_appointments
  add column if not exists blood_type text;

alter table public.donor_appointments
  add column if not exists bag_code text;

alter table public.donor_appointments
  add column if not exists blood_unit_id uuid references public.blood_units(id) on delete set null;

alter table public.donor_appointments
  add column if not exists confirmed_at timestamptz;

alter table public.donor_appointments
  add column if not exists confirmed_by uuid references public.profiles(id) on delete set null;

alter table public.donor_appointments
  add column if not exists notes text;

alter table public.donor_appointments
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  alter table public.donor_appointments drop constraint if exists donor_appointments_status_check;
  alter table public.donor_appointments add constraint donor_appointments_status_check
    check (status in ('booked', 'checked_in', 'completed', 'cancelled', 'missed', 'deferred'));
exception when others then
  null;
end $$;

create index if not exists idx_donor_appointments_hospital_status
  on public.donor_appointments(hospital_id, status, scheduled_at asc);

-- 2. Extend public.donor_screenings with staff review status & audit fields
alter table public.donor_screenings
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null;

alter table public.donor_screenings
  add column if not exists reviewed_at timestamptz;

alter table public.donor_screenings
  add column if not exists review_notes text;

do $$
begin
  alter table public.donor_screenings drop constraint if exists donor_screenings_status_check;
  alter table public.donor_screenings add constraint donor_screenings_status_check
    check (status in ('pending_review', 'cleared', 'deferred'));
exception when others then
  null;
end $$;

-- 3. Upgrade book_donor_appointment RPC to check voluntary donor acceptance & daily capacity
create or replace function public.book_donor_appointment(
  p_profile_id uuid,
  p_hospital_id uuid,
  p_scheduled_at timestamptz,
  p_appointment_id uuid default null
)
returns public.donor_appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.donors;
  h public.hospitals;
  a public.donor_appointments;
  v_booked_count integer;
begin
  select * into d from public.donors where profile_id = p_profile_id for update;
  if not found then raise exception 'Donor not found' using errcode = 'P0002'; end if;

  if p_scheduled_at is null or p_scheduled_at <= now() then
    raise exception 'Choose a future appointment time' using errcode = '22023';
  end if;

  if d.last_donation_date is not null and p_scheduled_at::date < d.last_donation_date::date + 90 then
    raise exception 'Appointment must be after your recovery window' using errcode = '22023';
  end if;

  select * into h from public.hospitals where id = p_hospital_id and verified = true;
  if not found then
    raise exception 'Choose a verified blood bank or hospital' using errcode = '22023';
  end if;

  if coalesce(h.status, 'active') <> 'active' then
    raise exception 'Selected facility is currently inactive' using errcode = '22023';
  end if;

  if h.daily_donor_capacity > 0 then
    select count(*) into v_booked_count
    from public.donor_appointments
    where hospital_id = p_hospital_id
      and scheduled_at::date = p_scheduled_at::date
      and status in ('booked', 'checked_in')
      and (p_appointment_id is null or id <> p_appointment_id);

    if v_booked_count >= h.daily_donor_capacity then
      raise exception 'Selected blood bank has reached its daily donor capacity for that date' using errcode = 'P0003';
    end if;
  end if;

  if p_appointment_id is null then
    update public.donor_appointments
    set status = 'missed', updated_at = now()
    where donor_id = d.id and status = 'booked' and scheduled_at <= now();

    insert into public.donor_appointments(donor_id, hospital_id, scheduled_at)
    values (d.id, p_hospital_id, p_scheduled_at)
    returning * into a;
  else
    update public.donor_appointments
    set hospital_id = p_hospital_id, scheduled_at = p_scheduled_at, updated_at = now()
    where id = p_appointment_id and donor_id = d.id and status = 'booked' and scheduled_at > now()
    returning * into a;
    if not found then raise exception 'Upcoming appointment not found' using errcode = 'P0002'; end if;
  end if;

  return a;
end;
$$;

revoke all on function public.book_donor_appointment(uuid, uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.book_donor_appointment(uuid, uuid, timestamptz, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
