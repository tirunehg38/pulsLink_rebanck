-- PulseLink Migration 017: Inter-Facility Blood Supply Requests & Live Transfer Tracking
-- Connects Hospitals <-> Mini Blood Banks <-> Central Blood Bank with full courier dispatch,
-- FIFO bag allocation, and receiver delivery confirmation.

begin;

create table if not exists public.blood_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  requester_facility_id uuid not null references public.hospitals(id) on delete cascade,
  supplier_facility_id uuid not null references public.hospitals(id) on delete cascade,
  blood_type text not null check (blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  blood_component text not null default 'whole_blood'
    check (blood_component in ('whole_blood', 'red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate')),
  units_requested integer not null check (units_requested > 0),
  units_dispatched integer not null default 0 check (units_dispatched >= 0),
  urgency text not null default 'medium' check (urgency in ('low', 'medium', 'high', 'critical')),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'in_transit', 'delivered', 'rejected', 'cancelled')),
  notes text,
  courier_name text,
  courier_phone text,
  vehicle_info text,
  dispatch_notes text,
  rejection_reason text,
  requested_by uuid references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  received_by uuid references public.profiles(id) on delete set null,
  ai_recommendation_id uuid references public.transfer_recommendations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_facility_id <> supplier_facility_id)
);

create index if not exists idx_blood_transfers_requester
  on public.blood_transfer_requests(requester_facility_id, status, created_at desc);

create index if not exists idx_blood_transfers_supplier
  on public.blood_transfer_requests(supplier_facility_id, status, created_at desc);

create index if not exists idx_blood_transfers_status
  on public.blood_transfer_requests(status, created_at desc);

alter table public.blood_transfer_requests enable row level security;
revoke all on table public.blood_transfer_requests from anon, authenticated;
grant all on table public.blood_transfer_requests to service_role;

-- Link cold-chain bags to active/completed transfers
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'blood_units'
  ) then
    alter table public.blood_units
      add column if not exists transfer_request_id uuid references public.blood_transfer_requests(id) on delete set null;

    create index if not exists idx_blood_units_transfer
      on public.blood_units(transfer_request_id);
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
