-- PulseLink Migration 008: Automatic Safe Profile Provisioning, Staff Invitations, & Audit Logs
-- Additive migration preserving all existing application data and RLS models.

-- 1. Reconcile seeded profiles with auth.users before enforcing foreign key constraint
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    -- Insert placeholder auth accounts for any seed profiles lacking an auth user
    insert into auth.users (
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    )
    select
      p.id,
      'authenticated',
      'authenticated',
      coalesce(p.id::text || '@seed.pulselink.org'),
      '$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ0123456789ABCDEFGH',
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', p.full_name, 'phone_number', p.phone_number),
      now(),
      now()
    from public.profiles p
    where not exists (select 1 from auth.users u where u.id = p.id)
    on conflict (id) do nothing;

    -- Backfill public.profiles for any existing auth.users lacking a profile
    insert into public.profiles (id, full_name, role)
    select
      u.id,
      coalesce(
        nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
        nullif(trim(u.raw_user_meta_data->>'name'), ''),
        split_part(u.email, '@', 1),
        'PulseLink User'
      ),
      'donor'
    from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
    on conflict (id) do nothing;

    -- Add foreign key constraint if missing
    if not exists (
      select 1 from information_schema.table_constraints
      where constraint_name = 'profiles_id_fkey' and table_name = 'profiles'
    ) then
      alter table public.profiles
        add constraint profiles_id_fkey
        foreign key (id) references auth.users(id) on delete cascade;
    end if;
  end if;
end;
$$;

-- 2. Relax phone_number NOT NULL to allow signup before donor onboarding provides or verifies phone
alter table public.profiles alter column phone_number drop not null;

-- 3. Staff Invitations table (tracked administrative invitations)
create table if not exists public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  staff_role text not null default 'staff',
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create unique index if not exists staff_invitations_email_hospital_status_idx
  on public.staff_invitations (lower(email), hospital_id, status);

-- 4. Authentication and Authorization Audit Logs
create table if not exists public.auth_audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid,
  target_hospital_id uuid,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 5. Row Level Security & Privilege Restrictions
alter table public.staff_invitations enable row level security;
revoke all on table public.staff_invitations from anon, authenticated;
grant all on table public.staff_invitations to service_role;

alter table public.auth_audit_logs enable row level security;
revoke all on table public.auth_audit_logs from anon, authenticated;
grant all on table public.auth_audit_logs to service_role;

-- 6. Scoped SECURITY DEFINER trigger function for automatic profile provisioning
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_full_name text;
  v_raw_phone text;
  v_phone text;
  v_pending_invitation record;
begin
  -- Extract and validate name from metadata
  v_full_name := trim(coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(new.email, '@', 1),
    'PulseLink User'
  ));
  if v_full_name = '' then
    v_full_name := 'PulseLink User';
  end if;

  -- Extract and validate phone number (E.164: +[1-9][0-9]{7,14})
  v_raw_phone := trim(coalesce(
    new.raw_user_meta_data->>'phone_number',
    new.raw_user_meta_data->>'phone',
    new.phone
  ));
  if v_raw_phone is not null and v_raw_phone ~ '^\+[1-9][0-9]{7,14}$' then
    v_phone := v_raw_phone;
  else
    v_phone := null;
  end if;

  -- Always assign initial role as 'donor'. Ignore any client-supplied role in signup metadata.
  insert into public.profiles (
    id,
    full_name,
    phone_number,
    role
  ) values (
    new.id,
    v_full_name,
    v_phone,
    'donor'
  )
  on conflict (id) do update
  set
    full_name = excluded.full_name,
    phone_number = coalesce(public.profiles.phone_number, excluded.phone_number);

  -- Record audit log for new user profile registration
  insert into public.auth_audit_logs (
    action,
    actor_id,
    target_user_id,
    details
  ) values (
    'user_registered',
    new.id,
    new.id,
    jsonb_build_object(
      'email', new.email,
      'initial_role', 'donor',
      'has_phone', (v_phone is not null)
    )
  );

  return new;
exception
  when others then
    -- Ensure trigger never hard-crashes user creation while logging failure
    raise warning 'handle_new_user error for user %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to service_role, postgres;

-- 7. Add trigger on auth.users insert
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    drop trigger if exists on_auth_user_created on auth.users;
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
end;
$$;
