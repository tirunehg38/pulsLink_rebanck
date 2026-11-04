-- PulseLink Alert Lifecycle, Multi-Unit Fulfillment & Clinical Confirmation Schema

-- 1. Add fulfillment and status columns to emergency_alerts
alter table public.emergency_alerts add column if not exists units_fulfilled integer not null default 0 check (units_fulfilled >= 0);
alter table public.emergency_alerts add column if not exists cancelled_reason text;
alter table public.emergency_alerts add column if not exists cancelled_at timestamptz;

-- 2. Add donation verification tracking to donor_responses
alter table public.donor_responses add column if not exists donation_status text not null default 'pending'
  check (donation_status in ('pending', 'confirmed', 'no_show'));
alter table public.donor_responses add column if not exists units_donated integer not null default 1 check (units_donated >= 0);
alter table public.donor_responses add column if not exists confirmed_at timestamptz;
alter table public.donor_responses add column if not exists confirmed_by uuid references public.profiles(id);

-- 3. Spatial Search Function for Nearby Hospitals
create or replace function public.search_nearby_hospitals(
  p_latitude double precision,
  p_longitude double precision,
  p_radius_meters double precision default 15000,
  p_verified_only boolean default false
)
returns table(
  id uuid,
  name text,
  verified boolean,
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
    st_y(h.location::geometry) as latitude,
    st_x(h.location::geometry) as longitude,
    st_distance(h.location, st_setsrid(st_point(p_longitude, p_latitude), 4326)::geography) as distance_meters
  from public.hospitals h
  where (not p_verified_only or h.verified = true)
    and st_dwithin(h.location, st_setsrid(st_point(p_longitude, p_latitude), 4326)::geography, p_radius_meters)
  order by distance_meters asc;
$$;

revoke all on function public.search_nearby_hospitals(double precision, double precision, double precision, boolean) from public, anon, authenticated;
grant execute on function public.search_nearby_hospitals(double precision, double precision, double precision, boolean) to service_role;

-- 4. Multi-Unit Aware Emergency Alert Acceptance RPC Function
create or replace function public.accept_emergency_alert_multi(
  p_alert_id uuid,
  p_donor_id uuid,
  p_eta_minutes integer,
  p_response_source text
)
returns table(
  success boolean,
  status text,
  units_needed integer,
  units_accepted bigint,
  is_fully_fulfilled boolean
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a public.emergency_alerts;
  d public.donors;
  h text;
  v_accepted_count bigint;
  v_fully_fulfilled boolean := false;
begin
  if p_eta_minutes is null or p_eta_minutes not between 0 and 1440 or p_response_source is null or p_response_source not in ('sms','web','call') then
    raise exception 'Invalid acceptance input' using errcode = '22023';
  end if;

  select * into a from public.emergency_alerts where id = p_alert_id for update;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  if a.status = 'fulfilled' then raise exception 'Alert has already been fulfilled by another donor.' using errcode = 'P0003'; end if;
  if a.status not in ('matching','pending') then raise exception 'Alert is no longer accepting donors.' using errcode = 'P0003'; end if;

  select * into d from public.donors where id = p_donor_id for update;
  if not found then raise exception 'Donor not found' using errcode = 'P0002'; end if;

  if not d.available or (d.last_donation_date is not null and d.last_donation_date > current_date - 90)
     or not exists(select 1 from public.dispatch_sms_outbox where alert_id = a.id and donor_id = d.id and kind = 'dispatch') then
    raise exception 'Donor is not eligible for this alert.' using errcode = 'P0003';
  end if;

  -- Record the donor response
  insert into public.donor_responses(alert_id, donor_id, response, eta_minutes, response_source, donation_status)
  values (a.id, d.id, 'accepted', p_eta_minutes, p_response_source, 'pending')
  on conflict (alert_id, donor_id) do update
  set response = 'accepted', eta_minutes = excluded.eta_minutes, response_source = excluded.response_source;

  -- Temporarily mark donor unavailable while attending dispatch
  update public.donors set available = false where id = d.id;

  -- Count total accepted donors for this alert
  select count(*) into v_accepted_count
  from public.donor_responses
  where alert_id = a.id and response = 'accepted';

  select name into h from public.hospitals where id = a.hospital_id;

  -- Check if units needed are now satisfied
  if v_accepted_count >= a.units_needed then
    v_fully_fulfilled := true;
    update public.emergency_alerts
    set status = 'fulfilled',
        units_fulfilled = v_accepted_count
    where id = a.id;

    -- Queue resolution SMS to other donors who did not accept
    insert into public.dispatch_sms_outbox(alert_id, donor_id, phone_number, message, kind)
    select distinct a.id, pd.id, p.phone_number,
      format('The emergency blood requirement at %s has been fulfilled. Thank you for your willingness to help!', h),
      'resolution'
    from public.donors pd
    join public.profiles p on p.id = pd.profile_id
    where pd.id not in (
      select donor_id from public.donor_responses where alert_id = a.id and response = 'accepted'
    ) and (
      exists(select 1 from public.sms_dispatch_logs l where l.alert_id = a.id and l.donor_id = pd.id)
      or exists(select 1 from public.dispatch_sms_outbox o where o.alert_id = a.id and o.donor_id = pd.id and o.kind = 'dispatch')
    )
    on conflict do nothing;

    -- Cancel remaining queued dispatches
    update public.dispatch_sms_outbox
    set state = 'cancelled'
    where alert_id = a.id and kind = 'dispatch' and state = 'queued';
  else
    update public.emergency_alerts
    set units_fulfilled = v_accepted_count
    where id = a.id;
  end if;

  return query select
    true,
    case when v_fully_fulfilled then 'fulfilled'::text else a.status end,
    a.units_needed,
    v_accepted_count,
    v_fully_fulfilled;
end;
$$;

revoke all on function public.accept_emergency_alert_multi(uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.accept_emergency_alert_multi(uuid, uuid, integer, text) to service_role;

-- 5. Clinical Confirmation RPC (Hospital staff confirms physical donation)
create or replace function public.confirm_clinical_donation(
  p_alert_id uuid,
  p_donor_id uuid,
  p_confirmed_by uuid,
  p_units_donated integer default 1
)
returns table(
  success boolean,
  message text,
  new_stock_units integer
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a public.emergency_alerts;
  d public.donors;
  v_new_units integer;
begin
  if p_units_donated is null or p_units_donated <= 0 then
    raise exception 'units_donated must be a positive integer.' using errcode = '22023';
  end if;

  select * into a from public.emergency_alerts where id = p_alert_id for update;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;

  select * into d from public.donors where id = p_donor_id for update;
  if not found then raise exception 'Donor not found' using errcode = 'P0002'; end if;

  -- Verify donor accepted this alert
  if not exists(
    select 1 from public.donor_responses
    where alert_id = a.id and donor_id = d.id and response = 'accepted'
  ) then
    raise exception 'Donor did not accept this alert.' using errcode = 'P0003';
  end if;

  -- Update donor response to confirmed
  update public.donor_responses
  set donation_status = 'confirmed',
      units_donated = p_units_donated,
      confirmed_at = now(),
      confirmed_by = p_confirmed_by
  where alert_id = a.id and donor_id = d.id;

  -- Apply 90-day cooldown and mark donor unavailable
  update public.donors
  set available = false,
      last_donation_date = current_date,
      updated_at = now()
  where id = d.id;

  -- Increment hospital blood inventory
  insert into public.blood_inventory(hospital_id, blood_type, units_available, last_updated)
  values (a.hospital_id, a.blood_type, p_units_donated, now())
  on conflict (hospital_id, blood_type) do update
  set units_available = public.blood_inventory.units_available + excluded.units_available,
      last_updated = now()
  returning units_available into v_new_units;

  return query select true, 'Donation successfully verified and inventory updated.'::text, v_new_units;
end;
$$;

revoke all on function public.confirm_clinical_donation(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.confirm_clinical_donation(uuid, uuid, uuid, integer) to service_role;

-- 6. No-Show Handling RPC (Donor did not show up or failed screening)
create or replace function public.mark_donor_no_show(
  p_alert_id uuid,
  p_donor_id uuid,
  p_reason text default null
)
returns table(
  success boolean,
  message text,
  alert_reopened boolean
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a public.emergency_alerts;
  d public.donors;
  v_reopened boolean := false;
  v_valid_accepted_count bigint;
begin
  select * into a from public.emergency_alerts where id = p_alert_id for update;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;

  select * into d from public.donors where id = p_donor_id for update;
  if not found then raise exception 'Donor not found' using errcode = 'P0002'; end if;

  -- Update response
  update public.donor_responses
  set donation_status = 'no_show'
  where alert_id = a.id and donor_id = d.id;

  -- Restore donor availability if last_donation_date is not recent from another donation
  update public.donors
  set available = true,
      last_donation_date = case when last_donation_date = current_date then null else last_donation_date end,
      updated_at = now()
  where id = d.id;

  -- Count remaining valid accepted responses
  select count(*) into v_valid_accepted_count
  from public.donor_responses
  where alert_id = a.id and response = 'accepted' and donation_status <> 'no_show';

  -- Reopen alert if needed
  if v_valid_accepted_count < a.units_needed and a.status = 'fulfilled' then
    update public.emergency_alerts
    set status = 'matching',
        units_fulfilled = v_valid_accepted_count
    where id = a.id;
    v_reopened := true;
  else
    update public.emergency_alerts
    set units_fulfilled = v_valid_accepted_count
    where id = a.id;
  end if;

  return query select true, 'Donor marked as no-show and availability restored.'::text, v_reopened;
end;
$$;

revoke all on function public.mark_donor_no_show(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mark_donor_no_show(uuid, uuid, text) to service_role;
