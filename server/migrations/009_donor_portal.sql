-- Donor portal records. Access goes through authenticated, owner-scoped server routes.
begin;
create table if not exists public.donor_appointments (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.donors(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id),
  scheduled_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'completed', 'missed')),
  created_at timestamptz not null default now()
);
create unique index if not exists donor_one_upcoming_appointment on public.donor_appointments(donor_id) where status = 'booked';
create table if not exists public.donor_screenings (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.donors(id) on delete cascade,
  answers jsonb not null,
  status text not null default 'pending_review' check (status = 'pending_review'),
  created_at timestamptz not null default now()
);
create table if not exists public.donor_preferences (
  donor_id uuid primary key references public.donors(id) on delete cascade,
  email_notifications boolean not null default true,
  location_sharing boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.donor_account_requests (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null unique references public.donors(id) on delete cascade,
  kind text not null default 'deletion' check (kind = 'deletion'),
  status text not null default 'requested' check (status = 'requested'),
  created_at timestamptz not null default now()
);
alter table public.donor_appointments enable row level security;
alter table public.donor_screenings enable row level security;
alter table public.donor_preferences enable row level security;
alter table public.donor_account_requests enable row level security;
revoke all on public.donor_appointments, public.donor_screenings, public.donor_preferences, public.donor_account_requests from anon, authenticated;
grant all on public.donor_appointments, public.donor_screenings, public.donor_preferences, public.donor_account_requests to service_role;

create or replace function public.book_donor_appointment(p_profile_id uuid, p_hospital_id uuid, p_scheduled_at timestamptz, p_appointment_id uuid default null)
returns public.donor_appointments language plpgsql security definer set search_path = public, extensions as $$
declare d public.donors; a public.donor_appointments;
begin
  select * into d from public.donors where profile_id = p_profile_id for update;
  if not found then raise exception 'Donor not found' using errcode = 'P0002'; end if;
  if p_scheduled_at is null or p_scheduled_at <= now() then raise exception 'Choose a future appointment time' using errcode = '22023'; end if;
  if d.last_donation_date is not null and p_scheduled_at::date < d.last_donation_date::date + 90 then
    raise exception 'Appointment must be after your recovery window' using errcode = '22023';
  end if;
  if not exists(select 1 from public.hospitals where id = p_hospital_id and verified) then
    raise exception 'Choose a verified hospital' using errcode = '22023';
  end if;
  if p_appointment_id is null then
    -- Expired bookings remain visible as past visits without implying a donation.
    update public.donor_appointments set status = 'missed' where donor_id = d.id and status = 'booked' and scheduled_at <= now();
    insert into public.donor_appointments(donor_id, hospital_id, scheduled_at) values(d.id, p_hospital_id, p_scheduled_at) returning * into a;
  else
    update public.donor_appointments set hospital_id = p_hospital_id, scheduled_at = p_scheduled_at
    where id = p_appointment_id and donor_id = d.id and status = 'booked' and scheduled_at > now() returning * into a;
    if not found then raise exception 'Upcoming appointment not found' using errcode = 'P0002'; end if;
  end if;
  return a;
end; $$;
revoke all on function public.book_donor_appointment(uuid, uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.book_donor_appointment(uuid, uuid, timestamptz, uuid) to service_role;

-- Location privacy removes coordinates rather than merely hiding them in the UI.
alter table public.donors alter column location drop not null;
insert into public.donor_preferences(donor_id, location_sharing)
select id, location is not null from public.donors on conflict (donor_id) do nothing;
create or replace function public.apply_donor_location_privacy()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if not new.location_sharing then
    update public.donors set location = null where id = new.donor_id;
  end if;
  return new;
end; $$;
drop trigger if exists donor_location_privacy on public.donor_preferences;
create trigger donor_location_privacy after insert or update of location_sharing on public.donor_preferences
for each row execute function public.apply_donor_location_privacy();

-- Keep the invitation record for in-app alerts while suppressing opted-out SMS.
create or replace function public.apply_donor_sms_preference()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if exists(select 1 from public.donors where id = new.donor_id and not sms_notifications_enabled) then
    new.state := 'cancelled';
  end if;
  return new;
end; $$;
drop trigger if exists donor_sms_preference on public.dispatch_sms_outbox;
create trigger donor_sms_preference before insert or update of state on public.dispatch_sms_outbox
for each row execute function public.apply_donor_sms_preference();
create or replace function public.cancel_opted_out_sms()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if not new.sms_notifications_enabled then
    update public.dispatch_sms_outbox set state = 'cancelled' where donor_id = new.id and state = 'queued';
  end if;
  return new;
end; $$;
drop trigger if exists donor_sms_opt_out on public.donors;
create trigger donor_sms_opt_out after update of sms_notifications_enabled on public.donors
for each row execute function public.cancel_opted_out_sms();
revoke all on function public.apply_donor_location_privacy(), public.apply_donor_sms_preference(), public.cancel_opted_out_sms() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
