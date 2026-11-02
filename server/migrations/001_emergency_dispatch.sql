-- Baseline schema contract for PulseLink Emergency Dispatch.
-- Enables PostGIS extension (in extensions schema as standard on Supabase).
create extension if not exists postgis with schema extensions;

-- Drop previous/conflicting versions of empty tables in dependency order
drop table if exists public.donor_responses cascade;
drop table if exists public.sms_dispatch_logs cascade;
drop table if exists public.dispatch_sms_outbox cascade;
drop table if exists public.emergency_alerts cascade;
drop table if exists public.hospital_stock cascade;
drop table if exists public.donors cascade;
drop table if exists public.hospitals cascade;
drop table if exists public.profiles cascade;

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone_number text not null unique check (phone_number ~ '^\+[1-9][0-9]{7,14}$')
);

create table public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location geography(Point,4326) not null
);

create table public.hospital_stock (
  hospital_id uuid references public.hospitals(id) on delete cascade,
  blood_type text not null,
  units_available integer not null check (units_available >= 0),
  primary key(hospital_id, blood_type)
);

create table public.donors (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  blood_type text not null,
  available boolean not null default true,
  last_donation_date date,
  location geography(Point,4326) not null
);

create table public.emergency_alerts (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  blood_type text not null,
  units_needed integer not null check (units_needed > 0),
  urgency text not null check (urgency in ('low','medium','high','critical')),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  notes text,
  status text not null check (status in ('pending','matching','fulfilled','cancelled')),
  created_at timestamptz not null default now()
);

create table public.donor_responses (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.emergency_alerts(id) on delete cascade,
  donor_id uuid not null references public.donors(id) on delete cascade,
  response text not null check (response in ('accepted','declined')),
  eta_minutes integer not null check (eta_minutes between 0 and 1440),
  response_source text not null check (response_source in ('sms','web','call')),
  unique(alert_id, donor_id)
);

create table public.sms_dispatch_logs (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.emergency_alerts(id) on delete cascade,
  donor_id uuid not null references public.donors(id) on delete cascade,
  gateway_status text not null check (gateway_status = 'sent'),
  message text not null,
  created_at timestamptz not null default now()
);

create table public.dispatch_sms_outbox (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.emergency_alerts(id) on delete cascade,
  donor_id uuid not null references public.donors(id) on delete cascade,
  phone_number text not null,
  message text not null,
  kind text not null check (kind in ('dispatch','resolution')),
  state text not null default 'queued',
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  unique(alert_id, donor_id, kind)
);

create index if not exists donors_location_idx on public.donors using gist(location);
create index if not exists hospitals_location_idx on public.hospitals using gist(location);
create index if not exists sms_alert_idx on public.sms_dispatch_logs(alert_id);

create or replace function public.check_inter_hospital_stock(
  p_hospital_id uuid,
  p_compatible_types text[],
  p_units_needed integer
)
returns table(hospital_id uuid, hospital_name text, units_available bigint, distance_meters double precision)
language sql stable set search_path = public, extensions as $$
  select h.id, h.name, sum(s.units_available), st_distance(h.location, origin.location)
  from public.hospitals origin
  join public.hospitals h on h.id <> origin.id
  join public.hospital_stock s on s.hospital_id = h.id
  where origin.id = p_hospital_id
    and s.blood_type = any(p_compatible_types)
    and st_dwithin(h.location, origin.location, 15000)
  group by h.id, h.name, h.location, origin.location
  having sum(s.units_available) >= p_units_needed
  order by 4
  limit 1;
$$;

create or replace function public.match_eligible_donors(
  p_hospital_id uuid,
  p_compatible_types text[],
  p_radius_meters integer default 15000
)
returns table(donor_id uuid, donor_name text, blood_type text, distance_meters double precision)
language sql stable set search_path = public, extensions as $$
  select d.id, p.full_name, d.blood_type, st_distance(d.location, h.location)
  from public.donors d
  join public.profiles p on p.id = d.profile_id
  join public.hospitals h on h.id = p_hospital_id
  where d.available
    and d.blood_type = any(p_compatible_types)
    and (d.last_donation_date is null or d.last_donation_date <= current_date - 90)
    and st_dwithin(d.location, h.location, least(p_radius_meters, 15000))
  order by 4;
$$;

