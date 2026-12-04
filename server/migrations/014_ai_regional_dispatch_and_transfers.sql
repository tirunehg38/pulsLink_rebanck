-- PulseLink Migration 014: AI Regional Dispatch & Inter-Hospital Blood Transfer Engine
-- Provides persistent storage, auditing, and execution workflow for AI-recommended inter-hospital transfers.

create table if not exists public.transfer_recommendations (
  id uuid primary key default gen_random_uuid(),
  source_hospital_id uuid not null references public.hospitals(id) on delete cascade,
  destination_hospital_id uuid not null references public.hospitals(id) on delete cascade,
  blood_type text not null,
  blood_component text not null default 'whole_blood',
  recommended_units integer not null check (recommended_units > 0),
  distance_km numeric(6, 2),
  estimated_travel_minutes integer,
  source_remaining_units integer not null default 0,
  urgency text not null default 'medium' check (urgency in ('low', 'medium', 'high', 'critical')),
  rationale text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'completed', 'cancelled')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Optimization indexes
create index if not exists idx_transfers_status 
  on public.transfer_recommendations(status, created_at desc);

create index if not exists idx_transfers_destination 
  on public.transfer_recommendations(destination_hospital_id, status);

create index if not exists idx_transfers_source 
  on public.transfer_recommendations(source_hospital_id, status);

-- Enable Row Level Security (RLS)
alter table public.transfer_recommendations enable row level security;

-- Admin can read and manage all transfer recommendations
create policy "Admins can view and manage transfer recommendations"
  on public.transfer_recommendations
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
      and profiles.role = 'admin'
    )
  );

-- Hospital staff can view transfers involving their facility
create policy "Hospital staff can view relevant transfers"
  on public.transfer_recommendations
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
      and profiles.role = 'hospital_staff'
      and (
        profiles.hospital_id = transfer_recommendations.source_hospital_id
        or profiles.hospital_id = transfer_recommendations.destination_hospital_id
      )
    )
  );
