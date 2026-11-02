-- PulseLink Donor Profile, PostGIS Location & Cooldown Schema Upgrades

-- 1. Ensure public.donors has all required metadata columns
alter table public.donors add column if not exists sms_notifications_enabled boolean not null default true;
alter table public.donors add column if not exists created_at timestamptz not null default now();
alter table public.donors add column if not exists updated_at timestamptz not null default now();

-- 2. Ensure public.donor_responses has created_at timestamp
alter table public.donor_responses add column if not exists created_at timestamptz not null default now();

-- 3. Register or update donor RPC function
drop function if exists public.register_or_update_donor(uuid, text, text, double precision, double precision, boolean, boolean);

create or replace function public.register_or_update_donor(
  p_profile_id uuid,
  p_blood_type text,
  p_phone text default null,
  p_longitude double precision default null,
  p_latitude double precision default null,
  p_available boolean default true,
  p_sms_notifications_enabled boolean default true
)
returns table(
  success boolean,
  message text,
  donor_id uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_donor_id uuid;
  v_location geography(Point, 4326);
begin
  if p_longitude is not null and p_latitude is not null then
    if p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180 then
      return query select false, 'Invalid latitude or longitude coordinates.'::text, null::uuid;
      return;
    end if;
    v_location := st_setsrid(st_point(p_longitude, p_latitude), 4326)::geography;
  end if;

  -- Update profile role to donor and phone if provided
  update public.profiles
  set role = 'donor',
      phone_number = coalesce(p_phone, phone_number)
  where id = p_profile_id;

  -- Upsert donor row
  insert into public.donors (
    profile_id,
    blood_type,
    available,
    sms_notifications_enabled,
    location,
    updated_at
  )
  values (
    p_profile_id,
    p_blood_type,
    coalesce(p_available, true),
    coalesce(p_sms_notifications_enabled, true),
    coalesce(v_location, st_setsrid(st_point(0, 0), 4326)::geography),
    now()
  )
  on conflict (profile_id) do update
  set blood_type = excluded.blood_type,
      available = excluded.available,
      sms_notifications_enabled = excluded.sms_notifications_enabled,
      location = case when v_location is not null then v_location else public.donors.location end,
      updated_at = now()
  returning id into v_donor_id;

  return query select true, 'Donor profile and location registered.'::text, v_donor_id;
end;
$$;

revoke all on function public.register_or_update_donor(uuid, text, text, double precision, double precision, boolean, boolean) from public, anon, authenticated;
grant execute on function public.register_or_update_donor(uuid, text, text, double precision, double precision, boolean, boolean) to service_role;