create or replace function public.enqueue_dispatch_sms(
  p_alert_id uuid,
  p_donor_ids uuid[]
)
returns void language plpgsql set search_path = public, extensions as $$
declare
  a public.emergency_alerts;
  h text;
begin
  select * into a from public.emergency_alerts where id = p_alert_id for update;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  if a.status not in ('matching','pending') then return; end if;
  select name into h from public.hospitals where id = a.hospital_id;
  insert into public.dispatch_sms_outbox(alert_id, donor_id, phone_number, message, kind)
  select a.id, d.id, p.phone_number,
    format('Hello %s, %s urgently needs blood group %s. Reply YES %s [ETA minutes] to accept.', p.full_name, h, a.blood_type, a.id),
    'dispatch'
  from public.donors d
  join public.profiles p on p.id = d.profile_id
  where d.id = any(p_donor_ids)
  on conflict do nothing;
end;
$$;

create or replace function public.accept_emergency_alert(
  p_alert_id uuid,
  p_donor_id uuid,
  p_eta_minutes integer,
  p_response_source text
)
returns void language plpgsql set search_path = public, extensions as $$
declare
  a public.emergency_alerts;
  d public.donors;
  h text;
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

  insert into public.donor_responses(alert_id, donor_id, response, eta_minutes, response_source)
  values (a.id, d.id, 'accepted', p_eta_minutes, p_response_source);

  update public.emergency_alerts set status = 'fulfilled' where id = a.id;
  update public.donors set available = false, last_donation_date = current_date where id = d.id;

  select name into h from public.hospitals where id = a.hospital_id;

  -- Include queued/in-flight recipients too, so a send racing acceptance receives closure.
  insert into public.dispatch_sms_outbox(alert_id, donor_id, phone_number, message, kind)
  select distinct a.id, pd.id, p.phone_number,
    format('The emergency blood requirement at %s has been fulfilled. Thank you for your willingness to help!', h),
    'resolution'
  from public.donors pd
  join public.profiles p on p.id = pd.profile_id
  where pd.id <> d.id and (
    exists(select 1 from public.sms_dispatch_logs l where l.alert_id = a.id and l.donor_id = pd.id)
    or exists(select 1 from public.dispatch_sms_outbox o where o.alert_id = a.id and o.donor_id = pd.id and o.kind = 'dispatch')
  )
  on conflict do nothing;

  update public.dispatch_sms_outbox set state = 'cancelled' where alert_id = a.id and kind = 'dispatch' and state = 'queued';
end;
$$;

create or replace function public.claim_dispatch_sms()
returns setof public.dispatch_sms_outbox language sql set search_path = public, extensions as $$
  update public.dispatch_sms_outbox
  set state = 'sending', attempts = attempts + 1, available_at = now() + interval '2 minutes'
  where id in (
    select id from public.dispatch_sms_outbox
    where (state = 'queued' or state = 'sending')
      and available_at <= now()
      and attempts < 10
    order by available_at
    limit 20
    for update skip locked
  )
  returning *;
$$;

create or replace function public.finish_dispatch_sms(
  p_id uuid,
  p_sent boolean
)
returns void language plpgsql set search_path = public, extensions as $$
declare
  j public.dispatch_sms_outbox;
begin
  select * into j from public.dispatch_sms_outbox where id = p_id for update;
  if not found or j.state <> 'sending' then return; end if;
  if p_sent then
    insert into public.sms_dispatch_logs(alert_id, donor_id, message, gateway_status)
    values (j.alert_id, j.donor_id, j.message, 'sent');
    update public.dispatch_sms_outbox set state = 'sent' where id = j.id;
  else
    update public.dispatch_sms_outbox
    set state = case when attempts >= 10 then 'failed' else 'queued' end,
        available_at = now() + interval '1 minute' * least(attempts, 10)
    where id = j.id;
  end if;
end;
$$;

-- Internal-only tables/functions. Browser clients receive no implicit direct table access.
do $$
declare
  t text;
  f record;
begin
  foreach t in array array['profiles','hospitals','hospital_stock','donors','emergency_alerts','donor_responses','sms_dispatch_logs','dispatch_sms_outbox'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;

  for f in select p.oid::regprocedure as signature
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any(array[
             'check_inter_hospital_stock',
             'match_eligible_donors',
             'enqueue_dispatch_sms',
             'accept_emergency_alert',
             'claim_dispatch_sms',
             'finish_dispatch_sms'
           ]) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;
