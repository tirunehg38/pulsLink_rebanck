-- Add authentication metadata to the dispatch baseline without replacing data.
-- Existing profile IDs must match auth.users IDs before those users can sign in.
alter table public.profiles add column if not exists phone text generated always as (phone_number) stored;
alter table public.profiles add column if not exists role text not null default 'donor'
  check (role in ('donor', 'hospital_staff', 'admin'));
alter table public.hospitals add column if not exists verified boolean not null default false;

create table if not exists public.hospital_staff (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  staff_role text
);
alter table public.hospital_staff enable row level security;
revoke all on table public.hospital_staff from anon, authenticated;
grant all on table public.hospital_staff to service_role;
-- Provision profiles, privileged roles and staff assignments using trusted admin tooling.
